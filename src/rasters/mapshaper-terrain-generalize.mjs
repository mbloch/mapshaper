import { blurFloatChannel, getBlurReach } from './mapshaper-box-blur';
import { getCombAlignment, getCombAroundReach, getCombBasis, getCombReach, getCombStructure,
  getStructureReach, combAroundStructure, combTerrain, getSlopeTangents } from './mapshaper-terrain-combing';

// The generalizations of smoothing levels 3-7 (see
// mapshaper-terrain-smoothing-options.mjs), which build on combing (see
// mapshaper-terrain-combing.mjs). Both can run on tiles.
//
// texture (level 3): an FPS level's result, with some of the detail it
//   removed combed and added back.
// sieve (levels 4-7): removes the peaks and pits of the detail (the terrain
//   minus the structure surface) whose volume is below a threshold, with
//   volume openings and closings, which leave larger landforms with their
//   edges; then combs the result. Used on steep terrain, blended with plain
//   combing on gentle terrain.

// @opts.method 'sieve' or 'texture'; @opts.scale; other options of each method
// Returns Float32Array of elevations; invalid pixels keep their values
export function generalizeTerrain(grid, opts) {
  var out = opts.method == 'sieve' ? sieveTerrain(grid, opts) :
    opts.method == 'texture' ? textureTerrain(grid, opts) : null;
  if (!out) throw new Error('Unknown generalization: ' + opts.method);
  return keepInvalidPixels(out, grid);
}

function keepInvalidPixels(out, grid) {
  if (grid.valid) {
    for (var i = 0; i < out.length; i++) {
      if (!grid.valid[i]) out[i] = grid.elev[i];
    }
  }
  return out;
}

// ---- texture ----

// @opts.base an FPS level's result, which keeps crests sharp but leaves
// slopes planar (facets); detail: the share of the detail it removed (z -
// base), combed at @opts.scale, that is added back, which restores the ribs
// and gullies of the slopes
// The base keeps the input's values at invalid pixels (e.g. nodata), so they
// take the filled elevations, with no detail.
function textureTerrain(grid, opts) {
  var st = getCombBasis(grid);
  var base = Float32Array.from(opts.base);
  var combed, i;
  if (grid.valid) {
    for (i = 0; i < base.length; i++) {
      if (!grid.valid[i]) base[i] = st.z[i];
    }
  }
  combed = combAroundStructure(st.z, base, grid.width, grid.height, st.cells, opts.scale);
  for (i = 0; i < base.length; i++) base[i] += opts.detail * (combed[i] - base[i]);
  return base;
}

// Reach of texture, given the base (for tiling)
export function getTextureTerrainReach(opts) {
  return getCombAroundReach(opts.scale);
}

// ---- sieve ----

// @opts.volume: of the peaks and pits that are removed, in pixels times
// pixels times the elevation of a pixel's width (scaled by the cube of
// @opts.scale). The sieve works on elevations rounded to this step.
var SIEVE_QUANTUM = 0.01;
// @opts.blend (a comb scale): the sieved terrain is used on steep slopes, and
// plain combing at that scale on gentle ones, where the sieve removes low
// landforms that stand out from their surroundings. Slopes in degrees: the
// mean steepness of the exaggerated structure surface within about
// slopeSigma pixels, which tells mountains from lowlands (unlike the slope of
// a blurred surface, it doesn't vanish on crests and valley floors).
var SIEVE_BLEND = {slopes: [8, 20], slopeSigma: 40};

// The sieve works on fixed blocks of the whole grid, each with a margin
// (times @opts.scale), and keeps the result in the block; so its result
// doesn't depend on tiling. A landform that reaches past the margin can be cut
// short, and removed; at this margin, the result differs from sieving the
// whole grid by more than 1 cm at under 0.2% of pixels (and at most about
// 1 m), on 5-30 m DEMs.
var SIEVE_BLOCK = 768, SIEVE_MARGIN = 180;

// The sieve in three stages, which can run on tiles: the structure surface
// and the steepness of the blend (getSieveStructure()), the sieved terrain
// (sieveAroundStructure()), and the combed, and blended, result
// (combSieved()). A tile's grid needs .filled (see getCombInput() in
// mapshaper-hillshade-stages.mjs), .origin and .core. The sieve and the
// combing of the sieved terrain are skipped where all the terrain within
// their reach is gentle, and the plain combing where it is all steep.
// The landforms that the sieve keeps keep their fine texture and their
// ragged edges (contours of the rough detail), which shade as welts.
// Combing removes both, and the sieve has removed the small landforms that
// combing alone would keep.
function sieveTerrain(grid, opts) {
  var st = getSieveStructure(grid, opts);
  var sieved = sieveAroundStructure(grid, st.S, st.steepness, opts);
  return combSieved(grid, st.S, st.steepness, sieved, opts);
}

