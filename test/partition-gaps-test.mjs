import assert from 'assert';
import api from '../mapshaper.js';
import {
  getMinDivisibleGapWidth
} from '../src/polygons/mapshaper-partition-gaps';
import { ArcCollection } from '../src/paths/mapshaper-arcs';

// -clean divides a gap that borders three or more features so that each of them
// receives the part nearest to it, rather than one feature receiving the whole
// gap.

describe('mapshaper-partition-gaps.mjs', function () {

  describe('getMinDivisibleGapWidth()', function () {
    // Narrower than this and a gap is better given whole to one neighbor, whose
    // boundary then shifts by less than the width of the gap, than divided into
    // a hairline sliver for each of them.

    // A square ring of side @side, so that every segment is that long.
    function squareLayer(x, y, side) {
      return {
        lyr: {geometry_type: 'polygon', shapes: [[[0]]]},
        arcs: new ArcCollection([[
          [x, y], [x + side, y], [x + side, y + side], [x, y + side], [x, y]
        ]])
      };
    }

    it('is one hundredth of the distance between vertices', function () {
      var o = squareLayer(1e6, 1e6, 10);
      assert.strictEqual(getMinDivisibleGapWidth(o.lyr, o.arcs), 0.1);
    })

    it('follows the scale of the data', function () {
      var coarse = squareLayer(1e6, 1e6, 1000);
      assert.strictEqual(getMinDivisibleGapWidth(coarse.lyr, coarse.arcs), 10);
    })

    it('is measured in coordinate units for geographic coordinates', function () {
      // Segment lengths are measured in meters there, but the caller compares
      // the result against widths measured in degrees.
      var o = squareLayer(0, 0, 0.001);
      var width = getMinDivisibleGapWidth(o.lyr, o.arcs);
      assert.ok(Math.abs(width - 1e-5) < 1e-8, width + ' should be 1e-5 degrees');
    })
  })

  describe('-clean gap division', function () {

    function toGeoJSON(rings) {
      return {
        type: 'FeatureCollection',
        features: rings.map(function(ring, i) {
          return {
            type: 'Feature',
            properties: {id: i},
            geometry: {type: 'Polygon', coordinates: [ring.concat([ring[0]])]}
          };
        })
      };
    }

    async function clean(rings, gapWidth) {
      var out = await api.applyCommands('-i in.json -clean gap-width=' + gapWidth +
        ' -o out.json', {'in.json': toGeoJSON(rings)});
      return JSON.parse(String(out['out.json'])).features.map(function(feat) {
        assert.equal(feat.geometry.type, 'Polygon');
        assert.equal(feat.geometry.coordinates.length, 1);
        return feat.geometry.coordinates[0];
      });
    }

    function getArea(ring) {
      var sum = 0;
      for (var i = 1; i < ring.length; i++) {
        sum += ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1];
      }
      return Math.abs(sum / 2);
    }

    function getTotalArea(rings) {
      return rings.reduce(function(sum, ring) { return sum + getArea(ring); }, 0);
    }

    // smallest angle between consecutive segments, in degrees
    function getSharpestAngle(ring) {
      var min = 180;
      for (var i = 1; i < ring.length; i++) {
        var a = ring[i - 1], b = ring[i], c = ring[i + 1] || ring[1];
        var angle = Math.abs(Math.atan2(a[1] - b[1], a[0] - b[0]) -
          Math.atan2(c[1] - b[1], c[0] - b[0])) * 180 / Math.PI;
        min = Math.min(min, angle > 180 ? 360 - angle : angle);
      }
      return min;
    }

    it('four polygons on a long gap get compact additions', async function () {
      // a vertical gap, 10 units wide, with two polygons on either side of it
      var output = await clean([
        [[0, 510], [495, 500], [495, 900], [500, 1000], [0, 1000]],
        [[0, 0], [500, 0], [495, 100], [495, 500], [0, 510]],
        [[1000, 510], [505, 503], [505, 900], [500, 1000], [1000, 1000]],
        [[1000, 0], [500, 0], [505, 100], [505, 503], [1000, 510]]
      ], 50);
      assert(Math.abs(getTotalArea(output) - 1e6) < 1e-3);
      // inside the gap, the upper and lower polygons stay on their own side of
      // the places where they meet
      output.forEach(function(ring, i) {
        ring.forEach(function(p) {
          if (p[0] < 494 || p[0] > 506) return;
          assert(i % 2 === 0 ? p[1] > 490 : p[1] < 515,
            'polygon ' + i + ' extends to ' + p);
        });
      });
    })

    it('a polygon on both sides of a gap gets all of that part', async function () {
      // A crack that runs from polygon A, across B and into C
      var output = await clean([
        [[0, 0], [100, 0], [100, 50], [90, 51], [100, 52], [100, 100], [0, 100]],
        [[100, 0], [200, 0], [200, 50], [100, 50]],
        [[100, 52], [200, 52], [200, 100], [100, 100]],
        [[200, 0], [300, 0], [300, 100], [200, 100], [200, 52], [210, 51], [200, 50]]
      ], 10);
      assert(Math.abs(getTotalArea(output) - 30000) < 1e-6);
      assert(Math.abs(getArea(output[0]) - 10000) < 2);
      assert(Math.abs(getArea(output[3]) - 10000) < 2);
    })

    it('no spikes in a gap with bending sides that are not parallel', async function () {
      var left = [[495, 100], [470, 200], [440, 260], [450, 330], [445, 400],
        [470, 480], [520, 560], [600, 620], [700, 640]];
      var right = [[505, 110], [510, 200], [540, 260], [600, 300], [660, 320],
        [690, 350], [710, 420], [730, 500], [700, 640]];
      var output = await clean([
        [[0, 100]].concat(left, [[700, 1000], [0, 1000]]),
        [[1000, 110]].concat(right, [[700, 1000], [1000, 1000]]),
        [[0, 0], [1000, 0], [1000, 110], [505, 110], [495, 100], [0, 100]]
      ], 500);
      assert(Math.abs(getTotalArea(output) - 1e6) < 1e-3);
      output.forEach(function(ring) {
        assert(getSharpestAngle(ring) > 40, 'sharpest angle: ' + getSharpestAngle(ring));
      });
    })

    it('all parts of a divided gap are filled', async function () {
      // The square at one end of this gap is wider than gap-width when it's
      // separated from the rest of the gap; the gap as a whole is narrower.
      var output = await clean([
        [[0, 0], [1200, 0], [1200, 199], [200, 199], [200, 150], [100, 150],
          [100, 200], [0, 200]],
        [[0, 200], [100, 200], [100, 250], [200, 250], [200, 201], [500, 201],
          [500, 400], [0, 400]],
        [[500, 201], [1200, 201], [1200, 400], [500, 400]],
        [[1200, 0], [1300, 0], [1300, 400], [1200, 400]]
      ], 11);
      assert(Math.abs(getTotalArea(output) - 1300 * 400) < 1e-3);
    })
  })
})
