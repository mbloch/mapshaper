import { internal } from './gui-core';

// Reads a color typed or pasted into a color field, and returns it as a
// six-digit hex value (#rrggbb), or null if it isn't a color. Accepts the colors
// that commands accept, and hex codes without the "#". Alpha is accepted and
// dropped, because the field holds an opaque color.
export function parseColorInput(str) {
  var s = String(str || '').trim();
  var rgb = internal.parseColor(/^[0-9a-f]+$/i.test(s) ? '#' + s : s);
  return rgb ? formatHex(rgb) : null;
}

// The formats a color field can show a color in
export var colorInputFormats = [
  {name: 'hex', label: 'HEX'},
  {name: 'rgb', label: 'RGB'},
  {name: 'hsl', label: 'HSL'},
  {name: 'oklch', label: 'OKLCH'}
];

// Shows a #rrggbb color in one of colorInputFormats, in a form that
// parseColorInput() reads back.
export function formatColorInput(hex, format) {
  var rgb = internal.parseHexColor(hex);
  var hsl, lch;
  if (!rgb) return hex;
  if (format == 'rgb') {
    return 'rgb(' + [rgb.r, rgb.g, rgb.b].join(', ') + ')';
  }
  if (format == 'hsl') {
    hsl = rgbToHsl(rgb);
    return 'hsl(' + round(hsl.h, 1) + ', ' + round(hsl.s * 100, 1) + '%, ' +
      round(hsl.l * 100, 1) + '%)';
  }
  if (format == 'oklch') {
    lch = internal.oklabToOklch(internal.rgbToOklab(rgb));
    // a gray has no hue
    return 'oklch(' + lch.l.toFixed(4) + ' ' + lch.c.toFixed(4) + ' ' +
      (lch.c < 0.00005 ? 0 : round(lch.h, 2)) + ')';
  }
  return internal.formatColor({r: rgb.r, g: rgb.g, b: rgb.b, a: 1});
}

function rgbToHsl(rgb) {
  var r = rgb.r / 255, g = rgb.g / 255, b = rgb.b / 255;
  var max = Math.max(r, g, b), min = Math.min(r, g, b);
  var d = max - min;
  var l = (max + min) / 2;
  var h = 0, s = 0;
  if (d > 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (max == r) h = ((g - b) / d + 6) % 6;
    else if (max == g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return {h: h, s: s, l: l};
}

function round(val, decimals) {
  var k = Math.pow(10, decimals);
  return Math.round(val * k) / k;
}

function formatHex(rgb) {
  return internal.formatColor({r: rgb.r, g: rgb.g, b: rgb.b, a: 1});
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}
