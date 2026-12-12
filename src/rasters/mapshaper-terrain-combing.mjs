import { blurFloatChannel, getBlurReach, kernelBlur } from './mapshaper-box-blur';
import { featurePreservingSmooth, getFpsReach } from './mapshaper-terrain-smoothing';
import { getLandformReach, restoreSelectedLandforms } from './mapshaper-terrain-landforms';

// "Combing": the generalization of the smoothing levels above the FPS levels,
// which keeps the ribs and gullies running down mountain slopes, as manual
// relief shading does, while removing the roughness between them.
//
// A smooth structure surface S keeps the large forms (FPS on a coarser grid,
// so it removes much more than the FPS levels). The detail it removes, z - S,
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
// Distances are in pixels, multiplied by a scale (1 for the strongest level),
// and were tuned on 5 m to 500 m DEMs at native resolution.

// structure surface
// The coarse grid's factor is rounded after scaling, but is at least 2 (FPS on
// the full grid is slow), and the FPS radius is scaled to make up for the
// rounding.
var COARSE_FACTOR = 4;
var COARSE_FPS = {rounds: 3, threshold: 60, radius: 6}; // in coarse pixels
var ENVELOPE_RADIUS = 6; // S stays within the local min and max of z
var MIX = 0.5; // S is mixed this much with a blur of z ...
var MIX_SIGMA = 8; // ... of this sigma
var STRUCTURE_SIGMA = 5;
// comb
var RIB_SIGMA = 6;
var COMB_LENGTH = 40; // half-length of the kernel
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

// Narrow-crest trial (distances at level 7). The narrow kernel has the same
// along-crest variance as the wide one, so it doesn't restore along-crest noise.
var RIDGE_GUIDE = 2.5, RIDGE_FLANK = 8;
var RIDGE_WIDE = 4.3, RIDGE_NARROW = 2, RIDGE_MIX = 0.75;

// @grid {elev, valid, sea, width, height, cellWidths, cellHeights}
// @scale multiplies every distance (up to 1 for numbered levels; 2 for the wide control)
// Returns Float32Array of elevations; invalid pixels keep their values
// @grid.filled optional, from getFilledElevations() on the whole grid, for a
//   tile; the fill reaches any distance
export function combTerrain(grid, scale, narrowRidges, selectFeatures) {
  var w = grid.width, h = grid.height;
  var p = getCombParams(scale);
  var z = grid.filled ? Float32Array.from(grid.filled) : fillInvalidPixels(grid.elev, grid.valid, w, h);
  var cells = getRowCellSizes(grid);
  var S = getStructureSurface(z, w, h, cells, p);
  var out = comb(z, S, w, h, cells, scale);
  if (narrowRidges) refineRidges(z, out, grid, scale);
  if (selectFeatures) restoreSelectedLandforms(z, out, w, h);
  if (grid.valid) {
    for (var i = 0; i < out.length; i++) {
      if (!grid.valid[i]) out[i] = grid.elev[i];
    }
  }
  return out;
}

// The elevations that combTerrain() works on, with invalid pixels filled in,
// or null if there are none
export function getFilledElevations(grid) {
  return grid.valid ? fillInvalidPixels(grid.elev, grid.valid, grid.width, grid.height) : null;
}

// How far, in pixels, the result of combTerrain() at a pixel depends on the
// elevations around it (for tiling)
export function getCombReach(scale, narrowRidges, selectFeatures) {
  var p = getCombParams(scale), s = scale;
  // the B-spline reaches 2 coarse pixels, a coarse pixel spans one more, and
  // a tile's last block can be partial
  var structure = Math.max(p.factor * (getFpsReach(p.fps) + 4), p.envelope,
    getBlurReach(MIX_SIGMA * s)) + getBlurReach(STRUCTURE_SIGMA * s);
  var detail = structure + getBlurReach(RIB_SIGMA * s);
  var axis = structure + 1 + getBlurReach(AXIS_SIGMA * s);
  var weights = Math.max(detail + 1 + getBlurReach(ACROSS_SIGMA * s), axis) + getBlurReach(WEIGHT_SIGMA * s);
  var combed = Math.max(detail + Math.ceil(COMB_LENGTH * s) + 1, axis, weights,
    getBlurReach(NEUTRAL_SIGMA * s), structure) + getBlurReach(POST_SIGMA * s);
  var reach = Math.max(combed + getBlurReach(BROAD_SIGMA * s), weights,
    structure + 1 + getBlurReach(GAIN_SLOPE_SIGMA * s));
  // Guide blur, gradient, flank probe (including interpolation) or second
  // derivative, then the blur of the weights. The raw input kernels are shorter.
  if (narrowRidges) reach += 2 * ridgeBlurRadius(RIDGE_GUIDE * s) + 2 + Math.ceil(RIDGE_FLANK * s);
  // The wide grid is already aligned to 8, including the 4-pixel selection grid.
  return selectFeatures ? getLandformReach(reach) : reach;
}

