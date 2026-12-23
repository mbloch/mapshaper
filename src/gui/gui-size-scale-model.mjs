import { internal } from './gui-core';
import { quoteCommandValue } from './gui-command-utils';
import { getSymbolKind, getSymbolRadius, recordIsIcon } from './gui-symbol-fields';

// Circles and icons sized by a data field, with area in proportion to the
// value. Plain objects and functions, for the size panel
// (gui-size-scale-panel.mjs) and the circle and symbol style panels. An icon's
// size is twice its radius. See docs/development/circle-style-design.md
//
// scale: {
//   field:    a numeric data field
//   radius:   the radius in px of a circle with the reference value
//   value:    the reference value, or null for the largest value in the data
//   negative: 'hide' (negative values get no circle) or 'abs' (they are sized
//             by their absolute value)
// }

export var defaultMaxRadius = 20;

// The style of sized circles on points that had no fill or stroke: they
// overlap, so they are translucent and outlined
export var starterCircleStyle = {
  fill: '#333333',
  'fill-opacity': 0.6,
  stroke: '#ffffff',
  'stroke-width': 0.5
};

export var negativeOptions = [
  {name: 'hide', label: 'Don\'t draw'},
  {name: 'abs', label: 'Use absolute size'}
];

// The radius in the data is rounded to this many decimals
var RADIUS_DECIMALS = 2;

// Coordinates and ids are numbers that circles are hardly ever sized by
var unlikelyFieldRxp = /^(x|y|lat|lon|lng|long|latitude|longitude|id|fid|gid|oid|objectid|geoid|fips|zip|zipcode|year)$|_id$/i;

// Layers keep the scale they were given, for the settings that the radii
// don't show. It is checked against the data when it is read.
var layerScales = new WeakMap();

// Numeric fields, without the ones that -style and -symbols write
export function getSizeFields(lyr) {
  var records = getRecords(lyr);
  if (!records) return [];
  return lyr.data.getFields().filter(function(field) {
    return !internal.isSupportedSvgStyleProperty(field) &&
      internal.getColumnType(field, records) == 'number';
  });
}

export function getDefaultSizeScale(lyr) {
  var field = getSizeFields(lyr).find(function(name) {
    return !unlikelyFieldRxp.test(name) && getFieldRange(lyr, name).max > 0;
  }) || getLikelyDataField(getSizeFields(lyr));
  if (!field) return null;
  return setSizeField({field: null, radius: defaultMaxRadius, value: null, negative: 'hide'}, field, lyr);
}

// The first field that isn't likely to be a coordinate or an id
export function getLikelyDataField(fields) {
  return fields.find(function(name) { return !unlikelyFieldRxp.test(name); }) || fields[0] || null;
}

// A new field starts from its own largest value. A field with no positive
// values has nothing to draw unless negative values are drawn.
export function setSizeField(scale, field, lyr) {
  var range = getFieldRange(lyr, field);
  return Object.assign({}, scale, {
    field: field,
    value: null,
    negative: range.min < 0 && !(range.max > 0) ? 'abs' : scale.negative
  });
}

// value: a positive number, or null for the largest value in the data
export function setSizeValue(scale, value) {
  return Object.assign({}, scale, {value: value > 0 && isFinite(value) ? +value : null});
}

export function setSizeRadius(scale, radius) {
  return radius > 0 ? Object.assign({}, scale, {radius: radius}) : scale;
}

export function setSizeNegative(scale, negative) {
  return Object.assign({}, scale, {negative: negative == 'abs' ? 'abs' : 'hide'});
}

// The value that a circle of scale.radius has; 0 if no value can be drawn
export function getReferenceValue(scale, lyr) {
  var range;
  if (scale.value > 0) return scale.value;
  range = getFieldRange(lyr, scale.field);
  return Math.max(range.max, scale.negative == 'abs' ? -range.min : 0, 0);
}

export function fieldHasNegativeValues(lyr, field) {
  return getFieldRange(lyr, field).min < 0;
}

// The number of features that get no circle
export function getUndrawnCount(scale, lyr) {
  return (getRecords(lyr) || []).filter(function(rec) {
    return !(getMagnitude(rec && rec[scale.field], scale.negative) > 0);
  }).length;
}

export function getScaledRadius(val, scale, refValue) {
  var size = getMagnitude(val, scale.negative);
  if (!(size > 0) || !(refValue > 0)) return 0;
  return roundRadius(Math.sqrt(size / refValue) * scale.radius);
}

