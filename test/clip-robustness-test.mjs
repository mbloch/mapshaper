import api from '../mapshaper.js';
import assert from 'assert';
var internal = api.internal;

function getArea(coords) { // signed area, relative to the first vertex
  var [x0, y0] = coords[0];
  return coords.slice(1).reduce(function(sum, p, i) {
    var q = coords[i];
    return sum + (q[0] - x0) * (p[1] - y0) - (p[0] - x0) * (q[1] - y0);
  }, 0) / 2;
}

function getOutputArea(buf) {
  var json = JSON.parse(buf);
  var geoms = json.geometries || json.features.map(o => o.geometry);
  return geoms.reduce(function(sum, geom) {
    var polys = geom.type == 'Polygon' ? [geom.coordinates] : geom.coordinates;
    return polys.reduce((sum, rings) => rings.reduce((sum, ring) => sum + getArea(ring), sum), sum);
  }, 0);
}

async function testUnchangedByErase(ring) {
  // the erase polygon is outside the target polygon
  var [x, y] = ring[0];
  var erase = {type: 'Polygon', coordinates: [[[x + 1, y], [x + 1, y + 1], [x + 2, y], [x + 1, y]]]};
  var input = {'a.json': {type: 'Polygon', coordinates: [ring]}, 'b.json': erase};
  var output = await api.applyCommands('-i a.json -erase b.json -o c.json gj2008', input);
  var area = Math.abs(getOutputArea(output['c.json']));
  var expected = Math.abs(getArea(ring));
  assert(Math.abs(area - expected) < expected * 1e-3, area + ' != ' + expected);
}

