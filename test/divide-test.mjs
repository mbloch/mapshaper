import api from '../mapshaper.js';
import assert from 'assert';
import { captureLogCallsAsync } from './helpers';


describe('mapshaper-divide.js', function () {

  it('test 1', function (done) {
    var cmd = '-i test/data/features/divide/ex1_line.json -divide test/data/features/divide/ex1_polygon.json -o output.json';

    var target = {
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        properties: {polygon_name: 'A', line_name: 'B'},
        geometry: {type: 'LineString', coordinates: [[0, 1], [1, 1]]}
      }, {
        type: 'Feature',
        properties: {polygon_name: null, line_name: 'B'},
        geometry: {type: 'LineString', coordinates: [[1, 1], [2, 1]]}
      }]
    };

    api.applyCommands(cmd, {}, function(err, out) {
      var json = JSON.parse(out['output.json']);
      assert.deepEqual(json, target);
      done();
    })
  });

  it('does not print internal -join summary messages', async function() {
    var cmd = '-i test/data/features/divide/ex1_line.json -divide test/data/features/divide/ex1_polygon.json -o output.json';
    var capture = await captureLogCallsAsync(function() {
      return api.applyCommands(cmd, {});
    });
    var hasJoinSummary = capture.log.some(function(line) {
      return /^\[divide\] Join:/.test(line);
    });
    assert.equal(hasJoinSummary, false, 'divide should not print internal join summary');
  });

  it('a source layer with the wrong type does not modify the target layer', function() {
    var dataset = api.internal.importGeoJSON(polygons(square(0, 0, 10), square(5, 5, 10)), {});
    var source = api.internal.importGeoJSON(polygons(square(2, 2, 5)), {});
    api.internal.buildTopology(dataset);
    var before = JSON.stringify(dataset.layers[0].shapes);
    assert.throws(function() {
      api.cmd.divide(dataset.layers, dataset,
        {layer: source.layers[0], dataset: source, disposable: true}, {});
    }, /requires a polyline source layer/);
    assert.equal(JSON.stringify(dataset.layers[0].shapes), before);
  });

  describe('dividing polygons by lines', function() {

    it('divides a polygon and copies its data', async function() {
      var out = await divide(polygons(square(0, 0, 10)), lines([[4, -1], [4, 11]]));
      assert.deepEqual(summarize(out), [{id: 0, area: 60}, {id: 0, area: 40}]);
    });

    it('polygons that are not crossed by a line are unchanged', async function() {
      var out = await divide(polygons(square(0, 0, 10), square(20, 0, 10)), lines([[4, -1], [4, 11]]));
      assert.deepEqual(summarize(out),
        [{id: 0, area: 60}, {id: 0, area: 40}, {id: 1, area: 100}]);
      assert.equal(out.features[2].geometry.coordinates[0].length, 5);
    });

    it('lines that end inside a polygon have no effect', async function() {
      var out = await divide(polygons(square(0, 0, 10)), lines([[4, -1], [4, 6]]));
      assert.deepEqual(summarize(out), [{id: 0, area: 100}]);
    });

    it('lines that connect inside a polygon divide it', async function() {
      var out = await divide(polygons(square(0, 0, 10)),
        lines([[4, -1], [4, 6]], [[4, 6], [11, 6]]));
      assert.deepEqual(summarize(out), [{id: 0, area: 64}, {id: 0, area: 36}]);
    });

    it('a closed line inside a polygon divides it', async function() {
      var out = await divide(polygons(square(0, 0, 10)), lines(square(2, 2, 3)[0]));
      assert.deepEqual(summarize(out), [{id: 0, area: 91}, {id: 0, area: 9}]);
    });

    it('a line along the edge of a polygon has no effect', async function() {
      var out = await divide(polygons(square(0, 0, 10), square(10, 0, 10)), lines([[10, -1], [10, 11]]));
      assert.deepEqual(summarize(out), [{id: 0, area: 100}, {id: 1, area: 100}]);
    });

    it('overlapping polygons are divided separately', async function() {
      var out = await divide(polygons(square(0, 0, 10), square(5, 0, 10)), lines([[-1, 4], [16, 4]]));
      assert.deepEqual(summarize(out),
        [{id: 0, area: 60}, {id: 0, area: 40}, {id: 1, area: 60}, {id: 1, area: 40}]);
    });

    it('holes are preserved', async function() {
      var donut = square(0, 0, 10).concat(square(4, 4, 2));
      var out = await divide(polygons(donut), lines([[5, -1], [5, 11]]));
      assert.deepEqual(summarize(out), [{id: 0, area: 48}, {id: 0, area: 48}]);
      // a line that connects a hole to the outside does not divide the polygon
      out = await divide(polygons(donut), lines([[5, -1], [5, 5]]));
      assert.deepEqual(summarize(out), [{id: 0, area: 96}]);
    });

    it('undivided parts are added to the largest piece', async function() {
      var input = polygons(square(0, 0, 10));
      input.features[0].geometry = {
        type: 'MultiPolygon',
        coordinates: [square(20, 0, 2), square(0, 0, 10)]
      };
      var out = await divide(input, lines([[4, -1], [4, 11]]));
      assert.deepEqual(summarize(out), [{id: 0, area: 64}, {id: 0, area: 40}]);
      assert.equal(out.features[0].geometry.type, 'MultiPolygon');
    });

    it('features without geometry are retained', async function() {
      var input = polygons(square(0, 0, 10), square(20, 0, 10));
      input.features[0].geometry = null;
      var out = await divide(input, lines([[24, -1], [24, 11]]));
      assert.deepEqual(summarize(out), [{id: 0, area: 0}, {id: 1, area: 60}, {id: 1, area: 40}]);
    });

    it('works with layers without data', async function() {
      var out = await run('-i a.json -divide b.json -o out.json',
        {type: 'Polygon', coordinates: square(0, 0, 10)}, lines([[4, -1], [4, 11]]));
      assert.equal(out.geometries.length, 2);
    });

    it('works with several target layers and a source in the same dataset', async function() {
      var out = await api.applyCommands('-i a.json b.json c.json combine-files ' +
        '-divide target=a,c b -o target=* format=geojson', {
          'a.json': polygons(square(0, 0, 10)),
          'b.json': lines([[4, -1], [4, 11]]),
          'c.json': polygons(square(2, 2, 4))
        });
      assert.deepEqual(summarize(JSON.parse(out['a.json'])), [{id: 0, area: 60}, {id: 0, area: 40}]);
      assert.deepEqual(summarize(JSON.parse(out['c.json'])), [{id: 0, area: 8}, {id: 0, area: 8}]);
      assert.equal(JSON.parse(out['b.json']).features.length, 1);
    });

    it('pieces have separate data records', async function() {
      var out = await run('-i a.json -divide b.json -each "n = this.id" -o out.json',
        polygons(square(0, 0, 10)), lines([[4, -1], [4, 11]]));
      assert.deepEqual(out.features.map(o => o.properties), [{id: 0, n: 0}, {id: 0, n: 1}]);
    });

    it('unsupported options and layer types cause errors', async function() {
      var poly = polygons(square(0, 0, 10));
      var line = lines([[4, -1], [4, 11]]);
      await assert.rejects(run('-i a.json -divide b.json fields=foo -o out.json', poly, line), /not supported/);
      await assert.rejects(run('-i a.json -divide b.json calc="n = count()" -o out.json', poly, line), /not supported/);
      await assert.rejects(run('-i a.json -divide b.json -o out.json', poly, poly), /polyline source/);
      await assert.rejects(run('-i a.json -divide b.json -o out.json', line, line), /polygon source/);
    });
  });

});

