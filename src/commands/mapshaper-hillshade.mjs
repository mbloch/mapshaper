import cmd from '../mapshaper-cmd';
import { getDatasetCRS, getScaleFactorAtXY, isLatLngCRS } from '../crs/mapshaper-projections';
import { layerHasRaster, setOutputLayerName } from '../dataset/mapshaper-layer-utils';
import { getRasterValidityMask } from '../rasters/mapshaper-raster-grid';
import { rasterGridDisplaysColor } from '../rasters/mapshaper-raster-display-bands';
import { createRasterPreview, getRasterGrid, getRasterGridBandIndex, getRasterViewRecipe, rasterGridIsRotated } from '../rasters/mapshaper-raster-utils';
import {
  getDefaultHighlightRatio,
  getDefaultMaxOpacity,
  writeHillshadeRgba,
  DEFAULT_ALTITUDE,
  DEFAULT_AZIMUTH,
  DEFAULT_LIGHTING,
  DEFAULT_LOW_RELIEF,
  getAutoExaggeration,
  getFittedVerticalScale,
  getFlatGroundTone,
  getHillshadeHighlightScale,
  getHillshadeLights,
  getHillshadeMaxShade,
  getLightingSchemeNames,
  getOpaqueShadeScale,
  getShadowDiscWidth,
  getShadowLengthRatio,
  getShadowStrength,
  DEFAULT_SHADOW_SOFTENING,
  getTextureGainSlope,
  MAX_SHADOWS,
  getTextureMaxScale,
  flattenSeaElevations,
  matchRowResolution,
  raiseLowElevations
} from '../rasters/mapshaper-hillshade';
import { getRasterSeaMask } from '../rasters/mapshaper-raster-sea-mask';
import { getInlandSeaSeeds } from '../rasters/mapshaper-inland-seas';
import { runHillshadeStages } from '../rasters/mapshaper-hillshade-runner';
import { formatThresholdRange, getSmoothingSettings, parseSmoothingLevel } from '../rasters/mapshaper-terrain-smoothing-options';
import { formatVerticalUnits, getVerticalUnitMeters } from '../rasters/mapshaper-vertical-units';
import { formatColor, parseColor } from '../color/color-utils';
import { getAmbientDarkening, getHillshadeBasePosition, getHillshadeColorRamp, getHillshadeRampColorAt, getHillshadeRampColors } from '../rasters/mapshaper-raster-color';
import { oklabToRgb, rgbToOklab } from '../color/oklab';
import { runningInBrowser } from '../mapshaper-env';
import { message, stop, useVerbose, verbose, warnOnce } from '../utils/mapshaper-logging';
var METERS_PER_DEGREE = 6371008.8 * Math.PI / 180;
var DEFAULT_AMBIENT = 0.5;
var DEFAULT_TEXTURE_DETAIL = 0.6;
// eases the darkest drainages, which made dark bands at the foot of valley
// walls (see applyTextureTones())
var DEFAULT_TEXTURE_CURVE = 0.6;

// Returns a new layer; -hillshade replaces the target unless + is used
// @resume optional function to call after each wait for workers
//   (job.resumeCommand())
cmd.hillshade = async function(lyr, dataset, opts, resume) {
  var terrain = readHillshadeTerrain(lyr, dataset, opts);
  var shading = getHillshadeShading(opts, terrain);
  var cells = terrain.cells, source = terrain.source;
  var result, out;
  if (!(opts.exaggeration > 0)) {
    message('Exaggeration:', formatExaggeration(shading.settings.exaggeration) + ' (automatic)');
  }
  verbose('Settings:', formatHillshadeSettings(shading.params));
  if (!cells.unknown) {
    verbose('Ground pixel size:', formatPixelSize(cells.median));
    if (source.verticalUnits) {
      verbose('Elevation units:', formatVerticalUnits(source.verticalUnits));
    }
  }
  result = await runHillshadeStages(terrain.grid,
    getSmoothingSettings(shading.smoothing, {}, cells.median, terrain.minElevation),
    shading.settings, {workers: opts.workers, resume: resume, thresholds: !!useVerbose()});
  if (result.workers > 0) {
    verbose('Workers:', result.workers);
  }
  if (result.thresholds) {
    verbose('FPS thresholds:', formatThresholdRange(result.thresholds, terrain.grid.valid));
  }
  out = {
    raster_type: 'grid',
    raster: getHillshadeRaster(lyr.raster, source,
      writeHillshadeRgba(result.tones, terrain.grid.valid, shading.style, shading.colors,
        shading.params.sea == 'remove' ? terrain.grid.sea : null), shading.params)
  };
  setOutputLayerName(out, lyr, 'hillshade', opts);
  return [out];
};

