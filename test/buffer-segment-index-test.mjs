import assert from 'assert';
import {
  buildSegmentIndex,
  gapAtPoint
} from '../src/buffer/mapshaper-buffer-voronoi';
import { pointSegDistSq2 } from '../src/geom/mapshaper-basic-geom';

// The medial construction asks "how far is the nearest segment of another feature,
// within reach?" for every boundary vertex. These tests check the index that answers
// this against brute force, and check that the cost of a query does not depend on how
// many segments are within the buffer distance.

function makeVerts(paths) {
  var count = 0;
  var layout = paths.map(function(path) {
    var vids = path.points.map(function() { return count++; });
    return {owner: path.owner, points: path.points, vids: vids};
  });
  return {paths: layout, count: count};
}

function bruteGap(paths, coordDistances, x, y, feat) {
  var best = Infinity;
  paths.forEach(function(path) {
    if (path.owner === feat) return;
    var reach = coordDistances[feat] + coordDistances[path.owner];
    var pts = path.points;
    for (var i = 0; i + 1 < pts.length; i++) {
      var d2 = pointSegDistSq2(x, y, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
      if (d2 > reach * reach) continue;
      var d = Math.sqrt(d2);
      if (d < best) best = d;
    }
  });
  return best;
}

// deterministic PRNG so a failure is reproducible
function makeRandom(seed) {
  var s = seed;
  return function() {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

describe('mapshaper-buffer-voronoi.mjs segment index', function () {

  describe('buildSegmentIndex()', function () {
    it('returns null without a positive reach', function () {
      var verts = makeVerts([
        {owner: 0, points: [[0, 0], [10, 0]]},
        {owner: 1, points: [[0, 1], [10, 1]]}
      ]);
      assert.strictEqual(buildSegmentIndex(verts, [0, 0]), null);
    });
  });

  describe('gapAtPoint()', function () {

    it('points that are extremely far away do not cause an infinite loop', function () {
      var ctx = buildSegmentIndex(makeVerts([
        {owner: 0, points: [[0, 0], [100, 0]]},
        {owner: 1, points: [[0, 5], [100, 5]]}
      ]), [10, 10]);
      assert.equal(gapAtPoint(ctx, 1e20, 0, 0, 10), Infinity);
      assert.equal(gapAtPoint(ctx, 0, -1e20, 0, 10), Infinity);
    });
    // The contract: the measured gap equals the true distance to the nearest
    // other-feature segment when that segment is within their combined reach,
    // and is Infinity when none is. Fuzzed against brute force, with long
    // diagonal segments and a reach far smaller than a segment.
    // Query points are scattered around the boundary vertices, which is both
    // where the callers query and where in-reach pairs actually occur -- points
    // drawn from the whole extent are almost never within reach of anything.
    function fuzz(seed, dist, extent, segLen) {
      var random = makeRandom(seed);
      var paths = [];
      for (var i = 0; i < 40; i++) {
        var x = random() * extent;
        var y = random() * extent;
        var pts = [[x, y]];
        for (var k = 0; k < 5; k++) {
          x += (random() - 0.5) * segLen;
          y += (random() - 0.5) * segLen;
          pts.push([x, y]);
        }
        paths.push({owner: i % 2, points: pts});
      }
      var coordDistances = [dist, dist];
      var ctx = buildSegmentIndex(makeVerts(paths), coordDistances);
      var mismatches = 0, inReach = 0;
      for (var q = 0; q < 4000; q++) {
        var path = paths[Math.floor(random() * paths.length)];
        var vertex = path.points[Math.floor(random() * path.points.length)];
        var qx = vertex[0] + (random() - 0.5) * dist * 4;
        var qy = vertex[1] + (random() - 0.5) * dist * 4;
        var feat = q % 2;
        var got = gapAtPoint(ctx, qx, qy, feat, coordDistances[feat]);
        var want = bruteGap(paths, coordDistances, qx, qy, feat);
        if (isFinite(want)) inReach++;
        if (got !== want && Math.abs(got - want) > 1e-9) mismatches++;
      }
      return {mismatches: mismatches, inReach: inReach};
    }

    it('matches brute force', function () {
      var res = fuzz(7, 20, 1000, 400);
      assert(res.inReach > 100, 'fuzz should find in-reach pairs, got ' + res.inReach);
      assert.equal(res.mismatches, 0);
    });

    it('matches brute force when the reach is tiny relative to the extent', function () {
      var res = fuzz(23, 0.02, 1e6, 3e5);
      assert(res.inReach > 100, 'fuzz should find in-reach pairs, got ' + res.inReach);
      assert.equal(res.mismatches, 0);
    });

    it('matches brute force on a crowded neighborhood with different radii', function () {
      var random = makeRandom(101);
      var paths = [];
      var coordDistances = [];
      // 200 features x 60 segments in a 400-unit extent, with thousands of segments
      // within reach of each query.
      for (var i = 0; i < 200; i++) {
        var x = random() * 400;
        var y = random() * 400;
        var pts = [[x, y]];
        for (var k = 0; k < 60; k++) {
          x += (random() - 0.5) * 12;
          y += (random() - 0.5) * 12;
          pts.push([x, y]);
        }
        paths.push({owner: i, points: pts});
        coordDistances.push(20 + i % 3 * 20);
      }
      var ctx = buildSegmentIndex(makeVerts(paths), coordDistances);
      var mismatches = 0, inReach = 0;
      for (var q = 0; q < 600; q++) {
        var path = paths[Math.floor(random() * paths.length)];
        var vertex = path.points[Math.floor(random() * path.points.length)];
        var qx = vertex[0] + (random() - 0.5) * 80;
        var qy = vertex[1] + (random() - 0.5) * 80;
        var feat = path.owner;
        var got = gapAtPoint(ctx, qx, qy, feat, coordDistances[feat]);
        var want = bruteGap(paths, coordDistances, qx, qy, feat);
        if (isFinite(want)) inReach++;
        if (got !== want && Math.abs(got - want) > 1e-9) mismatches++;
      }
      assert(inReach > 300, 'fuzz should find in-reach pairs, got ' + inReach);
      assert.equal(mismatches, 0);
    });

    // The bound is loose, because more segments are within reach as the distance grows,
    // but a query that visits all of them exceeds it by an order of magnitude.
    it('query cost does not grow quadratically with the buffer distance', function () {
      this.timeout(20000);
      var random = makeRandom(5);
      var paths = [];
      for (var i = 0; i < 400; i++) {
        var x = random() * 1000;
        var y = random() * 1000;
        var pts = [[x, y]];
        for (var k = 0; k < 100; k++) {
          x += (random() - 0.5) * 8;
          y += (random() - 0.5) * 8;
          pts.push([x, y]);
        }
        paths.push({owner: i, points: pts});
      }
      var verts = makeVerts(paths);
      var queries = [];
      for (var q = 0; q < 20000; q++) {
        var path = paths[Math.floor(random() * paths.length)];
        var vertex = path.points[Math.floor(random() * path.points.length)];
        queries.push([vertex[0] + (random() - 0.5) * 20, vertex[1] + (random() - 0.5) * 20,
          path.owner]);
      }
      function timeQueries(dist) {
        var coordDistances = [];
        for (var f = 0; f < paths.length; f++) coordDistances.push(dist);
        var ctx = buildSegmentIndex(verts, coordDistances);
        var t = Date.now();
        for (var j = 0; j < queries.length; j++) {
          gapAtPoint(ctx, queries[j][0], queries[j][1], queries[j][2], dist);
        }
        return Date.now() - t;
      }
      var narrow = Math.max(timeQueries(16), 20); // floor keeps the ratio stable
      var wide = timeQueries(256);
      assert(wide < narrow * 20,
        'a 16x reach cost ' + (wide / narrow).toFixed(1) + 'x (' + narrow + 'ms -> ' + wide + 'ms)');
    });
  });
});
