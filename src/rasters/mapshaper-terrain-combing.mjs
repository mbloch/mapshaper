import { blurFloatChannel, getBlurReach } from './mapshaper-box-blur';
import { featurePreservingSmooth, getFpsReach } from './mapshaper-terrain-smoothing';

// "Combing": the generalization of smoothing levels 3-7 (with texture and the
// sieve, see mapshaper-terrain-generalize.mjs), which keeps the ribs and
// gullies running down mountain slopes, as manual relief shading does, while
// removing the roughness between them.
//
// A smooth structure surface S keeps the large forms (FPS on a coarser grid,
// so it removes much more than the FPS levels). It isn't blurred or mixed
// with a blur of z, which would round crests, or clamped to the local range
// of z, which leaves divots on smooth slopes and lips along cliff rims
// without that blur. The detail it removes, z - S,
// is blurred to the width of a rib and then averaged along the fall lines of S
// with a straight oriented kernel. That keeps detail that varies across the
// fall lines (ribs, gullies) and averages away detail that varies along them
// (bumps, benches). The kernel is the same in both directions along its axis,
// so the result has no seams at crests and valley axes, where the fall lines
// reverse. The combed detail is added back to S, strengthened on steep slopes.
//
// Combing alone would remove cliffs and benches, which vary along the fall
// lines too, and misbehaves at peaks and saddles, where the fall lines have no
// clear direction. So it is blended with a direction-neutral blur of the
// detail, which is used where the fall lines have no clear direction, or where
// the detail varies more along them than across them (cliffs, benches,
// crests).
//
// Distances are in pixels, multiplied by a scale (1 for the gentle terrain of
// level 7), and were tuned on 5 m to 500 m DEMs at native resolution.

// structure surface
// The coarse grid's factor is rounded after scaling, but is at least 2 (FPS on
// the full grid is slow), and the FPS radius is scaled to make up for the
// rounding.
var COARSE_FACTOR = 4;
var COARSE_FPS = {rounds: 3, threshold: 60, radius: 6}; // in coarse pixels
// comb
var RIB_SIGMA = 6;
var COMB_LENGTH = 40; // half-length of the kernel
// The detail is blurred to RIB_SIGMA before it is combed, so samples along
// the kernel can be this fraction of RIB_SIGMA apart (at least a pixel)
var COMB_SPACING = 1 / 3;
var AXIS_SIGMA = 8; // smoothing of the structure tensor of S
var POST_SIGMA = 1.5;
// The gain strengthens the combed detail at the scale of ribs; detail broader
// than BROAD_SIGMA (the residual hump of a summit or crest) is added unchanged.
var BROAD_SIGMA = 12;
var GAIN = 2.2; // on steep slopes ...
var GENTLE_GAIN = 0.4; // ... times this on gentle ones
var GAIN_SLOPES = [6, 20]; // degrees
// The gain has to vary more gradually than summits and crests: a dip in the
// gain at a flat summit or crest of S, under its positive detail, shades as
// a pit or a doubled crest line.
var GAIN_SLOPE_SIGMA = 25;
// The neutral blur is a blur of z, with no gain: like any sharpening, the
// gain (and z - S, which sharpens S) overshoot steps, raising a lip along
// cliff rims.
var NEUTRAL_SIGMA = 4;
var COHERENCE_RANGE = [0.2, 0.5];
// the fraction of the detail's gradient energy that runs across the fall lines
var ACROSS_RANGE = [0.3, 0.6];
var ACROSS_SIGMA = 12;
var WEIGHT_SIGMA = 8;
// Below this mean squared gradient (m^2, for a rise of 1 mm per pixel), the
// fall lines have no direction
var FLAT_TRACE = 1e-6;

// @grid {elev, valid, sea, width, height, cellWidths, cellHeights}
// @scale multiplies every distance
// Returns Float32Array of elevations; invalid pixels keep their values
// @grid.filled optional, from getFilledElevations() on the whole grid, for a
//   tile; the fill reaches any distance
export function combTerrain(grid, scale) {
  var w = grid.width, h = grid.height;
  var st = getCombStructure(grid, scale);
  var out = comb(st.z, st.S, w, h, st.cells, scale);
  if (grid.valid) {
    for (var i = 0; i < out.length; i++) {
      if (!grid.valid[i]) out[i] = grid.elev[i];
    }
  }
  return out;
}

