// Saved settings: a panel's settings, saved to apply later -- the styles of
// the label, layer style and hillshade panels, and the color scheme panel's
// raster palettes. Saving
// takes one click: each gets the next of "Style 1", "Style 2", and so on,
// rather than a name typed into a prompt, and can be renamed in the menu
// (gui-saved-settings-menu.mjs). They belong to the session: they are kept
// in memory (gui-saved-settings-store.mjs) and saved in snapshots (see
// formatSnapshotGuiState()), not in the browser, and opening a snapshot adds
// its saved settings to the session's.
//
// A list is [{name, created, settings}], newest first, with names unique
// within it. @settings is an object of the panel's own, which the panel
// checks before using it, since a session can come from anywhere.

// The kinds of saved settings, by their key in a session
// (the layer style panel's styles are by geometry type, as -style has
// different properties for each)
export var SAVED_SETTINGS_KINDS = {
  label: {prefix: 'Style'},
  polygon: {prefix: 'Style'},
  line: {prefix: 'Style'},
  hillshade: {prefix: 'Style'},
  palette: {prefix: 'Palette'}
};

var MAX_STYLE_VALUE_LENGTH = 1000;

// the most items read from a snapshot
var MAX_ITEMS = 200;
var MAX_NAME_LENGTH = 60;

// Adds @settings at the top of @list under the next name, or if an item has
// the same settings, moves it to the top
// Returns {list, item}
export function addSavedSettings(list, settings, prefix, created) {
  var same = findSavedSettings(list, settings);
  return moveToTop(list, same, same ? Object.assign({}, same, {created: created}) :
    {name: getNextSavedName(list, prefix), created: created, settings: settings});
}

// Like addSavedSettings(), under @name, which an item with the same settings
// takes. Returns null if another item has the name.
export function addNamedSavedSettings(list, settings, name, created) {
  var same = findSavedSettings(list, settings);
  if (!isSavedNameAvailable(list, name, same ? same.name : null)) return null;
  return moveToTop(list, same, {name: readSavedName(name), created: created,
    settings: same ? same.settings : settings});
}

// The item with the same settings as @settings, if any
export function findSavedSettings(list, settings) {
  var key = getSavedSettingsKey(settings);
  return list.find(function(item) {
    return getSavedSettingsKey(item.settings) == key;
  }) || null;
}

function moveToTop(list, prev, item) {
  return {
    list: [item].concat(list.filter(function(other) { return other != prev; })),
    item: item
  };
}

export function removeSavedSettings(list, name) {
  return list.filter(function(item) {
    return item.name != name;
  });
}

// A typed name as it would be saved, or '' if there's nothing to it
export function readSavedName(name) {
  return String(name).trim().slice(0, MAX_NAME_LENGTH);
}

// Whether @name, as typed, can be the name of the item called @current
export function isSavedNameAvailable(list, name, current) {
  name = readSavedName(name);
  return name !== '' && !list.some(function(item) {
    return item.name == name && item.name != current;
  });
}

// Returns the list with the item called @name renamed, or null if @newName
// can't be used
export function renameSavedItem(list, name, newName) {
  if (!isSavedNameAvailable(list, newName, name)) return null;
  newName = readSavedName(newName);
  return list.map(function(item) {
    return item.name == name ? Object.assign({}, item, {name: newName}) : item;
  });
}

// Adds the items of @incoming whose settings aren't in @list, renamed if
// their name is taken, and puts them in order
export function mergeSavedSettings(list, incoming, prefix) {
  var keys = list.map(function(item) { return getSavedSettingsKey(item.settings); });
  var out = list.slice();
  incoming.forEach(function(item) {
    var key = getSavedSettingsKey(item.settings);
    var taken = out.some(function(other) { return other.name == item.name; });
    if (keys.indexOf(key) > -1) return;
    keys.push(key);
    out.push({name: taken ? getNextSavedName(out, prefix) : item.name, created: item.created,
      settings: item.settings});
  });
  return out.sort(function(a, b) {
    return b.created - a.created;
  });
}

// "<prefix> <n>", one more than the highest number of a name like that
export function getNextSavedName(list, prefix) {
  var re = new RegExp('^' + prefix + ' (\\d+)$');
  var n = list.reduce(function(memo, item) {
    var match = re.exec(item.name);
    return match ? Math.max(memo, +match[1]) : memo;
  }, 0);
  return prefix + ' ' + (n + 1);
}

// A list as it is stored or saved in a session, leaving out items that
// aren't {name, settings}
export function readSavedSettingsList(list) {
  if (!Array.isArray(list)) return [];
  return list.filter(function(item) {
    return !!item && typeof item == 'object' && typeof item.name == 'string' && item.name !== '' &&
      isPlainObject(item.settings);
  }).slice(0, MAX_ITEMS).map(function(item) {
    return {
      name: item.name.slice(0, MAX_NAME_LENGTH),
      created: item.created > 0 ? +item.created : 0,
      settings: item.settings
    };
  });
}

// A saved label or layer style as {property: value}, with only the
// properties in @fields, and values that are numbers or strings. The values
// go into -labels and -style commands, quoted, and a string with a backslash
// is left out: a backslash before the closing quote would escape it.
export function readSavedStyleValues(style, fields) {
  var out = {};
  if (!isPlainObject(style)) return out;
  fields.forEach(function(field) {
    var val = Object.prototype.hasOwnProperty.call(style, field) ? style[field] : undefined;
    if (typeof val == 'number' ? isFinite(val) :
        typeof val == 'string' && val.length <= MAX_STYLE_VALUE_LENGTH && val.indexOf('\\') == -1) {
      out[field] = val;
    }
  });
  return out;
}

// The same string for the same settings, whatever the order of their keys
export function getSavedSettingsKey(settings) {
  return JSON.stringify(sortKeys(settings));
}

function sortKeys(val) {
  if (Array.isArray(val)) return val.map(sortKeys);
  if (!isPlainObject(val)) return val;
  return Object.keys(val).sort().reduce(function(memo, key) {
    memo[key] = sortKeys(val[key]);
    return memo;
  }, {});
}

function isPlainObject(val) {
  return !!val && typeof val == 'object' && !Array.isArray(val);
}
