import api from '../mapshaper.js';
import assert from 'assert';

// Regression tests for errors found by comparing buffers to a brute-force
// distance calculation.

async function buffer(geom, args, pre) {
  var out = await api.applyCommands(
    `-i in.json ${pre || ''} -buffer ${args} -each "A = this.area" -o out.json format=geojson`,
    {'in.json': geom});
  return JSON.parse(out['out.json']).features || [];
}

// Areas are in square meters or source units (projected data)
async function getArea(geom, args, pre) {
  var features = await buffer(geom, args, pre);
  return features.reduce((sum, feat) => sum + (feat.geometry ? feat.properties.A : 0), 0);
}

function isClose(a, b, pct) {
  assert(Math.abs(a - b) <= Math.abs(b) * (pct || 0.01), `${a} is not close to ${b}`);
}

function box(x, y, w, h) {
  return [[x, y], [x, y + h], [x + w, y + h], [x + w, y], [x, y]];
}

function polygon(...rings) {
  return {type: 'Polygon', coordinates: rings};
}

function multiPolygon(...polygons) {
  return {type: 'MultiPolygon', coordinates: polygons};
}

function reversed(ring) {
  return ring.concat().reverse();
}

function wrap(geom) {
  return JSON.parse(JSON.stringify(geom), function(key, val) {
    return Array.isArray(val) && val[0] > 180 ? [val[0] - 360, val[1]] : val;
  });
}

function collection(...geoms) {
  return {type: 'FeatureCollection', features: geoms.map((geometry, i) => (
    {type: 'Feature', properties: {id: i}, geometry}))};
}

