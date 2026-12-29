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

// Functions for calculating results from the captured data
var resultFunctions = {
  sum: utils.sum,
  sums: sums,
  median: skipMissing(utils.findMedian),
  quantile: skipMissing(utils.findQuantile),
  iqr: skipMissing(function(arr) {
    return utils.findQuantile(arr, 0.75) - utils.findQuantile(arr, 0.25);
  }),
  quartile1: skipMissing(function(arr) { return utils.findQuantile(arr, 0.25); }),
  quartile2: skipMissing(utils.findMedian),
  quartile3: skipMissing(function(arr) { return utils.findQuantile(arr, 0.75); }),
  min: skipMissing(function(arr) { return utils.getArrayBounds(arr).min; }),
  max: skipMissing(function(arr) { return utils.getArrayBounds(arr).max; }),
  average: skipMissing(utils.mean),
  mean: skipMissing(utils.mean),
  mode: getMode,
  collect: pass,
  collectIds: pass,
  first: pass,
  every: pass,
  some: pass,
  last: pass
};

var nodataValues = { // results if no records are processed (default is null)
  count: 0,
  sum: 0,
  every: false,
  some: false
};

function pass(o) {return o;}

// Null, undefined, NaN and '' are missing values, not zeros
function isMissing(val) {
  return val === null || val === undefined || val === '' || val !== val;
}

// Make a function ignore missing values, and return null if there are no other values
function skipMissing(calc) {
  return function(arr, arg2) {
    var values = arr.filter(function(val) {return !isMissing(val);});
    return values.length > 0 ? calc(values, arg2) : null;
  };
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

function requireNumber(val) {
  if (isNaN(val) && val) { // accepting falsy values (be more strict?)
    stop("Expected a number, received:", val);
  }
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
      if (rowNo === 0) return name in nodataValues ? nodataValues[name] : null;
      return name == 'count' ? rowNo : resultFunctions[name](cols[i], arg2);
    },
    context: extraCtx,
    result_context: resultContext
  });

  calculate.calls = compiled.calls; // calc functions in the expression
  return calculate;

  // @destRec: optional destination record for assignments
  function calculate(ids, destRec) {
    var result;
    // phase 1: capture data
    if (ids) procRecords(ids);
    else procAll();
    // phase 2: calculate
    result = compiled.getResult(destRec);
    reset();
    return result;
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
    requireNumber(val);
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

// Functions that can be calculated for a group of features by combining the results of
// two smaller groups. The other functions need the values of all the features.
var mergeableFunctions = {
  count: {init: function() {return 1;}, merge: add},
  sum: {init: function(val) {return +utils.sum([val]);}, merge: add},
  min: {
    init: function(val) {return resultFunctions.min([val]);},
    merge: function(a, b) {return resultFunctions.min([a, b]);}
  },
  max: {
    init: function(val) {return resultFunctions.max([val]);},
    merge: function(a, b) {return resultFunctions.max([a, b]);}
  },
  mean: {
    init: function(val) {return isMissing(val) ? [0, 0] : [+val, 1];},
    merge: function(a, b) {return [a[0] + b[0], a[1] + b[1]];},
    result: function(o) {return o[1] > 0 ? o[0] / o[1] : null;}
  },
  every: {init: Boolean, merge: function(a, b) {return a && b;}},
  some: {init: Boolean, merge: function(a, b) {return a || b;}},
  first: {init: pass, merge: pass},
  last: {init: pass, merge: function(a, b) {return b;}}
};
mergeableFunctions.average = mergeableFunctions.mean;

function add(a, b) {return a + b;}

// Compiles a calc expression for evaluating many overlapping groups of features. The
// data of two groups can be merged, without processing their features again.
//
// ctx: (optional) object with additional properties for the expression context
// Returns {
//   calls: array of calc functions in the expression
//   getFeatureData: function(featureId) returns the data of a group with one feature
//   mergeData: function(a, b) returns the data of two merged groups
//   getResult: function(data)
// }
export function compileGroupCalcExpression(lyr, arcs, exp, ctx) {
  var names = Object.keys(resultFunctions).concat('count');
  var data = null; // data of the current group: one value or array per function
  var recId = -1;
  var compiled = compileAggregateExpression(exp, lyr, arcs, {
    functions: names,
    capture: function(i, val) {
      var name = compiled.calls[i].name;
      if (name == 'collectIds') val = recId;
      if (!/^(count|sums|mode|collect|collectIds|first|last|every|some)$/.test(name)) {
        requireNumber(val);
      }
      data[i] = name in mergeableFunctions ? mergeableFunctions[name].init(val) : [val];
    },
    result: function(i, arg2) {
      var name = compiled.calls[i].name;
      var o = mergeableFunctions[name];
      if (!o) return resultFunctions[name](data[i], arg2);
      return o.result ? o.result(data[i]) : data[i];
    },
    result_context: ctx
  });

  return {
    calls: compiled.calls,
    getFeatureData: function(id) {
      data = [];
      recId = id;
      compiled.addRecord(id);
      return data;
    },
    mergeData: function(a, b) {
      return compiled.calls.map(function(call, i) {
        var o = mergeableFunctions[call.name];
        return o ? o.merge(a[i], b[i]) : a[i].concat(b[i]);
      });
    },
    getResult: function(o) {
      data = o;
      return compiled.getResult();
    }
  };
}
