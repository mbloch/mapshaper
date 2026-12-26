import assert from 'assert';
import { ArcCollection } from '../src/paths/mapshaper-arcs';
import { SegmentTree } from '../src/buffer/mapshaper-buffer-segment-tree';
import { getNearestPolygonFunction } from '../src/buffer/mapshaper-buffer-tile-owner';
import { traceBisector } from '../src/buffer/mapshaper-buffer-bisector';
import { buildSegmentIndex } from '../src/buffer/mapshaper-buffer-voronoi';
import {
  bufferPathsInGroups,
  combinePolygons,
  combineRingSequence
} from '../src/buffer/mapshaper-buffer-union';
import { pointSegDistSq2 } from '../src/geom/mapshaper-basic-geom';

function getRandom(seed) {
  return function() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

function box(x, y, w, h) {
  return [[x, y], [x, y + h], [x + w, y + h], [x + w, y], [x, y]];
}

function getRingArea(ring) {
  var sum = 0;
  for (var i = 1; i < ring.length; i++) {
    sum += ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1];
  }
  return sum / 2;
}

function getArea(coords) {
  return coords.reduce(function(memo, rings) {
    return memo + rings.reduce(function(memo, ring, i) {
      return memo + Math.abs(getRingArea(ring)) * (i === 0 ? 1 : -1);
    }, 0);
  }, 0);
}

describe('SegmentTree', function () {
  var random = getRandom(7);
  var seg = {x0: [], y0: [], x1: [], y1: [], feat: []};
  for (var feat = 0; feat < 12; feat++) {
    var x = random() * 100, y = random() * 100;
    for (var i = 0; i < 40; i++) {
      seg.x0.push(x);
      seg.y0.push(y);
      seg.x1.push(x += random() * 6 - 3);
      seg.y1.push(y += random() * 6 - 3);
      seg.feat.push(feat);
    }
  }
  var tree = new SegmentTree(seg);

  function findNearest(x, y, test) {
    var min = Infinity;
    seg.feat.forEach(function(feat, i) {
      if (!test(feat)) return;
      min = Math.min(min, pointSegDistSq2(x, y, seg.x0[i], seg.y0[i], seg.x1[i], seg.y1[i]));
    });
    return Math.sqrt(min);
  }

  it('finds the same distances as checking every segment', function () {
    for (var i = 0; i < 300; i++) {
      var x = random() * 120 - 10, y = random() * 120 - 10, id = i % 12;
      var any = tree.findNearest(x, y, Infinity, -1);
      var other = tree.findNearest(x, y, Infinity, id);
      var same = tree.findNearestInFeature(x, y, Infinity, id);
      assert.equal(any.dist, findNearest(x, y, function() { return true; }));
      assert.equal(other.dist, findNearest(x, y, function(feat) { return feat != id; }));
      assert.equal(same.dist, findNearest(x, y, function(feat) { return feat == id; }));
      assert.notEqual(tree.getFeatureId(other.id), id);
      assert.equal(tree.getFeatureId(same.id), id);
    }
  });

  it('returns an id of -1 if there is nothing within the maximum distance', function () {
    assert.deepEqual(tree.findNearest(1000, 1000, 10, -1), {id: -1, dist: Infinity});
    assert.equal(tree.findNearestInFeature(0, 0, Infinity, 99).id, -1);
    assert.equal(new SegmentTree({x0: [], y0: [], x1: [], y1: [], feat: []})
      .findNearest(0, 0, Infinity, -1).id, -1);
  });
});

