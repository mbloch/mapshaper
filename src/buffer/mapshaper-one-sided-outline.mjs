import Flatbush from 'flatbush';
import { bearingDegrees2D } from '../geom/mapshaper-geodesic';
import { distance2D, pointSegDistSq2, R2D } from '../geom/mapshaper-basic-geom';
import { bufferSegmentIntersection } from './mapshaper-buffer-common';

// Limits on the detail of a boundary between the two sides of a path, as a fraction
// of the buffer distance
var MIN_RAY_SPACING = 2e-3;
var MAX_BOUNDARY_ERROR = 1e-3;
var MAX_BISECTIONS = 12;

// If a ray stops at the left side of a path, shorten it by this proportion, to avoid nearly
// coincident edges. (The area next to the path is covered by the path's own rays.)
var PATH_GAP = 1e-4;

// Upper limit on the proportion (see getSegmentLimit()). This is less than half, so rays
// from both sides of a sharp bend overlap.
var MAX_PATH_GAP = 0.45;

// Make the outline of a buffer on the left side of one or more paths.
//
// The buffer is the area covered by rays that start on the left side of a path and are at
// a right angle to it. At a bend, the rays turn from one direction to the other. The length
// of a ray is the buffer distance, unless it reaches a point that is closer to the right
// side of (another part of) a path than it is to the start of the ray. Then the ray stops
// there. So a one-sided buffer never crosses the source path, and if the left side
// of one part of a path faces the right side of another part, the buffer extends halfway.
//
// A path's ends don't stop a ray: only points that are directly to the right of a segment,
// or on the outside of a bend, are considered to be on the right side of a path.
//
// paths: array of {verts, base} objects, containing the vertices of a path and the vertices
//   of the path's original line, before it was simplified
// dist: buffer distance
// o.maxError: distance between a path and its original line, as a fraction of the
//   buffer distance
// o.getOffsetPoint: function(x, y, bearing, dist)
// o.joinAngle: angle in degrees between the vertices of a round join
// o.roundCaps: add quarter-circle caps to the ends of open paths
//
// Returns an array of {ring, full} objects. The rings are clockwise, and can overlap
// themselves and each other. The buffer is the area with a positive winding number.
//   full: array of flags, for identifying edges of the ring at the full buffer distance
//   (flag i is for the edge that starts at vertex i)
export function makeLeftSideRings(paths, dist, o) {
  var segments = getPathSegments(paths);
  var getOffsetPoint = o.getOffsetPoint;
  var maxError = o.maxError || 0;
  var index = getSegmentIndex(segments);
  var output = [];
  var firstId = 0;
  paths.forEach(function(path) {
    if (path.verts.length > 1) {
      makePathRings(path, segments.slice(firstId, firstId + path.verts.length - 1));
      firstId += path.verts.length - 1;
    }
  });
  return output;

  function makePathRings(path, segs) {
    var verts = path.verts;
    var n = segs.length;
    var closed = !!segs[0].prev;
    var bands = segs.map(makeBand);
    var top = [], full = [];
    var i, join;
    if (o.roundCaps && !closed) {
      addFan(verts[0], segs[0].bearing - 180, 90);
    }
    // the join between the last and first segments of a closed path is added at the end
    for (i = 0; i < n; i++) {
      join = i > 0 ? joinBands(bands[i - 1], bands[i]) : null;
      if (join) {
        bands[i - 1].points[bands[i - 1].points.length - 1] = join;
        bands[i].points[0] = join.concat();
      }
    }
    for (i = 0; i < n; i++) {
      if (i > 0) addJoin(bands[i - 1], bands[i]);
      addPoints(bands[i].points, bands[i].full);
    }
    if (closed) {
      addJoin(bands[n - 1], bands[0]);
    } else if (o.roundCaps) {
      addFan(verts[n], segs[n - 1].bearing - 90, 90);
    }
    addRing(top, full, path.base.map(copyPoint).reverse());

    // The area on the inside of a bend is usually covered by the bands on either side
    for (i = closed ? 0 : 1; i < n; i++) {
      addInnerWedge(bands[i > 0 ? i - 1 : n - 1], bands[i]);
    }

    function addInnerWedge(a, b) {
      var angle = getTurnAngle(a.seg.bearing, b.seg.bearing);
      if (angle >= 0 || coversInnerWedge(a, angle) || coversInnerWedge(b, angle)) return;
      top = [];
      full = [];
      addFan(b.seg.a, b.seg.bearing - 90, -angle);
      addRing(top, full, [copyPoint(b.seg.a)]);
    }

    function addPoints(points, flags) {
      for (var i = 0; i < points.length; i++) {
        top.push(points[i]);
        full.push(flags[i]);
      }
    }

    function addFan(p, bearing, angle) {
      var fan = makeFan(p, bearing, angle);
      addPoints(fan.points, fan.full);
    }

    function addJoin(a, b) {
      var angle = getTurnAngle(a.seg.bearing, b.seg.bearing);
      if (b.joined) return;
      if (angle < 0) {
        // Return to the path at the inside of a bend, so each band is separate. (The
        // bands overlap each other, or they are limited by each other.)
        addPoints([copyPoint(b.seg.a)], [false]);
      } else if (angle > 0) {
        addFan(b.seg.a, a.seg.bearing - 90, angle);
      }
    }
  }

  function coversInnerWedge(band, angle) {
    return !band.limited &&
      band.height * Math.sin(Math.min(-angle, 90) / R2D) <= band.seg.length;
  }

  function addRing(top, full, base) {
    var ring = top.concat(base);
    // an edge is at the full distance if both ends are
    var flags = ring.map(function(p, i) {
      return i < full.length - 1 && full[i] && full[i + 1];
    });
    if (ring.length < 3) return;
    ring.push(copyPoint(ring[0]));
    output.push({ring: ring, full: flags});
  }

  // Get a point for connecting the outside edges of two bands where the path bends
  // slightly, or null if the bands should not be directly connected
  function joinBands(a, b) {
    var angle = getTurnAngle(a.seg.bearing, b.seg.bearing);
    var p1 = a.points, p2 = b.points;
    var p = null;
    if (a.limited || b.limited || Math.abs(angle) > 60) return null;
    if (angle > o.joinAngle * 1.5) return null;
    if (angle > 0) {
      p = getOffsetPoint(b.seg.a[0], b.seg.a[1], a.seg.bearing - 90 + angle / 2,
        dist / Math.cos(angle / 2 / R2D));
    } else {
      // The corners of the bands are left out. This is ok if they are inside the other band.
      if (a.height * Math.sin(-angle / R2D) < Math.min(a.seg.length, b.seg.length)) {
        p = angle === 0 ? p2[0] :
          bufferSegmentIntersection(p1[0], p1[p1.length - 1], p2[0], p2[p2.length - 1]);
      }
    }
    if (p) b.joined = true;
    return p ? copyPoint(p) : null;
  }

  // Get the outside edge of the area next to a segment
  function makeBand(seg) {
    var a = seg.a, b = seg.b;
    var a2 = getOffsetPoint(a[0], a[1], seg.bearing - 90, dist);
    var b2 = getOffsetPoint(b[0], b[1], seg.bearing - 90, dist);
    var height = Math.max(distance2D(a[0], a[1], a2[0], a2[1]),
      distance2D(b[0], b[1], b2[0], b2[1]));
    var breaks = [];
    var limits = findLimits(function(limit) {
      return addBandBreaks(breaks, limit, seg, a2, b2, height);
    }, getBounds([a2, b2], height), seg);
    var band = {seg: seg, height: height, limited: false, points: [a2, b2], full: [true, true]};
    var edge, delta;
    if (limits.length === 0) return band;
    // The limit can change abruptly at a breakpoint
    delta = Math.min(1e-5 * height / seg.length, 1e-3);
    breaks = breaks.reduce(function(memo, t) {
      memo.push(t - delta, t, t + delta);
      return memo;
    }, []);
    edge = traceLimits(function(t) {
      return getRay(interpolate(a, b, t), interpolate(a2, b2, t), t);
    }, breaks, limits, MIN_RAY_SPACING * height / seg.length, height, maxError);
    band.limited = edge.full.indexOf(false) > -1;
    if (band.limited) {
      band.points = edge.points;
      band.full = edge.full;
    }
    return band;
  }

  // Get the outside edge of the area between two directions from a vertex
  // bearing: starting direction
  // angle: angle in degrees, clockwise
  function makeFan(p, bearing, angle) {
    var steps = Math.max(1, Math.round(angle / o.joinAngle));
    var arc = [], breaks = [];
    var height = 0;
    var i, p2, limits;
    for (i = 0; i <= steps; i++) {
      p2 = getOffsetPoint(p[0], p[1], bearing + angle * i / steps, dist);
      height = Math.max(height, distance2D(p[0], p[1], p2[0], p2[1]));
      arc.push(p2);
    }
    limits = findLimits(function(limit) {
      return addFanBreaks(breaks, limit, p, arc, bearing, angle, height);
    }, getBounds(arc, height), null);
    if (limits.length === 0) {
      return {points: arc, full: arc.map(function() { return true; })};
    }
    for (i = 1; i < steps; i++) breaks.push(i / steps);
    return traceLimits(function(t) {
      // (rays end on the straight edges between the vertices of the arc)
      var j = Math.min(Math.floor(t * steps), steps - 1);
      return getRay(p, interpolate(arc[j], arc[j + 1], t * steps - j), t);
    }, breaks, limits, MIN_RAY_SPACING * R2D / angle, height, maxError);
  }

  // Find segments and bends that could limit the length of a group of rays
  function findLimits(test, bbox, seg) {
    var limits = [];
    index.search(bbox[0], bbox[1], bbox[2], bbox[3]).forEach(function(i) {
      var seg2 = segments[i];
      if (seg2 != seg && test({seg: seg2, bend: false})) {
        limits.push({seg: seg2, bend: false});
      }
      if (seg2.prev && seg2.leftBend && test({seg: seg2, bend: true})) {
        limits.push({seg: seg2, bend: true});
      }
    });
    return limits;
  }
}

