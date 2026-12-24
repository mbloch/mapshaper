import assert from 'assert';
import api from '../mapshaper.js';

// a grid of points, with one point per unit of distance
function grid(cols, rows, opts) {
  var o = Object.assign({x: 0, y: 0, size: 1, skip: null}, opts);
  var points = [];
  for (var c=0; c<cols; c++) {
    for (var r=0; r<rows; r++) {
      if (o.skip && o.skip(c, r)) continue;
      points.push([o.x + c * o.size, o.y + r * o.size]);
    }
  }
  return points;
}

function toGeoJSON(points) {
  return {
    type: 'FeatureCollection',
    features: points.map(function(p, i) {
      return {
        type: 'Feature',
        properties: {id: i},
        geometry: p && {type: 'Point', coordinates: p}
      };
    })
  };
}

async function run(points, cmd) {
  var out = await api.applyCommands('-i points.json ' + cmd + ' -o out.json geojson-type=FeatureCollection',
    {'points.json': toGeoJSON(points)});
  return JSON.parse(out['out.json']).features;
}

function ringArea(ring) {
  var sum = 0;
  for (var i=1; i<ring.length; i++) {
    sum += ring[i-1][0] * ring[i][1] - ring[i][0] * ring[i-1][1];
  }
  return Math.abs(sum / 2);
}

function getArea(geom) {
  var polygons = geom.type == 'Polygon' ? [geom.coordinates] : geom.coordinates;
  return polygons.reduce(function(sum, rings) {
    return sum + ringArea(rings[0]) - rings.slice(1).reduce((memo, ring) => memo + ringArea(ring), 0);
  }, 0);
}

var UTM = '-proj init=EPSG:32633 ';
var origin = {x: 500000, y: 4000000};

