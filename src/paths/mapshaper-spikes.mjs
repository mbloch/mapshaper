import geom from '../geom/mapshaper-geom';

// Find places where a polygon ring doubles back along the same line. The doubled
// line can end in a tip (a spike), or it can connect two parts of a ring.
//
// These are not detected as segment intersections, because the two segments
// only meet at their endpoints. They can be present in the original data, or they
// can be caused by simplification: if two arcs connect the same two nodes, both
// of them can be reduced to the same straight line.
//
// Assumes that topology has been built, so vertices in the interior of an arc
// are not used by other arcs.
//
// Returns an array of objects with the same properties as segment intersections:
//   x, y: location of one end of the doubled line (usually the tip of a spike)
//   a, b: [first id, last id] The two overlapping sections of path (vertex ids,
//      ascending)
export function findSpikes(layers, arcs) {
  var spikes = [];
  layers.forEach(function(lyr) {
    if (lyr.geometry_type != 'polygon') return;
    lyr.shapes.forEach(function(shp) {
      findSpikesInShape(shp, arcs).forEach(o => spikes.push(o));
    });
  });
  return spikes;
}

export function findSpikesInShape(shp, arcs) {
  var spikes = [];
  (shp || []).forEach(function(ids) {
    findSpikesInRing(ids, arcs, spikes);
  });
  return spikes;
}

function findSpikesInRing(ids, arcs, memo) {
  var data = arcs.getVertexData(),
      xx = data.xx,
      yy = data.yy,
      zz = data.zz,
      zlim = arcs.getRetainedInterval(),
      // Different arcs can't overlap unless one has been reduced to a straight line
      // (this test avoids the cost of comparing coordinates in most rings)
      hasFlatArc = !!zz && ids.length > 1 && ids.some(arcIsFlat),
      paths = new Map(), // arcs that could be the first half of a doubled line
      found = [],
      segCount = 0, // number of segments in the ring
      dupeCount = 0; // number of segments that belong to doubled lines

  ids.forEach(function(id) {
    var arcId = id < 0 ? ~id : id,
        start = data.ii[arcId],
        end = start + data.nn[arcId] - 1,
        a = -1, // most recent two vertices
        b = start,
        n = 0, // number of segments in the arc
        first, last, useKey, key, match;
    for (var i=start+1; i<=end; i++) {
      if (zz && zz[i] < zlim || xx[i] == xx[b] && yy[i] == yy[b]) continue;
      if (a > -1 && xx[i] == xx[a] && yy[i] == yy[a]) {
        found.push({x: xx[b], y: yy[b], a: [a, b], b: [b, i]});
        dupeCount += 2;
      }
      a = b;
      b = i;
      n++;
    }
    if (n === 0) return; // arc has collapsed to a point
    segCount += n;
    if (ids.length == 1) return;
    first = id < 0 ? end : start;
    last = id < 0 ? start : end;
    // Two different arcs can only overlap if they both consist of one segment
    useKey = hasFlatArc && n == 1;
    key = useKey ? getSegmentKey(first, last) : id;
    match = paths.get(useKey ? getSegmentKey(last, first) : ~id);
    if (match) {
      found.push({x: xx[match.last], y: yy[match.last], a: match.ids, b: [start, end]});
      dupeCount += n * 2;
    }
    paths.set(key, {ids: [start, end], last: last});
  });

  // Skip rings that have collapsed completely -- these are removed on export
  if (found.length === 0 || dupeCount >= segCount ||
      geom.getPlanarPathArea(ids, arcs) === 0) return;
  found.forEach(function(o) {memo.push(o);});

  // Test if all the interior vertices of an arc have been removed
  function arcIsFlat(id) {
    var arcId = id < 0 ? ~id : id,
        start = data.ii[arcId],
        end = start + data.nn[arcId] - 1;
    for (var i=start+1; i<end; i++) {
      if (zz[i] >= zlim) return false;
    }
    return end - start > 1;
  }

  function getSegmentKey(i, j) {
    return xx[i] + ',' + yy[i] + ',' + xx[j] + ',' + yy[j];
  }
}
