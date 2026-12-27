import { addFeatureExpressionUtils, requireBooleanResult } from '../expressions/mapshaper-expression-utils';
import { initFeatureProxy } from '../expressions/mapshaper-feature-proxy';
import { addLayerGetters } from '../expressions/mapshaper-layer-proxy';
import { initDataTable } from '../dataset/mapshaper-layer-utils';
import utils from '../utils/mapshaper-utils';
import { message, stop, warnOnce } from '../utils/mapshaper-logging';
import { getStashedVar } from '../mapshaper-stash';
import { getAssignedVars, getExpressionFunction, getBaseContext, nullifyUnsetProperties}
  from './mapshaper-expressions';
import { getShadowedNames, formatShadowWarning, expressionUsesName } from './mapshaper-expression-globals';

export function compileFeatureExpression(exp, lyr, arcs, optsArg) {
  var opts = optsArg || {},
      vars = getAssignedVars(exp);

  if (vars.length > 0 && !lyr.data) {
    initDataTable(lyr);
  }

  var records = lyr.data ? lyr.data.getRecords() : [];
  var getFeatureById = initFeatureProxy(lyr, arcs, opts);
  var layerOnlyProxy = addLayerGetters({}, lyr, arcs);
  var ctx = getFeatureExpressionContext(lyr, opts.context || {}, opts, exp);
  var func = getExpressionFunction(exp, ctx, opts);

  // recId: index of a data record in the records array.
  // destRec: (optional argument, used by -calc) an object used to capture assignments
  //   By default, assignments are captured by records[recId]
  //
  return function(recId, destRec) {
    var rec = destRec || records[recId] || (records[recId] = {});
    // Assigning feature/layer proxy to '$' ... ctx.$ is also exposed as 'this'
    // in the expression context.
    ctx.$ = recId >= 0 ? getFeatureById(recId) : layerOnlyProxy;
    // Expose data properties using "d", like d3 does. (data propertries are
    // also available as "this.properties")
    ctx.d = rec;

    return func(rec);
  };
}

export function compileFeaturePairFilterExpression(exp, lyr, arcs) {
  var func = compileFeaturePairExpression(exp, lyr, arcs);
  return function(idA, idB) {
    var val = func(idA, idB);
    requireBooleanResult(val, '"where" expression must return true or false');
    return val;
  };
}

export function compileFeaturePairExpression(exp, lyr, arcs) {
  // don't add layer data to the context
  // (fields are not added to the pair expression context)
  var ctx = getFeatureExpressionContext({});
  var getA = getProxyFactory(lyr, arcs);
  var getB = getProxyFactory(lyr, arcs);
  var func = getExpressionFunction(exp, ctx, {});

  function getProxyFactory(lyr, arcs) {
    var records = lyr.data ? lyr.data.getRecords() : [];
    var getFeatureById = initFeatureProxy(lyr, arcs);
    function Proxy() {}

    return function(id) {
      var proxy;
      if (id == -1) return null;
      Proxy.prototype = records[id] || {};
      proxy = new Proxy();
      proxy.$ = getFeatureById(id);
      return proxy;
    };
  }

  // idA - id of a record
  // idB - id of a record, or -1
  // rec - optional data record
  return function(idA, idB, rec) {
    ctx.A = getA(idA);
    ctx.B = getB(idB);
    return func(rec || {});
  };
}


function getFeatureExpressionContext(lyr, mixins, opts, exp) {
  var defs = getStashedVar('defs');
  var env = getBaseContext();
  var before = Object.assign({}, env);
  var ctx = {};
  var fields = lyr.data ? lyr.data.getFields() : [];
  var helperNames = [];
  opts = opts || {};
  addFeatureExpressionUtils(env); // mix in round(), sprintf(), etc.
  // getBaseContext() masks enumerable globals into `env` (typically undefined).
  // Capture only names that addFeatureExpressionUtils() actually introduced or
  // changed; this avoids false positives like `name` (window.name in browsers).
  helperNames = Object.keys(env).filter(function(key) {
    return before[key] !== env[key];
  });
  if (fields.length > 0) {
    // default to null values, so assignments to missing data properties
    // are applied to the data record, not the global object
    nullifyUnsetProperties(fields, env);
  }
  helperNames = helperNames.concat(Object.keys(mixins || {}));
  // Add global 'defs' to the expression context
  mixins = utils.defaults(mixins || {}, defs);
  // also add defs as 'global' object
  env.global = defs;
  helperNames.push('global');
  Object.keys(mixins).forEach(function(key) {
    // User-defined names only cause a shadow warning if they are used (packages
    // loaded by -require can add many names that the user isn't aware of)
    if (defs && key in defs && fields.includes(key) && expressionUsesName(exp, key)) {
      helperNames.push(key);
    }
    // Catch name collisions between data fields and user-defined functions
    var d = Object.getOwnPropertyDescriptor(mixins, key);
    if (d.get) {
      // copy accessor function from mixins to context
      Object.defineProperty(ctx, key, {get: d.get}); // copy getter function to context
    } else {
      // copy regular property from mixins to context, but make it non-writable
      Object.defineProperty(ctx, key, {value: mixins[key]});
    }
  });

  // Warn once per (layer, shadowed-set) when data field names mask either a
  // JS global or a mapshaper helper. Since `with($$record){...}` is searched
  // before `with($$env){...}`, the field always wins at runtime -- which is
  // why an expression like `Math.PI` silently breaks when a record has a
  // `Math` field. warnOnce dedupes by message text, so re-running the same
  // command on the same layer doesn't repeat the warning.
  if (!opts.no_warn && fields.length > 0) {
    var shadowed = getShadowedNames(fields, helperNames);
    if (shadowed.length > 0) {
      warnOnce(formatShadowWarning(shadowed, lyr.name));
    }
  }

  // make context properties non-writable, so they can't be replaced by an expression
  return Object.keys(env).reduce(function(memo, key) {
    if (key in memo) {
      // property has already been set (probably by a mixin, above): skip
      // "no_warn" option used in calc= expressions. Field-vs-helper
      // collisions are handled by the dedicated shadow warning above; this
      // branch is for the rarer mixin-vs-mixin case.
      if (!opts.no_warn && fields.indexOf(key) === -1) {
        message('Warning: "' + key + '" has multiple definitions');
      }
    } else {
      Object.defineProperty(memo, key, {value: env[key]}); // writable: false is default
    }
    return memo;
  }, ctx);
}

