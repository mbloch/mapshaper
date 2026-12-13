import { getAutoExaggeration } from './mapshaper-hillshade';
import { stop } from '../utils/mapshaper-logging';

// Smoothing levels of -smooth-terrain and -hillshade smoothing=, and the FPS
// options of -smooth-terrain that override them.

// Smoothing levels 1-3 use feature-preserving smoothing (FPS). Each uses
// dynamic smoothing: the FPS threshold rises from DEFAULT_FPS_MIN_THRESHOLD in
// flat terrain to the preset's threshold on steep slopes, by slopeFactor
// degrees per degree of mean slope. More passes don't generalize much more:
// beyond three or four, FPS facets slopes instead of removing small
// landforms. preBlur is the radius in pixels (as in -blur) of a blur before
// FPS, which removes small detail that FPS would otherwise turn into facets.
var FPS_PRESETS = {
  1: {rounds: 1, threshold: 10, radius: 3, levels: 1, slopeFactor: 0.6},
  2: {rounds: 2, threshold: 15, radius: 5, levels: 1, slopeFactor: 1},
  3: {rounds: 2, threshold: 20, radius: 7, levels: 1, slopeFactor: 1.3, preBlur: 2.5}
};
// Levels 3-7 generalize more (see mapshaper-terrain-generalize.mjs). Level 3
// is FPS level 3's result, with half of the detail it removed combed (see
// mapshaper-terrain-combing.mjs) and added back, which restores the ribs and
// gullies of its planar slopes. Levels 4-7 sieve steep terrain: they remove
// the peaks and pits of its detail below a volume, then comb at @scale; and
// they comb gentle terrain at @blend, a larger scale. Each volume makes slopes
// depart from the input's as much as combing at @blend does (RMS, on
// zermatt.tif).
var COMB_PRESETS = {
  3: {method: 'texture', scale: 0.25, fpsLevel: 3, detail: 0.5},
  4: {method: 'sieve', scale: 0.25, volume: 2400, blend: 0.35},
  5: {method: 'sieve', scale: 0.35, volume: 1400, blend: 0.5},
  6: {method: 'sieve', scale: 0.5, volume: 3000, blend: 0.7},
  7: {method: 'sieve', scale: 0.7, volume: 1700, blend: 1}
};
var MAX_LEVEL = 7;
// default level of -smooth-terrain; -hillshade doesn't smooth unless
// smoothing= is given
export var DEFAULT_SMOOTHING = 1;
// the full-resolution pass of two-level smoothing (fps-levels=2)
var FPS_REFINEMENT = {rounds: 1, threshold: 20, radius: 4};
// dynamic smoothing
var DEFAULT_FPS_MIN_THRESHOLD = 1;
var DEFAULT_FPS_SLOPE_FACTOR = 1;
var DEFAULT_FPS_SLOPE_RADIUS = 10;
var DEFAULT_FPS_BLEND = [5, 15];
// spread-based dynamic smoothing (fps-spread=)
var DEFAULT_FPS_SPREAD_RADIUS = 3;

// @str a level from 0 (off) to MAX_LEVEL, or off; @min the lowest level allowed
// Returns a number, or the default level if @str is null
export function parseSmoothingLevel(str, optionName, min) {
  var s = str == null ? String(DEFAULT_SMOOTHING) : String(str).toLowerCase();
  var level = s == 'off' && min === 0 ? 0 : /^\d$/.test(s) ? Number(s) : -1;
  if (!(level >= min && level <= MAX_LEVEL)) {
    stop(optionName + ' should be a level from ' + (min === 0 ? '0 (off)' : min) + ' to ' + MAX_LEVEL);
  }
  return level;
}

// Level 3's FPS options apply to the FPS level it starts from
function hasFpsOptions(level) {
  return Object.hasOwn(FPS_PRESETS, level);
}

