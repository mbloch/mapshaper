import { stop } from '../utils/mapshaper-logging';
import utils from '../utils/mapshaper-utils';
import { lookupColorName } from '../color/color-names';
import { oklchToRgb } from '../color/oklab-conversion';

var hexRxp = /^#([a-f0-9]{3,4}|[a-f0-9]{6}|[a-f0-9]{8})$/i;
var numberRxp = /^[+-]?([0-9]+\.?[0-9]*|\.[0-9]+)%?$/;

// Parses a CSS color: a name, hex code, rgb(), hsl() or oklch(), with or without
// alpha. Functions can have commas or spaces between the values.
// Returns {r, g, b, a} (r, g and b are 0-255 and may be fractional; a is 0-1), or
// null if the color is invalid or not supported.
export function parseColor(arg) {
  var str = arg ? String(arg).trim().toLowerCase() : '';
  var hexStr = hexRxp.test(str) ? str : lookupColorName(str);
  return hexStr ? parseHexColor(hexStr) : parseColorFunction(str);
}

// Converts colors that some programs can't read, like oklch() and
// rgb(255 0 0 / 50%), to hex or rgba(). Other values are returned unchanged.
export function getPortableColor(val) {
  var isFunction = utils.isString(val) && val.includes('(');
  var rgb = isFunction && !/^rgba?\([0-9., ]+,[0-9., ]+\)$/.test(val) ? parseColor(val) : null;
  return rgb ? formatColor(rgb) : val;
}

export function validateColor(arg) {
  if (!parseColor(arg)) {
    stop("Unsupported color:", arg);
  }
  return true;
}

function parseColorFunction(str) {
  var match = /^(rgb|hsl|oklch)a?\(([^()]*)\)$/.exec(str);
  var args = match ? match[2].trim().split(/\s*[\s,/]\s*/) : [];
  var parse = match && {rgb: parseRgbArgs, hsl: parseHslArgs, oklch: parseOklchArgs}[match[1]];
  var rgb, alpha;
  if (args.length != 3 && args.length != 4) return null;
  rgb = parse(args);
  alpha = args.length == 4 ? parseNumberOrPercent(args[3], 1) : 1;
  if (!rgb || isNaN(alpha)) return null;
  return {r: rgb.r, g: rgb.g, b: rgb.b, a: utils.clamp(alpha, 0, 1)};
}

function parseRgbArgs(args) {
  var channels = args.slice(0, 3).map(function(arg) {
    return utils.clamp(parseNumberOrPercent(arg, 255), 0, 255);
  });
  if (channels.some(isNaN)) return null;
  return {r: channels[0], g: channels[1], b: channels[2]};
}

function parseHslArgs(args) {
  var h = parseHue(args[0]);
  var sat = parsePercent(args[1]);
  var light = parsePercent(args[2]);
  return isNaN(h) || isNaN(sat) || isNaN(light) ? null : hslToRgb(h, sat, light);
}

// L is 0-1 or a percent; C is a number, or a percent of 0.4, as in CSS
function parseOklchArgs(args) {
  var l = parseNumberOrPercent(args[0], 1);
  var c = parseNumberOrPercent(args[1], 0.4);
  var h = parseHue(args[2]);
  if (isNaN(l) || isNaN(c) || isNaN(h)) return null;
  return oklchToRgb({l: utils.clamp(l, 0, 1), c: Math.max(c, 0), h: h});
}

// Returns NaN if the value is invalid. 100% is converted to pctScale.
function parseNumberOrPercent(arg, pctScale) {
  if (arg == 'none') return 0;
  if (!numberRxp.test(arg)) return NaN;
  return arg.endsWith('%') ? parseFloat(arg) / 100 * pctScale : parseFloat(arg);
}

// degrees, from a number or an angle with a CSS unit
function parseHue(arg) {
  var match = /^([+-]?(?:[0-9]+\.?[0-9]*|\.[0-9]+))(deg|rad|grad|turn)?$/.exec(arg);
  var val, unit;
  if (arg == 'none') return 0;
  if (!match) return NaN;
  val = parseFloat(match[1]);
  unit = match[2] || 'deg';
  if (unit == 'rad') val = val * 180 / Math.PI;
  if (unit == 'grad') val = val * 0.9;
  if (unit == 'turn') val = val * 360;
  return ((val % 360) + 360) % 360;
}

