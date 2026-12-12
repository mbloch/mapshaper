import { El } from './gui-el';
import { internal } from './gui-core';
import { releasePanelFocus } from './gui-panel-focus';
import { makeColorField, makePanelActionButton, makePanelButton, makePanelSection } from './gui-panel-controls';
import { ColorPicker, layerColorPresetRows, toSixDigitHex } from './gui-color-picker';
import { runGuiEditCommand } from './gui-edit-command';
import { getShrinkFactor } from './gui-raster-shrink';
import { getRasterWindow } from './gui-raster-window';
import { clearRasterHillshadePreview, setRasterHillshadePreview } from './gui-hillshade-preview';
import { getRasterPreview } from './gui-raster-previews';
import { HillshadeBlendControls } from './gui-hillshade-blend-controls';
import { getHillshadeBlendTargets } from './gui-blend-sources';
import { readSavedBlendSettings, rgbToHex } from './gui-blend-settings';
import { SavedSettingsMenu } from './gui-saved-settings-menu';
import { setUnappliedSettings } from './gui-saved-settings-store';
import { getSavedSettingsKey } from './gui-saved-settings';
import {
  clearDrawnBlendPreview, clearRasterBlendPreview, drawBlendTarget, setDrawnBlendPreview, setRasterBlendPreview
} from './gui-raster-blend-preview';
import { GUI } from './gui-lib';
import {
  HILLSHADE_SEA_OPTIONS, HILLSHADE_COLOR_ROWS, HILLSHADE_LIGHTINGS, HILLSHADE_SLIDERS, HILLSHADE_SMOOTHING_LEVELS,
  HILLSHADE_RIDGE_LEVELS, HILLSHADE_LANDFORM_LEVELS, HILLSHADE_TEST_SLIDERS,
  formatHillshadeSliderValue, getBlendedHillshadeSettings, getDefaultHillshadeSettings, getHillshadeBlendCommand,
  getHillshadeColorChange, getHillshadeCommand, getHillshadeOptions, getHillshadeSliderPosition,
  getHillshadeSliderValue, getShownHillshadeColors, getUnusedLayerName, readSavedHillshadeSettings
} from './gui-hillshade-settings';

// While a slider is dragged, the most pixels that are shaded at full
// resolution for each change
var WINDOW_MAX_PIXELS = 1e6;
// ... or, on a map in other coordinates than the raster's, the size the whole
// raster is reduced to (see renderReducedDraft())
var DRAFT_MAX_PIXELS = 1e6;
// work that takes longer than this shows a spinner
var BUSY_DELAY = 250;
// the fields a draft copies rather than recomputes
var SAVED_FIELDS = ['texture', 'sky', 'skyEast', 'skyNorth'];
// the workers are closed after this long (ms) without work, which frees the
// garbage they keep (see createHillshadeWorkerPool())
var WORKER_IDLE_TIME = 5000;

