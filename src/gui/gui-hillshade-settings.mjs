// The hillshade panel's controls (gui-hillshade-tool.mjs) and the -hillshade
// command they add up to.
//
// The panel makes opaque hillshades only, and writes `opaque` (or base-color=,
// which implies it); transparent ones are made in the console. Otherwise a
// setting's default is the command's, so a setting left at its default is
// left out of the command. The panel has some settings of its own, which map
// onto options:
// - exaggeration is a factor of the automatic exaggeration, as a power of 2,
//   so that the slider is centered on it whatever the map scale (0 is the
//   automatic exaggeration, and leaves exaggeration= out)
// - azimuth runs from 135 to 495 degrees, so that the default, 315, is in the
//   middle of the slider, and directions that make terrain look inverted
//   (light from the south) are at its ends
// - the shadow and highlight colors are derived from the base color (with
//   its hue), as the command derives them, or chosen
// - the colors are the ramp's under the default light, so that a chosen color
//   changes with the light as a derived one does: base_color is the ramp's
//   base color (flat ground at 45 degrees), and shadow_color a chosen shadow
//   color before high-relief= darkens it. The color fields show the
//   colors under the panel's light, which the command gets (see
//   getShownHillshadeColors()).
// - sea is -hillshade's sea=: 'shade', 'flatten' or 'remove'
import { internal } from './gui-core';
import { getBlendCommand } from './gui-blend-settings';

export var HILLSHADE_LIGHTINGS = [
  {value: 'hard', label: 'Hard'},
  {value: 'balanced', label: 'Balanced'},
  {value: 'soft', label: 'Soft'}
];

export var HILLSHADE_SMOOTHING_LEVELS = [
  {value: 0, label: 'Off'},
  {value: 1, label: '1'},
  {value: 2, label: '2'},
  {value: 3, label: '3'},
  {value: 4, label: '4'},
  {value: 5, label: '5'},
  {value: 6, label: '6'},
  {value: 7, label: '7'}
];

export var HILLSHADE_RIDGE_LEVELS = [6, 7].map(function(level) {
  return {value: level + '-ridge', label: level + 'R', base: level};
});

export var HILLSHADE_LANDFORM_LEVELS = [
  {value: '7-wide', label: '7W', base: 7},
  {value: '7-select', label: '7S', base: 7}
];

export var HILLSHADE_SEA_OPTIONS = [
  {value: 'shade', label: 'Shade'},
  {value: 'flatten', label: 'Flatten'},
  {value: 'remove', label: 'Remove'}
];

// @section the panel section the slider is in
// @fields the slider changes the fields of shading, which take longer to
//   compute than the settings that combine them (see computeShadingFields())
// @snap distance from the default within which the slider settles on it
// @scale optional: the setting is @scale to the power of the slider's
//   position (min, max, step and snap are positions; value is the setting)
// @power optional: the setting is max times (position / max) to this power,
//   so that the slider is finer at its low end (min is 0, and step is the
//   setting's; positions move in 500ths of the slider)
export var HILLSHADE_SLIDERS = [
  {name: 'azimuth', label: 'Azimuth', section: 'light', min: 135, max: 495, step: 1, value: 315, snap: 3, fields: true},
  {name: 'altitude', label: 'Altitude', section: 'light', min: 10, max: 80, step: 1, value: 45, snap: 1, fields: true},
  {name: 'exaggeration', label: 'Exaggeration', section: 'terrain', min: -2, max: 2, step: 0.05, value: 0, snap: 0.05, fields: true},
  {name: 'high_relief', label: 'High relief', section: 'effects', min: 0, max: 1, step: 0.01, value: 0.5},
  {name: 'low_relief', label: 'Low relief', section: 'effects', min: 0, max: 1, step: 0.01, value: 0.5, fields: true},
  {name: 'texture', label: 'Texture', section: 'effects', min: 0, max: 1, step: 0.01, value: 0},
  // times the length of real shadows, reaching 1 at a third of the slider
  {name: 'shadows', label: 'Shadows', section: 'effects', min: 0, max: 5, step: 0.1, value: 0,
    power: Math.log(5) / Math.log(3), fields: true},
  {name: 'aerial', label: 'Aerial', section: 'effects', min: 0, max: 1, step: 0.01, value: 0}
];

