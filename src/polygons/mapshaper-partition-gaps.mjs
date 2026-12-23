import Flatbush from 'flatbush';
import { mergeArcs } from '../dataset/mapshaper-merging';
import { metersToDegrees } from '../geom/mapshaper-basic-geom';
import geom from '../geom/mapshaper-geom';
import { ArcCollection } from '../paths/mapshaper-arcs';
import {
  GAP_WIDTH_SEGMENT_FRACTION,
  applyDefaultGapWidthOpts,
  getMedianPolygonSegmentLength,
  getSliverFilter
} from '../polygons/mapshaper-slivers';
import { MosaicIndex } from '../polygons/mapshaper-mosaic-index';
import { nextEdge, triangulateRing } from '../polygons/mapshaper-ring-triangulation';
import { message, verbose } from '../utils/mapshaper-logging';
import {
  markDatasetChanged,
  noteDatasetWillChange
} from '../undo/mapshaper-undo-tracking';
import utils from '../utils/mapshaper-utils';

var MIN_GAP_OWNERS = 3;
// How far to look for the opposite side of a gap, as a multiple of its mean width
var MAX_FACING_DISTANCE = 16;
// Facing points this close together are combined (relative to the local width)
var FACING_TOLERANCE = 0.25;
// How far a dividing line may be from the middle of the gap, relative to the
// local width (see straightenLine())
var MAX_FACING_OFFSET = 0.12;
var MAX_SLANTING_OFFSET = 0.3;
var MAX_STRAIGHTENED_POINTS = 100;


// Split enclosed sliver gaps that border three or more features along the lines
// midway between their neighbors' boundaries. The existing mosaic assignment can
// then distribute the resulting pieces among those features instead of handing
// the entire long gap to one owner.
//
// Only the boundaries of the gaps being repaired are examined, so the cost
// scales with those gaps rather than with the full mosaic.
// Returns a layer of cut lines added to the dataset.
export function partitionPolygonMosaicGaps(lyr, dataset, nodes, opts) {
  if (!lyr.shapes || lyr.shapes.length < MIN_GAP_OWNERS) return false;
  var mosaicIndex = new MosaicIndex(lyr, nodes, {flat: true});
  var sliverOpts = applyDefaultGapWidthOpts(opts);
  var filter = getSliverFilter(lyr, dataset, sliverOpts).filter;
  var gaps = mosaicIndex.getUnusedTileData(filter).filter(function(gap) {
    return countOwners(gap.boundary) >= MIN_GAP_OWNERS;
  });
  if (gaps.length === 0) return false;

  var minWidth = getMinDivisibleGapWidth(lyr, nodes.arcs);
  var cuts = [];
  var partitioned = 0;
  gaps.forEach(function(gap) {
    var lines = buildGapPartitionCuts(gap, nodes.arcs, minWidth);
    if (!lines) return;
    lines.forEach(function(line) { cuts.push(line); });
    partitioned++;
  });
  if (cuts.length === 0) return false;

  // Both mutations below have to be announced before either happens: undo
  // captures the dataset's arc collection and layer list together, and it needs
  // the originals -- the collection this replaces, and a layer list without the
  // temporary layer added here. Restoring the arc coordinates alone would leave
  // the dataset pointing at the merged collection, with layer shapes referring to
  // arc ids from the original one.
  noteDatasetWillChange(dataset, {operation: 'partitionGaps', unit: 'arcs'});
  var firstCutArc = dataset.arcs.size();
  dataset.arcs = mergeArcs([dataset.arcs, new ArcCollection(cuts)]);
  // Keep cut arcs in a temporary line layer while addIntersectionCuts() nodes
  // them against the gap boundary. The caller removes this layer before polygon
  // cleaning and passes its updated arc ids to the mosaic node filter.
  var cutLayer = {
    geometry_type: 'polyline',
    shapes: cuts.map(function(line, i) {
      return [[firstCutArc + i]];
    })
  };
  dataset.layers.push(cutLayer);
  markDatasetChanged(dataset, {operation: 'partitionGaps', unit: 'arcs'});
  verbose(utils.format('Partitioned %s multi-feature interior gap%s',
    partitioned, utils.pluralSuffix(partitioned)));
  return cutLayer;
}