// Tiles of combTerrain() must start on the coarse grid
export function getCombAlignment(scale) {
  return getCombParams(scale).factor;
}

function getCombParams(scale) {
  var factor = Math.max(2, Math.round(COARSE_FACTOR * scale));
  return {
    scale: scale,
    factor: factor,
    fps: Object.assign({}, COARSE_FPS, {radius: Math.round(COARSE_FPS.radius * COARSE_FACTOR * scale / factor)}),
    envelope: Math.max(1, Math.round(ENVELOPE_RADIUS * scale))
  };
}

// S plus the strengthened, combed detail of z - S, blended with a
// direction-neutral blur
function comb(z, S, w, h, cells, scale) {
  var n = z.length;
  var detail = new Float32Array(n);
  var out = new Float32Array(n);
  var axis, combed, neutral, weights, broad, slope, i, gain;
  for (i = 0; i < n; i++) detail[i] = z[i] - S[i];
  blurFloatChannel(detail, null, w, h, RIB_SIGMA * scale);
  axis = getGradientAxis(S, w, h, AXIS_SIGMA * scale);
  combed = filterAlongAxis(detail, axis, w, h, COMB_LENGTH * scale);
  weights = getCombWeights(detail, axis, w, h, scale);
  neutral = blurFloatChannel(Float32Array.from(z), null, w, h, NEUTRAL_SIGMA * scale);
  for (i = 0; i < n; i++) {
    neutral[i] -= S[i];
    combed[i] = neutral[i] + weights[i] * (combed[i] - neutral[i]);
  }
  blurFloatChannel(combed, null, w, h, POST_SIGMA * scale);
  broad = blurFloatChannel(Float32Array.from(combed), null, w, h, BROAD_SIGMA * scale);
  slope = getSlopeDegrees(blurFloatChannel(Float32Array.from(S), null, w, h, GAIN_SLOPE_SIGMA * scale), w, h, cells);
  for (i = 0; i < n; i++) {
    gain = GAIN * (GENTLE_GAIN + (1 - GENTLE_GAIN) * smoothstep(slope[i], GAIN_SLOPES[0], GAIN_SLOPES[1]));
    gain = 1 + weights[i] * (gain - 1);
    out[i] = S[i] + broad[i] + gain * (combed[i] - broad[i]);
  }
  return out;
}