function square(x, y, size) {
  return [[[x, y], [x, y + size], [x + size, y + size], [x + size, y], [x, y]]];
}

function toFeatures(type, arr) {
  return {
    type: 'FeatureCollection',
    features: arr.map(function(coords, i) {
      return {type: 'Feature', properties: {id: i}, geometry: {type: type, coordinates: coords}};
    })
  };
}

function polygons(...arr) {
  return toFeatures('Polygon', arr);
}

function lines(...arr) {
  return toFeatures('LineString', arr);
}

async function run(cmd, a, b) {
  var out = await api.applyCommands(cmd.replace('-i a.json -divide b.json',
    '-i b.json -i a.json -divide b'), {'a.json': a, 'b.json': b});
  return JSON.parse(out['out.json']);
}

function divide(a, b) {
  return run('-i a.json -divide b.json -o out.json', a, b);
}

function ringArea(ring) {
  var sum = 0;
  for (var i=1; i<ring.length; i++) {
    sum += ring[i-1][0] * ring[i][1] - ring[i][0] * ring[i-1][1];
  }
  return Math.abs(sum / 2);
}

function summarize(json) {
  return json.features.map(function(feat) {
    var geom = feat.geometry;
    var parts = !geom ? [] : geom.type == 'Polygon' ? [geom.coordinates] : geom.coordinates;
    var area = parts.reduce(function(memo, rings) {
      return memo + rings.reduce((memo, ring, i) => memo + ringArea(ring) * (i === 0 ? 1 : -1), 0);
    }, 0);
    return {id: feat.properties.id, area: area};
  });
}
