import assert from 'assert';
import api from '../mapshaper.js';

// Coordinates are outside the lat-long range, so lengths are planar
function line(name, ...parts) {
  parts = parts.map(part => part.map(p => [p[0] + 1000, p[1] + 1000]));
  return {
    type: 'Feature',
    properties: {name},
    geometry: parts.length == 1 ?
      {type: 'LineString', coordinates: parts[0]} :
      {type: 'MultiLineString', coordinates: parts}
  };
}

async function run(cmd, features) {
  var out = await api.applyCommands('-i in.json ' + cmd + ' -o out.json', {
    'in.json': {type: 'FeatureCollection', features}
  });
  return JSON.parse(out['out.json']).features || [];
}

// Returns names of features that have geometry
async function getNames(cmd, features) {
  return (await run(cmd, features)).filter(f => f.geometry).map(f => f.properties.name);
}

describe('-filter-islands with lines (issue #373)', function() {
  var main = line('main', [[0, 0], [50, 0], [100, 0]]);
  var connector = line('connector', [[50, 0], [50, 2]]); // meets main at a vertex
  var parallel = line('parallel', [[0, 2], [50, 2], [100, 2]]);
  var side = line('side', [[100, 0], [101, 0]]);
  // connected to each other, total length: 12
  var a = line('a', [[0, 20], [4, 20]]);
  var b = line('b', [[8, 20], [4, 20]]);
  var c = line('c', [[4, 20], [4, 24]]);
  var single = line('single', [[50, 30], [51, 30]]);
  var network = [main, a, connector, single, b, parallel, side, c];

  it('short lines are kept if they are connected to a larger group', async function() {
    assert.deepEqual(await getNames('-filter-islands min-length=20', network),
      ['main', 'connector', 'parallel', 'side']);
  })

  it('threshold applies to the combined length of a group', async function() {
    assert.deepEqual(await getNames('-filter-islands min-length=12', network),
      ['main', 'a', 'connector', 'b', 'parallel', 'side', 'c']);
    assert.deepEqual(await getNames('-filter-islands min-length=12.1', network),
      ['main', 'connector', 'parallel', 'side']);
    assert.equal((await getNames('-filter-islands min-length=1', network)).length, 8);
    assert.equal((await getNames('-filter-islands min-length=1000', network)).length, 0);
  })

  it('removed features have null geometry, unless remove-empty is used', async function() {
    var out = await run('-filter-islands min-length=20', network);
    assert.equal(out.length, 8);
    assert.equal(out[1].geometry, null);
    assert.deepEqual(out[0], main);
    out = await run('-filter-islands min-length=20 remove-empty', network);
    assert.deepEqual(out, [main, connector, parallel, side]);
  })

  it('lines that cross without a shared vertex are only connected by -clean', async function() {
    var bridge = line('bridge', [[20, -2], [20, 1]]);
    assert.deepEqual(await getNames('-filter-islands min-length=20', [main, bridge]), ['main']);
    assert.deepEqual(await getNames('-clean -filter-islands min-length=20', [main, bridge]), ['main', 'bridge']);
  })

  it('two lines that cross at a shared vertex are connected', async function() {
    var crossing = line('crossing', [[50, -1], [50, 0], [50, 1]]);
    assert.deepEqual(await getNames('-filter-islands min-length=20', [main, crossing]), ['main', 'crossing']);
  })

  it('lines from other layers do not connect a group', async function() {
    var cmd = '-filter "name != \'connector\'" + name=other -filter "name == \'connector\'" target=in name=other2 ' +
      '-filter-islands target=other min-length=150 -o out.json target=other';
    var out = await api.applyCommands('-i in.json ' + cmd, {
      'in.json': {type: 'FeatureCollection', features: [main, connector, parallel]}
    });
    // main and parallel are each 100 units long
    assert(JSON.parse(out['out.json']).features.every(f => f.geometry === null));
  })

  it('parts of multi-part features are filtered separately', async function() {
    var multi = line('multi', [[0, 0], [100, 0]], [[0, 50], [1, 50]], [[0, 60], [2, 60]]);
    var out = await run('-filter-islands min-length=20', [multi]);
    assert.deepEqual(out, [line('multi', [[0, 0], [100, 0]])]);
  })

  it('keep-shapes protects the longest part of each feature', async function() {
    var multi = line('multi', [[0, 50], [1, 50]], [[0, 60], [2, 60]]);
    var out = await run('-filter-islands min-length=20 keep-shapes', [main, multi]);
    assert.deepEqual(out, [main, line('multi', [[0, 60], [2, 60]])]);
  })

  it('duplicate lines are counted once', async function() {
    var dupes = [line('d1', [[0, 0], [6, 0]]), line('d2', [[6, 0], [0, 0]])];
    assert.deepEqual(await getNames('-filter-islands min-length=7', dupes), []);
    assert.deepEqual(await getNames('-filter-islands min-length=6', dupes), ['d1', 'd2']);
  })

  it('closed loops', async function() {
    var loop = line('loop', [[0, 0], [5, 0], [5, 5], [0, 0]]);
    var spur = line('spur', [[5, 5], [9, 5]]); // touches the middle of the loop
    assert.deepEqual(await getNames('-filter-islands min-length=20', [loop, spur]), ['loop', 'spur']);
    assert.deepEqual(await getNames('-filter-islands min-length=20', [loop]), []);
  })

  it('lat-long lines are measured in meters', async function() {
    var degrees = (name, coordinates) => ({type: 'Feature', properties: {name}, geometry: {type: 'LineString', coordinates}});
    var lines = [
      degrees('long', [[10, 0], [10.01, 0]]), // ~1.1km
      degrees('short', [[11, 0], [11.008, 0]]) // ~0.9km
    ];
    assert.deepEqual(await getNames('-filter-islands min-length=1km', lines), ['long']);
    assert.deepEqual(await getNames('-filter-islands min-length=800', lines), ['long', 'short']);
  })

  it('min-length= has no effect on polygons, and min-area= has no effect on lines', async function() {
    var polygon = {type: 'Feature', properties: {name: 'poly'}, geometry: {type: 'Polygon',
      coordinates: [[[1000, 0], [1000, 1], [1001, 1], [1001, 0], [1000, 0]]]}};
    assert.deepEqual(await getNames('-filter-islands min-length=1000', [polygon]), ['poly']);
    assert.deepEqual(await getNames('-filter-islands min-area=1000', [single]), ['single']);
  })

  it('null geometry is ignored', async function() {
    var empty = {type: 'Feature', properties: {name: 'empty'}, geometry: null};
    assert.deepEqual(await run('-filter-islands min-length=20', [empty, main, empty]), [empty, main, empty]);
  })
})
