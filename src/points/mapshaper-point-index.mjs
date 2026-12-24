import geom from '../geom/mapshaper-geom';
import utils from '../utils/mapshaper-utils';
import { forEachPoint } from '../points/mapshaper-point-utils';
import { requireSinglePointLayer } from '../dataset/mapshaper-layer-utils';
import { isLatLngCRS } from '../crs/mapshaper-projections';
import { convertDistanceParam } from '../geom/mapshaper-units';
import * as geokdbush from '../thirdparty/geokdbush';
import require from '../mapshaper-require';

export function PointIndex(srcLyr, crs, opts) {
  requireSinglePointLayer(srcLyr);
  var points = [];
  var featureIds = []; // point ids differ from feature ids if there are null shapes
  forEachPoint(srcLyr.shapes, function(p, shpId) {
    points.push(p);
    featureIds.push(shpId);
  });
  var maxDist = opts.max_distance ? convertDistanceParam(opts.max_distance, crs) : 1e-3;
  var kdbush = require('kdbush');
  var index = new kdbush(points);
  var lookup = getLookupFunction(index, crs, maxDist);
  var getDistance = crs && isLatLngCRS(crs) ? geom.greatCircleDistance : geom.distance2D;

  // Returns ids of matching source features, sorted from nearest to farthest
  // (distance is measured from the closest point of a multipoint shape)
  this.lookupByMultiPoint = function(shape) {
    var distances = new Map();
    (shape || []).forEach(function(p) {
      lookup(p).forEach(function(pointId) {
        var p2 = points[pointId];
        var id = featureIds[pointId];
        var dist = getDistance(p[0], p[1], p2[0], p2[1]);
        if (!distances.has(id) || dist < distances.get(id)) {
          distances.set(id, dist);
        }
      });
    });
    return Array.from(distances.keys()).sort(function(a, b) {
      return distances.get(a) - distances.get(b) || a - b;
    });
  };
}

function getLookupFunction(index, crs, meterDist) {
  var geodetic = crs ? isLatLngCRS(crs) : false;
  var toMeter = crs && crs.to_meter || 1;
  if (geodetic) {
    return function(p) {
      // kdbush uses km
      return geokdbush.around(index, p[0], p[1], Infinity, meterDist / 1000);
    };
  }
  return function(p) {
    return index.within(p[0], p[1], meterDist / toMeter);
  };
}
