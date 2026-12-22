import { getDatasetCRS, getDatasetCrsInfo, setDatasetCrsInfo, isLatLngCRS } from '../crs/mapshaper-projections';
import { copyDataset } from '../dataset/mapshaper-dataset-utils';
import { mergeDatasets } from '../dataset/mapshaper-merging';
import { dissolvePolygonGroups2 } from '../dissolve/mapshaper-polygon-dissolve2';
import { countCrosses } from '../geom/mapshaper-antimeridian-cuts';
import { getPlanarPathArea, getPlanarPathArea2 } from '../geom/mapshaper-polygon-geom';
import { importGeoJSON } from '../geojson/geojson-import';
import { absArcId, findArcIdFromVertexId } from '../paths/mapshaper-arc-utils';
import { addIntersectionCuts } from '../paths/mapshaper-intersection-cuts';
import { PathIndex } from '../paths/mapshaper-path-index';
import { forEachArcId, getArcPresenceTest } from '../paths/mapshaper-path-utils';
import { ShapeIter } from '../paths/mapshaper-shape-iter';
import { findSegmentIntersections } from '../paths/mapshaper-segment-intersection';
import utils from '../utils/mapshaper-utils';
import { profileStart, profileEnd } from '../utils/mapshaper-profile';

// The polygon buffer functions assume that the edge of a polygon is the same as
// its rings. This isn't true if rings cross themselves or each other, or if one
// part of a polygon is inside another part.
//
// Returns a {layer, dataset} object in which these polygons have been replaced by
// equivalent polygons with ordinary rings (the same shapes that -dissolve would
// make), or null if no repairs are needed. The original data is not modified.
//
// opts.topological: keep the arcs of repaired polygons connected to the arcs of
//   their neighbors.
// distanceFn: function for getting the buffer distance of a shape
//
export function getRepairedBufferSource(lyr, dataset, opts, distanceFn) {
  if (!dataset.arcs || !lyr.shapes) return null;
  profileStart('buffer:repairSource');
  // Unwrapping would disconnect a polygon from its neighbors
  var unwrapped = opts.topological || opts.fill_gaps || opts.polar ? null :
    getUnwrappedSource(lyr, dataset, distanceFn);
  var ids, retn;
  if (unwrapped) {
    lyr = unwrapped.layer;
    dataset = unwrapped.dataset;
  }
  ids = findPolygonsNeedingRepair(lyr, dataset);
  if (unwrapped) {
    // these may contain parts that need to be joined together
    ids = utils.uniq(ids.concat(unwrapped.ids));
  }
  retn = ids.length > 0 ? repairPolygons(ids, lyr, dataset, opts) : null;
  profileEnd('buffer:repairSource');
  return retn;
}

// Convert polygons that extend across the antimeridian to continuous coordinates
// (with longitudes that may be larger than 180). There are two kinds:
// * Polygons with segments that jump from one side of the map to the other.
// * Polygons that have been divided at the antimeridian. If these are shrunk, the
//   dividing line should not be treated as an edge.
// Polygons that contain a pole or wrap around the world are not changed.
//
// Returns null if there are no polygons to convert
function getUnwrappedSource(lyr, dataset, distanceFn) {
  var arcs = dataset.arcs;
  var ids = [], features = [];
  if (!isLatLngCRS(getDatasetCRS(dataset)) || arcs.getBounds().width() <= 180) {
    return null;
  }
  lyr.shapes.forEach(function(shp, i) {
    var dist = shp && arcs.getMultiShapeBounds(shp).width() > 180 ? distanceFn(i) : 0;
    var rings = dist ? unwrapRings(shp, arcs, dist < 0) : null;
    if (!rings) return;
    ids.push(i);
    features.push({
      type: 'Feature',
      properties: null,
      // (importing the rings as polygons would reverse the direction of holes)
      geometry: {type: 'MultiLineString', coordinates: rings}
    });
  });
  if (ids.length === 0) return null;
  var tmp = importGeoJSON({type: 'FeatureCollection', features: features}, {});
  return Object.assign({ids: ids}, replaceShapes(ids, tmp.layers[0].shapes, tmp, lyr, dataset));
}