// Get the line formed by the ends of a sequence of rays
// makeRay: function for making a ray; receives a number from 0 to 1
// breaks: places where the length of the rays may change
function traceLimits(makeRay, breaks, limits, minStep, height, maxError) {
  var points = [], full = [];
  var tt = [0, 1].concat(breaks.filter(function(t) { return t > 0 && t < 1; }));
  var prev = null, hit;
  tt.sort(function(a, b) { return a - b; });
  for (var i = 0; i < tt.length; i++) {
    if (i > 0 && tt[i] - tt[i - 1] < 1e-12) continue;
    hit = limitRay(makeRay(tt[i]), limits, maxError);
    if (prev) refine(prev, hit, 0);
    addHit(hit);
    prev = hit;
  }
  return removeExtraPoints(points, full, height * 1e-6);

  function addHit(hit) {
    points.push(hit.point);
    full.push(!hit.limit);
  }

  function refine(a, b, depth) {
    var mid, p;
    if (!a.limit && !b.limit || b.t - a.t < minStep || depth >= MAX_BISECTIONS) return;
    mid = limitRay(makeRay((a.t + b.t) / 2), limits, maxError);
    if (a.limit == b.limit && a.limit == mid.limit) {
      p = mid.point;
      if (pointSegDistSq2(p[0], p[1], a.point[0], a.point[1], b.point[0], b.point[1]) <
          Math.pow(height * MAX_BOUNDARY_ERROR, 2)) return;
    }
    refine(a, mid, depth + 1);
    addHit(mid);
    refine(mid, b, depth + 1);
  }
}

