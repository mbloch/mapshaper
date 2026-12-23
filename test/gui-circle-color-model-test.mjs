import api from '../mapshaper.js';
import assert from 'assert';
import {
  getCircleColorEdits, getUnboundColor, startCircleColors, touchCircleColors
} from '../src/gui/gui-circle-color-model.mjs';
import {
  formatSchemeCommand, getAppliedScheme, getCategoryFields, getDefaultSchemeOfType, getLayerScheme,
  getNumericFields, getSchemeColors, getSchemeMethods, setLayerScheme, setSchemeContinuous
} from '../src/gui/gui-color-scheme-model.mjs';

function pointLayer(records) {
  return {
    geometry_type: 'point',
    shapes: records.map(function(rec, i) { return [[i, i]]; }),
    data: new api.internal.DataTable(records)
  };
}

async function run(records, cmd) {
  var features = records.map(function(rec, i) {
    return {type: 'Feature', properties: rec, geometry: {type: 'Point', coordinates: [i, i]}};
  });
  var out = await api.applyCommands('-i in.json ' + cmd + ' -o out.json',
    {'in.json': JSON.stringify({type: 'FeatureCollection', features: features})});
  return JSON.parse(out['out.json']).features.map(function(feat) { return feat.properties; });
}

function getCommand(scheme, edits) {
  var cmd = formatSchemeCommand(scheme, getSchemeColors(scheme),
    {saveAs: scheme.applyTo == 'stroke' ? 'stroke' : null});
  return cmd + (edits.length > 0 ? ' -style ' + edits.join(' ') : '');
}

// Properties that are unset are the same as ones that aren't there
function clean(records) {
  return records.map(function(rec) {
    var o = {};
    Object.keys(rec).sort().forEach(function(key) {
      if (rec[key] !== '' && rec[key] !== null && rec[key] !== undefined) o[key] = rec[key];
    });
    return o;
  });
}

// Applies a scheme to each of @targets in turn, as in one session of the panel
async function runSession(records, baseScheme, targets) {
  var lyr = pointLayer(records);
  var state = startCircleColors(lyr, baseScheme);
  var current = records;
  var cmd, scheme;
  for (var target of targets) {
    scheme = Object.assign(getDefaultSchemeOfType('sequential', lyr), {applyTo: target});
    state = touchCircleColors(state, target);
    cmd = getCommand(scheme, getCircleColorEdits(state, target));
    current = await run(current, cmd);
  }
  return {records: current, cmd: cmd, scheme: Object.assign(scheme, {constants: state.constants})};
}

function getValues(records, field) {
  return records.map(function(rec) { return rec[field]; });
}

describe('gui-circle-color-model.mjs', function () {
  var plain = [{pop: 1}, {pop: 5}, {pop: 9}, {pop: 20}, {pop: 31}];
  function styled(style) {
    return plain.map(function(rec) { return Object.assign({}, rec, style); });
  }

  it('plain points become circles with a white outline', async function () {
    var o = await runSession(plain, null, ['fill']);
    assert.equal(new Set(getValues(o.records, 'fill')).size, 5);
    assert.deepEqual(o.records.map(function(rec) { return [rec.r, rec.stroke, rec['stroke-width']]; })[0],
      [5, '#ffffff', 0.5]);
  });

  it('a scheme on the fill leaves the other properties of circles alone', function () {
    var state = startCircleColors(pointLayer(styled({r: 4, fill: 'red', stroke: 'blue', 'stroke-width': 3})), null);
    assert.deepEqual(getCircleColorEdits(touchCircleColors(state, 'fill'), 'fill'), []);
    assert.deepEqual(getCircleColorEdits(touchCircleColors(state, 'both'), 'both'), ['stroke=fill']);
  });

  it('a scheme on the stroke gives it a width', async function () {
    var o = await runSession(styled({r: 4, fill: '#ff0000'}), null, ['stroke']);
    assert.equal(new Set(getValues(o.records, 'stroke')).size, 5);
    assert.deepEqual(getValues(o.records, 'fill'), new Array(5).fill('#ff0000'));
    assert.deepEqual(getValues(o.records, 'stroke-width'), new Array(5).fill(1));
  });

  describe('the last command of a session does the whole edit', function () {
    var layers = {
      'plain points': plain,
      'circles with a fill': styled({r: 4, fill: '#ff0000'}),
      'circles with a fill and stroke': styled({r: 4, fill: '#ff0000', stroke: '#00ff00', 'stroke-width': 2}),
      'circles with a stroke': styled({r: 4, stroke: '#00ff00', 'stroke-width': 2}),
      'circles of several colors': styled({r: 4, 'stroke-width': 2}).map(function(rec, i) {
        return Object.assign(rec, {fill: i % 2 ? '#ff0000' : '#0000ff', stroke: i % 2 ? '#000000' : '#ffff00'});
      })
    };
    var sessions = [
      ['fill', 'stroke'], ['stroke', 'fill'], ['both', 'fill'], ['both', 'stroke'],
      ['fill', 'both'], ['both', 'stroke', 'fill'], ['fill', 'stroke', 'both']
    ];
    Object.keys(layers).forEach(function(name) {
      sessions.forEach(function(targets) {
        it(name + ': ' + targets.join(', '), async function () {
          var o = await runSession(layers[name], null, targets);
          assert.deepEqual(clean(await run(layers[name], o.cmd)), clean(o.records));
        });
      });
    });
  });

  it('a later session puts back the color from before the scheme', async function () {
    var first = await runSession(styled({r: 4, fill: '#ff0000', stroke: '#00ff00', 'stroke-width': 2}), null, ['both']);
    var second = await runSession(first.records, first.scheme, ['stroke']);
    assert.deepEqual(getValues(second.records, 'fill'), new Array(5).fill('#ff0000'));
    assert.equal(new Set(getValues(second.records, 'stroke')).size, 5);
  });

  it('a color changed between sessions is kept', async function () {
    var first = await runSession(styled({r: 4, fill: '#ff0000', stroke: '#00ff00', 'stroke-width': 2}), null, ['fill']);
    var edited = first.records.map(function(rec) { return Object.assign({}, rec, {stroke: '#000000'}); });
    var second = await runSession(edited, first.scheme, ['fill']);
    assert.deepEqual(getValues(second.records, 'stroke'), new Array(5).fill('#000000'));
    assert.equal(second.scheme.constants.stroke, '#000000');
    assert.equal(second.scheme.constants.fill, '#ff0000');
  });

  it('getUnboundColor()', function () {
    assert.equal(getUnboundColor({constants: {fill: 'red', stroke: ''}}, 'fill'), 'red');
    assert.equal(getUnboundColor({constants: {fill: 'red', stroke: ''}}, 'stroke'), '');
    // a circle with no fill could not be seen
    assert.equal(getUnboundColor({constants: {fill: '', stroke: ''}}, 'fill'), '#333333');
    assert.equal(getUnboundColor({}, 'stroke'), '#ffffff');
  });
});

