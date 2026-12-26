import { pointSegDistSq2 } from '../geom/mapshaper-basic-geom';
import { quicksortIds } from '../paths/mapshaper-snapping';

var SEGMENTS_PER_CHUNK = 8;

// Index for finding the segment that is nearest to a point, either among the
// segments of one feature or among the segments of all other features.
//
// This is a binary tree of bounding boxes. The segments of each feature are in a
// separate subtree, so all segments of the excluded feature can be skipped at once.
// (This matters because buffers are often much larger than the distance between
// vertices; most of the segments near a point belong to the same feature as the point.)
//
// seg: object containing arrays of segment data: x0, y0, x1, y1, feat (feature id).
//   Segments from the same path should be consecutive.
//
export function SegmentTree(seg) {
  var chunks = getSegmentChunks(seg);
  var n = chunks.owner.length;
  var capacity = Math.max(2 * n, 1);
  // nodes of the tree
  var xmin = new Float64Array(capacity);
  var ymin = new Float64Array(capacity);
  var xmax = new Float64Array(capacity);
  var ymax = new Float64Array(capacity);
  var left = new Int32Array(capacity); // -1 for leaf nodes
  var right = new Int32Array(capacity); // id of a chunk of segments in leaf nodes
  var owner = new Int32Array(capacity); // -1 for nodes with more than one feature
  var nodeCount = 0;
  var featureRoots = new Map(); // feature id -> node id
  var root = build();
  // temp storage for searching
  var stack = [], stackDist = [];

  // Find the nearest segment to a point, among the segments of all features except
  // @feat (use -1 to include every feature)
  // maxDist: maximum distance
  // getReach: (optional) function for getting a different maximum distance for each
  //   feature. maxDist should be at least as large as the largest value.
  // Returns {id: <segment id>, dist: <distance>}; id is -1 if there is no segment
  //   within the maximum distance.
  this.findNearest = function(x, y, maxDist, feat, getReach) {
    return search(root, x, y, maxDist, feat, getReach || null);
  };

  // Same as above, but only among the segments of one feature
  this.findNearestInFeature = function(x, y, maxDist, feat) {
    var node = featureRoots.has(feat) ? featureRoots.get(feat) : -1;
    return search(node, x, y, maxDist, -1, null);
  };

  this.getFeatureId = function(id) {
    return seg.feat[id];
  };

  function search(node, x, y, maxDist, excluded, getReach) {
    var best = maxDist * maxDist;
    var bestId = -1;
    var size = 0;
    var d2, limit, reach, a, b, da, db;
    if (node > -1) {
      stack[0] = node;
      stackDist[0] = getBoxDistSq(node, x, y);
      size = 1;
    }
    while (size > 0) {
      node = stack[--size];
      if (stackDist[size] > best || excluded > -1 && owner[node] === excluded) continue;
      a = left[node];
      b = right[node];
      if (a > -1) {
        // visit the nearest child node first
        da = getBoxDistSq(a, x, y);
        db = getBoxDistSq(b, x, y);
        if (da < db) {
          stack[size] = b; stackDist[size++] = db;
          stack[size] = a; stackDist[size++] = da;
        } else {
          stack[size] = a; stackDist[size++] = da;
          stack[size] = b; stackDist[size++] = db;
        }
        continue;
      }
      limit = best;
      if (getReach) {
        reach = getReach(owner[node]);
        limit = Math.min(best, reach * reach);
      }
      for (var s = chunks.start[b], end = chunks.end[b]; s < end; s++) {
        d2 = pointSegDistSq2(x, y, seg.x0[s], seg.y0[s], seg.x1[s], seg.y1[s]);
        if (d2 < limit || d2 === limit && (bestId === -1 || d2 < best || s < bestId)) {
          best = limit = d2;
          bestId = s;
        }
      }
    }
    return {id: bestId, dist: bestId === -1 ? Infinity : Math.sqrt(best)};
  }

  function getBoxDistSq(i, x, y) {
    var dx = x < xmin[i] ? xmin[i] - x : (x > xmax[i] ? x - xmax[i] : 0);
    var dy = y < ymin[i] ? ymin[i] - y : (y > ymax[i] ? y - ymax[i] : 0);
    return dx * dx + dy * dy;
  }

  function build() {
    if (n === 0) return -1;
    var groups = new Map(); // feature id -> ids of leaf nodes
    for (var i = 0; i < n; i++) {
      var node = nodeCount++;
      xmin[node] = chunks.xmin[i];
      ymin[node] = chunks.ymin[i];
      xmax[node] = chunks.xmax[i];
      ymax[node] = chunks.ymax[i];
      owner[node] = chunks.owner[i];
      left[node] = -1;
      right[node] = i;
      if (!groups.has(owner[node])) groups.set(owner[node], []);
      groups.get(owner[node]).push(node);
    }
    var roots = [];
    groups.forEach(function(nodes, feat) {
      var id = combineNodes(nodes, 0, nodes.length - 1);
      featureRoots.set(feat, id);
      roots.push(id);
    });
    return combineNodes(roots, 0, roots.length - 1);
  }

  // Make a tree from an array of nodes; returns the id of the root node
  function combineNodes(nodes, lo, hi) {
    if (lo === hi) return nodes[lo];
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    var i, id;
    for (i = lo; i <= hi; i++) {
      id = nodes[i];
      if (xmin[id] < x0) x0 = xmin[id];
      if (ymin[id] < y0) y0 = ymin[id];
      if (xmax[id] > x1) x1 = xmax[id];
      if (ymax[id] > y1) y1 = ymax[id];
    }
    if (hi - lo > 1) {
      // (sorting by minimum coordinate works well enough for small boxes)
      quicksortIds(x1 - x0 > y1 - y0 ? xmin : ymin, nodes, lo, hi);
    }
    var mid = lo + hi >> 1;
    var a = combineNodes(nodes, lo, mid);
    var b = combineNodes(nodes, mid + 1, hi);
    id = nodeCount++;
    xmin[id] = x0;
    ymin[id] = y0;
    xmax[id] = x1;
    ymax[id] = y1;
    left[id] = a;
    right[id] = b;
    owner[id] = owner[a] === owner[b] ? owner[a] : -1;
    return id;
  }
}

// Divide segments into groups of consecutive segments from the same path
function getSegmentChunks(seg) {
  var chunks = {start: [], end: [], owner: [], xmin: [], ymin: [], xmax: [], ymax: []};
  var n = seg.feat.length;
  var i = 0;
  while (i < n) {
    var start = i;
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    do {
      x0 = Math.min(x0, seg.x0[i], seg.x1[i]);
      y0 = Math.min(y0, seg.y0[i], seg.y1[i]);
      x1 = Math.max(x1, seg.x0[i], seg.x1[i]);
      y1 = Math.max(y1, seg.y0[i], seg.y1[i]);
      i++;
    } while (i < n && i - start < SEGMENTS_PER_CHUNK && seg.feat[i] === seg.feat[start] &&
      seg.x0[i] === seg.x1[i - 1] && seg.y0[i] === seg.y1[i - 1]);
    chunks.start.push(start);
    chunks.end.push(i);
    chunks.owner.push(seg.feat[start]);
    chunks.xmin.push(x0);
    chunks.ymin.push(y0);
    chunks.xmax.push(x1);
    chunks.ymax.push(y1);
  }
  return chunks;
}