// Reads the elevations that -hillshade shades (in meters, raised to
// min-elevation= if given, or with the sea flattened by sea=), with the
// options that affect them: band=, min-elevation= and sea=. Checks the other
// options too.
// Returns {source, band, crs, grid, cells, minElevation}: source is the
//   raster's grid, and grid the input of the stages of
//   mapshaper-hillshade-stages.mjs
export function readHillshadeTerrain(lyr, dataset, opts) {
  var source, band, cells, valid, unitMeters, elev, terrain, minElevation = null;
  if (!layerHasRaster(lyr)) {
    stop('Command requires a raster layer');
  }
  source = getRasterGrid(lyr.raster);
  validateHillshadeGrid(source, opts);
  band = getRasterGridBandIndex(source, opts.band);
  cells = getHillshadeCellSizes(source, getDatasetCRS(dataset));
  valid = getRasterValidityMask(source);
  unitMeters = getElevationScale(lyr, source, band, valid, cells,
    'its relief was scaled to a typical steepness', 'To adjust it, use exaggeration=. To shade it to scale');
  elev = readElevationBand(source, band, unitMeters);
  matchRowResolution(elev, valid, source.width, source.height, cells.widths, cells.heights);
  if (opts.min_elevation != null) {
    // min-elevation= is in the raster's own units, like the values -info shows
    minElevation = opts.min_elevation * unitMeters;
    raiseLowElevations(elev, valid, minElevation);
  }
  terrain = makeHillshadeTerrain(source, band, getDatasetCRS(dataset) || null, cells, elev, valid, minElevation);
  return getSeaOption(opts) == 'shade' ? terrain : flattenHillshadeSea(terrain);
}

// The terrain of readHillshadeTerrain() with min-elevation= applied, from the
// terrain without it, for the hillshade panel. @minElevation is in meters.
export function raiseHillshadeTerrain(terrain, minElevation) {
  var elev = terrain.grid.elev.slice();
  raiseLowElevations(elev, terrain.grid.valid, minElevation);
  return makeHillshadeTerrain(terrain.source, terrain.band, terrain.crs, terrain.cells, elev,
    terrain.grid.valid, minElevation);
}

// The terrain of readHillshadeTerrain() with sea=flatten (or remove) applied,
// from the terrain without it: the sea of the tints (see getRasterSeaMask()),
// which keeps basins below sea level that open water doesn't reach as land,
// flattened (see flattenSeaElevations()). grid.sea is the mask of the sea.
export function flattenHillshadeSea(terrain) {
  var sea = getHillshadeSeaMask(terrain);
  var elev = terrain.grid.elev.slice();
  var out;
  flattenSeaElevations(elev, sea, terrain.source.width);
  out = makeHillshadeTerrain(terrain.source, terrain.band, terrain.crs, terrain.cells, elev,
    terrain.grid.valid, null);
  out.grid.sea = sea;
  return out;
}

// Whether the terrain has any sea for sea= to flatten or remove
export function hillshadeTerrainHasSea(terrain) {
  return getHillshadeSeaMask(terrain).indexOf(1) > -1;
}

function getHillshadeSeaMask(terrain) {
  return getRasterSeaMask(terrain.source, terrain.band, getInlandSeaSeeds(terrain.crs));
}

function makeHillshadeTerrain(source, band, crs, cells, elev, valid, minElevation) {
  return {
    source: source,
    band: band,
    crs: crs,
    cells: cells,
    minElevation: minElevation,
    grid: {
      elev: elev,
      valid: valid,
      width: source.width,
      height: source.height,
      cellWidths: cells.widths,
      cellHeights: cells.heights
    }
  };
}

