import { El } from './gui-el';
import {
  claimFieldKeys, isTextInput, opensAMenu, releasePanelFocus
} from './gui-panel-focus';
import {
  makeColorRow, makePanelActionButton, makePanelSection, setPanelButtonDisabled
} from './gui-panel-controls';
import { SizeField } from './gui-size-field';
import { SizeScalePanel } from './gui-size-scale-panel';
import { getLayerSizeScale, getSizeFields } from './gui-size-scale-model';
import { ColorSchemePanel } from './gui-color-scheme-panel';
import { makeColorSchemeStrip } from './gui-color-scheme-strip';
import { getCategoryFields, getLayerScheme, getSchemeColorFields } from './gui-color-scheme-model';
import { getUnboundColor } from './gui-circle-color-model';
import { internal } from './gui-core';
import { formatEditingStatus } from './gui-editing-status';
import { runGuiEditCommand } from './gui-edit-command';
import { quoteCommandValue } from './gui-command-utils';
import {
  formatOpacityPct, formatColorOpacityPct, getNextStrokeWidth,
  getNextLadderValue
} from './gui-style-values';
import { getSelectionChangeTest } from './gui-selection-change';
import { FloatingToolbar } from './gui-floating-toolbar';
import { getRestyleSymbolCommand } from './gui-symbol-commands';
import { getAddIconOptions, getDefaultIconStyle } from './gui-symbol-style';
var defaultCircleRadius = 0;
var defaultCircleFill = '#000000';
// the size of circles that stop following a data field
var defaultUnscaledRadius = 5;