function countOwners(boundary) {
  var owners = {};
  boundary.forEach(function(o) { owners[o.shapeId] = true; });
  return Object.keys(owners).length;
}

// Divide a gap into the areas nearest to each of the features around it.
//
// The gap is triangulated, using only points on its boundary. Each point belongs
// to the feature on the other side of the boundary there, so a triangle edge
// that connects two features crosses the gap from one to the other, and the
// dividing line passes through its midpoint. A triangle with corners on three
// features is a junction, where three dividing lines meet.
//
// Following the triangles puts the midpoints in order, however the two sides of
// the gap bend, and leads every line to a junction or to the point on the gap's
// boundary where one feature gives way to the next.
//
// The number of triangles depends on the number of boundary vertices, so a gap
// that is long and hairline costs no more than a compact one.
//
// Returns an array of lines, or null if the gap should not be divided
export function buildGapPartitionCuts(gap, arcs, minWidth) {
  var ring = gap.tile[0];
  // Both measures must be planar even when the source CRS is geographic: the
  // cuts are built in source-coordinate space.
  var area = Math.abs(geom.getPlanarPathArea(ring, arcs));
  var perimeter = geom.getPlanarPathPerimeter(ring, arcs);
  if (!(area > 0) || !(perimeter > 0)) return null;
  // For a long narrow polygon, 2A/P approximates its width.
  var gapWidth = area / perimeter * 2;
  if (gapWidth < minWidth) return null;
  var boundary = getGapBoundary(gap, arcs);
  if (boundary.ring.length < 3) return null;
  // Adding points can (rarely) make a very narrow gap cross itself, through
  // rounding. The original vertices give a coarser division.
  return divideGap(addFacingPoints(boundary, gapWidth * MAX_FACING_DISTANCE)) ||
    divideGap(boundary);
}

// Returns
//   points: distinct vertices {x, y, u, v, owners}; x, y are source coordinates;
//     u, v are local coordinates with equal scale in both directions
//   ring: ids of the points in boundary order
//   segOwners: the feature bordering the segment that follows each ring point
function getGapBoundary(gap, arcs) {
  var bounds = arcs.getSimpleShapeBounds(gap.tile[0]);
  var x0 = bounds.xmin, y0 = bounds.ymin;
  var kx = arcs.isPlanar() ? 1 :
    Math.cos((bounds.ymin + bounds.ymax) / 2 * Math.PI / 180);
  var points = [], ring = [], segOwners = [];
  var ids = new Map();
  var arcOwners = new Map();
  gap.boundary.forEach(function(o) { arcOwners.set(o.arcId, o.shapeId); });
  var owner = gap.boundary[gap.boundary.length - 1].shapeId;
  gap.tile[0].forEach(function(arcId) {
    // an arc that no feature borders goes with the one before it
    if (arcOwners.has(arcId)) owner = arcOwners.get(arcId);
    var iter = arcs.getArcIter(arcId);
    while (iter.hasNext()) {
      var key = iter.x + ',' + iter.y;
      if (!ids.has(key)) {
        ids.set(key, points.length);
        points.push({
          x: iter.x, y: iter.y,
          u: (iter.x - x0) * kx, v: iter.y - y0,
          owners: []
        });
      }
      var id = ids.get(key);
      if (ring.length > 0 && ring[ring.length - 1] === id) {
        segOwners[ring.length - 1] = owner; // first vertex of the next arc
      } else {
        ring.push(id);
        segOwners.push(owner);
      }
    }
  });
  if (ring.length > 1 && ring[0] === ring[ring.length - 1]) {
    ring.pop();
    segOwners.pop();
  }
  ring.forEach(function(id, i) {
    addOwner(points[id], segOwners[i]);
    addOwner(points[id], segOwners[(i || ring.length) - 1]);
  });
  return {points: points, ring: ring, segOwners: segOwners, facing: new Set()};
}