// Use the original DEM to narrow the blur across a crest, without inventing
// a higher peak by extrapolating its two faces. Find the cross-ridge axis
// on the generalized surface, so discarded bumps don't guide the filter.
function refineRidges(raw, out, grid, scale) {
  var w = grid.width, h = grid.height, n = out.length;
  var guide = out.slice(), tmp = new Float32Array(n);
  var gx = new Float32Array(n), gy = new Float32Array(n);
  var ux = new Float32Array(n), uy = new Float32Array(n);
  var probe = RIDGE_FLANK * scale, active = false;
  var x, y, i, a, b, d, trace, gap, k, j, theta, u, v, left, right, weaker, run;
  var guideKernel = ridgeKernel(RIDGE_GUIDE * scale);
  kernelBlur(guide, tmp, null, w, h, guideKernel);
  for (y = 0, i = 0; y < h; y++) {
    for (x = 0; x < w; x++, i++) {
      gx[i] = sobel(guide, w, h, x, y, false);
      gy[i] = sobel(guide, w, h, x, y, true);
    }
  }
  var weight = guide; // no longer need its elevations
  for (y = 0, i = 0; y < h; y++) {
    for (x = 0; x < w; x++, i++) {
      a = sobel(gx, w, h, x, y, false);
      b = sobel(gx, w, h, x, y, true);
      d = sobel(gy, w, h, x, y, true);
      // Eigenvalues of the elevation Hessian; u,v point across the crest
      // (direction of greatest convexity), regardless of the fall line.
      theta = 0.5 * Math.atan2(2 * b, a - d) + Math.PI / 2;
      u = ux[i] = Math.cos(theta);
      v = uy[i] = Math.sin(theta);
      trace = a + d;
      gap = Math.hypot(a - d, 2 * b);
      k = (trace - gap) / 2;
      j = (trace + gap) / 2;
      weight[i] = 0;
      if (k >= 0 || Math.abs(j) >= -k * 0.85) continue; // valleys, domes, junctions
      left = u * bilinear(gx, w, h, x - probe*u, y - probe*v) + v * bilinear(gy, w, h, x - probe*u, y - probe*v);
      right = -u * bilinear(gx, w, h, x + probe*u, y + probe*v) - v * bilinear(gy, w, h, x + probe*u, y + probe*v);
      weaker = Math.min(left, right);
      run = Math.hypot(u * grid.cellWidths[y], v * grid.cellHeights[y]);
      if (!(weaker > 0.07 * run)) continue; // require two descending faces, unlike a cliff rim
      weight[i] = smoothstep(weaker / run, 0.07, 0.27) * smoothstep(weaker / Math.max(left, right), 0.08, 0.33) *
        smoothstep(1 - Math.abs(j / k), 0.15, 0.70);
      if (weight[i] > 0) active = true;
    }
  }
  if (!active) return;
  kernelBlur(weight, tmp, null, w, h, guideKernel);
  var narrow = gx, wide = gy;
  narrow.set(raw);
  wide.set(raw);
  kernelBlur(narrow, tmp, null, w, h, ridgeKernel(RIDGE_NARROW * scale));
  kernelBlur(wide, tmp, null, w, h, ridgeKernel(RIDGE_WIDE * scale));
  // Sample the remaining along-crest blur at two-pixel intervals (scaled).
  var alongSigma = Math.sqrt(RIDGE_WIDE * RIDGE_WIDE - RIDGE_NARROW * RIDGE_NARROW);
  var taps = [1], norm = 1;
  for (var t = 1; t <= 5; t++) {
    taps[t] = Math.exp(-0.5 * (2 * t / alongSigma) ** 2);
    norm += 2 * taps[t];
  }
  for (y = 0, i = 0; y < h; y++) {
    for (x = 0; x < w; x++, i++) {
      if (!weight[i]) continue;
      var dx = -uy[i] * 2 * scale, dy = ux[i] * 2 * scale, sum = narrow[i];
      for (t = 1; t < taps.length; t++) {
        sum += taps[t] * (bilinear(narrow, w, h, x+t*dx, y+t*dy) + bilinear(narrow, w, h, x-t*dx, y-t*dy));
      }
      out[i] += RIDGE_MIX * weight[i] * (sum / norm - wide[i]);
    }
  }
}

function ridgeBlurRadius(sigma) { return Math.round(4 * sigma); }

function ridgeKernel(sigma) {
  var taps = [1], norm = 1;
  for (var i = 1; i <= ridgeBlurRadius(sigma); i++) {
    taps[i] = Math.exp(-0.5 * (i / sigma) ** 2);
    norm += 2 * taps[i];
  }
  return taps.map(function(v) { return v / norm; });
}

function sobel(z, w, h, x, y, vertical) {
  var l = Math.max(0, x-1), r = Math.min(w-1, x+1);
  var t = Math.max(0, y-1)*w, b = Math.min(h-1, y+1)*w, m = y*w;
  return vertical ? ((z[b+l] - z[t+l]) + 2*(z[b+x] - z[t+x]) + (z[b+r] - z[t+r])) * 0.125 :
    ((z[t+r] - z[t+l]) + 2*(z[m+r] - z[m+l]) + (z[b+r] - z[b+l])) * 0.125;
}

