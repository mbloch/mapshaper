import { compileAggregateExpression } from '../expressions/mapshaper-aggregate-expressions';
import { getLayerBounds, getFeatureCount } from '../dataset/mapshaper-layer-utils';
import { getMode } from '../utils/mapshaper-calc-utils';
import { getLayerSelection } from '../dataset/mapshaper-command-utils';
import cmd from '../mapshaper-cmd';
import utils from '../utils/mapshaper-utils';
import { getStashedVar } from '../mapshaper-stash';
import { message, error, stop } from '../utils/mapshaper-logging';
import { DataTable } from '../datatable/mapshaper-data-table';


cmd.calc = function(layers, arcs, opts) {
  var arr = layers.map(lyr => applyCalcExpression(lyr, arcs, opts));
  if (!opts.to_layer) return null;
  return {
    info: {},
    layers: [{
      name: opts.name || 'info',
      data: new DataTable(arr)
    }]
  };
};

// Calculate an expression across a group of features, print and return the result
// Supported functions include sum(), average(), max(), min(), median(), count()
// Functions receive an expression to be applied to each feature (like the -each command)
// Examples: 'sum(this.area)' 'min(income)'
// opts.expression  Expression to evaluate
// opts.where  Optional filter expression (see -filter command)
//
export function applyCalcExpression(lyr, arcs, opts) {
  var msg = opts.expression,
      result, compiled, defs, d;
  if (opts.where) {
    // TODO: implement no_replace option for filter() instead of this
    lyr = getLayerSelection(lyr, arcs, opts);
    msg += ' where ' + opts.where;
  }
  // Save any assigned variables to the defs object, so they will be available
  // for later -each expressions to use.
  defs = getStashedVar('defs');
  compiled = compileCalcExpression(lyr, arcs, opts.expression);
  result = compiled(null, defs);
  if (!opts.to_layer) {
    message(msg + ":  " + result);
  }
  d = {
    expression: opts.expression,
    value: result
  };
  if (opts.where) d.where = opts.where;
  if (lyr.name) d.layer_name = lyr.name;
  return d;
}

export function evalCalcExpression(lyr, arcs, exp) {
  return compileCalcExpression(lyr, arcs, exp)();
}

// extraCtx: (optional) object with additional properties for the expression context
export function compileCalcExpression(lyr, arcs, exp, extraCtx) {
  var rowNo = 0, recId = -1, cols = [];
  var captureFunctions = { // capture the values of each feature
        count: noop,
        sum: captureNum,
        sums: capture,
        average: captureNum,
        mean: captureNum,
        median: captureNum,
        quantile: captureNum,
        iqr: captureNum,
        quartile1: captureNum,
        quartile2: captureNum,
        quartile3: captureNum,
        min: captureNum,
        max: captureNum,
        mode: capture,
        collect: capture,
        collectIds: captureId,
        first: captureFirst,
        every: captureEvery,
        some: captureSome,
        last: captureLast
      },
      resultFunctions = { // calculate results from the captured data
        count: function() {return rowNo;},
        sum: utils.sum,
        sums: sums,
        median: utils.findMedian,
        quantile: utils.findQuantile,
        iqr: function(arr) {
          return utils.findQuantile(arr, 0.75) - utils.findQuantile(arr, 0.25);
        },
        quartile1: function(arr) { return utils.findQuantile(arr, 0.25); },
        quartile2: utils.findMedian,
        quartile3: function(arr) { return utils.findQuantile(arr, 0.75); },
        min: min,
        max: max,
        average: utils.mean,
        mean: utils.mean,
        mode: getMode,
        collect: pass,
        collectIds: pass,
        first: pass,
        every: pass,
        some: pass,
        last: pass
      },
      nodataValues = { // results if no records are processed (default is null)
        count: 0,
        sum: 0,
        every: false,
        some: false
      },
      len = getFeatureCount(lyr),
      resultContext = null,
      compiled;

  if (lyr.geometry_type) {
    // add functions related to layer geometry (e.g. for subdivide())
    resultContext = {
      width: function() {return getLayerBounds(lyr, arcs).width();},
      height: function() {return getLayerBounds(lyr, arcs).height();}
    };
  }

  compiled = compileAggregateExpression(exp, lyr, arcs, {
    functions: Object.keys(captureFunctions),
    capture: function(i, val) {
      captureFunctions[compiled.calls[i].name](val, i);
    },
    result: function(i, arg2) {
      var name = compiled.calls[i].name;
      if (rowNo > 0) return resultFunctions[name](cols[i], arg2);
      return name in nodataValues ? nodataValues[name] : null;
    },
    context: extraCtx,
    result_context: resultContext
  });

  // @destRec: optional destination record for assignments
  return function(ids, destRec) {
    var result;
    // phase 1: capture data
    if (ids) procRecords(ids);
    else procAll();
    // phase 2: calculate
    result = compiled.getResult(destRec);
    reset();
    return result;
  };

  function pass(o) {return o;}

  function max(arr) {
    return utils.getArrayBounds(arr).max;
  }

  function sums(arr) {
    var n = arr && arr.length ? arr[0].length : 0;
    var output = utils.initializeArray(Array(n), 0);
    arr.forEach(function(arr) {
      if (!arr || !arr.length) return;
      for (var i=0; i<n; i++) {
        output[i] += +arr[i] || 0;
      }
    });
    return output;
  }

  function min(arr) {
    return utils.getArrayBounds(arr).min;
  }

  function procAll() {
    for (var i=0; i<len; i++) {
      procRecord(i);
    }
  }

  function procRecords(ids) {
    ids.forEach(procRecord);
  }

  function procRecord(i) {
    if (i < 0 || i >= len) error("Invalid record index");
    recId = i;
    compiled.addRecord(i);
    rowNo++;
  }

  function noop() {}

  function reset() {
    recId = -1;
    rowNo = 0;
    cols = [];
  }

  // i: index of the function call
  function capture(val, i) {
    if (rowNo === 0) cols[i] = [];
    cols[i].push(val);
  }

  function captureNum(val, i) {
    if (isNaN(val) && val) { // accepting falsy values (be more strict?)
      stop("Expected a number, received:", val);
    }
    capture(val, i);
  }

  function captureId(val, i) {
    capture(recId, i);
  }

  function captureFirst(val, i) {
    if (rowNo === 0) cols[i] = val;
  }

  function captureLast(val, i) {
    cols[i] = val;
  }

  function captureEvery(val, i) {
    cols[i] = !!val && (rowNo === 0 || cols[i]);
  }

  function captureSome(val, i) {
    cols[i] = !!val || (rowNo > 0 && cols[i]);
  }
}