function addOwner(point, owner) {
  if (!point.owners.includes(owner)) point.owners.push(owner);
}

// Add the point directly across the gap from each vertex, so that the
// triangulation connects opposite points even where one side of the gap has far
// fewer vertices than the other. Connected pairs are recorded in @facing.
function addFacingPoints(boundary, maxDist) {
  var points = boundary.points.concat();
  var facing = new Set();
  var ring = boundary.ring;
  var n = ring.length;
  var index = new Flatbush(n);
  var additions = [];
  for (var i = 0; i < n; i++) {
    var a = points[ring[i]], b = points[ring[(i + 1) % n]];
    index.add(Math.min(a.u, b.u), Math.min(a.v, b.v),
      Math.max(a.u, b.u), Math.max(a.v, b.v));
    additions.push([]);
  }
  index.finish();
  ring.forEach(function(id, i) {
    var foot = findFacingPoint(points[id], boundary, index, maxDist);
    if (!foot) return;
    additions[foot.seg].push({t: foot.t, dist: foot.dist, from: id});
    if (points[id].owners.length < 2) return;
    // Where two features meet, a point on either side keeps the triangles around
    // this one (and the area that a feature at the end of a gap receives) compact.
    var prev = (i || n) - 1;
    var t = foot.dist / distance(points[id], points[ring[(i + 1) % n]]);
    var t2 = foot.dist / distance(points[id], points[ring[prev]]);
    if (t < 1) additions[i].push({t: t, dist: foot.dist, from: -1});
    if (t2 < 1) additions[prev].push({t: 1 - t2, dist: foot.dist, from: -1});
  });
  var ring2 = [], segOwners2 = [];
  additions.forEach(function(arr, i) {
    var owner = boundary.segOwners[i];
    var endId = ring[(i + 1) % n];
    var a = points[ring[i]], b = points[endId];
    var len = distance(a, b);
    var prevId = ring[i], prevT = 0;
    ring2.push(prevId);
    segOwners2.push(owner);
    arr.sort(function(a, b) { return a.t - b.t; });
    arr.forEach(function(o) {
      // use an existing point if there's one close by
      var tolerance = o.dist * FACING_TOLERANCE;
      if ((o.t - prevT) * len > tolerance) {
        if ((1 - o.t) * len <= tolerance) {
          if (o.from > -1) facing.add(getPairKey(o.from, endId));
          return;
        }
        prevId = points.length;
        prevT = o.t;
        points.push({
          x: a.x + (b.x - a.x) * o.t, y: a.y + (b.y - a.y) * o.t,
          u: a.u + (b.u - a.u) * o.t, v: a.v + (b.v - a.v) * o.t,
          owners: [owner]
        });
        ring2.push(prevId);
        segOwners2.push(owner);
      }
      if (o.from > -1) facing.add(getPairKey(o.from, prevId));
    });
  });
  return {points: points, ring: ring2, segOwners: segOwners2, facing: facing};
}

// Find the nearest point on the part of the boundary that belongs to other
// features. The search area starts small, so in a long gap each vertex is only
// compared with the segments around it.
function findFacingPoint(p, boundary, index, maxDist) {
  var points = boundary.points, ring = boundary.ring;
  for (var r = maxDist / 16; r <= maxDist; r *= 2) {
    var ids = index.search(p.u - r, p.v - r, p.u + r, p.v + r);
    var best = null;
    for (var k = 0; k < ids.length; k++) {
      var i = ids[k];
      if (p.owners.includes(boundary.segOwners[i])) continue;
      var a = points[ring[i]], b = points[ring[(i + 1) % ring.length]];
      var du = b.u - a.u, dv = b.v - a.v;
      var t = ((p.u - a.u) * du + (p.v - a.v) * dv) / (du * du + dv * dv);
      t = Math.max(0, Math.min(1, t));
      var dist = Math.hypot(a.u + du * t - p.u, a.v + dv * t - p.v);
      if (dist > 0 && dist <= r && (!best || dist < best.dist)) {
        best = {seg: i, t: t, dist: dist};
      }
    }
    if (best) return best;
  }
  return null;
}

