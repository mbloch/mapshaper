import { findSegmentIntersections, intersectSegments } from '../paths/mapshaper-segment-intersection';
import { findNextRemovableVertex } from '../paths/mapshaper-path-utils';
import { getHighPrecisionSnapInterval } from '../paths/mapshaper-snapping';
import { getPointSideRepairFunction } from '../simplify/mapshaper-point-side-repair';
import { findSpikes } from '../paths/mapshaper-spikes';
import { getUsedArcTest } from '../dataset/mapshaper-layer-utils';
import { message, error } from '../utils/mapshaper-logging';
import utils from '../utils/mapshaper-utils';

// Remove line-segment intersections and polygon spikes introduced by
// simplification by rolling back simplification along the affected segments. Also
// restore boundaries that have moved to the other side of a polygon ring or a point.
//
// This method can't remove intersections that are present in the original
// dataset. If the unsimplified versions of two intersecting segments also
// intersect, simplification is not rolled back. (Simplification can move an
// original intersection onto an adjacent segment. This kind of intersection is
// not recognized as original until some vertices have been restored.)
//
// points: (optional) array of [x, y] points that should stay on the same side of
//   nearby boundaries
export function postSimplifyRepair(dataset, points) {
  var arcs = dataset.arcs,
      arcFilter = getUsedArcTest(dataset), // unused arcs are left out
      // Spikes are repaired first, because restoring a vertex could cause an
      // intersection. Repairing intersections can't cause a spike.
      spikeCount = repairSpikes(arcs, dataset.layers || []),
      intersections = findSegmentIntersections(arcs, {arcFilter: arcFilter}),
      remaining = repairIntersections(arcs, intersections, arcFilter),
      sides = repairSides(dataset, remaining, points),
      msg = getRepairMessage(intersections.length, sides.intersections.length,
        spikeCount, sides.ringCount, sides.pointCount);
  if (msg) message(msg);
}

// Restore boundaries that have moved to the other side of a polygon ring or a point
// intersections: remaining intersections, from repairIntersections()
// points: see postSimplifyRepair()
// (export for GUI)
export function repairSides(dataset, intersections, points) {
  var arcs = dataset.arcs,
      arcFilter = getUsedArcTest(dataset),
      repair = getPointSideRepairFunction(dataset, points);
  while (repair() > 0) {
    // restoring vertices can cause new intersections
    intersections = repairIntersections(arcs,
      findSegmentIntersections(arcs, {arcFilter: arcFilter}), arcFilter);
  }
  return {
    intersections: intersections,
    ringCount: repair.getRingCount(),
    pointCount: repair.getPointCount()
  };
}

// (exported for testing)
export function getRepairMessage(countPre, countPost, spikeCount, ringCount, pointCount) {
  var countFixed = countPre - countPost,
      parts = [];
  if (countFixed > 0) {
    parts.push(utils.format("Repaired %'i intersection%s", countFixed,
        utils.pluralSuffix(countFixed)));
  }
  if (spikeCount > 0) {
    parts.push(utils.format("Repaired %'i spike%s", spikeCount,
        utils.pluralSuffix(spikeCount)));
  }
  if (ringCount > 0) {
    parts.push(utils.format("Repaired %'i misplaced ring%s", ringCount,
        utils.pluralSuffix(ringCount)));
  }
  if (pointCount > 0) {
    parts.push(utils.format("Prevented %'i point%s from crossing a boundary", pointCount,
        utils.pluralSuffix(pointCount)));
  }
  if (countPost > 0) {
    parts.push(utils.format("%'i pre-existing intersection%s remain%s", countPost,
        utils.pluralSuffix(countPost), countPost == 1 ? 's' : ''));
  }
  return parts.join('; ');
}

// @intersections (Array) Output from findSegmentIntersections()
// Returns array of unresolved intersections, or empty array if none.
// (export for GUI)
export function repairIntersections(arcs, intersections, arcFilter) {
  var tolerance = getIntersectionTolerance(arcs);
  while (unwindIntersections(arcs, intersections, tolerance) > 0) {
    intersections = findSegmentIntersections(arcs, {arcFilter: arcFilter});
  }
  return intersections;
}

// Restore a vertex along each doubled line that was caused by simplification, so
// that the two sides of the line are no longer the same (see findSpikes()).
// Returns the number of repairs
// (export for GUI)
export function repairSpikes(arcs, layers) {
  var data = arcs.getVertexData(),
      zlim = arcs.getRetainedInterval(),
      count = 0;
  if (!data.zz || !(zlim > 0)) return 0;
  findSpikes(layers, arcs).forEach(function(o) {
    // (there is no target if the same line has already been repaired, e.g. if it is
    // part of several layers)
    var target = getSpikeRepairTarget(o, zlim, data);
    if (target == -1) return;
    data.zz[target] = zlim;
    count++;
  });
  return count;
}

