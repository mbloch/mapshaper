import assert from 'assert';
import api from '../mapshaper.js';
import {
  getEnclosingCircle,
  getSphericalEnclosingCircle
} from '../src/geom/mapshaper-enclosing-circle';
import { greatCircleDistance } from '../src/geom/mapshaper-basic-geom';

function almostEqual(a, b, tolerance) {
  assert(Math.abs(a - b) <= tolerance, a + ' != ' + b);
}

function getRandom() {
  var seed = 7;
  return function(min, max) {
    seed = seed * 16807 % 2147483647;
    return min + (max - min) * seed / 2147483647;
  };
}

function getPoints(n, bbox, random) {
  var points = [];
  for (var i=0; i<n; i++) {
    points.push([random(bbox[0], bbox[2]), random(bbox[1], bbox[3])]);
  }
  return points;
}

// Test that no nearby center gives a smaller circle
function assertIsSmallest(points, circle, distance, step) {
  function getRadius(x, y) {
    return Math.max(...points.map(function(p) { return distance(x, y, p[0], p[1]); }));
  }
  var r = getRadius(...circle.center);
  for (var i=0; i<16; i++) {
    var a = i / 16 * Math.PI * 2;
    var r2 = getRadius(circle.center[0] + Math.cos(a) * step, circle.center[1] + Math.sin(a) * step);
    assert(r2 >= r * (1 - 1e-9), 'found a smaller circle');
  }
}

function layer(type, coordinates, properties) {
  return {type: 'Feature', properties: properties || {id: 'x'}, geometry: {type: type, coordinates: coordinates}};
}

async function run(cmd, features) {
  var input = features ? {'in.json': {type: 'FeatureCollection', features: features}} : {};
  var out = await api.applyCommands(cmd, input);
  return JSON.parse(out['out.json']);
}

function getRings(geom) {
  return geom.type == 'Polygon' ? geom.coordinates : geom.coordinates.flat();
}

function getBBox(geom) {
  var points = getRings(geom).flat();
  var xx = points.map(function(p) { return p[0]; });
  var yy = points.map(function(p) { return p[1]; });
  return [Math.min(...xx), Math.min(...yy), Math.max(...xx), Math.max(...yy)];
}

describe('mapshaper-enclosing-circle.mjs', function() {
  it('simple cases', function() {
    assert.equal(getEnclosingCircle([]), null);
    assert.deepEqual(getEnclosingCircle([[1, 2]]), {center: [1, 2], radius: 0});
    assert.deepEqual(getEnclosingCircle([[1, 2], [1, 2]]), {center: [1, 2], radius: 0});
    assert.deepEqual(getEnclosingCircle([[0, 0], [2, 0]]), {center: [1, 0], radius: 1});
    assert.deepEqual(getEnclosingCircle([[0, 0], [1, 0], [2, 0], [4, 0]]), {center: [2, 0], radius: 2});
  });

  it('planar circles are the smallest that enclose the points', function() {
    var random = getRandom();
    for (var i=0; i<200; i++) {
      var points = getPoints(2 + i % 30, [-100, 0, 500, 200], random);
      assertIsSmallest(points, getEnclosingCircle(points), function(a, b, c, d) {
        return Math.hypot(a - c, b - d);
      }, 0.01);
    }
  });

  it('spherical circles are the smallest that enclose the points', function() {
    var random = getRandom();
    var boxes = [[-10, -10, 40, 30], [100, 50, 260, 89], [2, 48, 2.001, 48.001], [-180, -90, 180, -50]];
    for (var i=0; i<200; i++) {
      var box = boxes[i % 4];
      var points = getPoints(2 + i % 30, box, random);
      var circle = getSphericalEnclosingCircle(points);
      assertIsSmallest(points, circle, greatCircleDistance, (box[3] - box[1]) / 1e4);
    }
  });

  it('returns null if points do not fit inside a hemisphere', function() {
    assert.equal(getSphericalEnclosingCircle([[0, 0], [180, 0]]), null);
    assert.equal(getSphericalEnclosingCircle([[0, 0], [120, 0], [-120, 0]]), null);
    assert.equal(getSphericalEnclosingCircle([[0, 0], [120, 10], [-120, 10], [0, -80]]), null);
  });

  it('worldwide points are rejected quickly', function() {
    var points = getPoints(20000, [-180, -90, 180, 90], getRandom());
    var start = Date.now();
    assert.equal(getSphericalEnclosingCircle(points), null);
    assert(Date.now() - start < 1000);
  });
});