// The filled elevations, row cell sizes and structure surface of
// combTerrain() at @scale (for mapshaper-terrain-generalize.mjs)
export function getCombStructure(grid, scale) {
  var st = getCombBasis(grid);
  st.S = getStructureSurface(st.z, grid.width, grid.height, st.cells, scale);
  return st;
}

// The filled elevations (read-only) and row cell sizes of combTerrain()
export function getCombBasis(grid) {
  var z = grid.filled || getFilledElevations(grid) || grid.elev;
  return {z: z, cells: getRowCellSizes(grid)};
}

// combTerrain()'s combing of @z around a structure surface @S from
// getCombStructure()
export function combAroundStructure(z, S, w, h, cells, scale) {
  return comb(z, S, w, h, cells, scale);
}

// The elevations that combTerrain() works on, with invalid pixels filled in,
// or null if there are none
export function getFilledElevations(grid) {
  return grid.valid ? fillInvalidPixels(grid.elev, grid.valid, grid.width, grid.height) : null;
}

// How far, in pixels, the result of combTerrain() at a pixel depends on the
// elevations around it (for tiling)
export function getCombReach(scale) {
  return getDetailReach(scale, getStructureReach(scale));
}

// Reach of the structure surface of getCombStructure()
export function getStructureReach(scale) {
  var p = getCombParams(scale);
  // the B-spline reaches 2 coarse pixels, a coarse pixel spans one more, and
  // a tile's last block can be partial
  return p.factor * (getFpsReach(p.fps) + 4);
}

// Reach of combAroundStructure(), given the structure surface
export function getCombAroundReach(scale) {
  return getDetailReach(scale, 0);
}

function getDetailReach(scale, structure) {
  var s = scale;
  var detail = structure + getBlurReach(RIB_SIGMA * s);
  var axis = structure + 1 + getBlurReach(AXIS_SIGMA * s);
  var weights = Math.max(detail + 1 + getBlurReach(ACROSS_SIGMA * s), axis) + getBlurReach(WEIGHT_SIGMA * s);
  var spacing = getCombSpacing(s);
  var kernel = Math.ceil(Math.ceil(COMB_LENGTH * s / spacing) * spacing);
  var combed = Math.max(detail + kernel + 1, axis, weights,
    getBlurReach(NEUTRAL_SIGMA * s), structure) + getBlurReach(POST_SIGMA * s);
  return Math.max(combed + getBlurReach(BROAD_SIGMA * s), weights,
    structure + 1 + getBlurReach(GAIN_SLOPE_SIGMA * s));
}

function getCombSpacing(scale) {
  return Math.max(1, COMB_SPACING * RIB_SIGMA * scale);
}

// Tiles of combTerrain() must start on the coarse grid
export function getCombAlignment(scale) {
  return getCombParams(scale).factor;
}

function getCombParams(scale) {
  var factor = Math.max(2, Math.round(COARSE_FACTOR * scale));
  return {
    factor: factor,
    fps: Object.assign({}, COARSE_FPS, {radius: Math.round(COARSE_FPS.radius * COARSE_FACTOR * scale / factor)})
  };
}

// S plus the strengthened, combed detail of z - S, blended with a
// direction-neutral blur
function comb(z, S, w, h, cells, scale) {
  var n = z.length;
  var detail = new Float32Array(n);
  var tmp = new Float32Array(n);
  var axis, combed, weights, smooth, slope, i, gain;
  // The blurs share one scratch grid. Once the weights are computed the
  // detail buffer can hold the neutral blur, then the broad component.
  var neutral = detail, broad = detail;
  for (i = 0; i < n; i++) detail[i] = z[i] - S[i];
  blurFloatChannel(detail, null, w, h, RIB_SIGMA * scale, tmp);
  axis = getGradientAxis(S, w, h, AXIS_SIGMA * scale, tmp);
  combed = filterAlongAxis(detail, axis, w, h, COMB_LENGTH * scale, getCombSpacing(scale));
  weights = getCombWeights(detail, axis, w, h, scale, tmp);
  neutral.set(z);
  blurFloatChannel(neutral, null, w, h, NEUTRAL_SIGMA * scale, tmp);
  for (i = 0; i < n; i++) {
    neutral[i] -= S[i];
    combed[i] = neutral[i] + weights[i] * (combed[i] - neutral[i]);
  }
  blurFloatChannel(combed, null, w, h, POST_SIGMA * scale, tmp);
  broad.set(combed);
  blurFloatChannel(broad, null, w, h, BROAD_SIGMA * scale, tmp);
  // The coherence buffer is no longer needed. Keep S itself unchanged.
  smooth = axis.coherence;
  smooth.set(S);
  blurFloatChannel(smooth, null, w, h, GAIN_SLOPE_SIGMA * scale, tmp);
  slope = getSlopeDegrees(smooth, w, h, cells, tmp);
  for (i = 0; i < n; i++) {
    gain = GAIN * (GENTLE_GAIN + (1 - GENTLE_GAIN) * smoothstep(slope[i], GAIN_SLOPES[0], GAIN_SLOPES[1]));
    gain = 1 + weights[i] * (gain - 1);
    combed[i] = S[i] + broad[i] + gain * (combed[i] - broad[i]);
  }
  return combed;
}

