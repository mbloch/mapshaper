import { parseColor } from '../color/color-utils';
import { DEFAULT_HIGHLIGHT_RATIO, DEFAULT_MAX_OPACITY, isOpaqueHillshade } from './mapshaper-hillshade';
import { getAmbientDarkening, getOklchLightnessChroma, getOpaqueHillshadeStackingColors } from './mapshaper-raster-color';
import { getRasterValidityMask } from './mapshaper-raster-grid';
import { rasterGridDisplaysColor } from './mapshaper-raster-display-bands';
import { getRasterGrid, renderRasterPreview } from './mapshaper-raster-utils';
import { message, stop } from '../utils/mapshaper-logging';

// Reading a hillshade as shading amounts for -blend
// (see docs/development/raster-blend.md)

var BLACK = {r: 0, g: 0, b: 0};
var WHITE = {r: 255, g: 255, b: 255};

// The opacities that the darkest and lightest tones of an opaque -hillshade
// layer blend at: a transparent hillshade's, at its defaults. Its shadows are
// raised by the shading's darkening (the same at any high-relief= setting),
// as -hillshade raises the default max-opacity= (the opaque ramp's shadow
// color is darkened by the same share)
var OPAQUE_MAX_SHADOW = Math.round(DEFAULT_MAX_OPACITY * (1 + getAmbientDarkening(0)) * 100) / 100;
var OPAQUE_MAX_HIGHLIGHT = Math.min(1, DEFAULT_MAX_OPACITY * DEFAULT_HIGHLIGHT_RATIO);

// A source not made by -hillshade is read as a transparent hillshade if at
// least this share of its visible pixels is partly transparent
var PARTIAL_ALPHA_SHARE = 0.01;

// An RGB(A) raster from elsewhere is taken for a hillshade if this share of
// its visible pixels (in a sample of about GRAY_SAMPLE_COUNT) have channels
// within GRAY_TOLERANCE of each other, which allows for compression noise
var GRAY_PIXEL_SHARE = 0.98;
var GRAY_TOLERANCE = 4;
var GRAY_SAMPLE_COUNT = 20000;

// Returns {amounts, width, height, bbox, shadow, highlight}: one signed amount
// per pixel (below 0, the opacity of the shadow color stacked on flat ground;
// above 0, the opacity of the highlight color), and the two colors
// @baseColor optional {r, g, b}: the color of flat ground in an opaque
//   hillshade, for hillshades whose own record of it is missing or wrong
export function getShadingAmounts(raster, baseColor) {
  var grid = getRasterGrid(raster);
  var params = raster.derivation || {};
  var hillshade = params.type == 'hillshade';
  var colors = {shadow: BLACK, highlight: WHITE};
  var pixels, transparent, base, amounts, stops;
  if (params.type == 'blend' && params.overlay) {
    stop('The source is an overlay made by -blend, whose colors depend on the layers under it; use the hillshade it was made from');
  }
  if (!hillshade && grid.bands == 1 && !isEightBit(grid.samples)) {
    stop('The source looks like an elevation raster; make a hillshade from it with -hillshade');
  }
  pixels = getRgbaPixels(raster);
  if (hillshade) {
    transparent = !isOpaqueHillshade(params);
    if (transparent && baseColor) {
      stop('base-color= is for opaque hillshades; the source is a transparent (shadow-style) hillshade');
    }
  } else {
    transparent = !baseColor && hasPartialAlpha(pixels);
    if (transparent) {
      message('The source has no hillshade settings; reading it as a transparent hillshade');
    }
  }
  if (transparent) {
    if (hillshade) {
      colors.shadow = readColor(params.shadow_color) || BLACK;
      colors.highlight = readColor(params.highlight_color) || WHITE;
    }
    amounts = decodeShadowStyleShading(pixels, colors.shadow, colors.highlight);
  } else if (hillshade && params.shadow_color && params.highlight_color && (baseColor || params.base_color)) {
    // base_color is flat ground's, read as no change, as in a transparent
    // hillshade. It's the ramp's base (ramp_base_color) only at the default
    // altitude; decoding with the ramp's base made flat ground under a high
    // light a highlight, which tinted every plain with the highlight color.
    stops = {
      shadow: readColor(params.shadow_color),
      base: baseColor || readColor(params.base_color),
      highlight: readColor(params.highlight_color)
    };
    amounts = decodeOpaqueHillshadeShading(pixels, stops);
    colors = getOpaqueHillshadeStackingColors(stops, OPAQUE_MAX_SHADOW, OPAQUE_MAX_HIGHLIGHT);
  } else {
    base = baseColor || (hillshade ? readColor(params.base_color) : null);
    if (!base) {
      base = guessBaseColor(pixels);
      if (!base) stop('The source has no visible pixels');
      message('The source has no hillshade settings; using its most common color as flat ground: ' +
        formatHex(base) + ' (use base-color= to set it)');
    }
    amounts = decodeOpaqueShading(pixels, base);
  }
  return {
    amounts: amounts,
    removed: hillshade && params.sea == 'remove' ? getRemovedPixels(pixels) : null,
    width: grid.width,
    height: grid.height,
    bbox: grid.bbox,
    shadow: colors.shadow,
    highlight: colors.highlight
  };
}

