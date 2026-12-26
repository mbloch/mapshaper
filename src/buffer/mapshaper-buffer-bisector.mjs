// Step size of a line, as a fraction of the buffer distance. Steps are smaller
// close to the polygons, where the line may need to turn more sharply.
var MIN_STEP = 0.005;
var MAX_STEP = 0.1;
var MAX_STEPS = 200;
var BISECTIONS = 10;

// Make a line that follows the points that are equally far from two polygons, until
// it is outside the overlap between their buffers.
//
// p: starting point (should be about equally far from both polygons)
// angle: initial direction of the line
// idA: id of the polygon on the right side of the line
// idB: id of the polygon on the left side of the line
// index: see buildSegmentIndex()
// Returns {points, complete}; complete is false if the line didn't get to the edge of
//   the overlap.
export function traceBisector(p, angle, idA, idB, index) {
  var radius = Math.min(index.radii[idA], index.radii[idB]);
  var line = [p];
  var length = 0, dist = 0, i, step, bufferDist;
  for (i = 0; i < MAX_STEPS; i++) {
    bufferDist = radius * (index.getScale ? index.getScale(p[1]) : 1);
    dist = Math.min(getDistance(p, idA), getDistance(p, idB));
    if (dist > bufferDist * 1.1) {
      return {points: line, complete: true};
    }
    step = Math.max(dist * 0.5, length * 0.1, bufferDist * MIN_STEP);
    step = Math.min(step, bufferDist * MAX_STEP);
    angle = getNextAngle(p, angle, step);
    p = movePoint(p, angle, step);
    length += step;
    line.push(p);
  }
  return {points: line, complete: false};

  // Find the direction in which a step of a given size leads to a point that is
  // equally far from both polygons.
  function getNextAngle(p, angle, step) {
    var maxTurn = Math.PI * 0.6;
    var lo = angle - maxTurn, hi = angle + maxTurn;
    var mid = angle;
    // Any direction may be ok if a shared corner is the nearest part of both
    // polygons. In this case, the line continues in the same direction.
    var minDiff = step * 1e-6;
    var diff = getDiff(p, angle, step);
    if (Math.abs(diff) < minDiff || getDiff(p, lo, step) >= 0 ||
        getDiff(p, hi, step) <= 0) return angle;
    for (var i = 0; i < BISECTIONS && Math.abs(diff) >= minDiff; i++) {
      if (diff < 0) lo = mid;
      else hi = mid;
      mid = (lo + hi) / 2;
      diff = getDiff(p, mid, step);
    }
    return mid;
  }

  function getDiff(p, angle, step) {
    var p2 = movePoint(p, angle, step);
    return getDistance(p2, idA) - getDistance(p2, idB);
  }

  function getDistance(p, id) {
    return index.tree.findNearestInFeature(p[0], p[1], Infinity, id).dist;
  }
}

function movePoint(p, angle, dist) {
  return [p[0] + Math.cos(angle) * dist, p[1] + Math.sin(angle) * dist];
}
