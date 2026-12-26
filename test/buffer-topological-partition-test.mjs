import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import api from '../mapshaper.js';

var dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data/features/buffer');

// Each part of a topological buffer should belong to the nearest polygon. These tests
// check this at a grid of points, by calculating the distance to every polygon.

function box(x, y, w, h) {
  return [[x, y], [x, y + h], [x + w, y + h], [x + w, y], [x, y]];
}

function polygon() {
  return {type: 'Polygon', coordinates: Array.from(arguments)};
}

function getRings(geom) {
  return !geom ? [] : geom.type == 'Polygon' ? geom.coordinates : geom.coordinates.flat();
}

function contains(geom, p) {
  var inside = false;
  getRings(geom).forEach(function(ring) {
    for (var i = 1; i < ring.length; i++) {
      var a = ring[i - 1], b = ring[i];
      if ((a[1] > p[1]) != (b[1] > p[1]) &&
          p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
  });
  return inside;
}

function getDistance(geom, p) {
  var min = Infinity;
  getRings(geom).forEach(function(ring) {
    for (var i = 1; i < ring.length; i++) {
      var a = ring[i - 1], b = ring[i];
      var dx = b[0] - a[0], dy = b[1] - a[1];
      var t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy);
      t = Math.max(0, Math.min(1, t));
      min = Math.min(min, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy));
    }
  });
  return min;
}

async function makeBuffers(geometries, args) {
  var input = {type: 'FeatureCollection', features: geometries.map(function(geom, i) {
    return {type: 'Feature', properties: {id: i}, geometry: geom};
  })};
  var out = await api.applyCommands(`-i a.json -buffer ${args} -o out.json`, {'a.json': input});
  return JSON.parse(out['out.json']).features.map(function(f) { return f.geometry; });
}

// Returns the percentage of points outside the polygons and inside the buffer that are
// not in exactly one buffer, or are in the buffer of a polygon that is not the nearest
async function getErrorPct(geometries, radius, args) {
  var buffers = await makeBuffers(geometries, radius + ' topological ' + (args || ''));
  var coords = geometries.map(getRings).flat(2);
  var xx = coords.map(function(p) { return p[0]; });
  var yy = coords.map(function(p) { return p[1]; });
  var x0 = Math.min(...xx) - radius, w = Math.max(...xx) + radius - x0;
  var y0 = Math.min(...yy) - radius, h = Math.max(...yy) + radius - y0;
  var n = 60, count = 0, errors = 0;
  for (var i = 0; i < n * n; i++) {
    var p = [x0 + w * (i % n + 0.51) / n, y0 + h * (Math.floor(i / n) + 0.53) / n];
    if (geometries.some(function(geom) { return contains(geom, p); })) continue;
    var distances = geometries.map(function(geom) { return getDistance(geom, p); });
    var min = Math.min(...distances);
    if (min > radius * 0.97) continue;
    var owners = buffers.map(function(geom, i) { return i; })
      .filter(function(i) { return contains(buffers[i], p); });
    count++;
    if (owners.length != 1 || distances[owners[0]] > min + radius * 0.05) errors++;
  }
  assert(count > 500);
  return errors / count * 100;
}

describe('partitioning of topological buffers', function () {

  it('polygons that share a border', async function() {
    var data = [polygon(box(0, 0, 1000, 1000)), polygon(box(1000, 0, 1000, 700))];
    assert(await getErrorPct(data, 500) < 0.5);
  });

  it('shared borders are identified in data without topology', async function() {
    var data = [polygon(box(0, 0, 1000, 1000)), polygon(box(1000, 0, 1000, 1000))];
    var input = {type: 'GeometryCollection', geometries: data};
    var cmd = '-buffer 500 topological -o out.json';
    var a = await api.applyCommands('-i a.json ' + cmd, {'a.json': input});
    var b = await api.applyCommands('-i a.json no-topology ' + cmd, {'a.json': input});
    assert.deepEqual(JSON.parse(b['out.json']), JSON.parse(a['out.json']));
  });

  it('shared border that ends in a sharp corner', async function() {
    var data = [
      polygon([[0, 0], [-5000, 3000], [-5000, 6000], [0, 6000], [0, 0]]),
      polygon([[0, 0], [0, 6000], [5000, 6000], [5000, 500], [0, 0]])
    ];
    assert(await getErrorPct(data, 1000) < 0.5);
  });

  it('small polygon on the outer edge of a large polygon', async function() {
    var data = [
      polygon([[0, 0], [0, 5000], [10000, 5000], [10000, 0], [5100, 0], [5100, 100],
        [5000, 100], [5000, 0], [0, 0]]),
      polygon(box(5000, 0, 100, 100))
    ];
    assert(await getErrorPct(data, 1000) < 0.5);
  });

  it('long parallel edges with few vertices', async function() {
    var data = [
      polygon(box(0, 0, 50000, 1000)),
      polygon([[0, 2000], [0, 3000], [50000, 3000], [50000, 2200], [0, 2000]])
    ];
    assert(await getErrorPct(data, 1000) < 0.5);
  });

  it('buffers that overlap in a very narrow area', async function() {
    var data = [
      polygon(box(0, 0, 1000, 8000)),
      polygon([[1000, 8000], [8000, 8000], [8000, 0], [7000, 0], [7000, 2000],
        [2990, 2000], [2990, 3000], [7000, 3000], [7000, 7000], [1000, 7000], [1000, 8000]])
    ];
    assert(await getErrorPct(data, 1000) < 0.5);
  });

  ['a', 'b', 'c'].forEach(function(id) {
    it('buffers that barely touch each other: layout ' + id, async function() {
      // without repairs, large areas are assigned to the wrong polygon
      var file = path.join(dir, 'touching_buffers_' + id + '.json');
      var data = JSON.parse(fs.readFileSync(file)).geometries;
      assert(await getErrorPct(data, 1000) < 2);
    });
  });

  it('several polygons with overlapping buffers', async function() {
    var data = [];
    for (var i = 0; i < 25; i++) {
      data.push(polygon(box((i % 5) * 300 + i * 7, Math.floor(i / 5) * 300 + i % 3 * 20, 200, 180)));
    }
    assert(await getErrorPct(data, 1000) < 0.5);
  });

  it('a filled hole belongs to the polygon that encloses it', async function() {
    var data = [
      polygon(box(0, 0, 1000, 1000), box(400, 400, 200, 200).reverse()),
      polygon(box(1000, 0, 1000, 1000))
    ];
    var buffers = await makeBuffers(data, '300 topological');
    assert.equal(contains(buffers[0], [500, 500]), true);
    assert.equal(contains(buffers[1], [500, 500]), false);
    assert.equal(getRings(buffers[0]).length, 1);
  });

  it('a polygon that is surrounded by other polygons does not change', async function() {
    var data = [
      polygon(box(400, 400, 200, 200)),
      polygon([[0, 0], [0, 1000], [500, 1000], [500, 600], [400, 600], [400, 400],
        [500, 400], [500, 0], [0, 0]]),
      polygon([[500, 0], [500, 400], [600, 400], [600, 600], [500, 600], [500, 1000],
        [1000, 1000], [1000, 0], [500, 0]])
    ];
    var ring = getRings((await makeBuffers(data, '300 topological'))[0])[0];
    assert(ring.every(function(p) {
      return p[0] >= 400 && p[0] <= 600 && p[1] >= 400 && p[1] <= 600;
    }));
    assert(contains({type: 'Polygon', coordinates: [ring]}, [401, 599]));
  });
});
