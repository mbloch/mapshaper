import assert from 'assert';
import api from '../mapshaper.js';
var internal = api.internal;

function polygon() {
  return {type: 'Polygon', coordinates: Array.from(arguments)};
}

function points() {
  return {type: 'MultiPoint', coordinates: Array.from(arguments)};
}

function collection() {
  return {type: 'GeometryCollection', geometries: Array.from(arguments)};
}

function square(x, y, size) {
  return [[x, y], [x, y + size], [x + size, y + size], [x + size, y], [x, y]];
}

// returns simplified geometries
async function simplify(geoms, opts, pointGeom) {
  var input = {'a.json': collection.apply(null, geoms)};
  var cmd = '-i a.json ';
  if (pointGeom) {
    input['b.json'] = pointGeom;
    cmd += '-i b.json ';
  }
  cmd += `-simplify target=a planar dp interval=3 ${opts || ''} -o target=a out.json`;
  var out = await api.applyCommands(cmd, input);
  return JSON.parse(out['out.json']).geometries;
}

function hasVertex(geom, p) {
  return geom.coordinates[0].some(p2 => p2[0] == p[0] && p2[1] == p[1]);
}

describe('mapshaper-point-side-repair.js', function () {
  // squares with a triangular bump or dent, which are removed by simplification
  var bump = [[0, 0], [0, 10], [10, 10], [10, 6], [12, 5], [10, 4], [10, 0], [0, 0]];
  var dent = [[0, 0], [0, 10], [10, 10], [10, 6], [8, 5], [10, 4], [10, 0], [0, 0]];
  var box = [[0, 0], [0, 10], [10, 10], [10, 0], [0, 0]];

  function sameRing(ring, ring2) {
    var toSet = arr => Array.from(new Set(arr.map(String))).sort();
    assert.deepEqual(toSet(ring), toSet(ring2));
  }

  describe('rings', function () {
    it('an island stays outside a polygon', async function () {
      var island = polygon(square(8.8, 4.8, 0.4));
      var before = await simplify([polygon(dent), island], 'keep-shapes no-repair');
      sameRing(before[0].coordinates[0], box);
      var after = await simplify([polygon(dent), island], 'keep-shapes');
      assert(hasVertex(after[0], [8, 5]));
      assert(after[1]);
    });

    it('a hole and the polygon inside it stay inside the outer ring', async function () {
      var hole = square(10.8, 4.8, 0.4);
      var geoms = [polygon(bump, hole.slice().reverse()), polygon(hole)];
      var before = await simplify(geoms, 'keep-shapes no-repair');
      sameRing(before[0].coordinates[0], box);
      var after = await simplify(geoms, 'keep-shapes');
      assert(hasVertex(after[0], [12, 5]));
      assert.equal(after[0].coordinates.length, 2);
    });

    it('rings that are removed by simplification have no effect', async function () {
      var after = await simplify([polygon(dent), polygon(square(8.8, 4.8, 0.4))]);
      sameRing(after[0].coordinates[0], box);
    });

    it('removed rings that consist of several arcs have no effect', async function () {
      // two adjacent polygons
      var a = polygon([[8.8, 4.8], [8.8, 5.2], [9, 5.2], [9, 4.8], [8.8, 4.8]]);
      var b = polygon([[9, 4.8], [9, 5.2], [9.2, 5.2], [9.2, 4.8], [9, 4.8]]);
      var after = await simplify([polygon(dent), a, b]);
      sameRing(after[0].coordinates[0], box);
    });

    it('rings on the correct side of a boundary have no effect', async function () {
      var after = await simplify([polygon(dent), polygon(square(20, 4.8, 0.4)),
        polygon(square(4, 4, 0.4))], 'keep-shapes');
      sameRing(after[0].coordinates[0], box);
    });

    it('polylines are not affected', async function () {
      var line = {type: 'LineString', coordinates: dent.slice(1, -1)};
      var out = await simplify([line], 'keep-shapes');
      assert.deepEqual(out[0].coordinates, [[0, 10], [10, 10], [10, 0]]);
    });

    it('works with the variable option', async function () {
      var geoms = [polygon(dent), polygon(square(8.8, 4.8, 0.4))];
      var cmd = `-i a.json -simplify variable planar dp interval='this.id === 0 ? 3 : 0' `;
      var input = {'a.json': collection.apply(null, geoms)};
      var before = await api.applyCommands(cmd + 'no-repair -o out.json', input);
      var after = await api.applyCommands(cmd + '-o out.json', input);
      assert(!hasVertex(JSON.parse(before['out.json']).geometries[0], [8, 5]));
      assert(hasVertex(JSON.parse(after['out.json']).geometries[0], [8, 5]));
    });

    it('issue #395', async function () {
      // polygon B fills a hole in polygon A
      async function test(opts, expected) {
        var cmd = `-i test/data/issues/395/sample.json -simplify keep-shapes ${opts} -o out.json`;
        var out = await api.applyCommands(cmd);
        var rings = JSON.parse(out['out.json']).features.map(o => o.geometry.coordinates);
        var outer = internal.importGeoJSON(polygon(rings[0][0]), {});
        var [p, p2, p3] = rings[1][0];
        var inside = api.geom.testPointInPolygon((p[0] + p2[0] + p3[0]) / 3,
          (p[1] + p2[1] + p3[1]) / 3, outer.layers[0].shapes[0], outer.arcs);
        assert.equal(!!inside, expected, opts);
      }
      for (var pct of ['20%', '10%', '5%']) {
        await test(pct + ' no-repair', false);
        await test(pct, true);
      }
    });
  });

  describe('protect= option', function () {
    it('a point stays inside a polygon', async function () {
      var before = await simplify([polygon(bump)], '', points([11, 5]));
      sameRing(before[0].coordinates[0], box);
      var after = await simplify([polygon(bump)], 'protect=b', points([11, 5]));
      sameRing(after[0].coordinates[0], box.concat([[12, 5]]));
    });

    it('a point stays outside a polygon', async function () {
      var after = await simplify([polygon(dent)], 'protect=b', points([9, 5]));
      sameRing(after[0].coordinates[0], box.concat([[8, 5]]));
    });

    it('restoring a vertex does not put a second point on the wrong side', async function () {
      var after = await simplify([polygon(bump)], 'protect=b', points([11, 5], [10.5, 8]));
      sameRing(after[0].coordinates[0], box.concat([[12, 5], [10, 6]]));
    });

    it('points that do not change sides have no effect', async function () {
      var after = await simplify([polygon(bump)], 'protect=b', points([5, 5], [13, 5], [11, 9]));
      sameRing(after[0].coordinates[0], box);
    });

    it('many points near a long, winding path', async function () {
      var seed = 11;
      var random = () => (seed = seed * 48271 % 2147483647) / 2147483647;
      var ring = [], pts = [], i, a, r;
      for (i = 0; i < 2000; i++) {
        a = -i / 2000 * Math.PI * 2;
        // the angle goes backwards in places, so the path doubles back
        a += Math.sin(i / 7) * 0.02;
        r = 30 + 5 * Math.sin(a * 5) + 3 * Math.sin(i / 11);
        ring.push([r * Math.cos(a), r * Math.sin(a)]);
      }
      ring.push(ring[0]);
      for (i = 0; i < 500; i++) {
        a = random() * Math.PI * 2;
        r = 20 + random() * 20;
        pts.push([r * Math.cos(a), r * Math.sin(a)]);
      }
      async function getInside(opts) {
        var geoms = [polygon(ring)];
        if (opts) geoms = await simplify(geoms, opts, points.apply(null, pts));
        var dataset = internal.importGeoJSON(geoms[0], {});
        return pts.map(p => !!api.geom.testPointInPolygon(p[0], p[1], dataset.layers[0].shapes[0], dataset.arcs));
      }
      var original = await getInside();
      assert.notDeepEqual(await getInside('no-repair'), original);
      assert.deepEqual(await getInside('protect=b'), original);
    });

    it('points on the original boundary are accepted', async function () {
      var after = await simplify([polygon(bump)], 'protect=b', points([12, 5], [11, 5.5], [10, 8], [0, 0]));
      assert(after[0].coordinates[0].length <= bump.length);
    });

    it('a small island that contains a point is not removed', async function () {
      var island = polygon(square(20, 20, 0.4));
      assert.equal((await simplify([polygon(bump), island], ''))[1] || null, null);
      var after = await simplify([polygon(bump), island], 'protect=b', points([20.2, 20.1]));
      assert(after[1].coordinates[0].length >= 4);
    });

    it('a point stays on the same side of a line', async function () {
      var line = {type: 'LineString', coordinates: [[0, 0], [5, 2], [10, 0]]};
      var after = await simplify([line], 'protect=b', points([5, 1]));
      assert.deepEqual(after[0].coordinates, line.coordinates);
    });

    it('works if the original paths intersect', async function () {
      var other = polygon([[9, 2], [9, 8], [11.5, 8], [11.5, 2], [9, 2]]);
      var after = await simplify([polygon(bump), other], 'protect=b', points([11, 5]));
      assert(hasVertex(after[0], [12, 5]));
    });

    it('works with the variable option', async function () {
      var out = await api.applyCommands(
        '-i a.json -i b.json -simplify target=a variable planar dp interval="3" protect=b -o target=a out.json',
        {'a.json': polygon(bump), 'b.json': points([11, 5])});
      assert(hasVertex(JSON.parse(out['out.json']).geometries[0], [12, 5]));
    });

    it('error if the layer is not found', async function () {
      await assert.rejects(simplify([polygon(bump)], 'protect=c', points([11, 5])), /Unable to find/);
    });

    it('error if the layer does not contain points', async function () {
      await assert.rejects(simplify([polygon(bump)], 'protect=b', polygon(dent)), /requires a point layer/);
    });

    it('error if the layers have different coordinate systems', async function () {
      var cmd = '-i a.json -i b.json -proj webmercator -simplify target=a 10% protect=b -o target=a';
      await assert.rejects(api.applyCommands(cmd, {'a.json': polygon(bump), 'b.json': points([11, 5])}),
        /projected and unprojected/);
    });

    it('error if used with no-repair', async function () {
      await assert.rejects(simplify([polygon(bump)], 'protect=b no-repair', points([11, 5])), /can not be combined/);
    });
  });
});
