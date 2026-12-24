import { groupPolygonRings } from '../polygons/mapshaper-ring-nesting';
import { editShapes } from '../paths/mapshaper-shape-utils';
import { forEachArcId, getPathMetadata } from '../paths/mapshaper-path-utils';
import { getSliverFilter } from '../polygons/mapshaper-slivers';
import geom from '../geom/mapshaper-geom';
import { message } from '../utils/mapshaper-logging';
import utils from '../utils/mapshaper-utils';
import cmd from '../mapshaper-cmd';
import { absArcId } from '../paths/mapshaper-arc-utils';
import { markLayerChanged, noteLayerWillChange } from '../undo/mapshaper-undo-tracking';

cmd.filterIslands = function(lyr, dataset, optsArg) {
  var opts = optsArg || {};
  var arcs = dataset.arcs;
  var removed;
  if (lyr.geometry_type != 'polygon') {
    return;
  }
  if (!opts.min_area && !opts.min_vertices) {
    message("Missing a criterion for filtering islands; use min-area or min-vertices");
    return;
  }

  noteLayerWillChange(lyr, {operation: 'filter-islands', unit: 'shapes'});
  removed = filterIslands(lyr, dataset, opts);
  markLayerChanged(lyr, {operation: 'filter-islands', unit: 'shapes'});
  if (opts.remove_empty) {
    cmd.filterFeatures(lyr, arcs, {remove_empty: true, verbose: false});
  }
  message(utils.format("Removed %'d island%s", removed, utils.pluralSuffix(removed)));
};

// An island is an array of polygons. A polygon is an array of rings: an outer
// ring followed by any holes.
// Returns the number of islands that were removed
function filterIslands(lyr, dataset, opts) {
  var arcs = dataset.arcs;
  var polygons = [];
  var protectedPolygons = new Set();
  var removedRings = new Set();
  var removed = 0;
  var counts, islands, islandIsSmall;

  lyr.shapes.forEach(function(shp) {
    var parts = getPolygonParts(shp, arcs);
    parts.forEach(function(polygon) { polygons.push(polygon); });
    if (opts.keep_shapes && parts.length > 0) {
      protectedPolygons.add(findLargestPolygon(parts, arcs));
    }
  });

  counts = countArcUses(polygons, arcs);
  islands = opts.filter_groups ?
    groupAdjacentPolygons(polygons, arcs) :
    polygons.filter(function(polygon) {
      return !polygon.some(function(ring) { return ringIsShared(ring, counts); });
    }).map(function(polygon) { return [polygon]; });

  islandIsSmall = getIslandTest(lyr, dataset, counts, opts);
  islands.forEach(function(island) {
    if (island.some(function(polygon) { return protectedPolygons.has(polygon); })) return;
    if (!islandIsSmall(island)) return;
    removed++;
    island.forEach(function(polygon) {
      polygon.forEach(function(ring) { removedRings.add(ring); });
    });
  });

  if (removed > 0) {
    editShapes(lyr.shapes, function(ring) {
      if (removedRings.has(ring)) return null;
    });
  }
  return removed;
}

// Returns a function for testing if an island should be removed: an island that
// falls short of any of the given minimums is removed.
function getIslandTest(lyr, dataset, counts, opts) {
  var arcs = dataset.arcs;
  var minArea = opts.min_area ?
    getSliverFilter(lyr, dataset, {min_area: opts.min_area, sliver_control: 0}).threshold : 0;
  var minVertices = opts.min_vertices || 0;
  return function(island) {
    return minArea > 0 && getIslandArea(island, arcs, counts) < minArea ||
      minVertices > 0 && countIslandVertices(island, arcs) < minVertices;
  };
}

// Divide the rings of a polygon feature into polygons with holes
function getPolygonParts(shp, arcs) {
  var parts, grouped;
  if (!shp || shp.length === 0) return [];
  if (shp.length == 1) return [[shp[0]]];
  parts = groupPolygonRings(getPathMetadata(shp, arcs, 'polygon'), arcs).map(function(paths) {
    return paths.map(function(path) { return path.ids; });
  });
  // Collapsed rings and holes without a containing ring are omitted by
  // groupPolygonRings(); treating them as separate polygons
  grouped = new Set(parts.flat());
  shp.forEach(function(ring) {
    if (!grouped.has(ring)) parts.push([ring]);
  });
  return parts;
}

function countArcUses(polygons, arcs) {
  var counts = new Uint32Array(arcs.size());
  forEachArcId(polygons, function(id) {
    counts[absArcId(id)]++;
  });
  return counts;
}

// Test if a ring has a boundary in common with another ring
function ringIsShared(ring, counts) {
  return ring.some(function(id) { return counts[absArcId(id)] > 1; });
}

// Returns groups of polygons that are connected by shared boundaries (polygons
// that only touch at a point are not connected)
function groupAdjacentPolygons(polygons, arcs) {
  var parents = polygons.map(function(polygon, i) { return i; });
  var arcIndex = new Int32Array(arcs.size()).fill(-1); // first polygon to use each arc
  var groups = new Map();

  function findRoot(i) {
    while (parents[i] != i) {
      parents[i] = parents[parents[i]];
      i = parents[i];
    }
    return i;
  }

  polygons.forEach(function(polygon, i) {
    forEachArcId(polygon, function(id) {
      var absId = absArcId(id);
      if (arcIndex[absId] == -1) {
        arcIndex[absId] = i;
      } else {
        parents[findRoot(i)] = findRoot(arcIndex[absId]);
      }
    });
  });

  polygons.forEach(function(polygon, i) {
    var root = findRoot(i);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(polygon);
  });
  return Array.from(groups.values());
}

// Holes are included in the area of an island (so an atoll with a large lagoon
// is a large island), unless they border another polygon, which prevents
// polygons that fill a hole from being counted twice.
function getIslandArea(island, arcs, counts) {
  var area = 0;
  getDistinctOuterRings(island).forEach(function(ring) {
    area += getRingArea(ring, arcs);
  });
  island.forEach(function(polygon) {
    for (var i=1; i<polygon.length; i++) {
      if (ringIsShared(polygon[i], counts)) {
        area -= getRingArea(polygon[i], arcs);
      }
    }
  });
  return area;
}

// Holes are not included; vertices along shared boundaries are counted once
function countIslandVertices(island, arcs) {
  var ids = new Set();
  var count = 0;
  island.forEach(function(polygon) {
    polygon[0].forEach(function(id) { ids.add(absArcId(id)); });
  });
  ids.forEach(function(id) {
    // omitting one endpoint, because arcs are connected end-to-end
    count += geom.countVerticesInPath([id], arcs) - 1;
  });
  return count;
}

// Identical polygons are only counted once
function getDistinctOuterRings(island) {
  var index = new Map();
  if (island.length == 1) return [island[0][0]];
  island.forEach(function(polygon) {
    var key = polygon[0].map(absArcId).sort().join(',');
    if (!index.has(key)) index.set(key, polygon[0]);
  });
  return Array.from(index.values());
}

function findLargestPolygon(polygons, arcs) {
  var maxArea = -1;
  var largest = null;
  if (polygons.length == 1) return polygons[0];
  polygons.forEach(function(polygon) {
    var area = getRingArea(polygon[0], arcs);
    if (area > maxArea) {
      maxArea = area;
      largest = polygon;
    }
  });
  return largest;
}

function getRingArea(ring, arcs) {
  var pathArea = arcs.isPlanar() ? geom.getPlanarPathArea : geom.getSphericalPathArea;
  return Math.abs(pathArea(ring, arcs));
}
