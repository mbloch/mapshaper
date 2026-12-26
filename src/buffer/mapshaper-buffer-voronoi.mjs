import Delaunator from 'delaunator';
import { smoothArcCoords } from '../smooth/mapshaper-smooth-algos';
import { traceBisector } from '../buffer/mapshaper-buffer-bisector';
import { SegmentTree } from '../buffer/mapshaper-buffer-segment-tree';
import { findMedian } from '../utils/mapshaper-utils';
import { profileStart, profileEnd, profileEnabled } from '../utils/mapshaper-profile';
import { message } from '../utils/mapshaper-logging';

// Build approximate inter-feature Voronoi (medial-axis) cut lines for the
// topological polygon buffer. Where two features' buffers overlap, the
// contested space should be partitioned by proximity to the source polygons;
// the locus of points equidistant from two sources is a generalized Voronoi
// boundary. We approximate it by sampling points along the source rings (one
// label per feature) and emitting the dual Voronoi edges that separate sites of
// different features.
//
// The returned lines are injected into the buffer mosaic as cut-lines: they
// subdivide each contested tile along the equidistant boundary, and any portion
// lying outside the buffers is pruned by the mosaic builder (detachAcyclicArcs).
// Only the boundary between two features' final regions survives the per-feature
// tile dissolve.
//
// @coordDistances: per-feature buffer distance in source-coordinate units (the
// caller converts from meters via getCoordinateDistance), used both as the
// densification scale and as the proximity prune (two sites can only be jointly
// contested if they are within the sum of their features' radii).
// @getScale (optional): returns the scale of the coordinate space at a given y
// coordinate, if the scale is not constant (i.e. Mercator). Buffer distances are
// multiplied by the local scale.

// Baseline cap used to derive the spacing floor totalLen/MAX_SITES. On small
// inputs this floor sits well below the buffer distance and adaptive sampling
// works; it is the floor that keeps simple mosaics stable.
var MAX_SITES = 60000;

// The spacing floor is also capped at FLOOR_DISTANCE_FRACTION of the buffer
// distance. On a large mosaic totalLen/MAX_SITES grows until it approaches (or
// exceeds) the buffer distance, which flattens the floor onto maxSpacing and
// disables adaptive densification -- so the narrowest channels (a river between
// two states) zig-zag. Capping the floor at a fraction of the buffer distance
// guarantees adaptive headroom regardless of input size. The value matches the
// floor/maxSpacing ratio at which small mosaics already sample cleanly.
var FLOOR_DISTANCE_FRACTION = 0.1;

// Soft target total site count. coarsen scales the gap-proportional spacing up
// until the predicted total falls under this, keeping the Delaunay bounded on
// dense shared-border mosaics while leaving sparse inputs at coarsen=1 (fully
// adaptive). Set above the site counts of typical large inputs so those stay
// fully resolved.
var SITE_BUDGET = 800000;

export function buildInterFeatureMedialLines(shapes, coordDistances, arcs, opts) {
  opts = opts || {};
  profileStart('medial:collectSites');
  var sites = collectSites(shapes, coordDistances, arcs, opts.getScale);
  profileEnd('medial:collectSites');
  if (!sites || sites.coords.length < 3) return null;
  if (profileEnabled()) {
    message('[medial] sample sites: ' + sites.coords.length);
  }
  profileStart('medial:computeSegments');
  var medial = computeMedialSegments(sites, coordDistances, sites.index);
  profileEnd('medial:computeSegments');
  if (medial.segments.length === 0) return null;
  // Stitch the individual Voronoi edges (2-point segments that meet at shared
  // circumcenters) into maximal polylines so the medial axis can be simplified
  // and injected as connected paths rather than a swarm of tiny stubs.
  profileStart('medial:assembleChains');
  var chains = assembleChains(medial.segments, medial.coords);
  profileEnd('medial:assembleChains');
  profileStart('medial:recenter');
  chains.forEach(function(chain) {
    chain.points = recenterMedialChain(chain.points, sites.index);
  });
  profileEnd('medial:recenter');
  if (opts.smooth) {
    profileStart('medial:smooth');
    chains.forEach(function(chain) {
      // Smoothing uses one kernel width for the whole chain (see
      // smoothMedialChain), so on a channel whose width varies it can bow the
      // line out of the narrow stretches; re-center again to pull it back.
      chain.points = recenterMedialChain(smoothMedialChain(chain.points, sites.index),
        sites.index);
    });
    profileEnd('medial:smooth');
  }
  // Extend each chain's unconnected endpoints outward along their terminal tangent.
  // A medial chain is a cut-line: it only subdivides a contested buffer tile if it
  // spans from boundary to boundary, so the mosaic builder keeps it (an end that
  // terminates in a tile's interior is acyclic and detachAcyclicArcs prunes the
  // whole path). The sampled-site Voronoi stops a fraction of the site spacing
  // short of where two source rings meet (the gap pinches shut), leaving that end
  // dangling INSIDE the buffer. Extending past the source boundary lets the cut
  // node against it; the overshoot lands outside the contested region and is
  // self-pruned. Without this, a whole river-gap tile is left uncut and assigned
  // wholesale to one feature (e.g. the Columbia between Oregon and Washington).
  // (Endpoints that are connected to other chains are not extended: these lines
  // would divide the surrounding area into many unneeded tiles.)
  var extendDist = 0;
  for (var di = 0; di < coordDistances.length; di++) {
    if (coordDistances[di] > extendDist) extendDist = coordDistances[di];
  }
  // Local gap partitioning joins multi-owner junctions before extending only
  // the remaining outer endpoints; it opts out of this blanket extension.
  if (extendDist > 0 && !opts.no_extend) {
    chains.forEach(function(chain) {
      extendChainEndpoints(chain, extendDist, sites.index);
    });
  }
  return {
    type: 'MultiLineString',
    coordinates: chains.map(function(chain) { return chain.points; })
  };
}

// Extend a chain past its unconnected endpoints, so the cut-line pokes out of the
// contested tile at each end and nodes against the enclosing boundary.
function extendChainEndpoints(chain, len, ctx) {
  if (chain.points.length < 2) return;
  if (!chain.closedEnd) {
    chain.points = extendChain(chain.points, chain, len, ctx);
  }
  if (!chain.closedStart) {
    chain.points = extendChain(chain.points.reverse(), chain, len, ctx).reverse();
  }
}

