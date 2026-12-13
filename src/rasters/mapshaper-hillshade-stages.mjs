import {
  applyAerialPerspective,
  applyTextureGain,
  applyTextureTones,
  combineAmbientLight,
  computeCastShadows,
  computeHillshade,
  computeLightAdjustment,
  computeSkyView,
  computeTextureShading,
  getAmbientTones,
  getLightAdjustmentReach,
  getSkyViewReach,
  getTextureGainReach,
  getTextureShadingReach,
  removeThinHighlights,
  restoreLowElevations,
  THIN_HIGHLIGHT_REACH
} from './mapshaper-hillshade';
import {
  featurePreservingSmooth,
  getFpsReach,
  getSlopeThresholdReach,
  getSlopeThresholds,
  getSpreadThresholdReach,
  getSpreadThresholds,
  getTwoLevelReach,
  twoLevelSmooth
} from './mapshaper-terrain-smoothing';
import { getCombStructure, getFilledElevations, getRowCellSizes } from './mapshaper-terrain-combing';
import { combSieved, generalizeTerrain, getSteepness, getSieveTiling, getTextureTerrainReach,
  sieveAroundStructure } from './mapshaper-terrain-generalize';
import { blurChannelGaussian, getGaussianBlurReach } from './mapshaper-box-blur';

// The two stages of -hillshade that take nearly all of its time: smoothing
// the terrain, and shading it. Their inputs are plain objects and typed
// arrays, so they can run in workers (see mapshaper-hillshade-worker.mjs), on
// overlapping tiles of the grid.
//
// A grid, or a tile of one, is {elev, valid, sea, width, height, cellWidths,
// cellHeights, origin}: Float32Array elevations, an optional Uint8Array of
// valid pixels, an optional Uint8Array of flattened sea pixels (see
// flattenSeaElevations()), the ground size of a pixel in each row (in
// elevation units), and for a tile, its position {x, y} in the whole grid.
// This module imports only pure raster modules, to keep the worker small.

// Experimental lighting parameters, in raster pixels
var LIGHT_ADJUSTMENT_SIGMA = 10;
// At 24, the floors of canyons wider than about 50 pixels saw most of the sky
var SKY_RADIUS = 48;
// Terrain is shaded at this multiple of the exaggeration: the tones of
// getAmbientTones() have less contrast than those of the tone curve
var AMBIENT_EXAGGERATION = 2;
// for settings without textureMaxScale (see getTextureMaxScale())
var DEFAULT_TEXTURE_MAX_SCALE = 24;
// Overlap of tiles beyond the computed reach of a stage
export var REACH_MARGIN = 2;

export function runHillshadeStage(task) {
  if (task.stage == 'smooth') return smoothTerrain(task.grid, task.settings);
  if (task.stage == 'comb') return {elev: combSmoothedTerrain(task.grid, task.settings)};
  if (task.stage == 'structure') return {elev: getCombStructure(task.grid, task.settings.comb.scale).S};
  if (task.stage == 'steepness') {
    var grid = task.grid;
    return {steepness: getSteepness(grid.structure, grid.width, grid.height, getRowCellSizes(grid), task.settings.exaggeration)};
  }
  if (task.stage == 'sieve') {
    return {elev: sieveAroundStructure(task.grid, task.grid.structure, task.grid.steepness, getCombOptions(task.settings))};
  }
  if (task.stage == 'shade') return {tones: shadeTerrain(task.grid, task.settings)};
  if (task.stage == 'fields') return computeShadingFields(task.grid, task.settings);
  if (task.stage == 'texture') return {texture: computeTextureField(task.grid, task.settings)};
  if (task.stage == 'shadow') return {shadow: computeShadowField(task.grid, task.settings)};
  throw new Error('Unknown hillshade stage: ' + task.stage);
}

