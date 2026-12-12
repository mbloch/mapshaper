import assert from 'assert';
import api from '../mapshaper.js';
import {
  formatAzimuth, formatHillshadeSliderValue, getDefaultHillshadeSettings, getHillshadeBlendCommand,
  getHillshadeColorChange, getHillshadeCommand, getHillshadeSlider, getHillshadeSliderPosition,
  getHillshadeSliderValue, getShownHillshadeColors, getUnusedLayerName, readSavedHillshadeSettings
} from '../src/gui/gui-hillshade-settings.mjs';
import { getDefaultBlendSettings } from '../src/gui/gui-blend-settings.mjs';

var internal = api.internal;

function command(changes, keep) {
  return getHillshadeCommand(Object.assign(getDefaultHillshadeSettings(), changes), 1.5, keep);
}

function makeDem() {
  var w = 12, h = 10, samples = new Float32Array(w * h);
  for (var i = 0; i < samples.length; i++) samples[i] = 100 + 40 * Math.sin(i / 3);
  return {
    info: {crs_string: 'wgs84'},
    layers: [{name: 'dem', raster_type: 'grid', raster: {sourceId: 'dem', interpretation: 'continuous',
      grid: {width: w, height: h, bands: 1, pixelType: 'float32', samples: samples, sampleBands: [0],
        nodata: null, bbox: [0, 0, w * 0.001, h * 0.001], transform: [0.001, 0, 0, 0, -0.001, h * 0.001]}}}]
  };
}

async function getDerivation(cmd) {
  var job = new internal.Job(new internal.Catalog().addDataset(makeDem()));
  await internal.runParsedCommands(internal.parseCommands(cmd), job);
  return job.catalog.getLayers()[0].layer.raster.derivation;
}

