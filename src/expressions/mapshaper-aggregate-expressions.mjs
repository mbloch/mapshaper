import { compileFeatureExpression } from './mapshaper-feature-expressions';
import { getStashedVar } from '../mapshaper-stash';
import { stop } from '../utils/mapshaper-logging';

// Compiles an expression containing aggregate functions, like "sum(a) / count()".
// The expression is evaluated in two phases:
// 1. The argument of each aggregate function is evaluated once per record.
// 2. The rest of the expression is evaluated once, using the aggregated values.
//
// The function calls are separated from the rest of the expression before it is
// compiled (see parseAggregateExpression()), so every argument is evaluated for
// every record, even if the function call is part of a condition, like the second
// call in "sum(a) > 1 && sum(b) > 1".
//
// opts.functions: names of the aggregate functions
// opts.capture: function(i, val) receives the argument of the ith function call
// opts.result: function(i, arg2) returns the result of the ith function call.
//    arg2 is the second argument, if any, e.g. quantile(a, 0.9)
// opts.context: (optional) additional properties for the expression context
// opts.result_context: (optional) properties to add in the second phase only
//
// Returns {calls, addRecord(recId), getResult(destRec)}
//
export function compileAggregateExpression(exp, lyr, arcs, opts) {
  var parsed = parseAggregateExpression(exp, opts.functions);
  var ctx1 = copyProperties({$$capture: opts.capture}, opts.context);
  var ctx2 = copyProperties({$$result: opts.result}, opts.result_context, opts.context);
  var captureExp = parsed.calls.map(function(call, i) {
    // (newline is in case the argument ends with a comment)
    return '$$capture(' + i + ', ' + (call.arg || 'undefined') + '\n)';
  }).join(';');
  addFieldErrors(ctx2, lyr);
  var addRecord = compileFeatureExpression(captureExp, lyr, arcs, {
    context: ctx1, no_assign: true, no_warn: true, no_return: true, source_exp: exp});
  var getResult = compileFeatureExpression(parsed.expression, lyr, arcs, {
    context: ctx2, no_warn: true, source_exp: exp});
  return {
    calls: parsed.calls,
    addRecord: addRecord,
    getResult: function(destRec) {
      return getResult(undefined, destRec);
    }
  };
}

// (copies accessor properties, like "target" in -join expressions)
function copyProperties(dest) {
  for (var i=1; i<arguments.length; i++) {
    if (arguments[i]) {
      Object.defineProperties(dest, Object.getOwnPropertyDescriptors(arguments[i]));
    }
  }
  return dest;
}

// Data fields don't have a value outside of an aggregate function: show an error
// if one is used, e.g. "a > 1 ? sum(a) : 0"
function addFieldErrors(ctx, lyr) {
  var defs = getStashedVar('defs') || {};
  (lyr.data ? lyr.data.getFields() : []).forEach(function(name) {
    if (name in ctx || name in defs) return;
    Object.defineProperty(ctx, name, {
      enumerable: true,
      get: function() { // eslint-disable-line getter-return
        stop('Data field "' + name + '" needs to be inside a function, like sum(' + name +
          ') or first(' + name + ')');
      }
    });
  });
}