// Extend the end of a chain. If the end is in an area where the gap between two
// polygons gets wider, the line follows the middle of the gap to the edge of the
// overlap. The edges of the two buffers meet at this point; a line that misses it by a
// small distance would leave an opening between the area belonging to one polygon and
// the area belonging to the other.
// At other ends (e.g. where a gap closes), the line gets extended by @len in the same
// direction. Zero-length terminal segments are left unchanged.
function extendChain(points, chain, len, ctx) {
  var n = points.length;
  var i = n - 1;
  var traced, end;
  var inner = points;
  var p;
  // The last vertices of a chain are often outside the overlap
  while (i > 0 && !pointIsInOverlap(points[i], chain, ctx)) {
    p = pointIsInOverlap(points[i - 1], chain, ctx) ? null :
      findOverlapOnSegment(points[i - 1], points[i], chain, ctx);
    if (p) {
      inner = points.slice(0, i).concat([p]);
      break;
    }
    i--;
  }
  if (i > 0 || pointIsInOverlap(points[0], chain, ctx)) {
    traced = traceChainEnd(inner, i, chain, ctx);
    if (traced) return inner.slice(0, i).concat(traced);
  }
  end = projectPast(points[n - 1], points[n - 2], len * scaleAt(ctx, points[n - 1][1]));
  return end ? points.concat([end]) : points;
}

// i: index of the vertex to start from
function traceChainEnd(points, i, chain, ctx) {
  var p = points[i];
  var a = ctx.tree.findNearestInFeature(p[0], p[1], Infinity, chain.f1);
  var b = ctx.tree.findNearestInFeature(p[0], p[1], Infinity, chain.f2);
  var minDist = Math.max(a.dist, b.dist) / 2;
  var j = i - 1;
  var dx, dy, from, to, res;
  segmentFoot(ctx.seg, a.id, p[0], p[1], footA);
  segmentFoot(ctx.seg, b.id, p[0], p[1], footB);
  // The line should be perpendicular to a line between the nearest points on the two
  // polygons. (The last segments of a chain can be jagged, so they are only used for
  // choosing between the two opposite directions.)
  dx = footB[1] - footA[1];
  dy = footA[0] - footB[0];
  if (dx === 0 && dy === 0) return null;
  while (j > 0 && getPointDistance(points[j], p) < minDist) j--;
  if (i === 0) {
    // only the first vertex is inside the overlap
    from = p;
    to = points[1];
  } else {
    from = points[j];
    to = p;
  }
  if (dx * (to[0] - from[0]) + dy * (to[1] - from[1]) > 0) {
    res = traceBisector(p, Math.atan2(dy, dx), chain.f1, chain.f2, ctx);
  } else {
    res = traceBisector(p, Math.atan2(-dy, -dx), chain.f2, chain.f1, ctx);
  }
  return res.complete ? res.points : null;
}

function getPointDistance(a, b) {
  var dx = a[0] - b[0], dy = a[1] - b[1];
  return Math.sqrt(dx * dx + dy * dy);
}

function pointIsInOverlap(p, chain, ctx) {
  var scale = scaleAt(ctx, p[1]);
  return getFeatureDistance(p, chain.f1, ctx) < ctx.radii[chain.f1] * scale &&
    getFeatureDistance(p, chain.f2, ctx) < ctx.radii[chain.f2] * scale;
}

// Find a point inside the overlap on (or next to) a segment that ends outside the
// overlap. (A long segment can cross a narrow overlap, leaving no vertices inside it, and
// a smoothed line can miss a very narrow overlap by a small distance.)
// Returns null if no point is found.
function findOverlapOnSegment(a, b, chain, ctx) {
  var dx = b[0] - a[0], dy = b[1] - a[1];
  var len2 = dx * dx + dy * dy;
  var t = 0.5;
  var p, near1, near2;
  if (!(len2 > 0)) return null;
  for (var i = 0; i < 4; i++) {
    p = [a[0] + t * dx, a[1] + t * dy];
    if (pointIsInOverlap(p, chain, ctx)) return p;
    // move to the point between the nearest parts of the two polygons
    near1 = ctx.tree.findNearestInFeature(p[0], p[1], Infinity, chain.f1);
    near2 = ctx.tree.findNearestInFeature(p[0], p[1], Infinity, chain.f2);
    segmentFoot(ctx.seg, near1.id, p[0], p[1], footA);
    segmentFoot(ctx.seg, near2.id, p[0], p[1], footB);
    p = [(footA[0] + footB[0]) / 2, (footA[1] + footB[1]) / 2];
    t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
    if (!(t > 0 && t < 1)) return null;
    if (pointIsInOverlap(p, chain, ctx)) return p;
  }
  return null;
}

function getFeatureDistance(p, id, ctx) {
  return ctx.tree.findNearestInFeature(p[0], p[1], Infinity, id).dist;
}

// Point at distance @len beyond @from, going away from @toward (i.e. continuing
// the from->beyond ray that the toward->from segment defines). Returns null for a
// degenerate (coincident) segment.
function projectPast(from, toward, len) {
  var dx = from[0] - toward[0];
  var dy = from[1] - toward[1];
  var d = Math.sqrt(dx * dx + dy * dy);
  if (d === 0) return null;
  return [from[0] + dx / d * len, from[1] + dy / d * len];
}

// Build the medial-construction triangles for the -buffer debug-delaunay option
// as a GeometryCollection of triangle polygons. collectSites returns only the
// contested sites, so the Delaunay is already the per-region mesh from which the
// medial axis is derived; this keeps the triangles whose circumcenter is an
// actual medial vertex. A triangle qualifies when it has a cross-feature edge
// within buffer reach AND its circumcenter lies inside the overlap
// (circumradius <= reach). The second test drops the long, thin triangles that
// span a ribbon's concave bends: their circumcenters are wild and the medial
// computation discards their segments, so showing them would just add spurious
// spans. Returns null when nothing bridges two features.
export function buildInterFeatureDelaunay(shapes, coordDistances, arcs, getScale) {
  var sites = collectSites(shapes, coordDistances, arcs, getScale);
  if (!sites || sites.coords.length < 3) return null;
  var coords = sites.coords;
  var owner = sites.owner;
  var triangles = Delaunator.from(coords).triangles;
  var geometries = [];
  for (var i = 0; i < triangles.length; i += 3) {
    var ia = triangles[i], ib = triangles[i + 1], ic = triangles[i + 2];
    var reach = Math.max(
      bridgingReach(ia, ib, coords, owner, coordDistances, sites.index),
      bridgingReach(ib, ic, coords, owner, coordDistances, sites.index),
      bridgingReach(ic, ia, coords, owner, coordDistances, sites.index));
    if (reach <= 0) continue; // no contested edge
    var a = coords[ia], b = coords[ib], c = coords[ic];
    var cc = circumcenter(a, b, c);
    if (!cc) continue; // degenerate (near-collinear)
    var rx = cc[0] - a[0], ry = cc[1] - a[1];
    if (rx * rx + ry * ry > reach * reach) continue; // wild circumcenter
    geometries.push({
      type: 'Polygon',
      coordinates: [[
        [a[0], a[1]], [b[0], b[1]], [c[0], c[1]], [a[0], a[1]]
      ]]
    });
  }
  if (geometries.length === 0) return null;
  return {type: 'GeometryCollection', geometries: geometries};
}

