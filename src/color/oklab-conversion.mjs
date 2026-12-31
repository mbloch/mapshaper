// OKLab conversion (Björn Ottosson, https://bottosson.github.io/posts/oklab/)
// RGB objects use 0-255 channels, as returned by parseColor().

export function rgbToOklab(rgb) {
  var r = toLinear(rgb.r / 255),
      g = toLinear(rgb.g / 255),
      b = toLinear(rgb.b / 255);
  var l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
      m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
      s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return {
    l: 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
  };
}

// Colors outside the sRGB gamut are clipped per channel.
export function oklabToRgb(lab) {
  var rgb = oklabToLinearRgb(lab);
  return {
    r: fromLinear(rgb.r) * 255,
    g: fromLinear(rgb.g) * 255,
    b: fromLinear(rgb.b) * 255
  };
}

// OKLCH is OKLab in polar form: lightness, chroma (colorfulness) and hue
// angle in degrees.
export function oklabToOklch(lab) {
  var h = Math.atan2(lab.b, lab.a) * 180 / Math.PI;
  return {l: lab.l, c: Math.sqrt(lab.a * lab.a + lab.b * lab.b), h: h < 0 ? h + 360 : h};
}

export function oklchToOklab(lch) {
  var rad = lch.h * Math.PI / 180;
  return {l: lch.l, a: lch.c * Math.cos(rad), b: lch.c * Math.sin(rad)};
}

// Converts an OKLCH color to sRGB (0-255 channels). A color outside the sRGB
// gamut keeps its hue, then its lightness, and gives up chroma: chroma is
// reduced to the most the gamut has at that hue and lightness.
export function oklchToRgb(lch) {
  var lab = oklchToOklab(lch);
  if (!oklabIsInGamut(lab)) {
    lab = oklchToOklab({l: lch.l, c: findMaxChroma(lch.l, lch.h, lch.c), h: lch.h});
  }
  return oklabToRgb(lab);
}

export function findMaxChroma(l, h, maxChroma) {
  var lo = 0, hi = maxChroma, mid;
  for (var i=0; i<24; i++) {
    mid = (lo + hi) / 2;
    if (oklabIsInGamut(oklchToOklab({l: l, c: mid, h: h}))) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return lo;
}

export function oklabIsInGamut(lab) {
  var rgb = oklabToLinearRgb(lab);
  var e = 1e-6;
  return rgb.r >= -e && rgb.r <= 1 + e && rgb.g >= -e && rgb.g <= 1 + e &&
    rgb.b >= -e && rgb.b <= 1 + e;
}

function oklabToLinearRgb(lab) {
  var l = cube(lab.l + 0.3963377774 * lab.a + 0.2158037573 * lab.b),
      m = cube(lab.l - 0.1055613458 * lab.a - 0.0638541728 * lab.b),
      s = cube(lab.l - 0.0894841775 * lab.a - 1.2914855480 * lab.b);
  return {
    r: 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    g: -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    b: -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
  };
}

function toLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function fromLinear(c) {
  c = c < 0 ? 0 : c > 1 ? 1 : c;
  return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

function cube(x) {
  return x * x * x;
}