// Settings for smoothTerrain(), or null for no smoothing
// Smoothing uses the automatic exaggeration even when -hillshade
// exaggeration= is given, so that exaggeration= styles the shading without
// changing how much detail smoothing keeps (FPS thresholds are angles on the
// exaggerated surface).
// @opts FPS options of -smooth-terrain, or {}
// @metersPerPixel median ground size of a pixel
// @minElevation: min-elevation= in meters, or null
// Levels 3-7 have comb: {method, scale, ...options of the method}, and fps:
// null; comb.fps is the FPS that level 3 starts from
export function getSmoothingSettings(level, opts, metersPerPixel, minElevation) {
  var comb = Object.hasOwn(COMB_PRESETS, level) ? Object.assign({}, COMB_PRESETS[level]) : null;
  if (level === 0) return null;
  if (comb && comb.fpsLevel) comb.fps = getFpsOptions(comb.fpsLevel, opts);
  return {
    fps: comb ? null : getFpsOptions(level, opts),
    comb: comb,
    refinement: FPS_REFINEMENT,
    exaggeration: getAutoExaggeration(metersPerPixel),
    minElevation: minElevation
  };
}

// The settings used, as recorded in the derivation of the output of
// -smooth-terrain (see formatSmoothingSettings()); levels 4-7 have no options
// besides the level
export function getSmoothingParams(level, opts) {
  var fps, dynamic;
  if (!hasFpsOptions(level)) return {level: level};
  fps = getFpsOptions(level, opts);
  dynamic = fps.minThreshold > 0;
  return {
    level: level,
    fps_levels: fps.levels,
    fps_pre_blur: opts.fps_pre_blur != null || FPS_PRESETS[level].preBlur > 0 ? fps.preBlur : null,
    fps_passes: fps.rounds,
    fps_radius: fps.radius,
    fps_threshold: fps.threshold,
    // the threshold itself, for a fixed threshold
    fps_min_threshold: dynamic ? fps.minThreshold : fps.threshold,
    fps_spread: dynamic ? fps.spread : null,
    fps_spread_radius: dynamic ? fps.spreadRadius : null,
    fps_slope_factor: dynamic ? fps.slopeFactor : null,
    fps_slope_radius: dynamic ? fps.slopeRadius : null,
    fps_blend: dynamic && fps.levels == 2 ? (fps.blendRange ? fps.blendRange.join(',') : 'off') : null,
    maximum_change: fps.maxChange
  };
}

// Formats settings from getSmoothingParams() as -smooth-terrain options, so
// they can be pasted into a command
export function formatSmoothingSettings(params) {
  return Object.keys(params).filter(function(key) {
    return params[key] !== null;
  }).map(function(key) {
    var val = params[key];
    return key.replace(/_/g, '-') + '=' + (typeof val == 'number' ? +val.toFixed(3) : val);
  }).join(' ');
}

export function validateFpsOptions(opts, level) {
  var fpsOpts = Object.keys(opts).filter(function(key) {
    return /^fps_/.test(key) || key == 'maximum_change';
  });
  if (!hasFpsOptions(level) && fpsOpts.length > 0) {
    stop(fpsOpts[0].replace(/_/g, '-') + '= applies to smoothing levels 1-3');
  }
  if (opts.fps_threshold != null && !(opts.fps_threshold > 0 && opts.fps_threshold < 90)) {
    stop('fps-threshold= should be an angle between 0 and 90 degrees');
  }
  if (opts.fps_min_threshold != null && !(opts.fps_min_threshold > 0 && opts.fps_min_threshold < 90)) {
    stop('fps-min-threshold= should be an angle between 0 and 90 degrees');
  }
  if (opts.fps_slope_factor != null && !(opts.fps_slope_factor >= 0 && opts.fps_slope_factor <= 20)) {
    stop('fps-slope-factor= should be from 0 to 20');
  }
  if (opts.fps_slope_radius != null && !(opts.fps_slope_radius >= 0 && opts.fps_slope_radius <= 50)) {
    stop('fps-slope-radius= should be from 0 to 50 pixels');
  }
  if (opts.fps_passes != null && !(opts.fps_passes >= 1 && opts.fps_passes <= 20)) {
    stop('fps-passes= should be from 1 to 20');
  }
  if (opts.fps_levels != null && opts.fps_levels != 1 && opts.fps_levels != 2) {
    stop('fps-levels= should be 1 or 2');
  }
  if (opts.fps_radius != null && !(opts.fps_radius >= 1 && opts.fps_radius <= 20)) {
    stop('fps-radius= should be from 1 to 20 pixels');
  }
  if (opts.fps_pre_blur != null && !(opts.fps_pre_blur >= 0 && opts.fps_pre_blur <= 20)) {
    stop('fps-pre-blur= should be from 0 to 20 pixels');
  }
  if (opts.maximum_change != null && !(opts.maximum_change > 0)) {
    stop('maximum-change= should be a positive number');
  }
  if (opts.fps_spread != null && (opts.fps_slope_factor != null || opts.fps_slope_radius != null)) {
    stop('fps-slope-factor= and fps-slope-radius= do not apply with fps-spread=');
  }
  if (opts.fps_spread_radius != null && opts.fps_spread == null) {
    stop('fps-spread-radius= needs fps-spread=');
  }
}