// Buffer reach (sum of the two source radii) of edge (i, j) if its endpoints are
// different features and close enough for their buffers to overlap -- the same
// test computeMedialSegments uses to decide whether an edge's bisector is a
// contested medial edge. Returns 0 when the edge does not bridge features.
function bridgingReach(i, j, coords, owner, coordDistances, ctx) {
  if (owner[i] === owner[j]) return 0;
  var dx = coords[i][0] - coords[j][0];
  var dy = coords[i][1] - coords[j][1];
  var reach = (coordDistances[owner[i]] + coordDistances[owner[j]]) *
    scaleAt(ctx, coords[i][1]);
  return Math.sqrt(dx * dx + dy * dy) <= reach ? reach : 0;
}

// Stitch 2-point medial segments into maximal polylines. The medial network is
// a graph whose vertices are the Delaunay triangles' circumcenters: every
// segment endpoint is a vertex id indexing @coords, so adjacent edges that meet
// at a shared circumcenter share an id directly -- no coordinate hashing needed.
// Degree-2 vertices lie mid-path; degree-1 (hull-ray ends) and degree-3+ (where
// 3+ features meet) vertices are junctions. Each returned chain runs between two
// junctions (or around an isolated loop).
// A degree-2 vertex is also a junction if its edges divide different pairs of
// features (this happens if the third edge was left out, because it is not inside
// an overlap). The path can turn sharply at this kind of vertex; smoothing the
// corner would pull the line away from it and leave an opening between two areas.
//
// Returns an array of {points, f1, f2, closedStart, closedEnd} objects. f1 and f2 are
// the ids of the features on either side. closedStart and
// closedEnd are true if the chain is connected to another chain.
function assembleChains(segments, coords) {
  var nodes = new Array(coords.length);
  function getNode(id) {
    var n = nodes[id];
    if (!n) { n = nodes[id] = {coord: coords[id], edges: []}; }
    return n;
  }
  var edges = segments.map(function(seg) {
    var a = getNode(seg[0]);
    var b = getNode(seg[1]);
    var edge = {a: a, b: b, used: false,
      f1: Math.min(seg[2], seg[3]), f2: Math.max(seg[2], seg[3])};
    a.edges.push(edge);
    b.edges.push(edge);
    return edge;
  });
  function other(edge, node) {
    return edge.a === node ? edge.b : edge.a;
  }
  function isMidpoint(node) {
    var e = node.edges;
    return e.length === 2 && e[0].f1 === e[1].f1 && e[0].f2 === e[1].f2;
  }
  function walk(start, firstEdge) {
    var chain = [start.coord];
    var node = start;
    var edge = firstEdge;
    while (true) {
      edge.used = true;
      node = other(edge, node);
      chain.push(node.coord);
      if (!isMidpoint(node)) break; // junction or dangling end
      var next = node.edges[0] === edge ? node.edges[1] : node.edges[0];
      if (next.used) break; // closed loop back to start
      edge = next;
    }
    return {
      points: chain,
      f1: firstEdge.f1,
      f2: firstEdge.f2,
      closedStart: start.edges.length > 1,
      closedEnd: node.edges.length > 1
    };
  }
  var chains = [];
  // Chains anchored at junctions / dangling ends first...
  for (var id = 0; id < nodes.length; id++) {
    var node = nodes[id];
    if (!node || isMidpoint(node)) continue;
    node.edges.forEach(function(edge) {
      if (!edge.used) chains.push(walk(node, edge));
    });
  }
  // ...then any remaining all-degree-2 loops.
  edges.forEach(function(edge) {
    if (!edge.used) chains.push(walk(edge.a, edge));
  });
  return chains;
}

// Gaussian smoothing distance for a medial chain, as a fraction of the local
// channel half-width (see smoothMedialChain). The shared smoother widens this
// distance into its kernel (window several times wider), so a small fraction
// keeps the smoothed centerline well inside the channel -- the smoothed line
// deviates from the raw medial by roughly this fraction of the half-width --
// while still averaging out the discrete-sampling zigzag. 0.4 measured a worst-
// case deviation of ~0.3 of the half-width across buffer distances from 8 to
// 80 km on the Columbia gap.
var MEDIAL_SMOOTH_CLEARANCE_FACTOR = 0.1;

// Replace the discrete-sampling zigzag of a raw medial polyline with a smooth
// centerline using the shared scale-aware Gaussian low-pass filter.
//
// The smoothing distance is keyed to the medial's own local clearance (its
// distance to the nearest source = the channel half-width, read from the segment
// index), NOT to the buffer distance. This decoupling is deliberate: in fill-gaps
// a user may pick a buffer distance far larger than the actual gaps (to be sure
// the gaps close), and a distance-keyed kernel would then be wide enough to bow
// the medial clean out of a narrow channel and mispartition it. Keyed to the
// channel width, the kernel is always proportional to the channel it smooths.
//
// Planar (the medial is constructed in planar coordinate space), no corner
// preservation (a medial axis between two features has no structural corners,
// and the zigzag we want gone would read as corners), and gain=0 -- the
// curvature-correction term (gain>0) has a transition-band overshoot that would
// re-amplify the very zigzag we are removing. Open-path endpoints are preserved
// exactly, so extendChainEndpoints' terminal-tangent extension still works.
function smoothMedialChain(points, index) {
  var n = points.length;
  if (n < 3) return points;
  var xx = new Float64Array(n);
  var yy = new Float64Array(n);
  var clearances = [];
  for (var i = 0; i < n; i++) {
    xx[i] = points[i][0];
    yy[i] = points[i][1];
    var c = clearanceAt(index, points[i][0], points[i][1]);
    if (isFinite(c)) clearances.push(c);
  }
  var halfWidth = findMedian(clearances); // NaN when no clearance was measured
  var dist = halfWidth * MEDIAL_SMOOTH_CLEARANCE_FACTOR;
  if (!(dist > 0)) return points; // no measurable channel -- leave raw
  var res = smoothArcCoords(xx, yy, {
    tolerance: dist,
    method: 'gaussian',
    spherical: false,
    closed: false,
    keepCorners: false,
    gain: 0
  });
  var out = [];
  for (i = 0; i < res.xx.length; i++) out.push([res.xx[i], res.yy[i]]);
  return out.length >= 2 ? out : [points[0], points[n - 1]];
}

// Distance from (x, y) to the nearest source segment of any feature -- the
// medial clearance, i.e. the local channel half-width. Infinity if no segment is
// near or the index is absent.
function clearanceAt(index, x, y) {
  return index ? nearestSegment(index, x, y, -1).dist : Infinity;
}

// A medial vertex counts as off-center when its distance to the nearer bank
// falls below this fraction of its distance to the opposite bank (1 = exactly
// centered). Where a channel narrows past the site spacing the sampled Voronoi
// can no longer resolve it: the triangles spanning the neck are slivers whose
// circumcenters land on, or beyond, one bank, so the assembled chain zigzags
// from side to side instead of running down the middle. Finer sampling cannot
// cure this -- a channel that pinches to a point has zero width while the
// spacing has a floor (see spacingFromGap) -- so the geometry is corrected
// afterwards instead. 0.5 leaves the well-sampled interior (measured balance
// ~0.9) untouched and catches the zigzag (~0.1 and below).
var MEDIAL_BALANCE_TOLERANCE = 0.5;

