import api from '../mapshaper.js';
import assert from 'assert';
import { combTerrain, getCoherence, getCombAlignment, getCombReach } from '../src/rasters/mapshaper-terrain-combing.mjs';
import { copyTile, getTileLayout, pasteTileCore } from '../src/rasters/mapshaper-raster-tiles.mjs';
import { getCombInput, getCombStages } from '../src/rasters/mapshaper-hillshade-stages.mjs';
import { parseSmoothingLevel } from '../src/rasters/mapshaper-terrain-smoothing-options.mjs';
import { getHillshadeCommand, readSavedHillshadeSettings, getDefaultHillshadeSettings } from '../src/gui/gui-hillshade-settings.mjs';

var internal = api.internal;
var CELL = 20;
var SCALES = [0.35, 0.5, 0.7, 1];
var LEVELS = [4, 5, 6, 7];

function makeGrid(w, h, fn) {
  var elev = new Float32Array(w * h);
  for (var y = 0; y < h; y++) {
    for (var x = 0; x < w; x++) elev[y * w + x] = fn(x, y);
  }
  return {elev: elev, valid: null, width: w, height: h,
    cellWidths: new Float64Array(h).fill(CELL), cellHeights: new Float64Array(h).fill(CELL)};
}

// deterministic noise in -1..1
function noise(x, y) {
  var s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
}

// the values of row @y, columns @x0 to @x1 (exclusive)
function rowValues(elev, w, y, x0, x1) {
  return Array.from(elev.subarray(y * w + x0, y * w + x1));
}

function amplitude(values) {
  var mean = values.reduce(function(a, b) { return a + b; }, 0) / values.length;
  return Math.sqrt(values.reduce(function(a, b) { return a + (b - mean) * (b - mean); }, 0) / values.length);
}

// A north-up lat-long elevation grid of about 111 m pixels near the equator
// (@fn returns null for nodata)
function makeElevationDataset(width, height, fn) {
  var cell = 0.001;
  var bbox = [0, 0, width * cell, height * cell];
  var samples = new Float32Array(width * height);
  for (var y = 0; y < height; y++) {
    for (var x = 0; x < width; x++) samples[y * width + x] = fn(x, y) ?? -9999;
  }
  return {
    info: {crs_string: 'wgs84'},
    layers: [{
      name: 'dem',
      raster_type: 'grid',
      raster: {
        sourceId: 'dem',
        interpretation: 'continuous',
        grid: {width: width, height: height, bands: 1, pixelType: 'float32', samples: samples,
          sampleBands: [0], nodata: -9999, bbox: bbox, transform: [cell, 0, 0, 0, -cell, bbox[3]]},
        derivation: {type: 'gray', sourceId: 'dem', bands: [0]},
        view: {recipe: {type: 'gray', bands: [0]}}
      }
    }]
  };
}

async function runOnDataset(dataset, commands) {
  var catalog = new internal.Catalog().addDataset(dataset);
  var job = new internal.Job(catalog);
  await internal.runParsedCommands(internal.parseCommands(commands), job);
  return job.catalog;
}