// Returns an array of rings or null if the shape does not need to be changed
function unwrapRings(shp, arcs, shrinking) {
  var crosses = false, touchesEast = false, touchesWest = false;
  var skip = false;
  var rings = shp.map(function(ids) {
    var ring = getRingCoords(ids, arcs);
    var xmin = Infinity, xmax = -Infinity;
    var ringCrosses = countCrosses(ring) > 0;
    var offs = 0;
    if (ringCrosses) {
      crosses = true;
      ring = unwrapRing(ring, getPlanarPathArea(ids, arcs) > 0);
    }
    if (!ring) {
      skip = true;
      return null;
    }
    ring.forEach(function(p, i) {
      xmin = Math.min(xmin, p[0]);
      xmax = Math.max(xmax, p[0]);
      if (i === 0 || ring[i-1][0] != p[0]) return;
      if (p[0] == 180) touchesEast = true;
      if (p[0] == -180) touchesWest = true;
    });
    if (ringCrosses) {
      offs = (xmin + xmax) / 2 < 0 ? 360 : 0;
    } else if (xmax <= 0) {
      offs = 360;
    } else if (xmin < 0) {
      skip = true;
    }
    return offs ? ring.map(function(p) { return [p[0] + offs, p[1]]; }) : ring;
  });
  return !skip && (crosses || shrinking && touchesEast && touchesWest) ? rings : null;
}

// Returns null if the ring encloses a pole or is as wide as the world
function unwrapRing(ring, isOuter) {
  var offs = 0, xmin = Infinity, xmax = -Infinity;
  var ring2 = ring.map(function(p, i) {
    var dx = i > 0 ? p[0] - ring[i-1][0] : 0;
    if (dx > 180) offs -= 360;
    if (dx < -180) offs += 360;
    xmin = Math.min(xmin, p[0] + offs);
    xmax = Math.max(xmax, p[0] + offs);
    return [p[0] + offs, p[1]];
  });
  if (offs !== 0 || xmax - xmin >= 350) return null;
  // Rings are oriented on import based on their original coordinates
  if (getPlanarPathArea2(ring2) > 0 != isOuter) ring2.reverse();
  return ring2;
}

function getRingCoords(ids, arcs) {
  var iter = arcs.getShapeIter(ids);
  var coords = [];
  while (iter.hasNext()) coords.push([iter.x, iter.y]);
  return coords;
}

// Returns a copy of a layer and its dataset in which some of the shapes have been
// replaced by shapes from another dataset
function replaceShapes(ids, shapes, dataset2, lyr, dataset) {
  var merged = mergeDatasets([copyDataset({
    info: dataset.info,
    arcs: dataset.arcs,
    layers: [{geometry_type: 'polygon', shapes: lyr.shapes}]
  }), {
    info: dataset.info,
    arcs: dataset2.arcs,
    layers: [{geometry_type: 'polygon', shapes: shapes}]
  }]);
  var shapes2 = merged.layers[0].shapes;
  ids.forEach(function(id, i) {
    shapes2[id] = merged.layers[1].shapes[i];
  });
  merged.layers = [Object.assign({}, lyr, {shapes: shapes2})];
  merged.info = Object.assign({}, dataset.info);
  // An undefined CRS gets detected from the coordinates, which doesn't work if
  // longitudes are out of range
  setDatasetCrsInfo(merged, getDatasetCrsInfo(dataset));
  return {layer: merged.layers[0], dataset: merged};
}

function repairPolygons(ids, lyr, dataset, opts) {
  var selected = new Set(ids);
  var tmp = copyDataset({
    info: dataset.info,
    arcs: dataset.arcs,
    layers: [{
      geometry_type: 'polygon',
      shapes: lyr.shapes.map(function(shp, i) {
        return opts.topological || selected.has(i) ? shp : null;
      })
    }]
  });
  var tmpLyr = tmp.layers[0];
  // (edges that were joined together by unwrapping are not shared yet)
  addIntersectionCuts(tmp, {rebuild_topology: true});
  dissolvePolygonGroups2(ids.map(function(id) { return [id]; }), tmpLyr, tmp,
    {allow_overlaps: true, quiet: true}).forEach(function(shp, i) {
    tmpLyr.shapes[ids[i]] = shp;
  });
  if (!opts.topological) {
    return replaceShapes(ids, ids.map(function(id) { return tmpLyr.shapes[id]; }),
      tmp, lyr, dataset);
  }
  tmp.layers = [Object.assign({}, lyr, {shapes: tmpLyr.shapes})];
  tmp.info = dataset.info;
  return {layer: tmp.layers[0], dataset: tmp};
}

// Returns an array of shape ids
export function findPolygonsNeedingRepair(lyr, dataset) {
  var arcs = dataset.arcs;
  var flags = new Uint8Array(lyr.shapes.length);
  var ids = [];
  var iter = new ShapeIter(arcs);
  var arcUsers = new Int32Array(arcs.size());
  flagSelfIntersectingShapes(flags, lyr.shapes, arcs);
  lyr.shapes.forEach(function(shp, i) {
    if (flags[i] || shp && (shapeHasRepeatedArc(shp, i) || shapeHasSpike(shp, iter) ||
        shapeHasNestingError(divideRingsAtRepeatedNodes(shp, arcs), arcs))) {
      ids.push(i);
    }
  });
  if (ids.length > 0 && isLatLngCRS(getDatasetCRS(dataset))) {
    // Ordinary x, y geometry doesn't work if a polygon crosses the antimeridian
    ids = ids.filter(function(id) {
      return !shapeCrossesAntimeridian(lyr.shapes[id], arcs);
    });
  }
  return ids;

  // This happens if two parts of a polygon share an edge
  function shapeHasRepeatedArc(shp, shpId) {
    var found = false;
    forEachArcId(shp, function(arcId) {
      var absId = absArcId(arcId);
      if (arcUsers[absId] == shpId + 1) found = true;
      arcUsers[absId] = shpId + 1;
    });
    return found;
  }
}