// The 'hillshade' mode: controls that preview an opaque -hillshade on an
// elevation raster. The map shows the hillshade in place of the elevation
// layer, which is not changed until Apply runs -hillshade, which is what goes
// into the session history and the undo stack. Leaving the mode any other way
// -- Cancel, the panel's ×, another tool, another layer -- drops the preview.
//
// The panel reads the elevations once, and keeps what takes time to compute:
// the smoothed terrain for each smoothing level and Sea areas setting, and
// the fields of shading (see computeShadingFields()), which depend only on the
// light, the exaggeration, Low relief and the terrain. Other settings recombine the
// fields. While a slider is dragged, the part of the raster in view is shaded
// at full resolution, or if that's more than WINDOW_MAX_PIXELS, a box of that
// many pixels in the middle of the view, drawn over the last full image (see
// renderWindowDraft()). When the slider is let go of, the preview is made at
// full size, with the fields recomputed for the new settings (see
// renderExact()), which gives the same image as -hillshade. The workers that
// compute them stay open until the panel closes or they have been idle for
// WORKER_IDLE_TIME.
//
// With a layer chosen in the Blend with menu, the map shows that layer
// blended with the hillshade (see gui-raster-blend-preview.mjs) in place of
// the hillshade, and Apply runs -hillshade and then -blend. The blend's
// shading is read from the preview images as -blend reads a hillshade layer
// (see readBlendShading()), so the blend previewed is the one Apply makes.
// The panel opens with the settings of the last Apply on the layer.
//
// The bookmark in the title bar saves the settings as a style, and applies
// saved ones (see gui-saved-settings.mjs), so that a style can be kept while
// the elevations or the layer to blend with are edited. A style has the
// hillshade's settings and the blend's, but not the layer to blend with.
// Closing the panel without Apply keeps its settings, if they changed, as the
// menu's Last unapplied settings.
export function HillshadeTool(gui) {
  var parent = gui.container.findChild('.mshp-main-map');
  var panel = El('div').addClass('label-style-panel raster-tone-panel raster-hillshade-panel')
    .appendTo(parent).hide();
  var sliderControls = {}; // slider name -> {row, input, readout}
  var colorControls = {}; // color setting -> {row, input, chit, picker}
  var buttonGroups = {}; // setting -> {value -> button}
  var smoothingTesting = hasTestingFlag('smoothing-testing');
  var settingPicker = false; // the picker echoes the colors it is given to onPreview
  var settings = getDefaultHillshadeSettings();
  var targetLayer = null;
  // What the panel has computed for the target layer, replaced when the panel
  // opens on a layer, so that work still running for an earlier one is
  // dropped when it finishes. See turnOn().
  var state = null;
  var noteEl, titleSpinner, keepCheckbox, applyBtn, seaRow, colorsSection;
  var blendControls;
  var previewedTarget = null; // the layer showing the blend, if any
  // elevation layer name -> {settings, keepElevation, blend}, as last applied
  var appliedSettings = {};
  // the button whose setting is being computed, which shows the spinner in
  // place of its label; otherwise the spinner is next to the title
  var busyButton = null;
  var pendingFrame = null;
  var pendingExact = false;
  var keepPreview = false;
  var savedMenu;
  // the style settings the panel opened with (see getSavedSettingsKey())
  var openedStyleKey = null;
  var applying = false;

  initPanel();

  gui.on('interaction_mode_change', function(e) {
    if (e.mode == 'hillshade' && activeLayerCanBeHillshaded()) {
      turnOn();
    } else {
      turnOff();
    }
  });

  gui.model.on('update', function() {
    if (!targetLayer) return;
    if (!activeLayerCanBeHillshaded()) {
      gui.interaction.turnOff();
    } else if (getActiveLayer() != targetLayer) {
      // another raster was selected, which starts over on that one
      turnOff();
      turnOn();
    } else {
      updateBlendTargets();
    }
  });

  function initPanel() {
    var header = El('div').addClass('label-style-panel-title').appendTo(panel);
    var section, btnRow, keepGroup, keepLabel, title, blendMenuEl, blendSectionsEl;
    title = El('span').appendTo(header).text('Hillshade');
    titleSpinner = El('span').addClass('raster-hillshade-spinner').appendTo(title);
    savedMenu = SavedSettingsMenu(header, {
      kind: 'hillshade',
      label: 'style',
      title: 'Saved styles',
      getSettings: getStyleSettings,
      applySettings: applyStyleSettings,
      onOpen: hidePickers
    });
    El('button').addClass('label-style-close').appendTo(header).text('×').on('click', cancel);
    noteEl = El('div').addClass('raster-blend-note').appendTo(panel);
    blendMenuEl = El('div').appendTo(panel);

    section = makePanelSection(panel, 'Light');
    addSliderRows(section, 'light');
    addButtonRow(section, 'Lighting', 'lighting', HILLSHADE_LIGHTINGS);

    section = colorsSection = makePanelSection(panel, 'Colors');
    HILLSHADE_COLOR_ROWS.forEach(function(o) {
      colorControls[o.name] = addColorRow(section, o);
    });
    blendSectionsEl = El('div').appendTo(panel);

    section = makePanelSection(panel, 'Terrain');
    addButtonRow(section, 'Smoothing', 'smoothing', HILLSHADE_SMOOTHING_LEVELS);
    if (smoothingTesting) {
      addButtonRow(section, 'Narrow crests', 'smoothing', HILLSHADE_RIDGE_LEVELS);
      addButtonRow(section, 'Landforms', 'smoothing', HILLSHADE_LANDFORM_LEVELS);
    }
    addSliderRows(section, 'terrain');
    // shown only if the raster has sea or nodata (which Remove removes from
    // -blend output too), so it doesn't suggest that an inland scene has sea
    seaRow = addButtonRow(section, 'Sea areas', 'sea', HILLSHADE_SEA_OPTIONS);

    section = makePanelSection(panel, 'Effects');
    addSliderRows(section, 'effects');

    btnRow = El('div').addClass('label-style-row label-panel-button-row raster-tone-buttons').appendTo(panel);
    // Keep elevation, and Keep hillshade under it when blending
    keepGroup = El('div').addClass('raster-keep-group').appendTo(btnRow);
    keepLabel = El('label').addClass('raster-blend-keep-label').appendTo(keepGroup);
    keepCheckbox = El('input').attr('type', 'checkbox').appendTo(keepLabel)
      .on('change', releaseFocus);
    keepCheckbox.node().checked = true;
    El('span').appendTo(keepLabel).text('Keep elevation');
    makePanelActionButton(btnRow, 'Cancel', cancel);
    applyBtn = makePanelActionButton(btnRow, 'Apply', apply);

    blendControls = HillshadeBlendControls({
      menuParent: blendMenuEl,
      sectionsParent: blendSectionsEl,
      keepParent: keepGroup,
      onTarget: onBlendTarget,
      onChange: onBlendChange,
      releaseFocus: releaseFocus
    });
  }

  function addSliderRows(section, name) {
    getPanelSliders().filter(function(slider) {
      return slider.section == name;
    }).forEach(function(slider) {
      sliderControls[slider.name] = addSliderRow(section, slider);
    });
  }

  function addSliderRow(parentEl, slider) {
    var row = El('div').addClass('label-style-row raster-tone-slider-row').appendTo(parentEl);
    var input, readout;
    El('span').addClass('raster-tone-slider-label').appendTo(row).text(slider.label);
    input = El('input').attr('type', 'range').attr('min', slider.min).attr('max', slider.max)
      .attr('step', slider.power ? slider.max / 500 : slider.step).attr('aria-label', slider.label).appendTo(row)
      .on('input', function() {
        setSetting(slider.name, getHillshadeSliderValue(slider, +input.node().value), false);
      })
      .on('change', function() {
        busyButton = null;
        updateControls();
        schedulePreview(true);
        releaseFocus();
      });
    // A double-click puts the slider back at its default
    input.on('dblclick', function() {
      setSetting(slider.name, slider.value, true);
    });
    readout = El('span').addClass('raster-tone-slider-value').appendTo(row);
    return {row: row, input: input, readout: readout};
  }

  function addButtonRow(parentEl, label, key, choices) {
    var row = El('div').addClass('label-style-row raster-tone-slider-row raster-hillshade-button-row').appendTo(parentEl);
    var group;
    El('span').addClass('raster-tone-slider-label').appendTo(row).text(label);
    group = El('div').addClass('label-btn-group').appendTo(row);
    if (!buttonGroups[key]) buttonGroups[key] = {};
    choices.forEach(function(choice) {
      var btn = buttonGroups[key][choice.value] = makePanelButton(group, choice.label, function() {
        if (settings[key] !== choice.value) setSetting(key, choice.value, true, btn);
      });
    });
    return row;
  }

  // A drag in the picker previews on the map, as a drag of a slider does.
  // The field shows the color under the current light, chosen or derived; a
  // derived color's picker has an Auto button that goes back to deriving it
  // (as a blank field or a typed "auto" does).
  function addColorRow(parentEl, o) {
    var row = El('div').addClass('label-style-row raster-tone-slider-row raster-blend-color-row').appendTo(parentEl);
    var control = {row: row};
    El('span').addClass('raster-tone-slider-label').appendTo(row).text(o.label);
    control.chit = El('div').addClass('label-color-chit').attr('role', 'button')
      .on('click', function() {
        control.picker.toggle();
      });
    control.input = El('input').attr('type', 'text')
      .attr('aria-label', o.label + ' color')
      .on('change', function() {
        var str = control.input.node().value.trim();
        var hex = toSixDigitHex(str);
        if (hex) {
          setColor(o.name, hex.toLowerCase(), true);
        } else if (o.derived && (str === '' || str.toLowerCase() == 'auto') && settings[o.name]) {
          setColor(o.name, null, true);
        }
        showColor(o.name, getShownHillshadeColors(settings));
        releaseFocus();
      });
    makeColorField(row, control.chit, control.input);
    settingPicker = true;
    control.picker = new ColorPicker(row, {
      buttons: o.derived ? [{label: 'Auto', onClick: function() {
        if (settings[o.name]) setColor(o.name, null, true);
      }}] : [],
      presetRows: layerColorPresetRows,
      onPreview: function(hex) {
        if (!settingPicker) setColor(o.name, hex.toLowerCase(), false);
      },
      onChange: function(hex) {
        setColor(o.name, hex.toLowerCase(), true);
      }
    });
    settingPicker = false;
    return control;
  }

  // @exact the change is complete (a slider was let go of, a button clicked),
  //   rather than part of a drag
  // @btn the button that made the change, if any
  function setSetting(key, val, exact, btn) {
    var change = {};
    change[key] = val;
    changeSettings(change, exact, btn);
  }

  // A saved style's settings (see gui-saved-settings.mjs)
  function getStyleSettings() {
    return {hillshade: Object.assign({}, settings), blend: blendControls.getState().settings};
  }

  function applyStyleSettings(style) {
    settings = readSavedHillshadeSettings(style.hillshade, smoothingTesting);
    blendControls.setSettings(readSavedBlendSettings(style.blend));
    hidePickers();
    changeSettings({}, true);
  }

  // @hex the color the field is to show, or null for a derived color
  function setColor(name, hex, exact) {
    changeSettings(getHillshadeColorChange(settings, name, hex), exact);
  }

  function changeSettings(change, exact, btn) {
    Object.assign(settings, change);
    busyButton = btn || null;
    if (state) state.version++;
    updateControls();
    schedulePreview(exact);
  }

  function updateControls() {
    var shown = getShownHillshadeColors(settings);
    getPanelSliders().forEach(function(slider) {
      var control = sliderControls[slider.name];
      control.input.node().value = getHillshadeSliderPosition(slider, settings[slider.name]);
      showSliderValue(slider);
    });
    HILLSHADE_COLOR_ROWS.forEach(function(o) {
      showColor(o.name, shown);
    });
    Object.keys(buttonGroups).forEach(function(key) {
      Object.keys(buttonGroups[key]).forEach(function(val) {
        buttonGroups[key][val].classed('selected', String(settings[key]) == val);
      });
    });
    seaRow.classed('hidden', !(state && state.hasSea));
    // a blended hillshade has the default colors, which the blend's replace
    colorsSection.node().style.display = blendControls.getTarget() ? 'none' : '';
  }

  function showSliderValue(slider) {
    var control = sliderControls[slider.name];
    var input = control.input.node();
    var min = +input.min, max = +input.max;
    var fill = max > min ? (input.value - min) / (max - min) : 0;
    input.style.setProperty('--fill', 'calc(6px + (100% - 12px) * ' + Math.round(fill * 1000) / 1000 + ')');
    control.readout.text(formatHillshadeSliderValue(slider, settings[slider.name],
      state ? state.autoExaggeration : 1));
  }

  // @shown from getShownHillshadeColors()
  function showColor(name, shown) {
    var control = colorControls[name];
    var hex = shown[name];
    settingPicker = true;
    control.picker.setColor(hex);
    settingPicker = false;
    control.input.node().value = hex;
    control.chit.css('background-color', hex);
  }

  function hidePickers() {
    HILLSHADE_COLOR_ROWS.forEach(function(o) {
      colorControls[o.name].picker.hide();
    });
    blendControls.hidePickers();
  }

  function turnOn() {
    var o = gui.model.getActiveLayer();
    var saved = appliedSettings[o.layer.name] || null;
    var targets = getHillshadeBlendTargets(gui.model, o.layer);
    var terrain = null;
    targetLayer = o.layer;
    settings = saved ? Object.assign({}, saved.settings) : getDefaultHillshadeSettings();
    if (saved) keepCheckbox.node().checked = saved.keepElevation;
    blendControls.setState(saved ? saved.blend.state : null);
    blendControls.setTargets(targets, saved && targets.find(function(t) {
      return t.layer.name == saved.blend.targetName;
    }) || null);
    try {
      terrain = internal.readHillshadeTerrain(o.layer, o.dataset, {});
    } catch (e) {
      // stop() has already said why
    }
    state = terrain ? {
      terrain: terrain,
      // shade or flatten -> its terrain (see getTerrainVariant())
      variants: {shade: makeTerrainVariant(terrain)},
      hasSea: hasInvalidPixels(terrain.grid) || internal.hillshadeTerrainHasSea(terrain),
      autoExaggeration: internal.getAutoExaggeration(terrain.cells.median),
      draftFactor: getShrinkFactor(terrain.grid.width, terrain.grid.height, DRAFT_MAX_PIXELS),
      fields: {}, // field name -> {key, data}, at full size
      draftFields: {}, // field name -> {key or source, data}, reduced
      exactRaster: null, // the latest full-size image
      exactVersion: -1, // the version of the settings it was made with
      exactShading: null, // {raster, shading}, the blend shading of exactRaster
      blendShading: null, // the blend shading of the latest image
      lastResult: null, // the latest image, as showResult() takes it
      // blend target layer -> {drawing, failed}, a polygon layer drawn over
      // the raster; drawing is null until drawBlendTarget() is done
      drawings: new WeakMap(),
      version: 0, // incremented with each change of the settings
      exactRunning: false,
      exactAgain: false,
      busyTimer: null,
      workers: internal.createHillshadeWorkerPool(WORKER_IDLE_TIME)
    } : null;
    updateControls();
    showNote(state ? getBlendNote() : 'This layer can\'t be shaded.');
    applyBtn.classed('disabled', !state);
    openedStyleKey = getSavedSettingsKey(getStyleSettings());
    panel.show();
    schedulePreview(true);
  }

  function turnOff() {
    var style;
    if (!targetLayer) return;
    savedMenu.close();
    style = getStyleSettings();
    if (!applying && getSavedSettingsKey(style) != openedStyleKey) {
      setUnappliedSettings('hillshade', style);
    }
    if (pendingFrame !== null) {
      cancelAnimationFrame(pendingFrame);
      pendingFrame = null;
    }
    pendingExact = false;
    hidePickers();
    if (state) clearTimeout(state.busyTimer);
    showBusy(false);
    if (!keepPreview) {
      clearRasterHillshadePreview(targetLayer);
      clearBlendPreview();
      refreshMap();
    }
    targetLayer = null;
    // a run in progress closes them when it is done (see requestExact())
    if (state && !state.exactRunning) state.workers.close();
    state = null;
    releaseFocus();
    panel.hide();
  }

  function exitMode() {
    if (gui.interaction.getMode() == 'hillshade') {
      gui.interaction.turnOff();
    } else {
      turnOff();
    }
  }

  function cancel() {
    exitMode();
  }

  // The preview stays on the map while -hillshade runs, which replaces the
  // layer (unless the elevation layer is kept), so that the elevations don't
  // flash up in between. With a layer to blend with, -blend runs after it, as
  // one edit.
  function apply() {
    var lyr = targetLayer;
    var blendLayer = previewedTarget;
    var target = blendControls.getTarget();
    var keepElevation = keepCheckbox.node().checked;
    var cmd;
    if (!state) return;
    appliedSettings[lyr.name] = {
      settings: Object.assign({}, settings),
      keepElevation: keepElevation,
      blend: {targetName: target ? target.layer.name : null, state: blendControls.getState()}
    };
    if (target) {
      cmd = getHillshadeBlendCommand(settings, state.autoExaggeration, keepElevation, {
        state: blendControls.getState(),
        targetId: internal.formatOptionValue(internal.getLayerTargetId(gui.model, target.layer)),
        hillshadeName: getUnusedLayerName(gui.model.getLayers().map(function(o) {
          return o.layer.name;
        }), 'hillshade'),
        self: !!target.self
      });
    } else {
      cmd = getHillshadeCommand(settings, state.autoExaggeration, keepElevation);
    }
    previewedTarget = null;
    keepPreview = applying = true;
    exitMode();
    keepPreview = applying = false;
    runGuiEditCommand(gui, cmd, {
      title: 'Hillshade error',
      onDone: function() {
        clearRasterHillshadePreview(lyr);
        if (blendLayer) {
          clearRasterBlendPreview(blendLayer);
          clearDrawnBlendPreview(blendLayer);
          gui.map.redraw();
        }
        refreshMap();
      }
    });
  }

  // Slider events come faster than the map can be redrawn on a large raster
  function schedulePreview(exact) {
    pendingExact = pendingExact || exact;
    if (pendingFrame !== null) return;
    pendingFrame = requestAnimationFrame(function() {
      var exactNow = pendingExact;
      pendingFrame = null;
      pendingExact = false;
      if (!state) return;
      if (exactNow) {
        requestExact(state);
      } else if (state.exactVersion != state.version) {
        // (a full-size image with these settings may have been made since
        // the draft was asked for)
        renderDraft(state);
      }
    });
  }

  // The terrain of the sea setting, with the sea flattened for Flatten and
  // Remove (see flattenHillshadeSea()), and what is computed from it
  function getTerrainVariant(st) {
    var key = getTerrainVariantKey();
    if (!st.variants[key]) {
      st.variants[key] = makeTerrainVariant(internal.flattenHillshadeSea(st.terrain));
    }
    return st.variants[key];
  }

  function getTerrainVariantKey() {
    return settings.sea == 'shade' ? 'shade' : 'flatten';
  }

  // Remove leaves the sea of @grid, a grid of the terrain or a crop of it,
  // transparent
  function getRemovedMask(grid) {
    return settings.sea == 'remove' ? grid.sea : null;
  }

  // Options as the command will have them, and the settings of shading they
  // give (see getHillshadeShading())
  function getShading(st) {
    var s = blendControls.getTarget() ? getBlendedHillshadeSettings(settings) : settings;
    return internal.getHillshadeShading(getHillshadeOptions(s, st.autoExaggeration),
      getTerrainVariant(st).terrain);
  }

  // The settings the smoothed terrain depends on, which begin the keys of the
  // fields
  function getTerrainKey(shading) {
    return shading.smoothing + ',' + getTerrainVariantKey();
  }

  // Keys of the settings each field depends on (see computeShadingFields()),
  // or null for a field the settings don't use
  function getFieldKeys(shading) {
    var s = shading.settings;
    var terrainKey = getTerrainKey(shading);
    var skyKey = [terrainKey, s.exaggeration].join(',');
    return {
      shade: [terrainKey, s.azimuth, settings.altitude, settings.lighting, s.exaggeration, s.lowRelief].join(','),
      texture: s.texture > 0 ? [terrainKey, s.textureDetail].join(',') : null,
      shadow: s.shadows > 0 ? [terrainKey, s.azimuth, s.shadowLength, s.exaggeration, s.shadowDiscWidth].join(',') : null,
      sky: skyKey,
      skyEast: skyKey,
      skyNorth: skyKey
    };
  }

  // A field computed for another exaggeration can stand in during a drag,
  // but not one of another terrain
  function fieldFitsTerrain(field, shading) {
    return field.key.indexOf(getTerrainKey(shading) + ',') === 0;
  }

  // One full-size image is made at a time; a request while one is being made
  // makes another when it is done, with the settings of then. The spinner
  // stays until the last one is done.
  function requestExact(st) {
    if (st.exactRunning) {
      st.exactAgain = true;
      return;
    }
    st.exactRunning = true;
    clearTimeout(st.busyTimer);
    st.busyTimer = setTimeout(function() {
      if (st == state) showBusy(true);
    }, BUSY_DELAY);
    renderExact(st).catch(function(e) {
      if (st == state) showNote(e.message || String(e));
      return 'failed';
    }).then(function(result) {
      st.exactRunning = false;
      clearTimeout(st.busyTimer);
      if (st != state) {
        st.workers.close();
        return;
      }
      if (result != 'failed') showNote(getBlendNote());
      if (st.exactAgain) {
        st.exactAgain = false;
        requestExact(st);
      } else {
        showBusy(false);
      }
    });
  }

  // The spinner takes the place of the label of the button that started the
  // work, or the space kept for it next to the title, so the panel's layout
  // doesn't change
  function showBusy(busy) {
    var onButton = busy && !!busyButton && busyButton.hasClass('selected');
    Object.keys(buttonGroups).forEach(function(key) {
      Object.keys(buttonGroups[key]).forEach(function(val) {
        var btn = buttonGroups[key][val];
        btn.classed('busy', onButton && btn == busyButton);
      });
    });
    titleSpinner.classed('active', busy && !onButton);
  }

  // The full-size image, recomputing whatever the settings need. If the
  // settings change in the meantime (in a drag), what was computed is kept,
  // and the draft is made again, in case it was missing a field.
  async function renderExact(st) {
    var version = st.version;
    var shading = getShading(st);
    var grid = await getSmoothedGrid(st, shading.smoothing);
    // The field keys read panel settings. If another preset was chosen
    // during smoothing, don't cache fields of the old grid under new keys.
    if (st != state) return;
    if (version != st.version) {
      schedulePreview(false);
      return;
    }
    var current = await getFields(st, grid, shading, getFieldKeys(shading));
    if (st != state) return;
    if (version != st.version) {
      schedulePreview(false);
      return;
    }
    st.exactRaster = makePreviewRaster(st.terrain.source, internal.writeHillshadeRgba(
      internal.combineShadingFields(current, grid, shading.settings), grid.valid, shading.style, shading.colors,
      getRemovedMask(grid)), 1);
    st.exactVersion = version;
    showResult(st, {raster: st.exactRaster, exact: true, params: shading.params});
  }

  async function getSmoothedGrid(st, level) {
    var variant = getTerrainVariant(st);
    var terrain = variant.terrain;
    var grid = variant.smoothed[level];
    if (!grid) {
      grid = variant.smoothed[level] = internal.runSmoothingStage(terrain.grid,
        internal.getSmoothingSettings(level, {}, terrain.cells.median, terrain.minElevation),
        {workerPool: st.workers}
      ).then(function(result) {
        return (variant.smoothed[level] = Object.assign({}, terrain.grid, {elev: result.elev}));
      }, function(err) {
        delete variant.smoothed[level]; // selecting the preset again can retry
        throw err;
      });
    }
    return grid;
  }

  // Computes the fields that aren't kept for these settings, in one pass
  async function getFields(st, grid, shading, keys) {
    var s = shading.settings;
    var needs = Object.keys(keys).filter(function(name) {
      return keys[name] && !(st.fields[name] && st.fields[name].key == keys[name]);
    });
    var result;
    if (needs.length > 0) {
      result = await internal.runShadingFieldsStage(grid, Object.assign({}, s, {
        texture: needs.includes('texture') ? s.texture : 0,
        shadows: needs.includes('shadow') ? s.shadows : 0,
        skipSky: !needs.includes('sky')
      }), {workerPool: st.workers});
      needs.forEach(function(name) {
        st.fields[name] = {key: keys[name], data: result[name]};
      });
    }
    return {
      shade: st.fields.shade.data,
      texture: keys.texture ? st.fields.texture.data : null,
      shadow: keys.shadow ? st.fields.shadow.data : null,
      sky: st.fields.sky.data,
      skyEast: st.fields.skyEast.data,
      skyNorth: st.fields.skyNorth.data
    };
  }

  // Settings for combining the fields of a draft, without the effects whose
  // fields it lacks (combineShadingFields() does without the sky fields)
  function getDraftSettings(s, current) {
    return Object.assign({}, s, {
      texture: current.texture ? s.texture : 0,
      shadows: current.shadow ? s.shadows : 0
    });
  }

  // The preview while a slider is dragged. Full-size work waits until the
  // slider is let go of, so a pause in the drag doesn't shade the whole
  // raster.
  function renderDraft(st) {
    var shading = getShading(st);
    var full = getTerrainVariant(st).smoothed[shading.smoothing];
    if (!full || full.then) {
      // renderExact() makes the draft again once the smoothing is done
      return;
    } else if (st.exactRaster && !(targetLayer.gui && targetLayer.gui.dynamic_crs)) {
      renderWindowDraft(st, shading, full);
    } else {
      renderReducedDraft(st, shading, full);
    }
  }

  // The part of the raster in view, or a box of WINDOW_MAX_PIXELS in the
  // middle of it, shaded at full resolution over the last full image. A
  // slider that changes the light, the exaggeration or Low relief reshades the box; the
  // other fields are copied from the latest ones, even if they were computed
  // for another exaggeration. A field that hasn't been computed is left out
  // until renderExact() has computed it. Cast shadows for other settings than
  // the latest ones come from the reduced terrain (see getDraftShadow()).
  function renderWindowDraft(st, shading, full) {
    var s = shading.settings;
    var keys = getFieldKeys(shading);
    var win = getPreviewWindow(st.terrain.source);
    var reach, tile, grid, current, tones, core, rgba;
    if (!win) return;
    // the shading reach without the fields, which are copied
    reach = internal.getShadingReach(Object.assign({}, s, {texture: 0, skipSky: true}));
    tile = {
      xa: Math.max(0, win.x0 - reach), ya: Math.max(0, win.y0 - reach),
      xb: Math.min(full.width, win.x1 + reach), yb: Math.min(full.height, win.y1 + reach)
    };
    grid = {
      elev: cropArray(full.elev, full.width, tile),
      valid: full.valid ? cropArray(full.valid, full.width, tile) : null,
      sea: full.sea ? cropArray(full.sea, full.width, tile) : null,
      width: tile.xb - tile.xa,
      height: tile.yb - tile.ya,
      cellWidths: full.cellWidths.subarray(tile.ya, tile.yb),
      cellHeights: full.cellHeights.subarray(tile.ya, tile.yb)
    };
    current = {
      shade: st.fields.shade && st.fields.shade.key == keys.shade ?
        cropArray(st.fields.shade.data, full.width, tile) :
        internal.computeShadeField(grid, s)
    };
    SAVED_FIELDS.forEach(function(name) {
      var o = st.fields[name];
      if (!keys[name] || !o || !fieldFitsTerrain(o, shading)) return;
      current[name] = cropArray(o.data, full.width, tile);
    });
    if (keys.shadow) {
      current.shadow = st.fields.shadow && st.fields.shadow.key == keys.shadow ?
        cropArray(st.fields.shadow.data, full.width, tile) :
        expandReducedCrop(getDraftShadow(st, shading, full, keys.shadow), st.draftFactor, tile);
    }
    tones = internal.combineShadingFields(current, grid, getDraftSettings(s, current));
    core = {xa: win.x0 - tile.xa, ya: win.y0 - tile.ya, xb: win.x1 - tile.xa, yb: win.y1 - tile.ya};
    rgba = internal.writeHillshadeRgba(cropArray(tones, grid.width, core),
      grid.valid ? cropArray(grid.valid, grid.width, core) : null, shading.style, shading.colors,
      getRemovedMask(grid) ? cropArray(grid.sea, grid.width, core) : null);
    showResult(st, {raster: st.exactRaster, params: shading.params,
      window: {rgba: rgba, win: win, width: win.x1 - win.x0, height: win.y1 - win.y0,
        bbox: getWindowBbox(st.terrain.source, win)}});
  }

  // The rectangle of raster pixels to shade while a slider is dragged:
  // {x0, y0, x1, y1, framed}, or null if the raster is out of view
  function getPreviewWindow(source) {
    return getRasterWindow(source.width, source.height, source.bbox,
      gui.map.getExtent().getBounds().toArray(), WINDOW_MAX_PIXELS);
  }

  // An image made from reduced copies of the smoothed terrain and the fields,
  // while a slider is dragged on a map that shows the raster in other
  // coordinates, where a box of the raster wouldn't be a box on the map.
  // A slider that changes the light, the exaggeration or Low relief reshades the reduced
  // terrain; the other fields are reduced copies of the latest ones, as in
  // renderWindowDraft().
  function renderReducedDraft(st, shading, full) {
    var keys = getFieldKeys(shading);
    var s = shading.settings;
    var grid = getReducedGrid(st, shading, full);
    var current = {shade: getDraftShade(st, grid, shading, keys.shade)};
    SAVED_FIELDS.forEach(function(name) {
      var o = st.fields[name];
      if (!keys[name] || !o || !fieldFitsTerrain(o, shading)) return;
      current[name] = getDraftField(st, name, o.data);
    });
    if (keys.shadow) {
      current.shadow = st.fields.shadow && st.fields.shadow.key == keys.shadow ?
        getDraftField(st, 'shadow', st.fields.shadow.data) :
        getDraftShadow(st, shading, full, keys.shadow).data;
    }
    showResult(st, {params: shading.params, raster: makePreviewRaster(st.terrain.source,
      internal.writeHillshadeRgba(internal.combineShadingFields(current, grid, getDraftSettings(s, current)),
        grid.valid, shading.style, shading.colors, getRemovedMask(grid)), st.draftFactor)});
  }

  // The smoothed terrain, reduced to about DRAFT_MAX_PIXELS
  function getReducedGrid(st, shading, full) {
    var reduced = getTerrainVariant(st).reduced;
    if (st.draftFactor == 1) return full;
    return reduced[shading.smoothing] || (reduced[shading.smoothing] = reduceGrid(full, st.draftFactor));
  }

  // Cast shadows for a drag, on the reduced terrain: they reach from anywhere
  // upwind, so the box of renderWindowDraft() can't be shaded alone, and the
  // whole terrain would take too long
  // Returns {data, width}
  function getDraftShadow(st, shading, full, key) {
    var o = st.draftFields.castShadow;
    var grid;
    if (!o || o.key != key) {
      grid = getReducedGrid(st, shading, full);
      o = st.draftFields.castShadow = {key: key, width: grid.width,
        data: internal.computeShadowField(grid, shading.settings)};
    }
    return o;
  }

  // The shade field, reshaded on the reduced terrain
  function getDraftShade(st, grid, shading, key) {
    var o = st.draftFields.shade;
    if (st.draftFactor == 1 && st.fields.shade && st.fields.shade.key == key) {
      return st.fields.shade.data;
    }
    if (!o || o.key != key) {
      o = st.draftFields.shade = {key: key,
        data: internal.computeShadeField(grid, Object.assign({}, shading.settings, {lightAdjust: 0}))};
    }
    return o.data;
  }

  function getDraftField(st, name, data) {
    var o = st.draftFields[name];
    var k = st.draftFactor;
    if (k == 1) return data;
    if (!o || o.source != data) {
      o = st.draftFields[name] = {source: data,
        data: reduceArray(data, st.terrain.grid.width, st.terrain.grid.height, k)};
    }
    return o.data;
  }

  // Shows an image of the hillshade, or the blend layer blended with it
  // @o.raster a hillshade raster covering the elevation raster
  // @o.window {rgba, win, width, height, bbox}, the part of it shaded in a
  //   drag (see renderWindowDraft()), drawn over it
  // @o.exact o.raster is the full-size image, rather than part of a drag
  // @o.params the shading's params (see getHillshadeShading())
  function showResult(st, o) {
    var shading, t;
    if (st != state) return;
    st.lastResult = o;
    // the blend of the whole layer is made from full-size shading, which a
    // draft's may not be, so a draft waits for the first one
    t = getBlendPreviewTarget();
    if (t && (o.exact || previewedTarget == t.layer)) {
      shading = st.blendShading = getResultShading(st, o);
      if (o.exact) blendControls.setOwnColors(rgbToHex(shading.shadow), rgbToHex(shading.highlight));
      if (showBlendPreview(st, shading, !!o.exact)) return;
    }
    clearBlendPreview();
    getRasterPreview(o.raster);
    setRasterHillshadePreview(targetLayer, o.raster,
      o.window ? makeInset(st.terrain.source, o.window.rgba, o.window.win) : null);
    refreshMap();
  }

  // The blend shading of an image, as -blend reads it from a hillshade layer
  function getResultShading(st, o) {
    var g, shading;
    if (o.window) {
      shading = readBlendShading(o.window.rgba, o.window.width, o.window.height, o.window.bbox, o.params);
      // a box in the middle of the view: the blend is redone only inside it
      if (o.window.win.framed) shading.limit = o.window.bbox;
      return shading;
    }
    if (o.exact && st.exactShading && st.exactShading.raster == o.raster) {
      return st.exactShading.shading;
    }
    g = o.raster.grid;
    shading = readBlendShading(g.samples, g.width, g.height, g.bbox, o.params);
    if (o.exact) st.exactShading = {raster: o.raster, shading: shading};
    return shading;
  }

  // The blend layer, if the map can show the blend
  function getBlendPreviewTarget() {
    var t = blendControls.getTarget();
    return t && !(t.layer.gui && t.layer.gui.dynamic_crs) ? t : null;
  }

  // Returns false if the blend can't be shown yet (a polygon layer is
  // still being drawn)
  function showBlendPreview(st, shading, exact) {
    var t = getBlendPreviewTarget();
    var drawing = t && blendControls.targetIsDrawn() ? getDrawing(st, t).drawing : null;
    var newTarget;
    if (!t || !shading || blendControls.targetIsDrawn() && !drawing) return false;
    newTarget = previewedTarget != t.layer;
    if (newTarget) clearBlendPreview();
    if (drawing) {
      setDrawnBlendPreview(t.layer, targetLayer, drawing, shading, blendControls.getPreviewSettings(),
        exact, refreshMap);
    } else {
      setRasterBlendPreview(t.layer, targetLayer, shading, blendControls.getPreviewSettings(), exact, refreshMap);
    }
    clearRasterHillshadePreview(targetLayer);
    previewedTarget = t.layer;
    if (newTarget) {
      // the blend layer may have been hidden (see layerIsInView()), and gets
      // its display data, which says if it is reprojected, when it is shown
      gui.map.redraw();
      showNote(getBlendNote());
      if (!getBlendPreviewTarget()) {
        clearBlendPreview();
        return false;
      }
    } else {
      refreshMap();
    }
    return true;
  }

  function clearBlendPreview() {
    if (!previewedTarget) return;
    clearRasterBlendPreview(previewedTarget);
    clearDrawnBlendPreview(previewedTarget);
    previewedTarget = null;
    gui.map.redraw();
  }

  function getDrawing(st, t) {
    var entry = st.drawings.get(t.layer);
    if (entry) return entry;
    entry = {drawing: null, failed: false};
    st.drawings.set(t.layer, entry);
    drawBlendTarget(gui.model, t, targetLayer).then(function(drawing) {
      entry.drawing = drawing;
      if (st == state && blendControls.getTarget() == t && st.lastResult) showResult(st, st.lastResult);
    }, function() {
      entry.failed = true;
      if (st == state) showNote(getBlendNote());
    });
    return entry;
  }

  function onBlendTarget(t) {
    hidePickers();
    updateControls();
    if (!state) return;
    if (!t) clearBlendPreview();
    showNote(getBlendNote());
    // the hillshade's colors change between a blended and an unblended one
    state.version++;
    schedulePreview(true);
  }

  function onBlendChange(exact) {
    var st = state;
    if (!st) return;
    // a draft's shading may cover only the window
    showBlendPreview(st, exact && st.exactShading ? st.exactShading.shading : st.blendShading, exact);
  }

  // Keeps the menu up to date as layers are added, removed and renamed
  function updateBlendTargets() {
    var prev = blendControls.getTarget();
    var targets = getHillshadeBlendTargets(gui.model, targetLayer);
    var keep = prev && targets.find(function(t) {
      return t.layer == prev.layer;
    }) || null;
    blendControls.setTargets(targets, keep);
    if (prev && !keep) onBlendTarget(null);
  }

  function getBlendNote() {
    var t = blendControls.getTarget();
    var entry = t && state ? state.drawings.get(t.layer) : null;
    if (t && !getBlendPreviewTarget()) {
      return 'The map is in a different projection from the layer to blend with, so the blend can\'t be previewed. Apply still blends it.';
    }
    if (entry && entry.failed) {
      return 'The layer to blend with couldn\'t be drawn for a preview. Apply still blends it.';
    }
    return '';
  }

  function refreshMap() {
    gui.dispatchEvent('map-needs-refresh');
  }

  function showNote(note) {
    noteEl.text(note);
    noteEl.node().style.display = note ? '' : 'none';
  }

  function releaseFocus() {
    releasePanelFocus(panel.node());
  }

  function activeLayerCanBeHillshaded() {
    var lyr = getActiveLayer();
    return !!(lyr && internal.layerHasRaster(lyr) && internal.rasterCanBeHillshaded(lyr.raster));
  }

  function getActiveLayer() {
    var o = gui.model.getActiveLayer();
    return o && o.layer || null;
  }
}