function getPairKey(a, b) {
  return a < b ? a + ',' + b : b + ',' + a;
}

function distance(a, b) {
  return Math.hypot(a.u - b.u, a.v - b.v);
}

function divideGap(boundary) {
  var points = boundary.points;
  var coords = new Float64Array(points.length * 2);
  points.forEach(function(p, i) {
    coords[i * 2] = p.u;
    coords[i * 2 + 1] = p.v;
  });
  var mesh = triangulateRing(coords, boundary.ring);
  if (!mesh) return null;
  // The dividing lines as a graph. A node is a boundary point, the middle of a
  // triangle edge ({a, b} are the ends of the edge) or a junction.
  var graph = new Map();
  // the features that the two halves of each triangle edge are assigned to
  var halfOwners = new Int32Array(mesh.triangles.length * 2).fill(-1);
  for (var t = 0; t < mesh.inside.length; t++) {
    if (mesh.inside[t]) addTriangleCuts(graph, mesh, t, boundary, halfOwners);
  }
  addEdgeCuts(graph, mesh, boundary, halfOwners);
  var lines = traceLines(graph).map(straightenLine);
  return lines.length > 0 ? lines : null;
}

// Divide a triangle between the owners of its corners. A corner has more than one
// owner if it's a place where features meet.
function addTriangleCuts(graph, mesh, t, boundary, halfOwners) {
  var points = boundary.points;
  var ids = [0, 1, 2].map(function(i) { return mesh.triangles[t * 3 + i]; });
  var corners = ids.map(function(id) { return points[id]; });
  var common = getSharedOwner(corners);
  if (common > -1) {
    halfOwners.fill(common, t * 6, t * 6 + 6);
    return;
  }
  // -1: the ends of the edge have different owners
  var edgeOwners = corners.map(function(p, i) {
    return getSharedOwner([p, corners[(i + 1) % 3]]);
  });
  var nodes = [];
  corners.forEach(function(p, i) {
    var prev = (i + 2) % 3;
    var next = edgeOwners[i], last = edgeOwners[prev];
    if (next === -1 && last === -1) {
      next = last = getNearestOwner(p, corners, boundary);
    } else if (next === -1) {
      next = last;
    } else if (last === -1) {
      last = next;
    }
    halfOwners[(t * 3 + i) * 2] = next;
    halfOwners[(t * 3 + prev) * 2 + 1] = last;
    if (next !== last) nodes.push(addPointNode(graph, ids[i], boundary));
    if (edgeOwners[i] === -1) nodes.push(addEdgeNode(graph, mesh, t * 3 + i, boundary));
  });
  if (nodes.length === 2) {
    linkNodes(graph, nodes[0], nodes[1]);
  } else {
    var hub = 't' + t;
    graph.set(hub, {point: getJunctionPoint(corners[0], corners[1], corners[2]), links: []});
    nodes.forEach(function(key) { linkNodes(graph, hub, key); });
  }
}