// @s.fps FPS options (featurePreservingSmooth() and getSlopeThresholds()), and
//   preBlur: radius in pixels of a blur before FPS, as in -blur (0 for none)
// @s.refinement options of the full-resolution pass of two-level smoothing
// @s.exaggeration
// @s.minElevation optional; elevations were raised to it before smoothing
// Returns {elev, thresholds}: thresholds are the per-pixel FPS thresholds of
//   dynamic smoothing, or null
export function smoothTerrain(grid, s) {
  var valid = grid.valid, w = grid.width, h = grid.height;
  var thresholds = null, fps = s.fps, out;
  var elev = fps.preBlur > 0 ? blurElevations(grid.elev, valid, w, h, fps.preBlur) : grid.elev;
  if (fps.spread > 0) {
    thresholds = getSpreadThresholds(elev, valid, w, h, grid.cellWidths, grid.cellHeights,
      s.exaggeration, {
        min: fps.minThreshold,
        max: fps.threshold,
        factor: fps.spread,
        spreadRadius: fps.spreadRadius
      });
    fps = Object.assign({}, fps, {thresholds: thresholds});
  } else if (fps.minThreshold > 0) {
    thresholds = getSlopeThresholds(elev, valid, w, h, grid.cellWidths, grid.cellHeights,
      s.exaggeration, {
        min: fps.minThreshold,
        max: fps.threshold,
        slopeFactor: fps.slopeFactor,
        slopeRadius: fps.slopeRadius
      });
    fps = Object.assign({}, fps, {thresholds: thresholds});
  }
  out = fps.levels == 2 ?
    twoLevelSmooth(elev, valid, w, h, grid.cellWidths, grid.cellHeights, s.exaggeration, fps, s.refinement) :
    featurePreservingSmooth(elev, valid, w, h, grid.cellWidths, grid.cellHeights, s.exaggeration, fps);
  if (grid.sea) {
    restoreSeaElevations(out, grid.elev, grid.sea);
  } else if (s.minElevation != null) {
    restoreLowElevations(out, grid.elev, valid, s.minElevation);
  }
  return {elev: out, thresholds: s.keepThresholds === false ? null : thresholds};
}

// Invalid pixels keep their values
function blurElevations(elev, valid, w, h, radius) {
  var out = Float32Array.from(elev);
  blurChannelGaussian(out, new Float32Array(out.length), valid ? Float32Array.from(valid) : null, w, h, radius / 2);
  if (valid) {
    for (var i = 0; i < out.length; i++) {
      if (!valid[i]) out[i] = elev[i];
    }
  }
  return out;
}

// The last stage of smoothing levels 3-7 (see getCombStages())
// @grid.filled for a tile, see getCombInput()
// @grid.base (level 3), or @grid.structure, @grid.steepness and @grid.sieved
//   (levels 4-7): the results of the earlier stages. The latter three
//   are omitted when the entire grid is gentle.
// @s settings of smoothTerrain(), with comb: {method, scale, ...}
export function combSmoothedTerrain(grid, s) {
  var opts = getCombOptions(s), out;
  if (s.comb.method == 'sieve') {
    out = combSieved(grid, grid.structure, grid.steepness, grid.sieved, opts, REACH_MARGIN);
  } else {
    out = generalizeTerrain(grid, Object.assign(opts, {base: grid.base}));
  }
  if (grid.sea) {
    restoreSeaElevations(out, grid.elev, grid.sea);
  } else if (s.minElevation != null) {
    restoreLowElevations(out, grid.elev, grid.valid, s.minElevation);
  }
  return out;
}

// The grid of combSmoothedTerrain(), with the elevations it starts from,
// which have to be computed on the whole grid, to be copied into tiles
export function getCombInput(grid) {
  return Object.assign({}, grid, {filled: getFilledElevations(grid)});
}

// The stages of levels 3-7, in order, which run on tiles of different
// reaches: [{stage, settings, reach, align, coreAlign (see getTileLayout()),
// fields: the fields of the grid that the stage's results become, for the
// stages after it, by the key of the result}]. The last stage is 'comb'
// (combSmoothedTerrain()).
export function getCombStages(s) {
  var c = s.comb, base, t;
  if (c.method == 'texture') {
    base = getBaseSettings(s);
    return [
      {stage: 'smooth', settings: base, reach: getSmoothingReach(base), align: true,
        fields: {elev: 'base', thresholds: 'thresholds'}},
      {stage: 'comb', settings: s, reach: getTextureTerrainReach(c) + REACH_MARGIN, align: 1}
    ];
  }
  t = getSieveTiling(c);
  // Computing steepness on the assembled structure avoids repeating the
  // coarse FPS in the wide margins needed for the slope blur.
  return [
    {stage: 'structure', settings: s, reach: t.structure + REACH_MARGIN, align: t.structureAlign,
      fields: {elev: 'structure'}},
    {stage: 'steepness', settings: s, reach: t.steepness + REACH_MARGIN, align: 1,
      fields: {steepness: 'steepness'}},
    {stage: 'sieve', settings: s, reach: t.sieve, align: 1, coreAlign: t.block, fields: {elev: 'sieved'}},
    {stage: 'comb', settings: s, reach: t.comb + REACH_MARGIN, align: t.combAlign}
  ];
}

