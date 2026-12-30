import { stop } from '../utils/mapshaper-logging';
import utils from '../utils/mapshaper-utils';

// Parse a formatted value in DMS DM or D to a numeric value. Numbers are returned
// unchanged, unless there is a format. Returns null if the value is empty,
// unparsable or impossible.
// Without a format, these are some of the supported styles:
//   35°16'55"S  S 35° 16′ 55″  -35 16 55  35:16:55  35d16m55s  35°16.5'S  35.28 S
export function parseDMS(str, fmt) {
  if (utils.isFiniteNumber(str)) {
    if (!fmt) return str;
    str = String(str); // e.g. 110636, if the format is DDMMSS
  }
  if (!utils.isString(str)) return null;
  var match = fmt ? getParsedFormat(fmt).rxp.exec(str.trim()) :
    defaultRxp.exec(standardizeDMS(str));
  var d, min, sec;
  if (!match) return null;
  min = +(match.groups.m || 0);
  sec = +(match.groups.s || 0);
  // (60 is accepted, because some software rounds 59.99 up to 60)
  if (min > 60 || sec > 60) return null;
  d = +(match.groups.d || 0) + min / 60 + sec / 3600;
  if (/[sw-]/i.test(match.groups.prefix || '') || /[sw]/i.test(match.groups.suffix || '')) {
    d = -d;
  }
  return isNaN(d) ? null : d;
}

var defaultRxp = /^(?<prefix>[nsew+-]?) ?(?<d>[0-9.]+)[d°:]? ?(?<m>[0-9.]*)[m':]? ?(?<s>[0-9.]*)"? ?(?<suffix>[nsew]?)$/i;

// Replace variants of the symbols in a DMS string and remove extra spaces
function standardizeDMS(str) {
  return str.trim()
    .replace(/\u2212/g, '-') // minus sign
    .replace(/[º˚]/g, '°')
    .replace(/[′’‘´`]/g, "'")
    .replace(/[″”“]|''/g, '"')
    .replace(/(m[0-9.]+)s|(M[0-9.]+)S/, '$1$2"') // here, "s" means seconds, not south
    .replace(/\s+/g, ' ')
    .replace(/ (?=[°'":])/g, '');
}

var formatCache = new Map();

function getParsedFormat(fmt) {
  if (!formatCache.has(fmt)) formatCache.set(fmt, parseFormat(fmt));
  return formatCache.get(fmt);
}

// Split a format string into codes and plain text, e.g. '[NS] DD° MM.MMM′'
// Returns:
//   parts: array of {type, text, integers, decimals} objects, where type is 'd', 'm'
//     or 's' (numbers), 'sign' or 'text'
//   d, m, s, sign: the part of each type (undefined if there isn't one)
//   rxp: RegExp for parsing strings in this format
function parseFormat(fmt) {
  var codeRxp = /\[[^\]]*\]|D+(\.D+)?|M+(\.M+)?|S+(\.S+)?/g;
  var o = {parts: []};
  var numbers = '';
  var end = 0;
  for (var match of fmt.matchAll(codeRxp)) {
    var code = match[0];
    var type = code[0] == '[' ? 'sign' : code[0].toLowerCase();
    if (type != 'sign' && type in o) continue; // a repeated letter is plain text
    if (type in o || type == 'sign' && !getSignType(code)) stopOnInvalidFormat(fmt);
    if (type != 'sign') numbers += type;
    addText(fmt.slice(end, match.index));
    o[type] = {
      type: type,
      text: code,
      integers: code.split('.')[0].length,
      decimals: (code.split('.')[1] || '').length
    };
    o.parts.push(o[type]);
    end = match.index + code.length;
  }
  addText(fmt.slice(end));
  // Only the last number can have decimals
  if (!['d', 'dm', 'dms'].includes(numbers) || o.m && o.d.decimals || o.s && o.m.decimals) {
    stopOnInvalidFormat(fmt);
  }
  o.rxp = new RegExp('^' + o.parts.map(getPartPattern).join('') + '$');
  return o;

  function addText(text) {
    if (text) o.parts.push({type: 'text', text: text});
  }
}

function stopOnInvalidFormat(fmt) {
  stop('Invalid DMS format string:', fmt);
}

// code: e.g. '[-]', '[+-]', '[N S]'
// Returns the characters in a sign code in a standard order, or null if the code is invalid
function getSignType(code) {
  var chars = Array.from('+-NSEW').filter(c => code.includes(c)).join('');
  var isValid = /^\[[NSEW, +-]+\]$/.test(code) && ['-', '+-', 'NS', 'EW', 'NSEW'].includes(chars);
  return isValid ? chars : null;
}

// Returns a RegExp pattern for parsing one part of a formatted value
function getPartPattern(part) {
  if (part.type == 'text') return utils.regexEscape(part.text);
  if (part.type == 'sign') {
    return part.text == '[-]' ? '(?<prefix>-)?' : '(?<prefix>[' + getSignType(part.text) + '])';
  }
  var digits = part.type == 'd' || part.integers == 1 ? '[0-9]+' : '[0-9]{' + part.integers + '}';
  return '(?<' + part.type + '>' + digits + (part.decimals ? '\\.[0-9]+' : '') + ')';
}

// coord: a number or a numeric string
// Returns null if coord is empty or not a number
export function formatDMS(coord, fmt) {
  if (utils.isString(coord) && coord.trim()) coord = Number(coord);
  if (!utils.isFiniteNumber(coord)) return null;
  if (!fmt) fmt = '[-]D°M\'S.SSS';
  var o = getParsedFormat(fmt);
  // [NSEW] can be used for parsing, but not for formatting
  if (o.sign && getSignType(o.sign.text) == 'NSEW') stopOnInvalidFormat(fmt);
  var values = formatNumbers(Math.abs(coord), o);
  if (o.sign) values.sign = formatSign(coord < 0, o.sign.text);
  return o.parts.map(part => part.type == 'text' ? part.text : values[part.type]).join('');
}

function formatSign(isNegative, code) {
  var type = getSignType(code);
  if (type == '-') return isNegative ? '-' : '';
  if (type == '+-') return isNegative ? '-' : '+';
  if (type == 'NS') return isNegative ? 'S' : 'N';
  return isNegative ? 'W' : 'E';
}

// val: absolute value of a coordinate
// o: parsed format
function formatNumbers(val, o) {
  if (!o.m) return {d: padInteger(val.toFixed(o.d.decimals), o.d.integers)};
  var last = o.s || o.m;
  var scale = Math.pow(10, last.decimals);
  // Round to the smallest unit first, so 59.99 seconds can carry over to the minutes
  var r = Math.floor(val * (o.s ? 3600 : 60) * scale + 0.5);
  var values = {};
  values[last.type] = padInteger(((r / scale) % 60).toFixed(last.decimals), last.integers);
  r = Math.floor(r / scale); // whole seconds or minutes
  if (o.s) {
    r = Math.floor(r / 60);
    values.m = padInteger(r % 60, o.m.integers);
  }
  values.d = padInteger(Math.floor(r / 60), o.d.integers);
  return values;
}

// Adds zeros to the integer part of a number
function padInteger(val, integers) {
  var parts = String(val).split('.');
  parts[0] = parts[0].padStart(integers, '0');
  return parts.join('.');
}
