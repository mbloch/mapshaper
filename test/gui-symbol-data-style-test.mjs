import api from '../mapshaper.js';
import assert from 'assert';
import {
  getDefaultApplyTo, getSymbolKind, symbolsCanFollowData
} from '../src/gui/gui-symbol-fields.mjs';
import {
  getDataSymbolEditCommand, symbolsHaveDataStyles
} from '../src/gui/gui-symbol-restyle.mjs';
import {
  formatSizeScaleCommand, getDefaultSizeScale, getLayerSizeScale, setSizeRadius
} from '../src/gui/gui-size-scale-model.mjs';
import {
  getColorSaveField, getSymbolColorCommand, startCircleColors, touchCircleColors
} from '../src/gui/gui-circle-color-model.mjs';
import {
  formatSchemeCommand, getAppliedScheme, getDefaultSchemeOfType, getLayerScheme, getSchemeColors,
  setLayerScheme
} from '../src/gui/gui-color-scheme-model.mjs';
import { getIconBoundingRadius } from '../src/svg/svg-symbol-bounds.mjs';

function pointLayer(records) {
  return {
    geometry_type: 'point',
    shapes: records.map(function(rec, i) { return [[i, i]]; }),
    data: new api.internal.DataTable(records)
  };
}

function clone(records) {
  return JSON.parse(JSON.stringify(records));
}

async function run(records, cmd) {
  var features = records.map(function(rec, i) {
    return {type: 'Feature', properties: rec, geometry: {type: 'Point', coordinates: [i, i]}};
  });
  var out = await api.applyCommands('-i in.json ' + cmd + ' -o out.json',
    {'in.json': JSON.stringify({type: 'FeatureCollection', features: features})});
  return JSON.parse(out['out.json']).features.map(function(feat) { return clean(feat.properties); });
}

function clean(rec) {
  var o = {};
  Object.keys(rec).sort().forEach(function(key) {
    if (rec[key] !== '' && rec[key] !== null && rec[key] !== undefined) o[key] = rec[key];
  });
  return o;
}

// Applies a scheme to each of @targets in turn, as in one session of the panel
async function runColorSession(records, targets) {
  var lyr = pointLayer(clone(records));
  var state = startCircleColors(lyr, null);
  var current = records;
  var cmd, scheme;
  for (var target of targets) {
    scheme = Object.assign(getDefaultSchemeOfType('sequential', lyr), {applyTo: target});
    state = touchCircleColors(state, target);
    cmd = formatSchemeCommand(scheme, getSchemeColors(scheme), {saveAs: getColorSaveField(state, target)}) +
      ' ' + getSymbolColorCommand(state, target);
    current = await run(current, cmd);
  }
  return {records: current, cmd: cmd, scheme: scheme};
}

function byPop(records) {
  return records.slice().sort(function(a, b) { return a.pop - b.pop; });
}

var stars = [
  {pop: 100, icon: 'star', 'icon-size': 10, 'icon-fill': '#ff0000'},
  {pop: 1600, icon: 'star', 'icon-size': 10, 'icon-fill': '#ff0000'},
  {pop: 0, icon: 'star', 'icon-size': 10, 'icon-fill': '#ff0000'}
];
var mixed = [
  {pop: 100, r: 5, fill: '#ff0000'},
  {pop: 1600, icon: 'star', 'icon-size': 10, 'icon-fill': '#ff0000'},
  {pop: 400, r: 5, fill: '#ff0000'}
];

