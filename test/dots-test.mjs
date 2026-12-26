import {
  getDataRecord,
  getBalancedDotCounts
} from '../src/commands/mapshaper-dots';
import api from '../mapshaper.js';
import assert from 'assert';


describe('mapshaper-dots.js', function () {
  describe('balanced rounding', function() {
    var data = {type: 'FeatureCollection', features: [2, 1].map(function(n, i) {
      var x = i * 2;
      return {
        type: 'Feature', properties: {id: i, a: n, b: 10},
        geometry: {type: 'Polygon', coordinates: [[[x,0], [x+1,0], [x+1,1], [x,1], [x,0]]]}
      };
    })};

    async function dots(options) {
      var cmd = '-i data.json -dots fields=a,b colors=pink,purple copy-fields=id ' + options + ' -o out.json';
      var output = await api.applyCommands(cmd, {'data.json': data});
      return JSON.parse(output['out.json']).features.map(function(f) {
        return f.properties.id + ':' + f.properties.fill;
      }).sort();
    }

    it('retains a small class at its largest remainder without changing the default', async function() {
      var common = ['0:purple', '0:purple', '1:purple', '1:purple'];
      assert.deepEqual(await dots('per-dot=5'), common);
      assert.deepEqual(await dots('per-dot=5 balanced'), ['0:pink'].concat(common));
    })

    it('requires a positive per-dot', async function() {
      await assert.rejects(dots('balanced'), /per-dot/);
      await assert.rejects(dots('balanced per-dot=0'), /per-dot/);
    })

    it('excludes missing polygons and breaks ties using earlier fields', function() {
      var records = [{a: 5, b: 5}, {a: 5, b: 5}, {a: 9, b: 9}, {a: 0, b: null}];
      var counts = getBalancedDotCounts([[[0]], [[1]], null, [[2]]], records, {fields: ['a', 'b'], per_dot: 10});
      assert.deepEqual(counts, [[1, 0], [0, 1], [0, 0], [0, 0]]);
    })

    it('spreads equal remainders over the input instead of bunching them at the start', function() {
      var records = Array(6).fill({a: 1});
      var counts = getBalancedDotCounts(Array(6).fill([[0]]), records, {fields: ['a'], per_dot: 3});
      assert.deepEqual(counts, [[0], [1], [0], [0], [1], [0]]);
    })

    it('rounds a half dot up after summing fractional values', function() {
      var counts = getBalancedDotCounts(Array(10).fill([[0]]), Array(10).fill({a: 0.05}), {fields: ['a'], per_dot: 1});
      assert.equal(counts.flat().reduce((a, b) => a + b), 1);
    })

    it('keeps whole dots and corrects systematic rounding up', function() {
      var records = [{a: 16}, {a: '7'}, {a: 30}];
      var counts = getBalancedDotCounts(Array(3).fill([[0]]), records, {fields: ['a'], per_dot: 10});
      assert.deepEqual(counts, [[1], [1], [3]]);
    })
  })

  describe('getDataRecord()', function () {
    it('copy_fields option', function () {
      var out = getDataRecord(0, {foo: 2, bar: 'a'}, {copy_fields: ['foo', 'bar']});
      assert.deepEqual(out, {foo: 2, bar: 'a'});
    })

    it('colors option', function () {
      var out = getDataRecord(1, null, {colors: ['red', 'green']});
      assert.deepEqual(out, {fill: 'green', r: 1.3})
    })

    it('values option', function () {
      var out = getDataRecord(1, null, {values: ['a', 'b']});
      assert.deepEqual(out, {fill: 'b', r: 1.3})
    })

    it('save-as option', function () {
      var out = getDataRecord(0, null, {values: ['a', 'b'], save_as: 'name'});
      assert.deepEqual(out, {name: 'a', r: 1.3})
    })


  })

})