// Weights of combing (0-1): high where the fall lines have a clear direction
// and @detail varies mostly across them (ribs and gullies)
// Consumes @axis: the gradient energies replace the axis components at
// each pixel after their last use, then the weights replace @across.
function getCombWeights(detail, axis, w, h, scale, tmp) {
  var n = detail.length;
  var across = axis.ux, total = axis.uy, weights = across;
  var x, y, i, gx, gy, a, share;
  for (y = 0; y < h; y++) {
    for (x = 0; x < w; x++) {
      i = y * w + x;
      gx = (detail[y * w + Math.min(w - 1, x + 1)] - detail[y * w + Math.max(0, x - 1)]) * 0.5;
      gy = (detail[Math.min(h - 1, y + 1) * w + x] - detail[Math.max(0, y - 1) * w + x]) * 0.5;
      a = gy * axis.ux[i] - gx * axis.uy[i];
      across[i] = a * a;
      total[i] = gx * gx + gy * gy;
    }
  }
  blurFloatChannel(across, null, w, h, ACROSS_SIGMA * scale, tmp);
  blurFloatChannel(total, null, w, h, ACROSS_SIGMA * scale, tmp);
  for (i = 0; i < n; i++) {
    share = total[i] > 0 ? across[i] / total[i] : 0;
    weights[i] = smoothstep(share, ACROSS_RANGE[0], ACROSS_RANGE[1]) *
      smoothstep(axis.coherence[i], COHERENCE_RANGE[0], COHERENCE_RANGE[1]);
  }
  return blurFloatChannel(weights, null, w, h, WEIGHT_SIGMA * scale, tmp);
}

// Coarse FPS on filled elevations, upsampled to the input grid.
export function getStructureSurface(z, w, h, cells, scale) {
  var p = getCombParams(scale);
  var f = p.factor;
  var coarse = downsample(z, w, h, cells, f);
  var smoothed = featurePreservingSmooth(coarse.elev, null, coarse.width, coarse.height,
    coarse.cells, coarse.cells, 1, p.fps);
  return upsample(smoothed, coarse.width, coarse.height, w, h, f);
}

// Averages @src along the axis of @axis at each pixel, with a straight
// Gaussian kernel of half-length @len (shortened where the axis is
// ambiguous)
// @spacing of the samples, in pixels (at least 1)
function filterAlongAxis(src, axis, w, h, len, spacing) {
  var out = new Float32Array(src.length);
  var x, y, i, n, vx, vy, sum, wsum, k, wt, a, a2, step, reach;
  for (y = 0; y < h; y++) {
    for (x = 0; x < w; x++) {
      i = y * w + x;
      reach = len * axis.coherence[i];
      n = Math.ceil(reach / spacing);
      if (!(n >= 1 && reach <= Math.ceil(len))) {
        out[i] = src[i];
        continue;
      }
      vx = axis.ux[i] * spacing;
      vy = axis.uy[i] * spacing;
      sum = src[i];
      wsum = 1;
      // weights exp(-d^2 / s2) at d = k * spacing, with s2 = reach^2 / 2,
      // without exp() in the loop: wt(k) = wt(k - 1) * a^(2k - 1),
      // a = exp(-spacing^2 / s2)
      a = Math.exp(-2 * spacing * spacing / (reach * reach));
      a2 = a * a;
      wt = 1;
      step = a;
      for (k = 1; k <= n; k++) {
        wt *= step;
        step *= a2;
        sum += wt * (bilinear(src, w, h, x + k * vx, y + k * vy) + bilinear(src, w, h, x - k * vx, y - k * vy));
        wsum += 2 * wt;
      }
      out[i] = sum / wsum;
    }
  }
  return out;
}