describe('styling icons by data', function () {

  it('getSymbolKind()', function () {
    assert.equal(getSymbolKind(pointLayer([{r: 1}, {}])), 'circles');
    assert.equal(getSymbolKind(pointLayer(clone(stars))), 'icons');
    assert.equal(getSymbolKind(pointLayer(clone(mixed))), 'mixed');
  });

  it('symbolsCanFollowData()', function () {
    assert(symbolsCanFollowData(pointLayer(clone(mixed))));
    assert(symbolsCanFollowData(pointLayer([{icon: 'polygon', 'icon-sides': 6}])));
    [{icon: 'curve'}, {icon: 'arrow'}, {icon: 'ring', 'icon-radii': '2,4'}, {'svg-symbol': '{}'},
      {'label-text': 'a'}, {icon: 'circle', 'label-text': '1', 'label-pos': 'c'}].forEach(function(rec) {
      assert.equal(symbolsCanFollowData(pointLayer([{r: 3}, rec])), false, JSON.stringify(rec));
    });
  });

  it('a scheme starts on the stroke of rings', function () {
    assert.equal(getDefaultApplyTo(pointLayer([{icon: 'ring'}, {icon: 'ring'}])), 'stroke');
    assert.equal(getDefaultApplyTo(pointLayer([{icon: 'ring'}, {icon: 'star'}])), 'fill');
    assert.equal(getDefaultApplyTo(pointLayer([{r: 3}])), 'fill');
  });

  describe('size', function () {
    it('icons are sized by area, larger ones first', async function () {
      var lyr = pointLayer(clone(stars));
      var scale = setSizeRadius(getDefaultSizeScale(lyr), 20);
      var out = await run(stars, formatSizeScaleCommand(scale, lyr));
      assert.deepEqual(out.map(function(d) { return [d.pop, d['icon-size']]; }), [[1600, 40], [100, 10], [0, 0]]);
      assert(out.every(function(d) { return !('r' in d) && !('fill' in d); }));
      assert.deepEqual(getLayerSizeScale(pointLayer(out)), {field: 'pop', radius: 20, value: null, negative: 'hide'});
    });

    it('circles and icons in one layer', async function () {
      var lyr = pointLayer(clone(mixed));
      var scale = setSizeRadius(getDefaultSizeScale(lyr), 20);
      var out = await run(mixed, formatSizeScaleCommand(scale, lyr));
      assert.deepEqual(out.map(function(d) { return [d.pop, d.r, d['icon-size']]; }),
        [[1600, undefined, 40], [400, 10, undefined], [100, 5, undefined]]);
      assert.equal(getLayerSizeScale(pointLayer(out)).field, 'pop');
    });
  });

  describe('color', function () {
    ['icons', 'mixed'].forEach(function(kind) {
      var records = kind == 'icons' ? stars : mixed;
      function colors(out, prop) {
        return out.map(function(d) { return d[(d.icon ? 'icon-' : '') + prop]; });
      }

      it(kind + ': fill, stroke and both', async function () {
        var fill = await runColorSession(records, ['fill']);
        var both = await runColorSession(records, ['both']);
        var stroke = await runColorSession(records, ['stroke']);
        var scale = colors(fill.records, 'fill');
        assert.equal(new Set(scale).size, 3);
        assert.deepEqual(colors(both.records, 'fill'), scale);
        assert.deepEqual(colors(both.records, 'stroke'), scale);
        assert.deepEqual(colors(stroke.records, 'stroke'), scale);
        assert.deepEqual(colors(stroke.records, 'fill'), ['#ff0000', '#ff0000', '#ff0000']);
        // nothing is left in the other kind of symbol's fields
        both.records.forEach(function(d) {
          assert.equal(('icon-fill' in d), !!d.icon);
          assert.equal(('fill' in d), !d.icon);
        });
      });

      it(kind + ': the last command of a session does all of it', async function () {
        var sessions = [['fill', 'stroke'], ['both', 'fill'], ['stroke', 'both', 'stroke']];
        for (var targets of sessions) {
          var o = await runColorSession(records, targets);
          assert.deepEqual(await run(records, o.cmd), o.records, targets.join());
        }
      });

      it(kind + ': the scheme is found in the data', async function () {
        var o = await runColorSession(records, ['both']);
        var lyr = pointLayer(o.records);
        setLayerScheme(lyr, getAppliedScheme(o.scheme, getSchemeColors(o.scheme), lyr));
        assert.equal(getLayerScheme(lyr).applyTo, 'both');
        lyr.data.getRecords().forEach(function(d) { d[d.icon ? 'icon-fill' : 'fill'] = 'none'; });
        assert.equal(getLayerScheme(lyr).applyTo, 'stroke');
      });
    });

    it('a ring keeps having no fill', async function () {
      var rings = [1, 2].map(function(n) { return {pop: n, icon: 'ring', 'icon-stroke': '#ff0000'}; });
      var o = await runColorSession(rings, ['fill', 'stroke']);
      assert.deepEqual(o.records.map(function(d) { return d['icon-fill']; }), ['none', 'none']);
    });
  });

  describe('restyling', function () {
    var ids = [0, 1, 2];

    it('hand-made styles are left to -symbols', function () {
      assert.equal(symbolsHaveDataStyles(mixed, ids, 2), false);
      assert.equal(symbolsHaveDataStyles(mixed, ids, 5), true);
      assert.equal(symbolsHaveDataStyles([{icon: 'star', 'icon-size': 0}], [0], 1), true);
      assert.equal(symbolsHaveDataStyles([{r: 0}], [0], 1), true);
    });

    it('an edit sets one property', async function () {
      assert.equal(getDataSymbolEditCommand(stars, ids, {fill: ''}), '-style icon-fill=none');
      assert.equal(getDataSymbolEditCommand(stars, [1], {size: 8}), '-style icon-size=8 ids=1');
      assert.equal(getDataSymbolEditCommand([{r: 0}, {r: 4}], [0, 1], {size: 8}), '-style r=4');
      assert.equal(getDataSymbolEditCommand([{r: 1}], [0], {rotation: 8}), '');
      var out = await run(mixed, getDataSymbolEditCommand(mixed, ids, {stroke: '#00ff00'}));
      assert.deepEqual(out.map(function(d) { return d.stroke || d['icon-stroke']; }), ['#00ff00', '#00ff00', '#00ff00']);
    });

    it('opacity', async function () {
      var out = await run(mixed, getDataSymbolEditCommand(mixed, ids, {opacity: 0.5}));
      assert.deepEqual(out.map(function(d) { return [d.opacity, d['icon-opacity']]; }),
        [[0.5, undefined], [undefined, 0.5], [0.5, undefined]]);
      out = await run(out, getDataSymbolEditCommand(out, ids, {shape: 'square'}));
      assert.deepEqual(out.map(function(d) { return [d.opacity, d['icon-opacity']]; }),
        [[undefined, 0.5], [undefined, 0.5], [undefined, 0.5]]);
    });

    it('a shape change keeps sizes and colors, and the scale and scheme', async function () {
      var records = [
        {pop: 400, r: 10, fill: '#111111', stroke: '#ffffff', 'stroke-width': 2},
        {pop: 100, r: 5, fill: '#222222', stroke: '#ffffff', 'stroke-width': 2},
        {pop: 0, r: 0, fill: '#111111', stroke: '#ffffff', 'stroke-width': 2}
      ];
      var out = await run(records, getDataSymbolEditCommand(records, ids, {shape: 'triangle'}));
      assert.deepEqual(out[0], {pop: 400, icon: 'polygon', 'icon-sides': 3, 'icon-size': 20,
        'icon-fill': '#111111', 'icon-stroke': '#ffffff', 'icon-stroke-width': 2});
      assert.equal(out[2]['icon-size'], 0);
      assert.equal(getLayerSizeScale(pointLayer(clone(out))).field, 'pop');

      // a ring's color is its stroke
      var rings = await run(out, getDataSymbolEditCommand(out, ids, {shape: 'ring'}));
      assert.deepEqual(rings[0], {pop: 400, icon: 'ring', 'icon-size': 20, 'icon-stroke': '#111111'});
      assert.equal(rings[1]['icon-stroke'], '#222222');
      var lyr = pointLayer(rings);
      setLayerScheme(lyr, Object.assign(getDefaultSchemeOfType('sequential', lyr),
        {applyTo: 'fill', colors: ['#111111', '#222222']}));
      assert.equal(getLayerScheme(lyr).applyTo, 'stroke');

      var circles = await run(rings, getDataSymbolEditCommand(rings, ids, {shape: 'circle'}));
      assert.deepEqual(circles[1], {pop: 100, icon: 'circle', 'icon-size': 10,
        'icon-fill': '#222222', 'icon-stroke': 'none'});
    });
  });

  describe('icon-size=0', function () {
    async function getSvg(props) {
      var out = await api.applyCommands('-i in.json -style ' + props + ' -o out.svg',
        {'in.json': JSON.stringify({type: 'Point', coordinates: [0, 0]})});
      return String(out['out.svg']);
    }

    it('draws nothing', async function () {
      for (var icon of ['circle', 'square', 'star', 'ring', 'polygon icon-sides=3']) {
        assert(!/<(circle|rect|path|polygon)/.test(await getSvg('icon=' + icon + ' icon-size=0')), icon);
        assert(/<(circle|rect|path|polygon)/.test(await getSvg('icon=' + icon)), icon);
      }
      assert.equal(getIconBoundingRadius({icon: 'star', 'icon-size': 0}), 0);
    });

    it('icon-opacity=0 is not taken as unset', async function () {
      for (var icon of ['circle', 'square', 'star', 'ring', 'polygon icon-sides=3']) {
        assert(/ opacity="0"/.test(await getSvg('icon=' + icon + ' icon-opacity=0')), icon);
      }
    });

    it('the smallest circles and rings are still drawn', async function () {
      assert(/r="0.25"/.test(await getSvg('icon=circle icon-size=1')));
      assert(/r="0.25"/.test(await getSvg('icon=ring icon-size=1')));
      assert(/r="4.5"/.test(await getSvg('icon=circle icon-size=10')));
    });
  });
});