// Pull medial vertices that are off-center, or have slipped inside a source
// polygon, back onto the local centerline: each is replaced by the midpoint of
// its nearest footpoint on either bank. That midpoint is equidistant from the two
// banks by construction and lies between them, so it stays inside the channel
// however narrow it gets; where the channel pinches shut both footpoints converge
// on the neck and the line passes straight through it rather than bouncing off
// the sides.
//
// Valid vertices are left exactly as sampled, so a well-resolved channel keeps
// its true Voronoi geometry. Chain endpoints are also left alone: they sit
// outside the overlap on purpose (hull rays, junction ends) so the cut-line can
// reach the enclosing boundary, and re-centering them would pull the cut back
// inside the tile it has to span.
export function recenterMedialChain(points, ctx) {
  if (!ctx || points.length < 3) return points;
  points = straightenChainTails(points, ctx);
  if (points.length < 3) return points;
  var out = [points[0]];
  for (var i = 1; i < points.length - 1; i++) {
    var p = recenteredVertex(ctx, points[i]);
    // Successive off-center vertices can re-center onto the same neck point;
    // keep one copy so the chain has no zero-length segments.
    if (!samePoint(p, out[out.length - 1])) out.push(p);
  }
  var last = points[points.length - 1];
  if (!samePoint(last, out[out.length - 1])) out.push(last);
  return out.length >= 2 ? removeSpikes(out) : points;
}

// Remove interior vertices where a path doubles back on itself. A line between two
// polygons never does this, but moving vertices one at a time can change the order of
// the vertices along the line.
var MIN_SPIKE_COS = Math.cos(150 * Math.PI / 180);
function removeSpikes(points) {
  var out = [points[0]];
  for (var i = 1; i < points.length; i++) {
    // (removing a vertex can expose another spike)
    while (out.length > 1 && isSpike(out[out.length - 2], out[out.length - 1], points[i])) {
      out.pop();
    }
    if (!samePoint(points[i], out[out.length - 1])) out.push(points[i]);
  }
  return out.length >= 2 ? out : points;
}

function isSpike(a, b, c) {
  var abx = b[0] - a[0], aby = b[1] - a[1];
  var bcx = c[0] - b[0], bcy = c[1] - b[1];
  var len2 = (abx * abx + aby * aby) * (bcx * bcx + bcy * bcy);
  return abx * bcx + aby * bcy < MIN_SPIKE_COS * Math.sqrt(len2);
}

// Straighten the runs of vertices at each end of a chain that lie inside a
// source polygon. Such a vertex cannot be a medial point (its distance to that
// polygon's boundary would be 0), and it cannot be re-centered either: these
// runs trail past the mouth of a gap, where the banks converge into a border the
// medial construction deliberately does not see (a shared arc partitions any
// overlap by itself, so collectCandidateArcPaths prunes it), leaving no channel
// to center them in. They are not dropped, because a chain has to poke out past
// the gap it divides to node against the enclosing boundary (see
// extendChainEndpoints): the run is collapsed to one straight segment, which
// keeps the chain's reach and loses only its wandering.
function straightenChainTails(points, ctx) {
  var last = points.length - 1;
  var lo = 0, hi = last;
  while (lo < hi && insideAnyPolygon(ctx, points[lo])) lo++;
  while (hi > lo && insideAnyPolygon(ctx, points[hi])) hi--;
  if (hi - lo < 1) return points; // no interior vertex survives: leave it alone
  if (lo === 0 && hi === last) return points;
  var out = points.slice(lo, hi + 1);
  if (lo > 0) out.unshift(points[0]);
  if (hi < last) out.push(points[last]);
  return out;
}

function insideAnyPolygon(ctx, p) {
  var near = nearestSegment(ctx, p[0], p[1], -1);
  return near.id !== -1 && insideOwnerPolygon(ctx.seg, near.id, p[0], p[1]);
}

// @p re-centered between its two nearest banks, or @p itself when it is already
// a valid centerline point or only one feature is in range.
var footA = [0, 0], footB = [0, 0]; // scratch, not retained
function recenteredVertex(ctx, p) {
  var near = nearestSegment(ctx, p[0], p[1], -1);
  if (near.id === -1) return p;
  var far = nearestSegment(ctx, p[0], p[1], ctx.seg.feat[near.id]);
  if (far.id === -1) return p;
  // Only a pair of banks within their combined buffer reach forms a channel this
  // vertex could be the centerline of. Past the mouth of a gap the opposite bank
  // can be arbitrarily far away, and pulling the vertex to the midpoint of that
  // pair would move it hundreds of metres off any boundary.
  var reach = (ctx.radii[ctx.seg.feat[near.id]] + ctx.radii[ctx.seg.feat[far.id]]) *
    scaleAt(ctx, p[1]);
  if (far.dist > reach) return p;
  var offCenter = near.dist < far.dist * MEDIAL_BALANCE_TOLERANCE;
  if (!offCenter && !insideOwnerPolygon(ctx.seg, near.id, p[0], p[1])) return p;
  segmentFoot(ctx.seg, near.id, p[0], p[1], footA);
  segmentFoot(ctx.seg, far.id, p[0], p[1], footB);
  return [(footA[0] + footB[0]) / 2, (footA[1] + footB[1]) / 2];
}

// True when (x, y) lies on the interior side of indexed segment @s, i.e. inside
// the feature that owns it. Source rings are traversed with the polygon interior
// on their right, and seg.side records whether the stored segment direction
// matches its owner's traversal, so the sign of the cross product places the
// point. Judged against the point's nearest segment, this is the test that
// catches a medial vertex thrown out of a pinching gap into a neighbouring
// polygon -- distance cannot: such a vertex is a channel width behind one bank
// and two channel widths from the other, the same ratio as a merely off-center
// point still inside the channel. A true medial vertex is never inside a source
// polygon (its distance to that polygon's boundary would be 0).
function insideOwnerPolygon(seg, s, x, y) {
  var dx = seg.x1[s] - seg.x0[s], dy = seg.y1[s] - seg.y0[s];
  var cross = dx * (y - seg.y0[s]) - dy * (x - seg.x0[s]);
  return cross * seg.side[s] < 0;
}

// The nearest source segment to (x, y), skipping segments owned by @excludeFeat
// (-1 excludes nothing). id is -1 if there is no segment within the largest possible
// distance between two features with overlapping buffers.
function nearestSegment(ctx, x, y, excludeFeat) {
  return ctx.tree.findNearest(x, y, 2 * ctx.maxRadius * scaleAt(ctx, y), excludeFeat);
}

// Closest point to (x, y) on indexed segment @s, clamped to its endpoints,
// written into @out.
function segmentFoot(seg, s, x, y, out) {
  var ax = seg.x0[s], ay = seg.y0[s];
  var dx = seg.x1[s] - ax, dy = seg.y1[s] - ay;
  var len2 = dx * dx + dy * dy;
  var t = len2 > 0 ? ((x - ax) * dx + (y - ay) * dy) / len2 : 0;
  if (t < 0) t = 0;
  if (t > 1) t = 1;
  out[0] = ax + t * dx;
  out[1] = ay + t * dy;
}