// Sizes the circles, then sorts the features so that smaller circles are drawn
// over larger ones. Each edit in the panel's command session replaces the one
// before it in the session history, so the command has everything the panel
// does, whether or not the layer already has it.
//
// opts.target   a -target value, when the layer is not the active one
// opts.starter  also give the circles a fill and stroke (starterCircleStyle)
export function formatSizeScaleCommand(scale, lyr, opts) {
  var target = opts && opts.target ? ' target=' + opts.target : '';
  var kind = getSymbolKind(lyr);
  var refValue = getReferenceValue(scale, lyr);
  var cmd = 'r=' + quoteCommandValue(getSizeExpression(scale, refValue, scale.radius));
  var iconCmd = 'icon-size=' + quoteCommandValue(getSizeExpression(scale, refValue, scale.radius * 2));
  if (kind == 'icons') {
    return '-style ' + iconCmd + target + ' -sort \'d["icon-size"]\' descending' + target;
  }
  if (kind == 'mixed') {
    return '-style where=\'d.icon\' ' + iconCmd + target + ' -style where=\'!d.icon\' ' + cmd + target +
      ' -sort \'d.icon ? d["icon-size"] : d.r * 2\' descending' + target;
  }
  if (opts && opts.starter) {
    Object.keys(starterCircleStyle).forEach(function(name) {
      cmd += ' ' + name + '=' + starterCircleStyle[name];
    });
  }
  return '-style ' + cmd + target + ' -sort \'d.r\' descending' + target;
}

// Missing and non-numeric values get 0 rather than NaN
function getSizeExpression(scale, refValue, size) {
  var field = 'd[' + JSON.stringify(scale.field) + ']';
  var value = scale.negative == 'abs' ? 'Math.abs(' + field + ')' : 'Math.max(' + field + ', 0)';
  return 'round(Math.sqrt(' + value + ' / ' + formatNumber(refValue) + ') * ' +
    formatNumber(size) + ', ' + RADIUS_DECIMALS + ') || 0';
}

export function layerNeedsStarterStyle(lyr) {
  return !(getRecords(lyr) || []).some(function(rec) {
    return rec && (rec.fill || rec.stroke || recordIsIcon(rec));
  });
}

export function setLayerSizeScale(lyr, scale) {
  if (scale) layerScales.set(lyr, scale);
  else layerScales.delete(lyr);
}

// The scale that a layer's radii follow, or null. The scale it was given, if
// that still fits; otherwise one worked out from the data, which finds the
// scale of circles sized in the console, or restored from a snapshot or by
// undo.
export function getLayerSizeScale(lyr) {
  var scale = lyr ? layerScales.get(lyr) : null;
  if (!getRecords(lyr) || !lyr.data.fieldExists('r') && !lyr.data.fieldExists('icon-size')) return null;
  if (scale && lyr.data.fieldExists(scale.field) &&
      scaleFitsRecords(scale, getReferenceValue(scale, lyr), getRecords(lyr))) {
    return scale;
  }
  return detectSizeScale(lyr);
}

// Finds a field whose values are in proportion to the areas of the circles.
// Circles that are all one size follow no field.
export function detectSizeScale(lyr) {
  var records = getRecords(lyr) || [];
  var largest = null, largestRadius = 0, smallest = Infinity;
  var fields, scale, val;
  records.forEach(function(rec) {
    var r = getSymbolRadius(rec);
    if (!(r > 0)) return;
    if (r > largestRadius) {
      largest = rec;
      largestRadius = r;
    }
    if (r < smallest) smallest = r;
  });
  if (!largest || largestRadius - smallest < 0.1) return null;
  fields = getSizeFields(lyr);
  for (var i=0; i<fields.length; i++) {
    val = largest[fields[i]];
    for (var j=0; j<negativeOptions.length; j++) {
      scale = {field: fields[i], radius: largestRadius, value: null, negative: negativeOptions[j].name};
      if (scaleFitsRecords(scale, getMagnitude(val, scale.negative), records)) {
        return scale;
      }
    }
  }
  return null;
}

// The radii may be rounded, and so may the one the scale was taken from
function scaleFitsRecords(scale, refValue, records) {
  var tolerance = 0.011;
  if (!(refValue > 0)) return false;
  return records.every(function(rec) {
    var expected = getScaledRadius(rec && rec[scale.field], scale, refValue);
    return Math.abs(expected - getSymbolRadius(rec)) <= tolerance;
  });
}

function getMagnitude(val, negative) {
  if (typeof val != 'number' || !isFinite(val)) return 0;
  return negative == 'abs' ? Math.abs(val) : Math.max(val, 0);
}

function getFieldRange(lyr, field) {
  var min = Infinity, max = -Infinity;
  (getRecords(lyr) || []).forEach(function(rec) {
    var val = rec ? rec[field] : null;
    if (typeof val != 'number' || !isFinite(val)) return;
    if (val < min) min = val;
    if (val > max) max = val;
  });
  return min <= max ? {min: min, max: max} : {min: 0, max: 0};
}

function getRecords(lyr) {
  return lyr && lyr.data ? lyr.data.getRecords() : null;
}

function roundRadius(r) {
  var k = Math.pow(10, RADIUS_DECIMALS);
  return Math.round(r * k) / k;
}

function formatNumber(val) {
  return String(+val.toPrecision(12));
}
