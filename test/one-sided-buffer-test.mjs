import assert from 'assert';
import api from '../mapshaper.js';
import { getSegmentLimit, getBendLimit, restoreCriticalVertices } from '../src/buffer/mapshaper-one-sided-outline.mjs';

// (coordinates are large enough to be interpreted as projected coordinates)
var shapes = {
  hairpin: {radius: 8000, coords: [[0, 0], [20, 0], [20, 5], [0, 5]]},
  hook: {radius: 8000, coords: [[0, 0], [30, 0], [30, 5], [25, 5]]},
  zigzag: {radius: 8000, coords: [[0, 0], [10, 8], [14, -2], [20, 8], [26, -2], [36, 4]]},
  crossing: {radius: 5000, coords: [[0, 0], [20, 0], [28, 8], [20, 16], [12, 8], [20, -14]]},
  spiral: {radius: 8000, coords: [[14, 3], [0, 3], [-6, 12], [6, 20], [20, 14], [20, -12]]},
  ring: {radius: 3000, coords: [[0, 0], [0, 10], [10, 10], [10, 0], [0, 0]]}
};

Object.keys(shapes).forEach(function(name) {
  shapes[name].coords = shapes[name].coords.map(function(p) {
    return [p[0] * 1000, p[1] * 1000];
  });
});

async function run(coords, args) {
  var input = {type: 'LineString', coordinates: coords};
  var out = await api.applyCommands('-i line.json -buffer ' + args + ' -o format=geojson out.json',
    {'line.json': input});
  var json = JSON.parse(out['out.json']);
  return json.geometries ? json.geometries[0] || null : json.features[0].geometry;
}

function getPolygons(geom) {
  if (!geom) return [];
  return geom.type == 'Polygon' ? [geom.coordinates] : geom.coordinates;
}

function getLines(geom) {
  if (!geom) return [];
  return geom.type == 'LineString' ? [geom.coordinates] : geom.coordinates;
}

function getArea(geom) {
  return getPolygons(geom).reduce(function(memo, rings) {
    return memo + rings.reduce(function(sum, ring, i) {
      return sum + Math.abs(getRingArea(ring)) * (i === 0 ? 1 : -1);
    }, 0);
  }, 0);
}

function getRingArea(ring) {
  var sum = 0;
  for (var i = 1; i < ring.length; i++) {
    sum += ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1];
  }
  return sum / 2;
}

function isInside(p, geom) {
  return getPolygons(geom).some(function(rings) {
    return rings.reduce(function(inside, ring) {
      for (var i = 1; i < ring.length; i++) {
        var a = ring[i - 1], b = ring[i];
        if (a[1] > p[1] != b[1] > p[1] &&
          p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
      }
      return inside;
    }, false);
  });
}

function getDistance(p, coords) {
  var min = Infinity;
  for (var i = 1; i < coords.length; i++) {
    var a = coords[i - 1], b = coords[i];
    var dx = b[0] - a[0], dy = b[1] - a[1];
    var t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy);
    t = Math.max(0, Math.min(1, t));
    min = Math.min(min, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy));
  }
  return min;
}

// Get points at a small distance to the left (or right) of a line
function getSidePoints(coords, offset) {
  var points = [];
  for (var i = 1; i < coords.length; i++) {
    var a = coords[i - 1], b = coords[i];
    var dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
    for (var t = 0.05; t < 1; t += 0.1) {
      points.push([a[0] + dx * t - dy / len * offset, a[1] + dy * t + dx / len * offset]);
    }
  }
  return points;
}