// How altitude= changes the tones, away from DEFAULT_ALTITUDE. An opaque
// hillshade keeps the highlights the same size, and flat ground's color
// follows the light (see getOpaqueShadeScale()); a transparent one keeps flat
// ground clear, so its highlights can't cover more slopes than those brighter
// than flat ground: it dims the highlights of a high light (see
// getHillshadeHighlightScale()), and draws those of a low light as at
// DEFAULT_ALTITUDE, on the slopes nearest the light (see highlightMaxShade in
// getHillshadeTones()).
// @refMaxShade getHillshadeMaxShade() of the lights at DEFAULT_ALTITUDE, or
//   null at DEFAULT_ALTITUDE
function setAltitudeToneOpts(toneOpts, style, refMaxShade) {
  if (!refMaxShade) return;
  if (style == 'opaque') {
    toneOpts.shadeScale = getOpaqueShadeScale(toneOpts.maxShade, refMaxShade);
    toneOpts.maxShade = refMaxShade;
  } else {
    toneOpts.highlightScale = getHillshadeHighlightScale(toneOpts.maxShade, refMaxShade);
    if (toneOpts.maxShade > refMaxShade) toneOpts.highlightMaxShade = refMaxShade;
  }
}

// The settings of -hillshade, apart from those of readHillshadeTerrain()
// @terrain from readHillshadeTerrain()
// Returns {style, smoothing, colors, settings, params}: smoothing is the
//   smoothing level, colors the colors of writeHillshadeRgba(), settings those
//   of shadeTerrain() and params those recorded in the hillshade's derivation
export function getHillshadeShading(opts, terrain) {
  var style = getHillshadeStyle(opts);
  var smoothing = opts.smoothing == null ? 0 : parseSmoothingLevel(opts.smoothing, 'smoothing=', 0);
  var setup = getHillshadeToneSetup(opts, style);
  var ambient = setup.ambient, toneOpts = setup.toneOpts;
  var lowRelief = opts.low_relief >= 0 ? opts.low_relief : DEFAULT_LOW_RELIEF;
  var autoExaggeration = getAutoExaggeration(terrain.cells.median);
  var stops = null, colors, flat, exaggeration, params;
  colors = {
    shadow: readToneColor(opts.shadow_color, 'shadow-color'),
    highlight: readToneColor(opts.highlight_color, 'highlight-color'),
    ramp: null
  };
  if (style == 'opaque') {
    flat = readToneColor(opts.base_color, 'base-color');
    stops = getHillshadeRampColors(colors.shadow,
      flat ? findRampBaseColor(flat, colors.shadow, colors.highlight, setup) : null, colors.highlight, ambient);
    colors.ramp = getHillshadeColorRamp(stops);
    toneOpts.basePosition = getHillshadeBasePosition(stops);
  }
  exaggeration = opts.exaggeration > 0 ? opts.exaggeration : autoExaggeration;
  params = Object.assign({opaque: style == 'opaque', azimuth: setup.azimuth, altitude: setup.altitude,
    lighting: setup.lighting, exaggeration: exaggeration,
    max_opacity: stops ? null : toneOpts.maxOpacity,
    highlights: stops ? null : toneOpts.highlightRatio,
    // the opaque style's colors as used, including derived ones; base_color
    // is flat ground's (which -blend reads as no change), ramp_base_color the
    // ramp's (see findRampBaseColor())
    shadow_color: stops ? opts.shadow_color || formatColor(stops.shadow) : opts.shadow_color || null,
    highlight_color: stops ? opts.highlight_color || formatColor(stops.highlight) : opts.highlight_color || null,
    base_color: stops ? opts.base_color || formatColor(getFlatGroundColor(stops, setup)) : null,
    ramp_base_color: stops ? formatColor(stops.base) : null,
    min_elevation: opts.min_elevation != null ? opts.min_elevation : null,
    // -blend makes the transparent pixels of a hillshade with sea=remove
    // transparent
    sea: getSeaOption(opts) != 'shade' ? opts.sea : null,
    smoothing: smoothing,
    light_adjust: opts.light_adjust || 0, high_relief: ambient, low_relief: lowRelief,
    texture: opts.texture || 0,
    texture_detail: opts.texture > 0 ? opts.texture_detail || DEFAULT_TEXTURE_DETAIL : null,
    texture_highlights: opts.texture > 0 ? opts.texture_highlights || 0 : null,
    texture_curve: opts.texture > 0 ? opts.texture_curve || DEFAULT_TEXTURE_CURVE : null,
    shadows: opts.shadows || 0,
    shadow_strength: opts.shadows > 0 ? (opts.shadow_strength >= 0 ? opts.shadow_strength : getShadowStrength(ambient)) : null,
    shadow_softening: opts.shadows > 0 ? (opts.shadow_softening >= 0 ? opts.shadow_softening : DEFAULT_SHADOW_SOFTENING) : null,
    aerial: opts.aerial || 0,
    band: opts.band || null});
  return {
    style: style,
    smoothing: smoothing,
    colors: colors,
    params: params,
    settings: {
      lights: setup.lights,
      azimuth: setup.azimuth,
      exaggeration: exaggeration,
      lowRelief: lowRelief,
      lightAdjust: opts.light_adjust || 0,
      ambient: ambient,
      aerial: opts.aerial || 0,
      texture: opts.texture || 0,
      textureDetail: params.texture_detail,
      textureHighlights: params.texture_highlights,
      textureCurve: params.texture_curve,
      textureMaxScale: opts.texture > 0 ? getTextureMaxScale(terrain.grid.width, terrain.grid.height) : null,
      textureGainSlope: opts.texture > 0 ? getTextureGainSlope(autoExaggeration) : null,
      shadows: params.shadows,
      shadowLength: params.shadows > 0 ? getShadowLengthRatio(params.shadows, setup.altitude) : null,
      shadowDiscWidth: params.shadows > 0 ? getShadowDiscWidth(params.shadows * exaggeration / autoExaggeration,
        params.shadow_softening) : null,
      shadowStrength: params.shadow_strength,
      minElevation: terrain.minElevation,
      style: style,
      toneOpts: toneOpts
    }
  };
}