// @terrain from readHillshadeTerrain()
function makeTerrainVariant(terrain) {
  return {
    terrain: terrain,
    smoothed: {0: terrain.grid}, // smoothing level -> grid, or a promise of one
    reduced: {} // smoothing level -> reduced copy of the smoothed grid
  };
}

function hasInvalidPixels(grid) {
  return !!grid.valid && grid.valid.indexOf(0) > -1;
}

// Every @k-th pixel of every @k-th row of a grid of the stages of
// mapshaper-hillshade-stages.mjs, with the ground size of a pixel scaled to
// match
function reduceGrid(grid, k) {
  var w = Math.ceil(grid.width / k), h = Math.ceil(grid.height / k);
  var cellWidths = new Float64Array(h), cellHeights = new Float64Array(h);
  for (var y = 0; y < h; y++) {
    cellWidths[y] = grid.cellWidths[y * k] * k;
    cellHeights[y] = grid.cellHeights[y * k] * k;
  }
  return {
    elev: reduceArray(grid.elev, grid.width, grid.height, k),
    valid: grid.valid ? reduceArray(grid.valid, grid.width, grid.height, k) : null,
    sea: grid.sea ? reduceArray(grid.sea, grid.width, grid.height, k) : null,
    width: w,
    height: h,
    cellWidths: cellWidths,
    cellHeights: cellHeights
  };
}