function samePoint(a, b) {
  return a[0] === b[0] && a[1] === b[1];
}

// Boundary sample spacing as a fraction of the local gap width: smaller gives a
// smoother medial axis (more sites) in narrow channels. 0.5 keeps the spacing
// at most half the gap, so a channel of width w has at least two samples per
// bank across it.
var GAP_FACTOR = 0.5;

// Gaps narrower than this fraction of the buffer distance are treated as
// "touching" (at or below the buffer's positional tolerance, ~1%): no medial is
// densified there, since the shared source boundary already partitions the
// overlap. This keeps coincident mosaic borders from flooding the triangulation
// with collinear sites while leaving real channels (the Columbia is ~3% of the
// buffer distance) fully sampled.
var TOUCHING_GAP_FRACTION = 0.002;

// Boundary arcs that could bound a gap, found from the layer topology: in a
// shared-arc polygon mosaic an interior border between two features is one arc
// used once forward and once reversed, so the source boundary already
// partitions any buffer overlap there and it needs no medial. An arc used in
// only one direction is an external boundary, an inlet edge, or a hole edge --
// the only places a gap can be. Pruning the shared borders here drops the bulk
// of a dense mosaic (most county/state borders are shared) before any distance
// work; keptSites' distance test still separates the real gaps from the open
// external boundary, so inputs whose coincident borders are NOT shared arcs
// (each polygon carries its own copy) still come out correct, just less pruned.
// Returns one open path per candidate arc, tagged with its owner feature.
export function collectCandidateArcPaths(shapes, coordDistances, arcs) {
  var n = arcs.size();
  var fwd = new Int32Array(n).fill(-1);
  var rev = new Int32Array(n).fill(-1);
  for (var s = 0; s < shapes.length; s++) {
    var shape = shapes[s];
    if (!shape || !(coordDistances[s] > 0)) continue;
    for (var p = 0; p < shape.length; p++) {
      var ids = shape[p];
      for (var k = 0; k < ids.length; k++) {
        var id = ids[k];
        if (id < 0) { if (rev[~id] === -1) rev[~id] = s; }
        else if (fwd[id] === -1) fwd[id] = s;
      }
    }
  }
  var paths = [];
  for (var i = 0; i < n; i++) {
    var f = fwd[i], r = rev[i];
    if (f === -1 && r === -1) continue; // arc not used by a buffered feature
    if (f !== -1 && r !== -1) continue; // shared interior border -- not a gap
    var pts = arcCoords(arcs, i);
    // forward records whether the owner traverses the arc in the stored
    // direction, which is what fixes the interior side of its segments (see
    // insideOwnerPolygon).
    if (pts.length >= 2) {
      paths.push({owner: f !== -1 ? f : r, points: pts, forward: f !== -1});
    }
  }
  return paths;
}

function arcCoords(arcs, arcId) {
  var iter = arcs.getArcIter(arcId);
  var pts = [];
  while (iter.hasNext()) pts.push([iter.x, iter.y]);
  return pts;
}

// Gather labeled Voronoi sites from the gap-candidate boundary arcs (see
// collectCandidateArcPaths) of the buffered features.
//
// Those arcs are sampled adaptively: where two features run close together
// (e.g. the opposite banks of a narrow river) the boundary is sampled finely so
// the medial axis tracks the channel centerline instead of zigzagging between
// the banks; where features are far apart the spacing relaxes to the buffer
// distance. The local gap width is measured directly to the candidate boundary
// segments (computeVertexGaps), driving the densification in a single pass.
function collectSites(shapes, coordDistances, arcs, getScale) {
  if (!arcs) return null;
  var paths = collectCandidateArcPaths(shapes, coordDistances, arcs);
  if (paths.length < 2) return null;

  // Assign every candidate vertex a stable id (vid) so a per-vertex gap can be
  // looked up while densifying its segments.
  var verts = buildVertexLayout(paths);
  if (verts.count < 2) return null;
  var totalLen = ringsLength(paths.map(function(p) { return p.points; }));
  // Spacing floor: totalLen/MAX_SITES is the simple-mosaic floor (keeps small
  // inputs stable and near-coincident borders from over-sampling), but it is
  // capped at a fraction of the buffer distance so a large mosaic keeps adaptive
  // headroom instead of flattening onto maxSpacing. When the cap binds, fitCoarsen
  // is what bounds the actual site total.
  var maxDistance = 0;
  for (var ci = 0; ci < coordDistances.length; ci++) {
    if (coordDistances[ci] > maxDistance) maxDistance = coordDistances[ci];
  }
  var spacingFloor = Math.min(totalLen / MAX_SITES,
    maxDistance * FLOOR_DISTANCE_FRACTION);

  // Sample spacing is proportional to the local gap (gap * GAP_FACTOR * coarsen),
  // floored at spacingFloor and capped at the buffer distance, so the narrowest
  // channels (a river between two states) get the finest sampling and wide
  // overlaps the coarsest. coarsen scales the whole distribution up just enough
  // to fit the site budget on dense mosaics (counties), keeping narrow channels
  // proportionally finer than wide ones; on sparse inputs it stays 1 (fully
  // adaptive). The per-vertex gap is computed directly from the boundary geometry
  // in a single pass, then we densify once.
  var index = buildSegmentIndex(verts, coordDistances, getScale);
  var gaps = computeVertexGaps(index, verts, coordDistances);
  // No contested channel anywhere: every vertex is either out of reach of every
  // other feature (open coast) or within the touching threshold of one (where the
  // source boundary already partitions). densify + Delaunay would only allocate
  // sites that keptSites then discards, so stop here. Single-feature inputs and
  // mosaics whose features are all farther than a buffer-diameter apart take this
  // path; a mosaic with even one real gap continues.
  if (!hasContestedGap(gaps, maxDistance)) return null;
  var coarsen = fitCoarsen(verts, gaps, coordDistances, spacingFloor, index);
  var sites = densifyVertices(verts, gaps, coordDistances, spacingFloor, coarsen, index);
  // Triangulate only the sites bordering a real gap. Its medial segments come
  // exclusively from cross-feature edges, and the well-shaped triangles that
  // bridge a gap have their apex within reach too (a far apex makes a thin
  // triangle whose wild circumcenter is filtered out, or a hull edge that is
  // extrapolated as an outward ray). Dropping the touching interior borders and
  // the no-feature coastline shrinks the one remaining Delaunay and avoids
  // building a redundant medial where the source boundary already partitions.
  var kept = keptSites(sites, index, coordDistances);
  // Keep the segment index with the sites so computeMedialSegments can re-measure
  // the true source gap when the sample-pair proximity test is too coarse.
  kept.index = index;
  return kept;
}

function scaleAt(ctx, y) {
  return ctx && ctx.getScale ? ctx.getScale(y) : 1;
}

