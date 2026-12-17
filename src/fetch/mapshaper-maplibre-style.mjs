import { PathImporter } from '../paths/mapshaper-path-import';
import { mergeDatasets } from '../dataset/mapshaper-merging';
import { DataTable } from '../datatable/mapshaper-data-table';
import { cloneShape } from '../paths/mapshaper-shape-utils';
import { getMeasuredTextWidth, getMeasuredCapHeight } from '../svg/svg-label-metrics';
import { getLabelPositionStyle } from '../svg/svg-properties';
import { DEFAULT_LINE_HEIGHT } from '../svg/svg-labels';
import { warnOnce } from '../utils/mapshaper-logging';
import { getCurveLength } from '../curves/mapshaper-curve-fit';
import { mergeLabelLines, getCumulativeLengths, getLineLabelAnchors, getSubPath,
  checkMaxAngle, keepUpright, fitLabelKnots, getPathLabelBoxes, boxesOverlap } from './mapshaper-line-labels';

// Converts the layers of a MapLibre style (https://maplibre.org/maplibre-style-spec/)
// into mapshaper layers with style attributes: one mapshaper layer for each
// style layer, containing copies of the features the style layer draws.
//
// Supported: background, fill, line and circle layers, and the text of symbol
// layers, at points and along lines (as path labels). Icons, and text that
// stays upright along a line (road shields), are not drawn. Labels that would
// overlap a label of higher priority are left out, as in MapLibre.
//
// Style values are evaluated at a fixed zoom, so zoom-dependent values become
// constants.

var MVT_TYPES = {point: 1, polyline: 2, polygon: 3};
var DEFAULT_TEXT_PADDING = 2;
// width of a character, as a share of the font size, where the text can't be
// measured
var CHAR_WIDTH = 0.6;
var ASCENT = 0.8; // share of the font size above the baseline
var DESCENT = 0.25;
var CAP_HEIGHT = 0.7; // share of the font size, where the font can't be measured
// how far a path label's curve may stray from its line, as a share of the
// font size: loose enough for a smooth curve with few knots
var PATH_LABEL_TOLERANCE = 0.3;
// path beyond each end of a path label's text, as a share of the font size
var PATH_LABEL_MARGIN = 0.25;
// stretch of line within which text-max-angle applies, as a share of the
// font size (as in MapLibre)
var ANGLE_WINDOW = 0.6;

// MapLibre text-anchor (the part of the text placed at the point) -> label-pos
// (the direction of the text from the point)
var LABEL_POSITIONS = {
  center: 'c',
  top: 's',
  bottom: 'n',
  left: 'e',
  right: 'w',
  'top-left': 'se',
  'top-right': 'sw',
  'bottom-left': 'ne',
  'bottom-right': 'nw'
};

var FONT_WEIGHTS = {
  thin: 100, hairline: 100,
  extralight: 200, ultralight: 200,
  light: 300,
  regular: 400, normal: 400, book: 400,
  medium: 500,
  semibold: 600, demibold: 600,
  bold: 700,
  extrabold: 800, ultrabold: 800,
  black: 900, heavy: 900
};

// @dataset stitched source layers (see stitchVectorTiles()), in the map's
//   coordinate system
// @styleLayers array of MapLibre style layers
// @spec the @maplibre/maplibre-gl-style-spec module
// @opts.zoom zoom at which to evaluate the style
// @opts.bbox extent of the background layer
// @opts.frame {bbox, unitsPerPixel, width, height}: where labels must fit,
//   its scale and its size in pixels
// @opts.allowCollisions keep labels that overlap other labels
// @opts.keepAttribute optional function(name) -> whether to copy a source
//   attribute to the styled features
// Returns a dataset of styled layers, in drawing order
export function applyMapLibreStyle(dataset, styleLayers, spec, opts) {
  var layers = [];
  var labels = [];
  var background = null;
  styleLayers.forEach(function(styleLayer, i) {
    var lyr;
    if (!styleLayerIsVisible(styleLayer, opts.zoom)) return;
    if (styleLayer.type == 'background') {
      background = convertBackgroundLayer(styleLayer, spec, opts);
      if (background) layers.push(background.layers[0]);
      return;
    }
    if (styleLayer.type == 'symbol') {
      lyr = convertSymbolLayer(styleLayer, dataset, spec, opts, i, labels);
    } else {
      lyr = convertGeometryLayer(styleLayer, dataset, spec, opts);
    }
    if (lyr) layers.push(lyr);
  });
  placeLabels(labels, opts.frame, !!opts.allowCollisions);
  layers = layers.filter(function(lyr) {
    var features;
    if (lyr.labels) {
      features = lyr.labels.filter(isPlaced).reduce(function(memo, o) {
        return memo.concat(o.features);
      }, []);
      lyr.shapes = features.map(function(o) { return o.shape; });
      lyr.data = new DataTable(features.map(function(o) { return o.record; }));
      delete lyr.labels;
    }
    return lyr.shapes.length > 0;
  });
  return mergeStyledLayers(dataset, layers, background);
}

