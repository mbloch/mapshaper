import assert from 'assert';
import { findSharedCorners } from '../src/buffer/mapshaper-buffer-corner-cuts';

describe('mapshaper-buffer-corner-cuts.mjs', function () {
  describe('findSharedCorners()', function () {
    // Polygon interiors are on the right side of forward paths
    var left = {owner: 0, forward: true, points: [[0, 0], [0, 10], [10, 10]]};
    var right = {owner: 1, forward: true, points: [[10, 10], [20, 10], [20, 0]]};

    it('finds a corner and the direction that leads away from both polygons', function () {
      var corners = findSharedCorners([left, right]);
      assert.equal(corners.length, 1);
      assert.deepEqual(corners[0].point, [10, 10]);
      assert.equal(corners[0].ownerA, 1); // polygon on the right
      assert.equal(corners[0].ownerB, 0);
      assert(Math.abs(corners[0].angle - Math.PI / 2) < 1e-9); // up
    });

    it('supports paths that are stored in reverse', function () {
      var reversed = {owner: 0, forward: false, points: left.points.concat().reverse()};
      assert.deepEqual(findSharedCorners([reversed, right]), findSharedCorners([left, right]));
    });

    it('ignores places where a polygon meets itself', function () {
      assert.deepEqual(findSharedCorners([left, Object.assign({}, right, {owner: 0})]), []);
    });
  });
});