// Index the boundary segments, for measuring distances to the source polygons.
// getScale: see buildInterFeatureMedialLines()
// Returns null if all of the buffer distances are zero.
export function buildSegmentIndex(verts, coordDistances, getScale) {
  var maxRadius = coordDistances.reduce(function(memo, d) { return Math.max(memo, d); }, 0);
  if (!(maxRadius > 0)) return null;
  var seg = {x0: [], y0: [], x1: [], y1: [], feat: [], side: []};
  verts.paths.forEach(function(path) {
    var pts = path.points;
    var side = path.forward === false ? -1 : 1;
    for (var i = 0; i + 1 < pts.length; i++) {
      seg.x0.push(pts[i][0]); seg.y0.push(pts[i][1]);
      seg.x1.push(pts[i + 1][0]); seg.y1.push(pts[i + 1][1]);
      seg.feat.push(path.owner);
      seg.side.push(side);
    }
  });
  return {
    seg: seg,
    tree: new SegmentTree(seg),
    radii: coordDistances,
    maxRadius: maxRadius,
    sameRadius: coordDistances.every(function(d) { return d === maxRadius; }),
    getScale: getScale || null
  };
}

// The channel width at (x, y): distance to the nearest different-feature segment
// within their combined reach, or Infinity if none. Works for any point, not
// just original vertices, so a long edge whose endpoints are out of reach but
// whose middle crosses a gap is still measured correctly at the interior sites.
export function gapAtPoint(ctx, x, y, feat, reachF) {
  var scale = scaleAt(ctx, y);
  var getReach = ctx.sameRadius ? null : function(id) {
    return reachF + ctx.radii[id] * scale;
  };
  return ctx.tree.findNearest(x, y, reachF + ctx.maxRadius * scale, feat, getReach).dist;
}

// Local gap at each original vertex (drives adaptive sampling, see
// segmentSpacing). Measuring straight to the boundary segments yields the true
// gap in a single pass, replacing the old triangulate -> estimate-gap ->
// re-densify refinement loop that existed only because a coarse sampling can't
// see a narrow gap (its nearest cross-feature SAMPLE is far).
function computeVertexGaps(ctx, verts, coordDistances) {
  profileStart('medial:segmentGaps');
  var gaps = filledArray(verts.count, Infinity);
  if (ctx) {
    verts.paths.forEach(function(path) {
      var pts = path.points;
      var vids = path.vids;
      var feat = path.owner;
      var reachF = coordDistances[feat];
      for (var k = 0; k < vids.length; k++) {
        var g = gapAtPoint(ctx, pts[k][0], pts[k][1], feat,
          reachF * scaleAt(ctx, pts[k][1]));
        if (g < gaps[vids[k]]) gaps[vids[k]] = g;
      }
    });
  }
  profileEnd('medial:segmentGaps');
  return gaps;
}

// True when medial vertex c lies in the buffer overlap of features fp and fq:
// within fp's radius of an fp-owned source segment AND within fq's radius of an
// fq-owned source segment. Measured against the actual source segments via the
// index, so it is correct regardless of how coarsely the banks were sampled --
// unlike the sample-pair distance, which overestimates the gap when the nearest
// samples on opposite banks are staggered or far from the true closest approach.
// Slack on each reach when rescuing a cross-feature edge whose sample endpoints
// fell outside the cheap proximity test. It absorbs the discretization of the
// medial graph near a pinch point: the connecting Voronoi edge is bounded by the
// site spacing (capped at the buffer distance), so a genuinely contested edge can
// run up to ~1.5x reach and its medial vertices can land a similar fraction
// outside the overlap. 1.3 covers the worst real case observed (~1.18) with
// headroom, while spurious edges between sites contested with *other* features
// miss by far more (>=1.5 or have no nearby source segment) and stay pruned.
var MEDIAL_OVERLAP_SLACK = 1.3;

function medialVertexInOverlap(ctx, c, fp, fq, rp, rq) {
  var sp = rp * MEDIAL_OVERLAP_SLACK, sq = rq * MEDIAL_OVERLAP_SLACK;
  return ctx.tree.findNearestInFeature(c[0], c[1], sp, fp).id !== -1 &&
    ctx.tree.findNearestInFeature(c[0], c[1], sq, fq).id !== -1;
}

// Keep only the sites that border a real gap: a different feature within reach
// (finite gap) but farther than the touching threshold. These are the only sites
// that can shape the medial axis. Touching/coincident interior borders (gap ~ 0,
// the shared source boundary already partitions them) and the no-feature
// coastline (gap = Infinity) are dropped, so the Delaunay covers just the
// genuine gaps -- no triangulation is wasted on borders that need no medial.
// The gap is measured per site (not per vertex) so a long edge whose endpoints
// fall out of reach but whose middle crosses a gap keeps its interior points.
function keptSites(sites, ctx, coordDistances) {
  profileStart('medial:contested');
  var result = {coords: [], owner: [], origin: []};
  if (!ctx) {
    profileEnd('medial:contested');
    return result;
  }
  var coords = sites.coords, owner = sites.owner, origin = sites.origin;
  for (var i = 0; i < coords.length; i++) {
    var feat = owner[i];
    var reach = coordDistances[feat] * scaleAt(ctx, coords[i][1]);
    var g = gapAtPoint(ctx, coords[i][0], coords[i][1], feat, reach);
    if (isFinite(g) && g > reach * TOUCHING_GAP_FRACTION) {
      result.coords.push(coords[i]);
      result.owner.push(feat);
      result.origin.push(origin[i]);
    }
  }
  profileEnd('medial:contested');
  return result;
}

function ringsLength(rings) {
  var sum = 0;
  rings.forEach(function(points) {
    for (var i = 1; i < points.length; i++) {
      var dx = points[i][0] - points[i - 1][0];
      var dy = points[i][1] - points[i - 1][1];
      sum += Math.sqrt(dx * dx + dy * dy);
    }
  });
  return sum;
}

function filledArray(n, v) {
  var a = new Float64Array(n);
  a.fill(v);
  return a;
}

// Flatten the candidate arc paths into a vertex layout: one entry per path
// carrying its owner feature, its points, and a stable id (vid) for each vertex,
// so densifyVertices can re-sample using a per-vid gap estimate. Each candidate
// arc is an open polyline (every coordinate is a vertex, no wrap-around); a
// closed ring made of a single arc arrives with its first point repeated at the
// end, so treating it as open still covers the full loop.
function buildVertexLayout(paths) {
  var layout = [];
  var count = 0;
  paths.forEach(function(path) {
    var points = path.points;
    var m = points.length;
    if (m < 2) return;
    var vids = [];
    for (var i = 0; i < m; i++) vids.push(count++);
    layout.push({owner: path.owner, points: points, vids: vids, forward: path.forward});
  });
  return {paths: layout, count: count};
}

// True when any vertex borders a real gap: within reach of another feature, but
// farther than the touching threshold. Matching keptSites' keep rule, so when
// this is false every densified site would be discarded and there is nothing for
// the medial to cut.
export function hasContestedGap(gaps, maxDistance) {
  var touch = maxDistance * TOUCHING_GAP_FRACTION;
  for (var i = 0; i < gaps.length; i++) {
    if (isFinite(gaps[i]) && gaps[i] > touch) return true;
  }
  return false;
}

