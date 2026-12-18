import { PathImporter } from '../paths/mapshaper-path-import';
import { mergeDatasets } from '../dataset/mapshaper-merging';
import { DataTable } from '../datatable/mapshaper-data-table';
import { cloneShape } from '../paths/mapshaper-shape-utils';
import { getMeasuredTextWidth, getMeasuredCapHeight } from '../svg/svg-label-metrics';
import { getLabelPositionStyle } from '../svg/svg-properties';
import { DEFAULT_LINE_HEIGHT } from '../svg/svg-labels';
import { warn, warnOnce } from '../utils/mapshaper-logging';
import { getCurveLength } from '../curves/mapshaper-curve-fit';
import { mergeLabelLines, getLineLabelAnchors, getSubPath, getPointAt,
  getDirectionAt, checkMaxAngle, keepUpright, fitLabelKnots, getPathLabelBoxes,
  boxesOverlap, getRepeatTest, sortLinesByLength } from './mapshaper-line-labels';

// Converts the layers of a MapLibre style (https://maplibre.org/maplibre-style-spec/)
// into mapshaper layers with style attributes: one mapshaper layer for each
// style layer, containing copies of the features the style layer draws.
//
// Supported: background, fill, line and circle layers, and symbol layers:
// text and icons at points, text along lines (as path labels), and icons and
// upright text spaced along lines (such as road shields and one-way arrows).
// Icons come from the style's sprite. Labels that would overlap a label of
// higher priority are left out, as in MapLibre.
//
// Style values are evaluated at a fixed zoom, so zoom-dependent values become
// constants.

var MVT_TYPES = {point: 1, polyline: 2, polygon: 3};
var DEFAULT_TEXT_PADDING = 2;
var DEFAULT_ICON_PADDING = 2;
// MapLibre moves text with a top or bottom variable anchor this far toward
// its point, in ems, to allow for the space below the baseline
var BASELINE_OFFSET = 7 / 24;
// number of missing icon names listed in a warning
var MAX_LISTED_ICONS = 5;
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
// @opts.allowOverlaps keep labels that overlap other labels or the edge of
//   the frame
// @opts.keepAttribute optional function(name) -> whether to copy a source
//   attribute to the styled features
// @opts.sprite optional icons (see Sprite in mapshaper-sprites.mjs): an
//   object with a getIcon(name) method
// Returns a dataset of styled layers, in drawing order
export function applyMapLibreStyle(dataset, styleLayers, spec, opts) {
  return withoutExpressionWarnings(function() {
    return convertStyleLayers(dataset, styleLayers, spec, opts);
  });
}

// An expression that fails for a feature (e.g. a comparison with a missing
// value) takes its default value, as it should. The style spec also prints
// each failure with console.warn(), which is noise outside a browser console.
function withoutExpressionWarnings(fn) {
  var consoleWarn = console.warn;
  console.warn = function() {};
  try {
    return fn();
  } finally {
    console.warn = consoleWarn;
  }
}