function reduceArray(arr, width, height, k) {
  var w = Math.ceil(width / k), h = Math.ceil(height / k);
  var out = new arr.constructor(w * h);
  var x, y, i = 0, row;
  for (y = 0; y < h; y++) {
    row = y * k * width;
    for (x = 0; x < w; x++) {
      out[i++] = arr[row + x * k];
    }
  }
  return out;
}

// A hillshade raster for the preview, covering the elevation raster @source.
// A reduced image covers a little more than the raster at its right and
// bottom edges, if the raster's size isn't a multiple of @k.
function makePreviewRaster(source, rgba, k) {
  var w = Math.ceil(source.width / k), h = Math.ceil(source.height / k);
  var b = source.bbox;
  var dx = (b[2] - b[0]) / source.width * k;
  var dy = (b[3] - b[1]) / source.height * k;
  var bbox = k == 1 ? b.concat() : [b[0], b[3] - h * dy, b[0] + w * dx, b[3]];
  return makeRgbaRaster(rgba, w, h, bbox, {});
}

// The box of renderWindowDraft(), as setRasterHillshadePreview() takes it
// @win {x0, y0, x1, y1, framed}, in pixels of the elevation raster @source
function makeInset(source, rgba, win) {
  var bbox = getWindowBbox(source, win);
  var w = win.x1 - win.x0, h = win.y1 - win.y0;
  // at full resolution, which the map scales down if it's zoomed out
  var raster = makeRgbaRaster(rgba, w, h, bbox, {maxPixels: w * h});
  return {preview: getRasterPreview(raster), bbox: bbox, framed: win.framed};
}

