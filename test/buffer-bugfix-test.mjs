
import api from '../mapshaper.js';
import assert from 'assert';
import fs from 'fs';


describe('mapshaper-buffer.js', function () {

  describe('k_bugfix.json', function () {
    var file = 'test/data/features/buffer/k_bugfix.json';
    it('-buffer creates a simple polygon', async function () {
      // An artifact is also present with "-buffer 1km". Adding "right debug-offset" isolates the
      // problem to the right-side half-buffer before the shape is dissolved
      var out = await api.applyCommands(`-i ${file} -buffer 1km right debug-offset cap-style=flat -o buffer.json`);
      var geojson = JSON.parse(out['buffer.json']);
      assert.equal(geojson.geometries[0].type, 'Polygon');
    });

  })

  describe('high-latitude shallow convex join', function () {
    it('-buffer creates a simple polygon', async function () {
      var line = {
        type: 'LineString',
        coordinates: [
          [-89.63824571063742, 81.97945692206268],
          [-89.79586110431967, 81.95642349660133],
          [-89.79586706380448, 81.95642262480064]
        ]
      };
      var out = await api.applyCommands('-i line.json -buffer 1km right debug-offset cap-style=flat -o buffer.json', {
        'line.json': line
      });
      var geojson = JSON.parse(out['buffer.json']);
      assert.equal(geojson.geometries[0].type, 'Polygon');
    });
  })

  describe('lat-long antimeridian and polar cases', function () {
    it('-buffer splits antimeridian-crossing polygons', async function () {
      var line = {
        type: 'LineString',
        coordinates: [[179.95, 0], [179.95, 1]]
      };
      var out = await api.applyCommands('-i line.json -buffer 20km cap-style=flat -o buffer.json', {
        'line.json': line
      });
      var geojson = JSON.parse(out['buffer.json']);
      var geom = geojson.geometries[0];

      assert.equal(geom.type, 'MultiPolygon');
      assert.equal(geom.coordinates.length, 2);
      assertNoAntimeridianCrosses(geom);
    });

    it('-buffer splits antimeridian-crossing point buffers', async function () {
      var point = {
        type: 'Point',
        coordinates: [179.95, 0.5]
      };
      var out = await api.applyCommands('-i point.json -buffer 20km -o buffer.json', {
        'point.json': point
      });
      var geojson = JSON.parse(out['buffer.json']);
      var geom = geojson.geometries[0];

      assert.equal(geom.type, 'MultiPolygon');
      assert.equal(geom.coordinates.length, 2);
      assertNoAntimeridianCrosses(geom);
    });

    it('-buffer splits westward antimeridian-crossing point buffers', async function () {
      var point = {
        type: 'Point',
        coordinates: [-179.95, 0.5]
      };
      var out = await api.applyCommands('-i point.json -buffer 20km -o buffer.json', {
        'point.json': point
      });
      var geojson = JSON.parse(out['buffer.json']);
      var geom = geojson.geometries[0];

      assert.equal(geom.type, 'MultiPolygon');
      assert.equal(geom.coordinates.length, 2);
      assertNoAntimeridianCrosses(geom);
    });

    it('-buffer dissolves polygon buffers after antimeridian splitting', async function () {
      var out = await api.applyCommands(
        '-i test/data/features/buffer/q_split_circle.json ' +
        '-buffer 500km -o format=geojson buffer.json'
      );
      var geojson = JSON.parse(out['buffer.json']);
      var geom = geojson.features ? geojson.features[0].geometry : geojson.geometries[0];

      assert.equal(geom.type, 'MultiPolygon');
      assert.equal(geom.coordinates.length, 2);
      assertNoAntimeridianCrosses(geom);
    });

    it('-buffer stops before reaching a pole', async function () {
      var line = {
        type: 'LineString',
        coordinates: [[0, 89.8], [10, 89.8]]
      };

      await assert.rejects(function() {
        return api.applyCommands('-i line.json -buffer 50km cap-style=flat -o buffer.json', {
          'line.json': line
        });
      }, /near the poles is not supported/);
    });
  })

  describe('overlapping lat-long buffers (issue #727)', function () {
    var data = {type: 'FeatureCollection', features: []};
    for (var i = 0; i < 12; i++) {
      data.features.push({
        type: 'Feature',
        properties: {id: i},
        geometry: {type: 'Polygon', coordinates: [[[i / 10, 50], [i / 10, 50.1],
          [i / 10 + 0.08, 50.12], [i / 10 + 0.1, 50], [i / 10, 50]]]}
      });
    }

    it('features are not changed by the buffers that overlap them', async function () {
      var cmd = '-i a.json -buffer 50km -o out.json';
      var together = await api.applyCommands(cmd, {'a.json': data});
      var features = JSON.parse(together['out.json']).features;
      assert.equal(features.length, 12);
      for (var i = 0; i < 12; i++) {
        var single = {type: 'FeatureCollection', features: [data.features[i]]};
        var out = await api.applyCommands(cmd, {'a.json': single});
        var expected = JSON.parse(out['out.json']).features[0];
        assert.equal(features[i].geometry.coordinates[0].length,
          expected.geometry.coordinates[0].length);
      }
    });

    ['', 'right'].forEach(function(side) {
      it('keeps overlapping ' + (side || 'two-sided') + ' line buffers independent when one crosses the antimeridian', async function () {
        var lines = [179.98, 10, 10.01, 10.02].map(function(x) {
          return {type: 'LineString', coordinates: [[x, 50], [x + 0.002, 50.02]]};
        });

        async function buffer(geometries) {
          var out = await api.applyCommands('-i a.json -buffer 50km ' + side + ' -o out.json', {
            'a.json': {type: 'GeometryCollection', geometries: geometries}
          });
          return JSON.parse(out['out.json']).geometries;
        }

        // A layer-wide dissolve inserts vertices at every pairwise intersection.
        var together = await buffer(lines);
        assert.equal(together.length, lines.length);
        assert.equal(together[0].type, 'MultiPolygon');
        for (var i = 0; i < lines.length; i++) {
          var single = await buffer([lines[i]]);
          assert.deepStrictEqual(together[i], single[0]);
        }
      });
    });
  })

  describe('flat-cap buffer of a line that is short relative to the radius', function () {
    // Removing a spurious hole used to leave behind a small polygon that was
    // inside the hole and now overlapped the surrounding polygon
    it('does not contain overlapping parts', async function () {
      var line = {
        type: 'LineString',
        coordinates: [[10.76528, 50.78655], [10.77151, 50.78238], [10.77008, 50.78464],
          [10.77171, 50.783], [10.77719, 50.78791], [10.77882, 50.78561],
          [10.78161, 50.78475], [10.78086, 50.78844]]
      };
      var out = await api.applyCommands('-i line.json -buffer 5km cap-style=flat -o buffer.json', {
        'line.json': line
      });
      var geom = JSON.parse(out['buffer.json']).geometries[0];
      assert.equal(geom.type, 'Polygon');
      assert.equal(geom.coordinates.length, 1);
    });
  })

  describe('flat-cap buffers of lines that bend near an end', function () {
    async function buffer(coords, opts) {
      var line = {type: 'LineString', coordinates: scale(coords)};
      var out = await api.applyCommands('-i line.json -buffer ' + opts + ' -o buffer.json', {
        'line.json': line
      });
      return JSON.parse(out['buffer.json']).geometries[0];
    }

    // planar coordinates (outside the lat-long range)
    function scale(coords) {
      return coords.map(p => [p[0] * 1000, p[1] * 1000]);
    }

    function ringArea(ring) {
      var sum = 0;
      for (var i = 1; i < ring.length; i++) {
        sum += ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1];
      }
      return Math.abs(sum) / 2e6;
    }

    function polygonArea(geom) {
      assert.equal(geom.type, 'Polygon');
      return ringArea(geom.coordinates[0]) -
        geom.coordinates.slice(1).reduce((memo, ring) => memo + ringArea(ring), 0);
    }

    function almostEqual(a, b, pct) {
      assert(Math.abs(a - b) < b * (pct || 0.005), a + ' should be close to ' + b);
    }

    it('short last segment', async function () {
      var geom = await buffer([[0, 0], [20, 0], [20, 3]], '8000 cap-style=flat');
      // band of long segment + rest of the band of short segment + round join
      almostEqual(polygonArea(geom), 20 * 16 + 8 * 3 + Math.PI * 64 / 4);
    });

    it('short first and last segments', async function () {
      var geom = await buffer([[0, 3], [0, 0], [20, 0], [20, 3]], '8000 cap-style=flat');
      almostEqual(polygonArea(geom), 20 * 16 + 2 * (8 * 3 + Math.PI * 64 / 4));
    });

    it('short last segment, lat-long coordinates', async function () {
      var line = {type: 'LineString', coordinates: [[0, 0], [0.2, 0], [0.2, 0.03]]};
      var out = await api.applyCommands(
        '-i line.json -buffer 8km cap-style=flat -each "area = this.area / 1e6" -o buffer.json',
        {'line.json': line});
      var k = Math.PI / 180 * 6378.137;
      almostEqual(JSON.parse(out['buffer.json']).features[0].properties.area,
        0.2 * k * 16 + 8 * 0.03 * k + Math.PI * 64 / 4, 0.01);
    });

    it('both segments are shorter than the radius', async function () {
      // the buffer includes the wedge on the inside of the bend
      var geom = await buffer([[0, 0], [3, 0], [3, 3]], '12000 cap-style=flat');
      var r = 12;
      // area of the part of a quarter circle that is within 3 units of its edge
      var strip = (3 * Math.sqrt(r * r - 9) + r * r * Math.asin(3 / r)) / 2;
      var bands = 2 * 3 * 2 * r - 9;
      var overlap = 2 * strip - 9; // overlap of bands and inside wedge
      almostEqual(polygonArea(geom), bands + Math.PI * r * r / 2 - overlap, 0.01);
      assert.equal(geom.coordinates.length, 1);
    });

    it('straight ends are flat', async function () {
      var geom = await buffer([[0, 0], [20, 0]], '8000 cap-style=flat');
      almostEqual(polygonArea(geom), 320, 1e-6);
      assert.equal(geom.coordinates[0].length, 5);
    });

    it('closed lines do not have caps', async function () {
      var ring = [[0, 0], [20, 0], [20, 20], [0, 20], [0, 0]];
      var flat = await buffer(ring, '2000 cap-style=flat');
      var round = await buffer(ring, '2000');
      assert.deepEqual(flat, round);
    });

    it('a hole past the end of a line is retained', async function () {
      var line = [[14, 0], [0, 0], [0, -10], [24, -10], [24, 10], [-6, 10]];
      var geom = await buffer(line, '5500 cap-style=flat');
      assert.equal(geom.coordinates.length, 2);
      // hole is bounded by the flat cap and by three sides of the loop
      almostEqual(ringArea(geom.coordinates[1]), 4.5 * 9, 0.01);
    });
  })

  describe('negative buffer of a polygon with a very shallow corner', function () {
    it('buffer does not disappear', async function () {
      var polygon = {
        type: 'Polygon',
        coordinates: [[
          [-121.71668060095783, 46.35977772641764], [-121.71699083112402, 45.69714428739672],
          [-121.71709910351682, 45.4603027235464], [-121.71709990738682, 45.45853319700543],
          [-121.71808575497684, 45.45506236158961], [-121.72001778782754, 45.45179310149609],
          [-123.97949255510987, 45.44306898382106], [-121.71668060095783, 46.35977772641764]
        ]]
      };
      var out = await api.applyCommands("-i a.json -buffer -2km tolerance=0 -each 'km2 = this.area / 1e6' -o out.json format=json",
        {'a.json': polygon});
      var km2 = JSON.parse(out['out.json'])[0].km2;
      assert(Math.abs(km2 - 7927.5) < 1);
    });
  })

  describe('large buffers that reach a pole', function () {
    var file = 'test/data/features/buffer/greenland_simplified.json';

    async function bufferTwoIslands(radius) {
      var data = {type: 'FeatureCollection', features: [{
        type: 'Feature',
        properties: {name: 'A'},
        geometry: JSON.parse(fs.readFileSync(file))
      }, {
        type: 'Feature',
        properties: {name: 'B'},
        geometry: {type: 'Polygon', coordinates: [[[-20, 64], [-20, 66], [-15, 66], [-15, 64], [-20, 64]]]}
      }]};
      var out = await api.applyCommands(`-i a.json -buffer ${radius} -each 'holes = this.holeCount, km2 = this.area / 1e6' -o out.json format=json`,
        {'a.json': data});
      return JSON.parse(out['out.json']);
    }

    it('features and attributes are not lost', async function () {
      for (var radius of ['1000km', '1200km', '1500km']) {
        var records = await bufferTwoIslands(radius);
        assert.deepEqual(records.map(function(d) { return d.name; }), ['A', 'B']);
        assert(records[0].km2 > records[1].km2 && records[1].km2 > 3e6);
      }
    });

    it('buffers do not have spurious holes', async function () {
      for (var radius of ['800km', '900km', '1100km']) {
        var records = await bufferTwoIslands(radius);
        assert.deepEqual(records.map(function(d) { return d.holes; }), [0, 0]);
      }
    });
  })

})

function assertNoAntimeridianCrosses(geom) {
  geom.coordinates.forEach(function(poly) {
    poly.forEach(function(ring) {
      ring.forEach(function(p, i) {
        assert.ok(p[0] >= -180 && p[0] <= 180);
        if (i > 0) {
          assert.ok(Math.abs(p[0] - ring[i - 1][0]) <= 180);
        }
      });
    });
  });
}