// Sliders for -hillshade's hidden options, for tuning, shown with the URL flag
// ?hillshade-testing. Written only when the setting they @require is above 0.
export var HILLSHADE_TEST_SLIDERS = [
  {name: 'texture_detail', label: 'Tex. detail', section: 'effects', min: 0.1, max: 1, step: 0.05, value: 0.6, fields: true, requires: 'texture'},
  {name: 'texture_curve', label: 'Tex. curve', section: 'effects', min: 0.3, max: 1, step: 0.05, value: 0.6, requires: 'texture'},
  {name: 'texture_highlights', label: 'Tex. lights', section: 'effects', min: 0, max: 1, step: 0.05, value: 0, requires: 'texture'},
  {name: 'shadow_softening', label: 'Shad. soft.', section: 'effects', min: 0, max: 1, step: 0.05, value: 0.7, fields: true, requires: 'shadows'}
];

// null is a color derived from the base color
export var DEFAULT_HILLSHADE_COLORS = {
  base_color: '#d7d7d7',
  shadow_color: null,
  highlight_color: null
};

// The color rows, as keys of the settings
// @derived the color is null until one is chosen, and the color it is derived
//   from the base color with (see getHillshadeShadowColor() and
//   getHillshadeHighlightColor() in mapshaper-raster-color.mjs)
export var HILLSHADE_COLOR_ROWS = [
  {name: 'base_color', label: 'Base'},
  {name: 'shadow_color', label: 'Shadow', derived: 'shadow'},
  {name: 'highlight_color', label: 'Highlight', derived: 'highlight'}
];

var COMPASS_POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

// typed_colors: color setting -> {hex, key}, the colors as typed or picked,
// which are shown as long as the settings they depend on are unchanged (see
// getColorKey()), rather than the colors they give, which can differ by
// rounding
export function getDefaultHillshadeSettings() {
  var settings = {lighting: 'balanced', smoothing: 0, sea: 'shade', typed_colors: {}};
  HILLSHADE_SLIDERS.concat(HILLSHADE_TEST_SLIDERS).forEach(function(slider) {
    settings[slider.name] = slider.value;
  });
  return Object.assign(settings, DEFAULT_HILLSHADE_COLORS);
}

// The settings of a saved style (see gui-saved-settings.mjs), which can come
// from a session made anywhere and go into commands: each is kept only if it
// is a value the panel could have given it, otherwise it is the default
export function readSavedHillshadeSettings(obj, smoothingTesting) {
  var settings = getDefaultHillshadeSettings();
  var typed = obj && obj.typed_colors;
  if (!obj || typeof obj != 'object') return settings;
  HILLSHADE_SLIDERS.concat(HILLSHADE_TEST_SLIDERS).forEach(function(slider) {
    var val = obj[slider.name];
    if (typeof val == 'number' && isFinite(val)) {
      settings[slider.name] = Math.max(slider.min, Math.min(slider.max, val));
    }
  });
  [['lighting', HILLSHADE_LIGHTINGS], ['smoothing', HILLSHADE_SMOOTHING_LEVELS],
    ['sea', HILLSHADE_SEA_OPTIONS]].forEach(function(pair) {
    if (pair[1].some(function(choice) { return choice.value === obj[pair[0]]; })) {
      settings[pair[0]] = obj[pair[0]];
    }
  });
  // Outside the trial, use its numbered counterpart so a saved style never
  // selects smoothing that the panel can't show.
  var trial = HILLSHADE_RIDGE_LEVELS.concat(HILLSHADE_LANDFORM_LEVELS).find(function(o) {
    return o.value === obj.smoothing;
  });
  if (trial) settings.smoothing = smoothingTesting ? trial.value : trial.base;
  HILLSHADE_COLOR_ROWS.forEach(function(o) {
    var hex = readHexColor(obj[o.name]);
    if (hex || o.derived && obj[o.name] === null) settings[o.name] = hex;
    if (typed && typed[o.name] && readHexColor(typed[o.name].hex) && typeof typed[o.name].key == 'string') {
      settings.typed_colors[o.name] = {hex: readHexColor(typed[o.name].hex), key: typed[o.name].key};
    }
  });
  return settings;
}

// '#rrggbb', lowercase, or null
function readHexColor(val) {
  return typeof val == 'string' && /^#[0-9a-f]{6}$/i.test(val) ? val.toLowerCase() : null;
}