// Test if repairSpikes() would be able to roll back any simplification
// spikes: output from findSpikes()
// (export for GUI)
export function spikesAreRepairable(arcs, spikes) {
  var data = arcs.getVertexData(),
      zlim = arcs.getRetainedInterval();
  return !!data.zz && zlim > 0 && spikes.some(function(o) {
    return getSpikeRepairTarget(o, zlim, data) > -1;
  });
}

// Returns the id of the most significant removed vertex along the two sides of a
// spike, or -1 if the spike can't be repaired
function getSpikeRepairTarget(o, zlim, data) {
  var zz = data.zz, ai, bi;
  if (!isSimplifiedSegment(o.a, zlim, zz) || !isSimplifiedSegment(o.b, zlim, zz) ||
      originalPathsOverlap(o.a, o.b, data.xx, data.yy)) return -1;
  ai = findNextRemovableVertex(zz, zlim, o.a[0], o.a[1]);
  bi = findNextRemovableVertex(zz, zlim, o.b[0], o.b[1]);
  return bi == -1 || ai != -1 && zz[ai] > zz[bi] ? ai : bi;
}

// Test if all the interior vertices in a section of path have been removed
function isSimplifiedSegment(path, zlim, zz) {
  for (var i=path[0]+1; i<path[1]; i++) {
    if (zz[i] >= zlim) return false;
  }
  return true;
}

// Test if two sections of path have the same vertices, in either direction
function originalPathsOverlap(a, b, xx, yy) {
  var n = a[1] - a[0];
  return n == b[1] - b[0] && (test(b[0], 1) || test(b[1], -1));
  function test(j, step) {
    for (var i=0; i<=n; i++) {
      if (xx[a[0] + i] != xx[j + i * step] || yy[a[0] + i] != yy[j + i * step]) return false;
    }
    return true;
  }
}

// Test if repairIntersections() would be able to roll back any simplification
// (export for GUI)
// The GUI finds intersections using a smaller tolerance, which can include some
// that repairIntersections() doesn't detect, so each one is redetected here.
export function intersectionsAreRepairable(arcs, intersections) {
  var data = arcs.getVertexData(),
      zlim = arcs.getRetainedInterval(),
      tolerance = getIntersectionTolerance(arcs);
  return intersections.some(function(o) {
    var target = getUnwindTarget(o, zlim, data.zz);
    return target !== null &&
      !originalPathsIntersect(o, data.xx, data.yy, tolerance) &&
      redetectIntersectionTargets(target, zlim, data, tolerance).length > 0;
  });
}

// Same as the default tolerance of findSegmentIntersections(), so that all the
// intersection tests agree
function getIntersectionTolerance(arcs) {
  return getHighPrecisionSnapInterval(arcs.getBounds().toArray());
}

function unwindIntersections(arcs, intersections, tolerance) {
  var data = arcs.getVertexData(),
      zlim = arcs.getRetainedInterval(),
      changes = 0,
      queue, target, targets, best, i;

  // create a queue of unwind targets
  // (if the original paths of a target don't intersect, neither do the original
  // paths of any targets derived from it, so this test isn't repeated below)
  queue = getUnwindTargets(intersections, zlim, data.zz).filter(function(o) {
    return !originalPathsIntersect(o, data.xx, data.yy, tolerance);
  });
  utils.sortOn(queue, 'z', !!"ascending");

  while (queue.length > 0) {
    target = queue.pop();
    // redetect unwind target, in case a previous unwind operation has changed things
    targets = redetectIntersectionTargets(target, zlim, data, tolerance);
    if (targets.length === 0) continue;
    best = targets[0];
    for (i=1; i<targets.length; i++) {
      if (targets[i].z > best.z) best = targets[i];
    }
    // if the best target now has a lower threshold, return it to the queue
    if (best.z >= target.z) {
      targets.splice(targets.indexOf(best), 1);
      targets = targets.concat(unwindIntersection(best, zlim, data.zz));
      changes++;
    }
    for (i=0; i<targets.length; i++) {
      insertUnwindTarget(queue, targets[i]);
    }
  }
  return changes;
}

// Test if the unsimplified versions of two intersecting segments also intersect.
function originalPathsIntersect(o, xx, yy, tolerance) {
  return findPathIntersections(o.a, o.b, xx, yy, null, 0, tolerance).length > 0;
}

