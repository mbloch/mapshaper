import { blurFloatChannel, getBlurReach } from './mapshaper-box-blur';
import { copyTile, pasteTileCore } from './mapshaper-raster-tiles';
import { getCombAlignment, getCombAroundReach, getCombBasis, getCombReach, getCombStructure,
  getStructureReach, getStructureSurface, combAroundStructure, getRowCellSizes, getSlopeTangents,
  getFilledElevations } from './mapshaper-terrain-combing';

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
  var base = opts.base;
  var combed, i;
  if (grid.valid) {
    base = Float32Array.from(base);
    for (i = 0; i < base.length; i++) {
      if (!grid.valid[i]) base[i] = st.z[i];
    }
  }
  combed = combAroundStructure(st.z, base, grid.width, grid.height, st.cells, opts.scale);
  for (i = 0; i < base.length; i++) combed[i] = base[i] + opts.detail * (combed[i] - base[i]);
  return combed;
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

// The sieve in four stages, which can run on tiles: the structure surface,
// the steepness of the blend (getSieveStructure() computes both), the sieved terrain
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
// {structure, structureAlign, steepness, sieve, block: tile cores must start on
// multiples of this, comb, combAlign}
export function getSieveTiling(opts) {
  var comb = getCombAroundReach(opts.scale);
  return {
    structure: getStructureReach(opts.scale),
    structureAlign: getCombAlignment(opts.scale),
    steepness: getBlurReach(SIEVE_BLEND.slopeSigma) + 1,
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
  var out = Float32Array.from(S), work;
  var origin = grid.origin || {x: 0, y: 0};
  var core = grid.core || {x0: 0, y0: 0, x1: w, y1: h};
  var B = SIEVE_BLOCK, M = getSieveMargin(s), R = getCombAroundReach(s);
  var bx, by, x0, y0, x1, y1, cell, volume, win, x, y, i;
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
      if (!work) work = getSieveWorkspace(Math.min(w, B + 2 * M), Math.min(h, B + 2 * M));
      win = sieveWindow(st.z, S, w, Math.max(0, x0 - M), Math.max(0, y0 - M),
        Math.min(w, x1 + M), Math.min(h, y1 + M), volume, work);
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
// Only the core of a tile is used. Each comb needs its own margin around
// the pixels that use it. No steepness grid means entirely gentle terrain.
export function combSieved(grid, S, steepness, sieved, opts, margin = 0) {
  var w = grid.width, h = grid.height;
  var core = grid.core || {x0: 0, y0: 0, x1: w, y1: h};
  var a = steepness && getCombBounds(steepness, w, core, true);
  var b = steepness ? getCombBounds(steepness, w, core, false) : core;
  var cells = getRowCellSizes(grid);
  var steep, gentle, out, x, y, i, j, t;
  if (a) {
    a = padWindow(a, w, h, getCombAroundReach(opts.scale) + margin, 1);
    steep = combAroundStructure(crop(sieved, w, a), crop(S, w, a), a.xb - a.xa, a.yb - a.ya,
      cells.subarray(a.ya, a.yb), opts.scale);
  }
  if (b) {
    b = padWindow(b, w, h, getCombAroundReach(opts.blend) + margin, 1);
    gentle = combGentleWindow(grid, b, cells, opts.blend);
  }
  if (!gentle && steep.length == w * h) return keepInvalidPixels(steep, grid);
  // Start with the gentle result, then replace or blend in steep pixels.
  out = gentle && gentle.length == w * h ? gentle : new Float32Array(w * h);
  if (gentle && gentle !== out) pasteTileCore(out, w, b, gentle);
  if (steep) {
    for (y = a.y0; y < a.y1; y++) {
      j = (y - a.ya) * (a.xb - a.xa) + a.x0 - a.xa;
      for (x = a.x0, i = y * w + x; x < a.x1; x++, i++, j++) {
        t = steepness[i];
        if (t >= 1) out[i] = steep[j];
        else if (t > 0) out[i] += t * (steep[j] - out[i]);
      }
    }
  }
  return keepInvalidPixels(out, grid);
}

// Only the coarse FPS needs the outer, aligned margin. Comb the detail
// on the smaller window, just as we do for the sieved surface.
function combGentleWindow(grid, b, cells, scale) {
  var w = grid.width;
  var outer = padWindow({x0: b.xa, x1: b.xb, y0: b.ya, y1: b.yb},
    w, grid.height, getStructureReach(scale), getCombAlignment(scale));
  var z = grid.filled || getFilledElevations(grid) || grid.elev;
  var S = getStructureSurface(crop(z, w, outer), outer.xb - outer.xa, outer.yb - outer.ya,
    cells.subarray(outer.ya, outer.yb), scale);
  var inner = {xa: b.xa - outer.xa, xb: b.xb - outer.xa, ya: b.ya - outer.ya, yb: b.yb - outer.ya};
  return combAroundStructure(crop(z, w, b), crop(S, outer.xb - outer.xa, inner),
    b.xb - b.xa, b.yb - b.ya, cells.subarray(b.ya, b.yb), scale);
}

function crop(src, width, tile) {
  return (tile.xb - tile.xa) * (tile.yb - tile.ya) == src.length ? src : copyTile(src, width, tile);
}

// Bounding box of the core pixels that use this comb.
function getCombBounds(weights, w, core, steep) {
  var x0 = core.x1, x1 = core.x0, y0 = core.y1, y1 = core.y0;
  for (var y = core.y0; y < core.y1; y++) {
    for (var x = core.x0, i = y * w + x; x < core.x1; x++, i++) {
      if (steep ? weights[i] > 0 : !(weights[i] >= 1)) {
        if (x < x0) x0 = x;
        if (x >= x1) x1 = x + 1;
        if (y < y0) y0 = y;
        y1 = y + 1;
      }
    }
  }
  return x0 < x1 ? {x0, x1, y0, y1} : null;
}

// The enclosing tile already starts on the plain comb's coarse grid.
function padWindow(bounds, w, h, reach, align) {
  var {x0, x1, y0, y1} = bounds;
  return {
    x0, x1, y0, y1,
    xa: Math.max(0, Math.floor((x0 - reach) / align) * align), xb: Math.min(w, x1 + reach),
    ya: Math.max(0, Math.floor((y0 - reach) / align) * align), yb: Math.min(h, y1 + reach)
  };
}

function getSieveMargin(scale) {
  return Math.ceil(SIEVE_MARGIN * scale);
}

// Shared by both passes of every window of one tile. Even at level 7 a
// window is at most 1022 x 1022, so integer pixel counts fit in Uint32.
function getSieveWorkspace(w, h) {
  var n = (w + 2) * (h + 2);
  return {
    q: new Int32Array(n), order: new Int32Array(w * h),
    parent: new Int32Array(n), full: new Uint8Array(n),
    area: new Uint32Array(n), sum: new Float64Array(n)
  };
}

// Volume opening and closing of the quantized detail in xa-xb, ya-yb
// Returns {q, w, xa, ya}: the window, with the border of volumeOpening(), of
// width w, starting at xa, ya
function sieveWindow(z, S, w, xa, ya, xb, yb, volume, work) {
  var ww = xb - xa + 2, hh = yb - ya + 2, win = work.q, y, i, j, end;
  for (y = ya; y < yb; y++) {
    j = (y - ya + 1) * ww + 1;
    end = y * w + xb;
    for (i = y * w + xa; i < end; i++) win[j++] = Math.round((z[i] - S[i]) / SIEVE_QUANTUM);
  }
  // Each opening negates its result: the second is a closing.
  volumeOpening(win, ww, hh, volume, work);
  volumeOpening(win, ww, hh, volume, work);
  return {q: win, w: ww, xa: xa - 1, ya: ya - 1};
}

// The weight of the sieved terrain in the blend: 0 where the slope of @S is
// gentle, 1 where it is steep
export function getSteepness(S, w, h, cells, exaggeration) {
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

var DX8 = [1, 1, 0, -1, -1, -1, 0, 1];
var DY8 = [0, 1, 1, 1, 0, -1, -1, -1];

// Lowers each peak of @q whose volume above its level is below @volume to the
// highest level at which its connected region (8-neighbors) has at least that
// volume (union-find, after Meijster and Wilkinson)
// @q has an unused one-pixel border (so neighbors need no bounds checks).
// Replaces its interior with the negative of the opened surface.
function volumeOpening(q, w, h, volume, work) {
  var n = w * h;
  var order = sortInterior(q, w, h, work.order);
  var parent = work.parent.fill(-1, 0, n);
  var area = work.area, sum = work.sum;
  var full = work.full.fill(0, 0, n);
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
  // In reverse visitation order parents have already been reconstructed.
  for (k = 0; k < order.length; k++) {
    pix = order[k];
    q[pix] = parent[pix] == pix ? -q[pix] : q[parent[pix]];
  }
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
function sortInterior(q, w, h, indices) {
  var min = Infinity, max = -Infinity, x, y, i, k;
  for (y = 1; y < h - 1; y++) {
    for (x = 1, i = y * w + 1; x < w - 1; x++, i++) {
      if (q[i] < min) min = q[i];
      if (q[i] > max) max = q[i];
    }
  }
  var counts = new Int32Array(max - min + 2);
  var order = indices.subarray(0, (w - 2) * (h - 2));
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