function convertStyleLayers(dataset, styleLayers, spec, opts) {
  var layers = [];
  var labels = [];
  var background = null;
  opts = Object.assign({}, opts, {missingIcons: new Set()});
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
  placeLabels(labels, opts.frame, !!opts.allowOverlaps);
  warnAboutMissingIcons(opts.missingIcons);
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

// A symbol whose icon is missing keeps its text, as in MapLibre
function warnAboutMissingIcons(names) {
  var list = Array.from(names);
  if (list.length === 0) return;
  warn('The sprite has no icon named ' + list.slice(0, MAX_LISTED_ICONS).join(', ') +
    (list.length > MAX_LISTED_ICONS ? ' (and ' + (list.length - MAX_LISTED_ICONS) + ' more)' : ''));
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
  var getText = getLabelStyler(styleLayer, spec, opts.zoom);
  var getIcon = getIconStyler(styleLayer, spec, opts);
  var lyr;
  if (placement != 'point') {
    if (!opts.frame) return null;
    // text that follows the line is a path label; icons along it are left out
    if (layout['text-field'] && layout['text-rotation-alignment'] != 'viewport') {
      return convertLineLabelLayer(styleLayer, dataset, spec, opts, layerIndex, labels);
    }
    return convertLineSymbolLayer(styleLayer, dataset, spec, opts, layerIndex, labels, getText, getIcon);
  }
  lyr = {name: styleLayer.id, geometry_type: 'point', shapes: [], labels: []};
  forEachSourceFeature(styleLayer, 'point', dataset, spec, opts, function(shape, feature, rec) {
    var text = getText(feature);
    var icon = getIcon(feature);
    if (!text && !icon) return;
    addLabel(lyr, labels, getPointSymbol(shape, copyAttributes(rec, opts), text, icon), layerIndex);
  });
  return lyr;
}

function addLabel(lyr, labels, label, layerIndex) {
  label.layerIndex = layerIndex;
  label.order = labels.length;
  lyr.labels.push(label);
  labels.push(label);
}

// A symbol at a point: text, an icon, or text placed around an icon.
// label.records holds the record of each place the text can go, tried in
// order by placeLabels().
function getPointSymbol(shape, attributes, text, icon) {
  var base = Object.assign({}, attributes, text ? text.record : null);
  if (icon) base['svg-symbol'] = JSON.stringify(getIconSymbol(icon));
  return {
    shape: cloneShape(shape),
    records: text ? getTextPlacements(base, text, !!icon) : [base],
    icon: icon,
    sortKey: text ? text.sortKey : icon.sortKey,
    allowOverlap: text ? text.allowOverlap : false,
    padding: text ? text.padding : 0,
    placed: false
  };
}

// An icon, centered on its point, as the value of an svg-symbol field
function getIconSymbol(icon) {
  var w = round(icon.width * icon.size, 2);
  var h = round(icon.height * icon.size, 2);
  var image;
  if (!icon.rotate) {
    image = {type: 'image', href: icon.href, width: w, height: h};
    if (icon.opacity < 1) image.opacity = round(icon.opacity, 3);
    return image;
  }
  // svg-symbol images can't be rotated, so a rotated icon is given as SVG.
  // The outer group is the one the renderer moves to the point.
  image = {tag: 'image', properties: {x: round(-w / 2, 2), y: round(-h / 2, 2), width: w, height: h, href: icon.href}};
  if (icon.opacity < 1) image.properties.opacity = round(icon.opacity, 3);
  return {tag: 'g', properties: {}, children: [
    {tag: 'g', properties: {transform: 'rotate(' + round(icon.rotate, 1) + ')'}, children: [image]}
  ]};
}

// Records of the places the text of a point symbol can go: one for each of
// the style's variable anchors, or one for its anchor
function getTextPlacements(base, text, hasIcon) {
  var variable = !!(text.variableAnchors && text.variableAnchors.length > 0);
  var offset = Array.isArray(text.offset) ? text.offset : [0, 0];
  var multiLine = base['label-text'].indexOf('\n') > -1;
  var anchors;
  if (variable && hasIcon) {
    anchors = text.variableAnchors;
  } else {
    // a variable anchor would make room for an icon, and there is none
    anchors = [variable ? 'center' : text.anchor || 'center'];
  }
  if (multiLine) {
    base = Object.assign({}, base, {'line-height': round(text.lineHeight, 3)});
  }
  return anchors.map(function(anchor) {
    var rec = Object.assign({}, base);
    var pos = LABEL_POSITIONS[anchor] || 'c';
    var xy = getAnchorOffset(anchor, offset, text.radialOffset, variable);
    rec['label-pos'] = pos;
    if (multiLine) setLabelAlign(rec, pos, text.justify);
    setMultiLineOffset(rec, pos);
    if (hasIcon || xy[0] || xy[1]) setTextOffset(rec, pos, xy, hasIcon);
    return rec;
  });
}

// The offset of text from its point, in ems, as in MapLibre: a radial offset
// replaces text-offset where it is set (with a fixed anchor, only where it
// isn't zero)
function getAnchorOffset(anchor, offset, radialOffset, variable) {
  if (radialOffset !== null && (variable || radialOffset)) {
    return getRadialOffset(anchor, radialOffset);
  }
  return variable ? getVariableOffset(anchor, offset) : offset;
}

// A radial offset is a distance from the point in the direction the anchor
// gives, along a diagonal for a corner anchor (as in MapLibre's
// fromRadialOffset())
export function getRadialOffset(anchor, r) {
  var d = r / Math.SQRT2;
  var x = 0, y = 0;
  if (anchor == 'top') y = r - BASELINE_OFFSET;
  if (anchor == 'bottom') y = BASELINE_OFFSET - r;
  if (/^top-/.test(anchor)) y = d - BASELINE_OFFSET;
  if (/^bottom-/.test(anchor)) y = BASELINE_OFFSET - d;
  if (anchor == 'left') x = r;
  if (anchor == 'right') x = -r;
  if (/-left$/.test(anchor)) x = d;
  if (/-right$/.test(anchor)) x = -d;
  return [x, y];
}

var JUSTIFY_ANCHORS = {left: 'start', center: 'middle', right: 'end'};

// text-justify lines up the lines of a label; 'auto' lines them up on the
// side of the anchor, as a label's position does. A different justification
// becomes label-align, which keeps the block of lines where it was.
function setLabelAlign(rec, pos, justify) {
  var anchor = JUSTIFY_ANCHORS[justify];
  if (anchor && anchor != getLabelPositionStyle(pos)['text-anchor']) {
    rec['label-align'] = justify;
  }
}

// Breaks text at spaces into as many lines as @maxWidth (px) requires, with
// the breaks that make the lines most even, as in MapLibre's
// determineLineBreaks(). Existing line breaks are kept.
// @measure function(text) -> width in px
export function wrapLabelText(text, maxWidth, measure) {
  if (!(maxWidth > 0)) return text;
  return text.split('\n').map(function(line) {
    return wrapLine(line, maxWidth, measure);
  }).join('\n');
}

function wrapLine(line, maxWidth, measure) {
  var words = line.trim().split(/\s+/);
  var widths, space, total, target, best, i, j, width, cost;
  if (words.length < 2 || measure(line) <= maxWidth) return line;
  widths = words.map(measure);
  space = Math.max(0, measure('x x') - 2 * measure('x'));
  total = widths.reduce(function(sum, w) { return sum + w; }, 0) + space * (words.length - 1);
  target = total / Math.ceil(total / maxWidth);
  // best[j]: the least badness of the lines before word j, and where the last
  // of them starts
  best = [{cost: 0, start: 0}];
  for (j = 1; j <= words.length; j++) {
    best[j] = null;
    width = -space;
    for (i = j - 1; i >= 0; i--) {
      width += widths[i] + space;
      cost = best[i].cost + getLineBadness(width, target, j == words.length);
      if (!best[j] || cost < best[j].cost) best[j] = {cost: cost, start: i};
    }
  }
  return getBrokenLines(words, best).join('\n');
}

// MapLibre's calculateBadness(): a last line may be short more easily than
// it may be long
function getLineBadness(width, target, isLast) {
  var raggedness = (width - target) * (width - target);
  if (!isLast) return raggedness;
  return width < target ? raggedness / 2 : raggedness * 2;
}

function getBrokenLines(words, best) {
  var lines = [];
  var j = words.length;
  while (j > 0) {
    lines.unshift(words.slice(best[j].start, j).join(' '));
    j = best[j].start;
  }
  return lines;
}

// With variable anchors, text-offset gives distances from the point, and the
// anchor gives their direction (as in MapLibre's evaluateVariableOffset())
export function getVariableOffset(anchor, offset) {
  var ox = Math.abs(offset[0]), oy = Math.abs(offset[1]);
  var x = 0, y = 0;
  if (/^top/.test(anchor)) y = oy - BASELINE_OFFSET;
  if (/^bottom/.test(anchor)) y = BASELINE_OFFSET - oy;
  if (/right$/.test(anchor)) x = -ox;
  if (/left$/.test(anchor)) x = ox;
  return [x, y];
}

// MapLibre offsets text from its point by text-offset, in ems, and no more;
// label-pos would add a gap of its own. Text centered on an icon is centered
// on the icon's middle.
function setTextOffset(rec, pos, xy, hasIcon) {
  var dy = pos == 'c' && hasIcon ? (getMeasuredCapHeight(rec) || CAP_HEIGHT) / 2 :
    parseFloat(rec.dy || getLabelPositionStyle(pos).dy);
  rec.dx = round(xy[0], 3) + 'em';
  rec.dy = round(dy + xy[1], 3) + 'em';
}

// Icons and upright text spaced along lines, such as road shields and one-way
// arrows, become point symbols. Icons aligned with the map turn with the line.
function convertLineSymbolLayer(styleLayer, dataset, spec, opts, layerIndex, labels, getText, getIcon) {
  var layout = styleLayer.layout || {};
  var get = getPropertyGetter(styleLayer, spec, opts.zoom);
  var spacing = toNumber(get('symbol-spacing'), 250);
  var center = layout['symbol-placement'] == 'line-center';
  var turnsWithLine = layout['icon-rotation-alignment'] != 'viewport';
  var groups = new Map(); // lines with the same symbol
  var lyr = {name: styleLayer.id, geometry_type: 'point', shapes: [], labels: []};
  forEachSourceFeature(styleLayer, 'polyline', dataset, spec, opts, function(shape, feature, rec) {
    var text = getText(feature);
    var icon = getIcon(feature);
    var key, group;
    if (!text && !icon) return;
    key = JSON.stringify([text && text.record, icon && icon.name, icon && icon.size, icon && icon.rotate]);
    group = groups.get(key);
    if (!group) {
      groups.set(key, group = {text: text, icon: icon, attributes: copyAttributes(rec, opts), lines: []});
    }
    shape.forEach(function(ids) {
      var path = getFramePath(ids, dataset.arcs, opts.frame);
      if (path.length > 1) group.lines.push(path);
    });
  });
  var isRepeated = getRepeatTest(spacing / 2);
  groups.forEach(function(group) {
    var icon = group.icon;
    var text = group.text ? group.text.record['label-text'] : null;
    var length = icon ? icon.width * icon.size : measureTextWidth(text, group.text.record);
    var rotated = icon && turnsWithLine;
    // merging would reverse some lines, which would turn arrows around
    var lines = rotated ? group.lines : mergeLabelLines(group.lines);
    sortLinesByLength(lines).forEach(function(o) {
      var line = o.line, lengths = o.lengths;
      getLineLabelAnchors(o.length, length, spacing, center).forEach(function(s) {
        var p = getPointAt(line, lengths, s);
        var shape, icon2;
        // as in MapLibre, only symbols with text are spaced apart
        if (text && isRepeated(text, p)) return;
        shape = [[opts.frame.bbox[0] + p[0] * opts.frame.unitsPerPixel, opts.frame.bbox[3] - p[1] * opts.frame.unitsPerPixel]];
        icon2 = rotated ? Object.assign({}, icon, {rotate: icon.rotate + getDirectionAt(line, lengths, s)}) : icon;
        addLabel(lyr, labels, getPointSymbol(shape, group.attributes, group.text, icon2), layerIndex);
      });
    });
  });
  return lyr;
}

// Labels along lines become path labels: multipoint features whose points
// are the knots of a curve that follows the line. A label with several lines
// of text becomes a path label for each line, on the same curve.
function convertLineLabelLayer(styleLayer, dataset, spec, opts, layerIndex, labels) {
  var layout = styleLayer.layout || {};
  var get = getPropertyGetter(styleLayer, spec, opts.zoom);
  var getStyle, groups, lyr, spacing, isRepeated;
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
  spacing = toNumber(get('symbol-spacing'), 250);
  isRepeated = getRepeatTest(spacing / 2);
  groups.forEach(function(group) {
    var candidates = getLineLabelCandidates(group, {
      spacing: spacing,
      isRepeated: isRepeated,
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
  sortLinesByLength(mergeLabelLines(group.lines)).forEach(function(o) {
    var line = o.line, lengths = o.lengths;
    getLineLabelAnchors(o.length, labelLength, params.spacing, params.center).forEach(function(c) {
      var path = getSubPath(line, lengths, c - labelLength / 2, c + labelLength / 2);
      if (!checkMaxAngle(path, ANGLE_WINDOW * size, params.maxAngle)) return;
      if (params.isRepeated(base['label-text'], getPointAt(line, lengths, c))) return;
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
    opacity = color.alpha * toNumber(get(prefix + 'opacity', feature), 1) *
      toNumber(get(prefix + 'layer-opacity', feature), 1);
    if (opacity <= 0) return null;
    rec = {fill: color.hex};
    setOpacity(rec, 'fill-opacity', opacity);
    if (prefix == 'fill-') setFillOutline(rec, get, feature, color, opacity / color.alpha);
    return rec;
  };
}

// MapLibre draws a 1px outline around an antialiased fill. An outline in the
// fill's own color only covers the seams between polygons, which image
// output covers itself (see applySeamStroke()), so only an outline of
// another color becomes a stroke.
function setFillOutline(rec, get, feature, fillColor, opacity) {
  var color = getColor(get('fill-outline-color', feature));
  if (!color || get('fill-antialias', feature) === false) return;
  if (color.hex == fillColor.hex && color.alpha == fillColor.alpha) return;
  rec.stroke = color.hex;
  rec['stroke-width'] = 1;
  setOpacity(rec, 'stroke-opacity', color.alpha * opacity);
}

function getLineStyler(styleLayer, spec, zoom) {
  var get = getPropertyGetter(styleLayer, spec, zoom);
  return function(feature) {
    var color = getColor(get('line-color', feature));
    var width = toNumber(get('line-width', feature), 1);
    var gap = toNumber(get('line-gap-width', feature), 0);
    var opacity, dashes, rec;
    if (!color || width <= 0 || get('line-pattern', feature)) return null;
    // *-layer-opacity applies to a layer as a whole, so it differs from a
    // feature's opacity only where features overlap
    opacity = color.alpha * toNumber(get('line-opacity', feature), 1) *
      toNumber(get('line-layer-opacity', feature), 1);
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
    // MapLibre's default cap is butt; mapshaper's depends on whether the line
    // is dashed
    rec['stroke-linecap'] = get('line-cap', feature) || 'butt';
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

// Returns a function(feature) -> {record, anchor, variableAnchors, offset,
// radialOffset, justify, lineHeight, sortKey, allowOverlap, padding}, or null
// if the feature has no label
function getLabelStyler(styleLayer, spec, zoom) {
  var layout = styleLayer.layout || {};
  var get = getPropertyGetter(styleLayer, spec, zoom);
  // MapLibre wraps only text placed at points
  var wraps = (layout['symbol-placement'] || 'point') == 'point';
  // a radial offset replaces text-offset only where it is set
  var hasRadialOffset = layout['text-radial-offset'] !== undefined;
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
    spacing = toNumber(get('text-letter-spacing', feature), 0);
    if (spacing) rec['letter-spacing'] = round(spacing, 3) + 'em';
    if (wraps) {
      rec['label-text'] = wrapLabelText(text, toNumber(get('text-max-width', feature), 10) * size, function(str) {
        return measureTextWidth(str, rec);
      });
    }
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
    return {
      record: rec,
      anchor: get('text-anchor', feature),
      variableAnchors: get('text-variable-anchor', feature),
      offset: get('text-offset', feature),
      radialOffset: hasRadialOffset ? toNumber(get('text-radial-offset', feature), 0) : null,
      justify: get('text-justify', feature) || 'center',
      lineHeight: toNumber(get('text-line-height', feature), 1.2),
      sortKey: toNumber(get('symbol-sort-key', feature), 0),
      allowOverlap: !!(get('text-allow-overlap', feature) || get('text-ignore-placement', feature)),
      padding: toNumber(get('text-padding', feature), DEFAULT_TEXT_PADDING)
    };
  };
}

// Returns a function(feature) -> {href, width, height, name, size, rotate,
// opacity, sortKey, allowOverlap, padding}, or null if the feature has no
// icon that can be drawn
function getIconStyler(styleLayer, spec, opts) {
  var layout = styleLayer.layout || {};
  var get = getPropertyGetter(styleLayer, spec, opts.zoom);
  if (!layout['icon-image'] || !opts.sprite) return function() { return null; };
  return function(feature) {
    var name = get('icon-image', feature);
    var opacity, icon;
    // the style spec evaluates an image name to a ResolvedImage
    if (name && typeof name == 'object') name = name.name;
    if (!name) return null;
    name = String(name);
    opacity = toNumber(get('icon-opacity', feature), 1);
    if (opacity <= 0) return null;
    icon = opts.sprite.getIcon(name);
    if (!icon) {
      opts.missingIcons.add(name);
      return null;
    }
    if (icon.sdf) {
      warnOnce('Icons that take their color from the style (SDF icons) are not supported yet');
      return null;
    }
    return Object.assign({}, icon, {
      name: name,
      size: toNumber(get('icon-size', feature), 1),
      rotate: toNumber(get('icon-rotate', feature), 0),
      opacity: opacity,
      sortKey: toNumber(get('symbol-sort-key', feature), 0),
      allowOverlap: !!(get('icon-allow-overlap', feature) || get('icon-ignore-placement', feature)),
      padding: getPaddingValue(get('icon-padding', feature), DEFAULT_ICON_PADDING)
    });
  };
}

// The lines of a mapshaper label go down from the first line, which is placed
// by label-pos; MapLibre places the block of lines. Moves the first line up,
// to put the block where MapLibre would.
function setMultiLineOffset(rec, pos) {
  var lines = rec['label-text'].split('\n').length;
  var shift = /^n/.test(pos) ? 1 : /^s/.test(pos) ? 0 : 0.5;
  var dy;
  if (lines < 2 || shift === 0) return;
  dy = parseFloat(getLabelPositionStyle(pos).dy) - (lines - 1) * getLineHeight(rec) * shift;
  rec.dy = round(dy, 3) + 'em';
}

// line-height is set by getTextPlacements(), in ems
function getLineHeight(rec) {
  return toNumber(rec['line-height'], DEFAULT_LINE_HEIGHT);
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
// be completed. A symbol at a point has a record for each place its text can
// go (label.records), and is placed at the first that fits.
// @allowOverlaps keep every label, whatever it overlaps: other labels or the
//   edge of the frame
export function placeLabels(labels, frame, allowOverlaps) {
  var placedBoxes = [];
  var overlapsPlaced = function(o) {
    return !o.allowOverlap && placedBoxes.some(function(b) { return boxesOverlap(o.box, b); });
  };
  var outsideFrame = function(o) {
    var box = o.box;
    if (!box) return true;
    return !allowOverlaps && (box[0] < 0 || box[1] < 0 || box[2] > frame.width || box[3] > frame.height);
  };
  labels.slice().sort(function(a, b) {
    return b.layerIndex - a.layerIndex || a.sortKey - b.sortKey || a.order - b.order;
  }).forEach(function(label) {
    (label.records || [null]).some(function(rec) {
      var boxes = rec ? getPointSymbolBoxes(label, rec, frame) : label.boxes.map(function(box) {
        return {box: box, allowOverlap: label.allowOverlap};
      });
      if (boxes.length === 0 || boxes.some(outsideFrame)) return false;
      if (!allowOverlaps && boxes.some(overlapsPlaced)) return false;
      if (label.finish && !label.finish()) return false;
      if (rec) label.features = [{shape: label.shape, record: rec}];
      label.placed = true;
      boxes.forEach(function(o) {
        if (!allowOverlaps && !o.allowOverlap) placedBoxes.push(o.box);
      });
      return true;
    });
  });
}

// Boxes of a point symbol's icon and text, in frame pixels (y down), with
// padding, as [{box, allowOverlap}]
function getPointSymbolBoxes(label, rec, frame) {
  var p = label.shape && label.shape[0];
  var boxes = [];
  var x, y;
  if (!p) return boxes;
  x = (p[0] - frame.bbox[0]) / frame.unitsPerPixel;
  y = (frame.bbox[3] - p[1]) / frame.unitsPerPixel;
  if (label.icon) {
    boxes.push({box: getIconBox(label.icon, x, y), allowOverlap: label.icon.allowOverlap});
  }
  if (rec['label-text']) {
    boxes.push({box: getTextBox(rec, x, y, label.padding), allowOverlap: label.allowOverlap});
  }
  return boxes;
}

// Box around an icon centered on x, y, turned by icon.rotate
function getIconBox(icon, x, y) {
  var w = icon.width * icon.size, h = icon.height * icon.size;
  var a = (icon.rotate || 0) * Math.PI / 180;
  var cos = Math.abs(Math.cos(a)), sin = Math.abs(Math.sin(a));
  var hw = (w * cos + h * sin) / 2 + icon.padding;
  var hh = (w * sin + h * cos) / 2 + icon.padding;
  return [x - hw, y - hh, x + hw, y + hh];
}

// Box around a label's text, at x, y
function getTextBox(rec, x, y, padding) {
  var size = rec['font-size'];
  var style = getLabelPositionStyle(rec['label-pos']);
  var lines = rec['label-text'].split('\n');
  var width = 0, dx, dy, top, bottom, left, pad;
  lines.forEach(function(line) {
    width = Math.max(width, measureTextWidth(line, rec));
  });
  dx = emToPixels(rec.dx || style.dx, size);
  dy = emToPixels(rec.dy || style.dy, size);
  top = y + dy - ASCENT * size;
  bottom = y + dy + (lines.length - 1) * getLineHeight(rec) * size + DESCENT * size;
  left = style['text-anchor'] == 'middle' ? x + dx - width / 2 :
    style['text-anchor'] == 'end' ? x + dx - width : x + dx;
  pad = padding + (rec['halo-width'] || 0);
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

// A padding property may be a number, an array or a Padding object, giving
// one to four sides; the largest is used
function getPaddingValue(val, defaultVal) {
  var values = val && val.values ? val.values : Array.isArray(val) ? val : [val];
  var max = Math.max.apply(null, values.filter(function(n) { return typeof n == 'number' && isFinite(n); }));
  return max >= 0 ? max : defaultVal;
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