describe('one-sided buffers', function () {

  Object.keys(shapes).forEach(function(name) {
    var coords = shapes[name].coords;
    var radius = shapes[name].radius;

    ['', ' tolerance=0'].forEach(function(opt) {
      it(name + ': left and right buffers add up to a two-sided buffer' + opt, async function () {
        var left = await run(coords, radius + ' left cap-style=round' + opt);
        var right = await run(coords, radius + ' right cap-style=round' + opt);
        var both = await run(coords, radius + opt);
        var ratio = (getArea(left) + getArea(right)) / getArea(both);
        // (one-sided buffers can overlap if they extend past the end of a line)
        assert(ratio > 0.999, 'ratio: ' + ratio);
        if (name == 'zigzag' || name == 'ring') assert(ratio < 1.001, 'ratio: ' + ratio);
      });
    });

    it(name + ': buffer is next to one side of the line only', async function () {
      var left = await run(coords, radius + ' left');
      var right = await run(coords, radius + ' right');
      getSidePoints(coords, 20).forEach(function(p) {
        assert.equal(isInside(p, left), true);
        assert.equal(isInside(p, right), false);
      });
      getSidePoints(coords, -20).forEach(function(p) {
        assert.equal(isInside(p, left), false);
        assert.equal(isInside(p, right), true);
      });
    });

    it(name + ': reversing a line has the same effect as switching sides', async function () {
      var a = await run(coords, radius + ' left');
      var b = await run(coords.slice().reverse(), radius + ' right');
      assert(Math.abs(getArea(a) / getArea(b) - 1) < 1e-6);
    });

    it(name + ': offset lines are at the buffer distance', async function () {
      for (var side of ['left', 'right']) {
        var lines = getLines(await run(coords, radius + ' offset-' + side));
        lines.forEach(function(line) {
          line.forEach(function(p) {
            var dist = getDistance(p, coords);
            var ends = [coords[0], coords[coords.length - 1]];
            var endDist = Math.min.apply(null, ends.map(function(p2) {
              return Math.hypot(p[0] - p2[0], p[1] - p2[1]);
            }));
            assert(dist < radius * 1.001);
            // (offset lines can pass by the end of the source line)
            assert(dist > radius * 0.985 || endDist < dist * 1.001);
          });
        });
      }
    });
  });

  it('extends halfway between the left and right sides of a line', async function () {
    // the left side of the first segment faces the right side of the third segment
    var coords = [[0, 0], [20000, 0], [30000, 10000], [20000, 20000], [40000, 30000],
      [40000, -10000], [0, -4000]];
    var geom = await run(coords, '5000 right');
    assert.equal(isInside([10000, -2000], geom), true);
    assert.equal(isInside([10000, -3000], geom), true); // both are right sides
    coords = [[0, 0], [20000, 0], [20000, -8000], [-8000, -8000], [-8000, 4000], [15000, 4000]];
    var left = await run(coords, '5000 left');
    var right = await run(coords, '5000 right');
    assert.equal(isInside([10000, 1900], left), true);
    assert.equal(isInside([10000, 2100], left), false);
    assert.equal(isInside([10000, 1900], right), false);
    assert.equal(isInside([10000, 2100], right), true);
  });

  it('a hook at the end of a line does not remove the offset line', async function () {
    var geom = await run(shapes.hook.coords, '4000 offset-left');
    var line = getLines(geom)[0];
    assert.equal(getLines(geom).length, 1);
    assert.deepEqual(line[0].map(Math.round), [0, 4000]);
    assert(line[line.length - 1][0] > 20000);
  });

  it('a loop that is smaller than the simplification tolerance has the same effect', async function () {
    // the line turns left around a tiny loop at the end of a spike
    var coords = [[0, 0], [20000, 0], [20010, 10], [20000, 20], [19990, 10], [20001, -1],
      [40000, -300]];
    var a = await run(coords, '10000 left');
    var b = await run(coords, '10000 left tolerance=0');
    assert(Math.abs(getArea(a) / getArea(b) - 1) < 0.02);
  });

  it('attributes are retained and empty features are not removed', async function () {
    var input = {type: 'FeatureCollection', features: [
      {type: 'Feature', properties: {id: 'a'}, geometry:
        {type: 'LineString', coordinates: [[0, 0], [10000, 0]]}},
      {type: 'Feature', properties: {id: 'b'}, geometry: null},
      {type: 'Feature', properties: {id: 'c'}, geometry:
        {type: 'MultiLineString', coordinates: [[[0, 5000], [10000, 5000]], [[0, 9000], [10000, 9000]]]}}
    ]};
    for (var opt of ['left', 'offset-left']) {
      var out = await api.applyCommands('-i lines.json -buffer 1000 ' + opt + ' -o out.json',
        {'lines.json': input});
      var features = JSON.parse(out['out.json']).features;
      assert.deepEqual(features.map(function(f) { return f.properties.id; }), ['a', 'b', 'c']);
      assert.equal(features[1].geometry, null);
      assert.equal(features[2].geometry.coordinates.length, 2);
    }
  });

  it('left and right options require a polyline layer', async function () {
    var input = {type: 'Point', coordinates: [5000, 5000]};
    await assert.rejects(api.applyCommands('-i point.json -buffer 1000 left -o out.json',
      {'point.json': input}), /polyline/);
  });

  it('offset lines support the geodesic option', async function () {
    // the scale of Web Mercator is 2 at 60 degrees north
    var y = 8399737.89;
    var input = {type: 'LineString', coordinates: [[0, y], [1000, y]]};
    for (var opt of ['', ' geodesic']) {
      var out = await api.applyCommands('-i line.json -proj init=webmercator crs=webmercator -buffer 1000 offset-left' +
        opt + ' -o format=geojson out.json', {'line.json': input});
      var json = JSON.parse(out['out.json']);
      var geom = json.geometries ? json.geometries[0] : json.features[0].geometry;
      var dist = geom.coordinates[0][1] - y;
      assert(Math.abs(dist - (opt ? 2000 : 1000)) < 10, 'distance: ' + dist);
    }
  });

  it('lines that cross the antimeridian', async function () {
    var coords = [[178, 10], [180, 12], [-178, 13], [-177, 9]];
    var sum = getArea(await run(coords, '200km left cap-style=round')) +
      getArea(await run(coords, '200km right cap-style=round'));
    assert(Math.abs(sum / getArea(await run(coords, '200km')) - 1) < 0.001);
    getLines(await run(coords, '200km offset-left')).forEach(function(line) {
      line.forEach(function(p, i) {
        assert(Math.abs(p[0]) <= 180);
        assert(i === 0 || Math.abs(p[0] - line[i - 1][0]) < 10);
      });
    });
  });
});