describe('mapshaper-terrain-combing.mjs', function () {
  this.timeout(20000);

  describe('combTerrain()', function () {
    // a 30 degree slope falling to the south, with ribs running down it
    // 40 pixels apart, and pixel-scale roughness
    var w = 128, h = 128;
    var ribs = 15, rough = 15, spacing = 40;
    function slope(x, y) {
      return 1000 - y * CELL * 0.577 + ribs * Math.sin(2 * Math.PI * x / spacing) + rough * noise(x, y);
    }

    it('keeps ribs running down a slope, and removes roughness', function () {
      var grid = makeGrid(w, h, slope);
      var out = combTerrain(grid, 1);
      var y = 64;
      var ribsOnly = makeGrid(w, h, function(x) { return ribs * Math.sin(2 * Math.PI * x / spacing); }).elev;
      var before = rowValues(grid.elev, w, y, 24, 104);
      var after = rowValues(out, w, y, 24, 104);
      var expected = rowValues(ribsOnly, w, y, 24, 104);
      // the ribs are still there, as strong as before or stronger ...
      assert(amplitude(after) > amplitude(expected) * 0.8, amplitude(after) + ' ' + amplitude(expected));
      // ... and the roughness is gone: neighboring pixels differ much less
      assert(meanStep(after) < meanStep(before) * 0.3, meanStep(after) + ' ' + meanStep(before));
    });

    // mean difference between neighbors along a row (across the slope)
    function meanStep(values) {
      var sum = 0;
      for (var i = 1; i < values.length; i++) sum += Math.abs(values[i] - values[i - 1]);
      return sum / (values.length - 1);
    }

    // (near the edges, where the blurs repeat edge pixels, a slope bends)
    it('leaves a plane (nearly) unchanged, away from the edges', function () {
      var n = 160;
      SCALES.forEach(function(scale) {
        var grid = makeGrid(n, n, function(x, y) { return 500 + x * 3 - y * 7; });
        var out = combTerrain(grid, scale);
        var maxDiff = 0;
        for (var y = 72; y < 88; y++) {
          for (var x = 72; x < 88; x++) {
            maxDiff = Math.max(maxDiff, Math.abs(out[y * n + x] - grid.elev[y * n + x]));
          }
        }
        assert(maxDiff < 0.5, scale + ': ' + maxDiff);
      });
    });

    // combing alone, without the direction-neutral blur, kept less than 40%
    it('keeps much of a cliff', function () {
      // a gentle slope with a 60 m cliff across it, 3 pixels wide
      var grid = makeGrid(96, 96, function(x, y) {
        return 500 - y * CELL * 0.05 - 60 * Math.min(1, Math.max(0, (y - 47) / 3));
      });
      function drop(elev) {
        return elev[46 * 96 + 48] - elev[51 * 96 + 48];
      }
      SCALES.forEach(function(scale) {
        var out = combTerrain(grid, scale);
        assert(drop(out) > drop(grid.elev) * 0.44, scale + ': ' + drop(out) + ' of ' + drop(grid.elev));
      });
    });

    // the gain used to overshoot the step, as sharpening does
    it('doesn\'t raise a lip along a cliff rim', function () {
      // a plateau ending in a 400 m wall, as steep as a canyon's
      var grid = makeGrid(96, 96, function(x, y) {
        return 500 - 400 * Math.min(1, Math.max(0, (y - 40) / 16));
      });
      SCALES.forEach(function(scale) {
        var out = combTerrain(grid, scale);
        for (var y = 20; y < 76; y++) {
          assert(out[y * 96 + 48] < 501, scale + ': ' + out[y * 96 + 48] + ' at row ' + y);
        }
      });
    });

    // A sharp summit or crest on a broad dome or ridge: the gain used to dip
    // at the flat top of S, under the positive detail of the summit or crest
    function summit(d) {
      return 1500 * Math.exp(-d * d / 1800) + 80 * Math.max(0, 1 - d / 12);
    }

    it('doesn\'t make a pit at a summit', function () {
      var n = 160, mid = 80;
      var grid = makeGrid(n, n, function(x, y) { return summit(Math.hypot(x - mid, y - mid)); });
      SCALES.forEach(function(scale) {
        var out = combTerrain(grid, scale);
        var top = out[mid * n + mid];
        for (var y = mid - 12; y <= mid + 12; y++) {
          for (var x = mid - 12; x <= mid + 12; x++) {
            assert(out[y * n + x] <= top + 0.01, scale + ': ' + (out[y * n + x] - top) + ' at ' + x + ',' + y);
          }
        }
      });
    });

    it('doesn\'t double a crest', function () {
      var n = 160, mid = 80;
      var grid = makeGrid(n, n, function(x) { return summit(Math.abs(x - mid)); });
      SCALES.forEach(function(scale) {
        var row = rowValues(combTerrain(grid, scale), n, mid, mid - 20, mid + 21);
        for (var i = 1; i < row.length; i++) {
          // rising to the crest, then falling
          assert(i <= 20 ? row[i] >= row[i - 1] - 0.01 : row[i] <= row[i - 1] + 0.01, scale + ': ' + row.join(','));
        }
      });
    });

    // A band of nodata from the core of the first tile to just past its
    // margin: a tile can't fill the band from the valid pixels beyond it
    it('tiles give the same result as the whole grid, with nodata', function () {
      var w = 480, h = 360, scale = 0.35;
      var grid = makeGrid(w, h, function(x, y) {
        return 300 * Math.sin(x / 19) * Math.cos(y / 23) + 40 * Math.sin((x * 3 + y) / 7);
      });
      var whole, input, tiles, out;
      grid.valid = new Uint8Array(w * h).fill(1);
      for (var i = 0; i < w * h; i++) {
        if (i % w > 240 && i % w < 352) grid.valid[i] = 0;
      }
      whole = combTerrain(grid, scale);
      input = getCombInput(grid);
      tiles = getTileLayout(w, h, 4, getCombReach(scale) + 2, getCombAlignment(scale));
      assert(tiles[0].xb > 241 && tiles[0].xb < 352, String(tiles[0].xb));
      out = new Float32Array(w * h);
      tiles.forEach(function(t) {
        pasteTileCore(out, w, t, combTerrain({
          elev: copyTile(input.elev, w, t), valid: copyTile(input.valid, w, t),
          filled: copyTile(input.filled, w, t), width: t.xb - t.xa, height: t.yb - t.ya,
          cellWidths: grid.cellWidths.slice(t.ya, t.yb), cellHeights: grid.cellHeights.slice(t.ya, t.yb)
        }, scale));
      });
      assert.deepEqual(Array.from(out), Array.from(whole));
    });

    // A blurred tensor on flat water, with residues that nearly cancel, gave a
    // coherence in the millions, and a comb kernel just as long (a hang)
    it('coherence stays within 0-1 on flat ground', function () {
      assert.strictEqual(getCoherence(-3e-7, 1e-8, 3.0001e-7), 0);
      assert.strictEqual(getCoherence(-0.5, 0.2, 0.5000001), 1);
      assert.strictEqual(getCoherence(0, 0, 0), 0);
      assert.strictEqual(getCoherence(4, 0, 0), 1);
      assert.strictEqual(getCoherence(1, 0, 1), 0);
      assert(Math.abs(getCoherence(3, 0, 1) - 0.5) < 1e-12);
    });

    it('invalid pixels keep their values and don\'t spread', function () {
      var grid = makeGrid(64, 64, slope);
      var valid = new Uint8Array(64 * 64).fill(1);
      for (var y = 20; y < 30; y++) {
        for (var x = 20; x < 30; x++) {
          valid[y * 64 + x] = 0;
          grid.elev[y * 64 + x] = NaN;
        }
      }
      grid.valid = valid;
      SCALES.forEach(function(scale) {
        var out = combTerrain(grid, scale);
        for (var i = 0; i < out.length; i++) {
          if (valid[i]) assert(isFinite(out[i]), scale + ': pixel ' + i);
          else assert(isNaN(out[i]), scale + ': pixel ' + i);
        }
      });
    });
  });

  describe('smoothing levels 3-7', function () {
    var dem = function() {
      return makeElevationDataset(80, 60, function(x, y) {
        return 300 * Math.sin(x / 9) * Math.cos(y / 13) + 40 * Math.sin((x * 3 + y) / 4);
      });
    };
    function getAlpha(catalog) {
      return Array.from(catalog.getLayers()[0].layer.raster.grid.samples).filter(function(v, i) {
        return i % 4 == 3;
      });
    }

    it('level 3 textures FPS level 3, and levels 4-7 sieve steep terrain and comb gentle terrain', function () {
      var s3 = internal.getSmoothingSettings(3, {}, 20, null);
      assert.strictEqual(s3.fps, null);
      assert.equal(s3.comb.method, 'texture');
      assert.equal(s3.comb.fps.threshold, 20);
      LEVELS.forEach(function(level, i) {
        var s = internal.getSmoothingSettings(level, {}, 20, null);
        assert.strictEqual(s.fps, null);
        assert.equal(s.comb.method, 'sieve');
        assert.equal(s.comb.blend, SCALES[i]);
        assert.equal(s.comb.scale, i > 0 ? SCALES[i - 1] : 0.25);
      });
      assert.equal(parseSmoothingLevel('7', 'smoothing=', 0), 7);
      for (var val of ['8', 'h2', 'c', '7-ridge']) {
        assert.throws(function() { parseSmoothingLevel(val, 'smoothing=', 0); }, /0 \(off\) to 7/, val);
      }
    });

    it('-smooth-terrain then -hillshade is the same as smoothing=', async function () {
      for (var level of [3].concat(LEVELS)) {
        assert.deepEqual(getAlpha(await runOnDataset(dem(), '-smooth-terrain ' + level + ' -hillshade')),
          getAlpha(await runOnDataset(dem(), '-hillshade smoothing=' + level)), level);
      }
    });

    it('-smooth-terrain records only the level at levels 4-7', async function () {
      for (var level of LEVELS) {
        var catalog = await runOnDataset(dem(), '-smooth-terrain ' + level);
        assert.deepEqual(catalog.getLayers()[0].layer.raster.derivation.terrain_smoothing, {level});
      }
    });

    it('-smooth-terrain rejects FPS options at levels 4-7', async function () {
      for (var opt of ['fps-passes=2', 'fps-pre-blur=0', 'maximum-change=50']) {
        await assert.rejects(runOnDataset(dem(), '-smooth-terrain 5 ' + opt), /levels 1-3/, opt);
      }
    });

    it('-smooth-terrain applies and records FPS options at level 3', async function () {
      var plain = await runOnDataset(dem(), '-smooth-terrain 3');
      var custom = await runOnDataset(dem(), '-smooth-terrain 3 fps-passes=4');
      assert.equal(custom.getLayers()[0].layer.raster.derivation.terrain_smoothing.fps_passes, 4);
      assert.notDeepEqual(custom.getLayers()[0].layer.raster.grid.samples, plain.getLayers()[0].layer.raster.grid.samples);
    });

    it('workers give the same output as the main thread', async function () {
      for (var level of LEVELS) {
        var main = await runOnDataset(dem(), '-hillshade smoothing=' + level + ' workers=0');
        var workers = await runOnDataset(dem(), '-hillshade smoothing=' + level + ' workers=2');
        assert.deepEqual(getAlpha(workers), getAlpha(main), level);
      }
    });

    it('level 3 can discard the thresholds without changing the fit or the input mask', async function () {
      var grid = makeGrid(97, 64, function(x, y) {
        return 300 + 20 * Math.sin(x / 9) * Math.cos(y / 13) + 4 * noise(x, y);
      });
      var s = internal.getSmoothingSettings(3, {}, CELL, null);
      var plain = await internal.runSmoothingStage(grid, s, {workers: 0});
      var mask = grid.valid = new Uint8Array(grid.elev.length).fill(1);
      var out = await internal.runSmoothingStage(grid, s, {workers: 2, thresholds: false});
      assert.equal(plain.thresholds.length, grid.elev.length);
      assert.strictEqual(out.thresholds, null);
      assert.deepStrictEqual(out.elev, plain.elev);
      assert.strictEqual(grid.valid, mask);
      assert(!mask.includes(0));
    });

    it('the all-gentle shortcut preserves sea and nodata across tile boundaries', async function () {
      var grid = makeGrid(777, 54, function(x, y) {
        if (x == 388) return NaN;
        return x < 390 ? 0 : 3 + Math.sin(x / 9) * Math.cos(y / 13);
      });
      var s = internal.getSmoothingSettings(7, {}, CELL, null);
      grid.valid = Uint8Array.from(grid.elev, z => isFinite(z) ? 1 : 0);
      grid.sea = Uint8Array.from(grid.elev, z => z === 0 ? 1 : 0);
      var expected = combTerrain(grid, s.comb.blend);
      var out = await internal.runSmoothingStage(grid, s, {workers: 2});
      for (var i = 0; i < expected.length; i++) {
        if (!grid.valid[i]) assert(Number.isNaN(out.elev[i]));
        else if (grid.sea[i]) assert.strictEqual(out.elev[i], 0);
        else assert(Math.abs(out.elev[i] - expected[i]) < 1e-4, 'pixel ' + i);
      }
    });

    // Every stage runs on more than one tile (the sieve's cover whole blocks),
    // over steep terrain on the left and gentle terrain on the right, so the
    // skipped blocks and tiles of the sieve's blend are tested too; level 7
    // sieves on a coarse grid of 3 pixels, where the spline weights must not
    // depend on the position of a tile. A blur's running sums start at the
    // edge of its tile, which can rarely change the last bit of a float.
    it('levels 3-7 give the same output on tiles, with nodata', async function () {
      var w = 1700, h = 160;
      function terrain() {
        return makeElevationDataset(w, h, function(x, y) {
          if (x > 700 && x < 760 && y > 40 && y < 90) return null;
          return x < 850 ? 1500 * Math.sin(x / 13) * Math.cos(y / 17) + 30 * noise(x, y) :
            5 * Math.sin(x / 40) + noise(x, y);
        });
      }
      for (var level of [3, 4, 7]) {
        getCombStages(internal.getSmoothingSettings(level, {}, 20, null)).forEach(function(st) {
          assert(getTileLayout(w, h, 3, st.reach, st.align, st.coreAlign).length > 1, level + ' ' + st.stage);
        });
        var cmd = '-smooth-terrain ' + level + ' workers=';
        var main = await runOnDataset(terrain(), cmd + 0), tiled = await runOnDataset(terrain(), cmd + 3);
        var a = main.getLayers()[0].layer.raster.grid.samples, b = tiled.getLayers()[0].layer.raster.grid.samples;
        for (var i = 0; i < a.length; i++) {
          assert(Math.abs(a[i] - b[i]) < 1e-4, level + ': pixel ' + i + ': ' + a[i] + ' vs ' + b[i]);
        }
      }
    });

    it('the hillshade panel writes and reads levels 4-7', function () {
      var settings = Object.assign(getDefaultHillshadeSettings(), {smoothing: 5});
      assert.equal(getHillshadeCommand(settings, 1), '-hillshade opaque smoothing=5');
      assert.equal(readSavedHillshadeSettings({smoothing: 7}).smoothing, 7);
      assert.equal(readSavedHillshadeSettings({smoothing: 8}).smoothing, 0);
      assert.equal(readSavedHillshadeSettings({smoothing: 'h2'}).smoothing, 0);
    });
  });
});