// Reaches of the stages of the sieve, and the alignment of their tiles:
// {structure, structureAlign, sieve, block: tile cores must start on
// multiples of this, comb, combAlign}
export function getSieveTiling(opts) {
  var comb = getCombAroundReach(opts.scale);
  return {
    structure: getStructureReach(opts.scale) + getBlurReach(SIEVE_BLEND.slopeSigma) + 1,
    structureAlign: getCombAlignment(opts.scale),
    // a block is skipped if no steep terrain is within comb's reach
    sieve: Math.max(getSieveMargin(opts.scale), comb),
    block: SIEVE_BLOCK,
    comb: Math.max(comb, getCombReach(opts.blend)),
    combAlign: getCombAlignment(opts.blend)
  };
}

// Returns {S, steepness}: steepness is the weight of the sieved terrain in
// the blend, from 0 (gentle) to 1 (steep)
export function getSieveStructure(grid, opts) {
  var st = getCombStructure(grid, opts.scale);
  return {S: st.S, steepness: getSteepness(st.S, grid.width, grid.height, st.cells, opts.exaggeration)};
}

// @S, @steepness from getSieveStructure()
// Returns the sieved terrain, within the blocks that meet the core of the
// tile and are not skipped (the rest is @S)
export function sieveAroundStructure(grid, S, steepness, opts) {
  var w = grid.width, h = grid.height, s = opts.scale;
  var st = getCombBasis(grid);
  var z = st.z, q = new Int32Array(w * h), out = Float32Array.from(S);
  var origin = grid.origin || {x: 0, y: 0};
  var core = grid.core || {x0: 0, y0: 0, x1: w, y1: h};
  var B = SIEVE_BLOCK, M = getSieveMargin(s), R = getCombAroundReach(s);
  var bx, by, x0, y0, x1, y1, cell, volume, win, x, y, i;
  for (i = 0; i < q.length; i++) q[i] = Math.round((z[i] - S[i]) / SIEVE_QUANTUM);
  for (by = Math.floor((origin.y + core.y0) / B) * B - origin.y; by < core.y1; by += B) {
    for (bx = Math.floor((origin.x + core.x0) / B) * B - origin.x; bx < core.x1; bx += B) {
      x0 = Math.max(0, bx);
      y0 = Math.max(0, by);
      x1 = Math.min(w, bx + B);
      y1 = Math.min(h, by + B);
      if (!anyAbove(steepness, w, Math.max(0, x0 - R), Math.max(0, y0 - R),
        Math.min(w, x1 + R), Math.min(h, y1 + R), 0)) continue;
      cell = st.cells[(y0 + y1 - 1) >> 1];
      volume = opts.volume * s * s * s * cell / SIEVE_QUANTUM;
      win = sieveWindow(q, w, h, Math.max(0, x0 - M), Math.max(0, y0 - M),
        Math.min(w, x1 + M), Math.min(h, y1 + M), volume);
      for (y = y0; y < y1; y++) {
        for (x = x0; x < x1; x++) {
          i = y * w + x;
          out[i] = S[i] + win.q[(y - win.ya) * win.w + x - win.xa] * SIEVE_QUANTUM;
        }
      }
    }
  }
  return out;
}

// @S, @steepness, @sieved from getSieveStructure() and sieveAroundStructure()
export function combSieved(grid, S, steepness, sieved, opts) {
  var w = grid.width, h = grid.height;
  var core = grid.core || {x0: 0, y0: 0, x1: w, y1: h};
  var cells = getCombBasis(grid).cells;
  var steep = anyAbove(steepness, w, core.x0, core.y0, core.x1, core.y1, 0) ?
    combAroundStructure(sieved, S, w, h, cells, opts.scale) : null;
  var gentle = !allAtLeast(steepness, w, core.x0, core.y0, core.x1, core.y1, 1) ?
    combTerrain(grid, opts.blend) : null;
  var t;
  if (steep && gentle) {
    for (var i = 0; i < steep.length; i++) {
      t = steepness[i];
      if (t >= 1) gentle[i] = steep[i];
      else if (t > 0) gentle[i] += t * (steep[i] - gentle[i]);
    }
  }
  return keepInvalidPixels(gentle || steep, grid);
}

function getSieveMargin(scale) {
  return Math.ceil(SIEVE_MARGIN * scale);
}