// the FPS level that level 3 starts from
function getBaseSettings(s) {
  return Object.assign({}, s, {fps: s.comb.fps});
}

function getCombOptions(s) {
  return Object.assign({exaggeration: s.exaggeration}, s.comb);
}

// Smoothing spreads land into a flattened sea, which would shade it
function restoreSeaElevations(elev, before, sea) {
  for (var i = 0; i < elev.length; i++) {
    if (sea[i]) elev[i] = before[i];
  }
}

export function getSmoothingReach(s) {
  var fps = s.fps;
  var reach = fps.levels == 2 ? getTwoLevelReach(fps, s.refinement) : getFpsReach(fps);
  if (fps.spread > 0) {
    reach += getSpreadThresholdReach(fps.spreadRadius);
  } else if (fps.minThreshold > 0) {
    reach += getSlopeThresholdReach(fps.slopeRadius);
  }
  return reach + getGaussianBlurReach(fps.preBlur / 2) + REACH_MARGIN;
}

// @s.lights, @s.azimuth, @s.exaggeration, @s.lowRelief, @s.ambient
// @s.lightAdjust, @s.aerial, @s.texture: 0 for off
// @s.aerialRange from getAerialRange() on the whole grid, if @s.aerial > 0
// @s.minElevation optional
// @s.style, @s.toneOpts see getHillshadeTones()
// @s.textureDetail, @s.textureHighlights, @s.textureCurve, @s.textureMaxScale,
// @s.textureGainSlope
// @s.shadows: 0 for off, @s.shadowLength, @s.shadowStrength, @s.shadowDiscWidth
//   (optional, see getShadowDiscWidth())
// @grid.texture optional texture field from computeTextureField(), which has a
//   much longer reach than the rest of shading, so it can be computed on
//   larger tiles
// @grid.shadow the shadow field of computeShadowField() on the whole grid,
//   if @s.shadows > 0 and @grid is a tile
// Returns signed tones (see getHillshadeTones())
export function shadeTerrain(grid, s) {
  return combineShadingFields(computeShadingFields(grid, s), grid, s);
}

// The parts of shading that read neighboring pixels, and so take nearly all
// of its time. They depend only on these settings, so the hillshade panel
// computes them once and recombines them as other settings change:
// The shade field: @s.lights, @s.azimuth, @s.exaggeration, @s.lowRelief,
// @s.lightAdjust. The sky fields: @s.exaggeration. The texture field (see
// computeTextureField()): @s.textureDetail, @s.textureMaxScale,
// @s.textureGainSlope, and whether @s.texture is above 0. The shadow field
// (see computeShadowField()): @s.azimuth, @s.shadowLength, @s.exaggeration,
// @s.shadowDiscWidth, and whether @s.shadows is above 0. All but the shadow field:
// @s.minElevation.
// @s.skipSky optional: leaves out the sky fields, for the hillshade panel
// Returns {shade, texture, sky, skyEast, skyNorth, shadow}: texture is null
//   unless @s.texture > 0 (@grid.texture, if given), shadow unless
//   @s.shadows > 0 (@grid.shadow, if given); shade and the fields of
//   computeSkyView() are at the exaggeration of shading
export function computeShadingFields(grid, s) {
  var sky = s.skipSky ? null : computeSkyView(grid.elev, grid.valid, grid.width, grid.height,
    grid.cellWidths, grid.cellHeights, s.exaggeration * AMBIENT_EXAGGERATION, SKY_RADIUS);
  return {
    shade: computeShadeField(grid, s),
    texture: s.texture > 0 ? grid.texture || computeTextureField(grid, s) : null,
    sky: sky ? sky.sky : null,
    skyEast: sky ? sky.skyEast : null,
    skyNorth: sky ? sky.skyNorth : null,
    shadow: s.shadows > 0 ? grid.shadow || computeShadowField(grid, s) : null
  };
}

// The cast shadows of shadows= (see computeCastShadows()), which reach any
// distance, so they are computed on the whole grid, never in tiles. They are
// cast by the terrain as shaded, at @s.exaggeration. A sea flattened by
// min-elevation= gets the shadows of the coast, as flat ground does.
export function computeShadowField(grid, s) {
  return computeCastShadows(grid.elev, grid.valid, grid.width, grid.height,
    grid.cellWidths, grid.cellHeights, s.azimuth, s.shadowLength, s.exaggeration, s.shadowDiscWidth);
}