// The lights and tones of -hillshade's options, apart from the colors
// Returns {altitude, ambient, azimuth, lighting, lights, toneOpts}: toneOpts
//   (see getHillshadeTones()) without basePosition, which depends on the colors
function getHillshadeToneSetup(opts, style) {
  var altitude = opts.altitude >= 0 ? opts.altitude : DEFAULT_ALTITUDE;
  var ambient = opts.high_relief >= 0 ? opts.high_relief : DEFAULT_AMBIENT;
  var azimuth = opts.azimuth == null ? DEFAULT_AZIMUTH : opts.azimuth;
  var lighting = opts.lighting || DEFAULT_LIGHTING;
  var lights, toneOpts;
  if (altitude > 90) stop('altitude= should be from 0 to 90 degrees');
  lights = getHillshadeLights(azimuth, altitude, lighting);
  if (!lights) {
    stop('lighting= should be one of: ' + getLightingSchemeNames().join(', '));
  }
  toneOpts = {
    // rounded, so that the printed settings reproduce it
    maxOpacity: opts.max_opacity >= 0 ? opts.max_opacity :
      Math.min(1, Math.round(getDefaultMaxOpacity(style) * (1 + getAmbientDarkening(ambient)) * 100) / 100),
    highlightRatio: opts.highlights >= 0 ? opts.highlights : getDefaultHighlightRatio(),
    maxShade: getHillshadeMaxShade(lights)
  };
  setAltitudeToneOpts(toneOpts, style, altitude == DEFAULT_ALTITUDE ? null :
    getHillshadeMaxShade(getHillshadeLights(azimuth, DEFAULT_ALTITUDE, lighting)));
  return {altitude: altitude, ambient: ambient, azimuth: azimuth, lighting: lighting,
    lights: lights, toneOpts: toneOpts};
}

// The color of flat open ground in an opaque hillshade
// @stops from getHillshadeRampColors()
// @setup from getHillshadeToneSetup()
function getFlatGroundColor(stops, setup) {
  var toneOpts = Object.assign({}, setup.toneOpts, {basePosition: getHillshadeBasePosition(stops)});
  return getHillshadeRampColorAt(stops, getFlatGroundTone(toneOpts));
}

var rampBaseCache = {key: null, value: null};