function isPlaced(label) {
  return label.placed;
}

// Styled layers share the arcs of the source layers; the background has
// arcs of its own
function mergeStyledLayers(dataset, layers, background) {
  var styled = {arcs: dataset.arcs, info: {}, layers: layers.filter(function(lyr) {
    return !background || lyr != background.layers[0];
  })};
  var merged;
  if (!background || layers.indexOf(background.layers[0]) == -1) return styled;
  merged = mergeDatasets([styled, background]);
  merged.layers = layers;
  return merged;
}

export function styleLayerIsVisible(styleLayer, zoom) {
  if (styleLayer.layout && styleLayer.layout.visibility == 'none') return false;
  if (styleLayer.minzoom !== undefined && zoom < styleLayer.minzoom) return false;
  if (styleLayer.maxzoom !== undefined && zoom >= styleLayer.maxzoom) return false;
  return true;
}

function convertBackgroundLayer(styleLayer, spec, opts) {
  var globals = {zoom: opts.zoom};
  var color = getColor(compileProperty(styleLayer, 'background-color', spec)(null, globals));
  var opacity = toNumber(compileProperty(styleLayer, 'background-opacity', spec)(null, globals), 1);
  var bbox = opts.bbox;
  var importer, dataset, rec;
  if (!color) return null;
  rec = {fill: color.hex};
  setOpacity(rec, 'fill-opacity', color.alpha * opacity);
  importer = new PathImporter({});
  importer.startShape(rec);
  importer.importRing([[bbox[0], bbox[1]], [bbox[0], bbox[3]], [bbox[2], bbox[3]], [bbox[2], bbox[1]], [bbox[0], bbox[1]]]);
  dataset = importer.done();
  dataset.layers[0].name = styleLayer.id;
  return dataset;
}

// fill, fill-extrusion, line and circle layers
function convertGeometryLayer(styleLayer, dataset, spec, opts) {
  var type = styleLayer.type;
  var getStyle, geometryTypes;
  if (type == 'fill' || type == 'fill-extrusion') {
    getStyle = getFillStyler(styleLayer, spec, opts.zoom);
    geometryTypes = ['polygon'];
  } else if (type == 'line') {
    getStyle = getLineStyler(styleLayer, spec, opts.zoom);
    geometryTypes = ['polyline', 'polygon'];
  } else if (type == 'circle') {
    getStyle = getCircleStyler(styleLayer, spec, opts.zoom);
    geometryTypes = ['point'];
  } else {
    return null; // raster, hillshade, heatmap, etc.
  }
  var shapes = [], records = [];
  var outputType = null;
  geometryTypes.forEach(function(geomType) {
    forEachSourceFeature(styleLayer, geomType, dataset, spec, opts, function(shape, feature, rec) {
      var style = getStyle(feature);
      if (!style) return;
      // a line layer draws the outlines of polygons
      if (type == 'line' && geomType == 'polygon') style.fill = 'none';
      // a layer has one geometry type: polygon outlines are kept with lines only
      // if there are no lines
      outputType = outputType || geomType;
      if (geomType != outputType) return;
      shapes.push(cloneShape(shape));
      records.push(Object.assign(copyAttributes(rec, opts), style));
    });
  });
  if (shapes.length === 0) return null;
  return {name: styleLayer.id, geometry_type: outputType, shapes: shapes, data: new DataTable(records)};
}

