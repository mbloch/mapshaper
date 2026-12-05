import { GUI } from './gui-lib';
import {
  SAVED_SETTINGS_KINDS, addNamedSavedSettings, addSavedSettings, mergeSavedSettings, readSavedSettingsList,
  removeSavedSettings, renameSavedItem
} from './gui-saved-settings';

// The browser's lists of saved settings (see gui-saved-settings.mjs), in
// localStorage, and for each kind the settings a panel was last closed with
// unapplied, which aren't saved in sessions.

export function getSavedSettingsList(kind) {
  return readSavedSettingsList(GUI.getSavedValue(SAVED_SETTINGS_KINDS[kind].storageKey));
}

// Returns the item, which may be one with the same settings, moved to the top
export function saveSettings(kind, settings) {
  var result = addSavedSettings(getSavedSettingsList(kind), settings, SAVED_SETTINGS_KINDS[kind].prefix, Date.now());
  setSavedSettingsList(kind, result.list);
  return result.item;
}

// Saves the last unapplied settings under @name, in their place. Returns the
// item, or null if another item has the name.
export function saveUnappliedSettings(kind, name) {
  var unapplied = getUnappliedSettings(kind);
  var result = unapplied && addNamedSavedSettings(getSavedSettingsList(kind), unapplied.settings, name, Date.now());
  if (!result) return null;
  setSavedSettingsList(kind, result.list);
  GUI.setSavedValue(getUnappliedKey(kind), null);
  return result.item;
}

export function deleteSavedSettings(kind, name) {
  setSavedSettingsList(kind, removeSavedSettings(getSavedSettingsList(kind), name));
}

// Returns false if @newName can't be used
export function renameSavedSettings(kind, name, newName) {
  var list = renameSavedItem(getSavedSettingsList(kind), name, newName);
  if (list) setSavedSettingsList(kind, list);
  return !!list;
}

// For a session: {kind: list}, with the kinds that have any
export function getAllSavedSettings() {
  return Object.keys(SAVED_SETTINGS_KINDS).reduce(function(memo, kind) {
    var list = getSavedSettingsList(kind);
    if (list.length > 0) memo[kind] = list;
    return memo;
  }, {});
}

// @saved {kind: list}, from a session
export function addSessionSavedSettings(saved) {
  Object.keys(saved).forEach(function(kind) {
    if (!SAVED_SETTINGS_KINDS[kind]) return;
    setSavedSettingsList(kind, mergeSavedSettings(getSavedSettingsList(kind), saved[kind],
      SAVED_SETTINGS_KINDS[kind].prefix));
  });
}

// Returns {created, settings} or null
export function getUnappliedSettings(kind) {
  var o = GUI.getSavedValue(getUnappliedKey(kind));
  return o && typeof o == 'object' && o.settings && typeof o.settings == 'object' ? o : null;
}

export function setUnappliedSettings(kind, settings) {
  GUI.setSavedValue(getUnappliedKey(kind), {created: Date.now(), settings: settings});
}

function setSavedSettingsList(kind, list) {
  GUI.setSavedValue(SAVED_SETTINGS_KINDS[kind].storageKey, list);
}

function getUnappliedKey(kind) {
  return SAVED_SETTINGS_KINDS[kind].storageKey + '_unapplied';
}
