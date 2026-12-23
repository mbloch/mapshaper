import { quoteCommandValue } from './gui-command-utils';
import { layerNeedsStarterStyle, starterCircleStyle } from './gui-size-scale-model';
import { getSchemeColorFields } from './gui-color-scheme-model';

// A color scheme on circles can go to their fill, their stroke or both, and
// the one it doesn't go to has a constant color. Plain objects and functions
// for the color scheme panel, which runs -classify and then a -style command
// with the edits from here. See docs/development/circle-style-design.md
//
// The panel's edits are one command session, and only the last command stays
// in the history. So a command has to undo what the session's earlier ones
// did to a property that the scheme no longer goes to.
//
// Session state: {
//   starter:     the points had no fill or stroke
//   needsRadius, needsStrokeWidth: no circle had one
//   strokeWidth: the width to go back to, if needsStrokeWidth
//   constants:   {fill, stroke}, the color of each without the scheme: '' if
//                it was not set, null if the circles had colors of their own
//   touched:     {fill, stroke}, whether the scheme has been on each
// }

export var applyToOptions = [
  {name: 'fill', label: 'Fill'},
  {name: 'stroke', label: 'Stroke'},
  {name: 'both', label: 'Fill and stroke'}
];

var colorFields = ['fill', 'stroke'];
var starterRadius = 5;
var schemeStrokeWidth = 1;

// scheme: the scheme that the layer has when the session begins, or null
export function startCircleColors(lyr, scheme) {
  var records = lyr && lyr.data ? lyr.data.getRecords() : [];
  var starter = layerNeedsStarterStyle(lyr);
  var current = scheme ? getSchemeColorFields(scheme) : [];
  var state = {
    starter: starter,
    needsRadius: !hasPositiveValue(records, 'r'),
    needsStrokeWidth: !hasPositiveValue(records, 'stroke-width'),
    strokeWidth: starter ? starterCircleStyle['stroke-width'] : getConstant(records, 'stroke-width') || 0,
    constants: {},
    touched: {}
  };
  colorFields.forEach(function(field) {
    var touched = current.includes(field);
    state.touched[field] = touched;
    state.constants[field] = touched ? getStoredConstant(scheme, field) :
      starter ? starterCircleStyle[field] : getConstant(records, field);
  });
  return state;
}

// The state after a command that applies the scheme to @applyTo
export function touchCircleColors(state, applyTo) {
  var touched = Object.assign({}, state.touched);
  getSchemeColorFields({applyTo: applyTo}).forEach(function(field) {
    touched[field] = true;
  });
  return Object.assign({}, state, {touched: touched});
}

// -style options to go with -classify, which writes the fill, or for a scheme
// on the stroke alone, the stroke
export function getCircleColorEdits(state, applyTo) {
  var targets = getSchemeColorFields({applyTo: applyTo});
  var edits = [];
  if (applyTo == 'both') edits.push('stroke=fill');
  colorFields.forEach(function(field) {
    if (!targets.includes(field) && (state.starter || state.touched[field])) {
      edits.push(field + '=' + quoteCommandValue(getConstantColor(state.constants, field)));
    }
  });
  if (state.needsStrokeWidth) {
    if (targets.includes('stroke')) {
      edits.push('stroke-width=' + schemeStrokeWidth);
    } else if (state.starter || state.touched.stroke) {
      edits.push('stroke-width=' + state.strokeWidth);
    }
  }
  if (state.needsRadius) edits.push('r=' + starterRadius);
  return edits;
}

// The color for a property that is taken off the scheme. A fill that wasn't
// set gets the starter color, since circles without one can't be seen.
export function getUnboundColor(scheme, field) {
  var color = getConstantColor(scheme.constants || {}, field);
  return color || (field == 'fill' ? starterCircleStyle.fill : '');
}

function getConstantColor(constants, field) {
  var color = constants[field];
  return color === null || color === undefined ? starterCircleStyle[field] : color;
}

function getStoredConstant(scheme, field) {
  var color = scheme.constants ? scheme.constants[field] : null;
  return color === undefined ? null : color;
}

function hasPositiveValue(records, field) {
  return records.some(function(rec) { return !!rec && rec[field] > 0; });
}

// The value that all the features have: '' if it is not set, null if they
// don't agree
function getConstant(records, field) {
  var values = records.map(function(rec) {
    var val = rec ? rec[field] : null;
    return val === null || val === undefined ? '' : val;
  });
  return values.every(function(val) { return val === values[0]; }) && values.length > 0 ? values[0] : null;
}