// Reduced from precinct and county boundaries with small random offsets
describe('Robustness of -clip, -erase and -dissolve', function () {

  it('cutting two segments creates a new crossing', async function() {
    await testUnchangedByErase([[-120.937989, 38.950828], [-120.93798666115953, 38.950731439300284],
      [-120.93799632830299, 38.95078945706946], [-120.93798665979575, 38.9507314403609],
      [-120.937982, 38.950539], [-120.937989, 38.950828]]);
  })

  it('a spike crosses the boundary next to a vertex', async function() {
    await testUnchangedByErase([[-82.7018719620237, 28.37592098053414], [-82.70300615523112, 28.378361571981888],
      [-82.70187196202352, 28.375920980533724], [-82.71479784426556, 28.380928374906734],
      [-82.70244727373391, 28.377158953774746], [-82.7018719620237, 28.37592098053414]]);
  })

  it('a tiny inverted loop is outside the main ring', async function() {
    await testUnchangedByErase([[-121.33362249739002, 38.78357052156296], [-121.33356698989287, 38.7836960076058],
      [-121.33356698710928, 38.78369599895944], [-121.33356700996107, 38.78369599490315],
      [-121.33356698912837, 38.783695991914016], [-121.33356699649259, 38.78369599749363],
      [-121.33342399395843, 38.78397000913958], [-121.33362249739002, 38.78357052156296]]);
  })

  it('cutting converges when three vertices are slightly farther apart than the tolerance', function() {
    var ulp = 2 ** -46; // of coordinates in the range 64-128
    var toPoint = p => [100 + p[0] * ulp, 100 + p[1] * ulp];
    var a = toPoint([0, 0]), b = toPoint([4, 1]), c = toPoint([1, 4]);
    var dataset = internal.importGeoJSON({
      type: 'GeometryCollection',
      geometries: [[[99, 99], a, b, [101, 99]], [[101, 99.5], b, c, [99, 101]], [[100, 101], c, a, [99, 100]]].map(function(coords) {
        return {type: 'LineString', coordinates: coords};
      })
    }, {});
    internal.addIntersectionCuts(dataset, {});
    assert(dataset.arcs.getPointCount() < 40);
  })

  it('finds the intersection of two tiny segments', function() {
    var a = [-121.12725599999986, 38.899366999999955], b = [-121.12725600000016, 38.89936700000005];
    var c = [-121.12725599999989, 38.89936699999986], d = [-121.12725600000009, 38.89936700000012];
    var p = api.geom.segmentIntersection(...a, ...b, ...c, ...d, 2 ** -44);
    assert(p && p.length == 2);
    assert(p[0] < a[0] && p[0] > b[0] && p[1] > a[1] && p[1] < b[1]);
  })

  it('overlapping and nested rings are combined', async function() {
    // two overlapping squares, a hole and an island that touches the hole
    var sq = (x, y, s) => [[x, y], [x, y + s], [x + s, y + s], [x + s, y], [x, y]];
    var target = {type: 'MultiPolygon', coordinates: [[sq(0, 0, 10), sq(1, 1, 4).reverse()], [sq(8, 8, 4)], [sq(1, 1, 2)]]};
    var output = await api.applyCommands('-i a.json -erase b.json -o c.json gj2008',
      {'a.json': target, 'b.json': {type: 'Polygon', coordinates: [sq(20, 20, 1)]}});
    assert.equal(Math.abs(getOutputArea(output['c.json'])), 100 - 16 + 16 - 4 + 4);
  })

  it('-dissolve and -clean do not fill pockets outside a self-intersecting ring', async function() {
    var target = {type: 'Polygon', coordinates: [[[6, 5], [3, 2], [6, 6], [3, 4], [4, 3], [1, 5], [6, 5]]]};
    for (var cmd of ['-dissolve', '-clean']) {
      var output = await api.applyCommands(`-i a.json ${cmd} -o c.json gj2008`, {'a.json': target});
      var area = Math.abs(getOutputArea(output['c.json']));
      assert(Math.abs(area - 3.371031746) < 1e-8, cmd + ' ' + area);
    }
  })

  describe('-clean does not fill holes that touch each other', function() {
    async function testAreas(polygons, expected) {
      var target = {type: 'GeometryCollection', geometries: polygons.map(rings => ({type: 'Polygon', coordinates: rings}))};
      var output = await api.applyCommands('-i a.json -clean allow-overlaps -o c.json gj2008', {'a.json': target});
      var areas = JSON.parse(output['c.json']).geometries.map(function(geom) {
        return Math.abs(getOutputArea(JSON.stringify({geometries: [geom]})));
      });
      assert.deepEqual(areas, expected);
    }

    it('holes are filled by other polygons', async function() {
      var a = [[2, 2], [4, 2], [4, 4], [2, 4], [2, 2]];
      var b = [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]];
      await testAreas([[[[0, 0], [0, 10], [10, 10], [10, 0], [0, 0]], a, b],
        [a.slice().reverse()], [b.slice().reverse()]], [92, 4, 4]);
    })

    it('a neighboring polygon is inside the bounding box of a hole', async function() {
      // the first polygon has a notch, containing the other polygons, and a
      // U-shaped hole that surrounds part of the notch
      await testAreas([
        [[[0, 0], [0, 10], [4, 10], [4, 7], [4, 5], [6, 5], [6, 7], [6, 10], [10, 10], [10, 0], [0, 0]],
          [[2, 3], [8, 3], [8, 8], [7, 8], [7, 4], [3, 4], [3, 8], [2, 8], [2, 3]],
          [[2, 3], [1, 2], [1.5, 1.5], [2, 3]]],
        [[[4, 7], [6, 7], [6, 5], [4, 5], [4, 7]]],
        [[[4, 10], [6, 10], [6, 7], [4, 7], [4, 10]]]
      ], [75.5, 4, 6]);
    })
  })

  it('error if the clip layer has no usable geometry', async function() {
    var target = {type: 'Polygon', coordinates: [[[0, 0], [0, 1], [1, 1], [0, 0]]]};
    var clip = {type: 'Feature', properties: {}, geometry: null};
    await assert.rejects(api.applyCommands('-i a.json -clip b.json -o c.json', {'a.json': target, 'b.json': clip}),
      /Requires a polygon clipping layer/);
  })
})