describe('buffer robustness', function () {

  describe('lines', function () {
    it('small-radius buffers have complete end caps', async function () {
      var line = {type: 'LineString', coordinates: [[1000, 0], [1100, 0]]};
      isClose(await getArea(line, '10'), 2000 + Math.PI * 100);
    });

    it('a line that doubles back has a complete tip', async function () {
      var line = {type: 'LineString',
        coordinates: [[1000, 0], [1100, 0], [1200, 0], [1100, 0], [1050, 0]]};
      isClose(await getArea(line, '10'), 4000 + Math.PI * 100);
      isClose(await getArea(line, '50'), 20000 + Math.PI * 2500);
    });

    it('a gap between a ring and an island inside it is not filled', async function () {
      var line = {type: 'MultiLineString',
        coordinates: [box(1000, 0, 100, 100), box(1030, 30, 40, 40)]};
      // ring: outside minus inside; island: the hole in the middle remains
      var expected = (100 * 100 + 400 * 5 + Math.PI * 25) - 90 * 90 +
        (40 * 40 + 160 * 5 + Math.PI * 25) - 30 * 30;
      isClose(await getArea(line, '5'), expected);
    });
  });

  describe('polygons', function () {
    it('parts disappear when they are too small to shrink', async function () {
      var geom = multiPolygon([box(1000, 0, 100, 100)], [box(1200, 0, 15, 100)]);
      isClose(await getArea(geom, '-10'), 80 * 80);
    });

    it('polygons with holes and islands', async function () {
      var geom = multiPolygon([box(1000, 0, 100, 100), reversed(box(1020, 20, 60, 60))],
        [box(1040, 40, 20, 20)]);
      isClose(await getArea(geom, '-5'), 90 * 90 - (70 * 70 - (4 - Math.PI) * 25) + 10 * 10);
      isClose(await getArea(geom, '5'), 100 * 100 + 400 * 5 + Math.PI * 25 - 50 * 50 +
        20 * 20 + 80 * 5 + Math.PI * 25);
    });

    it('parts that share an edge are shrunk as one polygon', async function () {
      var geom = multiPolygon([box(1000, 0, 50, 100)], [box(1050, 0, 50, 100)]);
      isClose(await getArea(geom, '-10'), 80 * 80);
    });

    it('overlapping parts are shrunk as one polygon', async function () {
      var geom = multiPolygon([box(1000, 0, 60, 100)], [box(1040, 0, 60, 100)]);
      isClose(await getArea(geom, '-10'), 80 * 80);
    });

    it('a hairline spike does not affect a shrunken polygon', async function () {
      var geom = polygon([[1000, 0], [1000, 100], [1100, 100], [1100, 50], [1200, 50],
        [1100, 50], [1100, 0], [1000, 0]]);
      isClose(await getArea(geom, '-10'), 80 * 80);
    });

    it('source data is not modified', async function () {
      var geom = multiPolygon([box(1000, 0, 60, 100)], [box(1040, 0, 60, 100)]);
      var out = await api.applyCommands('-i in.json -o a.json -buffer -10 + name=b -o target=in b.json',
        {'in.json': geom});
      assert.equal(String(out['b.json']), String(out['a.json']));
    });
  });

  describe('topological', function () {
    it('a lake is filled in if its polygon has a neighbor', async function () {
      var data = collection(
        polygon(box(1000, 0, 100, 100), reversed(box(1040, 40, 20, 20))),
        polygon(box(1100, 0, 100, 100)));
      var features = await buffer(data, '15 topological');
      assert.equal(features.length, 2);
      assert(features.every(feat => feat.geometry.type == 'Polygon' &&
        feat.geometry.coordinates.length == 1));
    });

    // two polygons with a shared border that ends at [1100, y]
    function getNeighbors(y) {
      return collection(
        polygon([[1000, 0], [1000, 100], [1100, y], [1100, 0], [1000, 0]]),
        polygon([[1100, 0], [1100, y], [1200, 100], [1200, -200], [1100, 0]]));
    }

    async function testEqualAreas(data, args) {
      var features = await buffer(data, args);
      assert.equal(features.length, 2);
      isClose(features[0].properties.A, features[1].properties.A, 0.01);
    }

    it('overlap is divided equally where a border meets a straight edge', async function () {
      await testEqualAreas(getNeighbors(100), '20 topological -clip bbox=1070,100,1130,130');
    });

    it('overlap is divided equally at a corner that sticks out', async function () {
      await testEqualAreas(getNeighbors(150), '20 topological -clip bbox=1070,110,1130,180');
    });

    it('overlap is divided equally in a notch', async function () {
      await testEqualAreas(getNeighbors(50), '20 topological -clip bbox=1060,40,1140,130');
      await testEqualAreas(getNeighbors(10), '20 topological -clip bbox=1060,0,1140,130');
    });

    it('distances are correct at high latitudes', async function () {
      // polygons form a right angle at [10, 70]
      var data = collection(
        polygon([[9, 69.9], [9, 70], [10, 70], [10, 69.9], [9, 69.9]]),
        polygon([[10, 69.9], [10, 70], [10, 70.3], [11, 70.3], [11, 69.9], [10, 69.9]]));
      var w = 0.06 / Math.cos(70 * Math.PI / 180);
      await testEqualAreas(data, `5km topological -clip bbox=${10 - w},70,10,70.06`);
    });
  });

  describe('fill-gaps', function () {
    it('small polygons are not removed', async function () {
      // a thin polygon on the edge of a wide lake
      var data = collection(
        polygon([[1000, 0], [1000, 1000], [2000, 1000], [2000, 0], [1000, 0]],
          [[1300, 300], [1700, 300], [1700, 700], [1300, 700], [1300, 300]]),
        polygon([[1300, 300], [1300, 320], [1700, 320], [1700, 300], [1300, 300]]));
      var features = await buffer(data, '20 fill-gaps');
      assert.deepEqual(features.map(feat => feat.properties.id), [0, 1]);
      isClose(features[1].properties.A, 8000);
    });

    it('projected data close to the origin', async function () {
      var data = collection(polygon(box(0, 0, 10, 10)), polygon(box(10.2, 0, 10, 10)));
      var features = await buffer(data, '1 fill-gaps', '-proj init=webmercator');
      assert.equal(features.length, 2);
    });
  });

  describe('antimeridian', function () {
    var ring = lon => box(lon - 1, 0, 2, 1);
    var hole = lon => reversed(box(lon - 0.5, 0.3, 1, 0.4));

    it('polygon that is divided at the antimeridian', async function () {
      var split = multiPolygon([box(179, 0, 1, 1)], [box(-180, 0, 1, 1)]);
      isClose(await getArea(split, '-20km'), await getArea(polygon(ring(0)), '-20km'), 1e-4);
      isClose(await getArea(split, '20km'), await getArea(polygon(ring(0)), '20km'), 1e-4);
    });

    it('polygon and hole that cross the antimeridian', async function () {
      var crossing = wrap(polygon(ring(180), hole(180)));
      var expected = polygon(ring(0), hole(0));
      isClose(await getArea(crossing, '10km'), await getArea(expected, '10km'), 1e-4);
      isClose(await getArea(crossing, '-10km'), await getArea(expected, '-10km'), 1e-4);
    });

    it('polygon with a part that is past the antimeridian', async function () {
      var get = lon => multiPolygon([ring(lon)], [box(lon + 2, 0, 1, 1)]);
      isClose(await getArea(wrap(get(180)), '10km'), await getArea(get(0), '10km'), 1e-4);
      isClose(await getArea(wrap(get(180)), '-10km'), await getArea(get(0), '-10km'), 1e-4);
    });

    it('closed line that crosses the antimeridian', async function () {
      var get = lon => ({type: 'LineString', coordinates: ring(lon)});
      isClose(await getArea(wrap(get(180)), '20km'), await getArea(get(0), '20km'), 1e-4);
      isClose(await getArea(wrap(get(180)), '20km left'), await getArea(get(0), '20km left'), 1e-4);
    });

    it('buffers of a divided line do not overlap', async function () {
      var split = {type: 'MultiLineString',
        coordinates: [[[179, 0], [180, 0.5]], [[-180, 0.5], [-179, 1]]]};
      var line = {type: 'LineString', coordinates: [[-1, 0], [0, 0.5], [1, 1]]};
      isClose(await getArea(split, '20km'), await getArea(line, '20km'), 1e-3);
    });
  });
});