// Replaces calls to aggregate functions with references to their results, e.g.
// "n = count(), pct = sum(a) / n"  ->  "n = $$result(0), pct = $$result(1) / n"
//
// names: names of the aggregate functions
// Returns {expression, calls: [{name, arg}]}
//
export function parseAggregateExpression(exp, names) {
  var calls = [];
  var prev = ''; // previous token, ignoring whitespace and comments
  var i = 0;
  var expression;
  try {
    expression = readCode('', null);
  } catch(e) {
    if (e != UNPARSED) throw e;
    // unbalanced brackets or quotes: compiling the original will show an error
    return {expression: exp, calls: []};
  }
  return {expression: expression, calls: calls};

  // Reads up to a closing bracket or the end of the string
  // call: the aggregate function call that contains this code, or null
  // onComma: (optional) called when a comma is found that is not inside brackets
  function readCode(closer, call, onComma) {
    var out = '';
    var token, name;
    while (i < exp.length) {
      if (closer && exp[i] == closer) return out;
      name = matchAggregateFunction();
      if (name) {
        if (call) stop(name + '() can\'t be used inside ' + call.name + '() in expression [' + exp + ']');
        out += readCall(name);
        continue;
      }
      token = readToken();
      if (token == ',' && onComma) onComma();
      if (token in BRACKETS) {
        prev = token;
        out += token + readCode(BRACKETS[token], call) + readCloser(BRACKETS[token]);
      } else if (token == '`') {
        out += token + readTemplate(call);
      } else {
        if (!/^(\s|\/[/*])/.test(token)) prev = token;
        out += token;
      }
    }
    if (closer) throw UNPARSED;
    return out;
  }

  // If an aggregate function is called at the current position, moves to the start
  // of its arguments and returns its name.
  // The function can be a property of "_", e.g. "sum = _.sum(a)"
  function matchAggregateFunction() {
    var match;
    if (prev == '.' || prev == '?.') return null; // e.g. Math.max()
    CALL_RXP.lastIndex = i;
    match = CALL_RXP.exec(exp);
    if (!match || !names.includes(match[1])) return null;
    i = CALL_RXP.lastIndex;
    prev = '(';
    return match[1];
  }

  function readCall(name) {
    var call = {name: name, arg: ''};
    var start = i;
    var comma = -1;
    var id = calls.length;
    calls.push(call);
    readCode(')', call, function() {
      if (comma == -1) comma = i - 1;
    });
    call.arg = exp.slice(start, comma == -1 ? i : comma).trim();
    var arg2 = comma == -1 ? '' : exp.slice(comma, i);
    readCloser(')');
    return '$$result(' + id + arg2 + ')';
  }

  function readCloser(closer) {
    prev = closer;
    i++;
    return closer;
  }

  // Reads the rest of a template literal, which can contain expressions
  function readTemplate(call) {
    var out = '';
    while (i < exp.length) {
      if (exp[i] == '`') return out + readCloser('`');
      if (exp[i] == '$' && exp[i + 1] == '{') {
        i += 2;
        prev = '{';
        out += '${' + readCode('}', call) + readCloser('}');
      } else {
        if (exp[i] == '\\') out += exp[i++];
        out += exp[i++] || '';
      }
    }
    throw UNPARSED;
  }

  function readToken() {
    var rxp = TOKEN_RXP;
    var match;
    if (exp[i] == '/' && !/^\/[/*]/.test(exp.substr(i, 2)) && !prevIsValue()) {
      rxp = REGEX_RXP;
    }
    rxp.lastIndex = i;
    match = rxp.exec(exp);
    if (!match || (match[0] == '"' || match[0] == "'")) throw UNPARSED;
    i = rxp.lastIndex;
    return match[0];
  }

  // Tests if a slash at the current position is a division sign (not a regex)
  function prevIsValue() {
    return /[\w$)\]}"'`\u0080-\uffff]$/.test(prev) && !/^(return|typeof|in|of|void|case)$/.test(prev);
  }
}

var UNPARSED = {};
var BRACKETS = {'(': ')', '[': ']', '{': '}'};
var CALL_RXP = /(?:_\s*\.\s*)?([a-z_$][\w$]*)\s*\(/iy;
var REGEX_RXP = /\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\[\n])+\/\w*/y;
// whitespace, comments, strings, names and numbers, "..." and "?.", other characters
var TOKEN_RXP = /\s+|\/\/[^\n]*|\/\*[^]*?\*\/|"(?:\\[^]|[^"\\])*"|'(?:\\[^]|[^'\\])*'|[\w$\u0080-\uffff]+|\.\.\.|\?\.(?!\d)|[^]/y;
