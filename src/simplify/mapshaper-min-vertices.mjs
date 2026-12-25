
// Prevent simplification from reducing polygon rings to fewer than n vertices,
// up to the point where a ring would be removed entirely. (Without this, small
// rings are typically reduced to a triangle before they are removed.)
//
// This only changes the removal thresholds of vertices, so it is independent of
// the current simplification level. The number of rings that survive at a given
// level is not affected, except that locking a vertex on a shared boundary may
// also help to preserve the ring on the other side of it.
//
export function applyMinVertexCount(arcs, layers, n) {
  var data = arcs.getVertexData();
  var ids = [], thresholds = [];
  layers.forEach(function(lyr) {
    if (lyr.geometry_type != 'polygon') return;
    lyr.shapes.forEach(function(shp) {
      (shp || []).forEach(function(ring) {
        var nodes = getUniqueArcs(ring).length;
        var top = findLastRemovedVertices(ring, data, n - nodes);
        // a ring with fewer than three nodes vanishes when it no longer has
        // enough interior vertices to make a triangle
        var needed = 3 - nodes;
        var z = needed > 0 ? data.zz[top[needed - 1]] : Infinity;
        if (needed > top.length) return; // not a valid ring
        top.forEach(function(id) {
          ids.push(id);
          thresholds.push(z);
        });
      });
    });
  });
  // Thresholds are updated in a second pass, so the result doesn't depend on the
  // order of rings that share a boundary
  ids.forEach(function(id, i) {
    if (data.zz[id] < thresholds[i]) {
      data.zz[id] = thresholds[i];
    }
  });
}

// Permanently protect up to n vertices of a ring from removal
export function lockMinVertexCount(arcs, ring, n) {
  var data = arcs.getVertexData();
  findLastRemovedVertices(ring, data, n - getUniqueArcs(ring).length).forEach(function(id) {
    data.zz[id] = Infinity;
  });
}

function getUniqueArcs(ring) {
  return Array.from(new Set(ring.map(function(id) {
    return id < 0 ? ~id : id;
  })));
}

// Return the indexes of (up to) n interior vertices with the highest removal
// thresholds, in descending order. Arc endpoints are never removed, so they are
// not included.
function findLastRemovedVertices(ring, data, n) {
  var zz = data.zz;
  var top = [];
  if (n > 0 === false) return top;
  getUniqueArcs(ring).forEach(function(arcId) {
    var start = data.ii[arcId];
    var end = start + data.nn[arcId] - 1;
    var j;
    for (var i = start + 1; i < end; i++) {
      if (top.length == n && zz[i] <= zz[top[n - 1]]) continue;
      if (top.length < n) top.push(i);
      // insertion sort (n is a small number)
      for (j = top.length - 1; j > 0 && zz[top[j - 1]] < zz[i]; j--) {
        top[j] = top[j - 1];
      }
      top[j] = i;
    }
  });
  return top;
}