// Remove points that are (almost) on a line between the adjacent points
function removeExtraPoints(points, full, tolerance) {
  var points2 = [points[0]], full2 = [full[0]];
  var n = points.length;
  var a, b, c;
  for (var i = 1; i < n - 1; i++) {
    a = points2[points2.length - 1];
    b = points[i];
    c = points[i + 1];
    if (full2[full2.length - 1] == full[i] && full[i] == full[i + 1] &&
        pointSegDistSq2(b[0], b[1], a[0], a[1], c[0], c[1]) < tolerance * tolerance) continue;
    points2.push(b);
    full2.push(full[i]);
  }
  points2.push(points[n - 1]);
  full2.push(full[n - 1]);
  return {points: points2, full: full2};
}

function getRay(p, p2, t) {
  var len = distance2D(p[0], p[1], p2[0], p2[1]);
  return {
    t: t,
    x: p[0],
    y: p[1],
    dx: (p2[0] - p[0]) / len,
    dy: (p2[1] - p[1]) / len,
    length: len,
    end: p2
  };
}

function limitRay(ray, limits, maxError) {
  var min = Infinity, limit = null, len;
  for (var i = 0; i < limits.length; i++) {
    len = limits[i].bend ? getBendLimit(ray, limits[i].seg) :
      getSegmentLimit(ray, limits[i].seg, limits[i].seg.simplified ? maxError : 0);
    if (len < min) {
      min = len;
      limit = limits[i];
    }
  }
  if (min >= ray.length) {
    return {t: ray.t, limit: null, point: copyPoint(ray.end)};
  }
  return {t: ray.t, limit: limit, point: [ray.x + ray.dx * min, ray.y + ray.dy * min]};
}

