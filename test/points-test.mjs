import assert from 'assert';
import api from '../mapshaper.js';
import {
  coordinateFromValue,
  findXField,
  findYField,
  parseWKTPoint,
  findWKTField
} from '../src/commands/mapshaper-points';
import { getPointBounds } from '../src/points/mapshaper-point-utils';

describe('mapshaper-points.js', function () {

  it ('interpolated points', function(done) {
    var a = {
      type: 'LineString',
      coordinates: [[0, 0], [300, 0], [300, 300], [300, 310], [300, 311], [300, 600]]
    };
    var expected = {
      type: 'MultiPoint',
      coordinates: [[0, 0], [200, 0], [300, 100], [300, 300], [300, 500], [300, 600]]
    };
    api.applyCommands('-i a.json -points interpolated interval=200 -o', {'a.json': a}, function(err, output) {
      var geom = JSON.parse(output['a.json']).geometries[0];
      assert.deepEqual(geom, expected);
      done();
    })
  })

  it ('interpolated points with interval in km', function(done) {
    var a = {
      type: 'LineString',
      coordinates: [[100, 100], [100, 10000]]
    };
    var expected = {
      type: 'MultiPoint',
      coordinates: [[100, 100], [100, 2100], [100, 4100], [100, 6100], [100, 8100], [100, 10000]]
    };
    var cmd = '-i a.json -proj from=webmercator -points interpolated interval=2km -o';
    api.applyCommands(cmd, {'a.json': a}, function(err, output) {
      var geom = JSON.parse(output['a.json']);
      assert.deepEqual(geom.geometries[0], expected);
      done();
    })
  })

  it ('-points command with midpoints option', function(done) {
    var a = {
      type: 'MultiLineString',
      coordinates: [[[2, 2], [3, 3], [4, 4]], [[0, 0], [0, -4]]]
    };
    var expected = {
      type: 'GeometryCollection',
      geometries: [{
        type: 'MultiPoint',
        coordinates: [[3, 3], [0, -2]]
      }]
    };
    api.applyCommands('-i a.json -points midpoints -o', {'a.json': a}, function(err, output) {
      assert.deepEqual(JSON.parse(output['a.json']), expected);
      done();
    })
  })

  it ('-points command with vertices option', function(done) {
    var a = {
      type: 'Polygon',
      coordinates: [[[2, 2], [3, 2], [2, 1], [2, 2]]]
    };
    var expected = {
      type: 'GeometryCollection',
      geometries: [{
        type: 'MultiPoint',
        coordinates: [[2, 2], [3, 2], [2, 1]]
      }]
    };
    api.applyCommands('-i a.json -points vertices -o', {'a.json': a}, function(err, output) {
      assert.deepEqual(JSON.parse(output['a.json']), expected);
      done();
    })
  })

  it ('-points command with vertices2 option', function(done) {
    var a = {
      type: 'Polygon',
      coordinates: [[[2, 2], [3, 2], [2, 1], [2, 2]]]
    };
    var expected = {
      type: 'GeometryCollection',
      geometries: [{
        type: 'MultiPoint',
        coordinates: [[2, 2], [3, 2], [2, 1], [2, 2]]
      }]
    };
    api.applyCommands('-i a.json -points vertices2 -o', {'a.json': a}, function(err, output) {
      assert.deepEqual(JSON.parse(output['a.json']), expected);
      done();
    })
  })

  describe('-points command with automatic x,y field detection', function () {
    it('identifies lat lng fields', function (done) {
      var csv = 'lat,lng\n10,10\n2,5';
      var target = {
        type: 'GeometryCollection',
        geometries: [{
          type: 'Point',
          coordinates: [10, 10]
        }, {
          type: 'Point',
          coordinates: [5, 2]
        }]
      };
      api.applyCommands('-i data.csv -points -filter-fields -o data.json', {'data.csv': csv}, function(err, data) {
        var output = JSON.parse(data['data.json']);
        assert.deepEqual(output, target);
        done();
      });
    });

    it('identifies X Y fields', function (done) {
      var csv = 'Y,X\n10,10\n2,5';
      var target = {
        type: 'GeometryCollection',
        geometries: [{
          type: 'Point',
          coordinates: [10, 10]
        }, {
          type: 'Point',
          coordinates: [5, 2]
        }]
      };
      api.applyCommands('-i data.csv -points -filter-fields -o data.json', {'data.csv': csv}, function(err, data) {
        var output = JSON.parse(data['data.json']);
        assert.deepEqual(output, target);
        done();
      });
    });


    it('error if lat and/or lng not found', function (done) {
      var csv = 'lat\n10\n2';
      api.applyCommands('-i data.csv -points -o data.json', {'data.csv': csv}, function(err, data) {
        assert(!!err);
        assert(/Missing/.test(err.message));
        done();
      });
    });

    it('detects a WKT point field when x,y fields are absent', function(done) {
      var csv = 'name,wkt\nA,"POINT (10 20)"\nB,"POINT(5 2)"';
      var target = {
        type: 'GeometryCollection',
        geometries: [{
          type: 'Point',
          coordinates: [10, 20]
        }, {
          type: 'Point',
          coordinates: [5, 2]
        }]
      };
      api.applyCommands('-i data.csv -points -filter-fields -o data.json', {'data.csv': csv}, function(err, data) {
        var output = JSON.parse(data['data.json']);
        assert.deepEqual(output, target);
        done();
      });
    });

  })

  describe('table with missing coordinates in the last row', function() {
    var csv = 'name,lat,lng\nA,50,10\nB,55,20\nC,45,30\nD,,\n';

    it('points can be projected', async function() {
      var output = await api.applyCommands('-i data.csv -points -proj webmercator -o data.json', {'data.csv': csv});
      var geoms = JSON.parse(output['data.json']).features.map(feat => feat.geometry);
      assert.deepEqual(geoms.map(geom => geom && geom.type), ['Point', 'Point', 'Point', null]);
      assert.equal(Math.round(geoms[0].coordinates[0]), 1113195);
    });

    it('points have the same positions in SVG output as they have without the last row', async function() {
      var cmd = '-i data.csv -points -style r=3 -o data.svg width=400';
      var output = await api.applyCommands(cmd, {'data.csv': csv});
      var output2 = await api.applyCommands(cmd, {'data.csv': csv.replace('D,,\n', '')});
      assert(output['data.svg'].includes('<circle cx='));
      assert.equal(output['data.svg'], output2['data.svg']);
    });
  })

  describe('getPointBounds()', function() {
    it('ignores features without geometry', function() {
      var target = [1, 2, 3, 4];
      assert.deepEqual(getPointBounds([[[1, 4]], [[3, 2]], null]).toArray(), target);
      assert.deepEqual(getPointBounds([null, [[1, 4]], null, [[3, 2]]]).toArray(), target);
    });

    it('returns empty bounds if there are no points', function() {
      assert.equal(getPointBounds([]).hasBounds(), false);
      assert.equal(getPointBounds([null, null]).hasBounds(), false);
    });
  })

  describe('findXField() and findYField()', function() {
    it('findXField()', function() {
      'LNG,LON,lon,lng,long,longitude,X,x'.split(',').forEach(function(name) {
        assert.equal(findXField([name]), name);
      });
    });

    it('findYField()', function() {
      'LATITUDE,latitude,lat,y,Y'.split(',').forEach(function(name) {
        assert.equal(findYField([name]), name);
      });
    });

  });

  describe('WKT point helpers', function() {
    it('parseWKTPoint() parses POINT forms', function() {
      assert.deepEqual(parseWKTPoint('POINT (10 20)'), [10, 20]);
      assert.deepEqual(parseWKTPoint('point(5 2)'), [5, 2]);
      assert.deepEqual(parseWKTPoint('POINT Z (1 2 3)'), [1, 2]);
      assert.equal(parseWKTPoint('LINESTRING (0 0, 1 1)'), null);
    });

    it('findWKTField() identifies likely point-wkt fields', function() {
      var records = [{geom: 'POINT (1 2)'}, {geom: 'POINT (3 4)'}, {geom: ''}];
      assert.equal(findWKTField(records, ['geom']), 'geom');
      assert.equal(findWKTField([{wkt: 'foo'}], ['wkt']), undefined);
    });
  });

  describe('coordinateFromValue()', function () {
    it('numbers are unchanged', function () {
      assert.strictEqual(coordinateFromValue(0), 0);
      assert.strictEqual(coordinateFromValue(0.1), 0.1);
    });

    it('DMS is parsed', function() {
      // more tests in dms-test.js
      assert.strictEqual(coordinateFromValue('90°30\'S'), -90.5);
    })

    it('numeric strings are parsed', function() {
      assert.strictEqual(coordinateFromValue('-12.9'), -12.9);
      assert.strictEqual(coordinateFromValue('+12.9'), 12.9);
    })

    it('non-numeric and non-finite values become NaN', function() {
      assert(isNaN(coordinateFromValue('abc')));
      assert(isNaN(coordinateFromValue(null)));
      assert(isNaN(coordinateFromValue('')));
      assert(isNaN(coordinateFromValue(Infinity)));
      assert(isNaN(coordinateFromValue(undefined)));
    })
  })

})
