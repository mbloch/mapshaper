import assert from 'assert';
import api from '../mapshaper.js';
var internal = api.internal;

// Import lines and set the removal thresholds of their vertices
// thresholds: an array of thresholds for the interior vertices of each line
function getArcs(lines, thresholds, interval) {
  var arcs = new internal.ArcCollection(lines);
  arcs.setThresholds(thresholds.map(arr => [Infinity].concat(arr, Infinity)));
  arcs.setRetainedInterval(interval);
  return arcs;
}

function find(arcs) {
  return internal.findSegmentIntersections(arcs);
}

function repair(arcs) {
  return internal.repairIntersections(arcs, find(arcs));
}

// deterministic pseudo-random numbers
function getRandomFunction(seed) {
  return function() {
    seed = seed * 48271 % 2147483647;
    return seed / 2147483647;
  };
}

// stacked zigzag lines that do not touch each other
function getStackedLines(random, onGrid) {
  var lines = [], yy = [], i, j;
  for (j=0; j<40; j++) yy.push(onGrid ? Math.round(random() * 8) : random() * 8);
  for (i=0; i<6; i++) {
    lines.push(yy.map((y, x) => [x, y]));
    yy = yy.map(y => y + (onGrid ? 1 + Math.floor(random() * 3) : 0.05 + random() * 2));
  }
  return lines;
}

