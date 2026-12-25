
import { joinTables } from '../join/mapshaper-join-tables';
import { forEachShapePart } from '../paths/mapshaper-shape-utils';
import { requirePolygonLayer } from '../dataset/mapshaper-layer-utils';
import { addIntersectionCuts } from '../paths/mapshaper-intersection-cuts';
import { mergeLayersForOverlay2, normalizeOverlaySource } from '../clipping/mapshaper-overlay-utils';
import { requirePolylineLayer } from '../dataset/mapshaper-layer-utils';
import { dividePolygonsByLines } from '../polygons/mapshaper-polygon-division';
import { copyRecord } from '../datatable/mapshaper-data-utils';
import { message, stop } from '../utils/mapshaper-logging';
import cmd from '../mapshaper-cmd';
import { PathIndex } from '../paths/mapshaper-path-index';
import { DataTable } from '../datatable/mapshaper-data-table';
import { absArcId } from '../paths/mapshaper-arc-utils';
import utils from '../utils/mapshaper-utils';
import {
  markDatasetChanged,
  markLayerChanged,
  noteDatasetWillChange,
  noteLayerWillChange
} from '../undo/mapshaper-undo-tracking';

// Divide polylines by polygons or polygons by polylines
cmd.divide = function(targetLayers, targetDataset, source, opts) {
  var dividePolygons = targetLayers.length > 0 && targetLayers[0].geometry_type == 'polygon';
  if (dividePolygons) {
    targetLayers.forEach(function(lyr) {
      requirePolygonLayer(lyr, 'Target layers should all be polygons or all be polylines');
    });
    if (opts.fields || opts.calc) {
      stop('The fields= and calc= options are not supported when dividing polygons');
    }
  } else {
    targetLayers.forEach(requirePolylineLayer);
  }
  // Check the source layer before merging, because merging modifies the target layers
  var sourceDataset = normalizeOverlaySource(source, targetDataset, opts);
  if (dividePolygons) {
    requirePolylineLayer(sourceDataset.layers[0], 'Dividing polygons requires a polyline source layer');
  } else {
    requirePolygonLayer(sourceDataset.layers[0], 'Dividing polylines requires a polygon source layer');
  }
  targetLayers.forEach(function(lyr) {
    noteLayerWillChange(lyr, {operation: 'divide', unit: 'shapes-data'});
  });
  var mergedDataset = mergeLayersForOverlay2(targetLayers, targetDataset, sourceDataset);
  var nodes = addIntersectionCuts(mergedDataset, opts);
  var sourceLyr = mergedDataset.layers.pop();
  // Assume that topology is now built
  noteDatasetWillChange(targetDataset, {operation: 'divide', unit: 'arcs'});
  targetDataset.arcs = mergedDataset.arcs;
  markDatasetChanged(targetDataset, {operation: 'divide', unit: 'arcs'});
  targetLayers.forEach(function(lyr) {
    if (dividePolygons) {
      dividePolygonLayer(lyr, sourceLyr, nodes.arcs);
    } else {
      dividePolylineLayer(lyr, sourceLyr, nodes, opts);
    }
  });
};

function dividePolygonLayer(polygonLyr, lineLyr, arcs) {
  var records = polygonLyr.data ? polygonLyr.data.getRecords() : null;
  var shapes2 = [];
  var records2 = [];
  var dividedCount = 0;
  dividePolygonsByLines(polygonLyr, lineLyr, arcs).forEach(function(pieces, i) {
    if (pieces.length > 1) dividedCount++;
    pieces.forEach(function(shp, j) {
      shapes2.push(shp);
      if (records) {
        records2.push(j === 0 ? records[i] : copyRecord(records[i]));
      }
    });
  });
  message(utils.format('Divided %,d of %,d polygon feature%s', dividedCount,
    polygonLyr.shapes.length, utils.pluralSuffix(polygonLyr.shapes.length)));
  polygonLyr.shapes = shapes2;
  if (records) {
    polygonLyr.data = new DataTable(records2);
  }
  markLayerChanged(polygonLyr, {operation: 'divide', unit: 'shapes-data'});
}

function dividePolylineLayer(polylineLyr, polygonLyr, nodes, opts) {
  var index = new PathIndex(polygonLyr.shapes, nodes.arcs);
  var records = polylineLyr.data ? polylineLyr.data.getRecords() : [];
  var shapes2 = [];
  var records2 = [];
  var index2 = [];
  var outputLines;
  var outputKeys;
  var outputMatches;
  polylineLyr.shapes.forEach(function(shp, i) {
    var rec = records[i] || {};
    if (!shp) {
      // case: record with no geometry -- retain in the output layer
      shapes2.push(null);
      records2.push(rec);
      return;
    }
    outputLines = [];
    outputKeys = [];
    outputMatches = [];
    forEachShapePart(shp, onPart);
    outputLines.forEach(function(shape2, i) {
      shapes2.push(shape2);
      records2.push(utils.extend({}, rec));
      index2.push(outputMatches[i]);
    });
  });
  polylineLyr.shapes = shapes2;
  polylineLyr.data = new DataTable(records2);
  markLayerChanged(polylineLyr, {operation: 'divide', unit: 'shapes-data'});
  joinTables(polylineLyr.data, polygonLyr.data, function(i) {
    return index2[i] || [];
  }, opts);

  function addDividedParts(parts, keys, matches) {
    var keyId, key;
    for (var i=0; i<parts.length; i++) {
      key = keys[i];
      keyId = outputKeys.indexOf(key);
      if (keyId == -1) {
        outputKeys.push(key);
        outputLines.push([parts[i]]);
        outputMatches.push(matches[i]);
      } else {
        outputLines[keyId].push(parts[i]);
      }
    }
  }

  function getKey(shapeIds) {
    return shapeIds.sort().join(',');
    // multiple matches: treat like no match
    // return shapeIds.length == 1 ? String(shapeIds[0]) : '-1';
  }

  // Partition each part
  function onPart(ids) {
    var parts2 = [];
    var keys2 = [];
    var matches2 = [];
    var prevKey = null;
    var containingIds, key, part2, arcId;
    // assign each arc to a divided shape
    for (var i=0, n=ids.length; i<n; i++) {
      arcId = ids[i];
      containingIds = index.findShapesEnclosingArc(absArcId(arcId));
      key = getKey(containingIds);
      if (key === prevKey) {
        // case: continuation of a part
        part2.push(arcId);
      } else {
        // case: start of a new part
        part2 = [arcId];
        parts2.push(part2);
        keys2.push(key);
        matches2.push(containingIds);
      }
      prevKey = key;
    }
    addDividedParts(parts2, keys2, matches2);
  }
}