function flagSelfIntersectingShapes(flags, shapes, arcs) {
  var intersections = findSegmentIntersections(arcs, {
    arcFilter: getArcPresenceTest(shapes, arcs)
  });
  if (intersections.length === 0) return;
  var ii = arcs.getVertexData().ii;
  var shapesByArc = new Map();
  var pairs = intersections.map(function(o) {
    var pair = [findArcIdFromVertexId(o.a[0], ii), findArcIdFromVertexId(o.b[0], ii)];
    shapesByArc.set(pair[0], []);
    shapesByArc.set(pair[1], []);
    return pair;
  });
  shapes.forEach(function(shp, shpId) {
    if (!shp) return;
    forEachArcId(shp, function(arcId) {
      var arr = shapesByArc.get(absArcId(arcId));
      if (arr) arr.push(shpId);
    });
  });
  // Different shapes are allowed to intersect
  pairs.forEach(function(pair) {
    var shapes2 = shapesByArc.get(pair[1]);
    shapesByArc.get(pair[0]).forEach(function(shpId) {
      if (shapes2.includes(shpId)) flags[shpId] = 1;
    });
  });
}

// Test if any of the rings of a shape doubles back on itself at a vertex.
// (This is not detected as an intersection.)
function shapeHasSpike(shp, iter) {
  return shp.some(function(ids) {
    var ax, ay, bx, by, x1, y1;
    var n = 0;
    iter.init(ids);
    while (iter.hasNext()) {
      if (n > 0 && iter.x === bx && iter.y === by) continue;
      if (n > 1 && isSpike(ax, ay, bx, by, iter.x, iter.y)) return true;
      if (n == 1) {
        x1 = iter.x;
        y1 = iter.y;
      }
      ax = bx;
      ay = by;
      bx = iter.x;
      by = iter.y;
      n++;
    }
    // the first and last vertices are the same
    return n > 2 && isSpike(ax, ay, bx, by, x1, y1);
  });
}

// Test if segments ab and bc are collinear and have opposite directions
function isSpike(ax, ay, bx, by, cx, cy) {
  var abx = bx - ax, aby = by - ay, bcx = cx - bx, bcy = cy - by;
  var dot = abx * bcx + aby * bcy;
  return dot < 0 && Math.abs(abx * bcy - aby * bcx) < -dot * 1e-9;
}

// Test if any of the rings of a shape is directly inside another ring of the same
// type, or if a hole is not inside any ring.
// (Assumes that the rings do not cross.)
function shapeHasNestingError(shp, arcs) {
  if (shp.length < 2) return false;
  var index = new PathIndex(shp.map(function(ids) { return [ids]; }), arcs);
  var areas = shp.map(function(ids) { return getPlanarPathArea(ids, arcs); });
  return shp.some(function(ids, i) {
    var parentId = index.findSmallestEnclosingPolygon(ids);
    return areas[i] > 0 && parentId > -1 && areas[parentId] > 0 ||
      areas[i] < 0 && (parentId == -1 || areas[parentId] < 0);
  });
}

// Convert rings that touch themselves at a vertex into several simple rings
function divideRingsAtRepeatedNodes(shp, arcs) {
  return shp.reduce(function(memo, ids) {
    if (ids.length == 1) {
      memo.push(ids);
      return memo;
    }
    var path = [], keys = [], index = new Map();
    ids.forEach(function(id) {
      var p = arcs.getVertex(id, 0);
      var key = p.x + ',' + p.y;
      if (index.has(key)) {
        var i = index.get(key);
        memo.push(path.splice(i));
        keys.splice(i).forEach(function(k) { index.delete(k); });
      }
      index.set(key, path.length);
      keys.push(key);
      path.push(id);
    });
    memo.push(path);
    return memo;
  }, []);
}

function shapeCrossesAntimeridian(shp, arcs) {
  var found = false;
  forEachArcId(shp, function(arcId) {
    arcs.forEachArcSegment(arcId, function(i, j, xx) {
      if (Math.abs(xx[i] - xx[j]) > 180) found = true;
    });
  });
  return found;
}
