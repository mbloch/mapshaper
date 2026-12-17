import { fitCurveThroughKnots } from '../curves/mapshaper-curve-fit';

// Places labels along lines, as MapLibre does for symbol layers with
// symbol-placement: line, and converts each label into the knots of a
// mapshaper path label (a multipoint feature; see svg-label-paths.mjs).
//
// All coordinates are frame pixels, with y down.

// At a junction of three or more lines with the same label, two lines are
// joined only if one continues the other within this angle
var MAX_JOIN_DEVIATION = 60 * Math.PI / 180;
// how far into a line its direction at a junction is measured, in pixels
var DIRECTION_DISTANCE = 10;
var MAX_KNOTS = 12;

// Joins lines that share an end into longer lines, so that a road made of
// several features (split where a bridge or a one-way section begins, say)
// gets labels spaced along its whole length, as MapLibre's mergeLines() does.
// Where three or more lines meet, the lines that continue each other most
// nearly straight are joined.
// @lines array of paths, each an array of [x, y] points
// Returns an array of paths
export function mergeLabelLines(lines) {
  var nodes = new Map();
  var links = lines.map(function() { return [null, null]; });
  var visited = [];
  var chains = [];
  lines.forEach(function(path, i) {
    addEnd(i, 0);
    addEnd(i, 1);
  });
  nodes.forEach(pairEnds);
  lines.forEach(function(path, i) {
    if (!visited[i] && (!links[i][0] || !links[i][1])) {
      chains.push(walk(i, links[i][0] ? 1 : 0));
    }
  });
  lines.forEach(function(path, i) {
    if (!visited[i]) chains.push(walk(i, 0)); // a loop
  });
  return chains;

  function addEnd(i, end) {
    var path = lines[i];
    var p = end === 0 ? path[0] : path[path.length - 1];
    var key = p[0] + ',' + p[1];
    if (!nodes.has(key)) nodes.set(key, []);
    nodes.get(key).push({line: i, end: end, dir: getEndDirection(path, end)});
  }

  function pairEnds(ends) {
    var pairs = [];
    var paired = [];
    var i, j;
    for (i = 0; i < ends.length; i++) {
      for (j = i + 1; j < ends.length; j++) {
        if (ends[i].line == ends[j].line) continue; // the two ends of a loop
        pairs.push({a: i, b: j, deviation: Math.PI - getAngleBetween(ends[i].dir, ends[j].dir)});
      }
    }
    pairs.sort(function(p, q) { return p.deviation - q.deviation; });
    pairs.forEach(function(p) {
      var a = ends[p.a], b = ends[p.b];
      if (paired[p.a] || paired[p.b]) return;
      if (ends.length > 2 && p.deviation > MAX_JOIN_DEVIATION) return;
      paired[p.a] = paired[p.b] = true;
      links[a.line][a.end] = b;
      links[b.line][b.end] = a;
    });
  }

  // Follows linked lines, starting with line @i entered at its end @end
  function walk(i, end) {
    var chain = [];
    var next;
    while (i !== null && !visited[i]) {
      visited[i] = true;
      appendPath(chain, end === 0 ? lines[i] : lines[i].slice().reverse());
      next = links[i][1 - end];
      i = next ? next.line : null;
      end = next ? next.end : 0;
    }
    return chain;
  }
}

function appendPath(chain, path) {
  for (var i = chain.length > 0 ? 1 : 0; i < path.length; i++) {
    chain.push(path[i]);
  }
}

// Unit vector pointing from an end of a path into the path
function getEndDirection(path, end) {
  var n = path.length;
  var p = end === 0 ? path[0] : path[n - 1];
  var dist = 0, q = p, prev = p, i, step;
  for (i = 1; i < n && dist < DIRECTION_DISTANCE; i++) {
    q = end === 0 ? path[i] : path[n - 1 - i];
    dist += Math.hypot(q[0] - prev[0], q[1] - prev[1]);
    prev = q;
  }
  step = Math.hypot(q[0] - p[0], q[1] - p[1]);
  return step > 0 ? [(q[0] - p[0]) / step, (q[1] - p[1]) / step] : [0, 0];
}

function getAngleBetween(u, v) {
  return Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1])));
}