describe('gui-hillshade-settings.mjs', function () {
  it('defaults are -hillshade opaque\'s defaults, and give a plain -hillshade opaque', async function () {
    var settings = getDefaultHillshadeSettings();
    var d = await getDerivation('-hillshade opaque');
    ['azimuth', 'altitude', 'lighting', 'high_relief', 'low_relief',
      'smoothing', 'texture', 'shadows', 'aerial', 'base_color'].forEach(function(key) {
      assert.strictEqual(settings[key], d[key], key);
    });
    assert.equal(command({}), '-hillshade opaque');
    assert.equal(command({}, true), '-hillshade opaque +');
  })

  it('changed settings become options', function () {
    assert.equal(command({lighting: 'soft', smoothing: 2, high_relief: 0.3, low_relief: 0.7, texture: 0.4, aerial: 0.2,
      altitude: 30}),
    '-hillshade opaque altitude=30 lighting=soft smoothing=2 high-relief=0.3 low-relief=0.7 texture=0.4 aerial=0.2');
  })

  it('shadows= is written', function () {
    assert.equal(command({shadows: 0.5}), '-hillshade opaque shadows=0.5');
    assert.equal(command({shadows: 2.5}), '-hillshade opaque shadows=2.5');
  })

  it('the shadows slider reaches real shadows (1x) at a third of its length, in tenths', function () {
    var slider = getHillshadeSlider('shadows');
    assert.equal(getHillshadeSliderValue(slider, slider.max / 3), 1);
    assert.equal(getHillshadeSliderValue(slider, slider.max), 5);
    assert.equal(getHillshadeSliderValue(slider, 0), 0);
    assert.equal(getHillshadeSliderValue(slider, slider.max * 2 / 3), 2.8);
    assert(Math.abs(getHillshadeSliderPosition(slider, 1) - slider.max / 3) < 1e-9);
    assert.equal(formatHillshadeSliderValue(slider, 1), '1.0×');
    assert.equal(formatHillshadeSliderValue(slider, 0), 'Off');
  })

  it('azimuth is written in compass degrees', function () {
    assert.equal(command({azimuth: 450}), '-hillshade opaque azimuth=90');
    assert.equal(command({azimuth: 200}), '-hillshade opaque azimuth=200');
    assert.equal(command({azimuth: 315}), '-hillshade opaque');
    assert.equal(formatAzimuth(315), '315° NW');
    assert.equal(formatAzimuth(495), '135° SE');
    assert.equal(formatAzimuth(360), '0° N');
  })

  it('exaggeration is a power-of-2 factor of the automatic exaggeration', function () {
    assert.equal(command({exaggeration: 1}), '-hillshade opaque exaggeration=3');
    assert.equal(command({exaggeration: -1}), '-hillshade opaque exaggeration=0.75');
    assert.equal(command({exaggeration: 0}), '-hillshade opaque');
  })

  it('the exaggeration readout has a decimal below 10', function () {
    var slider = getHillshadeSlider('exaggeration');
    assert.equal(formatHillshadeSliderValue(slider, 0, 1), '1.0');
    assert.equal(formatHillshadeSliderValue(slider, -2, 1), '0.25');
    assert.equal(formatHillshadeSliderValue(slider, 1, 1.5), '3.0');
    assert.equal(formatHillshadeSliderValue(slider, 2, 3), '12');
  })

  it('sliders settle on their defaults near them', function () {
    var azimuth = getHillshadeSlider('azimuth');
    assert.equal(getHillshadeSliderValue(azimuth, 313), 315);
    assert.equal(getHillshadeSliderValue(azimuth, 310), 310);
    assert.equal(getHillshadeSliderValue(getHillshadeSlider('high_relief'), 0.333), 0.33);
  })

  it('another base color becomes base-color=, and the other colors are derived from it', function () {
    assert.equal(command({base_color: '#e0d6c4'}), '-hillshade base-color=#e0d6c4');
  })

  it('chosen shadow and highlight colors are written with the base color', function () {
    var settings = getDefaultHillshadeSettings();
    Object.assign(settings, getHillshadeColorChange(settings, 'shadow_color', '#203040'));
    assert.equal(getHillshadeCommand(settings, 1.5), '-hillshade base-color=#d7d7d7 shadow-color=#203040');
    Object.assign(settings, getHillshadeColorChange(settings, 'highlight_color', '#fff0c0'));
    assert.equal(getHillshadeCommand(settings, 1.5),
      '-hillshade base-color=#d7d7d7 shadow-color=#203040 highlight-color=#fff0c0');
  })

  describe('colors under the panel\'s light', function () {
    function lightness(hex) {
      return internal.rgbToOklab(internal.parseColor(hex)).l;
    }
    function typeColor(settings, name, hex) {
      return Object.assign(settings, getHillshadeColorChange(settings, name, hex));
    }

    it('the fields show flat ground\'s color as Base, and the ramp\'s shadow and highlight colors', function () {
      var settings = getDefaultHillshadeSettings();
      assert.deepEqual(getShownHillshadeColors(settings),
        {base_color: '#d7d7d7', shadow_color: '#5e5e5e', highlight_color: '#ffffff'});
      var low = getShownHillshadeColors(Object.assign(settings, {altitude: 15}));
      var high = getShownHillshadeColors(Object.assign(settings, {altitude: 60}));
      assert(lightness(low.base_color) < lightness('#d7d7d7'));
      assert(lightness(high.base_color) > lightness('#d7d7d7'));
      assert.equal(low.shadow_color, '#5e5e5e');
      assert.equal(getShownHillshadeColors(Object.assign(settings, {high_relief: 1})).shadow_color, '#5e5e5e');
    })

    it('a typed base color is flat ground\'s under the current light, and changes with the light', async function () {
      var settings = typeColor(Object.assign(getDefaultHillshadeSettings(), {altitude: 20}), 'base_color', '#c8b8a0');
      assert.equal(getShownHillshadeColors(settings).base_color, '#c8b8a0');
      assert.equal(getHillshadeCommand(settings, 1.5), '-hillshade base-color=#c8b8a0 altitude=20');
      assert.equal((await getDerivation(getHillshadeCommand(settings, 1.5))).base_color, '#c8b8a0');
      settings.altitude = 45;
      var shown = getShownHillshadeColors(settings).base_color;
      assert(lightness(shown) > lightness('#c8b8a0'));
      assert.equal(getHillshadeCommand(settings, 1.5), '-hillshade base-color=' + shown);
    })

    it('a typed shadow color stays as typed when high-relief= changes', function () {
      var settings = typeColor(Object.assign(getDefaultHillshadeSettings(), {high_relief: 1}), 'shadow_color', '#403020');
      assert.equal(getShownHillshadeColors(settings).shadow_color, '#403020');
      assert.equal(getHillshadeCommand(settings, 1.5), '-hillshade base-color=#d7d7d7 shadow-color=#403020 high-relief=1');
      settings.high_relief = 0.5;
      assert.equal(getShownHillshadeColors(settings).shadow_color, '#403020');
      typeColor(settings, 'shadow_color', null);
      assert.strictEqual(settings.shadow_color, null);
      assert.equal(getShownHillshadeColors(settings).shadow_color, '#5e5e5e');
    })

    it('a color the ramp can\'t give shows as the nearest it can', function () {
      var settings = typeColor(Object.assign(getDefaultHillshadeSettings(), {altitude: 15, high_relief: 0}),
        'shadow_color', '#403020');
      typeColor(settings, 'base_color', '#c8b8a0');
      assert(lightness(getShownHillshadeColors(settings).base_color) < lightness('#c8b8a0'));
    })
  })

  it('Sea areas writes sea=', async function () {
    assert.equal(command({sea: 'flatten', smoothing: 1, high_relief: 0.3}),
      '-hillshade opaque smoothing=1 sea=flatten high-relief=0.3');
    assert.equal(command({sea: 'remove'}), '-hillshade opaque sea=remove');
    assert.equal(command({sea: 'shade'}), '-hillshade opaque');
    assert.equal((await getDerivation(command({sea: 'remove'}))).sea, 'remove');
  })

  it('the panel\'s flattened terrain is the command\'s', function () {
    var dataset = makeDem();
    var lyr = dataset.layers[0];
    var samples = lyr.raster.grid.samples;
    for (var i = 0; i < 30; i++) samples[i] = -50 + i;
    var plain = internal.readHillshadeTerrain(lyr, dataset, {});
    var flattened = internal.flattenHillshadeSea(plain);
    var expected = internal.readHillshadeTerrain(lyr, dataset, {sea: 'flatten'});
    assert.deepEqual(Array.from(flattened.grid.elev), Array.from(expected.grid.elev));
    assert.deepEqual(Array.from(flattened.grid.sea), Array.from(expected.grid.sea));
    assert(internal.hillshadeTerrainHasSea(plain));
    assert.equal(plain.grid.elev[0], -50); // the plain terrain is left alone
  })

  it('the command runs', async function () {
    var settings = Object.assign(getDefaultHillshadeSettings(), {base_color: '#e0d6c4',
      azimuth: 400, exaggeration: 0.5, texture: 0.3});
    Object.assign(settings, getHillshadeColorChange(settings, 'shadow_color', '#403830'));
    var d = await getDerivation(getHillshadeCommand(settings, 1.5));
    assert.strictEqual(d.opaque, true);
    assert.equal(d.base_color, '#e0d6c4');
    assert.equal(d.shadow_color, '#403830');
    assert.equal(d.azimuth, 40);
  })

  it('reads a saved style\'s settings, keeping only values the panel could give', function () {
    var saved = Object.assign(getDefaultHillshadeSettings(), {
      azimuth: 200, altitude: 95, shadows: 2, lighting: 'soft', smoothing: 2, sea: 'flatten',
      base_color: '#E0D6C4', shadow_color: null, highlight_color: '#fff',
      typed_colors: {base_color: {hex: '#e0d6c5', key: 'k'}, shadow_color: {hex: 'x', key: 'k'}}
    });
    var s = readSavedHillshadeSettings(saved);
    assert.equal(s.azimuth, 200);
    assert.equal(s.altitude, 80);
    assert.equal(s.shadows, 2);
    assert.equal(s.lighting, 'soft');
    assert.equal(s.smoothing, 2);
    assert.equal(s.sea, 'flatten');
    assert.equal(s.base_color, '#e0d6c4');
    assert.equal(s.highlight_color, null);
    assert.deepEqual(s.typed_colors, {base_color: {hex: '#e0d6c5', key: 'k'}});
    s = readSavedHillshadeSettings({lighting: 'soft -run "x"', smoothing: '2', azimuth: '200', base_color: null,
      exaggeration: Infinity});
    assert.deepEqual(s, getDefaultHillshadeSettings());
    assert.match(command(readSavedHillshadeSettings(saved)), new RegExp('^-hillshade base-color=#[0-9a-f]{6} ' +
      'azimuth=200 altitude=80 lighting=soft smoothing=2 sea=flatten shadows=2$'));
  })

  it('restores portable trial smoothing styles with the flag, or their numbered levels without it', async function () {
    for (var [name, level] of [['6-ridge', 6], ['7-ridge', 7], ['7-wide', 7], ['7-select', 7]]) {
      var saved = {smoothing: name};
      var trial = readSavedHillshadeSettings(saved, true);
      assert.strictEqual(trial.smoothing, saved.smoothing);
      assert.strictEqual(command(trial, true), '-hillshade opaque smoothing=' + saved.smoothing + ' +');
      assert.strictEqual((await getDerivation(command(trial))).smoothing, name);
      assert.strictEqual(readSavedHillshadeSettings(saved).smoothing, level);
      assert.strictEqual(readSavedHillshadeSettings({smoothing: level}, true).smoothing, level);
    }
    assert.strictEqual(readSavedHillshadeSettings({smoothing: '5-ridge'}, true).smoothing, 0);
    assert.strictEqual(readSavedHillshadeSettings({smoothing: '7-select +'}, true).smoothing, 0);
  })

  describe('blending as the hillshade is made', function () {
    function blend(changes, targetId) {
      return {
        state: Object.assign({settings: getDefaultBlendSettings(), output: null, clip: false,
          keepHillshade: false}, changes),
        targetId: targetId || 'tint',
        hillshadeName: 'hillshade'
      };
    }

    it('names the hillshade and blends it with the target, without the panel\'s colors', function () {
      var settings = Object.assign(getDefaultHillshadeSettings(), {azimuth: 200});
      Object.assign(settings, getHillshadeColorChange(settings, 'shadow_color', '#403830'));
      assert.equal(getHillshadeBlendCommand(settings, 1.5, true, blend()),
        '-hillshade opaque azimuth=200 + name=hillshade -blend source=hillshade target=tint');
      assert.equal(getHillshadeBlendCommand(settings, 1.5, false, blend({keepHillshade: true})),
        '-hillshade opaque azimuth=200 name=hillshade -blend source=hillshade target=tint keep-source');
    })

    it('writes the blend settings and a polygon layer\'s output', function () {
      var s = Object.assign(getDefaultBlendSettings(), {shadow_strength: 1.5});
      assert.equal(getHillshadeBlendCommand(getDefaultHillshadeSettings(), 1.5, true,
        blend({settings: s, output: 'overlay', clip: true}, 'box')),
        '-hillshade opaque + name=hillshade -blend source=hillshade target=box overlay clip strength=1.5,1');
    })

    it('the command runs', async function () {
      var job = new internal.Job(new internal.Catalog().addDataset(makeDem()));
      var cmd = '-rectangle name=box + -target dem ' + getHillshadeBlendCommand(getDefaultHillshadeSettings(), 1.5, true,
        blend({output: 'image'}, 'box'));
      await internal.runParsedCommands(internal.parseCommands(cmd), job);
      var names = job.catalog.getLayers().map(function(o) { return o.layer.name; });
      assert(!names.includes('hillshade'));
      assert(job.catalog.getLayers().find(function(o) { return o.layer.name == 'box'; }).layer.raster);
    })

    it('blends a tinted elevation layer with its own hillshade', async function () {
      var settings = getDefaultHillshadeSettings();
      var replace = getHillshadeBlendCommand(settings, 1.5, false, Object.assign(blend({}, 'dem'), {self: true}));
      var keep = getHillshadeBlendCommand(settings, 1.5, true, Object.assign(blend({}, 'dem'), {self: true}));
      assert.equal(replace, '-hillshade opaque + name=hillshade -blend source=hillshade target=dem');
      assert.equal(keep, '-hillshade opaque + name=hillshade -blend source=hillshade target=dem + -drop target=hillshade');
      assert.equal(getHillshadeBlendCommand(settings, 1.5, true,
        Object.assign(blend({keepHillshade: true}, 'dem'), {self: true})),
        '-hillshade opaque + name=hillshade -blend source=hillshade target=dem +');
      assert.deepEqual(await runOnTintedDem(replace), ['dem']);
      assert.deepEqual(await runOnTintedDem(keep), ['dem', 'blend']);
    })

    async function runOnTintedDem(cmd) {
      var job = new internal.Job(new internal.Catalog().addDataset(makeDem()));
      await internal.runParsedCommands(internal.parseCommands('-classify band1 colors=Greens classes=3 ' + cmd), job);
      return job.catalog.getLayers().map(function(o) { return o.layer.name; });
    }

    it('a name for the hillshade that no layer has', function () {
      assert.equal(getUnusedLayerName(['dem'], 'hillshade'), 'hillshade');
      assert.equal(getUnusedLayerName(['dem', 'hillshade', 'hillshade2'], 'hillshade'), 'hillshade3');
    })
  })
});
