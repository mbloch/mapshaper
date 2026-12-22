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

  it('message distinguishes repaired and original intersections', function () {
    var msg = internal.getRepairMessage;
    assert.equal(msg(2, 0), 'Repaired 2 intersections');
    assert.equal(msg(3, 1), 'Repaired 2 intersections; 1 pre-existing intersection remains');
    assert.equal(msg(2, 2), '2 pre-existing intersections remain');
  });
});