// 1 for each transparent pixel of a hillshade made with sea=remove (the sea,
// and any nodata), which -blend removes from its output
function getRemovedPixels(pixels) {
  var n = pixels.length / 4;
  var removed = new Float32Array(n);
  for (var i = 0; i < n; i++) {
    if (pixels[i * 4 + 3] === 0) removed[i] = 1;
  }
  return removed;
}

// The removed pixels of @shading resampled onto @grid like its amounts, as
// the share of each pixel to remove (none outside the hillshade's extent), or
// null if the hillshade removes nothing
export function resampleRemovedPixels(shading, grid) {
  if (!shading.removed) return null;
  return resampleShadingAmounts(Object.assign({}, shading, {amounts: shading.removed}), grid);
}

// Whether a raster is a hillshade: made by -hillshade, or for a raster from
// elsewhere (such as a GeoTIFF from GDAL, or exported by mapshaper, which
// doesn't keep the hillshade settings), an 8-bit gray image, with or without
// alpha. Color imagery, palette and data rasters, and -blend output, are not.
export function rasterLooksLikeHillshade(raster) {
  var grid = getRasterGrid(raster);
  var params = raster.derivation || {};
  if (params.type == 'hillshade') return true;
  if (params.type == 'blend' || !grid || !grid.samples || !isEightBit(grid.samples)) return false;
  if (grid.colorModel == 'palette' || grid.displayBands ||
      raster.interpretation && raster.interpretation != 'image') return false;
  if (grid.bands <= 2) return true;
  return grid.bands <= 4 && samplesAreGray(grid.samples, grid.bands);
}

// Whether a raster is something to blend a hillshade into: one displayed in
// color, as color imagery, or a data raster with a palette (e.g. a
// hypsometric tint). A data raster displayed in gray, such as elevation data
// before it has a palette, is not; nor is a gray image, which
// rasterLooksLikeHillshade() takes for a hillshade.
export function rasterIsBlendTarget(raster) {
  var grid = getRasterGrid(raster);
  if (!grid || rasterLooksLikeHillshade(raster)) return false;
  return rasterGridDisplaysColor(grid) || grid.colorModel == 'palette' ||
    !!(raster.view && raster.view.recipe && raster.view.recipe.palette);
}