function convertSymbolLayer(styleLayer, dataset, spec, opts, layerIndex, labels) {
  var layout = styleLayer.layout || {};
  var placement = layout['symbol-placement'] || 'point';
  var getStyle, lyr;
  if (placement != 'point') {
    return convertLineLabelLayer(styleLayer, dataset, spec, opts, layerIndex, labels);
  }
  getStyle = getLabelStyler(styleLayer, spec, opts.zoom);
  lyr = {name: styleLayer.id, geometry_type: 'point', shapes: [], labels: []};
  forEachSourceFeature(styleLayer, 'point', dataset, spec, opts, function(shape, feature, rec) {
    var style = getStyle(feature);
    var record, label;
    if (!style) return;
    record = Object.assign(copyAttributes(rec, opts), style.record);
    setPointLabelPosition(record, style.anchor, !!layout['text-variable-anchor']);
    label = {
      shape: cloneShape(shape),
      record: record,
      layerIndex: layerIndex,
      sortKey: style.sortKey,
      order: labels.length,
      allowOverlap: style.allowOverlap,
      padding: style.padding,
      placed: false
    };
    label.features = [{shape: label.shape, record: record}];
    lyr.labels.push(label);
    labels.push(label);
  });
  return lyr;
}

// Labels along lines become path labels: multipoint features whose points
// are the knots of a curve that follows the line. A label with several lines
// of text becomes a path label for each line, on the same curve.
function convertLineLabelLayer(styleLayer, dataset, spec, opts, layerIndex, labels) {
  var layout = styleLayer.layout || {};
  var get = getPropertyGetter(styleLayer, spec, opts.zoom);
  var getStyle, groups, lyr;
  // text that stays upright along a line is a road shield, drawn with an icon
  if (layout['text-rotation-alignment'] == 'viewport' || !opts.frame) return null;
  getStyle = getLabelStyler(styleLayer, spec, opts.zoom);
  groups = new Map(); // lines with the same label
  forEachSourceFeature(styleLayer, 'polyline', dataset, spec, opts, function(shape, feature, rec) {
    var style = getStyle(feature);
    var key, group;
    if (!style) return;
    key = JSON.stringify(style.record);
    group = groups.get(key);
    if (!group) {
      groups.set(key, group = {style: style, attributes: copyAttributes(rec, opts), lines: []});
    }
    shape.forEach(function(ids) {
      var path = getFramePath(ids, dataset.arcs, opts.frame);
      if (path.length > 1) group.lines.push(path);
    });
  });
  lyr = {name: styleLayer.id, geometry_type: 'point', shapes: [], labels: []};
  groups.forEach(function(group) {
    var candidates = getLineLabelCandidates(group, {
      spacing: toNumber(get('symbol-spacing'), 250),
      maxAngle: toNumber(get('text-max-angle'), 45) * Math.PI / 180,
      keepUpright: get('text-keep-upright') !== false,
      center: layout['symbol-placement'] == 'line-center',
      lineHeight: toNumber(get('text-line-height'), 1.2)
    }, opts.frame);
    candidates.forEach(function(label) {
      label.layerIndex = layerIndex;
      label.order = labels.length;
      lyr.labels.push(label);
      labels.push(label);
    });
  });
  return lyr;
}

// A path's coordinates in frame pixels
function getFramePath(ids, arcs, frame) {
  var iter = arcs.getShapeIter(ids);
  var path = [];
  while (iter.hasNext()) {
    path.push([(iter.x - frame.bbox[0]) / frame.unitsPerPixel, (frame.bbox[3] - iter.y) / frame.unitsPerPixel]);
  }
  return path;
}

