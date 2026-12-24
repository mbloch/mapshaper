
import { findArcIdFromVertexId, insertVertex } from '../src/paths/mapshaper-arc-utils';
import { ArcCollection } from '../src/paths/mapshaper-arcs';
import assert from 'assert';

describe('mapshaper-arc-utils', function () {

  describe('findArcIdFromVertexId()', function () {

    it('tests', function () {
      assert.equal(findArcIdFromVertexId(0, [0, 10]), 0);
      assert.equal(findArcIdFromVertexId(1, [0, 10]), 0);
      assert.equal(findArcIdFromVertexId(10, [0, 10]), 1);
      assert.equal(findArcIdFromVertexId(11, [0, 10]), 1);
    })

    it('tests 2', function () {
      assert.equal(findArcIdFromVertexId(0, [0]), 0);
      assert.equal(findArcIdFromVertexId(1, [0]), 0);
    })

    it('tests 3', function () {
      assert.equal(findArcIdFromVertexId(0, [0, 10, 10, 20, 30]), 0);
      assert.equal(findArcIdFromVertexId(3, [0, 10, 10, 20, 30]), 0);
      assert.equal(findArcIdFromVertexId(11, [0, 10, 10, 10, 30]), 3);
      assert.equal(findArcIdFromVertexId(30, [0, 10, 10, 20, 30]), 4);
      assert.equal(findArcIdFromVertexId(10, [0, 10, 10, 10, 10, 10, 10, 10]), 7);
      assert.equal(findArcIdFromVertexId(100, [0, 10, 10, 10, 10, 10, 10, 10]), 7);
    })
  })

  describe('insertVertex()', function () {

    function getArcs() {
      return new ArcCollection([[[0, 0], [1, 0], [2, 0]], [[5, 5], [6, 6]]]);
    }

    it('inserts a vertex inside an arc', function () {
      var arcs = getArcs();
      insertVertex(arcs, 1, [0.5, 1]);
      assert.deepEqual(arcs.toArray(), [[[0, 0], [0.5, 1], [1, 0], [2, 0]], [[5, 5], [6, 6]]]);
    })

    it('appends a vertex to the last arc', function () {
      var arcs = getArcs();
      insertVertex(arcs, 5, [7, 7]);
      assert.deepEqual(arcs.toArray(), [[[0, 0], [1, 0], [2, 0]], [[5, 5], [6, 6], [7, 7]]]);
    })

    // Issue #640: a null point (from a failed projection) corrupted the arcs
    it('invalid points cause an error and leave the arcs unchanged', function () {
      [null, undefined, [], [NaN, 0], [0, Infinity]].forEach(function(p) {
        [1, 5].forEach(function(i) {
          var arcs = getArcs();
          var data;
          assert.throws(function() {
            insertVertex(arcs, i, p);
          }, /Invalid vertex coordinates/);
          data = arcs.getVertexData();
          assert.deepEqual(Array.from(data.nn), [3, 2]);
          assert.equal(data.xx.length, 5);
          assert.deepEqual(arcs.toArray(), getArcs().toArray());
        });
      });
    })
  })

})
