import { internal } from './gui-core';

// Measures the text of labels, for svg-label-metrics.mjs (which caches the widths). Used
// by label-align, and for testing if a label fits its path.
//
// The label is drawn in an offscreen <svg> by the same code that draws it on the map.
// This works for labels that aren't on the map: ones being typed, ones out of view, and
// layers that are hidden.
//
// See docs/development/label-tool-design.md.

var measureSvg = null;
var measureCanvas = null;
// Large enough that the ascent, which canvas reports in whole pixels in some
// browsers, is exact to a fraction of a percent
var CAP_SAMPLE_SIZE = 200;

export function initLabelMeasurement() {
  internal.svg.setTextMeasureFunction(measureLabelWidth);
  internal.svg.setCapHeightFunction(measureCapHeight);
}

// The height of a capital H in @rec's face, as a fraction of the font size,
// or null if the browser cannot say. A canvas rather than the offscreen <svg>,
// because getBBox() reports the font's whole line box and not the glyph's.
export function measureCapHeight(rec) {
  var ctx = getMeasureContext();
  var defaults = internal.getLabelTextDefaults();
  var metrics;
  if (!ctx) return null;
  ctx.font = [rec && rec['font-style'] || 'normal', rec && rec['font-weight'] || 'normal',
    rec && rec['font-stretch'] || 'normal', CAP_SAMPLE_SIZE + 'px', rec && rec['font-family'] || defaults['font-family']].join(' ');
  metrics = ctx.measureText('H');
  return metrics.actualBoundingBoxAscent > 0 ?
    metrics.actualBoundingBoxAscent / CAP_SAMPLE_SIZE : null;
}

function getMeasureContext() {
  if (!measureCanvas) {
    if (typeof document == 'undefined') return null;
    measureCanvas = document.createElement('canvas');
  }
  return measureCanvas.getContext('2d');
}

// Width in px of the widest line of @rec's text, at its own font size, or null
// if it cannot be measured -- no text, or no document to render into.
//
// getBBox() is in user units and so is font-size, which is what makes this
// independent of the map's zoom: the number is the same whatever scale the
// label is being viewed at, and stays true after the map moves.
export function measureLabelWidth(rec) {
  var svg = getMeasureSvg();
  var text = internal.svg.toLabelString(rec && rec['label-text']);
  var node, box;
  if (!svg || !text) return null;
  svg.innerHTML = internal.svg.stringify({
    tag: 'g',
    // The defaults a label inherits from its layer's group. Without them the
    // browser's own font and size apply, and the measurement would describe a
    // label nobody is looking at.
    properties: internal.getLabelTextDefaults(),
    children: [internal.svg.renderStyledLabel(toMeasuredRecord(rec))]
  });
  node = svg.querySelector('text');
  box = node && measure(node);
  svg.innerHTML = '';
  return box && box.width > 0 ? box.width : null;
}

// Alignment is dropped before rendering the sample. It cannot change how wide
// the text is -- it moves the lines, it does not set them -- and rendering it
// would have the renderer ask for the very measurement being taken.
function toMeasuredRecord(rec) {
  if (!rec || !rec['label-align']) return rec;
  var out = Object.assign({}, rec);
  delete out['label-align'];
  return out;
}

function measure(node) {
  try {
    return node.getBBox();
  } catch (e) {
    return null; // an unrendered node has no box to report
  }
}

// One offscreen <svg>, kept for the life of the session. Positioned off the
// page rather than hidden with display:none, which gives an element no layout
// and its text no box to measure.
function getMeasureSvg() {
  if (measureSvg) return measureSvg;
  if (typeof document == 'undefined') return null;
  measureSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  measureSvg.setAttribute('class', 'label-measure-svg');
  measureSvg.setAttribute('aria-hidden', 'true');
  document.body.appendChild(measureSvg);
  return measureSvg;
}