function getLineLabelCandidates(group, params, frame) {
  var style = group.style;
  var base = style.record;
  var size = base['font-size'];
  var lines = base['label-text'].split('\n').map(function(s) { return s.trim(); }).filter(Boolean);
  var textLength = lines.reduce(function(memo, line) {
    return Math.max(memo, measureTextWidth(line, base));
  }, 0);
  var margin = PATH_LABEL_MARGIN * size;
  var labelLength = textLength + 2 * margin;
  var height = size * (1 + (lines.length - 1) * params.lineHeight) + 2 * (style.padding + (base['halo-width'] || 0));
  var records = getPathLabelRecords(base, lines, group.attributes, params.lineHeight);
  var candidates = [];
  if (lines.length === 0) return candidates;
  mergeLabelLines(group.lines).forEach(function(line) {
    var lengths = getCumulativeLengths(line);
    var total = lengths[lengths.length - 1];
    getLineLabelAnchors(total, labelLength, params.spacing, params.center).forEach(function(c) {
      var path = getSubPath(line, lengths, c - labelLength / 2, c + labelLength / 2);
      if (!checkMaxAngle(path, ANGLE_WINDOW * size, params.maxAngle)) return;
      if (params.keepUpright) path = keepUpright(path);
      candidates.push({
        boxes: getPathLabelBoxes(path, textLength, height),
        sortKey: style.sortKey,
        allowOverlap: style.allowOverlap,
        padding: style.padding,
        placed: false,
        // knots are fitted only for labels that are placed
        finish: function() {
          var knots = fitLabelKnots(path, PATH_LABEL_TOLERANCE * size);
          var shape;
          if (getCurveLength(knots) < textLength) return false;
          shape = knots.map(function(p) {
            return [frame.bbox[0] + p[0] * frame.unitsPerPixel, frame.bbox[3] - p[1] * frame.unitsPerPixel];
          });
          this.features = records.map(function(rec) {
            return {shape: cloneShape(shape), record: Object.assign({}, rec)};
          });
          return true;
        }
      });
    });
  });
  return candidates;
}

// SVG places text on a path with its baseline on the path; MapLibre centers
// the block of lines on the line. Each line is moved down by @dy to put it
// where MapLibre would.
function getPathLabelRecords(base, lines, attributes, lineHeight) {
  var capHeight = getMeasuredCapHeight(base) || CAP_HEIGHT;
  return lines.map(function(line, i) {
    var rec = Object.assign({}, attributes, base, {'label-text': line});
    rec.dy = round((i - (lines.length - 1) / 2) * lineHeight + capHeight / 2, 3) + 'em';
    return rec;
  });
}

function forEachSourceFeature(styleLayer, geomType, dataset, spec, opts, cb) {
  var lyr = findSourceLayer(dataset, styleLayer['source-layer'], geomType);
  var filter = getFeatureFilter(styleLayer, spec);
  var globals = {zoom: opts.zoom};
  var feature = {type: MVT_TYPES[geomType], properties: null, geometry: []};
  var records;
  if (!lyr || !lyr.shapes) return;
  records = lyr.data ? lyr.data.getRecords() : [];
  lyr.shapes.forEach(function(shape, i) {
    if (!shape) return;
    feature.properties = records[i] || {};
    if (filter && !filter.filter(globals, feature)) return;
    cb(shape, feature, feature.properties);
  });
}

// The layer of stitched features from a source layer, which is named after
// the source layer, with a suffix if the source layer has several geometry
// types (see stitchVectorTiles())
function findSourceLayer(dataset, name, geomType) {
  var suffix = geomType == 'point' ? '-points' : geomType == 'polyline' ? '-lines' : '-polygons';
  return dataset.layers.find(function(lyr) {
    return lyr.geometry_type == geomType && (lyr.name == name || lyr.name == name + suffix);
  }) || null;
}

function getFeatureFilter(styleLayer, spec) {
  if (!styleLayer.filter) return null;
  try {
    return spec.featureFilter(styleLayer.filter, 'layers.' + styleLayer.id + '.filter');
  } catch(e) {
    warnOnce('Unable to use the filter of style layer ' + styleLayer.id + ': ' + e.message);
    return {filter: function() { return false; }};
  }
}

