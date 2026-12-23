import { getSymbolStyleCommand } from './gui-symbol-commands';
import {
  getDefaultStrokeWidth, getIconShapeName, getIconShapePaint, getIconShapeValues
} from './gui-icon-shapes';
import { shapeHasRotation, shapeHasStrokeWidth } from './gui-symbol-style';
import { recordIsIcon } from './gui-symbol-fields';

// Restyling symbols whose sizes or colors come from data. The symbol panel
// otherwise makes a symbol again to restyle it, with a -symbols command for
// each distinct style, which here could be one for every symbol. These
// commands are -style commands that set only what was edited, and leave the
// values from the data as they are.

// More distinct styles than are likely to have been made by hand
var maxStyles = 4;

// styleCount: the number of commands it would take to make the symbols again
export function symbolsHaveDataStyles(records, ids, styleCount) {
  return styleCount > maxStyles || ids.some(function(id) {
    var rec = records[id];
    // the size for a value of 0, which a symbol can't be made again with
    return !!rec && (rec.icon ? rec['icon-size'] === 0 : rec.r === 0);
  });
}

// edit: the properties to change: {shape, size, fill, stroke, strokeWidth,
//   rotation, opacity}, with '' for no fill or stroke
export function getDataSymbolEditCommand(records, ids, edit) {
  var groups = {};
  ids.forEach(function(id) {
    var rec = records[id] || {};
    var shape = recordIsIcon(rec) ? getIconShapeName(rec) : 'circle';
    var key = (recordIsIcon(rec) ? 'icon ' : 'circle ') + getIconShapePaint(shape);
    // shapes that the panel doesn't offer are left alone
    if (!shape || !editAppliesToShape(edit, shape, recordIsIcon(rec))) return;
    if (!groups[key]) {
      groups[key] = {icons: recordIsIcon(rec), paint: getIconShapePaint(shape), ids: [], records: []};
    }
    groups[key].ids.push(id);
    groups[key].records.push(rec);
  });
  return Object.keys(groups).map(function(key) {
    var group = groups[key];
    var values = edit.shape ? getShapeValues(group, edit.shape) : getStyleValues(group, edit);
    return getSymbolStyleCommand(values, group.ids.length < records.length ? group.ids : null);
  }).join(' ');
}

function editAppliesToShape(edit, shape, isIcon) {
  if (edit.shape) return edit.shape != shape;
  if ('rotation' in edit) return isIcon && shapeHasRotation(shape);
  if ('strokeWidth' in edit) return shapeHasStrokeWidth(shape);
  return true;
}

function getStyleValues(group, edit) {
  var prefix = group.icons ? 'icon-' : '';
  var widthField = prefix + 'stroke-width';
  var values = {};
  if ('size' in edit) values[group.icons ? 'icon-size' : 'r'] = group.icons ? edit.size : edit.size / 2;
  if ('fill' in edit) values[prefix + 'fill'] = edit.fill || 'none';
  if ('stroke' in edit) values[prefix + 'stroke'] = edit.stroke || 'none';
  if ('strokeWidth' in edit) values[widthField] = edit.strokeWidth;
  if ('rotation' in edit) values['icon-rotation'] = edit.rotation;
  if ('opacity' in edit) values[prefix + 'opacity'] = edit.opacity;
  // a stroke needs a width to be seen, which it has if none is set
  if (edit.stroke && !('strokeWidth' in edit) && group.records.every(function(rec) {
    return rec[widthField] === 0;
  })) {
    values[widthField] = getDefaultStrokeWidth(group.paint == 'stroke' ? 'ring' : 'circle');
  }
  return values;
}

// The colors move to where the new shape carries its color, as they do when
// the panel makes a symbol again (see getIconPaintChange()). icon= is last,
// after the values that are taken from the circle's fields.
function getShapeValues(group, shape) {
  var paint = getIconShapePaint(shape);
  var prefix = group.icons ? 'icon-' : '';
  var fill = 'd["' + prefix + 'fill"]';
  var stroke = 'd["' + prefix + 'stroke"]';
  var values = {};
  if (group.icons) {
    fill = '(' + fill + ' || ' + (group.paint == 'fill' ? 'd["icon-color"]' : '""') + ')';
    stroke = '(' + stroke + ' || ' + (group.paint == 'fill' ? '""' : 'd["icon-color"]') + ')';
  } else {
    values['icon-size'] = '(d.r || 0) * 2';
    if (hasField('opacity')) values['icon-opacity'] = 'd.opacity';
  }
  if (paint != 'fill') {
    values['icon-stroke'] = group.paint == 'fill' ? firstColor(fill, stroke) : firstColor(stroke, fill);
  } else if (group.paint == 'fill') {
    if (!group.icons) {
      values['icon-fill'] = fill + ' || "none"';
      values['icon-stroke'] = stroke + ' || "none"';
      if (hasField('stroke-width')) values['icon-stroke-width'] = 'd["stroke-width"]';
    }
  } else {
    values['icon-fill'] = firstColor(stroke, fill);
    values['icon-stroke'] = 'none';
  }
  if (paint != group.paint) {
    if (paint != 'fill') clear('icon-fill');
    clear('icon-stroke-width');
    clear('icon-color');
  }
  if (!group.icons) ['r', 'fill', 'stroke', 'stroke-width', 'opacity'].forEach(clear);
  getIconShapeValues(shape, group.records).reverse().forEach(function(pair) {
    values[pair[0]] = pair[1];
  });
  return values;

  function clear(field) {
    if (hasField(field)) values[field] = '';
  }

  function hasField(field) {
    return group.records.some(function(rec) {
      return rec[field] !== undefined && rec[field] !== null && rec[field] !== '';
    });
  }
}

function firstColor(a, b) {
  return a + ' && ' + a + ' != "none" ? ' + a + ' : ' + b + ' || "none"';
}
