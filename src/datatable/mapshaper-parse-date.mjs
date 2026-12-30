import { stop, warn } from '../utils/mapshaper-logging';
import utils from '../utils/mapshaper-utils';

// Year first, with an optional time and UTC offset, e.g. 2026-02-01, 2026/2/1,
// 2026-02-01 10:30, 2026-02-01T10:30:00.000Z
var yearFirstRxp = new RegExp('^(?<Y>\\d{4})(([-/.])(?<M>\\d{1,2})(\\3(?<D>\\d{1,2})' +
  '((T| +)(?<H>\\d{1,2}):(?<m>\\d\\d)(:(?<s>\\d\\d(\\.\\d+)?))?' +
  ' ?(?<zone>Z|UTC|GMT|[+-]\\d\\d(:?\\d\\d)?)?)?)?)?$', 'i');

// e.g. 1/2/2026, 1.2.26 (the order of the day and month depends on the country)
var yearLastRxp = /^\d{1,2}([-/.])\d{1,2}\1(\d{4}|\d\d)(?!\d)/;

var months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august',
  'september', 'october', 'november', 'december'];

var patterns = {
  YYYY: '(?<Y>\\d{4})',
  YY: '(?<Y>\\d\\d)',
  MMM: '(?<M>[a-z]{3,9})\\.?',
  M: '(?<M>\\d{1,2})',
  D: '(?<D>\\d{1,2})',
  H: '(?<H>\\d{1,2})',
  m: '(?<m>\\d\\d)',
  s: '(?<s>\\d\\d(?:\\.\\d+)?)'
};

// Strings that couldn't be parsed by the current command
var failed = new Set();

// Convert a string to a Date. Times are UTC, unless the string has a UTC offset.
// Returns null if the value is empty or can't be parsed. Dates are returned unchanged.
// fmt: (optional) e.g. 'DD/MM/YYYY'; required unless the year is first
export function parseDate(val, fmt) {
  var str, match, date;
  if (utils.isDate(val)) return isNaN(+val) ? null : val;
  if (fmt !== undefined) fmt = getParsedFormat(fmt);
  if (utils.isFiniteNumber(val)) val = String(val); // e.g. 20260201
  str = utils.isString(val) ? val.trim() : '';
  if (!str) return null;
  match = (fmt || yearFirstRxp).exec(str);
  if (!match && !fmt && yearLastRxp.test(str)) stopOnAmbiguousDate(str);
  date = match ? makeDate(match.groups) : null;
  if (!date) failed.add(str);
  return date;
}

// Show a warning if parseDate() was unable to parse some strings (called after
// each command, so there is one message instead of one per record)
export function reportDateErrors() {
  var examples = Array.from(failed);
  clearDateErrors();
  if (examples.length === 0) return;
  warn(examples.length == 1 ?
    utils.format('parse_date() was unable to read this value: "%s"', examples[0]) :
    utils.format('parse_date() was unable to read %d different values, including "%s"', examples.length, examples[0]));
}

export function clearDateErrors() {
  failed.clear();
}

function stopOnAmbiguousDate(str) {
  var match = yearLastRxp.exec(str);
  var end = match[1] + (match[2].length == 4 ? 'YYYY' : 'YY');
  if (/^[T ]+\d+:\d\d/.test(str.slice(match[0].length))) {
    end += ' HH:mm' + (/:\d\d:\d\d/.test(str) ? ':ss' : '');
  }
  stop(utils.format('Ambiguous date: %s. Add a format, e.g. parse_date(d, \'%s\') or parse_date(d, \'%s\')',
    str, 'MM' + match[1] + 'DD' + end, 'DD' + match[1] + 'MM' + end));
}

// Returns null if a value is out of range, e.g. February 30
function makeDate(o) {
  var year = +o.Y, month = o.M ? parseMonth(o.M) : 1, day = +(o.D || 1);
  var hours = +(o.H || 0), minutes = +(o.m || 0), seconds = +(o.s || 0);
  var d = new Date(0);
  if (o.Y.length == 2) year += year < 69 ? 2000 : 1900; // same as strptime()
  d.setUTCFullYear(year, month - 1, day); // (Date.UTC() changes the years 0-99)
  if (d.getUTCMonth() != month - 1 || d.getUTCDate() != day) return null;
  if (hours > 23 || minutes > 59 || seconds >= 60) return null;
  d.setUTCHours(hours, minutes, 0, Math.floor(seconds * 1000 + 1e-6));
  return new Date(+d - parseOffset(o.zone) * 6e4);
}

// Returns NaN if the name of a month is not recognized
function parseMonth(str) {
  if (/^\d/.test(str)) return +str;
  var i = months.findIndex(name => name.startsWith(str.toLowerCase()) || str.toLowerCase() == 'sept' && name == 'september');
  return i == -1 ? NaN : i + 1;
}

// Returns a UTC offset in minutes
function parseOffset(str) {
  var match = /^([+-])(\d\d):?(\d\d)?$/.exec(str || '');
  return match ? (match[1] == '-' ? -1 : 1) * (match[2] * 60 + +(match[3] || 0)) : 0;
}

var formatCache = new Map();

function getParsedFormat(fmt) {
  if (!formatCache.has(fmt)) formatCache.set(fmt, parseFormat(fmt));
  return formatCache.get(fmt);
}

// Returns a RegExp for parsing strings in a format like 'DD/MM/YYYY HH:mm'
function parseFormat(fmt) {
  var codes = '', pattern = '', end = 0;
  if (!utils.isString(fmt)) stopOnInvalidFormat(fmt);
  for (var match of fmt.matchAll(/YYYY|YY|MMMM?|MM?|DD?|HH?|mm|ss/g)) {
    var code = match[0];
    var key = patterns[code] ? code : code.slice(0, code.length > 2 ? 3 : 1);
    var next = match.index + code.length;
    // Numbers can have one digit (e.g. 1/2/2026), unless there is no separator (20260201)
    var isJoined = end == match.index && end > 0 || /^[YMDHms]/.test(fmt.slice(next));
    if (codes.includes(code[0])) stopOnInvalidFormat(fmt);
    codes += code[0];
    pattern += utils.regexEscape(fmt.slice(end, match.index)) +
      (isJoined && code.length == 2 ? patterns[key].replace('{1,2}', '{2}') : patterns[key]);
    end = next;
  }
  // Smaller units need the larger ones
  if (!['Y', 'MY', 'DMY', 'DHMY', 'DHMYm', 'DHMYms'].includes(Array.from(codes).sort().join(''))) {
    stopOnInvalidFormat(fmt);
  }
  return new RegExp('^' + pattern + utils.regexEscape(fmt.slice(end)) + '$', 'i');
}

function stopOnInvalidFormat(fmt) {
  stop('Invalid date format:', fmt + '.', 'Use codes like YYYY, MM, DD, HH, mm and ss, e.g. DD/MM/YYYY');
}
