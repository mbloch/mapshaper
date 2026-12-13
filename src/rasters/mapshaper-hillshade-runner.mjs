import { getAerialRange } from './mapshaper-hillshade';
import { getCombInput, getCombStages, getShadingReach, getSmoothingReach, getTextureReach, runHillshadeStage } from './mapshaper-hillshade-stages';
import { copyTile, getTileLayout, pasteTileCore } from './mapshaper-raster-tiles';
import { getProcessorCount, startWorkerPool } from '../utils/mapshaper-worker-pool';

// Runs the stages of mapshaper-hillshade-stages.mjs on a grid, either in this
// thread or in workers, on overlapping tiles. The result is the same either way.

export var HILLSHADE_WORKER_SCRIPT = 'hillshade-worker.js';
// Smaller grids take under half a second, and starting workers has a cost
var MIN_AUTO_WORKER_PIXELS = 500000;
// Beyond this, the overlap of tiles cancels out most of the gain
var MAX_AUTO_WORKERS = 16;

// @grid see mapshaper-hillshade-stages.mjs
// @smoothing settings for smoothTerrain(), or null for no smoothing
// @shading settings for shadeTerrain(); aerialRange is filled in here
// @opts.workers number of workers (0 for this thread), or null for automatic
// @opts.thresholds false to discard FPS thresholds after smoothing
// @opts.resume optional function called after each wait for workers
//   (job.resumeCommand())
// Returns {tones, thresholds, workers}: thresholds are dynamic smoothing's
//   FPS thresholds, or null; workers is the number of workers used
export async function runHillshadeStages(grid, smoothing, shading, opts) {
  var maxWorkers = getHillshadeWorkerCount(opts.workers, grid.width * grid.height);
  var smoothStages = getSmoothingStages(grid, smoothing, maxWorkers, opts.thresholds);
  var textureTiles = getTextureTiles(grid, shading, maxWorkers);
  var shadeTiles = getTileLayout(grid.width, grid.height, maxWorkers,
    getShadingReach(Object.assign({}, shading, {texture: 0})), false);
  var poolSize = maxWorkers > 0 ? Math.max(getMostTiles(smoothStages), textureTiles.length, shadeTiles.length) : 0;
  var pool = poolSize > 0 ? await startWorkerPool(HILLSHADE_WORKER_SCRIPT, poolSize) : null;
  var resume = opts.resume || function() {};
  var thresholds = null, smoothed, shaded;
  resume();
  try {
    if (smoothing) {
      smoothed = await runSmoothingStages(pool, grid, smoothStages, resume);
      grid = Object.assign({}, grid, {elev: smoothed.elev});
      thresholds = smoothed.thresholds;
    }
    if (shading.aerial > 0) {
      shading = Object.assign({}, shading, {aerialRange: getAerialRange(grid.elev, grid.valid)});
    }
    if (shading.texture > 0) {
      grid = Object.assign({}, grid, {
        texture: (await runStage(pool, 'texture', grid, shading, textureTiles, ['texture'])).texture
      });
      resume();
    }
    if (shading.shadows > 0) {
      grid = Object.assign({}, grid, {shadow: await runShadowStage(pool, grid, shading)});
      resume();
    }
    shaded = await runStage(pool, 'shade', grid, shading, shadeTiles, ['tones']);
    resume();
  } finally {
    if (pool) pool.close();
  }
  return {tones: shaded.tones, thresholds: thresholds, workers: pool ? pool.size : 0};
}

// @requested a number of workers, or null for automatic
export function getHillshadeWorkerCount(requested, pixels) {
  var n;
  if (requested != null && requested >= 0) return requested;
  if (pixels < MIN_AUTO_WORKER_PIXELS) return 0;
  n = Math.min(MAX_AUTO_WORKERS, getProcessorCount());
  return n > 1 ? n : 0;
}

// Runs only the smoothing stage (for -smooth-terrain)
// @opts.thresholds false to discard FPS thresholds after smoothing
// @opts.workerPool optional, from createHillshadeWorkerPool()
// Returns {elev, thresholds, workers}
export async function runSmoothingStage(grid, smoothing, opts) {
  var maxWorkers = getHillshadeWorkerCount(opts.workers, grid.width * grid.height);
  var stages = getSmoothingStages(grid, smoothing, maxWorkers, opts.thresholds);
  var pool = maxWorkers > 0 ? await getWorkerPool(opts, Math.max(1, getMostTiles(stages))) : null;
  var resume = opts.resume || function() {};
  var smoothed;
  resume();
  try {
    smoothed = await runSmoothingStages(pool, grid, stages, resume);
  } finally {
    releaseWorkerPool(opts, pool);
  }
  return {elev: smoothed.elev, thresholds: smoothed.thresholds, workers: pool ? pool.size : 0};
}

