import Flatbush from 'flatbush';
import { getConnectedArcSets } from '../polylines/mapshaper-line-groups';
import { findNextRemovableVertex } from '../paths/mapshaper-path-utils';
import { countArcsInLayers } from '../dataset/mapshaper-layer-utils';

// Simplification can move a boundary to the other side of a point, so that a city
// ends up in the wrong country, or a hole ends up outside its polygon. This module
// finds places where this has happened and restores some of the removed vertices.
//
// Removing a section of a path moves the path across the area between the original
// section and the straight line that replaces it. A point has changed sides if it's
// inside this area.
//
// Two kinds of points are checked:
// * Points from another layer (see the -simplify protect= option).
// * One point from each group of connected polygon rings. Boundaries that don't
//   intersect can only change sides as a unit, so one point is enough to detect that
//   an island, hole or enclave is on the wrong side of a boundary. The endpoint of
//   an arc is used, because simplification never removes endpoints.
//
// Returns a function that restores vertices and returns the number of vertices that
// were restored. Restoring vertices can cause intersections, and repairing these can
// move a boundary again, so the function should be called until it returns 0.
//
// points: (optional) array of [x, y] coordinates
export function getPointSideRepairFunction(dataset, points) {
  var arcs = dataset.arcs;
  var layers = dataset.layers || [];
  var polygonLayers = layers.filter(function(lyr) {
    return lyr.geometry_type == 'polygon';
  });
  var arcCounts = countArcsInLayers(layers, arcs);
  var ringArcCounts = countArcsInLayers(polygonLayers, arcs);
  var ringSets = getConnectedArcSets(arcs, ringArcCounts);
  var ringPoints = getRingPoints(arcs, ringArcCounts, ringSets);
  var targets = ringPoints.concat((points || []).map(function(p) {
    return {x: p[0], y: p[1], group: -1};
  }));
  var index = getPointIndex(targets);
  var found = new Set(); // ids of points that have changed sides

  function repair() {
    var data = arcs.getVertexData();
    var zlim = arcs.getRetainedInterval();
    var count = 0;
    if (!data.zz || !(zlim > 0) || targets.length === 0) return 0;
    var isHidden = getHiddenRingTest(ringPoints, data, zlim);
    for (var arcId = 0; arcId < data.nn.length; arcId++) {
      if (arcCounts[arcId] > 0) {
        count += repairArc(arcId, data, zlim, isHidden);
      }
    }
    return count;
  }

  // Number of groups of rings that were on the wrong side of a boundary
  repair.getRingCount = function() {
    return Array.from(found).filter(id => id < ringPoints.length).length;
  };

  // Number of points that were on the wrong side of a boundary
  repair.getPointCount = function() {
    return found.size - repair.getRingCount();
  };

  return repair;

  function repairArc(arcId, data, zlim, isHidden) {
    var sections = getSimplifiedSections(data.ii[arcId], data.nn[arcId], data.zz, zlim);
    var group = ringArcCounts[arcId] > 0 ? ringSets.find(arcId) : -1;
    var count = 0;
    var section, ids, i;
    while (sections.length > 0) {
      section = sections.pop();
      ids = findPointsInSection(section, group, data, isHidden);
      if (ids.length === 0) continue;
      i = findNextRemovableVertex(data.zz, zlim, section[0], section[1]);
      if (i == -1) continue;
      ids.forEach(id => found.add(id));
      data.zz[i] = zlim;
      count++;
      // the original path doesn't move past any points, so this always finishes
      sections.push([section[0], i], [i, section[1]]);
    }
    return count;
  }

  // group: id of the group of rings that a section belongs to, or -1 if the section
  //   is not part of a polygon
  function findPointsInSection(section, group, data, isHidden) {
    if (section[1] - section[0] < 2) return [];
    var bbox = getSectionBounds(section, data);
    var ids = index.search(bbox[0], bbox[1], bbox[2], bbox[3], function(id) {
      var target = targets[id];
      if (target.group != -1) {
        // connected rings can't be on the wrong side of each other, and lines
        // don't have an inside or outside
        if (group == -1 || target.group == group || isHidden(id)) return false;
      }
      return true;
    });
    return ids.length > 0 ? findPointsInside(ids, targets, section, data) : [];
  }
}