// True if nearly all of a sample of the visible pixels are gray
function samplesAreGray(samples, bands) {
  var n = samples.length / bands;
  var step = Math.max(1, Math.floor(n / GRAY_SAMPLE_COUNT));
  var visible = 0, gray = 0;
  var i, j, r, g, b;
  for (i = 0; i < n; i += step) {
    j = i * bands;
    if (bands == 4 && samples[j + 3] === 0) continue;
    r = samples[j];
    g = samples[j + 1];
    b = samples[j + 2];
    visible++;
    if (Math.max(r, g, b) - Math.min(r, g, b) <= GRAY_TOLERANCE) gray++;
  }
  return visible > 0 && gray >= visible * GRAY_PIXEL_SHARE;
}

// A one-band 8-bit hillshade (e.g. from GDAL) is read as gray values, not
// through its view, which may stretch them
function isEightBit(samples) {
  return samples instanceof Uint8Array || samples instanceof Uint8ClampedArray;
}

function getRgbaPixels(raster) {
  var grid = getRasterGrid(raster);
  var eightBit = isEightBit(grid.samples);
  if (grid.bands == 4 && eightBit) {
    return grid.samples;
  }
  if (grid.bands == 1 && eightBit) {
    return getGrayPixels(grid);
  }
  return renderRasterPreview(grid, raster.view && raster.view.recipe, grid.width, grid.height).pixels;
}

function getGrayPixels(grid) {
  var n = grid.width * grid.height;
  var valid = getRasterValidityMask(grid);
  var pixels = new Uint8Array(n * 4);
  var i, v;
  for (i = 0; i < n; i++) {
    if (valid && !valid[i]) continue;
    v = grid.samples[i];
    pixels[i * 4] = v;
    pixels[i * 4 + 1] = v;
    pixels[i * 4 + 2] = v;
    pixels[i * 4 + 3] = 255;
  }
  return pixels;
}

function readColor(str) {
  return str ? parseColor(str) : null;
}

function formatHex(c) {
  return '#' + [c.r, c.g, c.b].map(function(v) {
    return (v < 16 ? '0' : '') + v.toString(16);
  }).join('');
}

function hasPartialAlpha(pixels) {
  var visible = 0, partial = 0;
  var a;
  for (var j = 3; j < pixels.length; j += 4) {
    a = pixels[j];
    if (a > 0) visible++;
    if (a > 0 && a < 255) partial++;
  }
  return partial > 0 && partial >= visible * PARTIAL_ALPHA_SHARE;
}

// The flat-ground color of an opaque hillshade, guessed as its most common
// gray level (flat ground is usually the largest tone class): the mean color
// of the pixels at the peak of a lightly smoothed histogram. Black is
// skipped, since it is more likely to be a nodata border than flat ground.
// Returns {r, g, b}, or null if no pixels are visible
export function guessBaseColor(pixels) {
  var counts = new Float64Array(256);
  var sums = new Float64Array(256 * 3);
  var cache = new Map();
  var i, j, key, bin, best, bestCount, count, k;
  for (j = 0; j < pixels.length; j += 4) {
    if (pixels[j + 3] === 0) continue;
    key = pixels[j] << 16 | pixels[j + 1] << 8 | pixels[j + 2];
    bin = cache.get(key);
    if (bin === undefined) {
      bin = Math.round(getGrayValue(pixels[j], pixels[j + 1], pixels[j + 2]) * 255);
      cache.set(key, bin);
    }
    counts[bin]++;
    sums[bin * 3] += pixels[j];
    sums[bin * 3 + 1] += pixels[j + 1];
    sums[bin * 3 + 2] += pixels[j + 2];
  }
  best = -1;
  bestCount = 0;
  for (i = 1; i < 256; i++) {
    count = 0;
    for (k = Math.max(1, i - 2); k <= Math.min(255, i + 2); k++) count += counts[k];
    if (counts[i] > 0 && count > bestCount) {
      bestCount = count;
      best = i;
    }
  }
  if (best < 0) {
    if (counts[0] > 0) return {r: 0, g: 0, b: 0};
    return null;
  }
  return {
    r: Math.round(sums[best * 3] / counts[best]),
    g: Math.round(sums[best * 3 + 1] / counts[best]),
    b: Math.round(sums[best * 3 + 2] / counts[best])
  };
}

