import { El } from './gui-el';
import { makeColorField, makePanelButton, makePanelSection } from './gui-panel-controls';
import { ColorPicker, layerColorPresetRows, toSixDigitHex } from './gui-color-picker';
import { formatLayerNameForDisplay } from './gui-layer-utils';
import {
  BLEND_OUTPUTS, BLEND_SECTIONS, BLEND_SLIDERS, getBlendColorSetting, getBlendOptionValues,
  getDefaultBlendSettings, hexToRgb, roundBlendValue
} from './gui-blend-settings';

// The hillshade panel's controls for blending the hillshade as it is made
// (see gui-hillshade-tool.mjs): a menu of the layers to blend it with, and
// once one is chosen, the blend panel's Shadows and Highlights sections (see
// gui-blend-settings.mjs), which take the place of the Colors section, and
// for a polygon layer, the Output and Clip settings.
// @o.menuParent the element for the menu and the polygon settings
// @o.sectionsParent the element for the Shadows and Highlights sections
// @o.keepParent the element to add the Keep hillshade checkbox's label to
// @o.onTarget function(target), called when another layer is chosen
// @o.onChange function(exact), called when a blend setting changes; exact
//   as for the hillshade panel's settings
// @o.releaseFocus function()
export function HillshadeBlendControls(o) {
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
  var menuRow, select, outputRow, clipRow, clipCheckbox, sectionsEl, keepRow, keepCheckbox;

  initControls();

  function initControls() {
    var group, keepLabel;
    menuRow = El('div').addClass('label-style-row raster-blend-source-row').appendTo(o.menuParent);
    El('span').addClass('raster-tone-slider-label').appendTo(menuRow).text('Blend with');
    select = El('select').attr('aria-label', 'Layer to blend with').appendTo(menuRow)
      .on('change', function() {
        var i = +select.node().value;
        selectTarget(i >= 0 ? targets[i] : null);
        o.releaseFocus();
        o.onTarget(target);
      });
    outputRow = El('div').addClass('label-style-row raster-tone-slider-row raster-hillshade-button-row')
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
    keepLabel = El('label').addClass('raster-blend-keep-label').appendTo(clipRow);
    clipCheckbox = El('input').attr('type', 'checkbox').appendTo(keepLabel)
      .on('change', function() {
        o.releaseFocus();
        o.onChange(true);
      });
    El('span').appendTo(keepLabel).text('Clip to polygons');

    sectionsEl = El('div').appendTo(o.sectionsParent);
    BLEND_SECTIONS.forEach(function(section) {
      var el = makePanelSection(sectionsEl, section.title);
      BLEND_SLIDERS.filter(function(slider) {
        return slider.side == section.side;
      }).forEach(function(slider) {
        controls[slider.name] = addSliderRow(el, slider, section);
      });
      colorControls[section.color] = addColorRow(el, section);
    });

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
      })
      .on('change', function() {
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
    // @list [{layer, dataset, self}]; @selected one of them, or null
    setTargets: function(list, selected) {
      targets = list;
      select.empty();
      El('option').attr('value', '-1').text('None').appendTo(select);
      targets.forEach(function(t, i) {
        var name = formatLayerNameForDisplay(t.layer.name);
        El('option').attr('value', String(i)).text(t.self ? name + ' (this layer)' : name).appendTo(select);
      });
      selectTarget(targets.indexOf(selected) > -1 ? selected : null);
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
      BLEND_SLIDERS.forEach(updateSlider);
      BLEND_SECTIONS.forEach(showColor);
      showOutput();
    },
    hidePickers: hidePickers
  };
}
