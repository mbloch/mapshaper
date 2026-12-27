import { findPairsOfNeighbors } from '../polygons/mapshaper-polygon-neighbors';
import { insertFieldValues, requirePolygonLayer, requireDataField } from '../dataset/mapshaper-layer-utils';
import { parsePercent } from '../cli/mapshaper-option-parsing-utils';
import { parseMeasure, convertAreaParam, convertDistanceParam } from '../geom/mapshaper-units';
import { getDatasetCRS } from '../crs/mapshaper-projections';
import { compileGroupCalcExpression } from '../commands/mapshaper-calc';
import { requireBooleanResult } from '../expressions/mapshaper-expression-utils';
import { MinHeap } from '../simplify/mapshaper-heap';
import { WGS84 } from '../geom/mapshaper-geom-constants';
import cmd from '../mapshaper-cmd';
import geom from '../geom/mapshaper-geom';
import utils from '../utils/mapshaper-utils';
import { message, stop } from '../utils/mapshaper-logging';

// Assign a cluster id to each polygon in a dataset, which can be used with
//   one of the dissolve commands to dissolve the clusters
// Works by iteratively merging the pair of adjacent polygons or clusters with the
//   smallest distance between centroids, unless the merged cluster would exceed a limit.
// Results are not optimal -- may be useful for creating levels of detail on
//   interactive maps, not useful for analysis.
//
cmd.cluster = function(lyr, dataset, opts) {
  requirePolygonLayer(lyr);
  if (opts.group_by) requireDataField(lyr, opts.group_by);
  var clusterIds = calcPolygonClusters(lyr, dataset, opts);
  var idField = opts.id_field || "cluster";
  insertFieldValues(lyr, idField, clusterIds);
  message(utils.format('Grouped %,d feature%s into %,d cluster%s', clusterIds.length,
    utils.pluralSuffix(clusterIds.length), utils.uniq(clusterIds).length,
    utils.pluralSuffix(utils.uniq(clusterIds).length)));
  return lyr;
};

function calcPolygonClusters(lyr, dataset, opts) {
  var arcs = dataset.arcs;
  var size = lyr.shapes.length;
  if (!arcs || size === 0) return lyr.shapes.map(function(shp, i) { return i; }); // no geometry
  var pct = opts.pct ? parsePercent(opts.pct) : 1;
  var count = Math.round(size * pct); // max number of merges
  var records = opts.group_by && lyr.data ? lyr.data.getRecords() : null;
  var limits = [getSizeFilter(lyr, dataset, opts), getExpressionFilter(lyr, arcs, opts)].filter(Boolean);
  var calcDistance = arcs.isPlanar() ? geom.distance2D : geom.greatCircleDistance;

  // working set of polygons and clusters; items are set to null after they are merged
  var items = lyr.shapes.map(function(shp, i) {
    var item = {
      ids: [i],
      area: geom.getShapeArea(shp, arcs),
      bounds: arcs.getMultiShapeBounds(shp),
      centroid: geom.getShapeCentroid(shp, arcs), // centroid of largest ring
      group: records ? records[i]?.[opts.group_by] ?? null : null,
      pairs: [] // indexes of adjacent pairs that include this item
    };
    limits.forEach(function(o) { o.init(item, i); });
    return item;
  });

  // pairs of adjacent items; duplicate pairs are set to null
  var pairs = findPairsOfNeighbors(lyr, arcs).filter(function(ab) {
    return items[ab[0]].group === items[ab[1]].group;
  });
  pairs.forEach(function(ab, i) {
    items[ab[0]].pairs.push(i);
    items[ab[1]].pairs.push(i);
  });

  var heap = new MinHeap();
  var pairId, a, b;
  heap.init(pairs.map(getScore));
  while (count-- > 0 && pairs.length > 0 && heap.peekValue() < Infinity) {
    pairId = heap.peek();
    a = items[pairs[pairId][0]];
    b = items[pairs[pairId][1]];
    items[pairs[pairId][0]] = null;
    items[pairs[pairId][1]] = null;
    removePair(pairId);
    items.push(mergeItems(a, b));
    updatePairs(items.length - 1);
  }

  // Assign a sequential id to each of the remaining original shapes and the
  // new aggregated shapes
  return items.filter(Boolean).reduce(function(memo, item, clusterId) {
    item.ids.forEach(function(id) {
      memo[id] = clusterId;
    });
    return memo;
  }, []);

  // Returns Infinity if the items can't be merged. This can change if one of the items
  // is merged with a different item, so the pair is not removed.
  function getScore(pair) {
    var a = items[pair[0]],
        b = items[pair[1]];
    var score = calcDistance(a.centroid.x, a.centroid.y, b.centroid.x, b.centroid.y);
    var isValid = score >= 0 && limits.every(function(o) { return o.test(a, b); });
    return isValid ? score : Infinity;
  }

  function removePair(id) {
    pairs[id] = null;
    heap.updateValue(id, Infinity);
  }

  function mergeItems(a, b) {
    var area = a.area + b.area;
    var k = area > 0 ? a.area / area : 0.5;
    var merged = {
      ids: a.ids.concat(b.ids),
      area: area,
      bounds: a.bounds.mergeBounds(b.bounds),
      centroid: {
        x: a.centroid.x * k + b.centroid.x * (1 - k),
        y: a.centroid.y * k + b.centroid.y * (1 - k)
      },
      group: a.group,
      pairs: a.pairs.concat(b.pairs)
    };
    limits.forEach(function(o) {
      if (o.merge) o.merge(merged, a, b);
    });
    return merged;
  }

  // Update the pairs of a newly merged item
  function updatePairs(itemId) {
    var item = items[itemId];
    var index = new Set(); // ids of adjacent items
    item.pairs = item.pairs.filter(function(pairId) {
      var pair = pairs[pairId];
      if (!pair) return false;
      var i = items[pair[0]] === null ? 0 : 1; // position of the item that was merged
      var adjacentId = pair[1 - i];
      if (index.has(adjacentId)) { // both of the merged items were adjacent to this item
        removePair(pairId);
        return false;
      }
      index.add(adjacentId);
      pair[i] = itemId;
      heap.updateValue(pairId, getScore(pair));
      return true;
    });
  }
}