export function getCumulativeLengths(path) {
  var lengths = [0];
  for (var i = 1; i < path.length; i++) {
    lengths.push(lengths[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  }
  return lengths;
}

// Distances along a line of the centers of its labels: one every @spacing
// pixels, spread evenly over the line, or one at the middle if @center is
// true. A label must fit on the line.
export function getLineLabelAnchors(lineLength, labelLength, spacing, center) {
  var anchors = [];
  var n, step, c, k;
  if (!(lineLength >= labelLength)) return anchors;
  if (center) return [lineLength / 2];
  n = Math.max(1, Math.floor(lineLength / spacing));
  step = lineLength / n;
  for (k = 0; k < n; k++) {
    c = step * (k + 0.5);
    if (c - labelLength / 2 >= 0 && c + labelLength / 2 <= lineLength) {
      anchors.push(c);
    }
  }
  return anchors;
}

// Returns a function that tells whether a symbol with text @text at point @p
// is closer than @minDistance to an earlier symbol with the same text, and
// remembers the symbol if it isn't. Like MapLibre, this keeps broken pieces of
// a road and parallel carriageways from each getting their own label.
export function getRepeatTest(minDistance) {
  var index = new Map();
  return function(text, p) {
    var points = index.get(text);
    if (!points) index.set(text, points = []);
    for (var i = 0; i < points.length; i++) {
      if (Math.hypot(p[0] - points[i][0], p[1] - points[i][1]) < minDistance) return true;
    }
    points.push(p);
    return false;
  };
}

// Lines with their cumulative lengths, longest first, so that symbols are
// spaced along the main stretches of a road before its shorter pieces
export function sortLinesByLength(lines) {
  return lines.map(function(line) {
    var lengths = getCumulativeLengths(line);
    return {line: line, lengths: lengths, length: lengths[lengths.length - 1]};
  }).sort(function(a, b) {
    return b.length - a.length;
  });
}

// The part of a path between distances @s0 and @s1 along it
// @lengths cumulative lengths of the path (see getCumulativeLengths())
export function getSubPath(path, lengths, s0, s1) {
  var out = [getPointAt(path, lengths, s0)];
  for (var i = 0; i < path.length; i++) {
    if (lengths[i] > s0 && lengths[i] < s1) out.push(path[i]);
  }
  out.push(getPointAt(path, lengths, s1));
  return out;
}

export function getPointAt(path, lengths, s) {
  var i = findSegment(lengths, s), t, a, b;
  a = path[i - 1];
  b = path[i];
  t = lengths[i] > lengths[i - 1] ? (s - lengths[i - 1]) / (lengths[i] - lengths[i - 1]) : 0;
  t = Math.max(0, Math.min(1, t));
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
}

// Direction of a path at distance @s along it, in degrees clockwise from the
// +x axis (frame pixels have y down)
export function getDirectionAt(path, lengths, s) {
  var i = findSegment(lengths, s);
  var a = path[i - 1], b = path[i];
  return Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
}

// Index of the end of the segment at distance @s
function findSegment(lengths, s) {
  var i = 1;
  while (i < lengths.length - 1 && lengths[i] < s) i++;
  return i;
}

// Whether the path turns by no more than @maxAngle (radians) within any
// stretch of @windowSize pixels, as in MapLibre's checkMaxAngle(): text on a
// sharper bend would be illegible
export function checkMaxAngle(path, windowSize, maxAngle) {
  var lengths = getCumulativeLengths(path);
  var turns = [];
  var sum = 0, start = 0, i, a1, a2, da;
  for (i = 1; i < path.length - 1; i++) {
    a1 = Math.atan2(path[i][1] - path[i - 1][1], path[i][0] - path[i - 1][0]);
    a2 = Math.atan2(path[i + 1][1] - path[i][1], path[i + 1][0] - path[i][0]);
    da = Math.abs(a2 - a1);
    if (da > Math.PI) da = 2 * Math.PI - da;
    if (lengths[i] == lengths[i - 1] || lengths[i + 1] == lengths[i]) da = 0; // repeated point
    turns.push({dist: lengths[i], angle: da});
  }
  for (i = 0; i < turns.length; i++) {
    sum += turns[i].angle;
    while (turns[i].dist - turns[start].dist > windowSize) {
      sum -= turns[start++].angle;
    }
    if (sum > maxAngle) return false;
  }
  return true;
}

// Text reads along its path, so a path that runs right to left (in pixels)
// is reversed to keep the text upright
export function keepUpright(path) {
  return path[path.length - 1][0] < path[0][0] ? path.slice().reverse() : path;
}

// Knots of a curve that follows @path to within @tolerance pixels: starting
// with the ends of the path, the point of the path farthest from the curve
// fitted through the knots is added until the curve is close enough (or the
// knots reach a limit, for a path that cannot be followed closely).
// Returns an array of [x, y] knots
export function fitLabelKnots(path, tolerance) {
  var lengths = getCumulativeLengths(path);
  var total = lengths[lengths.length - 1];
  var samples = getPathSamples(path, lengths, tolerance);
  var knots = [{dist: 0, point: path[0]}, {dist: total, point: path[path.length - 1]}];
  var curve, worst, i;
  while (knots.length < MAX_KNOTS) {
    curve = fitCurveThroughKnots(getPoints(knots), tolerance / 10);
    worst = findFarthestSample(samples, curve);
    if (worst.distance <= tolerance && getMaxDistance(curve, path) <= tolerance) break;
    if (worst.distance <= tolerance) {
      // the curve bulges away from a path that it passes close to everywhere:
      // divide the longest stretch between knots
      worst = getLongestInterval(knots);
      worst = {dist: worst, point: getPointAt(path, lengths, worst)};
    }
    for (i = 1; i < knots.length && knots[i].dist < worst.dist; i++);
    if (knots[i - 1].dist == worst.dist) break;
    knots.splice(i, 0, {dist: worst.dist, point: worst.point});
  }
  return getPoints(knots);
}

function getPoints(knots) {
  return knots.map(function(k) { return [k.point[0], k.point[1]]; });
}

// The vertices of a path, plus points between them, no more than @step apart
function getPathSamples(path, lengths, step) {
  var samples = [];
  var i, n, j, s;
  for (i = 0; i < path.length; i++) {
    if (i > 0) {
      n = Math.floor((lengths[i] - lengths[i - 1]) / step);
      for (j = 1; j <= n; j++) {
        s = lengths[i - 1] + (lengths[i] - lengths[i - 1]) * j / (n + 1);
        samples.push({dist: s, point: getPointAt(path, lengths, s)});
      }
    }
    samples.push({dist: lengths[i], point: path[i]});
  }
  return samples;
}

function findFarthestSample(samples, curve) {
  var worst = {distance: 0, dist: 0, point: null};
  samples.forEach(function(o) {
    var d = getDistanceToPath(o.point, curve);
    if (d > worst.distance) {
      worst = {distance: d, dist: o.dist, point: o.point};
    }
  });
  return worst;
}

function getMaxDistance(points, path) {
  var max = 0;
  points.forEach(function(p) {
    max = Math.max(max, getDistanceToPath(p, path));
  });
  return max;
}

function getLongestInterval(knots) {
  var best = 0, mid = 0, i, len;
  for (i = 1; i < knots.length; i++) {
    len = knots[i].dist - knots[i - 1].dist;
    if (len > best) {
      best = len;
      mid = (knots[i].dist + knots[i - 1].dist) / 2;
    }
  }
  return mid;
}

function getDistanceToPath(p, path) {
  var best = Infinity;
  var i, ax, ay, dx, dy, len2, t;
  for (i = 1; i < path.length; i++) {
    ax = path[i - 1][0];
    ay = path[i - 1][1];
    dx = path[i][0] - ax;
    dy = path[i][1] - ay;
    len2 = dx * dx + dy * dy;
    t = len2 > 0 ? Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / len2)) : 0;
    best = Math.min(best, Math.hypot(p[0] - ax - t * dx, p[1] - ay - t * dy));
  }
  return best;
}

// Collision boxes for text centered on a path: squares of side @height,
// centered on the path every half @height, covering @textLength pixels of
// the path's middle. Returns an array of [xmin, ymin, xmax, ymax].
export function getPathLabelBoxes(path, textLength, height) {
  var lengths = getCumulativeLengths(path);
  var total = lengths[lengths.length - 1];
  var step = height / 2;
  var s0 = (total - textLength) / 2;
  var n = Math.max(1, Math.ceil(textLength / step));
  var boxes = [];
  var i, p;
  for (i = 0; i <= n; i++) {
    p = getPointAt(path, lengths, s0 + textLength * i / n);
    boxes.push([p[0] - height / 2, p[1] - height / 2, p[0] + height / 2, p[1] + height / 2]);
  }
  return boxes;
}

// Boxes that only touch don't overlap
export function boxesOverlap(a, b) {
  return a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
}