// FPS, or, for levels 3-7, the stages of combing, on tiles
// @stages from getSmoothingStages()
// Returns {elev, thresholds}
async function runSmoothingStages(pool, grid, stages, resume) {
  var input, out, smoothed;
  // A nodata tag often produces a mask even when every elevation is valid.
  // Avoid weighted blurs and a second, filled DEM in that case.
  if (grid.valid && !grid.valid.includes(0)) grid = Object.assign({}, grid, {valid: null});
  if (!stages[0].settings.comb) {
    smoothed = await runStage(pool, 'smooth', grid, stages[0].settings, stages[0].tiles, ['elev', 'thresholds']);
    resume();
    return smoothed;
  }
  input = getCombInput(grid);
  for (var st of stages) {
    // Only skip the sieve for an entirely gentle grid. A gentle block
    // beside a steep one may still be needed by its neighbor's comb.
    if (st.stage == 'sieve' && !hasSteepTerrain(input.steepness)) {
      input.structure = input.steepness = null;
      out = null;
      continue;
    }
    out = await runStage(pool, st.stage, getStageInput(st.stage, grid, input),
      st.settings, st.tiles, Object.keys(st.fields || {elev: null}));
    resume();
    for (var key in st.fields) input[st.fields[key]] = out[key];
  }
  return {elev: out.elev, thresholds: input.thresholds || null};
}

function hasSteepTerrain(weights) {
  for (var i = 0; i < weights.length; i++) {
    if (weights[i] > 0) return true;
  }
  return false;
}

// Only tile the fields needed in this stage. Structure and sieve operate
// on filled elevations; the original elevations and masks return at blend.
function getStageInput(stage, grid, input) {
  if (stage == 'smooth') return grid;
  if (stage == 'comb') return input;
  return {
    width: grid.width, height: grid.height,
    cellWidths: grid.cellWidths, cellHeights: grid.cellHeights,
    elev: stage == 'steepness' ? null : input.filled || grid.elev,
    structure: input.structure,
    steepness: input.steepness
  };
}

// The stages of smoothing (see getCombStages()), with their tiles: combing
// reaches much farther than FPS (hundreds of pixels at level 7), but the layout
// falls back to fewer tiles, or one, where margins cost too much
function getSmoothingStages(grid, smoothing, maxWorkers, thresholds) {
  var stages;
  if (!smoothing) return [];
  stages = smoothing.comb ? getCombStages(smoothing) :
    [{stage: 'smooth', settings: smoothing, reach: getSmoothingReach(smoothing), align: true}];
  return stages.map(function(st) {
    var tiles = getTileLayout(grid.width, grid.height, maxWorkers, st.reach, st.align, st.coreAlign);
    if (st.stage == 'smooth' && thresholds === false) {
      st.settings = Object.assign({}, st.settings, {keepThresholds: false});
    }
    return Object.assign({tiles: tiles}, st);
  });
}

function getMostTiles(stages) {
  return stages.reduce(function(memo, st) { return Math.max(memo, st.tiles.length); }, 0);
}

// Computes the fields that shading combines (see computeShadingFields()), for
// the hillshade panel, which recombines them as other settings change
// @opts.workerPool optional, from createHillshadeWorkerPool()
// Returns {shade, texture, sky, skyEast, skyNorth}
export async function runShadingFieldsStage(grid, shading, opts) {
  var maxWorkers = getHillshadeWorkerCount(opts.workers, grid.width * grid.height);
  var others = Object.assign({}, shading, {texture: 0, shadows: 0});
  var tiles = getTileLayout(grid.width, grid.height, maxWorkers, getShadingReach(others), false);
  var textureTiles = getTextureTiles(grid, shading, maxWorkers);
  var poolSize = maxWorkers > 0 ? Math.max(tiles.length, textureTiles.length) : 0;
  var pool = poolSize > 0 ? await getWorkerPool(opts, poolSize) : null;
  var fields;
  try {
    fields = await runStage(pool, 'fields', grid, others, tiles, ['shade', 'sky', 'skyEast', 'skyNorth']);
    fields.texture = shading.texture > 0 ?
      (await runStage(pool, 'texture', grid, shading, textureTiles, ['texture'])).texture : null;
    fields.shadow = shading.shadows > 0 ? await runShadowStage(pool, grid, shading) : null;
    return fields;
  } finally {
    releaseWorkerPool(opts, pool);
  }
}