// Returns a function(feature) -> the property's value for a feature (the
// default value if the property is not set), or null if the property is
// unknown
export function compileProperty(styleLayer, name, spec) {
  var type = styleLayer.type;
  var paint = styleLayer.paint || {};
  var layout = styleLayer.layout || {};
  var ref = (spec.latest['paint_' + type] || {})[name] || (spec.latest['layout_' + type] || {})[name];
  var value = name in paint ? paint[name] : layout[name];
  var expr, constant;
  if (!ref) return function() { return null; };
  if (value === undefined) value = ref.default;
  if (value === undefined) return function() { return null; };
  try {
    expr = spec.expression.normalizePropertyExpression(value, 'layers.' + styleLayer.id + '.' + name, ref);
  } catch(e) {
    warnOnce('Unable to use ' + name + ' in style layer ' + styleLayer.id + ': ' + e.message);
    return function() { return null; };
  }
  return function(feature, globals) {
    // values that depend on the zoom only are evaluated once
    if (expr.kind == 'constant' || expr.kind == 'camera') {
      if (constant === undefined) constant = evaluate(expr, globals, null);
      return constant;
    }
    return evaluate(expr, globals, feature);
  };
}

function evaluate(expr, globals, feature) {
  try {
    return expr.evaluate(globals || {zoom: 0}, feature || undefined);
  } catch(e) {
    return null;
  }
}

// Binds a style layer's properties to the zoom of the map
function getPropertyGetter(styleLayer, spec, zoom) {
  var cache = {};
  var globals = {zoom: zoom};
  return function(name, feature) {
    var fn = cache[name] || (cache[name] = compileProperty(styleLayer, name, spec));
    return fn(feature, globals);
  };
}

function getFillStyler(styleLayer, spec, zoom) {
  var get = getPropertyGetter(styleLayer, spec, zoom);
  var prefix = styleLayer.type == 'fill-extrusion' ? 'fill-extrusion-' : 'fill-';
  return function(feature) {
    var color = getColor(get(prefix + 'color', feature));
    var opacity, rec;
    if (!color || get(prefix + 'pattern', feature)) return null;
    opacity = color.alpha * toNumber(get(prefix + 'opacity', feature), 1);
    if (opacity <= 0) return null;
    rec = {fill: color.hex};
    setOpacity(rec, 'fill-opacity', opacity);
    return rec;
  };
}

function getLineStyler(styleLayer, spec, zoom) {
  var get = getPropertyGetter(styleLayer, spec, zoom);
  return function(feature) {
    var color = getColor(get('line-color', feature));
    var width = toNumber(get('line-width', feature), 1);
    var gap = toNumber(get('line-gap-width', feature), 0);
    var opacity, dashes, cap, rec;
    if (!color || width <= 0 || get('line-pattern', feature)) return null;
    opacity = color.alpha * toNumber(get('line-opacity', feature), 1);
    if (opacity <= 0) return null;
    dashes = get('line-dasharray', feature);
    // A line with a gap is drawn as two lines, one on either side of the gap.
    // Styles use it for casings, drawn beneath the line that fills the gap,
    // so it is drawn here as a single wide line.
    if (gap > 0) width = width * 2 + gap;
    rec = {stroke: color.hex, 'stroke-width': round(width, 2)};
    setOpacity(rec, 'stroke-opacity', opacity);
    if (Array.isArray(dashes) && dashes.length > 0) {
      // dash lengths are in line widths; mapshaper's are in whole pixels
      rec['stroke-dasharray'] = dashes.map(function(d) {
        return Math.max(1, Math.round(d * width));
      }).join(' ');
    }
    cap = get('line-cap', feature);
    if (cap == 'round' || cap == 'square') rec['stroke-linecap'] = cap;
    return rec;
  };
}

function getCircleStyler(styleLayer, spec, zoom) {
  var get = getPropertyGetter(styleLayer, spec, zoom);
  return function(feature) {
    var radius = toNumber(get('circle-radius', feature), 5);
    var color = getColor(get('circle-color', feature));
    var strokeColor = getColor(get('circle-stroke-color', feature));
    var strokeWidth = toNumber(get('circle-stroke-width', feature), 0);
    var rec;
    if (radius <= 0) return null;
    rec = {r: round(radius, 2)};
    if (color) {
      rec.fill = color.hex;
      setOpacity(rec, 'fill-opacity', color.alpha * toNumber(get('circle-opacity', feature), 1));
    }
    if (strokeColor && strokeWidth > 0) {
      rec.stroke = strokeColor.hex;
      rec['stroke-width'] = round(strokeWidth, 2);
      setOpacity(rec, 'stroke-opacity', strokeColor.alpha * toNumber(get('circle-stroke-opacity', feature), 1));
    }
    return rec;
  };
}

