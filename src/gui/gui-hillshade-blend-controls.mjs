import { El } from './gui-el';
import { makeColorField, makePanelButton, makePanelSection, onRangeInputEnd } from './gui-panel-controls';
import { ColorPicker, layerColorPresetRows, toSixDigitHex } from './gui-color-picker';
import { formatLayerNameForDisplay } from './gui-layer-utils';
import {
  BLEND_OUTPUTS, BLEND_SECTIONS, BLEND_SLIDERS, BLEND_TEST_SLIDERS, getBlendColorSetting,
  getBlendOptionValues, getDefaultBlendSettings, hexToRgb, roundBlendValue
} from './gui-blend-settings';

// The controls for blending a hillshade, which the blend panel (see
// gui-raster-blend-tool.mjs) and the hillshade panel (see
// gui-hillshade-tool.mjs, where they take the place of the Colors section)
// share: a menu of the layers to blend it with, and once one is chosen, the
// Shadows and Highlights sections (see gui-blend-settings.mjs), and for a
// polygon layer, the Output and Clip settings.
// @o.menuParent the element for the menu and the polygon settings
// @o.sectionsParent the element for the Shadows and Highlights sections
// @o.keepParent the element to add the Keep hillshade checkbox's label to
// @o.allowNone false to leave out the menu's None, so that a layer is chosen
//   whenever there is one
// @o.testing add the sliders for -blend's hidden options (BLEND_TEST_SLIDERS)
// @o.onTarget function(target), called when another layer is chosen
// @o.onChange function(exact), called when a blend setting changes; exact
//   is false while a slider or the color picker is being dragged
// @o.releaseFocus function()
export function HillshadeBlendControls(o) {
  var allowNone = o.allowNone !== false;
  var sliders = BLEND_SLIDERS.concat(o.testing ? BLEND_TEST_SLIDERS : []);
  var settings = getDefaultBlendSettings();
  var targets = []; // [{layer, dataset}], as offered by the menu
  var target = null;
  var drawn = false; // the target is a polygon layer
  var output = BLEND_OUTPUTS[0].value;
  var ownColors = {shadow_color: '#000000', highlight_color: '#ffffff'};
  var controls = {}; // slider name -> {input, readout}
  var colorControls = {}; // section color -> {input, chit, picker}
  var outputButtons = {};
  var settingPicker = false; // the picker echoes the colors it is given to onPreview
  var menuRow, select, outputRow, clipRow, clipLabel, clipCheckbox, sectionsEl, keepRow, keepCheckbox;

  initControls();

  function initControls() {
    var group;
    menuRow = El('div').addClass('label-style-row raster-blend-source-row').appendTo(o.menuParent);
    El('span').addClass('raster-tone-slider-label').appendTo(menuRow).text('Blend with');
    select = El('select').attr('aria-label', 'Layer to blend with').appendTo(menuRow)
      .on('change', function() {
        var i = +select.node().value;
        selectTarget(i >= 0 ? targets[i] : null);
        o.releaseFocus();
        o.onTarget(target);
      });
    outputRow = El('div').addClass('label-style-row raster-tone-slider-row raster-hillshade-button-row raster-blend-output-row')
      .appendTo(o.menuParent);
    El('span').addClass('raster-tone-slider-label').appendTo(outputRow).text('Output');
    group = El('div').addClass('label-btn-group').appendTo(outputRow);
    BLEND_OUTPUTS.forEach(function(choice) {
      outputButtons[choice.value] = makePanelButton(group, choice.label, function() {
        if (output == choice.value) return;
        output = choice.value;
        showOutput();
        o.onChange(true);
      });
    });
    clipRow = El('div').addClass('label-style-row raster-blend-clip-row').appendTo(o.menuParent);
    clipLabel = El('label').addClass('raster-blend-keep-label').appendTo(clipRow);
    clipCheckbox = El('input').attr('type', 'checkbox').appendTo(clipLabel)
      .on('change', function() {
        o.releaseFocus();
        o.onChange(true);
      });
    El('span').appendTo(clipLabel).text('Clip to polygons');

    sectionsEl = El('div').addClass('raster-blend-sliders').appendTo(o.sectionsParent);
    BLEND_SECTIONS.forEach(function(section) {
      var el = makePanelSection(sectionsEl, section.title);
      BLEND_SLIDERS.filter(function(slider) {
        return slider.side == section.side;
      }).forEach(function(slider) {
        controls[slider.name] = addSliderRow(el, slider, section);
      });
      colorControls[section.color] = addColorRow(el, section);
    });
    if (o.testing) {
      group = makePanelSection(sectionsEl, 'Testing');
      BLEND_TEST_SLIDERS.forEach(function(slider) {
        controls[slider.name] = addSliderRow(group, slider, {title: 'Testing'});
      });
    }

    keepRow = El('label').addClass('raster-blend-keep-label').appendTo(o.keepParent);
    keepCheckbox = El('input').attr('type', 'checkbox').appendTo(keepRow)
      .on('change', o.releaseFocus);
    El('span').appendTo(keepRow).text('Keep hillshade');
    showControls();
  }

  function addSliderRow(parentEl, slider, section) {
    var row = El('div').addClass('label-style-row raster-tone-slider-row').appendTo(parentEl);
    var input, readout;
    El('span').addClass('raster-tone-slider-label').appendTo(row).text(slider.label);
    input = El('input').attr('type', 'range').attr('min', slider.min).attr('max', slider.max)
      .attr('step', 0.01).attr('aria-label', section.title + ' ' + slider.label.toLowerCase()).appendTo(row)
      .on('input', function() {
        settings[slider.name] = roundBlendValue(+input.node().value);
        showSliderValue(slider);
        o.onChange(false);
      });
    onRangeInputEnd(input, function() {
      o.onChange(true);
      o.releaseFocus();
    });
    // A double-click puts the slider back at its default
    input.on('dblclick', function() {
      settings[slider.name] = slider.value;
      updateSlider(slider);
      o.onChange(true);
    });
    readout = El('span').addClass('raster-tone-slider-value').appendTo(row);
    return {input: input, readout: readout};
  }

  // The color stacked in place of the hillshade's own, which it starts as; an
  // emptied field goes back to the hillshade's color
  function addColorRow(parentEl, section) {
    var row = El('div').addClass('label-style-row raster-tone-slider-row raster-blend-color-row').appendTo(parentEl);
    var control = {};
    El('span').addClass('raster-tone-slider-label').appendTo(row).text('Color');
    control.chit = El('div').addClass('label-color-chit').attr('role', 'button')
      .on('click', function() {
        control.picker.toggle();
      });
    control.input = El('input').attr('type', 'text')
      .attr('aria-label', section.title + ' color')
      .on('change', function() {
        var str = control.input.node().value.trim();
        var hex = toSixDigitHex(str);
        if (str && !hex) {
          showColor(section);
          return;
        }
        setColor(section, hex, true);
        o.releaseFocus();
      });
    makeColorField(row, control.chit, control.input);
    settingPicker = true;
    control.picker = new ColorPicker(row, {
      presetRows: layerColorPresetRows,
      onPreview: function(hex) {
        if (!settingPicker) setColor(section, hex, false);
      },
      onChange: function(hex) {
        setColor(section, hex, true);
      }
    });
    settingPicker = false;
    return control;
  }

  function setColor(section, hex, exact) {
    settings[section.color] = getBlendColorSetting(hex, ownColors[section.color]);
    showColor(section);
    o.onChange(exact);
  }

  function showColor(section) {
    var control = colorControls[section.color];
    var hex = settings[section.color] || ownColors[section.color];
    settingPicker = true;
    control.picker.setColor(hex);
    settingPicker = false;
    control.input.node().value = hex;
    control.chit.css('background-color', hex);
  }

  function updateSlider(slider) {
    controls[slider.name].input.node().value = settings[slider.name];
    showSliderValue(slider);
  }

  function showSliderValue(slider) {
    var input = controls[slider.name].input.node();
    var min = +input.min, max = +input.max;
    var fill = max > min ? (input.value - min) / (max - min) : 0;
    input.style.setProperty('--fill', 'calc(6px + (100% - 12px) * ' + Math.round(fill * 1000) / 1000 + ')');
    controls[slider.name].readout.text(settings[slider.name].toFixed(2));
  }

  function showOutput() {
    BLEND_OUTPUTS.forEach(function(choice) {
      outputButtons[choice.value].classed('selected', output == choice.value);
    });
  }

  function selectTarget(t) {
    target = t;
    drawn = !!t && t.layer.geometry_type == 'polygon';
    select.node().value = String(t ? targets.indexOf(t) : -1);
    showControls();
  }

  function showControls() {
    menuRow.node().style.display = targets.length > 0 ? '' : 'none';
    outputRow.node().style.display = drawn ? '' : 'none';
    clipRow.node().style.display = drawn ? '' : 'none';
    sectionsEl.node().style.display = target ? '' : 'none';
    keepRow.node().style.display = target ? '' : 'none';
    showOutput();
  }

  function hidePickers() {
    BLEND_SECTIONS.forEach(function(section) {
      colorControls[section.color].picker.hide();
    });
  }

  return {
    // @list [{layer, dataset, self}]; @selected one of them, or null (the
    // first one, without None)
    setTargets: function(list, selected) {
      targets = list;
      select.empty();
      if (allowNone) El('option').attr('value', '-1').text('None').appendTo(select);
      targets.forEach(function(t, i) {
        var name = formatLayerNameForDisplay(t.layer.name);
        El('option').attr('value', String(i)).text(t.self ? name + ' (this layer)' : name).appendTo(select);
      });
      selectTarget(targets.indexOf(selected) > -1 ? selected : allowNone ? null : targets[0] || null);
    },
    getTarget: function() {
      return target;
    },
    targetIsDrawn: function() {
      return drawn;
    },
    // The hillshade's own shadow and highlight colors, which colors left
    // unchanged follow; '#rrggbb'
    setOwnColors: function(shadow, highlight) {
      ownColors = {shadow_color: shadow, highlight_color: highlight};
      BLEND_SECTIONS.forEach(function(section) {
        if (settings[section.color]) {
          settings[section.color] = getBlendColorSetting(settings[section.color], ownColors[section.color]);
        }
        showColor(section);
      });
    },
    // The settings, as the -blend command is made from them (see
    // getBlendCommand()), with the polygon layer's settings
    getState: function() {
      return {
        settings: Object.assign({}, settings),
        output: drawn ? output : null,
        clip: drawn && clipCheckbox.node().checked,
        keepHillshade: keepCheckbox.node().checked
      };
    },
    // Settings for setRasterBlendPreview() and setDrawnBlendPreview()
    getPreviewSettings: function() {
      var p = getBlendOptionValues(settings);
      p.shadow = settings.shadow_color ? hexToRgb(settings.shadow_color) : null;
      p.highlight = settings.highlight_color ? hexToRgb(settings.highlight_color) : null;
      p.output = output;
      p.clip = drawn && clipCheckbox.node().checked;
      p.depthChroma = settings.depth_chroma;
      p.depthFade = settings.depth_fade;
      p.evenness = settings.evenness;
      p.evennessLightness = settings.evenness_lightness;
      return p;
    },
    // @state from getState(), or null for the defaults
    setState: function(state) {
      settings = Object.assign(getDefaultBlendSettings(), state ? state.settings : null);
      if (state && state.output) output = state.output;
      clipCheckbox.node().checked = !!(state && state.clip);
      keepCheckbox.node().checked = !!(state && state.keepHillshade);
      sliders.forEach(updateSlider);
      BLEND_SECTIONS.forEach(showColor);
      showOutput();
    },
    // @s blend settings, as getState() gives them; the output and the
    // checkboxes stay as they are
    setSettings: function(s) {
      settings = Object.assign(getDefaultBlendSettings(), s);
      sliders.forEach(updateSlider);
      BLEND_SECTIONS.forEach(showColor);
    },
    // Puts the sliders and colors back at their defaults, apart from the
    // Testing sliders; the output and the checkboxes stay as they are
    resetSettings: function() {
      var prev = settings;
      settings = getDefaultBlendSettings();
      BLEND_TEST_SLIDERS.forEach(function(slider) {
        settings[slider.name] = prev[slider.name];
      });
      sliders.forEach(updateSlider);
      BLEND_SECTIONS.forEach(showColor);
      showOutput();
    },
    // For a layer that can't be read as a hillshade
    setEnabled: function(enabled) {
      sectionsEl.classed('disabled', !enabled);
      sliders.forEach(function(slider) {
        controls[slider.name].input.node().disabled = !enabled;
      });
      BLEND_SECTIONS.forEach(function(section) {
        colorControls[section.color].input.node().disabled = !enabled;
      });
      keepRow.classed('disabled', !enabled);
      clipLabel.classed('disabled', !enabled);
    },
    hidePickers: hidePickers
  };
}
