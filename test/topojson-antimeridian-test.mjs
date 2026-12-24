import assert from 'assert';
import api from '../mapshaper.js';

function polygonTopology(rings) {
  return {
    type: 'Topology',
    arcs: rings,
    objects: {
      a: {type: 'Polygon', arcs: rings.map(function(ring, i) { return [i]; })}
    }
  };
}

async function importTopology(topology) {
  var out = await api.applyCommands('-i in.json -o out.json format=geojson', {'in.json': topology});
  return JSON.parse(out['out.json']).geometries[0];
}

function getRings(geom) {
  return geom.type == 'Polygon' ? geom.coordinates :
    geom.coordinates.reduce(function(memo, rings) { return memo.concat(rings); }, []);
}

function getExtents(geom) {
  return getRings(geom).map(function(ring) {
    var xx = ring.map(function(p) { return p[0]; });
    var yy = ring.map(function(p) { return p[1]; });
    return [Math.min(...xx), Math.min(...yy), Math.max(...xx), Math.max(...yy)];
  }).sort(function(a, b) { return a[0] - b[0]; });
}

describe('TopoJSON shapes that cross the antimeridian (issue #20)', function () {
  // extends from 170 to -170 (CW)
  var ring = [[170, 0], [170, 10], [-180, 10], [-170, 10], [-170, 0], [180, 0], [170, 0]];

  it('a stitched polygon is divided at the antimeridian', async function() {
    var geom = await importTopology(polygonTopology([ring]));
    assert.equal(geom.type, 'MultiPolygon');
    assert.deepEqual(getExtents(geom), [[-180, 0, -170, 10], [170, 0, 180, 10]]);
  });

  it('winding order does not matter', async function() {
    var geom = await importTopology(polygonTopology([ring.slice().reverse()]));
    assert.deepEqual(getExtents(geom), [[-180, 0, -170, 10], [170, 0, 180, 10]]);
  });

  it('crossings without vertices on the antimeridian are interpolated', async function() {
    var geom = await importTopology(polygonTopology([
      [[175, 0], [172, 5], [175, 10], [-175, 20], [-172, 5], [-175, 10], [175, 0]]]));
    var extents = getExtents(geom);
    assert.equal(extents.length, 2);
    assert.deepEqual(extents.map(function(b) { return [b[0], b[2]]; }), [[-180, -172], [172, 180]]);
    getRings(geom).forEach(function(ring) {
      var yy = ring.filter(function(p) { return Math.abs(p[0]) == 180; })
        .map(function(p) { return p[1]; });
      assert.deepEqual(yy.sort(function(a, b) { return a - b; }).filter(function(y, i) {
        return yy.indexOf(y) == i;
      }), [5, 15]);
    });
  });

  it('a crossing between two latitudes (missing cut edge)', async function() {
    var geom = await importTopology(polygonTopology([
      [[170, 0], [170, 10], [180, 10], [-180, 0], [170, 0]]]));
    assert.deepEqual(getExtents(geom), [[170, 0, 180, 10]]);
  });

  it('holes are kept, including a hole that crosses the antimeridian', async function() {
    var inside = [[172, 2], [174, 2], [174, 4], [172, 4], [172, 2]];
    var crossing = [[178, 5], [-178, 5], [-178, 7], [178, 7], [178, 5]];
    var geom = await importTopology(polygonTopology([ring, inside]));
    assert.equal(geom.coordinates.length, 2);
    assert.equal(getRings(geom).length, 3);
    geom = await importTopology(polygonTopology([ring, crossing]));
    var area = getRings(geom).reduce(function(memo, ring) {
      return memo + Math.abs(api.geom.getPlanarPathArea2(ring));
    }, 0);
    assert.equal(Math.round(area), 200 - 8);
  });

  it('a polygon around a pole is extended to the pole', async function() {
    var geom = await importTopology(polygonTopology([
      [[180, -80], [90, -85], [0, -70], [-90, -70], [-180, -80], [180, -80]]]));
    assert.deepEqual(getExtents(geom), [[-180, -90, 180, -70]]);
  });

  it('world rectangles, bands and clipped polar shapes are not changed', async function() {
    for (var coords of [
      [[-180, -90], [-180, 90], [180, 90], [180, -90], [-180, -90]],
      [[-180, -20], [-180, 20], [180, 20], [180, -20], [-180, -20]],
      [[-179, -20], [-179, 20], [179, 20], [179, -20], [-179, -20]],
      [[-180, -80], [-180, -70], [0, -60], [180, -70], [180, -80], [-180, -80]],
    ]) {
      var geom = await importTopology(polygonTopology([coords]));
      assert.equal(geom.type, 'Polygon');
      assert.equal(geom.coordinates[0].length, coords.length);
    }
  });

  it('an ocean with a coastline that crosses the antimeridian is not changed', async function() {
    var ocean = [[-180, -80], [-180, 0], [-175, 5], [-180, 10], [-180, 80], [180, 80], [180, -80], [-180, -80]];
    var continent = [[0, 0], [20, 0], [20, 20], [0, 20], [0, 0]];
    var geom = await importTopology(polygonTopology([ocean, continent]));
    assert.equal(geom.type, 'Polygon');
    assert.equal(geom.coordinates.length, 2);
    assert.equal(geom.coordinates[0].length, ocean.length);
  });

  it('projected coordinates are not changed', async function() {
    var geom = await importTopology(polygonTopology([
      [[1000, 0], [1000, 10], [-1000, 10], [-1000, 0], [1000, 0]]]));
    assert.equal(geom.type, 'Polygon');
  });

  it('lines are divided', async function() {
    var geom = await importTopology({
      type: 'Topology',
      arcs: [[[170, 0], [175, 0], [-175, 10], [-170, 10]]],
      objects: {a: {type: 'LineString', arcs: [0]}}
    });
    assert.deepEqual(geom, {type: 'MultiLineString', coordinates: [
      [[170, 0], [175, 0], [180, 5]], [[-180, 5], [-175, 10], [-170, 10]]]});
  });

  it('shared boundaries stay shared', async function() {
    var out = await api.applyCommands('-i in.json -innerlines -o out.json format=geojson', {'in.json': {
      type: 'Topology',
      arcs: [
        [[170, 0], [170, 10]], // shared
        [[170, 10], [-170, 10], [-170, 0], [170, 0]],
        [[170, 0], [160, 0], [160, 10], [170, 10]]
      ],
      objects: {a: {type: 'GeometryCollection', geometries: [
        {type: 'Polygon', arcs: [[0, 1]]},
        {type: 'Polygon', arcs: [[2, ~0]]}
      ]}}
    }});
    var geoms = JSON.parse(out['out.json']).geometries;
    assert.equal(geoms.length, 1);
    assert.equal(geoms[0].coordinates.length, 2);
  });
});
