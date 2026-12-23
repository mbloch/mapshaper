import { internal } from './gui-core';
import { getIconShapeName, getIconShapePaint } from './gui-icon-shapes';

// Where a point symbol keeps its size and colors: a circle has r=, fill= and
// stroke=, and an icon has icon-size=, icon-fill= and icon-stroke=. A layer
// from the symbol tool can have both, since its circles are drawn by r= (see
// gui-symbol-style.mjs). For styling symbols by data, which reads and writes
// whichever fields each of them has. See docs/development/circle-style-design.md

// 'circles', 'icons' or 'mixed'; 'circles' for points with no style yet
export function getSymbolKind(lyr) {
  var records = getRecords(lyr);
  var icons = records.filter(recordIsIcon).length;
  return icons === 0 ? 'circles' : icons == records.length ? 'icons' : 'mixed';
}

export function recordIsIcon(rec) {
  return !!rec && !!rec.icon;
}

// Half of an icon's size, to compare with circles
export function getSymbolRadius(rec) {
  var r = !rec ? 0 : rec.icon ? rec['icon-size'] / 2 : +rec.r;
  // a missing or unusable radius draws nothing, like 0
  return r > 0 && isFinite(r) ? r : 0;
}

// The field that has a symbol's fill or stroke (@prop)
export function getSymbolColorField(rec, prop) {
  return recordIsIcon(rec) ? 'icon-' + prop : prop;
}

// Whether every symbol in a layer has one size, and a fill and a stroke, for
// data to set. Curves, arrows, pies, legacy svg-symbols and labels (numbered
// markers among them) don't.
export function symbolsCanFollowData(lyr) {
  return !!lyr && lyr.geometry_type == 'point' && !!lyr.data && getRecords(lyr).every(function(rec) {
    if (!rec) return true;
    if (rec['svg-symbol'] || internal.svg.featureIsLabel(rec)) return false;
    if (rec.icon) return !!getIconShapeName(rec) || rec.icon == 'polygon';
    return !rec['icon-size'];
  });
}

// The property that a color scheme starts on: the one that carries the color
// of the layer's symbols, which for rings is the stroke
export function getDefaultApplyTo(lyr) {
  var records = getRecords(lyr);
  return records.length > 0 && records.every(function(rec) {
    return recordIsIcon(rec) && getIconShapePaint(getIconShapeName(rec)) != 'fill';
  }) ? 'stroke' : 'fill';
}

function getRecords(lyr) {
  return lyr && lyr.data ? lyr.data.getRecords() : [];
}