describe('-circles', function() {
  // (coordinates outside the lat-long range)
  var square = layer('Polygon', [[[1000, 1000], [1000, 1200], [1200, 1200], [1200, 1000], [1000, 1000]]], {id: 'a'});
  var line = layer('LineString', [[2000, 0], [2000, 400]], {id: 'b'});
  var square2 = layer('Polygon', [[[2000, 1000], [2000, 1200], [2200, 1200], [2200, 1000], [2000, 1000]]], {id: 'c'});

  it('creates a circle around each feature and keeps attributes', async function() {
    var json = await run('-i in.json -circles -o out.json', [square, square2]);
    assert.deepEqual(json.features.map(function(f) { return f.properties; }), [{id: 'a'}, {id: 'c'}]);
    var bbox = getBBox(json.features[0].geometry);
    var r = Math.hypot(100, 100);
    almostEqual(bbox[0], 1100 - r, 0.2);
    almostEqual(bbox[3], 1100 + r, 0.2);
  });

  it('source features are inside the circle, not just its vertices', async function() {
    for (var opts of ['', 'vertices=8', 'single']) {
      var json = await run('-i in.json -circles + name=c ' + opts +
        ' -erase target=in c -o target=in out.json', [square]);
      assert.equal((json.features || json.geometries).length, 0);
    }
  });

  it('offset= is a distance or a percentage of the diameter', async function() {
    var a = await run('-i in.json -circles offset=50 -o out.json', [line]);
    var b = await run('-i in.json -circles offset=10% -o out.json', [line]);
    almostEqual(getBBox(a.features[0].geometry)[3], 450, 0.5);
    almostEqual(getBBox(b.features[0].geometry)[3], 440, 0.5);
  });

  it('radius= can be a distance or an expression', async function() {
    var json = await run('-i in.json -circles radius="id == \'a\' ? 10 : 20" -o out.json', [square, square2]);
    almostEqual(getBBox(json.features[0].geometry)[2], 1110, 0.1);
    almostEqual(getBBox(json.features[1].geometry)[2], 2120, 0.1);
  });

  it('single creates one circle around all features', async function() {
    var json = await run('-i in.json -circles single -o out.json', [square, square2]);
    assert.equal(json.geometries.length, 1);
    almostEqual(getBBox(json.geometries[0])[0], 1600 - Math.hypot(600, 100), 0.1);
  });

  it('+ adds a new layer', async function() {
    var out = await api.applyCommands('-i in.json -circles single + -o target=* format=geojson',
      {'in.json': {type: 'FeatureCollection', features: [square]}});
    assert.deepEqual(Object.keys(out).sort(), ['circle.json', 'in.json']);
    assert.equal(JSON.parse(out['in.json']).features[0].geometry.type, 'Polygon');
  });

  it('point features require a radius', async function() {
    var points = [layer('Point', [10, 10])];
    await assert.rejects(run('-i in.json -circles -o out.json', points), /require a radius/);
    var json = await run('-i in.json -circles radius=100km -o out.json', points);
    assert.equal(json.features[0].geometry.type, 'Polygon');
  });

  it('center= creates a geodesic circle without a target layer', async function() {
    var json = await run('-circles center=2.35,48.85 radius=2000km -o out.json');
    var dist = api.geom.greatCircleDistance;
    getRings(json.geometries[0])[0].forEach(function(p) {
      almostEqual(dist(2.35, 48.85, p[0], p[1]), 2e6, 1e4);
    });
  });

  it('center= can be used to clip a layer', async function() {
    var json = await run('-i in.json -circles center=0,0 radius=100km name=circle -clip target=in circle -o target=in out.json',
      [layer('LineString', [[-10, 0], [10, 0]])]);
    almostEqual(json.features[0].geometry.coordinates[0][0], -0.898, 0.01);
  });

  it('center= errors', async function() {
    await assert.rejects(run('-circles center=0,0 -o out.json'), /requires a radius/);
    await assert.rejects(run('-circles center=0 radius=1km -o out.json'), /pair of coordinates/);
  });

  it('a lat-long circle is divided at the antimeridian', async function() {
    var json = await run('-i in.json -circles -o out.json', [
      layer('MultiPoint', [[178, -18], [-178, -18]])]);
    var geom = json.features[0].geometry;
    assert.equal(geom.type, 'MultiPolygon');
    geom.coordinates.forEach(function(rings) {
      var bbox = getBBox({type: 'Polygon', coordinates: rings});
      assert(bbox[2] - bbox[0] < 3);
    });
  });

  it('a lat-long circle around a pole extends to the pole', async function() {
    var json = await run('-circles center=20,80 radius=2000km -o out.json');
    var bbox = getBBox(json.geometries[0]);
    assert.deepEqual([bbox[0], bbox[2], bbox[3]], [-180, 180, 90]);
  });

  it('error if lat-long features do not fit inside a hemisphere', async function() {
    await assert.rejects(run('-i in.json -circles single -o out.json', [
      layer('Point', [0, 0]), layer('Point', [120, 0]), layer('Point', [-120, 0])]),
      /more than half of the globe/);
  });

  it('projected layers: planar by default, ground distance with geodesic', async function() {
    var points = [layer('Point', [0, 60])];
    var cmd = '-i in.json -proj webmercator -circles radius=100km OPT -o out.json';
    var a = getBBox((await run(cmd.replace('OPT', ''), points)).features[0].geometry);
    var b = getBBox((await run(cmd.replace('OPT', 'geodesic'), points)).features[0].geometry);
    almostEqual(a[2] - a[0], 2e5, 300);
    almostEqual(b[2] - b[0], 4e5, 4000);
  });
});
