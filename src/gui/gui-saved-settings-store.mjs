import {
  SAVED_SETTINGS_KINDS, addNamedSavedSettings, addSavedSettings, mergeSavedSettings, removeSavedSettings,
  renameSavedItem
} from './gui-saved-settings';

// The session's lists of saved settings (see gui-saved-settings.mjs), and
// for each kind the settings a panel was last closed with unapplied. They are
// kept in memory, not in the browser: snapshots save the lists, and the
// unapplied settings last until the page is closed.

// {kind: list}
var lists = {};
// {kind: {created, settings}}
var unapplied = {};

export function getSavedSettingsList(kind) {
  return lists[kind] || [];
}

// Returns the item, which may be one with the same settings, moved to the top
export function saveSettings(kind, settings) {
  var result = addSavedSettings(getSavedSettingsList(kind), settings, SAVED_SETTINGS_KINDS[kind].prefix, Date.now());
  lists[kind] = result.list;
  return result.item;
}

// Saves the last unapplied settings under @name, in their place. Returns the
// item, or null if another item has the name.
export function saveUnappliedSettings(kind, name) {
  var o = getUnappliedSettings(kind);
  var result = o && addNamedSavedSettings(getSavedSettingsList(kind), o.settings, name, Date.now());
  if (!result) return null;
  lists[kind] = result.list;
  delete unapplied[kind];
  return result.item;
}

export function deleteSavedSettings(kind, name) {
  lists[kind] = removeSavedSettings(getSavedSettingsList(kind), name);
}

// Returns false if @newName can't be used
export function renameSavedSettings(kind, name, newName) {
  var list = renameSavedItem(getSavedSettingsList(kind), name, newName);
  if (list) lists[kind] = list;
  return !!list;
}

// For a snapshot: {kind: list}, with the kinds that have any
export function getAllSavedSettings() {
  return Object.keys(SAVED_SETTINGS_KINDS).reduce(function(memo, kind) {
    var list = getSavedSettingsList(kind);
    if (list.length > 0) memo[kind] = list;
    return memo;
  }, {});
}

// @saved {kind: list}, from a snapshot
export function addSessionSavedSettings(saved) {
  Object.keys(saved).forEach(function(kind) {
    if (!SAVED_SETTINGS_KINDS[kind]) return;
    lists[kind] = mergeSavedSettings(getSavedSettingsList(kind), saved[kind], SAVED_SETTINGS_KINDS[kind].prefix);
  });
}

// Returns {created, settings} or null
export function getUnappliedSettings(kind) {
  return unapplied[kind] || null;
}

export function setUnappliedSettings(kind, settings) {
  unapplied[kind] = {created: Date.now(), settings: settings};
}