// Get the distance along a ray to the first point that is to the right of a segment
// and is closer to the segment than to the start of the ray
// maxError: (optional) If the ray reaches the left side of the segment, stop it before it
//   can cross the original line. (fraction of the ray's length)
export function getSegmentLimit(ray, seg, maxError) {
  var tiny = ray.length * 1e-9;
  var x = ray.x - seg.a[0], y = ray.y - seg.a[1];
  // distance to the right of the segment, and the change in this distance along the ray
  var dist = x * seg.uy - y * seg.ux;
  var slope = ray.dx * seg.uy - ray.dy * seg.ux;
  var range = [0, ray.length];
  var crossing = Infinity;
  var min;
  if (dist > tiny) {
    if (slope < 0) crossing = -dist / slope;
    if (1 - slope < 1e-12) return Infinity;
    min = dist / (1 - slope);
  } else {
    // the ray starts on the left side of the segment (or on the segment)
    if (slope < 1e-9) return Infinity;
    min = Math.max(-dist / slope, 0);
    min -= Math.max(min * PATH_GAP, Math.min(min * MAX_PATH_GAP,
      ray.length * (maxError || 0) / slope));
  }
  // only consider the part of the ray that is alongside the segment
  limitRange(range, x * seg.ux + y * seg.uy + tiny, ray.dx * seg.ux + ray.dy * seg.uy);
  limitRange(range, seg.length + tiny - x * seg.ux - y * seg.uy,
    -ray.dx * seg.ux - ray.dy * seg.uy);
  // the ray may pass to the left side before it is alongside the segment
  if (range[0] > 0 && range[0] > crossing - ray.length * 1e-5) return Infinity;
  min = Math.max(min, range[0]);
  return range[1] - min > ray.length * 1e-5 ? min : Infinity;
}

// Get the distance along a ray to the first point that is on the outside of a left bend
// and is closer to the bend than to the start of the ray.
// seg: segment that starts at the bend
export function getBendLimit(ray, seg) {
  var x = seg.a[0] - ray.x, y = seg.a[1] - ray.y;
  var distSq = x * x + y * y;
  var dot = x * ray.dx + y * ray.dy;
  var range = [0, ray.length];
  var prev = seg.prev;
  var min;
  if (dot <= 0 || distSq < Math.pow(ray.length * 1e-9, 2)) return Infinity;
  min = distSq / (2 * dot);
  if (min >= ray.length) return Infinity;
  // only consider the part of the ray that is past the end of the first segment and
  // before the start of the second segment
  limitRange(range, -x * prev.ux - y * prev.uy, ray.dx * prev.ux + ray.dy * prev.uy);
  limitRange(range, x * seg.ux + y * seg.uy, -ray.dx * seg.ux - ray.dy * seg.uy);
  min = Math.max(min, range[0]);
  return range[1] - min > ray.length * 1e-5 ? min : Infinity;
}

// Reduce a range of numbers to the part where k + slope * number >= 0
function limitRange(range, k, slope) {
  if (slope > 0) {
    range[0] = Math.max(range[0], -k / slope);
  } else if (slope < 0) {
    range[1] = Math.min(range[1], -k / slope);
  } else if (k < 0) {
    range[1] = -Infinity;
  }
}

