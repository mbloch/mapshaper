import assert from 'assert';
import api from '../mapshaper.js';
import { findMatchingLayers as findMatchingLayerRefs } from '../src/dataset/mapshaper-target-utils';


describe('mapshaper-target-utils.js', function () {
  describe('findMatchingLayers()', function () {

    // shim so old tests will run against the current function signature
    function findMatchingLayers(layers, pattern) {
      layers = layers.map(lyr => ({layer: lyr}));
      return findMatchingLayerRefs(layers, pattern).map(o => o.layer);
    }

    it("simple match", function () {
      var layers = [{name: 'layer1'}, {name: 'layer2'}];

      assert.deepEqual(findMatchingLayers(layers, 'layer1'),
        [{name: 'layer1'}]);
    })

    it("missing layer", function() {
      var layers = [{name: 'layer1'}, {name: 'layer2'}];
      assert.deepEqual(findMatchingLayers(layers, 'layer3'),
        []);
    });

    it("comma sep. + wildcard", function() {
      var layers = [{name: 'layer1'}, {name: 'layer2'}, {name: 'points'}, {name: 'polygons'}];
      assert.deepEqual(findMatchingLayers(layers, 'points,layer*'),
         [{name: 'points'}, {name: 'layer1'}, {name: 'layer2'}
         ]);
    })

    it("all layers (*)", function() {
      var layers = [{name: 'layer1'}, {name: 'layer2'}, {name: 'points'}, {name: 'polygons'}];
      assert.deepEqual(findMatchingLayers(layers, '*'),
        [{name: 'layer1'}, {name: 'layer2'}, {name: 'points'}, {name: 'polygons'}]);
    })

    it("numerically indexed layers", function() {
      var layers = [{name: 'layer1'}, {name: 'layer2'}, {name: 'points'}, {name: 'polygons'}];
      var matches = findMatchingLayers(layers, '1,3');
      assert.deepEqual(matches,
       [{name: 'layer1'}, {name: 'points'}]);
    })

    it("a number that is not the index of a layer matches a layer name", function() {
      var layers = [{name: '2020'}, {name: '06'}, {name: '1'}];
      assert.deepEqual(findMatchingLayers(layers, '2020'), [{name: '2020'}]);
      assert.deepEqual(findMatchingLayers(layers, '06'), [{name: '06'}]);
      assert.deepEqual(findMatchingLayers(layers, '3,2020'), [{name: '1'}, {name: '2020'}]);
      assert.deepEqual(findMatchingLayers(layers, '2021'), []);
    })

    it("an index takes priority over a name", function() {
      var layers = [{name: '2'}, {name: '1'}];
      assert.deepEqual(findMatchingLayers(layers, '1'), [{name: '2'}]);
      assert.deepEqual(findMatchingLayers(layers, '2'), [{name: '1'}]);
    })

    it("no dupes", function() {
      var layers = [{name: 'points'}, {name: 'layer2'}];
      assert.deepEqual(findMatchingLayers(layers, '2,layer2,layer*,2'),
        [{name: 'layer2'}]);
    })

    it("layers with same suffix", function() {
        var layers = [{name: 'cz'}, {name: 'cz-points'}];
        assert.deepEqual(findMatchingLayers(layers, 'cz'),
          [{name: 'cz'}])
    })

    it('unmatched layer throws if flag is passed and no layer is matched', function() {
      var layers = [{layer: {name: 'foo'}}];
      assert.throws(function() {
        findMatchingLayerRefs(layers, 'bar', true)
      });
      // (but doesn't throw if layer is matched)
      assert.deepEqual(findMatchingLayerRefs(layers, 'foo', true), layers);
    })

    it('unmatched layer throws if it comes after a layer that is matched', function() {
      var layers = [{layer: {name: 'foo'}}, {layer: {name: 'baz'}}];
      ['foo,bar', 'bar,foo', 'foo,bar*', '1,3', '*,bar'].forEach(function(pattern) {
        assert.throws(function() {
          findMatchingLayerRefs(layers, pattern, true);
        }, /Missing layer/, pattern);
      });
      // (but not if a layer is matched twice)
      assert.deepEqual(findMatchingLayerRefs(layers, 'foo,foo,1,*', true), layers);
    })

  })

  describe('getLayerTargetId()', function () {
    it('layers with numbers for names are identified by position', function() {
      var layers = ['2', '1', '2020', '06', 'states'].map(name => ({name}));
      var catalog = new api.internal.Catalog();
      catalog.addDataset({layers, info: {}});
      var ids = layers.map(lyr => api.internal.getLayerTargetId(catalog, lyr));
      assert.deepEqual(ids, ['1', '2', '3', '4', 'states']);
      layers.forEach(function(lyr, i) {
        assert.equal(catalog.findCommandTargets(ids[i])[0].layers[0], lyr);
      });
    })
  })


})
