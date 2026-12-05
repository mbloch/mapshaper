import { SAVED_SETTINGS_KINDS, readSavedSettingsList } from './gui-saved-settings';

// The view settings a snapshot saves in its gui field, so that a snapshot
// that starts a session opens as it was saved. The layers that are shown and
// the selected layer are saved with the layers themselves (see exportLayer()).
//
// gui: {
//   preview_mode: true,             // the preview toggle is on
//   active_layer_hidden: true,      // the selected layer's eye is off
//   closed_layer_sections: ['', 'd2'], // closed sections of the Layers panel:
//                                   // '' for the Layers section, otherwise
//                                   // a frame's dataset ID
//   saved_settings: {hillshade: [...]} // the session's saved settings, by
//                                   // kind (see gui-saved-settings.mjs)
// }
// Settings at their defaults are left out, and a snapshot with none of them
// has no gui field (as in snapshots from before these settings were saved).

// view: {previewMode, activeLayerHidden, closedSections: {<key>: true},
//   savedSettings: {<kind>: list}}
export function formatSnapshotGuiState(view) {
  var state = {};
  var closed = Object.keys(view.closedSections || {}).filter(function(key) {
    return !!view.closedSections[key];
  });
  var saved = view.savedSettings || {};
  var kinds = Object.keys(saved).filter(function(kind) {
    return saved[kind] && saved[kind].length > 0;
  });
  if (view.previewMode) state.preview_mode = true;
  if (view.activeLayerHidden) state.active_layer_hidden = true;
  if (closed.length > 0) state.closed_layer_sections = closed;
  if (kinds.length > 0) {
    state.saved_settings = kinds.reduce(function(memo, kind) {
      memo[kind] = saved[kind];
      return memo;
    }, {});
  }
  return Object.keys(state).length > 0 ? state : null;
}

// Returns the settings of a snapshot's gui field, as formatSnapshotGuiState()
// takes them; anything missing or malformed is left at its default, and
// savedSettings is left out unless there are any
export function parseSnapshotGuiState(state) {
  var view = {previewMode: false, activeLayerHidden: false, closedSections: {}};
  var saved;
  if (!state || typeof state != 'object') return view;
  view.previewMode = state.preview_mode === true;
  view.activeLayerHidden = state.active_layer_hidden === true;
  if (Array.isArray(state.closed_layer_sections)) {
    state.closed_layer_sections.forEach(function(key) {
      if (typeof key == 'string') view.closedSections[key] = true;
    });
  }
  if (state.saved_settings && typeof state.saved_settings == 'object') {
    saved = Object.keys(SAVED_SETTINGS_KINDS).reduce(function(memo, kind) {
      var list = readSavedSettingsList(state.saved_settings[kind]);
      if (list.length > 0) memo[kind] = list;
      return memo;
    }, {});
    if (Object.keys(saved).length > 0) view.savedSettings = saved;
  }
  return view;
}