// Find the places along a segment where the length of its rays may start or stop being
// limited by another segment (or bend)
// Returns false if the rays are not limited
function addBandBreaks(breaks, limit, seg, a2, b2, height) {
  var a = seg.a, b = seg.b, p = limit.seg.a;
  // vertices: x, y, position along the segment, distance from the segment
  var poly = [[a[0], a[1], 0, 0], [a2[0], a2[1], 0, height],
    [b2[0], b2[1], 1, height], [b[0], b[1], 1, 0]];
  if (limit.bend) {
    if (pointSegDistSq2(p[0], p[1], a2[0], a2[1], b2[0], b2[1]) > height * height) return false;
    poly = clipToBend(poly, limit.seg);
    if (poly.length > 0) {
      breaks.push(((p[0] - a[0]) * seg.ux + (p[1] - a[1]) * seg.uy) / seg.length);
    }
  } else {
    poly = clipToRightSide(poly, limit.seg);
    poly = clip(poly, function(p) {
      return p[3] - getDistanceToRight(p, limit.seg);
    });
  }
  poly.forEach(function(p) { breaks.push(p[2]); });
  return poly.length > 0;
}

function addFanBreaks(breaks, limit, p, arc, bearing, angle, height) {
  var seg = limit.seg;
  var poly = [p].concat(arc);
  poly = limit.bend ? clipToBend(poly, seg) : clipToRightSide(poly, seg);
  if (poly.length === 0) return false;
  poly.forEach(function(p2) {
    if (distance2D(p[0], p[1], p2[0], p2[1]) > height * 1e-6) addBreak(p2);
  });
  // the direction in which the limit is likely to be shortest
  addBreak(limit.bend ? seg.a : [p[0] - seg.uy, p[1] + seg.ux]);
  return true;

  function addBreak(p2) {
    var delta = bearingDegrees2D(p[0], p[1], p2[0], p2[1]) - bearing;
    delta -= Math.floor(delta / 360) * 360;
    if (delta > angle) return;
    // Convert to a position along the straight edges of the arc
    var n = arc.length - 1;
    var j = Math.min(Math.floor(delta / angle * n), n - 1);
    var k1 = getCrossProduct(arc[j], p2);
    var k2 = getCrossProduct(arc[j + 1], p2);
    var t = (j + k1 / (k1 - k2)) / n;
    breaks.push(t, t - 1e-5, t + 1e-5);
  }

  function getCrossProduct(a, b) {
    return (a[0] - p[0]) * (b[1] - p[1]) - (a[1] - p[1]) * (b[0] - p[0]);
  }
}

function clipToRightSide(poly, seg) {
  poly = clip(poly, function(p) { return getDistanceToRight(p, seg); });
  poly = clip(poly, function(p) { return getDistanceAlong(p, seg); });
  return clip(poly, function(p) { return seg.length - getDistanceAlong(p, seg); });
}

function clipToBend(poly, seg) {
  poly = clip(poly, function(p) {
    return getDistanceAlong(p, seg.prev) - seg.prev.length;
  });
  return clip(poly, function(p) { return -getDistanceAlong(p, seg); });
}

function getDistanceToRight(p, seg) {
  return (p[0] - seg.a[0]) * seg.uy - (p[1] - seg.a[1]) * seg.ux;
}

function getDistanceAlong(p, seg) {
  return (p[0] - seg.a[0]) * seg.ux + (p[1] - seg.a[1]) * seg.uy;
}

// Get the part of a convex polygon where the value of a linear function is positive
function clip(poly, getValue) {
  var output = [];
  var n = poly.length;
  var positive = false;
  var values, i, j;
  if (n === 0) return poly;
  values = poly.map(getValue);
  for (i = 0; i < n; i++) {
    j = (i + 1) % n;
    if (values[i] > 0) positive = true;
    if (values[i] >= 0) output.push(poly[i]);
    if (values[i] > 0 && values[j] < 0 || values[i] < 0 && values[j] > 0) {
      output.push(interpolate(poly[i], poly[j], values[i] / (values[i] - values[j])));
    }
  }
  return positive ? output : [];
}

