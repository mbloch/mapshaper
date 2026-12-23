import assert from 'assert';
import { triangulateRing } from '../src/polygons/mapshaper-ring-triangulation';

describe('mapshaper-ring-triangulation.mjs', function () {

  function triangulate(points) {
    return triangulateRing(new Float64Array(points.flat()), points.map((p, i) => i));
  }

  function getArea(points, ids) {
    return ids.reduce(function(sum, id, i) {
      var a = points[id], b = points[ids[(i + 1) % ids.length]];
      return sum + (a[0] * b[1] - b[0] * a[1]) / 2;
    }, 0);
  }

  function verify(points) {
    var mesh = triangulate(points);
    var area = 0, count = 0;
    mesh.inside.forEach(function(flag, t) {
      if (!flag) return;
      count++;
      area += Math.abs(getArea(points, Array.from(mesh.triangles.slice(t * 3, t * 3 + 3))));
    });
    mesh.halfedges.forEach(function(twin, e) {
      if (twin !== -1) assert.equal(mesh.halfedges[twin], e);
    });
    var expected = Math.abs(getArea(points, points.map((p, i) => i)));
    assert.equal(count, points.length - 2);
    assert(Math.abs(area - expected) < 1e-9 * expected);
  }

  it('triangulates a concave ring', function () {
    verify([[0, 0], [10, 0], [10, 10], [5, 1], [0, 10]]);
  })

  it('works in both directions', function () {
    verify([[0, 0], [10, 0], [10, 10], [5, 1], [0, 10]].reverse());
  })

  it('keeps ring segments that pass between closer points', function () {
    // Unconstrained, the teeth on either side would connect across the long edges
    var points = [[0, 0]];
    for (var i = 0; i < 20; i++) points.push([i * 5 + 2, 0.9], [i * 5 + 4, 0.1 * (i % 3)]);
    points.push([100, 1], [0, 1], [-1, 1.1], [101, 1.1], [101, -1], [-1, -1], [-1, 0]);
    verify(points);
  })

  it('returns null if the ring crosses itself', function () {
    assert.equal(triangulate([[0, 0], [10, 10], [10, 0], [0, 7]]), null);
  })
})