// Returns a function(feature) -> {record, anchor, sortKey, allowOverlap,
// padding}, or null if the feature has no label
function getLabelStyler(styleLayer, spec, zoom) {
  var get = getPropertyGetter(styleLayer, spec, zoom);
  return function(feature) {
    var text = get('text-field', feature);
    var transform, size, color, haloColor, haloWidth, spacing, rec;
    text = text === null || text === undefined ? '' : String(text).trim();
    if (!text) return null; // an icon without text
    transform = get('text-transform', feature);
    if (transform == 'uppercase') text = text.toUpperCase();
    if (transform == 'lowercase') text = text.toLowerCase();
    size = toNumber(get('text-size', feature), 16);
    color = getColor(get('text-color', feature));
    rec = {'label-text': text, 'font-size': round(size, 1)};
    Object.assign(rec, parseFontName(firstItem(get('text-font', feature))));
    if (color) {
      rec.fill = color.hex;
      setOpacity(rec, 'fill-opacity', color.alpha * toNumber(get('text-opacity', feature), 1));
    }
    haloColor = getColor(get('text-halo-color', feature));
    haloWidth = toNumber(get('text-halo-width', feature), 0);
    if (haloColor && haloWidth > 0 && haloColor.alpha > 0) {
      rec['halo-color'] = haloColor.hex;
      rec['halo-width'] = round(haloWidth, 2);
      setOpacity(rec, 'halo-opacity', haloColor.alpha);
    }
    spacing = toNumber(get('text-letter-spacing', feature), 0);
    if (spacing) rec['letter-spacing'] = round(spacing, 3) + 'em';
    return {
      record: rec,
      anchor: get('text-anchor', feature),
      sortKey: toNumber(get('symbol-sort-key', feature), 0),
      allowOverlap: !!(get('text-allow-overlap', feature) || get('text-ignore-placement', feature)),
      padding: toNumber(get('text-padding', feature), DEFAULT_TEXT_PADDING)
    };
  };
}

function setPointLabelPosition(rec, anchor, variableAnchor) {
  // A variable anchor is chosen to clear an icon, which is not drawn
  var pos = LABEL_POSITIONS[variableAnchor ? 'center' : anchor] || 'c';
  rec['label-pos'] = pos;
  setMultiLineOffset(rec, pos);
}

// The lines of a mapshaper label go down from the first line, which is placed
// by label-pos; MapLibre places the block of lines. Moves the first line up,
// to put the block where MapLibre would.
function setMultiLineOffset(rec, pos) {
  var lines = rec['label-text'].split('\n').length;
  var shift = /^n/.test(pos) ? 1 : /^s/.test(pos) ? 0 : 0.5;
  var dy;
  if (lines < 2 || shift === 0) return;
  dy = parseFloat(getLabelPositionStyle(pos).dy) - (lines - 1) * DEFAULT_LINE_HEIGHT * shift;
  rec.dy = round(dy, 3) + 'em';
}

// "Noto Sans Medium Italic" -> {font-family, font-weight, font-style}
export function parseFontName(name) {
  var words = String(name || '').trim().split(/\s+/);
  var rec = {};
  var word, family, generic;
  while (words.length > 1) {
    word = words[words.length - 1].toLowerCase();
    if (word == 'italic' || word == 'oblique') {
      rec['font-style'] = 'italic';
    } else if (word in FONT_WEIGHTS) {
      if (FONT_WEIGHTS[word] != 400) rec['font-weight'] = FONT_WEIGHTS[word];
    } else {
      break;
    }
    words.pop();
  }
  family = words.join(' ');
  generic = /mono/i.test(family) ? 'monospace' : /serif/i.test(family) && !/sans/i.test(family) ? 'serif' : 'sans-serif';
  rec['font-family'] = family ? family + ',' + generic : generic;
  return rec;
}