// The dominant gradient axis of @s, from its structure tensor blurred by
// @sigma: {ux, uy} unit vectors (with either sign) and coherence (0-1)
function getGradientAxis(s, w, h, sigma, tmp) {
  var n = s.length;
  var j11 = new Float32Array(n), j12 = new Float32Array(n), j22 = new Float32Array(n);
  // Replace the tensor with the axis and coherence, one pixel at a time.
  var ux = j11, uy = j12, coherence = j22;
  var x, y, i, gx, gy, theta;
  for (y = 0; y < h; y++) {
    for (x = 0; x < w; x++) {
      i = y * w + x;
      gx = (s[y * w + Math.min(w - 1, x + 1)] - s[y * w + Math.max(0, x - 1)]) * 0.5;
      gy = (s[Math.min(h - 1, y + 1) * w + x] - s[Math.max(0, y - 1) * w + x]) * 0.5;
      j11[i] = gx * gx;
      j12[i] = gx * gy;
      j22[i] = gy * gy;
    }
  }
  blurFloatChannel(j11, null, w, h, sigma, tmp);
  blurFloatChannel(j12, null, w, h, sigma, tmp);
  blurFloatChannel(j22, null, w, h, sigma, tmp);
  for (i = 0; i < n; i++) {
    theta = 0.5 * Math.atan2(2 * j12[i], j11[i] - j22[i]);
    coherence[i] = getCoherence(j11[i], j12[i], j22[i]);
    ux[i] = Math.cos(theta);
    uy[i] = Math.sin(theta);
  }
  return {ux: ux, uy: uy, coherence: coherence};
}

// Coherence (0-1) of a blurred structure tensor [j11 j12; j12 j22]
// The blurs leave rounding residues on flat ground (e.g. flat water), which
// can be negative, so the plain ratio can be far above 1 there, and the
// length of the kernel of filterAlongAxis() with it.
export function getCoherence(j11, j12, j22) {
  var a11 = j11 > 0 ? j11 : 0, a22 = j22 > 0 ? j22 : 0;
  var tr = a11 + a22;
  return tr > FLAT_TRACE ? Math.min(1, Math.hypot(a11 - a22, 2 * j12) / tr) : 0;
}

function bilinear(a, w, h, x, y) {
  var x0, y0, fx, fy, i;
  if (x < 0) x = 0; else if (x > w - 1.001) x = w - 1.001;
  if (y < 0) y = 0; else if (y > h - 1.001) y = h - 1.001;
  if (w < 2 || h < 2) return a[Math.round(y) * w + Math.round(x)];
  x0 = x | 0;
  y0 = y | 0;
  fx = x - x0;
  fy = y - y0;
  i = y0 * w + x0;
  return (a[i] * (1 - fx) + a[i + 1] * fx) * (1 - fy) + (a[i + w] * (1 - fx) + a[i + w + 1] * fx) * fy;
}

// Box average over blocks of @f x @f pixels
function downsample(z, w, h, cells, f) {
  var cw = Math.ceil(w / f), ch = Math.ceil(h / f);
  var elev = new Float32Array(cw * ch);
  var coarseCells = new Float64Array(ch);
  var x, y, dx, dy, sum, count, xx, yy, rows;
  for (y = 0; y < ch; y++) {
    sum = 0;
    rows = 0;
    for (dy = 0; dy < f && y * f + dy < h; dy++) {
      sum += cells[y * f + dy];
      rows++;
    }
    coarseCells[y] = sum / rows * f;
    for (x = 0; x < cw; x++) {
      sum = 0;
      count = 0;
      for (dy = 0; dy < f; dy++) {
        yy = y * f + dy;
        if (yy >= h) break;
        for (dx = 0; dx < f; dx++) {
          xx = x * f + dx;
          if (xx >= w) break;
          sum += z[yy * w + xx];
          count++;
        }
      }
      elev[y * cw + x] = sum / count;
    }
  }
  return {elev: elev, width: cw, height: ch, cells: coarseCells};
}

