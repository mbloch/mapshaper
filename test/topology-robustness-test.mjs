import api from '../mapshaper.js';
import assert from 'assert';

var internal = api.internal;

function polygon(ring) {
  return {type: 'Polygon', coordinates: [ring]};
}

function collection(...geometries) {
  return {type: 'GeometryCollection', geometries: geometries};
}

function buildTopology(...rings) {
  var dataset = {
    info: {},
    arcs: new internal.ArcCollection(rings),
    layers: [{
      geometry_type: 'polygon',
      shapes: rings.map((ring, i) => [[i]])
    }]
  };
  internal.buildTopology(dataset);
  return dataset;
}

async function run(input, cmd) {
  var out = await api.applyCommands(`-i in.json ${cmd} -o out.json`, {'in.json': input});
  return JSON.parse(out['out.json']);
}

describe('buildTopology() robustness', function () {
  var square = [[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]];

  describe('coordinates of -0', function () {
    it('a border is shared if one side uses -0', function () {
      var dataset = buildTopology(square, [[-0, 0], [-1, 0], [-1, 1], [-0, 1], [-0, 0]]);
      assert.deepEqual(dataset.layers[0].shapes, [[[0, 1]], [[2, ~0]]]);
    });

    it('a ring can be closed with -0', function () {
      var dataset = buildTopology([[0, 0], [0, 1], [1, 1], [1, 0], [-0, 0]],
        [[0, 0], [-1, 0], [-1, 1], [0, 1], [0, 0]]);
      assert.deepEqual(dataset.layers[0].shapes, [[[0, 1]], [[2, ~0]]]);
    });

    it('coordinates that are rounded to 0 from both sides', async function () {
      var data = collection(
        polygon([[0.0004, 0], [0.0004, 1], [1, 1], [1, 0], [0.0004, 0]]),
        polygon([[-0.0004, 0], [-1, 0], [-1, 1], [-0.0004, 1], [-0.0004, 0]]));
      var output = await run(data, 'precision=0.01 -innerlines');
      assert.deepEqual(output.geometries, [{type: 'LineString', coordinates: [[0, 0], [0, 1]]}]);
    });
  });

  describe('rings that are traced twice', function () {
    var doubled = square.concat(square.slice(1));

    it('are not replaced by a normal ring, or the reverse', function () {
      [[square, doubled], [doubled, square], [doubled, square.concat().reverse()]].forEach(function (rings) {
        var dataset = buildTopology(...rings);
        assert.deepEqual(dataset.layers[0].shapes, [[[0]], [[1]]]);
        assert.deepEqual(Array.from(dataset.arcs.getVertexData().nn), rings.map(ring => ring.length));
      });
    });

    it('identical copies share an arc', function () {
      var dataset = buildTopology(doubled, square, doubled, square);
      assert.deepEqual(dataset.layers[0].shapes, [[[0]], [[1]], [[0]], [[1]]]);
    });
  });

  it('a polygon that collapses becomes a null shape', async function () {
    var data = collection(
      polygon([[0, 0], [0, 10], [10, 10], [10, 0], [0, 0]]),
      polygon([[20, 20], [20, 20.01], [20.01, 20.01], [20, 20]]));
    var output = await run(data, '-snap interval=0.1 -each "n = this.partCount"');
    assert.deepEqual(output.features.map(feat => feat.properties.n), [1, 0]);
    assert.equal(output.features[1].geometry, null);
  });
});
