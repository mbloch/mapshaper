import assert from 'assert';
import api from '../mapshaper.js';
import { formatWKT, parseWKT } from '../src/geom/mapshaper-wkt-geometry';

var examples = [
  ['POINT (30 10)', {type: 'Point', coordinates: [30, 10]}],
  ['POINT Z (30 10 5)', {type: 'Point', coordinates: [30, 10, 5]}],
  ['LINESTRING (30 10, -10.5 30)', {type: 'LineString', coordinates: [[30, 10], [-10.5, 30]]}],
  ['MULTIPOINT (10 40, 40 30)', {type: 'MultiPoint', coordinates: [[10, 40], [40, 30]]}],
  ['MULTILINESTRING ((1 1, 2 2), (3 3, 4 5))',
    {type: 'MultiLineString', coordinates: [[[1, 1], [2, 2]], [[3, 3], [4, 5]]]}],
  ['POLYGON ((0 0, 9 0, 9 9, 0 0), (5 2, 6 3, 6 2, 5 2))',
    {type: 'Polygon', coordinates: [[[0, 0], [9, 0], [9, 9], [0, 0]], [[5, 2], [6, 3], [6, 2], [5, 2]]]}],
  ['MULTIPOLYGON (((0 0, 1 0, 1 1, 0 0)), ((5 5, 6 5, 6 6, 5 5)))',
    {type: 'MultiPolygon', coordinates: [[[[0, 0], [1, 0], [1, 1], [0, 0]]], [[[5, 5], [6, 5], [6, 6], [5, 5]]]]}],
  ['GEOMETRYCOLLECTION (POINT (1 2), LINESTRING (1 2, 3 4))',
    {type: 'GeometryCollection', geometries: [
      {type: 'Point', coordinates: [1, 2]},
      {type: 'LineString', coordinates: [[1, 2], [3, 4]]}]}]
];

describe('WKT geometry', function () {
  examples.forEach(function ([wkt, geom]) {
    it('converts in both directions: ' + wkt, function () {
      assert.equal(formatWKT(geom), wkt);
      assert.deepEqual(parseWKT(wkt), geom);
    });
  });

  describe('format_wkt()', function () {
    it('returns null if there is no geometry', function () {
      assert.strictEqual(formatWKT(null), null);
    });

    it('rounds coordinates', function () {
      var geom = {type: 'Point', coordinates: [1.23456, -9.87654]};
      assert.equal(formatWKT(geom), 'POINT (1.23456 -9.87654)');
      assert.equal(formatWKT(geom, 2), 'POINT (1.23 -9.88)');
      assert.equal(formatWKT(geom, 0), 'POINT (1 -10)');
    });

    it('formats empty geometry', function () {
      assert.equal(formatWKT({type: 'Polygon', coordinates: []}), 'POLYGON EMPTY');
    });

    it('rejects invalid arguments', function () {
      assert.throws(() => formatWKT({type: 'Feature'}), /GeoJSON geometry/);
      assert.throws(() => formatWKT({type: 'Point', coordinates: [1, 2]}, -1), /decimals/);
    });
  });

  describe('parse_wkt()', function () {
    it('accepts common variations', function () {
      var point = {type: 'Point', coordinates: [1, 2]};
      assert.deepEqual(parseWKT('point(1 2)'), point);
      assert.deepEqual(parseWKT(' \n Point ( 1  2 ) '), point);
      assert.deepEqual(parseWKT('SRID=4326;POINT(1 2)'), point);
      assert.deepEqual(parseWKT('POINT(1e0 +2.0)'), point);
      assert.deepEqual(parseWKT('MULTIPOINT ((1 2), (3 4))'),
        {type: 'MultiPoint', coordinates: [[1, 2], [3, 4]]});
    });

    it('keeps Z and discards M', function () {
      assert.deepEqual(parseWKT('POINT M (1 2 7)').coordinates, [1, 2]);
      assert.deepEqual(parseWKT('POINTM(1 2 7)').coordinates, [1, 2]);
      assert.deepEqual(parseWKT('POINTZ(1 2 3)').coordinates, [1, 2, 3]);
      assert.deepEqual(parseWKT('POINT ZM (1 2 3 7)').coordinates, [1, 2, 3]);
      assert.deepEqual(parseWKT('POINT (1 2 3)').coordinates, [1, 2, 3]);
    });

    it('returns null for empty values and empty geometry', function () {
      [null, undefined, '', '  ', 'POINT EMPTY', 'POLYGON Z EMPTY', 'MULTIPOLYGON (EMPTY)'].forEach(function (str) {
        assert.strictEqual(parseWKT(str), null, str);
      });
    });

    it('rejects invalid WKT', function () {
      ['POINT', 'POINT (1)', 'POINT (1 2, 3 4)', 'POINT (a b)', 'POINT (1 2', 'POINT (1 2) x',
        'POINT Z (1 2)', 'LINESTRING ((1 2, 3 4))', 'POLYGON (1 2, 3 4)', 'POLYGON ((1 2, 3 4)',
        'POLYGON ((1 2,, 3 4))', '(1 2)', '30 10'].forEach(function (str) {
        assert.throws(() => parseWKT(str), /Unable to parse WKT/, str);
      });
      assert.throws(() => parseWKT('CURVEPOLYGON ((1 2, 3 4))'), /Unsupported WKT geometry type: CURVEPOLYGON/);
      assert.throws(() => parseWKT(12), /expected a string/);
    });
  });

  describe('-each', function () {
    var csv = 'id,WKT\na,"POLYGON ((0 0, 9 0, 9 9, 0 0))"\nb,\nc,"POLYGON ((20 0, 29 0, 29 9, 20 0))"';

    it('converts a CSV column to geometry and back', async function () {
      var out = await api.applyCommands(
        `-i data.csv -each 'this.geometry = parse_wkt(WKT)' -drop fields=WKT -o geo.json format=geojson
          -each 'WKT = format_wkt(this.geometry)' -o out.csv`, {'data.csv': csv});
      var features = JSON.parse(out['geo.json']).features;
      assert.deepEqual(features.map(f => f.geometry && f.geometry.type), ['Polygon', null, 'Polygon']);
      assert.deepEqual(features.map(f => f.properties), [{id: 'a'}, {id: 'b'}, {id: 'c'}]);
      assert.equal(String(out['out.csv']), csv);
    });

    it('shows an error if there are several geometry types', async function () {
      var mixed = 'WKT\nPOINT (1 2)\n"LINESTRING (1 2, 3 4)"';
      await assert.rejects(
        api.applyCommands(`-i data.csv -each 'this.geometry = parse_wkt(WKT)' -o`, {'data.csv': mixed}),
        /several types of geometry/);
    });
  });
});