// The spacing for a path segment: the tighter of its two endpoints' gap-derived
// spacings (so a segment straddling a narrowing gap samples at the finer rate).
// Infinity means "do not densify" (see spacingFromGap). The middle of the segment is
// also measured in two cases where neither endpoint shows that there is a gap:
// - both endpoints are open coast, but the segment is long enough that its middle
//   could still pass within reach of another feature.
// - both endpoints touch another feature (e.g. a small country with one coastal edge
//   between two shared borders). The endpoints are not used as sites, so without
//   sites in the middle, there would be no lines dividing this feature from others.
function segmentSpacing(path, k, gaps, maxSpacing, spacingFloor, coarsen, ctx) {
  var gA = gaps[path.vids[k]], gB = gaps[path.vids[k + 1]];
  var sA = spacingFromGap(gA, maxSpacing, spacingFloor, coarsen);
  var sB = spacingFromGap(gB, maxSpacing, spacingFloor, coarsen);
  var s = Math.min(sA, sB);
  var minGap = maxSpacing * TOUCHING_GAP_FRACTION;
  var touching = gA < minGap && gB < minGap;
  if (!ctx || isFinite(s) && !touching) return s;
  var a = path.points[k], b = path.points[k + 1];
  var dx = b[0] - a[0], dy = b[1] - a[1];
  var len = Math.sqrt(dx * dx + dy * dy);
  // (if a segment is shorter than this, its endpoints give the same result)
  if (len <= 2 * (touching ? minGap : maxSpacing)) return s;
  var midGap = getMidpointGap(path, k, maxSpacing, ctx);
  if (!touching) return spacingFromGap(midGap, maxSpacing, spacingFloor, coarsen);
  if (!isFinite(midGap) || midGap < minGap) return s;
  return Math.min(spacingFromGap(midGap, maxSpacing, spacingFloor, coarsen), len / 2);
}

function getMidpointGap(path, k, reach, ctx) {
  var a = path.points[k], b = path.points[k + 1];
  if (!path.midGaps) path.midGaps = [];
  if (path.midGaps[k] === undefined) {
    path.midGaps[k] = gapAtPoint(ctx, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2,
      path.owner, reach);
  }
  return path.midGaps[k];
}

// Re-sample every candidate path: emit each original vertex (tagged with its
// vid) plus interior points spaced by the local gap-derived spacing (see
// segmentSpacing). Paths are open, so the last vertex has no following segment.
// Open-coast segments (both endpoints out of reach of every other feature) are
// not densified -- keptSites would discard those interior points, and densifying
// them at spacing = buffer distance is what used to emit tens of millions of
// sites along a nationwide coastline. A segment with one contested endpoint
// still densifies at that endpoint's rate, so a channel that pinches shut is
// sampled into its mouth. Long open-coast edges are midpoint-probed (see
// segmentSpacing) so a contested channel whose bounding edges lack a vertex
// within reach is still sampled.
export function densifyVertices(verts, gaps, coordDistances, spacingFloor, coarsen, ctx) {
  var coords = [];
  var owner = [];
  var origin = []; // vid for original vertices, -1 for interpolated points
  verts.paths.forEach(function(path) {
    var maxSpacing = coordDistances[path.owner];
    var m = path.vids.length;
    for (var k = 0; k < m; k++) {
      var a = path.points[k];
      coords.push([a[0], a[1]]);
      owner.push(path.owner);
      origin.push(path.vids[k]);
      if (k + 1 >= m) continue; // open path: no segment past the last vertex
      var b = path.points[k + 1];
      var scale = scaleAt(ctx, a[1]);
      var s = segmentSpacing(path, k, gaps, maxSpacing * scale, spacingFloor * scale,
        coarsen, ctx);
      var dx = b[0] - a[0], dy = b[1] - a[1];
      var len = Math.sqrt(dx * dx + dy * dy);
      // s == Infinity for open-coast segments (see spacingFromGap): skip
      if (s > 0 && isFinite(s) && len > s) {
        var steps = Math.floor(len / s);
        for (var t = 1; t <= steps; t++) {
          var f = t / (steps + 1);
          coords.push([a[0] + dx * f, a[1] + dy * f]);
          owner.push(path.owner);
          origin.push(-1);
        }
      }
    }
  });
  return {coords: coords, owner: owner, origin: origin};
}

// Spacing used to densify a segment endpoint. Open coast (no other feature
// within reach) returns Infinity so densifyVertices emits no interior points --
// those sites cannot shape the medial and used to dominate the site count on
// large inputs. Touching/coincident borders keep the coarse buffer-distance
// spacing (the source boundary already partitions them; fine sampling would only
// flood the triangulation with collinear sites). Real gaps densify at a fraction
// of the local width, floored and capped.
export function spacingFromGap(gap, maxSpacing, spacingFloor, coarsen) {
  if (!isFinite(gap)) return Infinity;
  // A gap at or below the buffer's positional tolerance means the two features
  // effectively touch: there is no contested channel to run a medial down, and
  // the shared source boundary already partitions the overlap. Densifying it
  // would only flood a coincident border with collinear sites (millions of them
  // on a clean topological mosaic), so leave it at the coarse spacing.
  if (gap < maxSpacing * TOUCHING_GAP_FRACTION) return maxSpacing;
  var s = gap * GAP_FACTOR * coarsen;
  if (s > maxSpacing) s = maxSpacing;
  if (s < spacingFloor) s = spacingFloor;
  return s;
}

// Predicted total site count for a given coarsen, matching densifyVertices'
// emission rule exactly (one site per original vertex plus floor(len/spacing)
// interior points per segment). Pure counting, no Delaunay -- cheap enough to
// binary-search coarsen against. Counts pre-keep sites (the densification work),
// which is what coarsen actually bounds.
function predictSiteCount(verts, gaps, coordDistances, spacingFloor, coarsen, ctx) {
  var total = verts.count; // every original vertex is emitted
  verts.paths.forEach(function(path) {
    var maxSpacing = coordDistances[path.owner];
    var m = path.vids.length;
    for (var k = 0; k + 1 < m; k++) {
      var a = path.points[k];
      var scale = scaleAt(ctx, a[1]);
      var s = segmentSpacing(path, k, gaps, maxSpacing * scale, spacingFloor * scale,
        coarsen, ctx);
      var b = path.points[k + 1];
      var dx = b[0] - a[0], dy = b[1] - a[1];
      var len = Math.sqrt(dx * dx + dy * dy);
      if (s > 0 && isFinite(s) && len > s) total += Math.floor(len / s);
    }
  });
  return total;
}