// The colors of the color fields: flat open ground's, and the ramp's shadow
// and highlight colors, under the panel's light
// Returns {base_color, shadow_color, highlight_color}, as hex
export function getShownHillshadeColors(settings) {
  var shown = internal.getOpaqueHillshadeColors(getLightOptions(settings), settings.base_color,
    getShownShadowColor(settings), settings.highlight_color);
  var typed = settings.typed_colors || {};
  var key = getColorKey(settings);
  Object.keys(typed).forEach(function(name) {
    if (typed[name].key == key) shown[name] = typed[name].hex;
  });
  return shown;
}

// The settings that change for a color field to show @hex (null for a
// derived color)
export function getHillshadeColorChange(settings, name, hex) {
  var change = {};
  var typed = Object.assign({}, settings.typed_colors);
  var next;
  if (!hex) {
    change[name] = null;
  } else if (name == 'base_color') {
    change[name] = internal.findHillshadeRampBase(getLightOptions(settings), hex,
      getShownShadowColor(settings), settings.highlight_color);
  } else if (name == 'shadow_color') {
    change[name] = internal.formatColor(internal.darkenAmbientShadow(internal.parseColor(hex), settings.high_relief, true));
  } else {
    change[name] = hex;
  }
  delete typed[name];
  next = Object.assign({}, settings, change, {typed_colors: typed});
  // a color the ramp can't give (see findRampBaseColor()) shows as the
  // nearest it can
  if (hex && colorsAreNear(getShownHillshadeColors(next)[name], hex)) {
    typed[name] = {hex: hex, key: getColorKey(next)};
  }
  change.typed_colors = typed;
  return change;
}

function colorsAreNear(hex1, hex2) {
  var a = internal.parseColor(hex1), b = internal.parseColor(hex2);
  return Math.abs(a.r - b.r) <= 1 && Math.abs(a.g - b.g) <= 1 && Math.abs(a.b - b.b) <= 1;
}

// a chosen shadow color under the panel's light
function getShownShadowColor(settings) {
  return settings.shadow_color ?
    internal.formatColor(internal.darkenAmbientShadow(internal.parseColor(settings.shadow_color), settings.high_relief)) :
    null;
}

// The options the shown colors depend on
function getLightOptions(settings) {
  return {azimuth: getCompassDegrees(settings.azimuth), altitude: settings.altitude,
    lighting: settings.lighting, high_relief: settings.high_relief};
}

// The settings the shown colors depend on, apart from the azimuth, which
// changes them only by rounding
function getColorKey(settings) {
  return JSON.stringify([settings.altitude, settings.lighting, settings.high_relief,
    settings.base_color, settings.shadow_color, settings.highlight_color]);
}

export function getHillshadeSlider(name) {
  return HILLSHADE_SLIDERS.concat(HILLSHADE_TEST_SLIDERS).find(function(slider) {
    return slider.name == name;
  }) || null;
}

// The setting at a slider's position @pos, rounded to its step and settled on
// the default if it is close
export function getHillshadeSliderValue(slider, pos) {
  var v, def;
  if (slider.power) {
    v = slider.max * Math.pow(Math.max(0, pos) / slider.max, slider.power);
    return +(Math.round(v / slider.step) * slider.step).toFixed(2);
  }
  v = Math.round(pos / slider.step) * slider.step;
  def = getHillshadeSliderPosition(slider, slider.value);
  if (slider.snap && Math.abs(v - def) < slider.snap) v = def;
  return +(slider.scale ? Math.pow(slider.scale, v) : v).toFixed(2);
}

// The position of a slider that gives the setting @val
export function getHillshadeSliderPosition(slider, val) {
  if (slider.power) return slider.max * Math.pow(Math.max(0, val) / slider.max, 1 / slider.power);
  if (!slider.scale) return val;
  return val > 0 ? Math.max(slider.min, Math.min(slider.max, Math.log(val) / Math.log(slider.scale))) : slider.min;
}

// e.g. "315° NW"
export function formatAzimuth(val) {
  var deg = getCompassDegrees(val);
  return deg + '° ' + COMPASS_POINTS[Math.round(deg / 45) % 8];
}

// @autoExaggeration the automatic exaggeration of the raster being shaded
export function formatHillshadeSliderValue(slider, val, autoExaggeration) {
  if (slider.name == 'azimuth') return formatAzimuth(val);
  if (slider.name == 'altitude') return val + '°';
  if (slider.name == 'exaggeration') return formatExaggeration(getExaggeration(val, autoExaggeration));
  if (slider.name == 'shadows') return val > 0 ? val.toFixed(1) + '×' : 'Off';
  return val.toFixed(2);
}

