import Flatbush from 'flatbush';
import { pointSegDistSq2 } from '../geom/mapshaper-basic-geom';
import { collectCandidateArcPaths } from '../buffer/mapshaper-buffer-voronoi';

// Where the shared border of two polygons reaches the outside, the two buffers
// overlap in the area around the end of the border. The functions in this file
// make lines for dividing these areas. Each line starts at the shared corner and
// follows the points that are equally far from both polygons until it leaves the
// overlap.
//
// (The medial lines in mapshaper-buffer-voronoi.mjs divide gaps between polygons.
// They don't reach shared corners, where the width of the gap is 0.)

// Step size of a line, as a fraction of the buffer distance. Steps are smaller
// close to the polygons, where the line may need to turn more sharply.
var MIN_STEP = 0.005;
var MAX_STEP = 0.1;
var MAX_STEPS = 200;
var BISECTIONS = 10;
var SEGMENTS_PER_CHUNK = 32;

// coordDistances: buffer distance of each shape, in the units of the arcs
// getScale: function for getting the scale at a y coordinate (see
//   buildInterFeatureMedialLines())
// Returns an array of lines (arrays of [x, y] points)
export function getSharedCornerCuts(shapes, coordDistances, arcs, getScale) {
  var paths = collectCandidateArcPaths(shapes, coordDistances, arcs);
  var corners = findSharedCorners(paths);
  var index, lines;
  if (corners.length === 0) return [];
  index = getSegmentIndex(paths);
  lines = corners.map(function(corner) {
    var dist = Math.min(coordDistances[corner.ownerA], coordDistances[corner.ownerB]);
    return traceCornerCut(corner, dist, index, getScale);
  });
  return lines.filter(function(line) { return line.length > 1; });
}

// Find the points where one unshared edge of a polygon ends and an unshared edge
// of a different polygon begins.
// paths: unshared parts of polygon boundaries (see collectCandidateArcPaths())
export function findSharedCorners(paths) {
  var index = new Map();
  var corners = [];
  paths.forEach(function(path) {
    var pts = path.points;
    var n = pts.length;
    addPathEnd(pts[0], pts[1], path.owner, path.forward);
    addPathEnd(pts[n - 1], pts[n - 2], path.owner, !path.forward);
  });
  index.forEach(function(ends) {
    // Skipping points where several polygons touch at a vertex
    if (ends.length != 2) return;
    var a = ends[0].outgoing ? ends[0] : ends[1];
    var b = ends[0].outgoing ? ends[1] : ends[0];
    if (!a.outgoing || b.outgoing || a.owner == b.owner) return;
    // Polygons are to the right of their edges, so the outside is reached by
    // turning counterclockwise from a's edge to b's edge
    var turn = b.angle - a.angle;
    if (turn <= 0) turn += 2 * Math.PI;
    corners.push({
      point: a.point,
      ownerA: a.owner,
      ownerB: b.owner,
      angle: a.angle + turn / 2
    });
  });
  return corners;

  // outgoing: the polygon's boundary leads away from the point
  function addPathEnd(p, p2, owner, outgoing) {
    var key = p[0] + ',' + p[1];
    var end = {
      point: p,
      owner: owner,
      outgoing: outgoing,
      angle: Math.atan2(p2[1] - p[1], p2[0] - p[0])
    };
    if (index.has(key)) {
      index.get(key).push(end);
    } else {
      index.set(key, [end]);
    }
  }
}

function traceCornerCut(corner, coordDist, index, getScale) {
  var p = corner.point;
  var angle = corner.angle;
  var line = [p];
  var length = 0, dist = 0, bufferDist, searchDist, i, step, segsA, segsB;
  for (i = 0; i < MAX_STEPS; i++) {
    bufferDist = coordDist * (getScale ? getScale(p[1]) : 1);
    if (dist > bufferDist * 1.1) break;
    if (!segsA || Math.abs(p[0] - segsA.x) + Math.abs(p[1] - segsA.y) > bufferDist) {
      searchDist = bufferDist * 2.5;
      segsA = index.search(p, searchDist, corner.ownerA);
      segsB = index.search(p, searchDist, corner.ownerB);
    }
    step = Math.max(dist * 0.5, length * 0.1, bufferDist * MIN_STEP);
    step = Math.min(step, bufferDist * MAX_STEP);
    angle = getNextAngle(p, angle, step, getNearbySegments(p, step, segsA),
      getNearbySegments(p, step, segsB));
    p = movePoint(p, angle, step);
    length += step;
    line.push(p);
    dist = Math.min(getDistance(p, segsA.coords), getDistance(p, segsB.coords));
  }
  return line;
}

