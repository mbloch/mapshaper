import Flatbush from 'flatbush';
import { pointSegDistSq2 } from '../geom/mapshaper-basic-geom';

var SEGMENTS_PER_CHUNK = 16;

// Get a function for finding which polygon is nearest to a point that is outside
// all of the polygons.
//
// paths: array of {owner: <shape id>, ids: <array of arc ids>} objects, containing the
//   parts of polygon boundaries that are not shared with another polygon
// areas: areas of polygons, for breaking ties
//
// Returned function:
//   maxDist: expected upper limit of the distance to the nearest polygon
//   filter: (optional) function for excluding polygons
//   returns a shape id or -1 if no polygon is found
//
export function getNearestPolygonFunction(paths, arcs, areas) {
  var chunks = getSegmentChunks(paths, arcs);
  var index;
  if (chunks.length === 0) return function() { return -1; };
  index = new Flatbush(chunks.length);
  chunks.forEach(function(o) {
    index.add(o.xmin, o.ymin, o.xmax, o.ymax);
  });
  index.finish();

  return function(x, y, maxDist, filter) {
    var r = maxDist / 64;
    var chunkFilter = filter ? function(i) { return filter(chunks[i].owner); } : undefined;
    var owner;
    // Every segment within r of the point is found by searching a box with a
    // half-width of r, so the search is finished if the nearest one is within r.
    for (var i = 0; i < 6; i++) {
      owner = findNearest(x, y, r, chunkFilter);
      if (owner > -1) return owner;
      r *= 4; // (final radius is 16 * maxDist)
    }
    return findNearest(x, y, Infinity, chunkFilter);
  };

  // Returns -1 if nothing is found within a distance of r
  function findNearest(x, y, r, chunkFilter) {
    var ids = index.search(x - r, y - r, x + r, y + r, chunkFilter);
    var bestDist = Infinity, bestId = -1;
    ids.forEach(function(i) {
      var chunk = chunks[i];
      var dist = Math.sqrt(getDistanceSq(x, y, chunk.coords));
      var tol = bestId == -1 ? 0 : 1e-6 * Math.max(dist, bestDist);
      if (chunk.owner == bestId) {
        bestDist = Math.min(dist, bestDist);
      } else if (dist < bestDist - tol ||
          dist <= bestDist + tol && hasPriority(chunk.owner, bestId)) {
        bestId = chunk.owner;
        bestDist = dist;
      }
    });
    return bestDist <= r ? bestId : -1;
  }

  function hasPriority(a, b) {
    return areas[a] > areas[b] || areas[a] == areas[b] && a < b;
  }
}

function getDistanceSq(x, y, coords) {
  var min = Infinity, d2;
  for (var i = 0; i < coords.length - 2; i += 2) {
    d2 = pointSegDistSq2(x, y, coords[i], coords[i + 1], coords[i + 2], coords[i + 3]);
    if (d2 < min) min = d2;
  }
  return min;
}

function getSegmentChunks(paths, arcs) {
  var chunks = [];
  paths.forEach(function(path) {
    var iter = arcs.getShapeIter(path.ids);
    var chunk = null;
    var x, y;
    while (iter.hasNext()) {
      x = iter.x;
      y = iter.y;
      if (chunk) addPoint(chunk, x, y);
      if (!chunk || chunk.coords.length > SEGMENTS_PER_CHUNK * 2) {
        chunk = {owner: path.owner, coords: [], xmin: x, ymin: y, xmax: x, ymax: y};
        chunks.push(chunk);
        addPoint(chunk, x, y);
      }
    }
  });
  return chunks.filter(function(o) { return o.coords.length > 2; });
}

function addPoint(chunk, x, y) {
  chunk.coords.push(x, y);
  if (x < chunk.xmin) chunk.xmin = x;
  if (x > chunk.xmax) chunk.xmax = x;
  if (y < chunk.ymin) chunk.ymin = y;
  if (y > chunk.ymax) chunk.ymax = y;
}