// Weights of combing (0-1): high where the fall lines have a clear direction
// and @detail varies mostly across them (ribs and gullies)
function getCombWeights(detail, axis, w, h, scale) {
  var n = detail.length;
  var across = new Float32Array(n), total = new Float32Array(n), weights = new Float32Array(n);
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
  blurFloatChannel(across, null, w, h, ACROSS_SIGMA * scale);
  blurFloatChannel(total, null, w, h, ACROSS_SIGMA * scale);
  for (i = 0; i < n; i++) {
    share = total[i] > 0 ? across[i] / total[i] : 0;
    weights[i] = smoothstep(share, ACROSS_RANGE[0], ACROSS_RANGE[1]) *
      smoothstep(axis.coherence[i], COHERENCE_RANGE[0], COHERENCE_RANGE[1]);
  }
  return blurFloatChannel(weights, null, w, h, WEIGHT_SIGMA * scale);
}

// @p from getCombParams()
function getStructureSurface(z, w, h, cells, p) {
  var f = p.factor, scale = p.scale;
  var coarse = downsample(z, w, h, cells, f);
  var smoothed = featurePreservingSmooth(coarse.elev, null, coarse.width, coarse.height,
    coarse.cells, coarse.cells, 1, p.fps);
  var S = upsample(smoothed, coarse.width, coarse.height, w, h, f);
  var range = minMaxFilter(z, w, h, p.envelope);
  var lo = range.min, hi = range.max;
  var blurred = blurFloatChannel(Float32Array.from(z), null, w, h, MIX_SIGMA * scale);
  for (var i = 0; i < S.length; i++) {
    S[i] = Math.min(hi[i], Math.max(lo[i], S[i]));
    S[i] += MIX * (blurred[i] - S[i]);
  }
  return blurFloatChannel(S, null, w, h, STRUCTURE_SIGMA * scale);
}

