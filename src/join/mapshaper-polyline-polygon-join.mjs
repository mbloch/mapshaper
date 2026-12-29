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
  var pointLyr, polygonIds, lineIds;
  if (opts.point_method) {
    pointLyr = pointsFromPolylinesForJoin(source.layer, source.dataset);
    return joinPointsToPolygons(targetLyr, targetDataset.arcs, pointLyr, opts);
  }
  validateOpts(opts);
  polygonIds = findPolygonsByPolyline(source.layer, source.dataset, targetLyr, targetDataset);
  lineIds = invertIndex(polygonIds, targetLyr.shapes.length);
  return joinByIndex(targetLyr, source.layer, lineIds, opts, function(lineId) {
    return polygonIds[lineId].divided;
  });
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
  ['largest_overlap', 'min_overlap_pct', 'min_overlap_area'].forEach(function(name) {
    if (opts[name]) {
      stop('The ' + name.replace(/_/g, '-') + ' option only applies to polygon-to-polygon joins');
    }
  });
}

// index: array of source ids (or null) for each target feature
// sourceIsDivided: (optional) see joinTableToLayer()
function joinByIndex(targetLyr, sourceLyr, index, opts, sourceIsDivided) {
  var joinFunction = function(i) { return index[i]; };
  joinFunction.sourceIsDivided = sourceIsDivided;
  prepJoinLayers(targetLyr, sourceLyr);
  return joinTableToLayer(targetLyr, sourceLyr.data, joinFunction, opts);
}

// Returns an array containing the ids of the polygon features that each polyline
// feature overlaps (in ascending order), or null if there are none. The array has
// a "divided" property, which is false if the entire polyline is inside each polygon.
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
      var counts = new Map(); // number of arcs inside each polygon
      var arcCount = 0;
      var ids;
      forEachArcId(shp || [], function(arcId) {
        var boundaryIds = boundaryIndex.get(absArcId(arcId)) || [];
        arcCount++;
        // Arcs have been divided where paths cross, so an arc is either on the
        // boundary of a polygon, entirely inside it or entirely outside it.
        // (boundary arcs are looked up, because a point-in-polygon test is
        // not reliable for points on a boundary)
        boundaryIds.forEach(function(id) { addArcs(id, 0); });
        index.findShapesEnclosingArc(arcId).forEach(function(id) {
          addArcs(id, boundaryIds.includes(id) ? 0 : 1);
        });
      });
      function addArcs(id, n) { counts.set(id, (counts.get(id) || 0) + n); }
      if (counts.size === 0) return null;
      ids = Array.from(counts.keys()).sort(function(a, b) { return a - b; });
      ids.divided = ids.some(function(id) { return counts.get(id) < arcCount; });
      return ids;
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
