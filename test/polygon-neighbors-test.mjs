import assert from 'assert';
import api from '../mapshaper.js';

// unit square with its lower left corner at x, y
function ring(x, y) {
  return [[x, y], [x, y + 1], [x + 1, y + 1], [x + 1, y], [x, y]];
}

function feature(name, coordinates, type) {
  return {
    type: 'Feature',
    properties: {name},
    geometry: coordinates ? {type: type || 'Polygon', coordinates} : null
  };
}

async function run(features, cmd) {
  // convert to JSON, because mapshaper may modify an input object
  var input = JSON.stringify({type: 'FeatureCollection', features});
  var out = await api.applyCommands('-i in.json ' + cmd + ' -o out.json format=json', {'in.json': input});
  return JSON.parse(out['out.json']);
}

async function getValues(features, exp) {
  var records = await run(features, `-each 'val = ${exp}'`);
  return records.map(d => d.val);
}

describe('this.neighbors', function () {
  //  c d
  //  a b    e
  var grid = [
    feature('a', [ring(1, 1)]),
    feature('b', [ring(2, 1)]),
    feature('c', [ring(1, 2)]),
    feature('d', [ring(2, 2)]),
    feature('e', [ring(6, 1)])
  ];

  it('contains ids of polygons that share an edge, but not a corner', async function () {
    var ids = await getValues(grid, 'this.neighbors.sort()');
    assert.deepEqual(ids, [[1, 2], [0, 3], [0, 3], [1, 2], []]);
  });

  it('can be used to look up neighbors\' data', async function () {
    var names = await getValues(grid,
      'this.neighbors.map(id => this.layer.data[id].name).sort().join(",")');
    assert.deepEqual(names, ['b,c', 'a,d', 'a,d', 'b,c', '']);
  });

  it('works in -filter expressions', async function () {
    var records = await run(grid, "-filter 'this.neighbors.length == 0'");
    assert.deepEqual(records, [{name: 'e'}]);
  });

  it('is an empty array if there is no geometry', async function () {
    var ids = await getValues([grid[0], feature('x', null), grid[1]], 'this.neighbors');
    assert.deepEqual(ids, [[2], [], [0]]);
  });

  it('does not include the feature itself, if its parts share an edge', async function () {
    var ids = await getValues([
      feature('ab', [[ring(1, 1)], [ring(2, 1)]], 'MultiPolygon'),
      feature('c', [ring(3, 1)])
    ], 'this.neighbors');
    assert.deepEqual(ids, [[1], [0]]);
  });

  it('includes a polygon that fills a hole', async function () {
    var ids = await getValues([
      feature('outer', [[[0, 0], [0, 5], [5, 5], [5, 0], [0, 0]], ring(2, 2).reverse()]),
      feature('inner', [ring(2, 2)])
    ], 'this.neighbors');
    assert.deepEqual(ids, [[1], [0]]);
  });
});

describe('this.holeCount', function () {
  var outer = [[0, 0], [0, 5], [5, 5], [5, 0], [0, 0]];
  var hole1 = ring(1, 1).reverse();
  var hole2 = ring(3, 3).reverse();

  it('counts holes but not other parts', async function () {
    var counts = await getValues([
      feature('no holes', [outer]),
      feature('two holes', [outer, hole1, hole2]),
      feature('hole and island', [[outer, hole1], [ring(8, 8)]], 'MultiPolygon'),
      feature('null', null)
    ], 'this.holeCount');
    assert.deepEqual(counts, [0, 2, 1, 0]);
  });

  it('counts holes that are filled by another polygon', async function () {
    var counts = await getValues([
      feature('outer', [outer, hole1]),
      feature('inner', [ring(1, 1)])
    ], 'this.holeCount');
    assert.deepEqual(counts, [1, 0]);
  });
});

describe('-classify non-adjacent', function () {
  it('accepts features without geometry', async function () {
    var records = await run([
      feature('a', [ring(1, 1)]),
      feature('b', [ring(2, 1)]),
      feature('x', null)
    ], '-classify non-adjacent values=1,2,3,4 save-as=group');
    assert.equal(records.length, 3);
    assert.notEqual(records[0].group, records[1].group);
  });
});
