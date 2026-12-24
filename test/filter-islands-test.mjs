import assert from 'assert';
import api from '../mapshaper.js';


describe('mapshaper-filter-islands.js', function () {


  it ('-filter-islands should not remove donut-hole polygons', function(done) {
    //       e
    //      / \
    //     /   \
    //    /  a  \
    //   /  / \  \
    //  h  d   b  f
    //   \  \ /  /
    //    \  c  /
    //     \   /
    //      \ /
    //       g
    //
    //   abcda, efghe
    //   0,     1
    var arcs = [[[3, 4], [4, 3], [3, 2], [2, 3], [3, 4]],
        [[3, 5], [5, 3], [3, 1], [1, 3], [3, 5]]];
    var topojson = JSON.stringify({
      type: "Topology",
      arcs: arcs,
      objects: {
        layer1: {
          type: "GeometryCollection",
          geometries: [{
            type: "Polygon",
            arcs: [[0]]
          }, {
            type: "Polygon",
            arcs: [[1], [-1]]
          }]
        }
      }
    });
    // var cmd = '-filter-islands min-vertices=10 -o no-quantization';
    var cmd = '-i input.json -filter-islands min-area=1e13 -o no-quantization output.json';
    api.applyCommands(cmd, {'input.json': topojson}, function(err, output) {
      assert.deepEqual(JSON.parse(output['output.json']), JSON.parse(topojson));
      done();
    });
  });

  describe('Command line tests', function() {
    var geojson = JSON.stringify({
      type:"FeatureCollection",
      features: [{
        type: 'Feature',
        properties: {name: 'a'},
        geometry: {
          type: "MultiPolygon",
          coordinates: [[[[1, 100], [1, 200], [2, 200], [2, 100], [1, 100]]],
              [[[1, 1], [1, 2], [2, 1], [1, 1]]]]
        }
      }, {
        type: 'Feature',
        properties: {name: 'b'},
        geometry: null
      }]
    });

    it ('-filter-islands remove-empty', function(done) {
      api.applyCommands('-i input.json -filter-islands min-area=0.5 remove-empty -o gj2008 output.json', {'input.json': geojson}, function(err, result) {
        var output = JSON.parse(result['output.json']);
        assert.equal(output.features.length, 1);
        assert.deepEqual(output.features[0],
          JSON.parse(geojson).features[0])
        done();
      });
    })

    it ('-filter-islands min-area=', function(done) {
      var target = {
        type: 'Polygon',
        coordinates: [[[1, 100], [1, 200], [2, 200], [2, 100], [1, 100]]]
      };
      api.applyCommands('-i input.json -filter-islands min-area=1 -o gj2008 output.json', {'input.json': geojson}, function(err, result) {
        var output = JSON.parse(result['output.json']);
        assert.equal(output.features.length, 2);
        assert.deepEqual(output.features[0].geometry, target);
        done();
      });
    })

    it ('-filter-islands min-vertices=', function(done) {
      var target = {
        type: 'Polygon',
        coordinates: [[[1, 100], [1, 200], [2, 200], [2, 100], [1, 100]]]
      };
      api.applyCommands('-i input.json -filter-islands min-vertices=4 -o gj2008 output.json', {'input.json': geojson}, function(err, result) {
        var output = JSON.parse(result['output.json']);
        assert.equal(output.features.length, 2);
        assert.deepEqual(output.features[0].geometry, target);
        done();
      });
    })

    it ('-filter-islands (combined options)', function(done) {
      api.applyCommands('-i input.json -filter-islands remove-empty min-vertices=8 -o gj2008 output.json', {'input.json': geojson}, function(err, result) {
        var output = JSON.parse(result['output.json']);
        var target = {type: 'GeometryCollection', geometries: []}; // empty output
        assert.deepEqual(output, target);
        done();
      });
    })

  })

  describe('min-area=, min-vertices= and keep-shapes', function() {
    // (x coordinates are out of the lat-long range, so areas are planar)
    var rings = {
      big: [[1000, 0], [1000, 2], [1002, 2], [1002, 0], [1000, 0]],
      bigTriangle: [[1010, 0], [1010, 4], [1014, 0], [1010, 0]],
      small: [[1020, 0], [1020, 1], [1021, 1], [1021, 0], [1020, 0]],
      tiny: [[1030, 0], [1030, 0.5], [1030.5, 0.5], [1030.5, 0], [1030, 0]],
      // two adjacent squares
      left: [[1040, 0], [1040, 1], [1041, 1], [1041, 0], [1040, 0]],
      right: [[1041, 0], [1041, 1], [1042, 1], [1042, 0], [1041, 0]]
    };

    // features: array of arrays of ring names
    // returns the names of the retained rings, in the same format
    async function filterIslands(features, opts) {
      var input = {
        type: 'FeatureCollection',
        features: features.map((names, i) => ({
          type: 'Feature',
          properties: {id: i},
          geometry: {type: 'MultiPolygon', coordinates: names.map(name => [offsetRing(rings[name], i)])}
        }))
      };
      var cmd = `-i in.json -filter-islands ${opts} -o gj2008 out.json`;
      var out = await api.applyCommands(cmd, {'in.json': JSON.stringify(input)});
      return JSON.parse(out['out.json']).features.map(function(feat) {
        var geom = feat.geometry;
        if (!geom) return [];
        return (geom.type == 'Polygon' ? [geom.coordinates] : geom.coordinates).map(findRingName);
      });
    }

    // features are kept apart, because identical rings are not islands
    // (except for the two adjacent squares)
    function offsetRing(ring, i) {
      return ring == rings.left || ring == rings.right ? ring : ring.map(p => [p[0], p[1] + i * 10]);
    }

    function findRingName(polygon) {
      var xmin = Math.min(...polygon[0].map(p => p[0]));
      return Object.keys(rings).find(name => rings[name][0][0] == xmin);
    }

    it('issue #487 rings that fail either criterion are removed', async function() {
      var features = [['big'], ['bigTriangle'], ['small'], ['tiny']];
      assert.deepEqual(await filterIslands(features, 'min-area=2'), [['big'], ['bigTriangle'], [], []]);
      assert.deepEqual(await filterIslands(features, 'min-vertices=4'), [['big'], [], ['small'], ['tiny']]);
      assert.deepEqual(await filterIslands(features, 'min-area=2 min-vertices=4'), [['big'], [], [], []]);
    })

    it('issue #400 keep-shapes keeps the largest ring of each feature', async function() {
      var features = [['tiny', 'small'], ['big', 'tiny']];
      assert.deepEqual(await filterIslands(features, 'min-area=2'), [[], ['big']]);
      assert.deepEqual(await filterIslands(features, 'min-area=2 keep-shapes'), [['small'], ['big']]);
    })

    it('keep-shapes works with min-vertices= and with both criteria', async function() {
      var features = [['bigTriangle'], ['small', 'bigTriangle']];
      assert.deepEqual(await filterIslands(features, 'min-vertices=4'), [[], ['small']]);
      assert.deepEqual(await filterIslands(features, 'min-vertices=4 keep-shapes'),
        [['bigTriangle'], ['small', 'bigTriangle']]);
      assert.deepEqual(await filterIslands(features, 'min-area=2 min-vertices=4 keep-shapes'),
        [['bigTriangle'], ['bigTriangle']]);
    })

    it('keep-shapes works with features that have null geometry', async function() {
      assert.deepEqual(await filterIslands([[], ['tiny']], 'min-area=2 keep-shapes'), [[], ['tiny']]);
    })

    it('adjacent rings are not removed', async function() {
      assert.deepEqual(await filterIslands([['left', 'tiny'], ['right']], 'min-area=9'), [['left'], ['right']]);
    })
  })

})
