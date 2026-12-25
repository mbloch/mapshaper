import assert from 'assert';
import api from '../mapshaper.js';
import { captureLogCallsAsync } from './helpers';

var I = api.internal;

// Two squares separated by a narrow gap, which -snap interval=0.5 closes
var squares = {
  type: 'FeatureCollection',
  features: [{
    type: 'Feature',
    properties: {id: 'x'},
    geometry: {type: 'Polygon', coordinates: [[[0, 0], [0, 10], [9.6, 10], [9.6, 0], [0, 0]]]}
  }, {
    type: 'Feature',
    properties: {id: 'y'},
    geometry: {type: 'Polygon', coordinates: [[[10, 0], [10, 10], [20, 10], [20, 0], [10, 0]]]}
  }]
};

function getInput() {
  return {'a.json': squares, 'b.json': squares, 'c.json': squares};
}

async function getOutput(cmd) {
  var out = await api.applyCommands(cmd + ' -o target=* format=geojson', getInput());
  return Object.keys(out).reduce(function(memo, name) {
    memo[name.replace('.json', '')] = JSON.parse(out[name]);
    return memo;
  }, {});
}

async function getCatalog(cmd) {
  var job = new I.Job();
  var commands = I.parseCommands(cmd);
  commands[0].options.input = getInput();
  await I.runParsedCommands(commands, job);
  return job.catalog;
}

function getLayerNames(dataset) {
  return dataset.layers.map(function(lyr) { return lyr.name; });
}

function hasGap(json) {
  return JSON.stringify(json).includes('[10,');
}

async function getMessages(cmd) {
  var capture = await captureLogCallsAsync(function() {
    return api.applyCommands(cmd + ' -o target=* format=geojson', getInput());
  });
  return capture.log.filter(function(line) {
    return /Also snapped/.test(line);
  });
}

describe('-target isolate (issue #636)', function() {
  var combined = '-i a.json b.json c.json combine-files ';

  it('-snap changes all the layers in a dataset by default', async function() {
    var out = await getOutput(combined + '-snap interval=0.5 target=a');
    assert.deepEqual([out.a, out.b, out.c].map(hasGap), [false, false, false]);
  });

  it('-snap only changes an isolated layer', async function() {
    var out = await getOutput(combined + '-target a isolate -snap interval=0.5');
    assert.deepEqual([out.a, out.b, out.c].map(hasGap), [false, true, true]);
  });

  it('other layers can be changed without affecting an isolated layer', async function() {
    var out = await getOutput(combined + '-target a isolate -snap interval=0.5 target=b');
    assert.deepEqual([out.a, out.b, out.c].map(hasGap), [true, false, false]);
  });

  it('works with a layer created using +', async function() {
    var out = await getOutput('-i a.json -filter true + name=copy -target copy isolate ' +
      '-affine shift=0,0 -snap interval=0.5');
    assert.deepEqual([out.a, out.copy].map(hasGap), [true, false]);
  });

  it('applies to the current target if no layer is given', async function() {
    var catalog = await getCatalog(combined + '-target b -target isolate');
    assert.deepEqual(catalog.getDatasets().map(getLayerNames), [['a', 'c'], ['b']]);
  });

  it('targeted layers from one dataset stay together', async function() {
    var catalog = await getCatalog(combined + '-target a,b isolate');
    var targets = catalog.getDefaultTargets();
    assert.deepEqual(catalog.getDatasets().map(getLayerNames), [['a', 'b'], ['c']]);
    assert.equal(targets.length, 1);
    assert.deepEqual(getLayerNames(targets[0]), ['a', 'b']);
    assert.equal(targets[0].dataset, catalog.getDatasets()[0]);
  });

  it('has no effect if all the layers are targeted', async function() {
    var catalog = await getCatalog(combined + '-target * isolate');
    assert.deepEqual(catalog.getDatasets().map(getLayerNames), [['a', 'b', 'c']]);
  });

  it('datasets have separate ids', async function() {
    var catalog = await getCatalog(combined + '-target a isolate');
    var datasets = catalog.getDatasets();
    assert.equal(datasets.length, 2);
    assert.notEqual(datasets[0].id, datasets[1].id);
  });

  it('an isolated layer stays in its map frame', async function() {
    var catalog = await getCatalog(combined + '-frame target=* name=f1 width=100 -target a isolate');
    var frame = I.getFrameByName(catalog, 'f1');
    var a = catalog.findLayer(function(lyr) { return lyr.name == 'a'; });
    assert.equal(I.getFrameForDataset(catalog, a.dataset).layer, frame.layer);
    assert.deepEqual(getLayerNames(a.dataset), ['a']);
  });

  it('layers are not regrouped when they are moved into a frame', async function() {
    var catalog = await getCatalog(combined + '-target a isolate ' +
      '-frame target=a,b,c name=f1 width=100');
    var a = catalog.findLayer(function(lyr) { return lyr.name == 'a'; });
    var b = catalog.findLayer(function(lyr) { return lyr.name == 'b'; });
    assert.equal(I.getFrameForDataset(catalog, a.dataset).layer.name, 'f1');
    assert.equal(I.getFrameForDataset(catalog, b.dataset).layer.name, 'f1');
    assert.deepEqual(getLayerNames(a.dataset), ['a']);
    assert.deepEqual(getLayerNames(b.dataset), ['b', 'c']);
  });

  it('a map frame cannot be isolated from its furniture', async function() {
    await assert.rejects(getCatalog(combined +
      '-frame target=* name=f1 width=100 -scalebar 1 -target f1 isolate'), /cannot be isolated/);
  });

  describe('messages about snapped layers', function() {
    it('-snap', async function() {
      assert.deepEqual(await getMessages(combined + '-snap interval=0.5 target=a'),
        ['[snap] Also snapped non-target layers from the same dataset: b, c']);
      assert.equal((await getMessages(combined + '-snap precision=1 target=a')).length, 1);
    });

    it('no message if nothing else changes', async function() {
      assert.deepEqual(await getMessages(combined + '-snap interval=0.01 target=a'), []);
      assert.deepEqual(await getMessages(combined + '-snap interval=0.5 target=*'), []);
      assert.deepEqual(await getMessages(combined + '-target a isolate -snap interval=0.5'), []);
    });

    it('-clean, -dissolve and -mosaic, only if snap-interval= is used', async function() {
      for (var name of ['clean', 'dissolve id', 'mosaic']) {
        assert.equal((await getMessages(combined + '-' + name + ' snap-interval=0.5 target=a')).length, 1, name);
        assert.deepEqual(await getMessages(combined + '-' + name + ' target=a'), [], name);
      }
    });
  });
});