// base-color= is the color of flat open ground under the light of the other
// options, which is the ramp's base color (see getHillshadeRampColors()) only
// where flat ground's tone is 0, as at DEFAULT_ALTITUDE. Elsewhere this finds
// the base color that gives flat ground @flat, by Newton's method in OKLab,
// with the response of flat ground to the base color measured by a probe
// along each axis. The ramp's colors are whole RGB values, so it stops within
// rounding of @flat, or at the nearest color the ramp can give flat ground: a
// light enough color would need a base lighter than white, and the ramp's
// hues run the short way around from the shadow color to the base color.
// There the Newton steps run into the edge of the gamut, where clamping turns
// them, so they can stop at a corner (e.g. #ffff00 where #ffffff is nearer),
// and a search along the RGB axes finishes.
// @flat {r, g, b}; @shadow, @highlight {r, g, b} or null
// @setup from getHillshadeToneSetup()
// Returns {r, g, b}
function findRampBaseColor(flat, shadow, highlight, setup) {
  var key = JSON.stringify([flat, shadow, highlight, setup.lights, setup.ambient, setup.toneOpts]);
  var target = toLabArray(rgbToOklab(flat));
  var base = toByteRgb(flat);
  var y = getFlat(base), best = {rgb: base, d: getDistance(y)};
  var i, k, lab, moves, responses, step, next, ny, nd;
  if (rampBaseCache.key == key) return rampBaseCache.value;
  for (i = 0; i < 12 && best.d > 1e-6; i++) {
    lab = toLabArray(rgbToOklab(base));
    moves = [];
    responses = [];
    for (k = 0; k < 3; k++) {
      addProbe(lab, k);
    }
    step = solveLinear3(moves, responses, subtractArrays(target, y));
    if (!step) break;
    // halved while it overshoots
    for (k = 0, next = null; k < 4; k++) {
      next = labArrayToByteRgb(lab.map(function(v, j) { return v + step[j]; }));
      ny = getFlat(next);
      nd = getDistance(ny);
      if (nd < best.d) break;
      step = step.map(function(v) { return v / 2; });
      next = null;
    }
    if (!next) break;
    base = next;
    y = ny;
    best = {rgb: base, d: nd};
  }
  // farther than a level or so of rounding
  if (best.d > 0.004) best = searchRgb(best);
  rampBaseCache = {key: key, value: best.rgb};
  return best.rgb;

  function searchRgb(start) {
    var channels = ['r', 'g', 'b'];
    var cur = start, size, moved, c, dir, rgb, d;
    for (size = 64; size >= 1; size /= 2) {
      do {
        moved = false;
        for (c = 0; c < 3; c++) {
          for (dir = -1; dir <= 1; dir += 2) {
            rgb = Object.assign({}, cur.rgb);
            rgb[channels[c]] = Math.max(0, Math.min(255, rgb[channels[c]] + dir * size));
            if (rgb[channels[c]] == cur.rgb[channels[c]]) continue;
            d = getDistance(getFlat(rgb));
            if (d < cur.d) {
              cur = {rgb: rgb, d: d};
              moved = true;
            }
          }
        }
      } while (moved);
    }
    return cur;
  }

  function getFlat(rgb) {
    return toLabArray(rgbToOklab(getFlatGroundColor(getHillshadeRampColors(shadow, rgb, highlight,
      setup.ambient), setup)));
  }

  function getDistance(labArr) {
    var e = subtractArrays(target, labArr);
    return Math.sqrt(e[0] * e[0] + e[1] * e[1] + e[2] * e[2]);
  }

  // a move of the base color along axis @k (away from the edge of the gamut,
  // if it stops one way), and the move of flat ground it makes
  function addProbe(lab, k) {
    var dir, p, move;
    for (dir = 1; dir >= -1; dir -= 2) {
      p = lab.slice();
      p[k] += dir * 0.02;
      move = subtractArrays(toLabArray(rgbToOklab(labArrayToByteRgb(p))), lab);
      if (Math.abs(move[k]) > 0.008) {
        moves.push(move);
        responses.push(subtractArrays(getFlat(labArrayToByteRgb(p)), y));
        return;
      }
    }
    moves.push([0, 0, 0]);
    responses.push([0, 0, 0]);
  }
}

// The move of the base color that moves flat ground by @target, if the
// responses to @moves (three moves and three responses, each [l, a, b]) are
// linear: the combination of the moves whose responses add up to @target
function solveLinear3(moves, responses, target) {
  var c = solveCramer(responses, target);
  if (!c) return null;
  return [0, 1, 2].map(function(j) {
    return c[0] * moves[0][j] + c[1] * moves[1][j] + c[2] * moves[2][j];
  });
}

// Solves c0 * @cols[0] + c1 * @cols[1] + c2 * @cols[2] = @v
function solveCramer(cols, v) {
  var d = det3(cols[0], cols[1], cols[2]);
  if (!(Math.abs(d) > 1e-12)) return null;
  return [det3(v, cols[1], cols[2]) / d, det3(cols[0], v, cols[2]) / d, det3(cols[0], cols[1], v) / d];
}