// A pixel's alpha is the amount; the color it is closer to says whether it
// is a shadow or a highlight
export function decodeShadowStyleShading(pixels, shadow, highlight) {
  var n = pixels.length / 4;
  var amounts = new Float32Array(n);
  var i, j, a, ds, dh;
  for (i = 0, j = 0; i < n; i++, j += 4) {
    a = pixels[j + 3];
    if (a === 0) continue;
    ds = colorDistance(pixels, j, shadow);
    dh = colorDistance(pixels, j, highlight);
    amounts[i] = dh < ds ? a / 255 : -a / 255;
  }
  return amounts;
}

function colorDistance(pixels, j, c) {
  var dr = pixels[j] - c.r, dg = pixels[j + 1] - c.g, db = pixels[j + 2] - c.b;
  return dr * dr + dg * dg + db * db;
}

// The opacity of a black (or white) overlay that takes @base to the pixel's
// lightness; exact for a gray ramp
export function decodeOpaqueShading(pixels, base) {
  var n = pixels.length / 4;
  var amounts = new Float32Array(n);
  var cache = new Map();
  var gb = getGrayValue(base.r, base.g, base.b);
  var i, j, key, a, gp;
  for (i = 0, j = 0; i < n; i++, j += 4) {
    if (pixels[j + 3] === 0) continue;
    key = pixels[j] << 16 | pixels[j + 1] << 8 | pixels[j + 2];
    a = cache.get(key);
    if (a === undefined) {
      gp = getGrayValue(pixels[j], pixels[j + 1], pixels[j + 2]);
      a = gp < gb ? gp / gb - 1 : gb < 1 ? (gp - gb) / (1 - gb) : 0;
      cache.set(key, a);
    }
    amounts[i] = a;
  }
  return amounts;
}

// The shading of an opaque hillshade made by -hillshade, on the scale of a
// transparent hillshade with default opacities, so that both styles blend
// alike. Read through the colors of its ramp: a pixel's tone is how far its
// lightness is from the base color's toward the shadow or highlight color's
// (lightness changes evenly along each half of the ramp, see
// getHillshadeColorRamp()). Read like decodeOpaqueShading() instead, the
// brightest highlights would be opaque white.
// @stops {shadow, base, highlight} as {r, g, b}
export function decodeOpaqueHillshadeShading(pixels, stops) {
  var n = pixels.length / 4;
  var amounts = new Float32Array(n);
  var cache = new Map();
  var ls = getLightness(stops.shadow.r, stops.shadow.g, stops.shadow.b);
  var lb = getLightness(stops.base.r, stops.base.g, stops.base.b);
  var lh = getLightness(stops.highlight.r, stops.highlight.g, stops.highlight.b);
  var maxShadow = OPAQUE_MAX_SHADOW;
  var maxHighlight = OPAQUE_MAX_HIGHLIGHT;
  var i, j, key, a, l;
  for (i = 0, j = 0; i < n; i++, j += 4) {
    if (pixels[j + 3] === 0) continue;
    key = pixels[j] << 16 | pixels[j + 1] << 8 | pixels[j + 2];
    a = cache.get(key);
    if (a === undefined) {
      l = getLightness(pixels[j], pixels[j + 1], pixels[j + 2]);
      if (l < lb) {
        // colors darker than the shadow color (from texture=) shade more
        a = lb > ls ? -(lb - l) / (lb - ls) * maxShadow : 0;
      } else {
        a = lh > lb ? Math.min(1, (l - lb) / (lh - lb)) * maxHighlight : 0;
      }
      cache.set(key, a);
    }
    amounts[i] = a;
  }
  return amounts;
}