// Simplifying a path can have a large effect on a one-sided buffer, if part of the path
// moves to the other side of a nearby part, or if a tiny loop is removed (this can change
// a sharp left turn to a sharp right turn). So the original vertices are restored in
// these places.
// simplified: arrays of vertices, which are also in the original lines
export function restoreCriticalVertices(simplified, lines) {
  var vertices = [];
  var index;
  if (simplified.every(function(verts, i) { return verts.length == lines[i].length; })) {
    return simplified;
  }
  lines.forEach(function(line, lineId) {
    line.forEach(function(p, i) { vertices.push({p: p, line: lineId, i: i}); });
  });
  index = new Flatbush(vertices.length);
  vertices.forEach(function(o) { index.add(o.p[0], o.p[1], o.p[0], o.p[1]); });
  index.finish();
  var paths = simplified.map(function(verts, lineId) {
    var line = lines[lineId];
    var ids = findVertexIds(verts, line);
    var turns = getTurnTest(line);
    var restored = [];
    var n = ids.length - 1;
    var closed = isSamePoint(line[0], line[line.length - 1]);
    var i, h;
    for (i = 0; i < n; i++) {
      restored[i] = ids[i + 1] - ids[i] == 1 || turns.segmentIsChanged(ids[i], ids[i + 1]) ||
        isCrossed(line, lineId, ids[i], ids[i + 1]);
    }
    for (i = closed ? 0 : 1; i < n; i++) {
      h = i > 0 ? i - 1 : n - 1; // previous segment
      if (turns.bendIsChanged(ids[h], ids[h + 1], ids[i], ids[i + 1], restored[h], restored[i])) {
        restored[h] = restored[i] = true;
        i = Math.max(i - 2, closed ? -1 : 0); // recheck the previous bend
      }
    }
    return {line: line, ids: ids, restored: restored};
  });
  restoreCrossingSegments(paths);
  return paths.map(function(path) {
    var output = [];
    path.restored.forEach(function(isRestored, i) {
      var start = path.ids[i];
      output = output.concat(path.line.slice(start, isRestored ? path.ids[i + 1] : start + 1));
    });
    output.push(path.line[path.line.length - 1]);
    return output;
  });

  function isCrossed(line, lineId, start, end) {
    var ring = line.slice(start, end + 1);
    var bbox = getBounds(ring, 0);
    return index.search(bbox[0], bbox[1], bbox[2], bbox[3], function(id) {
      var o = vertices[id];
      return o.line != lineId || o.i < start || o.i > end;
    }).some(function(id) {
      var p = vertices[id].p;
      return !isSamePoint(p, ring[0]) && !isSamePoint(p, ring[ring.length - 1]) &&
        pointIsInRing(p, ring);
    });
  }
}

// Restore simplified segments that cross another segment, so the crossing doesn't move
function restoreCrossingSegments(paths) {
  var segments = [];
  var index;
  paths.forEach(function(path) {
    path.restored.forEach(function(isRestored, i) {
      segments.push({a: path.line[path.ids[i]], b: path.line[path.ids[i + 1]], path: path, i: i});
    });
  });
  index = getSegmentIndex(segments);
  segments.forEach(function(seg, id) {
    var a = seg.a, b = seg.b;
    if (seg.path.restored[seg.i]) return;
    index.search(Math.min(a[0], b[0]), Math.min(a[1], b[1]),
      Math.max(a[0], b[0]), Math.max(a[1], b[1])).forEach(function(id2) {
      var seg2 = segments[id2];
      if (id2 != id && segmentsCross(a, b, seg2.a, seg2.b)) {
        seg.path.restored[seg.i] = seg2.path.restored[seg2.i] = true;
      }
    });
  });
}

function segmentsCross(a, b, c, d) {
  return orient(a, b, c) * orient(a, b, d) < 0 && orient(c, d, a) * orient(c, d, b) < 0;
}

function orient(a, b, c) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

// Returns the index in a line of each vertex of the simplified line
function findVertexIds(verts, line) {
  var i = -1;
  return verts.map(function(p) {
    while (line[++i] != p) {}
    return i;
  });
}