// Averages @src along the axis of @axis at each pixel, with a straight
// Gaussian kernel of half-length @len (shortened where the axis is
// ambiguous)
function filterAlongAxis(src, axis, w, h, len) {
  var out = new Float32Array(src.length);
  var x, y, i, n, vx, vy, sum, wsum, k, wt, a, a2, step, reach;
  for (y = 0; y < h; y++) {
    for (x = 0; x < w; x++) {
      i = y * w + x;
      reach = len * axis.coherence[i];
      n = Math.ceil(reach);
      if (!(n >= 1 && n <= Math.ceil(len))) {
        out[i] = src[i];
        continue;
      }
      vx = axis.ux[i];
      vy = axis.uy[i];
      sum = src[i];
      wsum = 1;
      // weights exp(-k^2 / s2), with s2 = reach^2 / 2, without exp() in the
      // loop: wt(k) = wt(k - 1) * a^(2k - 1), a = exp(-1 / s2)
      a = Math.exp(-2 / (reach * reach));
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
function getGradientAxis(s, w, h, sigma) {
  var n = s.length;
  var j11 = new Float32Array(n), j12 = new Float32Array(n), j22 = new Float32Array(n);
  var ux = new Float32Array(n), uy = new Float32Array(n), coherence = new Float32Array(n);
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
  blurFloatChannel(j11, null, w, h, sigma);
  blurFloatChannel(j12, null, w, h, sigma);
  blurFloatChannel(j22, null, w, h, sigma);
  for (i = 0; i < n; i++) {
    theta = 0.5 * Math.atan2(2 * j12[i], j11[i] - j22[i]);
    ux[i] = Math.cos(theta);
    uy[i] = Math.sin(theta);
    coherence[i] = getCoherence(j11[i], j12[i], j22[i]);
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
function upsample(c, cw, ch, w, h, f) {
  var out = new Float32Array(w * h);
  var wx = new Float64Array(4), wy = new Float64Array(4);
  var x, y, u, v, x0, y0, i, j, s, row;
  for (y = 0; y < h; y++) {
    v = (y + 0.5) / f - 0.5;
    y0 = Math.floor(v);
    setSplineWeights(wy, v - y0);
    for (x = 0; x < w; x++) {
      u = (x + 0.5) / f - 0.5;
      x0 = Math.floor(u);
      setSplineWeights(wx, u - x0);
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

function setSplineWeights(arr, t) {
  var t2 = t * t, t3 = t2 * t;
  arr[0] = (1 - t) * (1 - t) * (1 - t) / 6;
  arr[1] = (3 * t3 - 6 * t2 + 4) / 6;
  arr[2] = (-3 * t3 + 3 * t2 + 3 * t + 1) / 6;
  arr[3] = t3 / 6;
}

// The min and max of @a in a square window of radius @r around each pixel
// (van Herk/Gil-Werman, so the cost doesn't grow with @r)
// Returns {min, max}
function minMaxFilter(a, w, h, r) {
  var n = a.length;
  var minRows = new Float32Array(n), maxRows = new Float32Array(n);
  var min = new Float32Array(n), max = new Float32Array(n);
  var len = Math.max(w, h);
  var buf = {
    src: new Float32Array(len), pre: new Float32Array(len), suf: new Float32Array(len),
    preMax: new Float32Array(len), sufMax: new Float32Array(len)
  };
  var x, y;
  for (y = 0; y < h; y++) {
    for (x = 0; x < w; x++) buf.src[x] = a[y * w + x];
    filterLine(buf, w, r, minRows, maxRows, y * w, 1);
  }
  for (x = 0; x < w; x++) {
    for (y = 0; y < h; y++) buf.src[y] = minRows[y * w + x];
    filterLine(buf, h, r, min, null, x, w);
    for (y = 0; y < h; y++) buf.src[y] = maxRows[y * w + x];
    filterLine(buf, h, r, null, max, x, w);
  }
  return {min: min, max: max};
}

// Windowed min and/or max of the first @len values of @buf.src, written to
// @minOut and @maxOut (either may be null) at @offset + i * @stride. Prefix
// and suffix extremes within blocks of 2r + 1 values give any window's
// extreme from two lookups.
function filterLine(buf, len, r, minOut, maxOut, offset, stride) {
  var src = buf.src, pre = buf.pre, suf = buf.suf, preMax = buf.preMax, sufMax = buf.sufMax;
  var size = 2 * r + 1;
  var i, j, lo, hi, v;
  for (i = 0; i < len; i++) {
    v = src[i];
    if (i % size === 0) {
      pre[i] = preMax[i] = v;
    } else {
      pre[i] = v < pre[i - 1] ? v : pre[i - 1];
      preMax[i] = v > preMax[i - 1] ? v : preMax[i - 1];
    }
  }
  for (i = len - 1; i >= 0; i--) {
    v = src[i];
    if (i == len - 1 || (i + 1) % size === 0) {
      suf[i] = sufMax[i] = v;
    } else {
      suf[i] = v < suf[i + 1] ? v : suf[i + 1];
      sufMax[i] = v > sufMax[i + 1] ? v : sufMax[i + 1];
    }
  }
  for (i = 0; i < len; i++) {
    lo = i - r < 0 ? 0 : i - r;
    hi = i + r > len - 1 ? len - 1 : i + r;
    j = offset + i * stride;
    if ((lo / size | 0) != (hi / size | 0)) {
      if (minOut) minOut[j] = suf[lo] < pre[hi] ? suf[lo] : pre[hi];
      if (maxOut) maxOut[j] = sufMax[lo] > preMax[hi] ? sufMax[lo] : preMax[hi];
    } else if (lo % size === 0) {
      // a window cut off by an end can lie within one block
      if (minOut) minOut[j] = pre[hi];
      if (maxOut) maxOut[j] = preMax[hi];
    } else {
      if (minOut) minOut[j] = suf[lo];
      if (maxOut) maxOut[j] = sufMax[lo];
    }
  }
}

function getSlopeTangents(z, w, h, cells) {
  var out = new Float32Array(z.length);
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

function getSlopeDegrees(z, w, h, cells) {
  var out = getSlopeTangents(z, w, h, cells);
  for (var i = 0; i < out.length; i++) out[i] = Math.atan(out[i]) * 180 / Math.PI;
  return out;
}

function getRowCellSizes(grid) {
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