// The shade field of computeShadingFields()
// @offsets optional, from getLightOffsets()
export function computeShadeField(grid, s, offsets) {
  return computeHillshade(grid.elev, grid.valid, grid.width, grid.height, grid.cellWidths,
    grid.cellHeights, s.lights, s.exaggeration * AMBIENT_EXAGGERATION,
    offsets === undefined ? getLightOffsets(grid, s) : offsets, s.lowRelief);
}

function getLightOffsets(grid, s) {
  return s.lightAdjust > 0 ? computeLightAdjustment(grid.elev, grid.valid, grid.width,
    grid.height, s.azimuth, s.lightAdjust, LIGHT_ADJUSTMENT_SIGMA) : null;
}

// The texture field of computeShadingFields(), at exaggeration 1: it is
// proportional to the exaggeration, which combineShadingFields() applies
export function computeTextureField(grid, s) {
  var land = getLandMask(grid, s);
  var maxScale = getTextureScaleSetting(s);
  var texture = computeTextureShading(grid.elev, land, grid.width, grid.height,
    getRowCellSizes(grid), 1, s.textureDetail, maxScale, grid.origin);
  if (s.textureGainSlope > 0) {
    applyTextureGain(texture, grid.elev, land, grid.width, grid.height, grid.cellWidths,
      grid.cellHeights, s.textureGainSlope, maxScale);
  }
  return texture;
}

// Reach of computeTextureField()
export function getTextureReach(s) {
  return getTextureFieldReach(s) + REACH_MARGIN;
}

function getTextureFieldReach(s) {
  var maxScale = getTextureScaleSetting(s);
  var reach = getTextureShadingReach(maxScale);
  return s.textureGainSlope > 0 ? Math.max(reach, getTextureGainReach(maxScale)) : reach;
}

function getTextureScaleSetting(s) {
  return s.textureMaxScale > 0 ? s.textureMaxScale : DEFAULT_TEXTURE_MAX_SCALE;
}

// Combines the fields of computeShadingFields() into signed tones, pixel by
// pixel, apart from removeThinHighlights(), which reaches one pixel. The
// fields are not modified. Without the sky fields (a draft of the hillshade
// panel), the terrain is lit as if open to the sky everywhere.
// @grid the grid the fields were computed on
export function combineShadingFields(fields, grid, s) {
  var valid = grid.valid;
  var land = getLandMask(grid, s);
  var light = combineAmbientLight(Float32Array.from(fields.shade), fields.sky ? fields : null,
    land, s.ambient, s.azimuth, s.shadows > 0 ? fields.shadow : null, s.shadowStrength, s.toneOpts.shadeScale);
  var tones;
  if (s.aerial > 0) {
    applyAerialPerspective(light, grid.elev, valid, s.aerial, s.aerialRange);
  }
  tones = getAmbientTones(light, valid, s.style, s.toneOpts);
  // after the tone curve, so max-opacity= doesn't affect it
  if (s.texture > 0) {
    applyTextureTones(tones, fields.texture, land,
      s.texture, Math.min(1, s.texture * s.textureHighlights), s.textureCurve, s.exaggeration);
  }
  return removeThinHighlights(tones, valid, grid.width, grid.height);
}

// a flattened sea stays flat, rather than shading along the coast
function getLandMask(grid, s) {
  if (grid.sea) return getLandOfSeaMask(grid.sea, grid.valid);
  return s.minElevation != null ? getAboveMinimumMask(grid.elev, grid.valid, s.minElevation) : grid.valid;
}

function getLandOfSeaMask(sea, valid) {
  var mask = new Uint8Array(sea.length);
  for (var i = 0; i < sea.length; i++) {
    mask[i] = (!valid || valid[i]) && !sea[i] ? 1 : 0;
  }
  return mask;
}

export function getShadingReach(s) {
  var reach = 1; // computeHillshade()
  if (s.lightAdjust > 0) {
    reach = Math.max(reach, getLightAdjustmentReach(LIGHT_ADJUSTMENT_SIGMA));
  }
  if (!s.skipSky) {
    reach = Math.max(reach, getSkyViewReach(SKY_RADIUS));
  }
  if (s.texture > 0) {
    reach = Math.max(reach, getTextureFieldReach(s));
  }
  return reach + THIN_HIGHLIGHT_REACH + REACH_MARGIN;
}

function getAboveMinimumMask(elev, valid, min) {
  var mask = new Uint8Array(elev.length);
  for (var i = 0; i < elev.length; i++) {
    mask[i] = (!valid || valid[i]) && elev[i] > min ? 1 : 0;
  }
  return mask;
}