describe('getNearestPolygonFunction()', function () {
  var arcs = new ArcCollection([box(0, 0, 10, 10), box(20, 0, 10, 10), box(500, 0, 10, 10)]);
  var paths = [{owner: 0, ids: [0]}, {owner: 1, ids: [1]}, {owner: 2, ids: [2]}];

  it('finds the nearest polygon', function () {
    var find = getNearestPolygonFunction(paths, arcs, [100, 100, 100]);
    assert.equal(find(14, 5, 10), 0);
    assert.equal(find(16, 5, 10), 1);
    assert.equal(find(490, 5, 10), 2);
  });

  it('ties go to the largest polygon, then to the first polygon', function () {
    assert.equal(getNearestPolygonFunction(paths, arcs, [100, 200, 100])(15, 5, 10), 1);
    assert.equal(getNearestPolygonFunction(paths, arcs, [100, 100, 100])(15, 5, 10), 0);
  });

  it('polygons can be excluded', function () {
    var find = getNearestPolygonFunction(paths, arcs, [100, 100, 100]);
    assert.equal(find(11, 5, 10, function(id) { return id == 2; }), 2);
    assert.equal(find(11, 5, 10, function(id) { return false; }), -1);
  });

  it('returns -1 if there are no polygons', function () {
    assert.equal(getNearestPolygonFunction([], arcs, [])(0, 0, 10), -1);
  });
});

describe('traceBisector()', function () {
  it('line stays equally far from two polygons and extends past the buffers', function () {
    // the two polygons meet at 0,0, with a 90-degree gap between them
    var verts = {paths: [
      {owner: 0, points: [[0, 0], [100, 0]], vids: [0, 1]},
      {owner: 1, points: [[0, 100], [0, 0]], vids: [2, 3]}
    ], count: 4};
    var index = buildSegmentIndex(verts, [10, 10], null);
    var retn = traceBisector([0, 0], Math.PI / 4, 0, 1, index);
    var end = retn.points[retn.points.length - 1];
    assert.equal(retn.complete, true);
    retn.points.forEach(function(p) {
      assert(Math.abs(p[0] - p[1]) < 0.01);
    });
    assert(end[0] > 10 && end[0] < 13);
  });
});

describe('combining overlapping buffers', function () {
  function getBoxes(n, step) {
    var arr = [];
    for (var i = 0; i < n; i++) arr.push(box(i * step, 0, 10, 10));
    return arr;
  }

  it('combinePolygons() merges overlapping polygons', function () {
    var coords = combinePolygons(getBoxes(100, 1).map(function(ring) { return [[ring]]; }));
    assert.equal(coords.length, 1);
    assert.equal(coords[0].length, 1);
    assert.equal(getArea(coords), 1090);
  });

  it('combinePolygons() preserves holes and separate polygons', function () {
    var frame = [[box(0, 0, 10, 2)], [box(0, 0, 2, 10)], [box(8, 0, 2, 10)], [box(0, 8, 10, 2)],
      [box(50, 50, 1, 1)]].map(function(rings) { return [rings]; });
    var coords = combinePolygons(frame);
    assert.equal(coords.length, 2);
    assert.equal(getArea(coords), 65);
  });

  it('combinePolygons() accepts empty data', function () {
    assert.deepEqual(combinePolygons([]), []);
    assert.deepEqual(combinePolygons([[], []]), []);
  });

  it('combineRingSequence() reduces overlaps', function () {
    var rings = combineRingSequence(getBoxes(100, 1));
    assert(rings.length < 20);
    assert.equal(getArea(combinePolygons(rings.map(function(ring) { return [[ring]]; }))), 1090);
  });

  it('combineRingSequence() keeps rings that enclose a hole', function () {
    var rings = [box(0, 0, 10, 2), box(0, 0, 2, 10), box(8, 0, 2, 10), box(0, 8, 10, 2)];
    assert.deepEqual(combineRingSequence(rings), rings);
  });

  it('bufferPathsInGroups() processes each path once', function () {
    var boxes = getBoxes(50, 1);
    var arcs = new ArcCollection(boxes);
    var count = 0;
    var coords = bufferPathsInGroups(boxes.map(function(o, i) { return [i]; }), arcs, function(paths) {
      count += paths.length;
      assert(paths.length <= 8);
      return combinePolygons(paths.map(function(ids) { return [[boxes[ids[0]]]]; }));
    });
    assert.equal(count, 50);
    assert.equal(getArea(coords), 590);
  });
});