// The two significant digits of getExaggeration(), with a decimal below 10
// (1.0, 0.25, 2.8, 12)
function formatExaggeration(val) {
  return val < 10 ? val.toPrecision(2) : String(val);
}

export function getExaggeration(factor, autoExaggeration) {
  return +(autoExaggeration * Math.pow(2, factor)).toPrecision(2);
}

// The -hillshade options of the settings, as the command's parser gives them
// (a key with an underscore for each option), leaving out those at their
// defaults
// @autoExaggeration see formatHillshadeSliderValue()
export function getHillshadeOptions(settings, autoExaggeration) {
  var defaults = getDefaultHillshadeSettings();
  var opts = {};
  var azimuth = getCompassDegrees(settings.azimuth);
  var shadow = settings.shadow_color, highlight = settings.highlight_color, shown;
  if (settings.base_color == defaults.base_color && !shadow && !highlight) {
    opts.opaque = true;
  } else {
    // base-color= implies opaque; a shadow or highlight color without it
    // would put the base between them
    shown = getShownHillshadeColors(settings);
    opts.base_color = shown.base_color;
    if (shadow) opts.shadow_color = shown.shadow_color;
    if (highlight) opts.highlight_color = shown.highlight_color;
  }
  if (azimuth != getCompassDegrees(defaults.azimuth)) opts.azimuth = azimuth;
  ['altitude', 'lighting'].forEach(function(key) {
    if (settings[key] != defaults[key]) opts[key] = settings[key];
  });
  if (settings.exaggeration != defaults.exaggeration) {
    opts.exaggeration = getExaggeration(settings.exaggeration, autoExaggeration);
  }
  if (settings.smoothing != defaults.smoothing) opts.smoothing = settings.smoothing;
  if (settings.sea != defaults.sea) opts.sea = settings.sea;
  ['high_relief', 'low_relief', 'texture', 'shadows', 'aerial'].forEach(function(key) {
    if (settings[key] != defaults[key]) opts[key] = settings[key];
  });
  HILLSHADE_TEST_SLIDERS.forEach(function(slider) {
    var key = slider.name;
    if (settings[slider.requires] > 0 && settings[key] != null && settings[key] != defaults[key]) {
      opts[key] = settings[key];
    }
  });
  return opts;
}

// @keepElevation keep the elevation layer (+), which -hillshade replaces by
//   default
export function getHillshadeCommand(settings, autoExaggeration, keepElevation) {
  var opts = getHillshadeOptions(settings, autoExaggeration);
  var parts = ['-hillshade'];
  Object.keys(opts).forEach(function(key) {
    var name = key.replace(/_/g, '-');
    parts.push(opts[key] === true ? name : name + '=' + opts[key]);
  });
  if (keepElevation) parts.push('+');
  return parts.join(' ');
}

// The settings of a hillshade that is blended as it is made: the blend's
// colors take the place of the hillshade's, which keeps its default colors
export function getBlendedHillshadeSettings(settings) {
  return Object.assign({}, settings, DEFAULT_HILLSHADE_COLORS, {typed_colors: {}});
}

// -hillshade, then -blend with the hillshade it makes
// @blend {state, targetId, hillshadeName, self}: state from the blend
//   controls (see HillshadeBlendControls), the layer to blend as a target id,
//   the name for the hillshade, which -blend removes unless
//   state.keepHillshade, and self if the target is the elevation layer (a
//   tinted one). Then @keepElevation keeps the tinted layer as it is, and
//   the blend is added beside it (-blend +, which keeps the hillshade too);
//   otherwise the blend replaces it.
export function getHillshadeBlendCommand(settings, autoExaggeration, keepElevation, blend) {
  var s = blend.state;
  var name = blend.hillshadeName;
  var hillshade = getHillshadeCommand(getBlendedHillshadeSettings(settings), autoExaggeration,
    keepElevation || !!blend.self) + ' name=' + name + ' ';
  if (blend.self && keepElevation) {
    return hillshade + getBlendCommand(s.settings, name, false, null, false, blend.targetId) + ' +' +
      (s.keepHillshade ? '' : ' -drop target=' + name);
  }
  return hillshade + getBlendCommand(s.settings, name, s.keepHillshade, s.output, s.clip, blend.targetId);
}

// @base, or @base followed by a number, whichever isn't in @names
export function getUnusedLayerName(names, base) {
  var name = base;
  for (var i = 2; names.indexOf(name) > -1; i++) name = base + i;
  return name;
}

function getCompassDegrees(val) {
  return ((Math.round(val) % 360) + 360) % 360;
}
