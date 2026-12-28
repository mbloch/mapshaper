import { sha1 } from '../utils/mapshaper-sha1';

// Gets the width of a label's text. This is needed for label-align (svg-label-align.mjs),
// and for testing if a label fits its path (svg-label-fit.mjs).
//
// The GUI measures text by rendering it, and Node reads the installed font files
// (mapshaper-text-measure.mjs). Widths are cached here, and are never added to the
// user's data. The cache key contains every value that affects the width, so a cached
// width can't be out of date.
//
// See docs/development/label-tool-design.md.

// Properties the width depends on. A change to any of them gives a different
// fingerprint, so a measurement is never read for text it does not describe.
//
// Note that 'css' and 'class' are deliberately absent: both can change the
// rendered font through a stylesheet mapshaper cannot see, so no fingerprint
// over record values could detect it.
var MEASURED_PROPERTIES = ['font-family', 'font-size', 'font-weight',
  'font-style', 'font-stretch', 'letter-spacing'];

var HASH_LENGTH = 12;

// Entries are a dozen bytes of key and a number, and one per distinct text and
// font -- typing a label adds one per keystroke, since each prefix is its own
// string. The cap is generous enough never to be reached in an editing session
// and small enough to bound a session that runs for days.
var CACHE_LIMIT = 20000;

var cache = new Map();
var measureFn = null;
var measuring = false;

// Sets the function for measuring text: (rec) -> width in px, or null. Called at startup
// by the GUI, and by mapshaper-api.mjs outside of a browser. Text is measured when a
// width is first needed, so other code doesn't have to measure labels in advance.
export function setTextMeasureFunction(fn) {
  measureFn = fn || null;
}

// The width of @rec's text in px at its own font size, or null if it cannot be
// known. Measures on demand and remembers the answer, including a failure to
// measure, so a label that cannot be measured is not measured repeatedly.
export function getMeasuredTextWidth(rec) {
  var hash, width;
  if (!rec || !rec['label-text']) return null;
  hash = getTextWidthKey(rec);
  if (cache.has(hash)) return cache.get(hash) || null;
  // Nothing to measure with is not an answer about this text, so it is not
  // remembered as one. Caching it would mean that whatever rendered before a
  // measure function was installed -- or during any window in which none is --
  // decided the width of that text for the rest of the session.
  if (!measureFn) return null;
  width = measure(rec);
  if (cache.size >= CACHE_LIMIT) cache.clear();
  cache.set(hash, width || 0);
  return width;
}

// A measurement is itself a render, so it must not ask for one: rendering an
// aligned label reads a width, and a measurement taken in the middle of that
// would be measuring in order to measure. The GUI's measure function drops
// label-align for this reason; the flag is the backstop.
function measure(rec) {
  var width;
  if (measuring) return null;
  measuring = true;
  try {
    width = measureFn(rec);
  } catch (e) {
    width = null;
  }
  measuring = false;
  return width > 0 ? width : null;
}

// Fingerprint of the values a width depends on, and so the key it is kept
// under.
export function getTextWidthKey(rec) {
  var parts = [toHashInput(rec && rec['label-text'])];
  for (var i = 0; i < MEASURED_PROPERTIES.length; i++) {
    parts.push(toHashInput(rec && rec[MEASURED_PROPERTIES[i]]));
  }
  // \n is safe as a separator: label-text may contain newlines, but it is the
  // only multi-line field and it is always first
  return sha1(parts.join('\n')).substr(0, HASH_LENGTH);
}

function toHashInput(val) {
  return val === null || val === undefined ? '' : String(val);
}

// For tests, and for a session that wants to measure again from scratch.
export function clearTextWidthCache() {
  cache.clear();
  capHeightCache.clear();
}

// How tall a font's capitals are, as a fraction of its size, which is what a
// number centred on a symbol is centred by: digits are as tall as capitals
// in nearly every font, and they are what a numbered marker holds. Measured
// the same two ways as a width, and remembered per face -- the ratio does not
// depend on the size or the text.
var CAP_HEIGHT_PROPERTIES = ['font-family', 'font-weight', 'font-style', 'font-stretch'];
var capHeightCache = new Map();
var capHeightFn = null;

// (rec) -> cap height as a fraction of the font size, or null
export function setCapHeightFunction(fn) {
  capHeightFn = fn || null;
}

// The cap height of @rec's font as a fraction of its size, or null if it
// cannot be known
export function getMeasuredCapHeight(rec) {
  var key, ratio;
  if (!capHeightFn) return null;
  key = CAP_HEIGHT_PROPERTIES.map(function(name) {
    return toHashInput(rec && rec[name]);
  }).join('\n');
  if (capHeightCache.has(key)) return capHeightCache.get(key);
  try {
    ratio = capHeightFn(rec);
  } catch (e) {
    ratio = null;
  }
  ratio = ratio > 0 && ratio < 2 ? ratio : null;
  capHeightCache.set(key, ratio);
  return ratio;
}

export function getTextWidthCacheSize() {
  return cache.size;
}