// Add cuts along the edges between triangles that are assigned to different
// features. This happens where an edge leads out of a place where features meet.
function addEdgeCuts(graph, mesh, boundary, halfOwners) {
  for (var e = 0; e < mesh.triangles.length; e++) {
    var twin = mesh.halfedges[e];
    if (twin < e || halfOwners[e * 2] === -1 || halfOwners[twin * 2] === -1) continue;
    var a = mesh.triangles[e], b = mesh.triangles[nextEdge(e)];
    var cutA = halfOwners[e * 2] !== halfOwners[twin * 2 + 1];
    var cutB = halfOwners[e * 2 + 1] !== halfOwners[twin * 2];
    if (!cutA && !cutB) continue;
    var nodeA = cutA && addPointNode(graph, a, boundary);
    var nodeB = cutB && addPointNode(graph, b, boundary);
    if (getSharedOwner([boundary.points[a], boundary.points[b]]) > -1) {
      linkNodes(graph, nodeA, nodeB);
    } else {
      var mid = addEdgeNode(graph, mesh, e, boundary);
      if (cutA) linkNodes(graph, nodeA, mid);
      if (cutB) linkNodes(graph, nodeB, mid);
    }
  }
}

function getSharedOwner(points) {
  var owners = points[0].owners;
  for (var i = 0; i < owners.length; i++) {
    if (points.every(function(p) { return p.owners.includes(owners[i]); })) {
      return owners[i];
    }
  }
  return -1;
}

// Which of the features that meet at a corner of a triangle is on the same side
// as the triangle?
function getNearestOwner(p, corners, boundary) {
  if (p.owners.length === 1) return p.owners[0];
  var center = {
    u: (corners[0].u + corners[1].u + corners[2].u) / 3,
    v: (corners[0].v + corners[1].v + corners[2].v) / 3
  };
  var ring = boundary.ring;
  var best = -1, minDist = Infinity;
  ring.forEach(function(id, i) {
    if (boundary.points[id] !== p) return;
    var prev = (i || ring.length) - 1;
    [[ring[(i + 1) % ring.length], i], [ring[prev], prev]].forEach(function(o) {
      var dist = distance(boundary.points[o[0]], center);
      if (dist < minDist) {
        minDist = dist;
        best = boundary.segOwners[o[1]];
      }
    });
  });
  return best;
}

function addPointNode(graph, id, boundary) {
  if (!graph.has(id)) graph.set(id, {point: boundary.points[id], links: []});
  return id;
}

function addEdgeNode(graph, mesh, e, boundary) {
  var key = 'e' + Math.max(e, mesh.halfedges[e]);
  if (!graph.has(key)) {
    var idA = mesh.triangles[e], idB = mesh.triangles[nextEdge(e)];
    var a = boundary.points[idA], b = boundary.points[idB];
    graph.set(key, {
      point: {
        x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
        a: a, b: b,
        facing: boundary.facing.has(getPairKey(idA, idB))
      },
      links: []
    });
  }
  return key;
}

function linkNodes(graph, a, b) {
  graph.get(a).links.push(b);
  graph.get(b).links.push(a);
}

// The point equidistant from the corners of a triangle, or the centroid if that
// point is outside the triangle or close to its edge.
function getJunctionPoint(a, b, c) {
  var a2 = Math.pow(distance(b, c), 2);
  var b2 = Math.pow(distance(c, a), 2);
  var c2 = Math.pow(distance(a, b), 2);
  var wa = a2 * (b2 + c2 - a2);
  var wb = b2 * (c2 + a2 - b2);
  var wc = c2 * (a2 + b2 - c2);
  var sum = wa + wb + wc;
  if (!(Math.min(wa, wb, wc) > sum * 0.1)) {
    wa = wb = wc = 1;
    sum = 3;
  }
  return {
    x: (a.x * wa + b.x * wb + c.x * wc) / sum,
    y: (a.y * wa + b.y * wb + c.y * wc) / sum
  };
}

// Convert the graph to lines that run between junctions and boundary points
function traceLines(graph) {
  var lines = [];
  var used = new Set(); // each line can be followed from both ends
  graph.forEach(function(node, key) {
    if (isPartWay(node)) return;
    node.links.forEach(function(next) {
      if (used.has(key + '>' + next)) return;
      var line = [node.point];
      var prev = key;
      var o = graph.get(next);
      while (isPartWay(o)) {
        line.push(o.point);
        var following = o.links[0] === prev ? o.links[1] : o.links[0];
        prev = next;
        next = following;
        o = graph.get(next);
      }
      line.push(o.point);
      used.add(next + '>' + prev);
      lines.push(line);
    });
  });
  return lines;
}