function getUnwindTargets(intersections, zlim, zz) {
  return intersections.reduce(function(memo, o) {
    var target = getUnwindTarget(o, zlim, zz);
    if (target !== null) {
      memo.push(target);
    }
    return memo;
  }, []);
}

// @o an intersection object
// returns null if no vertices can be added along both segments
// else returns an object with properties:
//   a: intersecting segment to be partitioned
//   b: intersecting segment to be retained
//   z: threshold value of one or more points along [a] to be re-added
function getUnwindTarget(o, zlim, zz) {
  var ai = findNextRemovableVertex(zz, zlim, o.a[0], o.a[1]),
      bi = findNextRemovableVertex(zz, zlim, o.b[0], o.b[1]);
  if (ai == -1 && bi == -1) return null;
  return bi == -1 || ai != -1 && zz[ai] > zz[bi] ?
    {a: o.a, b: o.b, z: zz[ai]} :
    {a: o.b, b: o.a, z: zz[bi]};
}

// Insert an intersection into sorted position
function insertUnwindTarget(arr, obj) {
  var lo = 0, hi = arr.length, mid;
  while (lo < hi) {
    mid = (lo + hi) >> 1;
    if (arr[mid].z <= obj.z) lo = mid + 1;
    else hi = mid;
  }
  arr.splice(lo, 0, obj);
}

// Partition one of two intersecting segments by setting the removal threshold
// of vertices indicated by @target equal to @zlim (the current simplification
// level of the ArcCollection)
function unwindIntersection(target, zlim, zz) {
  var replacements = [];
  var start = target.a[0],
      end = target.a[1],
      z = target.z;
  for (var i = start + 1; i <= end; i++) {
    if (zz[i] == z || i == end) {
      replacements.push({
        a: [start, i],
        b: target.b,
        z: z
      });
      if (i != end) zz[i] = zlim;
      start = i;
    }
  }
  if (replacements.length < 2) error("Error in unwindIntersection()");
  return replacements;
}

function redetectIntersectionTargets(targ, zlim, data, tolerance) {
  var intersections = findPathIntersections(targ.a, targ.b, data.xx, data.yy, data.zz, zlim, tolerance);
  return getUnwindTargets(intersections, zlim, data.zz);
}

// Find intersections between two sections of path (but not self-intersections)
// a, b: [first id, last id] (both ids are the same if a vertex touches a segment)
// zz: (optional) skip vertices with thresholds below @zlim
function findPathIntersections(a, b, xx, yy, zz, zlim, tolerance) {
  var bboxA = getPathBounds(a, xx, yy, tolerance),
      bboxB = getPathBounds(b, xx, yy, tolerance),
      ids = getPathSegments(a, bboxB, xx, yy, zz, zlim),
      ids2 = getPathSegments(b, bboxA, xx, yy, zz, zlim);
  if (ids.length === 0 || ids2.length === 0) return [];
  return intersectSegments(ids.concat(ids2), xx, yy, {tolerance: tolerance}).filter(function(o) {
    return inPath(o.a, a) && inPath(o.b, b) || inPath(o.a, b) && inPath(o.b, a);
  });
}

function inPath(seg, path) {
  return seg[0] >= path[0] && seg[1] <= path[1];
}

function getPathBounds(path, xx, yy, pad) {
  var xmin = Infinity, ymin = Infinity, xmax = -Infinity, ymax = -Infinity;
  for (var i=path[0]; i<=path[1]; i++) {
    if (xx[i] < xmin) xmin = xx[i];
    if (xx[i] > xmax) xmax = xx[i];
    if (yy[i] < ymin) ymin = yy[i];
    if (yy[i] > ymax) ymax = yy[i];
  }
  return [xmin - pad, ymin - pad, xmax + pad, ymax + pad];
}

// Get ids of the segments in a section of path that overlap a bounding box
function getPathSegments(path, bbox, xx, yy, zz, zlim) {
  var prev = path[0], ids = [];
  if (path[0] == path[1]) return [prev, prev];
  for (var i=path[0]+1; i<=path[1]; i++) {
    if (zz && zz[i] < zlim) continue;
    if (Math.max(xx[prev], xx[i]) >= bbox[0] && Math.min(xx[prev], xx[i]) <= bbox[2] &&
        Math.max(yy[prev], yy[i]) >= bbox[1] && Math.min(yy[prev], yy[i]) <= bbox[3]) {
      if (xx[prev] < xx[i]) ids.push(prev, i);
      else ids.push(i, prev);
    }
    prev = i;
  }
  return ids;
}