describe('mapshaper-one-sided-outline.mjs', function () {

  function getSegment(a, b, prev) {
    var len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return {a: a, b: b, length: len, ux: (b[0] - a[0]) / len, uy: (b[1] - a[1]) / len,
      prev: prev || null};
  }

  function getRay(p, dx, dy, length) {
    var len = Math.hypot(dx, dy);
    return {x: p[0], y: p[1], dx: dx / len, dy: dy / len, length: length};
  }

  function near(a, b) {
    assert(Math.abs(a - b) < 1e-3, a + ' != ' + b);
  }

  describe('getSegmentLimit()', function () {
    // this segment goes east, so its right side is to the south
    var seg = getSegment([0, 0], [10, 0]);

    it('ray stops halfway to the right side of a segment', function () {
      near(getSegmentLimit(getRay([5, -4], 0, 1, 20), seg), 2);
    });

    it('ray stops at the left side of a segment', function () {
      near(getSegmentLimit(getRay([5, 4], 0, -1, 20), seg), 4);
    });

    it('ray stops before the left side of a simplified segment', function () {
      near(getSegmentLimit(getRay([5, 4], 0, -1, 20), seg, 0.01), 3.8);
      near(getSegmentLimit(getRay([5, 0.1], 0, -1, 20), seg, 0.01), 0.055);
    });

    it('ray does not stop if it passes the end of a segment', function () {
      assert.equal(getSegmentLimit(getRay([11, 4], 0, -1, 20), seg), Infinity);
    });

    it('ray does not stop if it moves to the left side before reaching a segment', function () {
      assert.equal(getSegmentLimit(getRay([-5, -1], 1, 1, 20), seg), Infinity);
    });

    it('ray does not stop if the limit is past its end', function () {
      assert(getSegmentLimit(getRay([5, -4], 0, 1, 1), seg) >= 1);
    });
  });

  describe('getBendLimit()', function () {
    it('ray stops halfway to the outside of a left bend', function () {
      var seg1 = getSegment([-10, 10], [0, 0]);
      var seg2 = getSegment([0, 0], [10, 10], seg1);
      near(getBendLimit(getRay([0, -6], 0, 1, 20), seg2), 3);
      assert.equal(getBendLimit(getRay([0, -6], 0, -1, 20), seg2), Infinity);
    });
  });

  describe('restoreCriticalVertices()', function () {
    it('vertices are not restored if simplification has no effect on topology', function () {
      var line = [[0, 0], [5, 1], [10, 0], [20, 0]];
      var simple = [line[0], line[2], line[3]];
      assert.deepEqual(restoreCriticalVertices([simple], [line]), [simple]);
    });

    it('restores a bend that goes around another part', function () {
      var line = [[0, 0], [5, 1], [10, 0], [20, 0]];
      var line2 = [[5, 0.5], [5, -10]];
      assert.deepEqual(restoreCriticalVertices([[line[0], line[2], line[3]], line2],
        [line, line2]), [line, line2]);
    });

    it('restores a loop', function () {
      var line = [[0, 0], [10, 0], [11, 1], [10, 2], [9, 1], [10.1, -0.1], [20, 0]];
      assert.deepEqual(restoreCriticalVertices([[line[0], line[6]]], [line]), [line]);
    });

    it('restores vertices next to a place where a line crosses itself', function () {
      var line = [[0, 0], [10, 1], [20, 0], [20, 10], [5, 10], [5, -10]];
      var simple = line.slice(0, 1).concat(line.slice(2));
      assert.deepEqual(restoreCriticalVertices([simple], [line]), [line]);
    });
  });
});