// Smallest coarsen (>= 1) whose predicted site count fits SITE_BUDGET. Site
// count decreases monotonically as coarsen grows (spacing widens), so binary
// search converges; capped because near-coincident gaps (gap ~ 0) can't be
// thinned by coarsen and are bounded by spacingFloor instead.
function fitCoarsen(verts, gaps, coordDistances, spacingFloor, ctx) {
  if (predictSiteCount(verts, gaps, coordDistances, spacingFloor, 1, ctx) <= SITE_BUDGET) {
    return 1;
  }
  var lo = 1, hi = 1024;
  if (predictSiteCount(verts, gaps, coordDistances, spacingFloor, hi, ctx) > SITE_BUDGET) {
    return hi; // even fully coarsened we can't fit; accept the floor-bounded count
  }
  for (var i = 0; i < 20; i++) {
    var mid = (lo + hi) / 2;
    if (predictSiteCount(verts, gaps, coordDistances, spacingFloor, mid, ctx) > SITE_BUDGET) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return hi;
}

function nextHalfedge(e) {
  return e % 3 === 2 ? e - 2 : e + 1;
}

function triangleOfEdge(e) {
  return Math.floor(e / 3);
}

function computeMedialSegments(sites, coordDistances, ctx) {
  var coords = sites.coords;
  var owner = sites.owner;
  profileStart('medial:delaunay');
  var del = Delaunator.from(coords);
  profileEnd('medial:delaunay');
  var triangles = del.triangles;
  var halfedges = del.halfedges;
  var ntri = triangles.length / 3;
  // Medial-graph vertex coords, indexed by id. Triangle t's circumcenter is
  // vertex id t (so the three medial edges meeting at it share that id without
  // coordinate hashing); hull-ray ends are appended with fresh ids.
  var verts = new Array(ntri);
  var i;
  for (i = 0; i < ntri; i++) {
    verts[i] = circumcenter(
      coords[triangles[3 * i]],
      coords[triangles[3 * i + 1]],
      coords[triangles[3 * i + 2]]);
  }
  var segments = [];
  for (var e = 0; e < triangles.length; e++) {
    var opp = halfedges[e];
    var p = triangles[e];
    var q = triangles[nextHalfedge(e)];
    var fp = owner[p], fq = owner[q];
    if (fp === fq) continue;
    var dx = coords[p][0] - coords[q][0];
    var dy = coords[p][1] - coords[q][1];
    var siteDist = Math.sqrt(dx * dx + dy * dy);
    var scale = scaleAt(ctx, coords[p][1]);
    var rp = coordDistances[fp] * scale, rq = coordDistances[fq] * scale;
    var reach = rp + rq;
    var t1 = triangleOfEdge(e);
    var c1 = verts[t1];
    if (!c1) continue; // degenerate (near-collinear) triangle
    // Sites within the sum of their radii are accepted directly; this is the
    // common, cheap case. When they are farther apart, the bisector might still
    // be contested -- the nearest sample pair overestimates the true source gap
    // where banks are sampled coarsely or staggered. Re-measure the actual gap
    // at the medial vertex against the source segments (the index) and rescue the
    // edge if it really lies in the buffer overlap. Without the rescue the medial
    // axis fragments at such spots, leaving the equidistant cut wall open so the
    // overlap face is never subdivided and a whole contested corridor is assigned
    // to one feature (a feature wrapping a neighbor's enclosed island).
    var near = siteDist <= reach;
    if (opp === -1) {
      // Hull edge: the Voronoi edge here is an unbounded ray (the bisector of
      // two sites on the convex hull). Emit it as an outward ray from the
      // circumcenter so the medial line reaches and crosses the buffer
      // boundary -- otherwise an interior medial segment that ends at this
      // circumcenter would dangle inside a tile and be pruned, leaving no cut.
      // The excess outside the buffers is trimmed by detachAcyclicArcs.
      addVoronoiEdge(p, q, t1, -1, coords[triangles[nextHalfedge(nextHalfedge(e))]], rp, rq, near);
      continue;
    }
    // interior edge: emit once (at the lower halfedge index)
    if (opp < e) continue;
    var t2 = triangleOfEdge(opp);
    var c2 = verts[t2];
    if (!c2) continue;
    addVoronoiEdge(p, q, t1, t2, null, rp, rq, near);
  }
  return {segments: segments, coords: verts};

  // Add the Voronoi edge between sites p and q
  // v1, v2: ids of the vertices at either end; v2 is -1 if the edge is a ray that goes
  //   outwards from the hull of the sites, away from @third (a point)
  // rp, rq: buffer distances
  // near: the sites are close enough for the buffers to overlap (if false, the source
  //   polygons are measured; see above)
  // The ends of an edge can be extremely far away, if the sites are almost in a straight
  // line (e.g. if two polygons are side by side along a straight coast). The part of the
  // edge near the sites may still be needed for dividing an overlap, so the edge is
  // clipped instead of being left out.
  function addVoronoiEdge(p, q, v1, v2, third, rp, rq, near) {
    var a = coords[p], b = coords[q];
    var mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    var nx = a[1] - b[1], ny = b[0] - a[0]; // direction of the edge
    var len = Math.sqrt(nx * nx + ny * ny);
    var maxDist = 3 * (rp + rq);
    var d1, d2;
    if (!(len > 0)) return;
    nx /= len;
    ny /= len;
    if (third && nx * (mx - third[0]) + ny * (my - third[1]) < 0) {
      nx = -nx;
      ny = -ny;
    }
    // distances along the edge from the point between the two sites
    d1 = getOffset(verts[v1]);
    d2 = third ? Infinity : getOffset(verts[v2]);
    if (d1 > maxDist && d2 > maxDist || d1 < -maxDist && d2 < -maxDist) return;
    d1 = Math.max(-maxDist, Math.min(d1, maxDist));
    d2 = Math.max(-maxDist, Math.min(d2, maxDist));
    // The point on the edge that is nearest to the sites is also tested, because an edge
    // can cross a narrow overlap and end on either side of it.
    if (!near && !(ctx && (inOverlap(d1) || inOverlap(d2) ||
        d1 * d2 < 0 && inOverlap(0)))) return;
    segments.push([
      Math.abs(d1) === maxDist ? addVertex(d1) : v1,
      Math.abs(d2) === maxDist ? addVertex(d2) : v2,
      owner[p], owner[q]
    ]);

    function getOffset(v) {
      return (v[0] - mx) * nx + (v[1] - my) * ny;
    }

    function getPoint(d) {
      return [mx + nx * d, my + ny * d];
    }

    function addVertex(d) {
      return verts.push(getPoint(d)) - 1;
    }

    function inOverlap(d) {
      return medialVertexInOverlap(ctx, getPoint(d), owner[p], owner[q], rp, rq);
    }
  }
}

function circumcenter(a, b, c) {
  var ax = a[0], ay = a[1], bx = b[0], by = b[1], cx = c[0], cy = c[1];
  var d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (d === 0 || !isFinite(d)) return null;
  var a2 = ax * ax + ay * ay;
  var b2 = bx * bx + by * by;
  var c2 = cx * cx + cy * cy;
  var ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d;
  var uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d;
  if (!isFinite(ux) || !isFinite(uy)) return null;
  return [ux, uy];
}