// Cubic B-spline (smoothing, not interpolating) upsampling by @f
// The weights depend only on a pixel's position within its coarse pixel, so a
// tile that starts on the coarse grid gets the same weights (computing them
// from the position in the tile would round differently when 1/@f is inexact)
function upsample(c, cw, ch, w, h, f) {
  var out = new Float32Array(w * h);
  var phases = getSplinePhases(f);
  var x, y, px, py, x0, y0, i, j, s, row, wx, wy;
  for (y = 0; y < h; y++) {
    py = phases[y % f];
    y0 = Math.floor(y / f) + py.offset;
    wy = py.weights;
    for (x = 0; x < w; x++) {
      px = phases[x % f];
      x0 = Math.floor(x / f) + px.offset;
      wx = px.weights;
      s = 0;
      for (j = 0; j < 4; j++) {
        row = Math.min(ch - 1, Math.max(0, y0 - 1 + j)) * cw;
        for (i = 0; i < 4; i++) {
          s += wy[j] * wx[i] * c[row + Math.min(cw - 1, Math.max(0, x0 - 1 + i))];
        }
      }
      out[y * w + x] = s;
    }
  }
  return out;
}

// For each position of a pixel within a coarse pixel: {offset} of the coarse
// pixel it starts from, and its spline weights
function getSplinePhases(f) {
  var phases = [], t, offset;
  for (var r = 0; r < f; r++) {
    t = (r + 0.5) / f - 0.5;
    offset = t < 0 ? -1 : 0;
    phases.push({offset: offset, weights: getSplineWeights(t - offset)});
  }
  return phases;
}

function getSplineWeights(t) {
  var t2 = t * t, t3 = t2 * t;
  return Float64Array.of((1 - t) * (1 - t) * (1 - t) / 6, (3 * t3 - 6 * t2 + 4) / 6,
    (-3 * t3 + 3 * t2 + 3 * t + 1) / 6, t3 / 6);
}

export function getSlopeTangents(z, w, h, cells, out = new Float32Array(z.length)) {
  var x, y, gx, gy, c;
  for (y = 0; y < h; y++) {
    c = cells[y];
    for (x = 0; x < w; x++) {
      gx = (z[y * w + Math.min(w - 1, x + 1)] - z[y * w + Math.max(0, x - 1)]) * 0.5 / c;
      gy = (z[Math.min(h - 1, y + 1) * w + x] - z[Math.max(0, y - 1) * w + x]) * 0.5 / c;
      out[y * w + x] = Math.hypot(gx, gy);
    }
  }
  return out;
}

function getSlopeDegrees(z, w, h, cells, out) {
  getSlopeTangents(z, w, h, cells, out);
  for (var i = 0; i < out.length; i++) out[i] = Math.atan(out[i]) * 180 / Math.PI;
  return out;
}

export function getRowCellSizes(grid) {
  var sizes = new Float64Array(grid.height);
  for (var y = 0; y < sizes.length; y++) {
    sizes[y] = Math.sqrt(grid.cellWidths[y] * grid.cellHeights[y]);
  }
  return sizes;
}

// A copy of @elev with each invalid pixel given the mean of the valid pixels
// near it, so that the blurs don't spread nodata values
function fillInvalidPixels(elev, valid, w, h) {
  var z = Float32Array.from(elev);
  var known, sum, weight, todo, sigma, i;
  if (!valid) return z;
  known = new Uint8Array(z.length);
  todo = 0;
  for (i = 0; i < z.length; i++) {
    if (valid[i]) known[i] = 1;
    else todo++;
  }
  // normalized convolution at growing scales, until every pixel has a value
  for (sigma = 2; todo > 0 && sigma < Math.max(w, h) * 4; sigma *= 2) {
    sum = new Float32Array(z.length);
    weight = new Float32Array(z.length);
    for (i = 0; i < z.length; i++) {
      if (known[i]) {
        sum[i] = z[i];
        weight[i] = 1;
      }
    }
    blurFloatChannel(sum, null, w, h, sigma);
    blurFloatChannel(weight, null, w, h, sigma);
    for (i = 0; i < z.length; i++) {
      if (!known[i] && weight[i] > 1e-6) {
        z[i] = sum[i] / weight[i];
        known[i] = 2;
        todo--;
      }
    }
  }
  return z;
}

function smoothstep(v, lo, hi) {
  var t = hi > lo ? (v - lo) / (hi - lo) : v >= hi ? 1 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
}