function getPointIndex(points) {
  var index = new Flatbush(Math.max(points.length, 1));
  points.forEach(function(p) { index.add(p.x, p.y, p.x, p.y); });
  if (points.length === 0) index.add(Infinity, Infinity, Infinity, Infinity);
  index.finish();
  return index;
}

// Returns one point for each group of connected rings
function getRingPoints(arcs, counts, sets) {
  var data = arcs.getVertexData();
  var points = new Map();
  counts.forEach(function(count, arcId) {
    var i = data.ii[arcId], group;
    if (count === 0 || data.nn[arcId] === 0) return;
    group = sets.find(arcId);
    if (points.has(group)) {
      points.get(group).arcs.push(arcId);
    } else {
      points.set(group, {x: data.xx[i], y: data.yy[i], group: group, arcs: [arcId]});
    }
  });
  return Array.from(points.values());
}

// Rings that have been removed by simplification don't need to be protected
function getHiddenRingTest(ringPoints, data, zlim) {
  var hidden = ringPoints.map(function(o) {
    return !hasThreeVertices(o.arcs, data, zlim);
  });
  return function(id) { return hidden[id]; };
}

// Test if a group of arcs has at least three different vertices after simplification
// (if not, all of its rings have collapsed)
function hasThreeVertices(arcIds, data, zlim) {
  var found = [];
  return arcIds.some(function(arcId) {
    for (var i = data.ii[arcId], n = i + data.nn[arcId]; i < n; i++) {
      if (data.zz[i] >= zlim && !found.some(j => data.xx[i] == data.xx[j] && data.yy[i] == data.yy[j])) {
        found.push(i);
        if (found.length == 3) return true;
      }
    }
    return false;
  });
}

// Returns the [first, last] vertex ids of sections that have removed vertices
function getSimplifiedSections(start, n, zz, zlim) {
  var sections = [], prev = start;
  for (var i = start + 1, end = start + n - 1; i <= end; i++) {
    if (i < end && zz[i] < zlim) continue;
    if (i - prev > 1) sections.push([prev, i]);
    prev = i;
  }
  return sections;
}

function getSectionBounds(section, data) {
  var xmin = Infinity, ymin = Infinity, xmax = -Infinity, ymax = -Infinity, x, y;
  for (var i = section[0]; i <= section[1]; i++) {
    x = data.xx[i];
    y = data.yy[i];
    if (x < xmin) xmin = x;
    if (x > xmax) xmax = x;
    if (y < ymin) ymin = y;
    if (y > ymax) ymax = y;
  }
  return [xmin, ymin, xmax, ymax];
}

// Find points that are between a section of the original path and the line connecting
// the ends of the section, using the winding number. (Zero means that the path loops
// around the point without changing sides.)
//
// The points are sorted by y coordinate, so that the section can be traversed once,
// visiting only the points that are level with each segment. (Testing each point
// against the entire section is very slow if a long section has many points nearby.)
//
// ids: ids of points inside the bounding box of the section
function findPointsInside(ids, points, section, data) {
  var xx = data.xx, yy = data.yy;
  var sorted = ids.map(id => points[id]);
  var order = ids.map((id, i) => i).sort((a, b) => sorted[a].y - sorted[b].y);
  var n = ids.length;
  var winding = new Int32Array(n);
  var pos = 0; // position of the first point with y >= the y of the current vertex
  var i, j, p;
  sorted = order.map(i => sorted[i]);
  while (pos < n && sorted[pos].y < yy[section[0]]) pos++;
  for (i = section[0]; i <= section[1]; i++) {
    j = i == section[1] ? section[0] : i + 1;
    if (yy[j] > yy[i]) {
      for (; pos < n && sorted[pos].y < yy[j]; pos++) {
        p = sorted[pos];
        if (getSide(p, i, j, xx, yy) > 0) winding[pos]++;
      }
    } else {
      for (; pos > 0 && sorted[pos - 1].y >= yy[j]; pos--) {
        p = sorted[pos - 1];
        if (getSide(p, i, j, xx, yy) < 0) winding[pos - 1]--;
      }
    }
  }
  return order.filter((o, i) => winding[i] !== 0).map(i => ids[i]);
}

// Returns a positive number if a point is on the left side of a segment, a negative
// number if it's on the right
function getSide(p, i, j, xx, yy) {
  return (xx[j] - xx[i]) * (p.y - yy[i]) - (p.x - xx[i]) * (yy[j] - yy[i]);
}