// Compare the turns in a simplified line to the turns in the original line
function getTurnTest(line) {
  var bearings = [];
  var sums = [0]; // total change in direction since the first segment
  for (var i = 1; i < line.length; i++) {
    bearings.push(getBearing(i - 1, i));
    if (i > 1) sums.push(sums[i - 2] + getTurnAngle(bearings[i - 2], bearings[i - 1]));
  }

  function getBearing(i, j) {
    return bearingDegrees2D(line[i][0], line[i][1], line[j][0], line[j][1]);
  }

  // Test if the original line between two vertices contains a loop
  function segmentIsChanged(start, end) {
    var bearing = getBearing(start, end);
    return Math.abs(getTurnAngle(bearing, bearings[start]) + sums[end - 1] - sums[start] +
      getTurnAngle(bearings[end - 1], bearing)) > 1;
  }

  // Test if the change in direction between two simplified segments is different from the
  // original line (by 360 degrees)
  function bendIsChanged(a, b, c, d, firstRestored, secondRestored) {
    var bearing1 = firstRestored ? bearings[b - 1] : getBearing(a, b);
    var bearing2 = secondRestored ? bearings[c] : getBearing(c, d);
    return Math.abs(getTurnAngle(bearing1, bearing2) - getTurnAngle(bearing1, bearings[b - 1]) -
      getTurnAngle(bearings[b - 1], bearings[c]) - getTurnAngle(bearings[c], bearing2)) > 1;
  }

  return {segmentIsChanged: segmentIsChanged, bendIsChanged: bendIsChanged};
}

function isSamePoint(a, b) {
  return a[0] === b[0] && a[1] === b[1];
}

function pointIsInRing(p, ring) {
  var inside = false;
  for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    if (ring[i][1] > p[1] != ring[j][1] > p[1] && p[0] < (ring[j][0] - ring[i][0]) *
        (p[1] - ring[i][1]) / (ring[j][1] - ring[i][1]) + ring[i][0]) {
      inside = !inside;
    }
  }
  return inside;
}

function getPathSegments(paths) {
  var segments = [];
  paths.forEach(function(path) {
    var verts = path.verts;
    var n = verts.length;
    var first = segments.length;
    var ids = findVertexIds(verts, path.base);
    var closed = n > 3 && isSamePoint(verts[0], verts[n - 1]);
    var a, b, len, i;
    if (n < 2) return;
    for (i = 0; i < n - 1; i++) {
      a = verts[i];
      b = verts[i + 1];
      len = distance2D(a[0], a[1], b[0], b[1]);
      segments.push({
        a: a,
        b: b,
        ux: (b[0] - a[0]) / len,
        uy: (b[1] - a[1]) / len,
        length: len,
        bearing: bearingDegrees2D(a[0], a[1], b[0], b[1]),
        prev: i > 0 ? segments[segments.length - 1] : null, // previous segment
        leftBend: false, // path bends left at the start of the segment
        simplified: ids[i + 1] - ids[i] > 1
      });
    }
    if (closed) segments[first].prev = segments[segments.length - 1];
    for (i = first; i < segments.length; i++) {
      if (segments[i].prev) {
        segments[i].leftBend = getTurnAngle(segments[i].prev.bearing, segments[i].bearing) < 0;
      }
    }
  });
  return segments;
}

function getSegmentIndex(segments) {
  if (segments.length === 0) return null;
  var index = new Flatbush(segments.length);
  segments.forEach(function(seg) {
    index.add(Math.min(seg.a[0], seg.b[0]), Math.min(seg.a[1], seg.b[1]),
      Math.max(seg.a[0], seg.b[0]), Math.max(seg.a[1], seg.b[1]));
  });
  index.finish();
  return index;
}

// Get the change in direction at a bend, in degrees (left turns are negative)
function getTurnAngle(bearing1, bearing2) {
  var angle = bearing2 - bearing1;
  if (angle > 180) angle -= 360;
  // (a path that doubles back on itself is treated as a right turn, so the tip
  // is covered on both sides)
  if (angle < -180 + 1e-9) angle += 360;
  return angle;
}

function getBounds(points, margin) {
  var xmin = Infinity, ymin = Infinity, xmax = -Infinity, ymax = -Infinity;
  points.forEach(function(p) {
    xmin = Math.min(xmin, p[0]);
    ymin = Math.min(ymin, p[1]);
    xmax = Math.max(xmax, p[0]);
    ymax = Math.max(ymax, p[1]);
  });
  return [xmin - margin, ymin - margin, xmax + margin, ymax + margin];
}

function interpolate(a, b, k) {
  return a.map(function(val, i) { return val + (b[i] - val) * k; });
}

function copyPoint(p) {
  return [p[0], p[1]];
}
