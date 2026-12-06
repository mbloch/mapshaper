import { GUI } from './gui-lib';
import { showPopupAlert } from './gui-alert';
import {
  getInstalledFonts, getFontMenuGroups, noteFontChoice, getSystemFontFamilies,
  filterUsableFontFamilies, fontIsAvailable, quoteFontName, getFontScriptSample,
  loadFontScriptProbe
} from './gui-label-fonts';

// What the font menus list, shared by every one of them: the label panel's,
// the symbol panel's and the scale bar's.
//
// The recommended fonts are found by checking a list of names, which any
// browser can do. The rest of the computer's fonts can only be listed through
// queryLocalFonts(), which only Chromium has, and which asks the user's
// permission the first time. Once it is given, Chromium lists the fonts
// without asking again, so they are loaded as soon as a menu is first shown.
//
// See "Fonts beyond the recommended list" in docs/development/label-tool-design.md.

// The menu entry that asks for the computer's fonts, or says why they cannot
// be listed. Not a font name: no family begins with two underscores.
var SHOW_ALL_FONTS = '__all_fonts__';
var RECENT_FONTS_KEY = 'mapshaper.recent_fonts';
var MAX_RECENT_FONTS = 6;

// 'unsupported'  this browser cannot list fonts (Firefox, Safari, or Chromium
//                on a page that is not https)
// 'denied'       the user refused
// 'prompt'       it can, once the user asks
// 'loading'
// 'loaded'
var systemFontState = null;
var systemFonts = [];
var listeners = [];
// The fonts being tried on one target (see noteFontChoice())
var recentFontTrial = null;

// Fills a font menu. The menu belongs to whoever called this, who rebuilds it
// when onFontMenuChange() says the list is different.
export function appendFontOptions(select) {
  var option;
  initSystemFonts();
  if (systemFontState != 'loaded') {
    option = document.createElement('option');
    option.value = SHOW_ALL_FONTS;
    option.className = 'font-menu-action';
    option.textContent = getFontMenuActionLabel(systemFontState);
    option.disabled = systemFontState == 'loading';
    select.appendChild(option);
  }
  var recommended = getInstalledFonts();
  var recommendedNames = {};
  recommended.forEach(function(group) {
    group.fonts.forEach(function(name) { recommendedNames[name] = true; });
  });
  getFontMenuGroups(recommended, systemFonts, getShownRecentFonts())
    .forEach(function(group) {
      var optgroup = document.createElement('optgroup');
      optgroup.label = group.name;
      group.fonts.forEach(function(fontName) {
        var sample = recommendedNames[fontName] ? '' : getFontScriptSample(fontName);
        optgroup.appendChild(makeFontOption(fontName, sample));
      });
      select.appendChild(optgroup);
    });
}

// Where the fonts cannot be listed, the entry stays in the same place and
// says why when it is chosen, rather than leaving the user to wonder why the
// menu is shorter than in another browser.
function getFontMenuActionLabel(state) {
  if (state == 'loading') return 'Loading fonts…';
  if (state == 'prompt') return 'Show all fonts on this computer';
  return 'More fonts';
}

// The fallback is for the name of a font with no Latin letters, which would
// otherwise be drawn in the browser's default serif.
//
// The sample is drawn by the stylesheet from data-sample rather than being
// text in the option, because the closed menu shows the chosen option's text,
// and draws it in the panel's font rather than the font named.
function makeFontOption(fontName, sample) {
  var option = document.createElement('option');
  option.value = fontName;
  option.textContent = fontName;
  option.style.fontFamily = quoteFontName(fontName) + ', sans-serif';
  if (sample) option.setAttribute('data-sample', sample);
  return option;
}

// The font chosen in a menu filled by appendFontOptions(), or '' for an entry
// that is not a font, after which the caller puts back what the menu showed.
//
// Called from the menu's change handler, because asking for the computer's
// fonts needs the click that chose the entry.
//   target: what the font is for, as noteFontChoice() takes it: a font tried
//     and then replaced on the same target is not kept as a recent font
export function readFontMenuChoice(select, target) {
  var value = select.value;
  if (value == SHOW_ALL_FONTS) {
    requestSystemFonts();
    return '';
  }
  if (value) noteRecentFont(value, target);
  return value;
}

// Keys that would change a closed menu's choice without opening it, as they do
// in Firefox on Windows, one entry per key press. In a font menu that means
// restyling the labels with every step and stopping on the entry that opens a
// popup. The panels' other menus do not answer to arrow keys either. Typing a
// letter jumps to the next name starting with it, which in a menu of groups
// is no way to find a font. Space still opens the menu, and keys pressed in
// an open customizable select go to its options. The event is not stopped,
// and keys with a modifier are left alone, so shortcuts are unaffected.
var MENU_STEP_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Home', 'End', 'PageUp', 'PageDown'];

export function ignoreMenuStepKeys(select) {
  select.addEventListener('keydown', function(e) {
    if (e.target == select && isMenuStepKey(e)) e.preventDefault();
  });
}

