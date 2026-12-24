import api from '../mapshaper.js';
import assert from 'assert';

describe('Commands applied to empty GeoJSON files (issue #374)', function () {
  var empty = {type: 'FeatureCollection', features: []};
  var polygon = {
    type: 'Feature',
    properties: {id: 'a'},
    geometry: {type: 'Polygon', coordinates: [[[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]]]}
  };
  var point = {
    type: 'Feature',
    properties: {id: 'b'},
    geometry: {type: 'Point', coordinates: [0.5, 0.5]}
  };

  async function run(cmd, input) {
    var out = await api.applyCommands(cmd + ' -o out.json geojson-type=FeatureCollection', input);
    return JSON.parse(out['out.json']);
  }

  [
    '-dissolve highway -explode',
    '-dissolve highway',
    '-dissolve2 highway',
    '-dissolve highway no-repair',
    '-dissolve highway multipart',
    '-dissolve highway where=true',
    '-dissolve highway calc="n = count()" copy-fields=foo sum-fields=bar',
    '-explode'
  ].forEach(function(cmd) {
    it(cmd, async function() {
      assert.deepEqual((await run('-i a.json ' + cmd, {'a.json': empty})).features, []);
    });
  });

  it('-dissolve + creates a second empty layer', async function() {
    var out = await api.applyCommands('-i a.json -dissolve highway + name=b -o target=*', {'a.json': empty});
    assert.deepEqual(Object.keys(out).sort(), ['a.json', 'b.json']);
  });

  it('-dissolve <field> shows an error if features have no attribute data', async function() {
    await assert.rejects(run('-i a.json -dissolve highway', {'a.json': polygon.geometry}),
      {name: 'UserError', message: /Missing attribute data/});
  });

  it('-explode shows an error if data records have no geometry', async function() {
    await assert.rejects(run('-i a.csv -explode', {'a.csv': 'id\n1'}),
      {name: 'UserError', message: /missing geometry/});
  });

  [polygon, point].forEach(function(feature) {
    it('-erase with an empty file has no effect on a ' + feature.geometry.type, async function() {
      var input = {'a.json': feature, 'b.json': empty};
      assert.deepEqual(await run('-i a.json -erase b.json', input), await run('-i a.json', input));
    });
  });

  it('-erase with an empty file works with projected data', async function() {
    var json = await run('-i a.json -proj webmercator -erase b.json', {'a.json': polygon, 'b.json': empty});
    assert.equal(json.features.length, 1);
  });

  it('-clip with an empty file is still an error', async function() {
    await assert.rejects(run('-i a.json -clip b.json', {'a.json': polygon, 'b.json': empty}),
      /Requires a polygon clipping layer/);
  });
});