function getWindowBbox(source, win) {
  var b = source.bbox;
  var dx = (b[2] - b[0]) / source.width, dy = (b[3] - b[1]) / source.height;
  return [b[0] + win.x0 * dx, b[3] - win.y1 * dy, b[0] + win.x1 * dx, b[3] - win.y0 * dy];
}

// The shading amounts of an image of the hillshade, read as -blend reads a
// layer made by -hillshade with the shading's @params
function readBlendShading(rgba, w, h, bbox, params) {
  return internal.getShadingAmounts({
    grid: {width: w, height: h, bands: 4, pixelType: 'uint8', samples: rgba, sampleBands: [0, 1, 2, 3],
      nodata: null, bbox: bbox},
    derivation: Object.assign({type: 'hillshade'}, params)
  });
}

function makeRgbaRaster(rgba, w, h, bbox, previewOpts) {
  var dx = (bbox[2] - bbox[0]) / w, dy = (bbox[3] - bbox[1]) / h;
  var raster = {
    sourceId: 'hillshade-preview',
    interpretation: 'image',
    grid: {
      width: w,
      height: h,
      bands: 4,
      pixelType: 'uint8',
      samples: rgba,
      sampleBands: [0, 1, 2, 3],
      nodata: null,
      bbox: bbox,
      transform: [dx, 0, bbox[0], 0, -dy, bbox[3]]
    },
    view: {recipe: {type: 'rgb', bands: [0, 1, 2, 3], scaling: 'none'}, previewOpts: previewOpts, preview: null}
  };
  return raster;
}