function isMenuStepKey(e) {
  if (e.metaKey || e.ctrlKey || e.altKey) return false;
  return MENU_STEP_KEYS.indexOf(e.key) > -1 || (e.key.length == 1 && e.key != ' ');
}

// Calls @fn whenever the menus' list of fonts changes; returns a function
// that stops it
export function onFontMenuChange(fn) {
  listeners.push(fn);
  return function() {
    listeners = listeners.filter(function(listener) { return listener != fn; });
  };
}

function initSystemFonts() {
  if (systemFontState) return;
  if (typeof window == 'undefined' || typeof window.queryLocalFonts != 'function') {
    systemFontState = 'unsupported';
    return;
  }
  systemFontState = 'prompt';
  getPermissionState().then(function(state) {
    if (state == 'granted') {
      loadSystemFonts().catch(function() {});
    } else if (state == 'denied') {
      setSystemFontState('denied');
    }
  });
}

function getPermissionState() {
  try {
    return navigator.permissions.query({name: 'local-fonts'}).then(function(status) {
      return status.state;
    }, function() {
      return 'prompt';
    });
  } catch (e) {
    return Promise.resolve('prompt');
  }
}

function loadSystemFonts() {
  setSystemFontState('loading');
  return window.queryLocalFonts().then(function(faces) {
    if (faces.length > 0) return faces;
    // Chromium answers a refusal with an empty list rather than an error, and
    // a prompt closed without an answer the same way
    return getPermissionState().then(function(state) {
      if (state == 'denied') throw makeError('NotAllowedError');
      if (state != 'granted') throw makeError('AbortError');
      return faces;
    });
  }).then(function(faces) {
    return loadFontScriptProbe().then(function() {
      return filterUsableFontFamilies(getSystemFontFamilies(faces));
    });
  }).then(function(names) {
    systemFonts = names;
    setSystemFontState('loaded');
  }, function(e) {
    setSystemFontState(e && e.name == 'NotAllowedError' ? 'denied' : 'prompt');
    throw e;
  });
}

// The first try is from the menu, and Chromium refuses it if it no longer
// counts the choice as a click (an activation lasts a few seconds from the
// click that opened the menu). A button click always counts, so that is the
// second try.
function requestSystemFonts() {
  if (systemFontState == 'unsupported') return showUnsupported();
  if (systemFontState == 'denied') {
    return showLoadProblem(makeError('NotAllowedError'), 'More fonts');
  }
  if (systemFontState != 'prompt') return;
  loadSystemFonts().catch(function(e) {
    if (e && e.name == 'SecurityError') {
      showPopupAlert('Mapshaper can add the other fonts on this computer to its ' +
        'font menus. Your browser will ask for permission first.', 'Show all fonts')
        .button('Continue', function() {
          loadSystemFonts().catch(showLoadProblem);
        });
    } else {
      showLoadProblem(e);
    }
  });
}

// A prompt the user closed is not a problem to report
function showLoadProblem(e, title) {
  var msg;
  if (e && e.name == 'AbortError') return;
  msg = e && e.name == 'NotAllowedError' ?
    'Your browser was not given permission to list the fonts on this computer. ' +
      'You can allow it in this site\'s settings, then reload the page.' :
    'Your browser could not list the fonts on this computer.';
  showPopupAlert(msg, title || 'Show all fonts');
}

// Chromium only offers the font list to a secure page, and the browsers
// without it have no way to list fonts at all
function showUnsupported() {
  var msg = 'This browser can\'t list the fonts on this computer, so the font ' +
    'menus show the recommended fonts that are installed. Desktop Chrome and ' +
    'Edge can list them all';
  msg += window.isSecureContext ? '.' :
    ', when the page is loaded over a secure (https) connection.';
  showPopupAlert(msg, 'More fonts');
}

function setSystemFontState(state) {
  systemFontState = state;
  notifyListeners();
}

function notifyListeners() {
  listeners.slice().forEach(function(fn) { fn(); });
}

// Recent fonts are saved in the browser, so they are at the top of the menu
// in the next session too. One that is not installed here is left out of the
// menu but kept in the list.
function getRecentFonts() {
  var list = GUI.getSavedValue(RECENT_FONTS_KEY);
  return Array.isArray(list) ? list.filter(function(name) {
    return typeof name == 'string' && !!name;
  }) : [];
}

function getShownRecentFonts() {
  return getRecentFonts().filter(function(name) {
    return systemFonts.indexOf(name) > -1 || fontIsAvailable(name);
  });
}

// The menus are rebuilt after the change that chose the font is done with,
// rather than out from under it
function noteRecentFont(name, target) {
  var list = getRecentFonts();
  var o = noteFontChoice(list, recentFontTrial, target, name, MAX_RECENT_FONTS);
  recentFontTrial = o.trial;
  if (o.list.join('\n') == list.join('\n')) return;
  GUI.setSavedValue(RECENT_FONTS_KEY, o.list);
  setTimeout(notifyListeners, 0);
}

function makeError(name) {
  var e = new Error(name);
  e.name = name;
  return e;
}