function isPartWay(node) {
  return !!node.point.a && node.links.length === 2;
}

// Remove kinks from a dividing line, by replacing parts of it with straight lines
// that cross the same triangle edges close to the middle. More leeway is given
// for edges that slant across the gap, because the middle of such an edge can be
// nearer to one side of the gap than the other.
function straightenLine(line) {
  var out = [line[0]];
  var stack = [[0, line.length - 1]];
  while (stack.length > 0) {
    var o = stack.pop();
    // Dividing a long line first keeps the running time proportional to length
    var worst = 1, worstId = o[1] - o[0] > MAX_STRAIGHTENED_POINTS ?
      findMiddlePoint(line, o[0], o[1]) : -1;
    for (var i = o[0] + 1; i < o[1] && o[1] - o[0] <= MAX_STRAIGHTENED_POINTS; i++) {
      var offset = getCrossingOffset(line[o[0]], line[o[1]], line[i]) /
        (line[i].facing ? MAX_FACING_OFFSET : MAX_SLANTING_OFFSET);
      if (offset > worst) {
        worst = offset;
        worstId = i;
      }
    }
    if (worstId > -1) {
      stack.push([worstId, o[1]], [o[0], worstId]);
    } else {
      out.push(line[o[1]]);
    }
  }
  return out.map(function(p) { return [p.x, p.y]; });
}

// Returns the most central point of a section of a line that is directly between
// two facing points, or just the most central point if there isn't one.
function findMiddlePoint(line, start, end) {
  var mid = Math.floor((start + end) / 2);
  for (var i = 0; mid - i > start && mid + i < end; i++) {
    if (line[mid - i].facing) return mid - i;
    if (line[mid + i].facing) return mid + i;
  }
  return mid;
}

// How far from the middle of a triangle edge does the line pq cross it?
// 0 is the middle, 0.5 is either end.
function getCrossingOffset(p, q, edge) {
  var a = edge.a, b = edge.b;
  var da = geom.orient2D(p.x, p.y, q.x, q.y, a.x, a.y);
  var db = geom.orient2D(p.x, p.y, q.x, q.y, b.x, b.y);
  return da * db < 0 ? Math.abs(da / (da - db) - 0.5) : Infinity;
}

// The narrowest gap worth dividing, in coordinate units: the automatic
// gap-width, one hundredth of the median distance between vertices.
//
// Dividing a gap is only an improvement while the gap has a width worth
// dividing. Awarding a whole gap to one feature moves that feature's boundary
// across to the far bank, by the width of the gap; dividing it instead gives
// every neighbor a strip of its own, and the boundary between two strips runs
// half the gap's width from the bank it was cut from, out and back. Wide gap:
// the first is a visible displacement and the second is a fair division. Gap a
// few millimeters wide: the first is imperceptible, and the second decorates
// several features with hairline slivers, which is worse for having more of them.
//
// A layer's median segment length is the scale at which its boundaries were
// drawn. A small fraction of that scale marks where dividing a gap stops being
// worth it: the displacement would be smaller than the data's own detail, and
// the pieces would be hairline slivers. This is deliberately independent of
// the gap-width in effect: raising that to fill wider gaps should not coarsen
// the data's own scale.
export function getMinDivisibleGapWidth(lyr, arcs) {
  var width = getMedianPolygonSegmentLength(lyr, arcs) *
    GAP_WIDTH_SEGMENT_FRACTION;
  // That median comes back in meters for geographic coordinates, whereas cuts
  // are built in the source coordinate space. Converting it back with the same
  // test it was measured under keeps the two in step.
  return arcs.isPlanar() ? width : metersToDegrees(width);
}