export function PointStyleTool(gui) {
  var parent = gui.container.findChild('.mshp-main-map');
  var panel = El('div').addClass('label-style-panel point-style-panel rollover').appendTo(parent).hide();
  var title, noteSection, labelsSection, circlesSection, dataCirclesSection, symbolsSection, labelNoteSection;
  var symbolNote, convertRow, convertBtn;
  var toolbar, stylesBtn;
  // whether the mode is on, which the panel no longer shows: it can be hidden
  var active = false;
  var panelHidden = false;
  var createFieldSelect, createExprInput, createCopyCheckbox, createLabelsBtn;
  var editingRow, editingStatus, clearLink;
  var sizeScalePanel, sizeStrip;
  var sizeByDataBtns = [];
  var colorSchemePanel = null; // made when first needed
  var colorByDataBtns = [];
  var circleRadiusField, circleStrokeWidthField;
  var circleFillControl, circleStrokeControl;
  var targetLayer = null;
  var hit = null;
  var selectionChanged = getSelectionChangeTest();

  initPanel();

  this.open = function(lyr, dataset) {
    if (!layerCanBeStyled(lyr)) return;
    if (!gui.map.isActiveLayer(lyr)) {
      modelSelectLayer(lyr, dataset);
    }
    gui.interaction.setMode('point_style');
  };

  gui.on('interaction_mode_change', function(e) {
    if (modeMatchesActiveLayer(e.mode)) {
      turnOn();
    } else {
      turnOff();
    }
  });

  gui.model.on('update', function() {
    if (active && !modeMatchesActiveLayer(gui.interaction.getMode())) {
      gui.interaction.turnOff();
    } else if (active) {
      updateControls();
    }
  });

  hit = gui.map.getHitControl && gui.map.getHitControl();
  if (hit) {
    hit.on('change', function(e) {
      if (!selectionChanged(getSelectionIds())) return;
      // a selection carried into this mode arrives before turnOn(), and
      // updateControls() would drop it as belonging to another layer
      if (active && e.mode == 'point_style') {
        updateControls();
      }
    });
  }

  function initPanel() {
    // The panel's fields keep the keyboard while the caret is in them, and
    // give it up when they are finished with; see gui-panel-focus.mjs.
    claimFieldKeys(panel.node(), {
      revert: updateControls,
      release: releaseFocus
    });
    panel.node().addEventListener('click', function(e) {
      if (isTextInput(document.activeElement) || opensAMenu(e.target)) return;
      releaseFocus();
    });

    var header = El('div').addClass('label-style-panel-title').appendTo(panel);
    title = El('span').appendTo(header).text('Point symbols');
    El('button').addClass('label-style-close').appendTo(header).text('×').on('click', function() {
      setPanelShown(false);
    });

    initNoteSections();
    initCreateLabelsSection();
    initCreateCirclesSection();
    // plain points, which have no circle styles to show yet
    dataCirclesSection = makePanelSection(panel, 'Circles');
    addDataButtons(dataCirclesSection);
    initSymbolsSection();
    sizeScalePanel = new SizeScalePanel(gui, getDataPanelOptions());
  }

  function initNoteSections() {
    noteSection = El('div').addClass('label-style-section').appendTo(panel);
    El('div').addClass('point-style-note').appendTo(noteSection).text('This layer contains unstyled points.');

    labelNoteSection = El('div').addClass('label-style-section').appendTo(panel);
    El('div').addClass('point-style-note').appendTo(labelNoteSection)
      .text('This layer is rendered as labels. Use the label tool to edit them.');
  }

  function initCreateLabelsSection() {
    labelsSection = makePanelSection(panel, 'Labels');

    var fieldRow = El('label').addClass('label-style-row').appendTo(labelsSection);
    El('span').appendTo(fieldRow).text('Label field');
    createFieldSelect = El('select').appendTo(fieldRow).on('change', function() {
      var field = createFieldSelect.node().value;
      if (field) {
        createExprInput.node().value = getFieldExpression(field);
      }
      updateCreateLabelsButton();
    });

    var exprRow = El('label').addClass('label-style-row label-create-expression-row').appendTo(labelsSection);
    El('span').appendTo(exprRow).text('or expression');
    createExprInput = El('input')
      .attr('type', 'text')
      .appendTo(exprRow)
      .on('input', updateCreateLabelsButton)
      .on('change', updateCreateLabelsButton);

    var btnRow = El('div').addClass('label-style-row point-create-labels-row').appendTo(labelsSection);
    createLabelsBtn = makePanelActionButton(btnRow, 'Create', createLabels);
    var copyLabel = El('label').addClass('point-create-copy-label').appendTo(btnRow);
    createCopyCheckbox = El('input').attr('type', 'checkbox').appendTo(copyLabel);
    El('span').appendTo(copyLabel).text('as new layer');
  }

  function initCreateCirclesSection() {
    circlesSection = makePanelSection(panel, 'Circles');
    // The panel's own title says what the points are, and the section is the
    // only thing in the panel.
    circlesSection.findChild('.label-style-section-title').classed('hidden', true);

    editingRow = El('div').addClass('label-style-row label-style-selection-row').appendTo(circlesSection);
    editingStatus = El('span').addClass('label-editing-status').appendTo(editingRow);
    clearLink = El('span').addClass('label-editing-clear colored-text').appendTo(editingRow).text('deselect').on('click', clearSelection);

    // The stroke and fill rows are the polygon panel's
    circleStrokeControl = addCircleColorControl('Stroke', 'stroke');
    circleFillControl = addCircleColorControl('Fill', 'fill');
    colorByDataBtns.push(makePanelActionButton(circleFillControl.aside, 'Palettes', openColorSchemePanel)
      .addClass('layer-palettes-btn'));

    var widthCell = circleStrokeControl.aside;
    El('span').appendTo(widthCell).text('Width');
    circleStrokeWidthField = new SizeField(widthCell, {
      min: 0,
      decimals: 2, // quarter-pixel hairlines, which the ladder below steps through
      title: 'Stroke width in px',
      onSet: function(value) {
        applyCircleStyle('stroke-width', value);
      },
      // Up a ladder of widths rather than by a fixed amount: the useful ones
      // are close together at the hairline end and far apart above 2px.
      onStep: function(delta) {
        applyCircleStyle('stroke-width', getNextStrokeWidth(getCircleStrokeWidth(), delta > 0 ? 1 : -1));
      },
      onDone: releaseFocus
    });
    // in the wide column, which has room for the name of a field
    var radiusRow = El('div').addClass('label-style-row label-split-row').appendTo(circlesSection);
    var radiusCell = El('div').addClass('label-split-cell').appendTo(radiusRow);
    var sizeByDataCell = El('div').addClass('label-split-cell').appendTo(radiusRow);
    El('span').appendTo(radiusCell).text('Radius');
    circleRadiusField = new SizeField(radiusCell, {
      min: 0,
      title: 'Circle radius in px',
      onSet: function(value) {
        applyCircleRadius(value);
      },
      onStep: function(delta) {
        applyCircleRadius(getNextCircleRadius(getCircleRadiusForNudge(), delta > 0 ? 1 : -1));
      },
      onDone: releaseFocus
    });
    initSizeStrip(radiusCell);
    sizeByDataBtns.push(makePanelActionButton(sizeByDataCell, 'By data', openSizeScalePanel)
      .addClass('layer-palettes-btn').attr('aria-label', 'Size by data'));
    var clearRow = El('div').addClass('label-style-row label-panel-button-row').appendTo(circlesSection);
    makePanelActionButton(clearRow, 'Clear style', clearCircleStyles);
  }

  // Turns every circle in the layer back into a plain point, as the polygon
  // panel's button clears the whole layer. Data fields are kept.
  function clearCircleStyles() {
    var parts = ['-style clear'];
    syncTargetLayer();
    if (!targetLayer || internal.getFeatureCount(targetLayer) === 0) return;
    addTargetOption(parts);
    // plain points have no controls for a selection, or a way to deselect it
    if (hit) hit.clearSelection();
    runCommand(parts.join(' '), 'Clear style');
  }

  // Circles sized by a data field have no one radius, so the field's name takes
  // the radius field's place. Clicking it reopens the scale.
  function initSizeStrip(cell) {
    sizeStrip = El('div').addClass('size-scale-strip hidden').attr('role', 'button').appendTo(cell)
      .on('click', openSizeScalePanel);
    El('span').addClass('size-scale-field').appendTo(sizeStrip);
    El('div').addClass('layer-scheme-remove').attr('role', 'button')
      .attr('aria-label', 'Stop sizing by data')
      .text('×').appendTo(sizeStrip)
      .on('click', function(e) {
        e.stopPropagation();
        applyCircleStyle('r', defaultUnscaledRadius);
      });
  }

  // For plain points, which have no rows of controls to put the buttons in
  function addDataButtons(section) {
    var row = El('div').addClass('label-style-row label-panel-button-row').appendTo(section);
    colorByDataBtns.push(makePanelActionButton(row, 'Color by data', openColorSchemePanel));
    sizeByDataBtns.push(makePanelActionButton(row, 'Size by data', openSizeScalePanel));
  }

  function openSizeScalePanel() {
    openDataPanel(sizeScalePanel);
  }

  function openColorSchemePanel() {
    if (!colorSchemePanel) colorSchemePanel = new ColorSchemePanel(gui, getDataPanelOptions());
    openDataPanel(colorSchemePanel);
  }

  // The size and color panels take this panel's place until they close. They
  // style the whole layer, so there is no selection while one is open.
  function openDataPanel(dataPanel) {
    syncTargetLayer();
    if (!targetLayer) return;
    circleFillControl.picker.hide();
    circleStrokeControl.picker.hide();
    panel.addClass('replaced');
    if (hit) hit.setSelectionEnabled(false);
    dataPanel.open(targetLayer);
  }

  function getDataPanelOptions() {
    return {
      onUpdate: function() {
        if (active) updateControls();
      },
      onClose: function() {
        if (hit) hit.setSelectionEnabled(true);
        panel.removeClass('replaced');
      }
    };
  }

  function closeDataPanels() {
    sizeScalePanel.close();
    if (colorSchemePanel) colorSchemePanel.close();
  }

  function initSymbolsSection() {
    symbolsSection = makePanelSection(panel, 'Symbols');
    convertRow = El('div').addClass('label-style-row label-panel-button-row').appendTo(symbolsSection);
    convertBtn = makePanelActionButton(convertRow, 'Convert to symbols', convertToSymbols);
    symbolNote = El('div').addClass('point-style-note').appendTo(symbolsSection);
  }

  function addCircleColorControl(label, field) {
    var control = makeColorRow(circlesSection, {
      label: label,
      // An emptied colour field unsets the colour
      onColor: function(color) {
        if (color) {
          applyCircleColor(field, color);
        } else if (!styleFieldIsUnset(field)) {
          runStyleCommand([field + '=' + quoteCommandValue('')], 'Remove circle ' + field);
        } else {
          updateControls();
        }
      },
      onOpacity: function(value) {
        applyCircleOpacity(field + '-opacity', value);
      },
      revert: updateControls
    });
    control.field = field;
    // The colors of a scheme take the color's place. Removing them puts back
    // the color from before, and leaves the scheme on the other property.
    control.schemeStrip = makeColorSchemeStrip(control, {
      onOpen: openColorSchemePanel,
      onRemove: function() {
        var scheme = getLayerScheme(targetLayer);
        if (scheme) applyCircleStyle(field, getUnboundColor(scheme, field));
      }
    });
    return control;
  }

  function releaseFocus() {
    releasePanelFocus(panel.node());
  }

  function turnOn() {
    active = true;
    targetLayer = getActiveLayer();
    renderCreateFields();
    updateControls();
    if (!panelHidden) panel.show();
  }

  function turnOff() {
    active = false;
    hidePanel();
    if (toolbar) toolbar.hide();
    targetLayer = null;
  }

  function hidePanel() {
    circleFillControl.picker.hide();
    circleStrokeControl.picker.hide();
    closeDataPanels();
    releaseFocus();
    panel.hide();
  }

  function setPanelShown(shown) {
    panelHidden = !shown;
    if (shown) {
      panel.show();
      updateControls();
    } else {
      hidePanel();
      updateToolbar();
    }
  }

  function exitMode() {
    turnOff();
    if (gui.interaction.getMode() == 'point_style') {
      gui.interaction.turnOff();
    }
  }

  function updateControls() {
    syncTargetLayer();
    var representation = getPointRepresentation();
    updateCreateLabelsButton();
    title.text(representation == 'circle' ? 'Circle styles' : 'Points');
    updateEditingStatus(getSelectionIds().length);
    toggleSection(noteSection, representation == 'unstyled');
    toggleSection(labelsSection, representation == 'unstyled');
    toggleSection(circlesSection, representation == 'circle');
    toggleSection(dataCirclesSection, representation == 'unstyled');
    toggleSection(symbolsSection, representation == 'unstyled' || representation == 'svg-symbol');
    toggleSection(labelNoteSection, representation == 'label');
    convertRow.classed('hidden', representation != 'unstyled');
    setPanelButtonDisabled(convertBtn, !targetLayer || internal.getFeatureCount(targetLayer) === 0);
    symbolNote.text(representation == 'svg-symbol' ?
      'This layer uses SVG symbols. Use the -symbols command in the console to create arrows and other symbols.' :
      'Use the -symbols and -style commands in the console for arrows and other symbols that vary with the data.');
    updateCircleSection(representation);
    updateCircleControls(representation);
    updateSizeControls(representation);
    updateColorSchemeControls(representation);
    updateToolbar();
  }

  function toggleSection(section, visible) {
    if (visible) {
      section.show();
    } else {
      section.hide();
    }
  }

  function updateCircleSection(representation) {
    editingRow.classed('hidden', representation != 'circle');
  }

  // Selected circles show their own radius, which can be set apart from the
  // others
  function updateSizeControls(representation) {
    var scale = representation == 'circle' && getSelectionIds().length === 0 ?
      getLayerSizeScale(targetLayer) : null;
    var disabled = !targetLayer || getSizeFields(targetLayer).length === 0;
    sizeStrip.classed('hidden', !scale);
    circleRadiusField.node().style.display = scale ? 'none' : '';
    if (scale) {
      sizeStrip.findChild('.size-scale-field').text(scale.field);
      sizeStrip.attr('aria-label', 'Sized by ' + scale.field);
    }
    sizeByDataBtns.forEach(function(btn) {
      setPanelButtonDisabled(btn, disabled);
    });
  }

  // Selected circles show their own colors
  function updateColorSchemeControls(representation) {
    var scheme = representation == 'circle' && getSelectionIds().length === 0 ?
      getLayerScheme(targetLayer) : null;
    // numeric fields can be categories too
    var disabled = !targetLayer || getCategoryFields(targetLayer).length === 0;
    [circleFillControl, circleStrokeControl].forEach(function(control) {
      control.schemeStrip.update(scheme && getSchemeColorFields(scheme).includes(control.field) ? scheme : null);
    });
    colorByDataBtns.forEach(function(btn) {
      setPanelButtonDisabled(btn, disabled);
    });
  }

  function updateCircleControls(representation) {
    var radius = getCommonValue('r');
    var fill = getCommonValue('fill');
    var stroke = getCommonValue('stroke');
    var strokeWidth = getCommonValue('stroke-width');
    setCircleRadius(radius);
    setCircleColor(circleFillControl, fill);
    setCircleColor(circleStrokeControl, stroke);
    updateCircleOpacity(circleFillControl);
    updateCircleOpacity(circleStrokeControl);
    // a width that is not set is drawn as 1px with a stroke
    setCircleStrokeWidth(!styleFieldIsUnset('stroke-width') ? strokeWidth : styleFieldIsUnset('stroke') ? 0 : 1);
    if (representation != 'circle' && representation != 'unstyled') {
      setCircleRadius(defaultCircleRadius);
      setCircleColor(circleFillControl, '');
      setCircleColor(circleStrokeControl, '');
      circleFillControl.opacity.node().value = '';
      circleStrokeControl.opacity.node().value = '';
      setCircleStrokeWidth(0);
    }
  }

  // A selection whose colours disagree still has colours, so an opacity unset
  // on all of it shows as full rather than blank.
  function updateCircleOpacity(control) {
    var field = control.field + '-opacity';
    control.opacity.node().value = styleFieldIsUnset(field) ?
      formatColorOpacityPct(null, !styleFieldIsUnset(control.field)) :
      formatOpacityPct(getCommonValue(field));
  }

  function renderCreateFields() {
    var lyr = getActiveLayer();
    var records = lyr && lyr.data ? lyr.data.getRecords() : [];
    var fields = lyr && lyr.data ? lyr.data.getFields().filter(function(field) {
      return internal.getColumnType(field, records) == 'string';
    }) : [];
    var value = createFieldSelect.node().value;
    createFieldSelect.empty();
    El('option').attr('value', '').appendTo(createFieldSelect).text('');
    fields.forEach(function(field) {
      El('option').attr('value', field).appendTo(createFieldSelect).text(field);
    });
    createFieldSelect.node().disabled = fields.length === 0;
    createFieldSelect.node().value = fields.indexOf(value) > -1 ? value : '';
  }

  function updateCreateLabelsButton() {
    setPanelButtonDisabled(createLabelsBtn, createExprInput.node().value.trim() === '');
  }

  function createLabels() {
    var expr = createExprInput.node().value.trim();
    var cmd;
    if (!expr || !gui.console) return;
    cmd = '-labels text=' + quoteCommandValue(expr);
    if (createCopyCheckbox.node().checked) cmd += ' + name=labels';
    runGuiEditCommand(gui, cmd, {
      title: 'Create labels',
      onSuccess: openLabelStyles
    });
  }

  // What to do once this panel's Create button has turned a field into labels.
  // The layer is a label layer now, which this panel can only restyle, so the
  // label tool takes over -- the same tool the layer's own menu offers.
  function openLabelStyles() {
    var active = gui.model.getActiveLayer();
    if (active && active.layer && internal.layerHasLabels(active.layer)) {
      gui.interaction.setMode('label');
    } else {
      updateControls();
    }
  }

  // The symbol tool's default symbol for every point in the layer, after
  // which the symbol tool takes over, as the label tool does once points are
  // labels. Converting all of them, not some, keeps the layer from being half
  // symbols and half plain points.
  function convertToSymbols() {
    if (!targetLayer || internal.getFeatureCount(targetLayer) === 0) return;
    runGuiEditCommand(gui, getRestyleSymbolCommand(getAddIconOptions(getDefaultIconStyle()), null), {
      title: 'Convert to symbols',
      onSuccess: function() {
        gui.interaction.setMode('symbols');
      }
    });
  }

  function getToolbar() {
    if (toolbar) return toolbar;
    toolbar = new FloatingToolbar(gui, {name: 'point-toolbar'});
    // The style panel's toggle, and Done, which leaves the mode -- with the
    // panel hidden, its close button is not there to do that
    stylesBtn = toolbar.addButton('#style-panel-icon', {tooltip: 'Hide style panel'})
      .on('click', function() { setPanelShown(panelHidden); });
    toolbar.addTextButton('Done', {tooltip: 'Stop editing points'})
      .on('click', exitMode);
    return toolbar;
  }

  function updateToolbar() {
    getToolbar().show();
    stylesBtn.setSelected(!panelHidden);
    stylesBtn.setTooltip(panelHidden ? 'Show style panel' : 'Hide style panel');
  }

  // Each control sets its own property and leaves the others as they are, since
  // the circles may not agree about them: a radius can come from the data.
  function applyCircleStyle(field, value) {
    runStyleCommand([field + '=' + quoteStyleValue(value)], 'Style circles');
  }

  // Circles with no colour are drawn in the default fill, which they are given
  // so that the panel shows it
  function applyCircleRadius(radius) {
    var args = ['r=' + radius];
    if (radius > 0 && styleFieldIsUnset('fill') && styleFieldIsUnset('stroke')) {
      args.push('fill=' + quoteCommandValue(defaultCircleFill));
    }
    runStyleCommand(args, 'Style circles');
  }

  // A stroke needs a width to be seen
  function applyCircleColor(field, color) {
    var args = [field + '=' + quoteCommandValue(color)];
    if (field == 'stroke' && color != 'none' && !targetHasStrokeWidth()) {
      args.push('stroke-width=1');
    }
    runStyleCommand(args, 'Style circles');
  }

  // 100% over an opacity that is not set is the default being shown rather than
  // a value to store
  function applyCircleOpacity(field, value) {
    if (value === 1 && styleFieldIsUnset(field)) {
      updateControls();
    } else {
      applyCircleStyle(field, value);
    }
  }

  function quoteStyleValue(value) {
    return typeof value == 'number' ? String(value) : quoteCommandValue(value);
  }

  function targetHasStrokeWidth() {
    var records = targetLayer && targetLayer.data ? targetLayer.data.getRecords() : [];
    return getTargetIds().some(function(id) {
      return !!records[id] && records[id]['stroke-width'] > 0;
    });
  }

  function runStyleCommand(args, title) {
    syncTargetLayer();
    var ids = getTargetIds();
    var parts = ['-style'].concat(args);
    if (!targetLayer || ids.length === 0) return;
    addTargetOption(parts);
    if (ids.length < internal.getFeatureCount(targetLayer)) {
      parts.push('ids=' + ids.join(','));
    }
    runCommand(parts.join(' '), title);
  }

  function runCommand(cmd, title) {
    runGuiEditCommand(gui, cmd, {
      title: title,
      onSuccess: updateControls
    });
  }

  // null for a field showing nothing, which is what a selection whose circles
  // do not agree on a radius shows
  function getCircleRadius() {
    return circleRadiusField.getValue();
  }

  function getCircleRadiusForNudge() {
    var radius = getCircleRadius();
    return radius === null ? getMostCommonNumberValue('r', defaultCircleRadius) : radius;
  }

  function setCircleRadius(value) {
    circleRadiusField.setValue(value === '' ? '' : formatNumberValue(value));
  }

  function getCircleStrokeWidth() {
    var width = circleStrokeWidthField.getValue();
    return width === null ? getMostCommonNumberValue('stroke-width', 0) : width;
  }

  function setCircleStrokeWidth(value) {
    circleStrokeWidthField.setValue(value === '' ? '' : formatNumberValue(value));
  }

  function getNextCircleRadius(value, direction) {
    return getNextLadderValue([0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5], value, direction);
  }

  function getPointRepresentation() {
    var lyr = targetLayer || getActiveLayer();
    var table = lyr && lyr.data;
    if (table && table.fieldExists('svg-symbol')) return 'svg-symbol';
    if (table && table.fieldExists('label-text')) return 'label';
    if (table && table.fieldExists('icon')) return 'svg-symbol';
    if (table && table.fieldExists('r')) return 'circle';
    return 'unstyled';
  }

  function getCommonValue(field) {
    var table = targetLayer && targetLayer.data;
    var records = table && table.getRecords();
    var ids = getTargetIds();
    var value, val;
    if (!records || ids.length === 0) return '';
    for (var i=0; i<ids.length; i++) {
      val = records[ids[i]] && records[ids[i]][field];
      if (i === 0) {
        value = val;
      } else if (val != value) {
        return '';
      }
    }
    return value === undefined || value === null ? '' : value;
  }

  function getMostCommonNumberValue(field, defaultValue) {
    var table = targetLayer && targetLayer.data;
    var records = table && table.getRecords();
    var ids = getTargetIds();
    var counts = {};
    var bestValue = null;
    var bestCount = 0;
    var val, key;
    if (!records || ids.length === 0) return defaultValue;
    for (var i=0; i<ids.length; i++) {
      val = Number(records[ids[i]] && records[ids[i]][field]);
      if (!isFinite(val)) continue;
      key = String(val);
      counts[key] = (counts[key] || 0) + 1;
      if (counts[key] > bestCount) {
        bestCount = counts[key];
        bestValue = val;
      }
    }
    return bestValue === null ? defaultValue : bestValue;
  }

  function styleFieldIsUnset(field) {
    var table = targetLayer && targetLayer.data;
    var records = table && table.getRecords();
    var ids = getTargetIds();
    var val;
    if (!records || ids.length === 0) return true;
    for (var i=0; i<ids.length; i++) {
      val = records[ids[i]] && records[ids[i]][field];
      if (val !== undefined && val !== null && val !== '') return false;
    }
    return true;
  }

  function addTargetOption(parts) {
    if (getActiveLayer() != targetLayer) {
      parts.push('target=' + internal.formatOptionValue(internal.getLayerTargetId(gui.model, targetLayer)));
    }
  }

  function getSelectionIds() {
    return hit ? hit.getSelectionIds() : [];
  }

  function getTargetIds() {
    var ids = getSelectionIds();
    if (!targetLayer) return [];
    return ids.length > 0 ? ids : getAllFeatureIds(targetLayer);
  }

  function getAllFeatureIds(lyr) {
    var ids = [];
    for (var i=0, n=internal.getFeatureCount(lyr); i<n; i++) {
      ids.push(i);
    }
    return ids;
  }

  function clearSelection() {
    if (hit) hit.clearSelection();
    updateControls();
  }

  // As in the line and polygon panels: an empty layer's controls are shown
  // disabled rather than left to do nothing.
  function updateEditingStatus(count) {
    var total = targetLayer ? internal.getFeatureCount(targetLayer) : 0;
    var text = formatEditingStatus({selected: count, total: total});
    editingStatus.text(text);
    clearLink.classed('hidden', count === 0);
    panel.classed('no-targets', total === 0);
  }

  function setCircleColor(control, color) {
    control.showColor(color);
  }

  function formatNumberValue(val) {
    val = Number(val);
    return isFinite(val) ? String(val) : '';
  }

  function getFieldExpression(field) {
    return 'd[' + JSON.stringify(field) + ']';
  }

  function getActiveLayer() {
    var active = gui.model.getActiveLayer();
    return active && active.layer;
  }

  function syncTargetLayer() {
    var lyr = getActiveLayer();
    if (lyr == targetLayer) return;
    closeDataPanels();
    if (layerCanBeStyled(lyr)) {
      targetLayer = lyr;
      if (hit) hit.clearSelection();
    } else {
      targetLayer = null;
    }
  }

  function modelSelectLayer(lyr, dataset) {
    if (lyr) lyr.hidden = false;
    gui.model.selectLayer(lyr, dataset);
  }

  function modeMatchesActiveLayer(mode) {
    var lyr = getActiveLayer();
    return mode == 'point_style' && layerCanBeStyled(lyr);
  }

  function layerCanBeStyled(lyr) {
    return !!(lyr && lyr.geometry_type == 'point');
  }

}
