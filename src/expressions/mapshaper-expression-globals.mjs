import { addFeatureExpressionUtils } from '../expressions/mapshaper-expression-utils';
import utils from '../utils/mapshaper-utils';

// Detection support for the "data field shadows a JS global" warning.
//
// Background: getBaseContext() in mapshaper-expressions.mjs masks every
// _enumerable_ property of the global object. ECMAScript built-ins are
// defined as non-enumerable on globalThis (per spec), so they slip through
// the mask and remain reachable inside a `with(env){with(record){...}}`
// scope. As a result, a record with a field named e.g. `Math` silently
// shadows the global Math whenever an expression touches it -- and the
// failure is silent because `Math.PI` parses fine; it just resolves to
// `undefined.PI` and then `TypeError: cannot read property PI of undefined`.
//
// We can't enumerate "what's in scope" at runtime in a useful way: probing
// `Object.getOwnPropertyNames(globalThis)` works in Node but in browsers
// also pulls in ~250 Window members (`name`, `length`, `top`, `find`,
// `print`, `status`, ...) which are extremely common field names in real
// datasets. Warning on every match against that surface produces an
// avalanche of false positives.
//
// Instead this module hard-codes a small curated list of ECMAScript
// built-ins that (a) are stable across versions and host environments and
// (b) almost never make sense as data field names. Mapshaper-injected
// helpers (sprintf, round, count, sum, etc.) are detected dynamically by
// inspecting the per-command env -- see getShadowedNames() below.

export var RESERVED_GLOBALS = [
  // Constructors / namespaces
  'Array',
  'Boolean',
  'Date',
  'Error',
  'Function',
  'JSON',
  'Map',
  'Math',
  'Number',
  'Object',
  'Promise',
  'RegExp',
  'Set',
  'String',
  'Symbol',
  'WeakMap',
  'WeakSet',
  // Top-level functions
  'parseInt',
  'parseFloat',
  'isNaN',
  'isFinite',
  'encodeURI',
  'encodeURIComponent',
  'decodeURI',
  'decodeURIComponent',
  // Constants
  'NaN',
  'Infinity',
  'undefined',
  'globalThis'
];

// Names that have a special meaning in at least one kind of expression, not
// including the functions added by addFeatureExpressionUtils().
var CONTEXT_NAMES = [
  // feature expressions
  'this', 'd', '_', '$', 'global', 'console', 'A', 'B',
  // -if and -run
  'target', 'targets', 'io', 'layer_exists', 'file_exists',
  // -if (see getLayerProxy())
  'name', 'data', 'type', 'size', 'empty', 'bbox',
  'field_exists', 'field_type', 'field_includes',
  // -join where=
  'isMax', 'isMin', 'isMode',
  // -calc and calc= (see compileCalcExpression())
  'count', 'sum', 'sums', 'average', 'mean', 'median', 'quantile', 'iqr',
  'quartile1', 'quartile2', 'quartile3', 'min', 'max', 'mode', 'collect',
  'collectIds', 'first', 'every', 'some', 'last', 'width', 'height',
  '$$capture', '$$result'
];

var reservedNames;

// Tests if a name is used by mapshaper or JavaScript in any kind of expression.
// The same names are reserved in every expression, so a name imported from a
// package (see the -require command) doesn't change its meaning between commands.
export function isReservedName(name) {
  if (!reservedNames) {
    var helpers = {};
    addFeatureExpressionUtils(helpers);
    reservedNames = new Set(CONTEXT_NAMES.concat(RESERVED_GLOBALS, Object.keys(helpers)));
  }
  return reservedNames.has(name) || name in Object.prototype;
}

// Tests if an expression seems to contain a name as a variable or function (not
// as a property, like d.name)
export function expressionUsesName(exp, name) {
  return new RegExp('(^|[^.\\w$]|\\.\\.\\.)' + utils.regexEscape(name) + '(?![\\w$])').test(exp);
}

// Return the subset of `fieldNames` that, if used as record properties,
// would shadow either:
//   - A curated ECMAScript built-in (RESERVED_GLOBALS), or
//   - A name already bound in `extraNames` -- i.e. the per-command helper
//     namespace assembled by addFeatureExpressionUtils() and any -calc /
//     -include / mixin additions on top of it.
//
// `extraNames` is optional and accepts either an array of names OR an
// object whose own keys are the names. The object form is convenient when
// the caller already has an env-like map; the array form fits the common
// "I built this list of bindings as I went" pattern in
// getFeatureExpressionContext().
export function getShadowedNames(fieldNames, extraNames) {
  if (!fieldNames || !fieldNames.length) return [];
  var reserved = {};
  RESERVED_GLOBALS.forEach(function(n) { reserved[n] = true; });
  if (extraNames) {
    var names = Array.isArray(extraNames) ? extraNames : Object.keys(extraNames);
    names.forEach(function(k) { reserved[k] = true; });
  }
  return fieldNames.filter(function(name) {
    return Object.prototype.hasOwnProperty.call(reserved, name);
  });
}

// Build a single user-facing warning string for one or more shadowed
// field names. Phrasing is intentionally explicit about who wins at
// runtime (the field), since the natural reading of "shadows" in code is
// often the other way around. The example uses the first shadowed name
// because we don't know which (if any) the user actually plans to touch.
export function formatShadowWarning(shadowed, layerName) {
  var label = shadowed.length === 1 ? 'name' : 'names';
  var verb = shadowed.length === 1 ? 'shadows' : 'shadow';
  var quoted = shadowed.map(function(s) { return '"' + s + '"'; }).join(', ');
  var first = shadowed[0];
  var where = layerName ? ' in layer "' + layerName + '"' : '';
  return 'Field ' + label + ' ' + quoted + where + ' ' + verb + ' JS globals ' +
    'or mapshaper helpers; in expressions, "' + first + '" resolves to the ' +
    'field value and hides the global/helper binding. If you intended the ' +
    'global/helper, rename the field with -rename-fields.';
}