describe('-alpha-shapes', function () {

  it('converts a group of points to a polygon', async function() {
    var features = await run(grid(5, 4, {x: 1000}), '-alpha-shapes interval=1.5');
    assert.equal(features.length, 1);
    assert.equal(features[0].geometry.type, 'Polygon');
    assert.equal(features[0].geometry.coordinates.length, 1);
    assert.equal(getArea(features[0].geometry), 12);
  })

  it('separate groups become parts of one feature', async function() {
    var points = grid(3, 3, {x: 1000}).concat(grid(3, 3, {x: 2000}));
    var features = await run(points, '-alpha-shapes interval=1.5');
    assert.equal(features.length, 1);
    assert.equal(features[0].geometry.type, 'MultiPolygon');
    assert.equal(features[0].geometry.coordinates.length, 2);
    assert.equal(getArea(features[0].geometry), 8);
  })

  it('holes are retained', async function() {
    var points = grid(8, 8, {x: 1000, skip: (c, r) => c > 1 && c < 6 && r > 1 && r < 6});
    var features = await run(points, '-alpha-shapes interval=1.5');
    var geom = features[0].geometry;
    assert.equal(geom.type, 'Polygon');
    assert.equal(geom.coordinates.length, 2);
    // the triangles cut across the corners of the empty area
    assert.equal(getArea(geom), 49 - 25 + 4 * 0.5);
  })

  it('ignores null geometry and duplicate points', async function() {
    var points = [null].concat(grid(3, 3, {x: 1000}), [null], grid(3, 3, {x: 1000}));
    var features = await run(points, '-alpha-shapes interval=1.5');
    assert.equal(getArea(features[0].geometry), 4);
  })

  describe('interval= option', function() {
    it('lat-long data: accepts units and defaults to meters', async function() {
      // points are about 1.1 km apart; diagonals are about 1.6 km
      var points = grid(4, 4, {size: 0.01});
      var a = await run(points, '-alpha-shapes interval=2km');
      var b = await run(points, '-alpha-shapes interval=2000');
      assert.deepEqual(a, b);
      assert(Math.abs(getArea(a[0].geometry) - 0.0009) < 1e-9);
      assert.equal((await run(points, '-alpha-shapes interval=1km')).length, 0);
    })

    it('projected data: units are converted to CRS units', async function() {
      var points = grid(4, 4, Object.assign({size: 1000}, origin));
      var a = await run(points, UTM + '-alpha-shapes interval=2km');
      var b = await run(points, UTM + '-alpha-shapes interval=2000');
      assert.deepEqual(a, b);
      assert.equal(a.length, 1);
    })

    it('projected data in feet: a unitless interval is in meters', async function() {
      // 1000-foot spacing; diagonals are about 431 meters
      var points = grid(4, 4, {x: 900000, y: 200000, size: 1000});
      var proj = '-proj init=EPSG:2263 ';
      assert.equal((await run(points, proj + '-alpha-shapes interval=440')).length, 1);
      assert.equal((await run(points, proj + '-alpha-shapes interval=1500ft')).length, 1);
      assert.equal((await run(points, proj + '-alpha-shapes interval=400')).length, 0);
    })

    it('unknown projection: units are rejected', async function() {
      await assert.rejects(run(grid(3, 3, {x: 1000}), '-alpha-shapes interval=2km'),
        {name: 'UserError', message: /Unable to convert/});
    })

    it('must be a positive number', async function() {
      var points = grid(3, 3, {x: 1000});
      await assert.rejects(run(points, '-alpha-shapes'), {name: 'UserError', message: /requires an interval=/});
      await assert.rejects(run(points, '-alpha-shapes interval=0'), {name: 'UserError', message: /greater than 0/});
      await assert.rejects(run(points, '-alpha-shapes interval=-1'), {name: 'UserError', message: /greater than 0/});
      await assert.rejects(run(points, '-alpha-shapes interval=abc'), {name: 'UserError', message: /Invalid parameter/});
    })
  })

  describe('empty output', function() {
    async function testEmpty(points, interval) {
      var out = await api.applyCommands('-i points.json -alpha-shapes interval=' + interval +
        ' -info save-to=info -o out.json geojson-type=FeatureCollection', {'points.json': toGeoJSON(points)});
      var info = JSON.parse(out['info.json'])[0];
      assert.deepEqual(JSON.parse(out['out.json']).features, []);
      assert.equal(info.geometry_type, 'polygon');
      assert.equal(info.layer_name, 'points');
    }

    it('interval is too small', () => testEmpty(grid(3, 3, {x: 1000}), 0.5));
    it('one point', () => testEmpty([[1000, 0]], 10));
    it('two points', () => testEmpty([[1000, 0], [1001, 0]], 10));
    it('points on a line', () => testEmpty(grid(5, 1, {x: 1000}), 10));
    it('identical points', () => testEmpty([[1000, 0], [1000, 0], [1000, 0], [1000, 0]], 10));
    it('only null geometry', async function() {
      var points = [[1000, 0], null];
      assert.deepEqual(await run(points, "-filter 'this.isNull' -alpha-shapes interval=10"), []);
    })
  })

  it('+ and name= options', async function() {
    var out = await api.applyCommands('-i points.json -alpha-shapes + name=hull interval=1.5 -o target=*',
      {'points.json': toGeoJSON(grid(3, 3, {x: 1000}))});
    assert.deepEqual(Object.keys(out).sort(), ['hull.json', 'points.json']);
    assert.equal(JSON.parse(out['points.json']).features.length, 9);
    assert.equal(getArea(JSON.parse(out['hull.json']).geometries[0]), 4);
  })

  it('multiple target layers can be merged into a layer with several features', async function() {
    var points = grid(3, 3, {x: 1000}).concat(grid(3, 3, {x: 2000}));
    var features = await run(points, "-each 'grp = id < 9 ? \"a\" : \"b\"' -split grp " +
      "-alpha-shapes target=* interval=1.5 -merge-layers target=*");
    assert.equal(features.length, 2);
    assert.deepEqual(features.map(f => getArea(f.geometry)), [4, 4]);
  })

  it('error if the layer does not contain points', async function() {
    await assert.rejects(run(grid(3, 3, {x: 1000}), '-alpha-shapes interval=1.5 -alpha-shapes interval=1'),
      {name: 'UserError', message: /Expected a point layer/});
  })
})