// Volume opening and closing of the window xa-xb, ya-yb of @q
// Returns {q, w, xa, ya}: the window, with the border of volumeOpening(), of
// width w, starting at xa, ya
function sieveWindow(q, w, h, xa, ya, xb, yb, volume) {
  var ww = xb - xa + 2, hh = yb - ya + 2, win = new Int32Array(ww * hh), y, i;
  for (y = ya; y < yb; y++) {
    i = y * w + xa;
    win.set(q.subarray(i, i + xb - xa), (y - ya + 1) * ww + 1);
  }
  win = volumeOpening(win, ww, hh, volume);
  for (i = 0; i < win.length; i++) win[i] = -win[i];
  win = volumeOpening(win, ww, hh, volume);
  for (i = 0; i < win.length; i++) win[i] = -win[i];
  return {q: win, w: ww, xa: xa - 1, ya: ya - 1};
}

// The weight of the sieved terrain in the blend: 0 where the slope of @S is
// gentle, 1 where it is steep
function getSteepness(S, w, h, cells, exaggeration) {
  var zf = exaggeration > 0 ? exaggeration : 1, p = SIEVE_BLEND;
  var t = blurFloatChannel(getSlopeTangents(S, w, h, cells), null, w, h, p.slopeSigma);
  for (var i = 0; i < t.length; i++) {
    t[i] = smoothstep(Math.atan(t[i] * zf) * 180 / Math.PI, p.slopes[0], p.slopes[1]);
  }
  return t;
}

// whether any value of @a in the rectangle xa-xb, ya-yb is above @v
function anyAbove(a, w, xa, ya, xb, yb, v) {
  for (var y = ya; y < yb; y++) {
    for (var i = y * w + xa, end = y * w + xb; i < end; i++) {
      if (a[i] > v) return true;
    }
  }
  return false;
}

function allAtLeast(a, w, xa, ya, xb, yb, v) {
  for (var y = ya; y < yb; y++) {
    for (var i = y * w + xa, end = y * w + xb; i < end; i++) {
      if (!(a[i] >= v)) return false;
    }
  }
  return true;
}

var DX8 = [1, 1, 0, -1, -1, -1, 0, 1];
var DY8 = [0, 1, 1, 1, 0, -1, -1, -1];

// Lowers each peak of @q whose volume above its level is below @volume to the
// highest level at which its connected region (8-neighbors) has at least that
// volume (union-find, after Meijster and Wilkinson)
// @q has a border of a pixel, which is never visited (so neighbors need no
//   bounds checks), and is 0 in the result
function volumeOpening(q, w, h, volume) {
  var n = w * h;
  var order = sortInterior(q, w, h);
  var parent = new Int32Array(n).fill(-1);
  var area = new Float64Array(n), sum = new Float64Array(n);
  var full = new Uint8Array(n), out = new Int32Array(n);
  var offsets = Int32Array.from(DX8, function(dx, d) { return DY8[d] * w + dx; });
  var k, pix, d, nb, r, level;
  for (k = order.length - 1; k >= 0; k--) {
    pix = order[k];
    level = q[pix];
    parent[pix] = pix;
    area[pix] = 1;
    sum[pix] = level;
    for (d = 0; d < 8; d++) {
      nb = pix + offsets[d];
      if (parent[nb] < 0) continue;
      r = findRoot(parent, nb);
      if (r == pix) continue;
      if (q[r] == level || !full[r] && sum[r] - area[r] * level < volume) {
        parent[r] = pix;
        area[pix] += area[r];
        sum[pix] += sum[r];
        if (full[r]) full[pix] = 1;
      } else {
        full[pix] = 1;
      }
    }
  }
  for (k = 0; k < order.length; k++) {
    pix = order[k];
    out[pix] = parent[pix] == pix ? q[pix] : out[parent[pix]];
  }
  return out;
}

function findRoot(parent, i) {
  var root = i, next;
  while (parent[root] != root) root = parent[root];
  while (parent[i] != root) {
    next = parent[i];
    parent[i] = root;
    i = next;
  }
  return root;
}

// Indices of @q, without its border of a pixel, in ascending order of value
// (and of index, among equal values)
function sortInterior(q, w, h) {
  var min = Infinity, max = -Infinity, x, y, i, k;
  for (y = 1; y < h - 1; y++) {
    for (x = 1, i = y * w + 1; x < w - 1; x++, i++) {
      if (q[i] < min) min = q[i];
      if (q[i] > max) max = q[i];
    }
  }
  var counts = new Int32Array(max - min + 2);
  var order = new Int32Array((w - 2) * (h - 2));
  for (y = 1; y < h - 1; y++) {
    for (x = 1, i = y * w + 1; x < w - 1; x++, i++) counts[q[i] - min + 1]++;
  }
  for (k = 1; k < counts.length; k++) counts[k] += counts[k - 1];
  for (y = 1; y < h - 1; y++) {
    for (x = 1, i = y * w + 1; x < w - 1; x++, i++) order[counts[q[i] - min]++] = i;
  }
  return order;
}

function smoothstep(v, lo, hi) {
  var t = hi > lo ? (v - lo) / (hi - lo) : v >= hi ? 1 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
}