// 0-1; the percent sign is optional, as in the space-separated syntax
function parsePercent(arg) {
  if (arg == 'none') return 0;
  if (!numberRxp.test(arg)) return NaN;
  return utils.clamp(parseFloat(arg), 0, 100) / 100;
}

function hslToRgb(h, s, l) {
  var c = (1 - Math.abs(2 * l - 1)) * s;
  var x = c * (1 - Math.abs((h / 60) % 2 - 1));
  var m = l - c / 2;
  var rgb = h < 60 ? [c, x, 0] :
    h < 120 ? [x, c, 0] :
    h < 180 ? [0, c, x] :
    h < 240 ? [0, x, c] :
    h < 300 ? [x, 0, c] : [c, 0, x];
  return {r: (rgb[0] + m) * 255, g: (rgb[1] + m) * 255, b: (rgb[2] + m) * 255};
}

export function formatColor(o) {
  return o.a < 1 ? formatRGBA(o) : formatHexColor(o);
}

function formatHexColor(o) {
  return "#" + formatHexChannel(o.r) + formatHexChannel(o.g) + formatHexChannel(o.b);

}

function formatRGBA(o) {
  var rgb = snapHexChannel(o.r) + ',' + snapHexChannel(o.g) + ',' + snapHexChannel(o.b);
  return o.a < 1 ?
    'rgba(' + rgb + ',' + snapAlpha(o.a) + ')' :
    'rgb(' + rgb + ')';
}

function snapAlpha(a) {
  a = +a || 0;
  a = Math.round(a * 1000) / 1000; // round to thousandths
  return utils.clamp(a, 0, 1);
}

function snapHexChannel(arg) {
  return Math.round(utils.clamp(+arg || 0, 0, 255));
}

// arg: should be number in 0-255 range
function formatHexChannel(arg) {
  return snapHexChannel(arg).toString(16).padStart(2, '0');
}

// returns {r, g, b, a} object, or null
export function parseHexColor(str) {
  var match = hexRxp.exec(str);
  var hex = match ? match[1] : '';
  if (!hex) return null;
  if (hex.length == 3 || hex.length == 4) {
    // expand shorthand, e.g. #f90 -> #ffcc00
    hex = hex.split('').map(function(c) { return c + c; }).join('');
  }
  return {
    r: parseInt(hex.substr(0, 2), 16),
    g: parseInt(hex.substr(2, 2), 16),
    b: parseInt(hex.substr(4, 2), 16),
    a: hex.length == 8 ? parseInt(hex.substr(6, 2), 16) / 255 : 1
  };
}

function toHSV(rgb) {
  var r = rgb.r,
      g = rgb.g,
      b = rgb.b,
      max = Math.max(r, g, b),
      min = Math.min(r, g, b),
      diff = max - min,
      h;
  if (diff === 0) {
    h = 0;
  } else if (r == max) {
    h = (g - b) / diff;
  } else if (g == max) {
    h = (b - r) / diff + 2;
  } else {
    h = (r - g) / diff + 4;
  }
  h *= 60;
  if (h < 0) h += 360;
  return {
    h: h,
    s: max == 0 ? 0 : 255 * (1 - min / max),
    v: max,
    a: rgb.a
  };
}

function fromHSV(hsv) {
  var h = hsv.h,
      s = hsv.s / 255,
      v = hsv.v,
      hi = Math.floor(h / 60) % 6,
      f = h / 60 - Math.floor(h / 60),
      p = (v * (1 - s)),
      q = (v * (1 - f * s)),
      t = (v * (1 - (1 - f) * s)),
      r, g, b;
  if (hi === 0) {
    r = v; g = t; b = p;
  } else if (hi == 1) {
    r = q; g = v; b = p;
  } else if (hi == 2) {
    r = p; g = v; b = t;
  } else if (hi == 3) {
    r = p; g = q; b = v;
  } else if (hi == 4) {
    r = t; g = p; b = v;
  } else {
    r = v; g = p; b = q;
  }
  return {
    r: r,
    g: g,
    b: b,
    a: hsv.a
  };
}
