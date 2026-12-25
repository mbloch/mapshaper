import assert from 'assert';
import api from '../mapshaper.js';
import { applyMinVertexCount, lockMinVertexCount } from '../src/simplify/mapshaper-min-vertices';

var ArcCollection = api.internal.ArcCollection;

function polygonLayer(shapes) {
  return {geometry_type: 'polygon', shapes: shapes};
}

function getThresholds(arcs) {
  return Array.from(arcs.getVertexData().zz);
}

// Bumpy circle
function makeIsland(cx, cy, r, n) {
  var ring = [];
  for (var i = 0; i < n; i++) {
    var a = -i / n * Math.PI * 2;
    var r2 = r * (1 + 0.1 * Math.sin(i * 7) + 0.05 * Math.cos(i * 3));
    ring.push([cx + r2 * Math.cos(a), cy + r2 * Math.sin(a)]);
  }
  ring.push(ring[0]);
  return {type: 'Polygon', coordinates: [ring]};
}

function countVertices(geom) {
  return geom ? geom.coordinates[0].length - 1 : 0;
}

async function simplify(geometries, args) {
  var out = await api.applyCommands('-i in.json -simplify ' + args + ' -o out.json gj2008', {
    'in.json': {type: 'GeometryCollection', geometries: geometries}
  });
  var json = JSON.parse(out['out.json']);
  return json.geometries || json.features.map(o => o.geometry);
}