describe('mapshaper-post-simplify-repair.js', function () {
  // a detour around the top of the vertical line
  var detour = [[0, 0], [4, 6], [6, 6], [10, 0]];
  var vertical = [[5, -5], [5, 5]];

  it('repairs an intersection caused by simplification', function () {
    var arcs = getArcs([detour, vertical], [[2, 1], []], 3);
    assert.equal(find(arcs).length, 1);
    assert.equal(internal.intersectionsAreRepairable(arcs, find(arcs)), true);
    assert.deepEqual(repair(arcs), []);
    assert.equal(arcs.getFilteredPointCount(), 6);
  });

  it('does not restore vertices around an original intersection', function () {
    var arcs = getArcs([detour, [[5, -5], [5.5, 0], [5, 10]]], [[2, 1], [1]], 3);
    assert.equal(find(arcs).length, 1);
    assert.equal(internal.intersectionsAreRepairable(arcs, find(arcs)), false);
    assert.equal(repair(arcs).length, 1);
    assert.equal(arcs.getFilteredPointCount(), 4);
  });

  it('repairs new intersections if there are also original intersections', function () {
    var crossing = [[1, -5], [1, 10]];
    var arcs = getArcs([[[0, 0], [2, 0], [4, 6], [6, 6], [10, 0]], vertical, crossing],
      [[Infinity, 2, 1], [], []], 3);
    assert.equal(find(arcs).length, 2);
    assert.equal(internal.intersectionsAreRepairable(arcs, find(arcs)), true);
    var remaining = repair(arcs);
    assert.deepEqual(remaining.map(o => [o.x, o.y]), [[1, 0]]);
    assert.equal(internal.intersectionsAreRepairable(arcs, remaining), false);
  });

  it('repairs a vertex that touches a simplified segment', function () {
    var arcs = getArcs([detour, [[5, -5], [5, 0]]], [[2, 1], []], 3);
    assert.equal(find(arcs).length, 1);
    assert.deepEqual(repair(arcs), []);
    assert.equal(arcs.getFilteredPointCount(), 5);
  });

  it('does not restore vertices around an original T-intersection', function () {
    var arcs = getArcs([[[0, 0], [2, 0], [8, 0], [10, 0]], [[5, -5], [5, 0]]], [[2, 1], []], 3);
    assert.equal(repair(arcs).length, 1);
    assert.equal(arcs.getFilteredPointCount(), 4);
  });

  ['dp', 'visvalingam'].forEach(function(method) {
    [true, false].forEach(function(onGrid) {
      it(`repairs all intersections in clean data (${method}, ${onGrid ? 'integer' : 'decimal'} coordinates)`, function () {
        var random = getRandomFunction(7);
        var found = 0;
        for (var i=0; i<40; i++) {
          var dataset = internal.importGeoJSON({
            type: 'GeometryCollection',
            geometries: getStackedLines(random, onGrid).map(coordinates => ({type: 'LineString', coordinates}))
          }, {});
          internal.buildTopology(dataset);
          assert.equal(find(dataset.arcs).length, 0);
          api.cmd.simplify(dataset, {percentage: [0.1, 0.3, 0.6][i % 3], method, planar: true, no_repair: true}, dataset.layers);
          found += find(dataset.arcs).length;
          assert.equal(repair(dataset.arcs).length, 0);
          assert.equal(find(dataset.arcs).length, 0);
        }
        assert(found > 100);
      });
    });
  });

  it('intersectionsAreRepairable() ignores intersections that are not detected by the repair function', function () {
    // The GUI searches with tolerance: 0, which gives a smaller tolerance to
    // segments with small coordinates. Here, the lines have nearly identical
    // endpoints, which are only distinct if the smaller tolerance is used.
    var d = 1e-14;
    var arcs = getArcs([
      [[0, 0], [0.5, 0.5], [1, 0]],
      [[0, d], [0.5, -0.5], [1, -d]],
      [[100, 100], [101, 100]] // increases the tolerance of the full dataset
    ], [[1], [1], []], 3);
    var opts = {unique: true, tolerance: 0};
    var found = internal.findSegmentIntersections(arcs, opts);
    assert.equal(found.length, 1);
    assert.equal(internal.intersectionsAreRepairable(arcs, found), false);
    internal.repairIntersections(arcs, found);
    assert.equal(arcs.getFilteredPointCount(), 6);
  });

  describe('repairSpikes()', function () {
    // Two arcs connect (5, 10) and (5, 20). The outer ring uses both of them; the
    // space between them is a separate polygon.
    var body = [[5, 10], [10, 10], [10, 0], [0, 0], [0, 10], [5, 10]];
    var straight = [[5, 10], [5, 20]];
    var bent = [[5, 20], [7, 16], [6, 12], [5, 10]];
    var bodyZ = [Infinity, Infinity, Infinity, Infinity];

    function getDataset(lines, thresholds, shapes, type) {
      return {
        arcs: getArcs(lines, thresholds, 3),
        layers: [{geometry_type: type || 'polygon', shapes: shapes}]
      };
    }

    function points(spikes) {
      return spikes.map(o => [o.x, o.y]);
    }

    function test(dataset, tips, vertices) {
      var {arcs, layers} = dataset;
      var n = arcs.getFilteredPointCount();
      assert.deepEqual(points(internal.findSpikes(layers, arcs)), tips);
      assert.equal(internal.spikesAreRepairable(arcs, internal.findSpikes(layers, arcs)), vertices > 0);
      assert.equal(internal.repairSpikes(arcs, layers), vertices);
      assert.equal(arcs.getFilteredPointCount(), n + vertices);
      assert.equal(internal.spikesAreRepairable(arcs, internal.findSpikes(layers, arcs)), false);
      if (vertices > 0) assert.deepEqual(internal.findSpikes(layers, arcs), []);
    }

    it('restores the most significant vertex of a collapsed arc', function () {
      var dataset = getDataset([body, straight, bent], [bodyZ, [], [2, 1]], [[[0, 1, 2]], [[-3, -2]]]);
      test(dataset, [[5, 20]], 1);
      assert.deepEqual(dataset.arcs.getVertexData().zz.slice(-4), new Float64Array([Infinity, 3, 1, Infinity]));
    });

    it('spike is found if the ring starts at either end of it', function () {
      test(getDataset([body, straight, bent], [bodyZ, [], [2, 1]], [[[1, 2, 0]]]), [[5, 20]], 1);
      test(getDataset([body, straight, bent], [bodyZ, [], [2, 1]], [[[2, 0, 1]]]), [[5, 10]], 1);
    });

    it('a loop that has collapsed to a point is ignored', function () {
      var loop = [[5, 20], [4, 21], [6, 21], [5, 20]];
      test(getDataset([body, straight, bent, loop], [bodyZ, [], [2, 1], [1, 1]], [[[0, 1, 3, 2]]]), [[5, 20]], 1);
    });

    it('repairs a doubled line that connects two parts of a ring', function () {
      var loop = [[5, 20], [4, 25], [6, 25], [5, 20]];
      test(getDataset([body, straight, bent, loop], [bodyZ, [], [2, 1], [9, 9]], [[[0, 1, 3, 2]]]), [[5, 20]], 1);
    });

    it('repairs a loop that has collapsed to a line', function () {
      var loop = [[5, 10], [4, 15], [5, 20], [6, 15], [5, 10]];
      test(getDataset([body, loop], [bodyZ, [1, 9, 2]], [[[0, 1]]]), [[5, 20]], 1);
    });

    it('a line used by several layers is repaired once', function () {
      var dataset = getDataset([body, straight, bent], [bodyZ, [], [2, 1]], [[[0, 1, 2]]]);
      dataset.layers.push(dataset.layers[0]);
      test(dataset, [[5, 20], [5, 20]], 1);
    });

    it('spikes in the original data are not repaired', function () {
      var spike = [[5, 10], [6, 15], [5, 20], [6, 15], [5, 10]];
      test(getDataset([body, spike], [bodyZ, [2, 9, 2]], [[[0, 1]]]), [[5, 20]], 0);
      // connecting line
      var loop = [[5, 20], [4, 25], [6, 25], [5, 20]];
      test(getDataset([body, bent, loop], [bodyZ, [2, 1], [9, 9]], [[[0, -2, 2, 1]]]), [[5, 20]], 0);
    });

    it('collapsed rings and polylines are ignored', function () {
      test(getDataset([body, straight, bent], [bodyZ, [], [2, 1]], [[[0]], [[1, 2]], null]), [], 0);
      test(getDataset([body, straight, bent], [bodyZ, [], [2, 1]], [[[0, 1, 2]]], 'polyline'), [], 0);
    });

    it('-simplify command (issue #298)', async function () {
      // the second polygon fills a narrow passage between the outside of the first
      // polygon and the third polygon
      var input = {
        type: 'GeometryCollection',
        geometries: [
          {type: 'Polygon', coordinates: [body.concat([[5, 3], [4, 1], [6, 1], [5, 3], [5.5, 6], [5, 10]])]},
          {type: 'Polygon', coordinates: [[[5, 10], [5.5, 6], [5, 3], [5, 10]]]},
          {type: 'Polygon', coordinates: [[[5, 3], [6, 1], [4, 1], [5, 3]]]}
        ]
      };
      async function getVertexCounts(opts) {
        var cmd = `-i a.json -simplify interval=1 planar dp ${opts} -o`;
        var out = await api.applyCommands(cmd, {'a.json': input});
        return JSON.parse(out['a.json']).geometries.map(o => o.coordinates[0].length);
      }
      assert.deepEqual(await getVertexCounts('no-repair'), [11, 4]); // second polygon is removed
      assert.deepEqual(await getVertexCounts(''), [12, 4, 4]);
    });
  });

  it('message distinguishes repaired and original intersections', function () {
    var msg = internal.getRepairMessage;
    assert.equal(msg(2, 0), 'Repaired 2 intersections');
    assert.equal(msg(3, 1), 'Repaired 2 intersections; 1 pre-existing intersection remains');
    assert.equal(msg(2, 2), '2 pre-existing intersections remain');
    assert.equal(msg(0, 0, 1), 'Repaired 1 spike');
    assert.equal(msg(0, 0, 0, 1, 2), 'Repaired 1 misplaced ring; Prevented 2 points from crossing a boundary');
    assert.equal(msg(0, 0, 0, 0, 0), '');
    assert.equal(msg(3, 1, 2), 'Repaired 2 intersections; Repaired 2 spikes; 1 pre-existing intersection remains');
  });
});