// Greedy placement: labels are placed in priority order, and a label is left
// out if it would overlap a label already placed or extend past the frame.
// Labels of layers higher in the style come first, then labels with lower
// sort keys, as in MapLibre.
// A label along a line has a series of boxes (label.boxes) and a finish()
// function that completes it once it is placed, returning false if it can't
// be completed.
// @allowCollisions keep every label that fits in the frame, overlapping or not
export function placeLabels(labels, frame, allowCollisions) {
  var placedBoxes = [];
  var overlapsPlaced = function(box) {
    return placedBoxes.some(function(b) { return boxesOverlap(box, b); });
  };
  labels.slice().sort(function(a, b) {
    return b.layerIndex - a.layerIndex || a.sortKey - b.sortKey || a.order - b.order;
  }).forEach(function(label) {
    var boxes = label.boxes || [getLabelBox(label, frame)];
    var allowOverlap = allowCollisions || label.allowOverlap;
    if (boxes.length === 0 || boxes.some(function(box) {
      return !box || box[0] < 0 || box[1] < 0 || box[2] > frame.width || box[3] > frame.height;
    })) return;
    if (!allowOverlap && boxes.some(overlapsPlaced)) return;
    if (label.finish && !label.finish()) return;
    label.placed = true;
    if (!allowOverlap) placedBoxes.push.apply(placedBoxes, boxes);
  });
}

// Box around a label's text, in frame pixels (y down), with padding
function getLabelBox(label, frame) {
  var rec = label.record;
  var p = label.shape && label.shape[0];
  var size = rec['font-size'];
  var style = getLabelPositionStyle(rec['label-pos']);
  var lines = rec['label-text'].split('\n');
  var width = 0, x, y, dx, dy, top, bottom, left, pad;
  if (!p) return null;
  lines.forEach(function(line) {
    width = Math.max(width, measureTextWidth(line, rec));
  });
  x = (p[0] - frame.bbox[0]) / frame.unitsPerPixel;
  y = (frame.bbox[3] - p[1]) / frame.unitsPerPixel;
  dx = emToPixels(style.dx, size);
  dy = emToPixels(rec.dy || style.dy, size);
  top = y + dy - ASCENT * size;
  bottom = y + dy + (lines.length - 1) * DEFAULT_LINE_HEIGHT * size + DESCENT * size;
  left = style['text-anchor'] == 'middle' ? x + dx - width / 2 :
    style['text-anchor'] == 'end' ? x + dx - width : x + dx;
  pad = label.padding + (rec['halo-width'] || 0);
  return [left - pad, top - pad, left + width + pad, bottom + pad];
}

function measureTextWidth(text, rec) {
  var size = rec['font-size'];
  var spacing = rec['letter-spacing'] ? parseFloat(rec['letter-spacing']) * size : 0;
  var width = getMeasuredTextWidth(Object.assign({}, rec, {'label-text': text}));
  if (!width) width = text.length * (size * CHAR_WIDTH + spacing);
  return width;
}

function emToPixels(val, size) {
  var n = parseFloat(val) || 0;
  return /em$/.test(String(val)) ? n * size : n;
}

function copyAttributes(rec, opts) {
  var copy = {};
  for (var name in rec) {
    if (!opts.keepAttribute || opts.keepAttribute(name)) copy[name] = rec[name];
  }
  return copy;
}

// Converts a color from the style spec to {hex, alpha}, or null if there is
// no color or it is transparent
export function getColor(val) {
  var match, rgb;
  if (!val) return null;
  match = /^rgba?\(([^)]+)\)$/.exec(String(val).replace(/\s/g, ''));
  if (!match) return null;
  rgb = match[1].split(',').map(Number);
  if (rgb.length == 3) rgb.push(1);
  if (!(rgb[3] > 0)) return null;
  return {
    hex: '#' + rgb.slice(0, 3).map(function(c) {
      return Math.round(Math.max(0, Math.min(255, c))).toString(16).padStart(2, '0');
    }).join(''),
    alpha: rgb[3]
  };
}

function setOpacity(rec, name, opacity) {
  if (opacity < 1) rec[name] = round(opacity, 3);
}

function firstItem(val) {
  return Array.isArray(val) ? val[0] : val;
}

function toNumber(val, defaultVal) {
  return typeof val == 'number' && isFinite(val) ? val : defaultVal;
}

function round(val, digits) {
  var k = Math.pow(10, digits);
  return Math.round(val * k) / k;
}