// Returns an object for applying the max-width=, max-height= and max-area= options, or null
function getSizeFilter(lyr, dataset, opts) {
  var crs = getDatasetCRS(dataset);
  var maxWidth = getLimit(opts.max_width, convertDistanceParam);
  var maxHeight = getLimit(opts.max_height, convertDistanceParam);
  var maxArea = getLimit(opts.max_area, convertAreaParam);
  // width and height are measured in meters if the coordinates are lat-long and the
  // limit has units
  var useMeters = !!(crs && crs.is_latlong);
  var widthInMeters = useMeters && hasUnits(opts.max_width);
  var heightInMeters = useMeters && hasUnits(opts.max_height);
  var metersPerDegree = WGS84.SEMIMAJOR_AXIS * Math.PI / 180;
  if (maxWidth == Infinity && maxHeight == Infinity && maxArea == Infinity) return null;

  return {
    init: function() {},
    test: function(a, b) {
      var bounds = a.bounds.clone().mergeBounds(b.bounds);
      var width = bounds.width();
      var height = bounds.height();
      if (widthInMeters) {
        width *= metersPerDegree * Math.cos(bounds.centerY() * Math.PI / 180);
      }
      if (heightInMeters) {
        height *= metersPerDegree;
      }
      return a.area + b.area <= maxArea && width <= maxWidth && height <= maxHeight;
    }
  };

  // a limit without units is in source units
  function getLimit(opt, convert) {
    if (!opt) return Infinity;
    return hasUnits(opt) ? convert(opt, crs) : parseMeasure(opt).value;
  }

  function hasUnits(opt) {
    return !!opt && !!parseMeasure(opt).units;
  }
}

// Returns an object for applying the where= option, or null
// The expression is applied to all of the features in a cluster, so it uses calc functions
function getExpressionFilter(lyr, arcs, opts) {
  var bounds = null;
  var calc;
  if (!opts.where) return null;
  calc = compileGroupCalcExpression(lyr, arcs, opts.where, {
    width: function() { return bounds.width(); },
    height: function() { return bounds.height(); }
  });
  if (calc.calls.length === 0 && !/\b(width|height)\s*\(/.test(opts.where)) {
    stop('Expected the where= expression to contain a function that applies to a cluster, ' +
      'like count() or sum(). Received:', opts.where);
  }
  return {
    init: function(item, i) {
      item.data = calc.getFeatureData(i);
    },
    test: function(a, b) {
      var result;
      bounds = a.bounds.clone().mergeBounds(b.bounds);
      result = calc.getResult(calc.mergeData(a.data, b.data));
      requireBooleanResult(result, 'The where= expression must return true or false');
      return result;
    },
    merge: function(dest, a, b) {
      dest.data = calc.mergeData(a.data, b.data);
    }
  };
}