function getPanelSliders() {
  return hasTestingFlag('hillshade-testing') ? HILLSHADE_SLIDERS.concat(HILLSHADE_TEST_SLIDERS) : HILLSHADE_SLIDERS;
}

function hasTestingFlag(key) {
  var val = GUI.getUrlVars()[key];
  return val === true || val === '1';
}

// The pixels of @rect {xa, ya, xb, yb} of a full grid, from @reduced {data,
// width}, a copy reduced by @k (see reduceGrid())
function expandReducedCrop(reduced, k, rect) {
  var w = rect.xb - rect.xa, h = rect.yb - rect.ya;
  var out = new reduced.data.constructor(w * h);
  var x, y, row;
  for (y = 0; y < h; y++) {
    row = Math.floor((rect.ya + y) / k) * reduced.width;
    for (x = 0; x < w; x++) {
      out[y * w + x] = reduced.data[row + Math.floor((rect.xa + x) / k)];
    }
  }
  return out;
}

// The pixels of @rect {xa, ya, xb, yb} of @arr, a grid of @width columns
function cropArray(arr, width, rect) {
  var w = rect.xb - rect.xa, h = rect.yb - rect.ya;
  var out = new arr.constructor(w * h);
  var y, i;
  for (y = 0; y < h; y++) {
    i = (rect.ya + y) * width + rect.xa;
    out.set(arr.subarray(i, i + w), y * w);
  }
  return out;
}