function det3(a, b, c) {
  return a[0] * (b[1] * c[2] - b[2] * c[1]) - b[0] * (a[1] * c[2] - a[2] * c[1]) +
    c[0] * (a[1] * b[2] - a[2] * b[1]);
}

function subtractArrays(p, q) {
  return [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
}

function toLabArray(lab) {
  return [lab.l, lab.a, lab.b];
}

function toByteRgb(o) {
  var round = function(v) { return Math.max(0, Math.min(255, Math.round(v))); };
  return {r: round(o.r), g: round(o.g), b: round(o.b)};
}

function labArrayToByteRgb(arr) {
  return toByteRgb(oklabToRgb({l: arr[0], a: arr[1], b: arr[2]}));
}

// For the hillshade panel, which shows the colors of an opaque hillshade
// under its light: the color of flat open ground, and the ramp's shadow and
// highlight colors
// @opts -hillshade options; the colors are given separately
// @base the ramp's base color, @shadow, @highlight: hex or null (see
//   getHillshadeRampColors())
// Returns {base_color, shadow_color, highlight_color}, as hex
export function getOpaqueHillshadeColors(opts, base, shadow, highlight) {
  var setup = getHillshadeToneSetup(opts, 'opaque');
  var stops = getHillshadeRampColors(readHexColor(shadow), readHexColor(base), readHexColor(highlight),
    setup.ambient);
  return {
    base_color: formatColor(getFlatGroundColor(stops, setup)),
    shadow_color: formatColor(stops.shadow),
    highlight_color: formatColor(stops.highlight)
  };
}

// The ramp's base color that gives flat open ground the color @flat under the
// light of @opts (see findRampBaseColor()); colors are hex
export function findHillshadeRampBase(opts, flat, shadow, highlight) {
  return formatColor(findRampBaseColor(parseColor(flat), readHexColor(shadow), readHexColor(highlight),
    getHillshadeToneSetup(opts, 'opaque')));
}

function readHexColor(hex) {
  return hex ? parseColor(hex) : null;
}

// derivation entries that aren't options
var UNFORMATTED_PARAMS = ['type', 'sourceId', 'ramp_base_color'];

// Formats the settings recorded in a hillshade's derivation as command
// options, so they can be pasted into a command
export function formatHillshadeSettings(params) {
  return Object.keys(params).filter(function(key) {
    var val = params[key];
    return val !== null && val !== false && UNFORMATTED_PARAMS.indexOf(key) == -1;
  }).map(function(key) {
    var name = key.replace(/_/g, '-');
    var val = params[key];
    if (val === true) return name;
    return name + '=' + (typeof val == 'number' ? +val.toFixed(3) : val);
  }).join(' ');
}

// e.g. 3.0, 2.75
function formatExaggeration(val) {
  return val % 1 === 0 ? val.toFixed(1) : String(val);
}

function formatPixelSize(meters) {
  return meters >= 100 ? Math.round(meters) + ' m' : +meters.toFixed(1) + ' m';
}

// A raster that can be shaded as terrain (the GUI offers its hillshade panel
// for these)
export function rasterCanBeHillshaded(raster) {
  var grid = raster && getRasterGrid(raster);
  if (!grid || !grid.samples || !grid.bbox || rasterGridIsRotated(grid)) return false;
  return rasterMayBeTerrain(raster, grid);
}

// A raster imported without interpretation= is an 'image', which includes a
// DEM, so only an image displayed in color is ruled out
export function rasterMayBeTerrain(raster, grid) {
  return raster.interpretation != 'categorical' &&
    !(raster.interpretation == 'image' && rasterGridDisplaysColor(grid));
}

function validateHillshadeGrid(grid, opts) {
  if (!grid || !grid.samples || !grid.bbox) {
    stop('Raster layer is missing the data needed for hillshading');
  }
  if (rasterGridIsRotated(grid)) {
    stop('Hillshading does not support rotated or skewed rasters');
  }
  if (opts.max_opacity != null && !(opts.max_opacity >= 0 && opts.max_opacity <= 1)) {
    stop('max-opacity= should be from 0 to 1');
  }
  if (opts.highlights != null && !(opts.highlights >= 0)) {
    stop('highlights= should be 0 or more');
  }
  if (opts.light_adjust != null && !(opts.light_adjust >= 0 && opts.light_adjust <= 60)) {
    stop('light-adjust= should be from 0 to 60 degrees');
  }
  if (opts.texture_detail != null && !(opts.texture_detail > 0 && opts.texture_detail <= 2)) {
    stop('texture-detail= should be from 0 to 2');
  }
  if (opts.texture_highlights != null && !(opts.texture_highlights >= 0)) {
    stop('texture-highlights= should be 0 or more');
  }
  if (opts.texture_curve != null && !(opts.texture_curve > 0 && opts.texture_curve <= 2)) {
    stop('texture-curve= should be above 0, up to 2');
  }
  if ((opts.texture_detail != null || opts.texture_highlights != null || opts.texture_curve != null) &&
      !(opts.texture > 0)) {
    stop('texture-detail=, texture-highlights= and texture-curve= require texture=');
  }
  if (opts.shadow_strength != null && !(opts.shadow_strength >= 0 && opts.shadow_strength <= 1)) {
    stop('shadow-strength= should be from 0 to 1');
  }
  if (opts.shadow_strength != null && !(opts.shadows > 0)) {
    stop('shadow-strength= requires shadows=');
  }
  if (opts.shadow_softening != null && !(opts.shadow_softening >= 0 && opts.shadow_softening <= 1)) {
    stop('shadow-softening= should be from 0 to 1');
  }
  if (opts.shadow_softening != null && !(opts.shadows > 0)) {
    stop('shadow-softening= requires shadows=');
  }
  if (opts.workers != null && !(opts.workers >= 0 && opts.workers <= 64)) {
    stop('workers= should be from 0 to 64');
  }
  ['high_relief', 'low_relief', 'aerial', 'texture'].forEach(function(name) {
    if (opts[name] != null && !(opts[name] >= 0 && opts[name] <= 1)) {
      stop(name.replace('_', '-') + '= should be from 0 to 1');
    }
  });
  if (opts.shadows != null && !(opts.shadows >= 0 && opts.shadows <= MAX_SHADOWS)) {
    stop('shadows= should be from 0 to ' + MAX_SHADOWS);
  }
  if (opts.sea != null && SEA_OPTIONS.indexOf(opts.sea) == -1) {
    stop('sea= should be one of: ' + SEA_OPTIONS.join(', '));
  }
  if (getSeaOption(opts) != 'shade' && opts.min_elevation != null) {
    stop('Use sea= or min-elevation=, not both');
  }
  // a transparent hillshade's flat ground is transparent too, so -blend
  // couldn't tell the sea from it
  if (opts.sea == 'remove' && getHillshadeStyle(opts) != 'opaque') {
    stop('sea=remove is for opaque hillshades (use opaque or base-color=)');
  }
}

var SEA_OPTIONS = ['shade', 'flatten', 'remove'];

function getSeaOption(opts) {
  return opts.sea || 'shade';
}

// Returns 'opaque' or 'shadow' (the default); base-color= implies opaque
function getHillshadeStyle(opts) {
  var style = opts.opaque || opts.base_color ? 'opaque' : 'shadow';
  if (style == 'opaque' && (opts.max_opacity != null || opts.highlights != null)) {
    stop('max-opacity= and highlights= are for transparent hillshades. With opaque, use shadow-color=, base-color= and highlight-color=');
  }
  return style;
}

function readToneColor(str, optionName) {
  var color;
  if (!str) return null;
  color = parseColor(str);
  if (!color) stop('Unsupported ' + optionName + '=', str);
  return color;
}

// Returns elevations in meters
// @metersPerUnit: the length of the raster's vertical unit in meters
export function readElevationBand(grid, band, metersPerUnit) {
  var n = grid.width * grid.height;
  var out = new Float32Array(n);
  for (var i = 0, j = band; i < n; i++, j += grid.bands) {
    out[i] = grid.samples[j] * metersPerUnit;
  }
  return out;
}

// Meters per unit of the raster's values. In pixel coordinates, the ratio of
// a DEM's values to its pixel size is unknown, whatever units the values are
// in, so the ratio is fitted instead, with a message.
// @what, @advice parts of the message, e.g. 'its relief was scaled to a
//   typical steepness', 'To shade it to scale'
// @cells from getHillshadeCellSizes()
export function getElevationScale(lyr, grid, band, valid, cells, what, advice) {
  var scale;
  if (!cells.unknown) return getElevationUnitMeters(grid);
  // pixels are taken to be 1 m across
  scale = getFittedVerticalScale(readElevationBand(grid, band, 1), valid, grid.width, grid.height,
    cells.widths, cells.heights);
  message((lyr.name || 'This raster') + ' has no ground scale (it is in pixel' +
    ' coordinates), so ' + what + ' (vertical scale ' + +scale.toPrecision(3) + '). ' +
    advice + ', import it with pixel-size= (and vertical-units=, if not meters).');
  return scale;
}

// Meters per vertical unit of the raster. A raster in unknown units is taken
// to be in meters, as most DEMs are.
function getElevationUnitMeters(grid) {
  var units = grid.verticalUnits;
  var meters = getVerticalUnitMeters(units);
  if (units && !meters) {
    warnOnce('Unknown elevation units (' + units + '); assuming meters');
  }
  return meters || 1;
}

// Ground size of a pixel in meters, for each row: the size in map units,
// converted to meters and corrected by the projection's scale factors along x
// and y at the center of the row, which differ in non-conformal projections.
// Shear away from the central meridian isn't corrected.
// A size given with pixel-size= at import takes the place of a CRS.
// Returns {widths, heights, median, unknown}; unknown is true for a raster in
// pixel coordinates, whose sizes are in pixels.
export function getHillshadeCellSizes(grid, crs) {
  var h = grid.height;
  var bbox = grid.bbox;
  var unitsX = (bbox[2] - bbox[0]) / grid.width;
  var unitsY = (bbox[3] - bbox[1]) / h;
  var widths = new Float64Array(h);
  var heights = new Float64Array(h);
  var centerX = (bbox[0] + bbox[2]) / 2;
  var unitMeters = grid.horizontalUnitMeters > 0 ? grid.horizontalUnitMeters : null;
  var unknown = !crs && !unitMeters && !!grid.pixelCoordinates;
  var y, rowY, k, lastK, ky, lastKy, kx;
  if (!crs && !unitMeters && !unknown) {
    warnOnce('The raster\'s coordinate system is unknown; assuming that its coordinates are in meters');
  }
  for (y = 0; y < h; y++) {
    rowY = bbox[3] - (y + 0.5) * unitsY;
    if (unitMeters) {
      widths[y] = unitsX * unitMeters;
      heights[y] = unitsY * unitMeters;
    } else if (!crs) {
      widths[y] = unitsX;
      heights[y] = unitsY;
    } else if (isLatLngCRS(crs)) {
      kx = Math.cos(Math.max(-89.9, Math.min(89.9, rowY)) * Math.PI / 180);
      widths[y] = unitsX * METERS_PER_DEGREE * kx;
      heights[y] = unitsY * METERS_PER_DEGREE;
    } else {
      k = getScaleFactorAtXY(centerX, rowY, crs);
      if (!(k > 0 && isFinite(k))) k = lastK || 1;
      lastK = k;
      ky = getScaleFactorAtXY(centerX, rowY, crs, true);
      if (!(ky > 0 && isFinite(ky))) ky = lastKy || NaN;
      lastKy = ky;
      widths[y] = unitsX * crs.to_meter / k;
      heights[y] = unitsY * crs.to_meter / ky;
    }
  }
  // rows beyond the edge of a projection (e.g. past a pole line) before the
  // first row with a scale factor along y take that row's height
  for (y = 0; y < h && !(heights[y] > 0); y++);
  heights.fill(y < h ? heights[y] : unitsY * (crs ? crs.to_meter || 1 : 1), 0, y);
  return {widths: widths, heights: heights, median: getMedian(widths), unknown: unknown};
}

function getMedian(arr) {
  var sorted = Array.from(arr).sort(function(a, b) { return a - b; });
  return sorted[Math.floor(sorted.length / 2)];
}

function getHillshadeRaster(src, grid, samples, params) {
  var raster = {
    sourceId: src.sourceId,
    interpretation: 'image',
    grid: {
      width: grid.width,
      height: grid.height,
      bands: 4,
      pixelType: 'uint8',
      samples: samples,
      sampleBands: [0, 1, 2, 3],
      nodata: null,
      bbox: grid.bbox.concat(),
      transform: grid.transform ? grid.transform.concat() : null
    },
    derivation: Object.assign({type: 'hillshade', sourceId: src.sourceId}, params),
    view: {recipe: {type: 'rgb', bands: [0, 1, 2, 3], scaling: 'none'}}
  };
  raster.view.recipe = getRasterViewRecipe(raster.grid, raster.view.recipe, {});
  if (runningInBrowser()) {
    raster.view.preview = createRasterPreview(raster, {});
  }
  return raster;
}