// Workers that stay open between runs of the stages, for the hillshade panel,
// which recomputes fields as its settings change. The runs that share them
// must not overlap. The pool is started when first needed, and started again
// if a run needs more workers. An idle worker can keep the garbage of its last
// tasks for a long time, tens of MB on a large grid, so the pool is closed
// @idleTime ms after the last run (when given).
// Returns {get(n), release(), close()}: get() returns a pool of at least @n
//   workers, or null if workers can't be started; release() ends a run
export function createHillshadeWorkerPool(idleTime) {
  var pool = null, idleTimer = null;
  function close() {
    clearTimeout(idleTimer);
    if (pool) pool.close();
    pool = null;
  }
  return {
    get: async function(n) {
      clearTimeout(idleTimer);
      if (pool && pool.size >= n) return pool;
      if (pool) pool.close();
      pool = await startWorkerPool(HILLSHADE_WORKER_SCRIPT, n);
      return pool;
    },
    release: function() {
      clearTimeout(idleTimer);
      if (idleTime > 0) idleTimer = setTimeout(close, idleTime);
    },
    close: close
  };
}

function getWorkerPool(opts, n) {
  return opts.workerPool ? opts.workerPool.get(n) : startWorkerPool(HILLSHADE_WORKER_SCRIPT, n);
}

function releaseWorkerPool(opts, pool) {
  if (opts.workerPool) opts.workerPool.release();
  else if (pool) pool.close();
}

// The shadow field, on the whole grid (see computeShadowField()), in a worker
// if there are workers, so that the main thread stays free
async function runShadowStage(pool, grid, shading) {
  var task = {stage: 'shadow', settings: shading};
  if (!pool) return runHillshadeStage(Object.assign(task, {grid: grid})).shadow;
  return (await pool.run(0, Object.assign(task, {grid: getTileGrid(grid, getWholeTile(grid))}))).shadow;
}

function getWholeTile(grid) {
  return {xa: 0, ya: 0, xb: grid.width, yb: grid.height, x0: 0, y0: 0, x1: grid.width, y1: grid.height};
}

// Texture shading reaches much farther than the rest of shading (see
// getTextureMaxScale()), so it is computed on its own, larger tiles, and the
// other stages get it as a field
function getTextureTiles(grid, shading, maxWorkers) {
  if (!(shading.texture > 0)) return [];
  return getTileLayout(grid.width, grid.height, maxWorkers, getTextureReach(shading), false);
}

// @keys the arrays of the stage's result, which are assembled from the cores
//   of the tiles (a null array in the result stays null)
async function runStage(pool, stage, grid, settings, tiles, keys) {
  var out = {};
  if (!pool) {
    return runHillshadeStage({stage: stage, grid: grid, settings: settings});
  }
  // Paste each core as it arrives so we don't retain all the margins.
  await Promise.all(tiles.map(async function(tile, i) {
    var part = await pool.run(i, {stage: stage, grid: getTileGrid(grid, tile), settings: settings});
    for (var key of keys) {
      var src = part[key];
      if (!src || tiles.length == 1) {
        out[key] = src;
      } else {
        if (!out[key]) out[key] = new src.constructor(grid.width * grid.height);
        pasteTileCore(out[key], grid.width, tile, src);
      }
    }
  }));
  return out;
}

function getTileGrid(grid, tile) {
  return {
    elev: grid.elev ? copyTile(grid.elev, grid.width, tile) : null,
    valid: grid.valid ? copyTile(grid.valid, grid.width, tile) : null,
    sea: grid.sea ? copyTile(grid.sea, grid.width, tile) : null,
    texture: grid.texture ? copyTile(grid.texture, grid.width, tile) : null,
    filled: grid.filled ? copyTile(grid.filled, grid.width, tile) : null,
    shadow: grid.shadow ? copyTile(grid.shadow, grid.width, tile) : null,
    base: grid.base ? copyTile(grid.base, grid.width, tile) : null,
    structure: grid.structure ? copyTile(grid.structure, grid.width, tile) : null,
    sieved: grid.sieved ? copyTile(grid.sieved, grid.width, tile) : null,
    steepness: grid.steepness ? copyTile(grid.steepness, grid.width, tile) : null,
    width: tile.xb - tile.xa,
    height: tile.yb - tile.ya,
    origin: {x: tile.xa, y: tile.ya},
    core: {x0: tile.x0 - tile.xa, y0: tile.y0 - tile.ya, x1: tile.x1 - tile.xa, y1: tile.y1 - tile.ya},
    cellWidths: grid.cellWidths.slice(tile.ya, tile.yb),
    cellHeights: grid.cellHeights.slice(tile.ya, tile.yb)
  };
}
