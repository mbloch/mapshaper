import cmd from '../mapshaper-cmd';
import {
  getCrsInfo,
  getDatasetCRS,
  getDatasetCrsInfo,
  isLatLngCRS,
  setDatasetCrsInfo
} from '../crs/mapshaper-projections';
import { getPointBufferPolygon } from '../buffer/mapshaper-point-buffer';
import { getBufferDistanceFunction } from '../buffer/mapshaper-buffer-common';
import { runCommandInLatLng } from '../commands/mapshaper-buffer';
import { getGeodesicDistanceFunction, getGeodeticSegmentFunction } from '../geom/mapshaper-geodesic';
import {
  getEnclosingCircle,
  getSphericalEnclosingCircle
} from '../geom/mapshaper-enclosing-circle';
import { convertDistanceParam } from '../geom/mapshaper-units';
import { probablyDecimalDegreeBounds } from '../geom/mapshaper-latlon';
import { Bounds } from '../geom/mapshaper-bounds';
import { importGeoJSON } from '../geojson/geojson-import';
import { layerHasGeometry, setOutputLayerName } from '../dataset/mapshaper-layer-utils';
import { mergeDatasetsIntoDataset } from '../dataset/mapshaper-merging';
import { withActiveUndoTransaction } from '../undo/mapshaper-undo-tracking';
import { stop } from '../utils/mapshaper-logging';
import utils from '../utils/mapshaper-utils';

// Create a circle around each feature in a layer, or one circle around all of
// the features.
cmd.circles = function(lyr, dataset, opts) {
  var records = !opts.single && lyr.data ? lyr.data.getRecords() : null;
  var crsInfo = getDatasetCrsInfo(dataset);
  var circles, outputLayers;
  if (!layerHasGeometry(lyr)) {
    stop('Layer is missing geometric shapes');
  }
  circles = makeCircleDataset(lyr, dataset, opts);
  setDatasetCrsInfo(circles, crsInfo);
  outputLayers = mergeDatasetsIntoDataset(dataset, [circles]);
  if (records) {
    outputLayers[0].data = opts.no_replace ? lyr.data.clone() : lyr.data;
  }
  setOutputLayerName(outputLayers[0], lyr, opts.single ? 'circle' : 'circles', opts);
  return outputLayers;
};

// Create a circle from center coordinates and a radius
// target: (optional) the circle uses the coordinate system of this target
// Returns a dataset
cmd.circle = function(target, opts) {
  var center = opts.center;
  var crsInfo, points, dataset;
  if (center.length != 2 || !center.every(utils.isFiniteNumber)) {
    stop('Expected center= to be a pair of coordinates');
  }
  if (!opts.radius) {
    stop('The center option requires a radius');
  }
  crsInfo = target && getDatasetCrsInfo(target.dataset) ||
    probablyDecimalDegreeBounds(new Bounds(center.concat(center))) && getCrsInfo('wgs84') || {};
  points = importGeoJSON({type: 'Point', coordinates: center}, {});
  setDatasetCrsInfo(points, crsInfo);
  dataset = makeCircleDataset(points.layers[0], points, Object.assign({}, opts, {single: true}));
  setDatasetCrsInfo(dataset, crsInfo);
  dataset.layers[0].name = opts.name || 'circle';
  return dataset;
};

function makeCircleDataset(lyr, dataset, opts) {
  return withActiveUndoTransaction(null, function() {
    if (opts.geodesic && !isLatLngCRS(getDatasetCRS(dataset))) {
      return runCommandInLatLng(lyr, dataset, function(lyr2, dataset2) {
        return importCircles(lyr2, dataset2, opts);
      });
    }
    return importCircles(lyr, dataset, opts);
  });
}

function importCircles(lyr, dataset, opts) {
  var geometries = makeCircles(lyr, dataset, opts);
  if (!geometries.some(Boolean)) {
    stop(lyr.geometry_type == 'point' ? 'Point features require a radius' :
      'Unable to create any circles');
  }
  return importGeoJSON({type: 'GeometryCollection', geometries: geometries}, {});
}

function makeCircles(lyr, dataset, opts) {
  var crs = getDatasetCRS(dataset);
  var spherical = isLatLngCRS(crs);
  var vertices = opts.vertices || (opts.single ? 360 : 72);
  var geod = getGeodeticSegmentFunction(crs);
  var getDistance = spherical ? getGeodesicDistanceFunction(crs) : null;
  if (vertices >= 3 === false) {
    stop('Expected vertices= to be 3 or more');
  }
  var getRadius = opts.radius ? getBufferDistanceFunction(lyr, dataset, opts) : null;
  var shapes = lyr.shapes;
  if (opts.single) {
    shapes = [[]];
    lyr.shapes.forEach(function(shp) {
      if (shp) shp.forEach(function(part) { shapes[0].push(part); });
    });
  }
  return shapes.map(function(shp, i) {
    var points = getShapePoints(shp, lyr, dataset, spherical);
    var circle, radius;
    if (points.length === 0) return null;
    circle = spherical ? getSphericalEnclosingCircle(points, getDistance) : getEnclosingCircle(points);
    if (!circle) {
      stop('Unable to create a circle around features that extend across more than half of the globe');
    }
    // The sides of the output polygon are inside the circle that its vertices are
    // on, so an enclosing circle needs to be slightly larger
    radius = getRadius ? getRadius(i) : circle.radius / Math.cos(Math.PI / vertices);
    if (opts.offset) {
      radius += parseOffset(opts.offset, circle.radius, crs);
    }
    return radius > 0 ? getPointBufferPolygon([circle.center], radius, vertices, geod, spherical) : null;
  });
}

// Percentages are relative to the diameter (like the offset option of -rectangles,
// which uses a percentage of width and height)
function parseOffset(offset, radius, crs) {
  var str = String(offset);
  var pct = str.trim().endsWith('%') ? Number(str.trim().slice(0, -1)) : null;
  if (pct === null) return convertDistanceParam(str, crs);
  if (!utils.isFiniteNumber(pct)) stop('Invalid offset:', offset);
  return pct / 100 * radius * 2;
}

function getShapePoints(shp, lyr, dataset, spherical) {
  var points = [];
  if (!shp) return points;
  if (lyr.geometry_type == 'point') return shp;
  shp.forEach(function(path) {
    var iter = dataset.arcs.getShapeIter(path);
    var prev = null, p;
    while (iter.hasNext()) {
      p = [iter.x, iter.y];
      if (spherical && prev) addSegmentPoints(points, prev, p);
      points.push(p);
      prev = p;
    }
  });
  return points;
}

// Long segments in lat-long coordinates (e.g. the sides of a lat-long rectangle)
// can curve outside of a circle that contains their endpoints
function addSegmentPoints(points, a, b) {
  var n = Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])));
  for (var i=1; i<n; i++) {
    points.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]);
  }
}