describe('color schemes on points', function () {
  it('style fields, coordinates and ids are not colored by default', function () {
    var lyr = pointLayer([{id: 1, lon: 3, pop: 4, r: 2, 'stroke-width': 1, stroke: 'red', kind: 'a'}]);
    assert.deepEqual(getNumericFields(lyr), ['id', 'lon', 'pop']);
    assert.deepEqual(getCategoryFields(lyr), ['id', 'lon', 'pop', 'kind']);
    assert.equal(getDefaultSchemeOfType('sequential', lyr).field, 'pop');
    assert.equal(getDefaultSchemeOfType('diverging', lyr).field, 'pop');
  });

  it('defaults to the field that sizes the circles', function () {
    var lyr = pointLayer([{pop: 3, area: 100, r: 5}, {pop: 7, area: 400, r: 10}]);
    assert.equal(getDefaultSchemeOfType('sequential', lyr).field, 'area');
  });

  it('there is no non-adjacent method', function () {
    var lyr = pointLayer([{kind: 'a'}]);
    var names = getSchemeMethods(getDefaultSchemeOfType('categorical', lyr), lyr).map(function(o) { return o.name; });
    assert.deepEqual(names, ['categorical']);
  });

  it('a scheme on both colors is still on one when the other is changed', function () {
    var lyr = pointLayer([{pop: 1, fill: '#000000', stroke: '#000000'}, {pop: 2, fill: '#ffffff', stroke: '#ffffff'}]);
    var scheme = Object.assign(getDefaultSchemeOfType('sequential', lyr), {applyTo: 'both', colors: ['#000000', '#ffffff']});
    setLayerScheme(lyr, scheme);
    assert.strictEqual(getLayerScheme(lyr), scheme);
    lyr.data.getRecords()[0].fill = 'red';
    assert.equal(getLayerScheme(lyr).applyTo, 'stroke');
    // undo
    lyr.data.getRecords()[0].fill = '#000000';
    assert.strictEqual(getLayerScheme(lyr), scheme);
    lyr.data.getRecords().forEach(function(rec) { rec.fill = rec.stroke = 'red'; });
    assert.equal(getLayerScheme(lyr), null);
  });

  it('continuous colors on a stroke are kept when the features are sorted', function () {
    var lyr = pointLayer([{pop: 1, stroke: '#111111'}, {pop: 2, stroke: '#222222'}, {pop: 3, stroke: '#333333'}]);
    var scheme = Object.assign(setSchemeContinuous(getDefaultSchemeOfType('sequential', lyr), true), {applyTo: 'stroke'});
    setLayerScheme(lyr, getAppliedScheme(scheme, getSchemeColors(scheme), lyr));
    assert(getLayerScheme(lyr));
    lyr.data.getRecords().reverse();
    assert(getLayerScheme(lyr));
    lyr.data.getRecords()[0].stroke = 'red';
    assert.equal(getLayerScheme(lyr), null);
  });
});