// e.g. "2.1 (10th percentile), 3.4 (median), 11.3 (90th percentile) degrees"
export function formatThresholdRange(thresholds, valid) {
  var stride = Math.max(1, Math.floor(thresholds.length / 100000));
  var values = [];
  for (var i = 0; i < thresholds.length; i += stride) {
    if (!valid || valid[i]) values.push(thresholds[i]);
  }
  if (values.length === 0) return 'none';
  values.sort(function(a, b) { return a - b; });
  return [[0.1, '10th percentile'], [0.5, 'median'], [0.9, '90th percentile']].map(function(o) {
    return values[Math.floor(o[0] * (values.length - 1))].toFixed(1) + ' (' + o[1] + ')';
  }).join(', ') + ' degrees';
}

// A minimum threshold equal to the threshold gives a fixed threshold, without
// dynamic smoothing
function getFpsOptions(level, opts) {
  var preset = FPS_PRESETS[level];
  var levels = opts.fps_levels || preset.levels;
  var threshold = opts.fps_threshold || preset.threshold;
  var spread = opts.fps_spread > 0;
  var minThreshold = opts.fps_min_threshold > 0 ? opts.fps_min_threshold :
    Math.min(DEFAULT_FPS_MIN_THRESHOLD, threshold);
  var dynamic = minThreshold < threshold;
  var slopeFactor = opts.fps_slope_factor >= 0 ? opts.fps_slope_factor :
    preset.slopeFactor >= 0 ? preset.slopeFactor : DEFAULT_FPS_SLOPE_FACTOR;
  if (minThreshold > threshold) {
    stop('fps-min-threshold= should not be larger than the FPS threshold (' + threshold + ' degrees)');
  }
  if (opts.fps_blend != null && levels != 2) {
    stop('fps-blend= applies to two-level smoothing (fps-levels=2)');
  }
  return {
    preBlur: opts.fps_pre_blur >= 0 ? opts.fps_pre_blur : preset.preBlur || 0,
    rounds: opts.fps_passes || preset.rounds,
    radius: opts.fps_radius || preset.radius,
    threshold: threshold,
    maxChange: opts.maximum_change || null,
    levels: levels,
    minThreshold: dynamic ? minThreshold : null,
    spread: dynamic && spread ? opts.fps_spread : null,
    spreadRadius: dynamic && spread ? (opts.fps_spread_radius > 0 ? opts.fps_spread_radius : DEFAULT_FPS_SPREAD_RADIUS) : null,
    slopeFactor: dynamic && !spread ? slopeFactor : null,
    slopeRadius: dynamic && !spread ? (opts.fps_slope_radius >= 0 ? opts.fps_slope_radius : DEFAULT_FPS_SLOPE_RADIUS) : null,
    blendRange: dynamic && levels == 2 ? parseFpsBlend(opts.fps_blend) : null
  };
}

// Returns [lo, hi] in degrees, or null for off
function parseFpsBlend(str) {
  var range;
  if (str == null) return DEFAULT_FPS_BLEND.concat();
  if (String(str).toLowerCase() == 'off') return null;
  range = String(str).split(',').map(Number);
  if (range.length != 2 || !(range[0] >= 0 && range[1] >= range[0] && range[1] < 90)) {
    stop('fps-blend= takes two angles, low to high (e.g. 5,15), or off');
  }
  return range;
}