describe('mapshaper-min-vertices.mjs', function() {

  describe('applyMinVertexCount()', function() {
    // one-arc ring with five interior vertices
    var ring = [[0, 0], [0, 2], [1, 3], [2, 2], [2, 0], [1, -1], [0, 0]];

    it('raises thresholds to the level where the ring would vanish', function() {
      var arcs = new ArcCollection([ring]);
      arcs.setThresholds([[Infinity, 1, 5, 4, 3, 2, Infinity]]);
      applyMinVertexCount(arcs, [polygonLayer([[[0]]])], 5);
      // the ring still vanishes when the second-to-last vertex is removed
      assert.deepEqual(getThresholds(arcs), [Infinity, 1, 5, 4, 4, 4, Infinity]);
    })

    it('a minimum of three has no effect', function() {
      var arcs = new ArcCollection([ring]);
      arcs.setThresholds([[Infinity, 1, 5, 4, 3, 2, Infinity]]);
      applyMinVertexCount(arcs, [polygonLayer([[[0]]])], 3);
      assert.deepEqual(getThresholds(arcs), [Infinity, 1, 5, 4, 3, 2, Infinity]);
    })

    it('minimum can be larger than the number of vertices', function() {
      var arcs = new ArcCollection([ring]);
      arcs.setThresholds([[Infinity, 1, 5, 4, 3, 2, Infinity]]);
      applyMinVertexCount(arcs, [polygonLayer([[[0]]])], 100);
      assert.deepEqual(getThresholds(arcs), [Infinity, 4, 5, 4, 4, 4, Infinity]);
    })

    it('ignores polylines and null shapes', function() {
      var arcs = new ArcCollection([ring]);
      arcs.setThresholds([[Infinity, 1, 5, 4, 3, 2, Infinity]]);
      applyMinVertexCount(arcs, [polygonLayer([null]),
        {geometry_type: 'polyline', shapes: [[[0]]]}, {data: null}], 5);
      assert.deepEqual(getThresholds(arcs), [Infinity, 1, 5, 4, 3, 2, Infinity]);
    })

    it('rings made of several arcs count each node once', function() {
      // two nodes + interior vertices on both arcs, one of them reversed
      var arcs = new ArcCollection([
        [[0, 0], [0, 1], [0.5, 2], [2, 2]],
        [[0, 0], [1, -1], [2, 0], [2, 2]]
      ]);
      arcs.setThresholds([[Infinity, 1, 4, Infinity], [Infinity, 3, 2, Infinity]]);
      applyMinVertexCount(arcs, [polygonLayer([[[0, ~1]]])], 4);
      assert.deepEqual(getThresholds(arcs), [Infinity, 1, 4, Infinity, Infinity, 4, 2, Infinity]);
    })

    it('rings with three nodes never vanish, so vertices are locked', function() {
      var arcs = new ArcCollection([
        [[0, 0], [0, 1], [0, 2]],
        [[0, 2], [2, 2]],
        [[2, 2], [2, 1], [0, 0]]
      ]);
      arcs.setThresholds([[Infinity, 1, Infinity], [Infinity, Infinity], [Infinity, 2, Infinity]]);
      applyMinVertexCount(arcs, [polygonLayer([[[0, 1, 2]]])], 4);
      assert.deepEqual(getThresholds(arcs),
        [Infinity, 1, Infinity, Infinity, Infinity, Infinity, Infinity, Infinity]);
    })
  })

  it('lockMinVertexCount() locks the vertices that would be removed last', function() {
    var arcs = new ArcCollection([[[0, 0], [0, 2], [1, 3], [2, 2], [2, 0], [0, 0]]]);
    arcs.setThresholds([[Infinity, 1, 4, 2, 3, Infinity]]);
    lockMinVertexCount(arcs, [0], 3);
    assert.deepEqual(getThresholds(arcs), [Infinity, 1, Infinity, 2, Infinity, Infinity]);
  })

  describe('-simplify min-vertices=', function() {
    // islands of decreasing size
    var islands = [100, 30, 10, 5, 3, 2, 1, 0.5].map((r, i) => makeIsland(i * 300, 0, r, 60));

    ['', ' dp', ' visvalingam'].forEach(function(method) {
      it('keeps the same islands, with at least n vertices' + method, async function() {
        var sawSmallRing = false;
        for (var interval of [0.5, 1, 2, 4, 8, 16, 32]) {
          var args = 'interval=' + interval + method;
          var a = (await simplify(islands, args)).map(countVertices);
          var b = (await simplify(islands, args + ' min-vertices=6')).map(countVertices);
          a.forEach(function(n, i) {
            assert.equal(b[i], n === 0 ? 0 : Math.max(n, 6));
            if (n > 0 && n < 6) sawSmallRing = true;
          });
        }
        assert(sawSmallRing);
      })
    });

    it('percentage= retains the same vertices, plus the added ones', async function() {
      var a = await simplify(islands, '15%');
      var b = await simplify(islands, '15% min-vertices=6');
      a.forEach(function(geom, i) {
        if (!geom) return assert.equal(b[i], null);
        var coords = b[i].coordinates[0].map(String);
        assert(geom.coordinates[0].every(p => coords.includes(String(p))));
        assert(countVertices(b[i]) >= 6);
      });
    })

    it('works with keep-shapes', async function() {
      var a = (await simplify(islands, '0% keep-shapes')).map(countVertices);
      var b = (await simplify(islands, '0% keep-shapes min-vertices=6')).map(countVertices);
      assert(a.every(n => n >= 3 && n < 6));
      assert(b.every(n => n == 6));
    })

    it('works with variable simplification', async function() {
      var a = await simplify(islands, 'interval=4 min-vertices=6');
      var b = await simplify(islands, 'variable interval="2 * 2" min-vertices=6');
      assert.deepEqual(b, a);
      var c = await simplify(islands, 'variable interval="1000" min-vertices=6 keep-shapes');
      assert(c.every(geom => countVertices(geom) == 6));
    })

    it('shared boundaries still match', async function() {
      // small hole in a square, filled by an island
      var island = makeIsland(50, 50, 3, 60);
      var hole = island.coordinates[0].concat().reverse();
      var square = {type: 'Polygon', coordinates: [[[0, 0], [0, 100], [100, 100], [100, 0], [0, 0]], hole]};
      var tested = 0;
      for (var interval = 1; interval < 5; interval += 0.25) {
        var before = await simplify([square, island], 'interval=' + interval);
        var after = await simplify([square, island], 'interval=' + interval + ' min-vertices=6');
        var n = countVertices(before[1]);
        if (n === 0 || n >= 6) continue;
        tested++;
        assert.equal(countVertices(after[1]), 6);
        assert.deepEqual(after[0].coordinates[1].map(String).sort(), after[1].coordinates[0].map(String).sort());
      }
      assert(tested > 0);
    })

    it('error if value is less than three', async function() {
      await assert.rejects(simplify(islands, '10% min-vertices=2'), /3 or more/);
      await assert.rejects(simplify(islands, '10% min-vertices=0'), /3 or more/);
    })
  })
})
