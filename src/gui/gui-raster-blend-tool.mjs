import { El } from './gui-el';
import { GUI } from './gui-lib';
import { internal } from './gui-core';
import { releasePanelFocus } from './gui-panel-focus';
import { makePanelActionButton } from './gui-panel-controls';
import { runGuiEditCommand } from './gui-edit-command';
import {
  clearDrawnBlendPreview, clearRasterBlendPreview, drawBlendTarget, setDrawnBlendPreview,
  setRasterBlendPreview
} from './gui-raster-blend-preview';
import { blendIsAvailable, getBlendTargetLayers } from './gui-blend-sources';
import { HillshadeBlendControls } from './gui-hillshade-blend-controls';
import { getBlendCommand, rgbToHex } from './gui-blend-settings';

// The 'blend' mode, opened on a hillshade layer: a menu of the layers to blend
// it with, and the sliders and colors of -blend (see
// gui-hillshade-blend-controls.mjs, which the hillshade panel shares). The
// map shows a blended copy of the chosen layer in place of it and the
// hillshade, and neither layer is changed until Apply runs -blend, which is
// what goes into the session history and the undo stack (and which, as on
// the command line, replaces the chosen layer and removes the hillshade,
// unless "Keep hillshade" is checked). Leaving the mode any other way --
// Cancel, the panel's ×, another tool, another layer -- drops the preview.
//
// For a polygon layer, the panel also has an Output setting: an overlay, which
// keeps the polygons, or an image, which replaces them (see BLEND_OUTPUTS),
// and a checkbox that clips the shading to the polygons. The polygons are
// drawn on a grid over the hillshade, once per opening of the panel, and the
// map shows the overlay or the image above them.
export function RasterBlendTool(gui) {
  var parent = gui.container.findChild('.mshp-main-map');
  var panel = El('div').addClass('label-style-panel raster-tone-panel raster-blend-panel').appendTo(parent).hide();
  var controls;
  var sourceLayer = null; // the hillshade
  var shading = null; // its shading amounts, or null if -blend would stop on it
  var previewedTarget = null; // the layer that shows the preview
  var lastTargetName = null; // the layer last chosen, which is chosen first next time
  // target layer -> {drawing, failed}, a polygon layer drawn over the
  // hillshade; drawing is null until drawBlendTarget() is done
  var drawings = new WeakMap();
  var noteEl, applyBtn;
  var pendingFrame = null;
  var pendingExact = false;
  var keepPreview = false;

  initPanel();

  gui.on('interaction_mode_change', function(e) {
    if (e.mode == 'blend' && blendIsAvailable(gui.model, getActiveLayer())) {
      turnOn();
    } else {
      turnOff();
    }
  });

  gui.model.on('update', function() {
    if (!sourceLayer) return;
    if (!blendIsAvailable(gui.model, getActiveLayer())) {
      gui.interaction.turnOff();
    } else if (getActiveLayer() != sourceLayer) {
      // another hillshade was selected, which starts over on that one
      turnOff();
      turnOn();
    } else {
      // a layer may have been added, removed or renamed
      updateTargets();
    }
  });

  function initPanel() {
    var header = El('div').addClass('label-style-panel-title').appendTo(panel);
    var menuEl, sectionsEl, btnRow, keepGroup;
    El('span').appendTo(header).text('Blend hillshade');
    El('button').addClass('label-style-close').appendTo(header).text('×').on('click', cancel);
    menuEl = El('div').appendTo(panel);
    noteEl = El('div').addClass('raster-blend-note').appendTo(panel);
    sectionsEl = El('div').appendTo(panel);
    btnRow = El('div').addClass('label-style-row label-panel-button-row raster-tone-buttons').appendTo(panel);
    keepGroup = El('div').addClass('raster-keep-group').appendTo(btnRow);
    makePanelActionButton(btnRow, 'Cancel', cancel);
    applyBtn = makePanelActionButton(btnRow, 'Apply', apply);
    controls = HillshadeBlendControls({
      menuParent: menuEl,
      sectionsParent: sectionsEl,
      keepParent: keepGroup,
      allowNone: false,
      testing: blendTestingIsOn(),
      onTarget: onTarget,
      onChange: schedulePreview,
      releaseFocus: releaseFocus
    });
  }

  function turnOn() {
    var targets;
    sourceLayer = getActiveLayer();
    shading = readShading(sourceLayer);
    controls.resetSettings();
    controls.setOwnColors(shading ? rgbToHex(shading.shadow) : '#000000',
      shading ? rgbToHex(shading.highlight) : '#ffffff');
    controls.setEnabled(!!shading);
    targets = getBlendTargetLayers(gui.model, sourceLayer);
    controls.setTargets(targets, targets.find(function(t) {
      return t.layer.name == lastTargetName;
    }) || null);
    panel.show();
    onTarget(controls.getTarget());
  }

  function turnOff() {
    if (!sourceLayer) return;
    if (pendingFrame !== null) {
      cancelAnimationFrame(pendingFrame);
      pendingFrame = null;
    }
    pendingExact = false;
    controls.hidePickers();
    if (keepPreview) {
      previewedTarget = null;
    } else {
      clearPreview();
    }
    sourceLayer = null;
    shading = null;
    drawings = new WeakMap();
    releaseFocus();
    panel.hide();
  }

  function exitMode() {
    if (gui.interaction.getMode() == 'blend') {
      gui.interaction.turnOff();
    } else {
      turnOff();
    }
  }

  function cancel() {
    exitMode();
  }

  function onTarget(t) {
    controls.hidePickers();
    if (t) lastTargetName = t.layer.name;
    if (!t || previewedTarget != t.layer) clearPreview();
    updatePanelState();
    schedulePreview(true);
  }

  // Keeps the chosen layer if it is still there, or else chooses the first one
  function updateTargets() {
    var prev = controls.getTarget();
    var targets = getBlendTargetLayers(gui.model, sourceLayer);
    var keep = prev && targets.find(function(t) {
      return t.layer == prev.layer;
    }) || null;
    controls.setTargets(targets, keep);
    if (!keep) onTarget(controls.getTarget());
  }

  function updatePanelState() {
    var t = controls.getTarget();
    var note = '';
    if (!shading) {
      note = 'This layer can\'t be read as a hillshade.';
    } else if (t && targetIsReprojected(t)) {
      note = 'The map is in a different projection from the layer to blend with, so the blend can\'t be previewed. Apply still blends it.';
    } else if (t && controls.targetIsDrawn() && getDrawing(t).failed) {
      note = 'The layer to blend with couldn\'t be drawn for a preview. Apply still blends it.';
    }
    noteEl.text(note);
    noteEl.node().style.display = note ? '' : 'none';
    applyBtn.classed('disabled', !shading || !t);
  }

  // Read once per opening, as -blend reads it; null if -blend would stop on
  // it (stop() has already said why)
  function readShading(lyr) {
    try {
      return internal.getShadingAmounts(lyr.raster);
    } catch (e) {
      return null;
    }
  }

  // The polygon layer @t drawn over the hillshade; the preview is updated
  // when the drawing is done
  function getDrawing(t) {
    var entry = drawings.get(t.layer);
    if (entry) return entry;
    entry = {drawing: null, failed: false};
    drawings.set(t.layer, entry);
    drawBlendTarget(gui.model, t, sourceLayer).then(function(drawing) {
      entry.drawing = drawing;
      if (drawings.get(t.layer) == entry && isTarget(t)) schedulePreview(true);
    }, function() {
      entry.failed = true;
      if (drawings.get(t.layer) == entry && isTarget(t)) updatePanelState();
    });
    return entry;
  }

  function isTarget(t) {
    var target = controls.getTarget();
    return !!target && target.layer == t.layer;
  }

  function targetIsReprojected(t) {
    return !!(t.layer.gui && t.layer.gui.dynamic_crs);
  }

  // The preview stays on the map while -blend runs, which replaces the layer
  // with a blended one, so that the original does not flash up in between
  function apply() {
    var t = controls.getTarget();
    var state, cmd, lyr;
    if (!shading || !t) return;
    state = controls.getState();
    cmd = getBlendCommand(state.settings, getTargetId(sourceLayer), state.keepHillshade,
      state.output, state.clip, getTargetId(t.layer));
    updatePreviewNow();
    lyr = previewedTarget;
    keepPreview = true;
    exitMode();
    keepPreview = false;
    runGuiEditCommand(gui, cmd, {
      title: 'Blend error',
      onDone: function() {
        if (lyr) {
          clearRasterBlendPreview(lyr);
          clearDrawnBlendPreview(lyr);
        }
        // (not just a refresh: a polygon layer that was shown only for the
        // preview is dropped from the map's visible layers by a redraw)
        gui.map.redraw();
      }
    });
  }

  function getTargetId(lyr) {
    return internal.formatOptionValue(internal.getLayerTargetId(gui.model, lyr));
  }

  function clearPreview() {
    if (!previewedTarget) return;
    clearRasterBlendPreview(previewedTarget);
    clearDrawnBlendPreview(previewedTarget);
    previewedTarget = null;
    gui.map.redraw();
  }

  // Slider events come faster than the map can be redrawn on a large image.
  // @exact the slider was let go of (see setRasterBlendPreview())
  function schedulePreview(exact) {
    pendingExact = pendingExact || exact;
    if (pendingFrame !== null) return;
    pendingFrame = requestAnimationFrame(function() {
      pendingFrame = null;
      updatePreview();
    });
  }

  function updatePreviewNow() {
    if (pendingFrame === null) return;
    cancelAnimationFrame(pendingFrame);
    pendingFrame = null;
    updatePreview();
  }

  function updatePreview() {
    var exact = pendingExact;
    var t = controls.getTarget();
    var drawing = null;
    var newTarget;
    pendingExact = false;
    if (!sourceLayer) return;
    if (!t || !shading || targetIsReprojected(t)) {
      clearPreview();
      return;
    }
    if (controls.targetIsDrawn()) {
      drawing = getDrawing(t).drawing;
      if (!drawing) return;
    }
    newTarget = previewedTarget != t.layer;
    if (newTarget) clearPreview();
    if (drawing) {
      setDrawnBlendPreview(t.layer, sourceLayer, drawing, shading, controls.getPreviewSettings(), exact, refreshMap);
    } else {
      setRasterBlendPreview(t.layer, sourceLayer, shading, controls.getPreviewSettings(), exact, refreshMap);
    }
    previewedTarget = t.layer;
    if (newTarget) {
      // the layer may have been hidden (see layerIsInView()), and gets its
      // display data, which says if it is reprojected, when it is shown
      gui.map.redraw();
      if (targetIsReprojected(t)) clearPreview();
      updatePanelState();
    } else {
      refreshMap();
    }
  }

  function refreshMap() {
    gui.dispatchEvent('map-needs-refresh');
  }

  function releaseFocus() {
    releasePanelFocus(panel.node());
  }

  function getActiveLayer() {
    var o = gui.model.getActiveLayer();
    return o && o.layer || null;
  }
}

function blendTestingIsOn() {
  var val = GUI.getUrlVars()['blend-testing'];
  return val === true || val == '1';
}