// Find the direction in which a step of a given size leads to a point that is
// equally far from polygon A (on the right) and polygon B (on the left).
function getNextAngle(p, angle, step, segsA, segsB) {
  var maxTurn = Math.PI * 0.6;
  var lo = angle - maxTurn, hi = angle + maxTurn;
  var mid = angle;
  // Any direction may be ok if the shared corner is the nearest part of both
  // polygons. In this case, the line continues in the same direction.
  var minDiff = step * 1e-6;
  var diff = getDiff(angle);
  if (Math.abs(diff) < minDiff || getDiff(lo) >= 0 || getDiff(hi) <= 0) return angle;
  for (var i = 0; i < BISECTIONS && Math.abs(diff) >= minDiff; i++) {
    if (diff < 0) lo = mid;
    else hi = mid;
    mid = (lo + hi) / 2;
    diff = getDiff(mid);
  }
  return mid;

  function getDiff(angle) {
    var p2 = movePoint(p, angle, step);
    return getDistance(p2, segsA) - getDistance(p2, segsB);
  }
}

function movePoint(p, angle, dist) {
  return [p[0] + Math.cos(angle) * dist, p[1] + Math.sin(angle) * dist];
}

function getDistance(p, coords) {
  var min = Infinity, d2;
  for (var i = 0; i < coords.length; i += 4) {
    d2 = pointSegDistSq2(p[0], p[1], coords[i], coords[i + 1], coords[i + 2], coords[i + 3]);
    if (d2 < min) min = d2;
  }
  return Math.sqrt(min);
}

// Get the segments that could be the nearest one after moving one step from p
function getNearbySegments(p, step, segs) {
  var coords = segs.coords;
  var maxDist = getDistance(p, coords) + step * 2.01;
  var maxDist2 = maxDist * maxDist;
  var nearby = [];
  for (var i = 0; i < coords.length; i += 4) {
    if (pointSegDistSq2(p[0], p[1], coords[i], coords[i + 1], coords[i + 2],
        coords[i + 3]) <= maxDist2) {
      nearby.push(coords[i], coords[i + 1], coords[i + 2], coords[i + 3]);
    }
  }
  return nearby;
}

// Index for finding the segments of a polygon that are near a point
function getSegmentIndex(paths) {
  var chunks = [];
  var index;
  paths.forEach(function(path) {
    for (var i = 0; i < path.points.length - 1; i += SEGMENTS_PER_CHUNK) {
      chunks.push({
        owner: path.owner,
        points: path.points.slice(i, i + SEGMENTS_PER_CHUNK + 1)
      });
    }
  });
  index = new Flatbush(chunks.length);
  chunks.forEach(function(chunk) {
    var xmin = Infinity, ymin = Infinity, xmax = -Infinity, ymax = -Infinity;
    chunk.points.forEach(function(p) {
      if (p[0] < xmin) xmin = p[0];
      if (p[0] > xmax) xmax = p[0];
      if (p[1] < ymin) ymin = p[1];
      if (p[1] > ymax) ymax = p[1];
    });
    index.add(xmin, ymin, xmax, ymax);
  });
  index.finish();

  return {
    search: function(p, dist, owner) {
      var x = p[0], y = p[1];
      var coords = [];
      index.search(x - dist, y - dist, x + dist, y + dist, function(i) {
        return chunks[i].owner == owner;
      }).forEach(function(i) {
        var pts = chunks[i].points, a, b;
        for (var j = 1; j < pts.length; j++) {
          a = pts[j - 1];
          b = pts[j];
          if (Math.max(a[0], b[0]) < x - dist || Math.min(a[0], b[0]) > x + dist ||
              Math.max(a[1], b[1]) < y - dist || Math.min(a[1], b[1]) > y + dist) continue;
          coords.push(a[0], a[1], b[0], b[1]);
        }
      });
      return {x: x, y: y, coords: coords};
    }
  };
}
