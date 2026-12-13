import assert from 'assert';
import { combSieved, generalizeTerrain } from '../src/rasters/mapshaper-terrain-generalize.mjs';
import { combAroundStructure, combTerrain, getCombStructure } from '../src/rasters/mapshaper-terrain-combing.mjs';

var CELL = 20;
// levels 4 and 7
var SIEVES = [
  {method: 'sieve', scale: 0.25, volume: 2400, blend: 0.35},
  {method: 'sieve', scale: 0.7, volume: 1700, blend: 1}
];

function makeGrid(w, h, fn) {
  var elev = new Float32Array(w * h), valid = null;
  for (var y = 0; y < h; y++) {
    for (var x = 0; x < w; x++) {
      var z = fn(x, y);
      if (z === null) {
        valid = valid || new Uint8Array(w * h).fill(1);
        valid[y * w + x] = 0;
        z = -9999;
      }
      elev[y * w + x] = z;
    }
  }
  return {elev: elev, valid: valid, width: w, height: h,
    cellWidths: new Float64Array(h).fill(CELL), cellHeights: new Float64Array(h).fill(CELL)};
}

function noise(x, y) {
  var s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
}

describe('mapshaper-terrain-generalize.mjs', function () {

  it('texture and the sieve give finite elevations and keep nodata pixels', function () {
    var grid = makeGrid(160, 120, function(x, y) {
      if (x > 60 && x < 90 && y > 40 && y < 70) return null;
      return 800 + 300 * Math.sin(x / 17) * Math.cos(y / 13) + 20 * noise(x, y);
    });
    var texture = {method: 'texture', scale: 0.25, detail: 0.5, base: combTerrain(grid, 0.7)};
    SIEVES.concat(texture).forEach(function(opts) {
      var out = generalizeTerrain(grid, opts);
      assert.equal(out.length, grid.elev.length);
      for (var i = 0; i < out.length; i++) {
        if (!grid.valid[i]) assert.equal(out[i], -9999, opts.method);
        else assert(isFinite(out[i]), opts.method);
      }
    });
  });

  it('the values of nodata pixels do not affect the result', function () {
    function run(nodata, opts) {
      var grid = makeGrid(160, 120, function(x, y) {
        if (x > 60 && x < 90 && y > 40 && y < 70) return null;
        return 800 + 300 * Math.sin(x / 17) * Math.cos(y / 13) + 20 * noise(x, y);
      });
      for (var i = 0; i < grid.elev.length; i++) {
        if (!grid.valid[i]) grid.elev[i] = nodata;
      }
      var base = combTerrain(grid, 0.7);
      var out = generalizeTerrain(grid, Object.assign({base: base}, opts));
      return Array.from(out).filter(function(z, i) { return grid.valid[i]; });
    }
    SIEVES.concat({method: 'texture', scale: 0.25, detail: 0.5}).forEach(function(opts) {
      assert.deepEqual(run(-32768, opts), run(0, opts), opts.method);
    });
  });

  it('texture adds the combed detail to the base, in proportion to detail=', function () {
    var grid = makeGrid(120, 100, function(x, y) {
      return 800 + 300 * Math.sin(x / 17) * Math.cos(y / 13) + 20 * noise(x, y);
    });
    var base = combTerrain(grid, 0.7);
    var none = generalizeTerrain(grid, {method: 'texture', scale: 0.25, detail: 0, base: base});
    var half = generalizeTerrain(grid, {method: 'texture', scale: 0.25, detail: 0.5, base: base});
    var full = generalizeTerrain(grid, {method: 'texture', scale: 0.25, detail: 1, base: base});
    assert.deepEqual(Array.from(none), Array.from(base));
    for (var i = 0; i < base.length; i += 97) {
      assert(Math.abs(half[i] - (base[i] + full[i]) / 2) < 1e-3);
    }
  });

  it('the sieve is plain combing at blend= on gentle slopes', function () {
    var grid = makeGrid(160, 120, function(x, y) {
      return 300 + 10 * Math.sin(x / 9) * Math.cos(y / 7) + 3 * noise(x, y);
    });
    var out = generalizeTerrain(grid, {method: 'sieve', scale: 0.5, volume: 3000, blend: 0.7});
    assert.deepEqual(Array.from(out), Array.from(combTerrain(grid, 0.7)));
  });

  it('cropped combs match blending two full surfaces, including off-grid transitions', function () {
    var w = 391, h = 303, opts = SIEVES[0];
    var grid = makeGrid(w, h, function(x, y) {
      return 300 + 70 * Math.sin(x / 9) * Math.cos(y / 7) + 3 * noise(x, y);
    });
    for (var y = 0; y < h; y++) grid.cellWidths[y] += y / 20;
    var st = getCombStructure(grid, opts.scale);
    var original = grid.elev.slice();
    var gentle = combTerrain(grid, opts.blend);
    var steep = combAroundStructure(original, st.S, w, h, st.cells, opts.scale);
    // Crop first one comb, then the other, on both axes. Include holes
    // where just one surface is used inside the blended region.
    var weights = Float32Array.from(original, function(z, i) {
      var x = i % w, y = Math.floor(i / w);
      return x < 171 || y < 157 ? 1 : x > 221 || y > 187 ? 0 : (i % 5) / 4;
    });
    for (var pass = 0; pass < 2; pass++) {
      var out = combSieved(grid, st.S, weights, grid.elev, opts, 2);
      for (var i = 0; i < out.length; i++) {
        var expected = gentle[i] + weights[i] * (steep[i] - gentle[i]);
        assert(Math.abs(out[i] - expected) < 1e-4, 'pixel ' + i);
        weights[i] = 1 - weights[i];
      }
    }
    assert.deepStrictEqual(grid.elev, original);
  });

  it('the sieve raises no lip around a mesa', function () {
    var top = 1000;
    var grid = makeGrid(200, 200, function(x, y) {
      var t = Math.min(1, Math.max(0, (60 - Math.hypot(x - 100, y - 100)) / 3));
      var base = 700 + 0.3 * x;
      return base + t * (top - base) + 2 * noise(x, y);
    });
    var out = generalizeTerrain(grid, SIEVES[1]);
    var max = -Infinity;
    for (var i = 0; i < out.length; i++) max = Math.max(max, out[i]);
    assert(max - top < 5, String(max - top));
  });

  it('the sieve removes a small bump on a steep slope and keeps a large hill', function () {
    var w = 256, h = 256;
    function hill(x, y) { return 600 * Math.exp(-((x - 90) ** 2 + (y - 128) ** 2) / (2 * 60 * 60)); }
    function bump(x, y) { return 20 * Math.exp(-((x - 200) ** 2 + (y - 60) ** 2) / (2 * 3 * 3)); }
    var grid = makeGrid(w, h, function(x, y) { return 1000 + 15 * x + hill(x, y) + bump(x, y); });
    var out = generalizeTerrain(grid, SIEVES[1]);
    var at = function(x, y) { return out[y * w + x] - 1000 - 15 * x; };
    // height above the mean of a ring around it
    var prominence = function(a, x, y) {
      var ring = 0;
      for (var k = 0; k < 16; k++) {
        var t = k * Math.PI / 8;
        ring += a(Math.round(x + 10 * Math.cos(t)), Math.round(y + 10 * Math.sin(t))) / 16;
      }
      return a(x, y) - ring;
    };
    var input = function(x, y) { return grid.elev[y * w + x] - 1000 - 15 * x; };
    assert(prominence(input, 200, 60) > 15);
    assert(Math.abs(prominence(at, 200, 60)) < 2, String(prominence(at, 200, 60)));
    assert(at(90, 128) > 0.8 * 600, String(at(90, 128)));
  });
});
