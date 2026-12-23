import { quoteCommandValue } from './gui-command-utils';
import { layerNeedsStarterStyle, starterCircleStyle } from './gui-size-scale-model';
import { getSchemeColorFields } from './gui-color-scheme-model';
import { getSymbolKind, recordIsIcon } from './gui-symbol-fields';
import { getIconShapeName, getShownIconPaint } from './gui-icon-shapes';

// A color scheme on circles or icons can go to their fill, their stroke or both, and
// the one it doesn't go to has a constant color. Plain objects and functions
// for the color scheme panel, which runs -classify and then a -style command
// with the edits from here. See docs/development/circle-style-design.md
//
// The panel's edits are one command session, and only the last command stays
// in the history. So a command has to undo what the session's earlier ones
// did to a property that the scheme no longer goes to.
//
// Icons have their own fields for the same properties, and always say when
// they have no fill or stroke: an icon without one takes a default.
//
// Session state: {
//   kind:        'circles', 'icons' or 'mixed' (see getSymbolKind())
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
  var kind = getSymbolKind(lyr);
  var state = {
    kind: kind,
    starter: starter,
    needsRadius: kind == 'circles' && !hasPositiveValue(records, 'r'),
    needsStrokeWidth: !records.some(hasStrokeWidth),
    strokeWidth: starter ? starterCircleStyle['stroke-width'] : getConstant(records, getStrokeWidth) || 0,
    constants: {},
    touched: {}
  };
  colorFields.forEach(function(field) {
    var touched = current.includes(field);
    state.touched[field] = touched;
    state.constants[field] = touched ? getStoredConstant(scheme, field) :
      starter ? starterCircleStyle[field] : getConstant(records, function(rec) {
        return getColor(rec, field, kind);
      });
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

// The field for -classify to write the colors to, or null for its default,
// the fill. A layer with both circles and icons has them put in the icons'
// field, and the circles' moved from there.
export function getColorSaveField(state, applyTo) {
  var field = applyTo == 'stroke' ? 'stroke' : 'fill';
  if (state.kind != 'circles') return 'icon-' + field;
  return field == 'fill' ? null : field;
}

// The -style command or commands to go with -classify, or ''
//   target: a -target value, when the layer is not the active one
export function getSymbolColorCommand(state, applyTo, target) {
  var suffix = target ? ' target=' + target : '';
  var circleEdits = getCircleColorEdits(state, applyTo);
  var iconEdits = getEdits(state, applyTo).map(formatIconEdit);
  var saved = getColorSaveField(state, applyTo);
  if (state.kind == 'circles') return format('', circleEdits);
  if (state.kind == 'icons') return format('', iconEdits);
  circleEdits = [saved.replace('icon-', '') + '=' + quoteCommandValue('d["' + saved + '"]'), saved + '=']
    .concat(circleEdits);
  return [format('where=\'d.icon\' ', iconEdits), format('where=\'!d.icon\' ', circleEdits)]
    .filter(Boolean).join(' ');

  function format(where, edits) {
    return edits.length > 0 ? '-style ' + where + edits.join(' ') + suffix : '';
  }
}

// -style options for circles
export function getCircleColorEdits(state, applyTo) {
  return getEdits(state, applyTo).map(function(edit) {
    return edit.field + '=' + (edit.from || edit.color === undefined ? edit.from || edit.value :
      quoteCommandValue(edit.color));
  });
}

function formatIconEdit(edit) {
  return 'icon-' + edit.field + '=' + (edit.from ? quoteCommandValue('d["icon-' + edit.from + '"]') :
    edit.color === undefined ? edit.value : quoteCommandValue(edit.color || 'none'));
}

// Each edit has a field and one of: from, a field to copy; color; value
function getEdits(state, applyTo) {
  var targets = getSchemeColorFields({applyTo: applyTo});
  var edits = [];
  if (applyTo == 'both') edits.push({field: 'stroke', from: 'fill'});
  colorFields.forEach(function(field) {
    if (!targets.includes(field) && (state.starter || state.touched[field])) {
      edits.push({field: field, color: getConstantColor(state.constants, field)});
    }
  });
  if (state.needsStrokeWidth) {
    if (targets.includes('stroke')) {
      edits.push({field: 'stroke-width', value: schemeStrokeWidth});
    } else if (state.starter || state.touched.stroke) {
      edits.push({field: 'stroke-width', value: state.strokeWidth});
    }
  }
  // only circles
  if (state.needsRadius) edits.push({field: 'r', value: starterRadius});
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

// The color of a symbol, '' if it is not set. With icons in the layer, 'none'
// for a symbol drawn without one.
function getColor(rec, field, kind) {
  if (recordIsIcon(rec)) return getShownIconPaint(rec, getIconShapeName(rec))[field] || 'none';
  return rec && rec[field] || (kind == 'circles' ? '' : 'none');
}

function getStrokeWidth(rec) {
  return rec ? rec[recordIsIcon(rec) ? 'icon-stroke-width' : 'stroke-width'] : null;
}

// An icon's stroke has a default width
function hasStrokeWidth(rec) {
  var width = getStrokeWidth(rec);
  return width > 0 || recordIsIcon(rec) && (width === undefined || width === null || width === '');
}

function hasPositiveValue(records, field) {
  return records.some(function(rec) { return !!rec && rec[field] > 0; });
}

// The value that all the features have: '' if it is not set, null if they
// don't agree
function getConstant(records, getValue) {
  var values = records.map(function(rec) {
    var val = getValue(rec);
    return val === null || val === undefined ? '' : val;
  });
  return values.every(function(val) { return val === values[0]; }) && values.length > 0 ? values[0] : null;
}
