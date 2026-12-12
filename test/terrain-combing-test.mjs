import api from '../mapshaper.js';
import assert from 'assert';
import { combTerrain, getCoherence, getCombAlignment, getCombReach } from '../src/rasters/mapshaper-terrain-combing.mjs';
import { restoreSelectedLandforms } from '../src/rasters/mapshaper-terrain-landforms.mjs';
import { blurFloatChannel } from '../src/rasters/mapshaper-box-blur.mjs';
import { copyTile, getTileLayout, pasteTileCore } from '../src/rasters/mapshaper-raster-tiles.mjs';
import { getCombInput } from '../src/rasters/mapshaper-hillshade-stages.mjs';
import { parseSmoothingLevel } from '../src/rasters/mapshaper-terrain-smoothing-options.mjs';
import { getHillshadeCommand, readSavedHillshadeSettings, getDefaultHillshadeSettings } from '../src/gui/gui-hillshade-settings.mjs';

var internal = api.internal;
var CELL = 20;
var SCALES = [0.35, 0.5, 0.7, 1];
var LEVELS = [4, 5, 6, 7];
var RIDGE_LEVELS = ['6-ridge', '7-ridge'];
var LANDFORM_LEVELS = ['7-wide', '7-select'];

function getScale(level) {
  return internal.getSmoothingSettings(level, {}, 20, null).comb.scale;
}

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

    it('narrows a two-sided ridge without restoring fine texture along it', function () {
      var n = 161, mid = 80;
      var ridge = makeGrid(n, n, (x, y) => 2000 - 20 * Math.abs(x - mid) - 2 * y + 5 * (-1)**y);
      for (var scale of [0.7, 1]) {
        var base = combTerrain(ridge, scale), trial = combTerrain(ridge, scale, true);
        var i = mid * n + mid;
        // More relief across the center; no doubled crest or along-ridge teeth.
        assert(trial[i] - trial[i+2] > 1.15 * (base[i] - base[i+2]));
        for (var x = 1; x <= 16; x++) assert(trial[i+x] < trial[i+x-1]);
        assert(Math.abs(trial[i-n] + trial[i+n] - 2*trial[i]) < 0.1);
        assert.equal(trial[i+32], base[i+32], 'untouched face');
      }
    });

    it('does not sharpen a valley, gentle ridge or one-sided cliff break', function () {
      var n = 128;
      for (var fn of [x => 20 * Math.abs(x-64), x => -0.5 * Math.abs(x-64),
        x => 500 - 200 * Math.min(1, Math.max(0, (x-60)/6))]) {
        var g = makeGrid(n, n, fn), base = combTerrain(g, 1), trial = combTerrain(g, 1, true);
        assert.deepEqual(rowValues(trial, n, 64, 48, 80), rowValues(base, n, 64, 48, 80));
      }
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
      assert.equal(tiles[0].xb, 349);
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

  describe('selection on the wide control', function () {
    it('recovers the cross-sections of a long rib and gully, not a higher but short bump', function () {
      var w = 384, h = 256, cy = 128;
      var raw = makeGrid(w, h, (x, y) => 700 - 0.4*y + 0.15*x +
        48*Math.exp(-0.5*((x-80)/8)**2) - 36*Math.exp(-0.5*((x-168)/9)**2) +
        80*Math.exp(-0.5*((x-295)/8)**2 - 0.5*((y-cy)/7)**2)).elev;
      var wide = blurFloatChannel(raw.slice(), null, w, h, 13);
      var selected = wide.slice();
      restoreSelectedLandforms(raw, selected, w, h);
      for (var x of [72, 76, 80, 168, 175]) {
        var i = cy*w+x;
        // A substantial fraction of the removed relief comes back on the flanks;
        // neither the rib nor the gully overshoots its input elevation.
        var fraction = (selected[i]-wide[i]) / (raw[i]-wide[i]);
        assert(fraction > 1/3 && fraction <= 1, x + ': ' + fraction);
      }
      for (var x = 245; x < 309; x++) assert.equal(selected[cy*w+x], wide[cy*w+x]);
    });

    it('does not reintroduce a pattern from the fine grid if it is absent on the coarse grid', function () {
      var w = 180, h = 120, wide = makeGrid(w, h, (x, y) => 600 + x*0.25 - y).elev;
      var raw = Float32Array.from(wide, (z, i) => z + 25*Math.cos(i%w*Math.PI/6));
      var selected = wide.slice();
      restoreSelectedLandforms(raw, selected, w, h);
      assert.deepEqual(rowValues(selected,w,60,55,125), rowValues(wide,w,60,55,125));
    });
  });

  describe('comb levels of smoothing', function () {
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

    it('levels 4-7 comb, at growing scales, without FPS', function () {
      LEVELS.forEach(function(level, i) {
        var s = internal.getSmoothingSettings(level, {}, 20, null);
        assert.strictEqual(s.fps, null);
        assert.deepEqual(s.comb, {scale: SCALES[i]});
      });
      assert.equal(parseSmoothingLevel('7', 'smoothing=', 0), 7);
      for (var val of ['8', 'h2', 'c']) {
        assert.throws(function() { parseSmoothingLevel(val, 'smoothing=', 0); }, /0 \(off\) to 7/, val);
      }
    });

    it('-smooth-terrain then -hillshade is the same as smoothing=', async function () {
      for (var level of LEVELS.concat(RIDGE_LEVELS, LANDFORM_LEVELS)) {
        assert.deepEqual(getAlpha(await runOnDataset(dem(), '-smooth-terrain ' + level + ' -hillshade')),
          getAlpha(await runOnDataset(dem(), '-hillshade smoothing=' + level)), level);
      }
    });

    it('-smooth-terrain records only the level', async function () {
      for (var level of [6].concat(RIDGE_LEVELS, LANDFORM_LEVELS)) {
        var catalog = await runOnDataset(dem(), '-smooth-terrain ' + level);
        assert.deepEqual(catalog.getLayers()[0].layer.raster.derivation.terrain_smoothing, {level});
      }
    });

    it('-smooth-terrain rejects FPS options at the comb levels', async function () {
      for (var opt of ['fps-passes=2', 'fps-pre-blur=0', 'maximum-change=50']) {
        await assert.rejects(runOnDataset(dem(), '-smooth-terrain 5 ' + opt), /levels 1-3/, opt);
      }
    });

    it('workers give the same output as the main thread', async function () {
      for (var level of LEVELS) {
        var main = await runOnDataset(dem(), '-hillshade smoothing=' + level + ' workers=0');
        var workers = await runOnDataset(dem(), '-hillshade smoothing=' + level + ' workers=2');
        assert.deepEqual(getAlpha(workers), getAlpha(main), level);
      }
    });

    it('workers give the same output as the main thread, on tiles, with nodata', async function () {
      var w = 480, h = 360;
      function terrain() {
        return makeElevationDataset(w, h, function(x, y) {
          if (x > 140 && x < 340 && y > 90 && y < 270) return null;
          return 300 * Math.sin(x / 19) * Math.cos(y / 23) + 40 * Math.sin((x * 3 + y) / 7);
        });
      }
      for (var level of [4, 5]) {
        var scale = getScale(level);
        assert(getTileLayout(w, h, 4, getCombReach(scale), getCombAlignment(scale)).length > 1, level);
        var main = await runOnDataset(terrain(), '-hillshade smoothing=' + level + ' workers=0');
        var workers = await runOnDataset(terrain(), '-hillshade smoothing=' + level + ' workers=4');
        assert.deepEqual(getAlpha(workers), getAlpha(main), level);
      }
    });

    it('trial tiles match the untiled DEM across a crest and a nodata hole', async function () {
      var w, h = 104, mid;
      function terrain() {
        return makeElevationDataset(w, h, (x, y) => x > mid-8 && x < mid+2 && y < 25 ? null :
          8000 - 70 * Math.abs(x - mid + 0.25*y) + 60 * Math.cos(y/11));
      }
      for (var level of RIDGE_LEVELS.concat(LANDFORM_LEVELS)) {
        var c = internal.getSmoothingSettings(level, {}, 20, null).comb;
        var reach = getCombReach(c.scale, c.narrowRidges, c.selectFeatures) + 2;
        w = 2*reach + 221;
        mid = Math.ceil(w/2);
        assert(getTileLayout(w, h, 2, reach, getCombAlignment(c.scale)).length > 1);
        var cmd = '-smooth-terrain ' + level + ' workers=';
        var main = await runOnDataset(terrain(), cmd + 0), tiled = await runOnDataset(terrain(), cmd + 2);
        assert.deepEqual(tiled.getLayers()[0].layer.raster.grid.samples, main.getLayers()[0].layer.raster.grid.samples);
      }
    });

    it('the hillshade panel writes and reads the comb levels', function () {
      var settings = Object.assign(getDefaultHillshadeSettings(), {smoothing: 5});
      assert.equal(getHillshadeCommand(settings, 1), '-hillshade opaque smoothing=5');
      assert.equal(readSavedHillshadeSettings({smoothing: 7}).smoothing, 7);
      assert.equal(readSavedHillshadeSettings({smoothing: 8}).smoothing, 0);
      assert.equal(readSavedHillshadeSettings({smoothing: 'h2'}).smoothing, 0);
    });
  });
});