function getLightness(r, g, b) {
  var lc = [0, 0];
  getOklchLightnessChroma(r, g, b, lc);
  return lc[0];
}

// The sRGB value (0-1) of the gray with a color's OKLab lightness
function getGrayValue(r, g, b) {
  var lc = [0, 0];
  var y;
  getOklchLightnessChroma(r, g, b, lc);
  y = lc[0] * lc[0] * lc[0];
  return y <= 0.0031308 ? 12.92 * y : 1.055 * Math.pow(y, 1 / 2.4) - 0.055;
}

// Multiplies shadow amounts by @shadows and highlight amounts by @highlights
// (strength=), up to full opacity
// @out optional array to write to; by default @amounts is changed in place
export function scaleShadingAmounts(amounts, shadows, highlights, out) {
  var i, a;
  out = out || amounts;
  if (shadows == 1 && highlights == 1) {
    if (out != amounts) out.set(amounts);
    return out;
  }
  for (i = 0; i < amounts.length; i++) {
    a = amounts[i];
    out[i] = a < 0 ? Math.max(-1, a * shadows) : Math.min(1, a * highlights);
  }
  return out;
}

// Bilinear resampling of shading amounts onto a north-up grid; zero outside
// the shading's extent
// @shading from getShadingAmounts()
// Returns a Float32Array with one amount per pixel of @grid
export function resampleShadingAmounts(shading, grid) {
  var sw = shading.width, sh = shading.height, sb = shading.bbox;
  var w = grid.width, h = grid.height, b = grid.bbox;
  var src = shading.amounts;
  var out, cols, rows, x, y, k, r0, r1, wy;
  if (w == sw && h == sh && bboxesMatch(b, sb, (sb[2] - sb[0]) / sw * 1e-3)) {
    return src;
  }
  out = new Float32Array(w * h);
  cols = getSamplePositions(w, b[0], b[2], sw, sb[0], sb[2], false);
  rows = getSamplePositions(h, b[1], b[3], sh, sb[1], sb[3], true);
  for (y = 0; y < h; y++) {
    if (rows.i0[y] < 0) continue;
    r0 = rows.i0[y] * sw;
    r1 = rows.i1[y] * sw;
    wy = rows.f[y];
    for (x = 0; x < w; x++) {
      if (cols.i0[x] < 0) continue;
      k = cols.f[x];
      out[y * w + x] =
        (src[r0 + cols.i0[x]] * (1 - k) + src[r0 + cols.i1[x]] * k) * (1 - wy) +
        (src[r1 + cols.i0[x]] * (1 - k) + src[r1 + cols.i1[x]] * k) * wy;
    }
  }
  return out;
}

// For each of @n destination pixels between @min and @max, the two nearest
// source pixel centers (i0, i1; -1 outside the source) and the weight of i1.
// Rows run from max to min.
function getSamplePositions(n, min, max, srcN, srcMin, srcMax, flip) {
  var i0 = new Int32Array(n), i1 = new Int32Array(n), f = new Float32Array(n);
  var step = (max - min) / n, srcStep = (srcMax - srcMin) / srcN;
  var i, c, p;
  for (i = 0; i < n; i++) {
    c = flip ? max - (i + 0.5) * step : min + (i + 0.5) * step;
    p = (flip ? srcMax - c : c - srcMin) / srcStep - 0.5;
    if (p < -0.5 || p > srcN - 0.5) {
      i0[i] = -1;
      continue;
    }
    p = Math.max(0, Math.min(srcN - 1, p));
    i0[i] = Math.floor(p);
    i1[i] = Math.min(srcN - 1, i0[i] + 1);
    f[i] = p - i0[i];
  }
  return {i0: i0, i1: i1, f: f};
}

function bboxesMatch(a, b, tolerance) {
  for (var i = 0; i < 4; i++) {
    if (Math.abs(a[i] - b[i]) > tolerance) return false;
  }
  return true;
}
