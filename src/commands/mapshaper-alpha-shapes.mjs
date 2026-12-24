import { importGeoJSON } from '../geojson/geojson-import';
import cmd from '../mapshaper-cmd';
import { message, stop } from '../utils/mapshaper-logging';
import utils from '../utils/mapshaper-utils';
import { convertDistanceParam } from '../geom/mapshaper-units';
import { exportPathData } from '../paths/mapshaper-path-export';
import { groupPolygonRings } from '../polygons/mapshaper-ring-nesting';
import { getDatasetCRS, isLatLngDataset } from '../crs/mapshaper-projections';
import { requirePointLayer, setOutputLayerName } from '../dataset/mapshaper-layer-utils';
import Delaunator from 'delaunator';
import { getPointsInLayer } from '../points/mapshaper-point-utils';
import { mergeDatasets } from '../dataset/mapshaper-merging';
import { greatCircleDistance, distance2D } from '../geom/mapshaper-basic-geom';
import { buildTopology } from '../topology/mapshaper-topology';
import { cleanLayers } from '../commands/mapshaper-clean';
import { markDatasetChanged, noteDatasetWillChange } from '../undo/mapshaper-undo-tracking';

// Convert a point layer to a single polygon feature that follows the outline of
// the points (a concave hull). Points are connected if they belong to a Delaunay
// triangle with no side longer than the interval= distance.
// Known limitation: the triangulation is planar, so points on opposite sides of
// the antimeridian are not connected.
cmd.alphaShapes = function(pointLyr, targetDataset, opts) {
  requirePointLayer(pointLyr);
  var interval = getIntervalParam(targetDataset, opts);
  var filter = getAlphaDistanceFilter(targetDataset, interval);
  var points = getPointsInLayer(pointLyr);
  var triangles = findAlphaTriangles(points, filter);
  var lyr = triangles.length > 0 ?
    addPolygonLayer(targetDataset, points, triangles, opts) : null;
  if (lyr) {
    printResultMessage(lyr, targetDataset.arcs, points, triangles);
  } else {
    lyr = {geometry_type: 'polygon', shapes: []};
    message(getEmptyResultMessage(points));
  }
  setOutputLayerName(lyr, pointLyr, null, opts);
  return lyr;
};

// Returns a distance in meters (lat-long datasets) or in the units of the CRS
function getIntervalParam(dataset, opts) {
  if (opts.interval === undefined) {
    stop('Command requires an interval= parameter');
  }
  var interval = convertDistanceParam(opts.interval, getDatasetCRS(dataset));
  if (interval > 0 === false) {
    stop('Expected interval= to be greater than 0');
  }
  return interval;
}

export function getAlphaDistanceFilter(dataset, interval) {
  return isLatLngDataset(dataset) ? getSphericalFilter(interval) : getPlanarFilter(interval);
}

function getPlanarFilter(interval) {
  return function(a, b) {
    return distance2D(a[0], a[1], b[0], b[1]) <= interval;
  };
}

// interval: distance in meters
function getSphericalFilter(interval) {
  return function(a, b) {
    return greatCircleDistance(a[0], a[1], b[0], b[1]) <= interval;
  };
}

// Returns an array of point ids; each group of three ids is a triangle in CCW order
function findAlphaTriangles(points, filter) {
  var ids = Delaunator.from(points).triangles;
  var retained = [];
  var a, b, c;
  for (var i=0, n=ids.length; i<n; i+=3) {
    a = points[ids[i]];
    b = points[ids[i+1]];
    c = points[ids[i+2]];
    if (filter(a, b) && filter(b, c) && filter(a, c)) {
      retained.push(ids[i], ids[i+1], ids[i+2]);
    }
  }
  return retained;
}

// Merge the triangles into a polygon and add its arcs to the target dataset
// Returns a layer with one feature, or null if the triangles have collapsed
function addPolygonLayer(targetDataset, points, triangles, opts) {
  var dataset = importGeoJSON(getTriangleGeometry(points, triangles));
  buildTopology(dataset);
  if (!opts.debug) {
    // allow_empty prevents a message about the number of retained features
    cleanLayers(dataset.layers, dataset, {quiet: true, allow_empty: true});
  }
  if (!dataset.layers[0].shapes?.[0]) return null;
  var merged = mergeDatasets([targetDataset, dataset]);
  noteDatasetWillChange(targetDataset, {operation: 'alpha-shapes', unit: 'arcs'});
  targetDataset.arcs = merged.arcs;
  markDatasetChanged(targetDataset, {operation: 'alpha-shapes', unit: 'arcs'});
  return merged.layers.pop();
}

function getTriangleGeometry(points, triangles) {
  var coordinates = [];
  var a, b, c;
  for (var i=0, n=triangles.length; i<n; i+=3) {
    a = points[triangles[i]];
    b = points[triangles[i+1]];
    c = points[triangles[i+2]];
    coordinates.push([[c, b, a, c]]);
  }
  return {type: 'MultiPolygon', coordinates: coordinates};
}

function printResultMessage(lyr, arcs, points, triangles) {
  var parts = groupPolygonRings(exportPathData(lyr.shapes[0], arcs, 'polygon').pathData, arcs).length;
  var outside = countOutsidePoints(points, triangles);
  message(utils.format('Created %,d polygon%s from %,d point%s', parts,
    utils.pluralSuffix(parts), points.length, utils.pluralSuffix(points.length)) +
    (outside > 0 ? utils.format(' (%,d point%s left out)', outside, outside == 1 ? ' was' : 's were') : ''));
}

function getEmptyResultMessage(points) {
  return points.length < 3 ?
    'No polygons were created: at least three points are needed' :
    'No polygons were created: try a larger interval= value (points on a straight line cannot form a polygon)';
}

// Count points that are not a vertex of any triangle
function countOutsidePoints(points, triangles) {
  var used = new Uint8Array(points.length);
  triangles.forEach(function(id) {used[id] = 1;});
  if (!used.includes(0)) return 0;
  // the triangulation uses only one of a group of duplicate points
  var index = new Set();
  points.forEach(function(p, i) {
    if (used[i]) index.add(p[0] + ',' + p[1]);
  });
  return points.filter(function(p, i) {
    return !used[i] && !index.has(p[0] + ',' + p[1]);
  }).length;
}
