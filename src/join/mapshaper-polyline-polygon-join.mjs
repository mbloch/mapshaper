import { polylineToMidpoints } from '../paths/mapshaper-polyline-to-point';
import { applyPointLayerJoin, joinPolygonsToPoints, joinPointsToPolygons, prepJoinLayers } from '../join/mapshaper-point-polygon-join';
import { joinTableToLayer } from '../join/mapshaper-join-tables';
import { addIntersectionCuts } from '../paths/mapshaper-intersection-cuts';
import { PathIndex } from '../paths/mapshaper-path-index';
import { absArcId } from '../paths/mapshaper-arc-utils';
import { forEachArcId } from '../paths/mapshaper-path-utils';
import { cloneShapes } from '../paths/mapshaper-shape-utils';
import { mergeDatasets } from '../dataset/mapshaper-merging';
import { withActiveUndoTransaction } from '../undo/mapshaper-undo-tracking';
import { stop } from '../utils/mapshaper-logging';

export function joinPolylinesToPolygons(targetLyr, targetDataset, source, opts) {
  var pointLyr, lineIds;
  if (opts.point_method) {
    pointLyr = pointsFromPolylinesForJoin(source.layer, source.dataset);
    return joinPointsToPolygons(targetLyr, targetDataset.arcs, pointLyr, opts);
  }
  validateOpts(opts);
  lineIds = invertIndex(findPolygonsByPolyline(source.layer, source.dataset,
    targetLyr, targetDataset), targetLyr.shapes.length);
  return joinByIndex(targetLyr, source.layer, lineIds, opts);
}

export function joinPolygonsToPolylines(targetLyr, targetDataset, source, opts) {
  var pointLyr, polygonIds, retn;
  if (opts.point_method) {
    pointLyr = pointsFromPolylinesForJoin(targetLyr, targetDataset);
    retn = joinPolygonsToPoints(pointLyr, source.layer, source.dataset.arcs, opts);
    applyPointLayerJoin(targetLyr, pointLyr, retn);
    return retn;
  }
  validateOpts(opts);
  polygonIds = findPolygonsByPolyline(targetLyr, targetDataset, source.layer, source.dataset);
  return joinByIndex(targetLyr, source.layer, polygonIds, opts);
}

function pointsFromPolylinesForJoin(lyr, dataset) {
  var shapes = lyr.shapes.map(function(shp) {
    return polylineToMidpoints(shp, dataset.arcs);
  });
  return {
    geometry_type: 'point',
    shapes: shapes,
    data: lyr.data // TODO copy if needed
  };
}

function validateOpts(opts) {
  ['interpolate', 'largest_overlap', 'min_overlap_pct', 'min_overlap_area'].forEach(function(name) {
    if (opts[name]) {
      stop('The ' + name.replace(/_/g, '-') + ' option only applies to polygon-to-polygon joins');
    }
  });
}

// index: array of source ids (or null) for each target feature
function joinByIndex(targetLyr, sourceLyr, index, opts) {
  prepJoinLayers(targetLyr, sourceLyr);
  return joinTableToLayer(targetLyr, sourceLyr.data, function(i) {
    return index[i];
  }, opts);
}

// Returns an array containing the ids of the polygon features that each polyline
// feature overlaps (in ascending order), or null if there are none.
// A polyline overlaps a polygon if part of it is inside the polygon or follows
// its boundary. Polylines that only touch the boundary at a point don't overlap.
//
// Intersections are found using a temporary copy of the two layers, so vertices
// are not added to the original paths where they cross.
function findPolygonsByPolyline(lineLyr, lineDataset, polygonLyr, polygonDataset) {
  return withActiveUndoTransaction(null, function() {
    var merged = getTemporaryDataset(lineLyr, lineDataset, polygonLyr, polygonDataset);
    var lineShapes, polygonShapes, index, boundaryIndex;
    if (!merged.arcs) return lineLyr.shapes.map(function() { return null; });
    // (rebuilding topology, so paths that coincide are sure to use the same arcs)
    addIntersectionCuts(merged, {rebuild_topology: true});
    lineShapes = merged.layers[0].shapes; // (the original arrays may be replaced)
    polygonShapes = merged.layers[1].shapes;
    index = new PathIndex(polygonShapes, merged.arcs);
    boundaryIndex = getBoundaryIndex(polygonShapes);
    return lineShapes.map(function(shp) {
      var ids = new Set();
      forEachArcId(shp || [], function(arcId) {
        // Arcs have been divided where paths cross, so an arc is either on the
        // boundary of a polygon, entirely inside it or entirely outside it.
        // (boundary arcs are looked up, because a point-in-polygon test is
        // not reliable for points on a boundary)
        (boundaryIndex.get(absArcId(arcId)) || []).forEach(addId);
        index.findShapesEnclosingArc(arcId).forEach(addId);
      });
      function addId(id) { ids.add(id); }
      return ids.size > 0 ? Array.from(ids).sort(function(a, b) { return a - b; }) : null;
    });
  });
}

function getTemporaryDataset(lineLyr, lineDataset, polygonLyr, polygonDataset) {
  var lines = {geometry_type: 'polyline', shapes: cloneShapes(lineLyr.shapes)};
  var polygons = {geometry_type: 'polygon', shapes: cloneShapes(polygonLyr.shapes)};
  if (lineDataset.arcs == polygonDataset.arcs) {
    return mergeDatasets([getTemporarySource([lines, polygons], lineDataset)]);
  }
  return mergeDatasets([
    getTemporarySource([lines], lineDataset),
    getTemporarySource([polygons], polygonDataset)
  ]);
}

function getTemporarySource(layers, dataset) {
  var arcs = dataset.arcs;
  return {
    layers: layers,
    info: dataset.info,
    // mergeDatasets() copies arcs, but first applies any simplification to the
    // original arcs
    arcs: arcs && arcs.getRetainedInterval() > 0 ? arcs.getFilteredCopy() : arcs
  };
}

// Returns an index of the polygon features that use each arc
function getBoundaryIndex(shapes) {
  var index = new Map();
  shapes.forEach(function(shp, shpId) {
    forEachArcId(shp || [], function(arcId) {
      var absId = absArcId(arcId);
      if (index.has(absId)) {
        index.get(absId).push(shpId);
      } else {
        index.set(absId, [shpId]);
      }
    });
  });
  return index;
}

// Convert an array of polygon ids by line id to an array of line ids by polygon id
function invertIndex(arr, n) {
  var inverted = new Array(n).fill(null);
  arr.forEach(function(ids, i) {
    (ids || []).forEach(function(id) {
      if (!inverted[id]) inverted[id] = [];
      inverted[id].push(i);
    });
  });
  return inverted;
}
