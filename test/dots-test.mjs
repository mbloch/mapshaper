import {
  getDataRecord
} from '../src/commands/mapshaper-dots';
import { getDotCounts } from '../src/points/mapshaper-dot-counts';
import api from '../mapshaper.js';
import assert from 'assert';


describe('mapshaper-dots.js', function () {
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

  describe('getDotCounts()', function () {
    // polygons in a row: each one touches the polygons before and after it
    function row(values) {
      return function(id) {
        return [id - 1, id + 1].filter(i => i >= 0 && i < values.length);
      };
    }
    function count(values, degrees) {
      return getDotCounts(values, row(values), degrees);
    }

    it('0 degrees: each value is rounded', function () {
      assert.deepEqual(count([0.4, 1.4, 0.5, 2.6, 0], 0), [0, 1, 1, 3, 0]);
    })

    it('1 degree: adjacent fractions are combined', function () {
      assert.deepEqual(count([0.3, 0.4, 0.3], 0), [0, 0, 0]);
      assert.deepEqual(count([0.3, 0.4, 0.3], 1), [0, 1, 0]);
      assert.deepEqual(count([2.3, 5.4, 1.3], 1), [2, 6, 1]);
    })

    it('fractions are used once', function () {
      // ordinary rounding makes 4 dots from a total of 2.4
      assert.deepEqual(count([0.6, 0.6, 0.6, 0.6], 0), [1, 1, 1, 1]);
      assert.equal(count([0.6, 0.6, 0.6, 0.6], 1).reduce((a, b) => a + b), 2);
    })

    it('no dot is made if the total is less than half a dot', function () {
      assert.deepEqual(count([0.1, 0.2, 0.1], 1), [0, 0, 0]);
      assert.deepEqual(count([0.1, 0.3, 0.1], 1), [0, 1, 0]);
    })

    it('sparse values make the correct total', function () {
      // two of these 20 polygons should have a dot; three adjacent polygons only have 0.3
      var counts = count(Array(20).fill(0.1), 1);
      assert.equal(counts.reduce((a, b) => a + b), 2);
      assert.equal(Math.max(...counts), 1);
    })

    it('dots go where the most is left over', function () {
      assert.deepEqual(count([0.2, 0, 0.1, 0.3, 0.1, 0, 0.2], 1), [0, 0, 0, 1, 0, 0, 0]);
    })

    it('regions keep their share of the dots', function () {
      // 10 polygons with 1/5 dot are followed by 10 with 2/5 dot (expected: 2 and 4)
      var counts = count(Array(10).fill(0.2).concat(Array(10).fill(0.4)), 1);
      var first = counts.slice(0, 10).reduce((a, b) => a + b);
      assert.equal(counts.reduce((a, b) => a + b), 6);
      assert(first == 2 || first == 3);
    })

    it('totals are correct for random values', function () {
      for (var i = 0; i < 50; i++) {
        var values = Array.from({length: 40}, () => Math.random() * (i % 5 + 1) / 3);
        var expected = Math.round(values.reduce((a, b) => a + b));
        [1, 2].forEach(function(degrees) {
          var counts = count(values, degrees);
          assert.equal(counts.reduce((a, b) => a + b), expected);
          counts.forEach((n, i) => assert(Math.abs(n - values[i]) < 1));
        });
      }
    })

    it('2 degrees: neighbors of neighbors are included', function () {
      var values = [0.3, 0, 0.4, 0, 0.3, 0, 0, 0.45];
      assert.deepEqual(count(values, 1), [0, 0, 0, 0, 0, 0, 0, 1]);
      assert.deepEqual(count(values, 2), [0, 0, 1, 0, 0, 0, 0, 0]);
    })

    it('polygons with a value of 0 or a whole number do not receive extra dots', function () {
      assert.deepEqual(count([0.4, 0, 0.4], 2), [1, 0, 0]);
      assert.deepEqual(count([0.4, 3, 0.4], 1), [1, 3, 0]);
    })

    it('polygons without neighbors', function () {
      assert.deepEqual(getDotCounts([0.4, 0.5, 1.6], () => [], 1), [0, 1, 2]);
      assert.deepEqual(getDotCounts([0.4, 0.2], () => [], 1), [1, 0]); // example from issue #609
    })

    it('floating point errors do not add or remove dots', function () {
      assert.deepEqual(count([0.3 / 0.1, 0.7 / 0.1, 3 * 1.1 / 1.1], 1), [3, 7, 3]);
    })

    it('missing, invalid and negative values make no dots', function () {
      assert.deepEqual(count([null, undefined, NaN, -3.4], 0), [0, 0, 0, 0]);
      assert.deepEqual(count([null, undefined, NaN, -3.4], 1), [0, 0, 0, 0]);
    })
  })

  describe('per-dot= and spread=', function () {
    function square(x, props) {
      return {type: 'Feature', properties: props, geometry: {type: 'Polygon',
        coordinates: [[[x, 0], [x, 10], [x + 10, 10], [x + 10, 0], [x, 0]]]}};
    }
    var features = [square(0, {id: 'a', n: 30}), square(10, {id: 'b', n: 40}), square(20, {id: 'c', n: 30}),
      square(50, {id: 'd', n: 40})]; // d doesn't touch the others

    async function run(opts, arr) {
      var input = {type: 'FeatureCollection', features: arr || features};
      var out = await api.applyCommands('-i a.json -dots n copy-fields=id ' + opts + ' -o out.json', {'a.json': input});
      var json = JSON.parse(out['out.json']);
      return (json.features || []).map(f => f.properties.id).join('');
    }

    it('neighbors share by default', async function () {
      assert.equal(await run('per-dot=100'), 'b');
      assert.equal(await run('per-dot=100 spread=1'), 'b');
    })

    it('spread=0 rounds each polygon', async function () {
      assert.equal(await run('per-dot=100 spread=0'), '');
      assert.equal(await run('per-dot=20 spread=0'), 'aabbccdd');
    })

    it('counts are not changed without per-dot=', async function () {
      assert.equal(await run('', [square(0, {id: 'a', n: 2}), square(10, {id: 'b', n: 1})]), 'aab');
    })

    it('a feature without geometry does not contribute', async function () {
      var empty = {type: 'Feature', properties: {id: 'e', n: 500}, geometry: null};
      assert.equal(await run('per-dot=100', [empty].concat(features)), 'b');
    })

    it('invalid options cause an error', async function () {
      await assert.rejects(run('per-dot=100 spread=3'), /spread/);
      await assert.rejects(run('per-dot=100 spread=0.5'), /spread/);
      await assert.rejects(run('spread=1'), /per-dot/);
    })
  })

})
