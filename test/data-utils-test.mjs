import api from '../mapshaper.js';
import assert from 'assert';
import {
  fixInconsistentFields,
  getColumnType,
  getInputParser,
  getUniqFieldNames,
  getValueType
} from '../src/datatable/mapshaper-data-utils';


describe('mapshaper-data-utils.js', function () {

  describe('getValueType()', function() {
    it('Date objects are type "date"', function() {
      assert.equal(getValueType(new Date()), 'date');
    });

    it('null is type null, not "object"', function() {
      assert.strictEqual(getValueType(null), null)
    })

    it('undefined is type null', function() {
      assert.strictEqual(getValueType(void 0), null)
      assert.strictEqual(getValueType(undefined), null)
    })

    it('0 is type "number"', function() {
      assert.strictEqual(getValueType(0), "number")
    })
  })

  describe('getColumnType()', function() {
    it('missing field is type null', function() {
      assert.strictEqual(getColumnType('foo', [{}]), null)
      assert.strictEqual(getColumnType('foo', []), null)
    })

    // it('only NaN is type null', function() {
    //   assert.strictEqual(getColumnType('foo', [{foo: NaN}]), null)
    // })

    it('string field is type "string"', function() {
      assert.strictEqual(getColumnType('foo', [{}, {foo: ''}]), 'string')
      assert.strictEqual(getColumnType('foo', [{foo: 'bar'}]), 'string')
    })
    it('mixed-type field: first non-empty type (TODO: rethink this)', function() {
      assert.strictEqual(getColumnType('foo', [{foo: 0}, {foo: ''}]), 'number')
    })
  })

  describe('fixInconsistentFields()', function () {

    it('csv output contains all fields from inconsistent JSON table', function(done) {
      var json = [{}, {foo: 'a', bar: 1}, {foo: 'b'}]
      api.applyCommands('-i input.json -o format=csv output.csv', {'input.json': json}, function(err, output) {
        assert.equal(output['output.csv'], 'foo,bar\n,\na,1\nb,');
        done();
      });
    })

    it('patches missing fields with undefined', function () {
      if (!assert.deepStrictEqual) return;
      var arr = [{foo: null}, {bar: 0}, null];
      fixInconsistentFields(arr);
      assert.deepStrictEqual(arr, [{foo: null, bar: undefined}, {foo: undefined, bar: 0}, {foo: undefined, bar: undefined}])
    })
  })

  describe('getInputParser("date")', function () {
    var parse = getInputParser('date');
    function test(str, expected) {
      it(str, function () {
        var d = parse(str);
        assert.equal(d && d.toISOString(), expected);
      });
    }
    // strings without a time zone are parsed as UTC
    test('2024-02-29', '2024-02-29T00:00:00.000Z');
    test(' 2024-02-29 ', '2024-02-29T00:00:00.000Z');
    test('2024-02', '2024-02-01T00:00:00.000Z');
    test('2/29/2024', '2024-02-29T00:00:00.000Z');
    test('12-16-2026', '2026-12-16T00:00:00.000Z');
    test('Feb 29, 2024', '2024-02-29T00:00:00.000Z');
    test('29 August 2024', '2024-08-29T00:00:00.000Z');
    test('2024-02-29 10:00', '2024-02-29T10:00:00.000Z');
    test('2024-02-29T10:00:15', '2024-02-29T10:00:15.000Z');
    test('2024-02-29T10:00:15.250', '2024-02-29T10:00:15.250Z');
    test('2/29/2024 10:00 PM', '2024-02-29T22:00:00.000Z');
    test('2024-03-10 02:30', '2024-03-10T02:30:00.000Z'); // skipped by DST in the U.S.
    // time zones are respected
    test('2024-02-29T00:00Z', '2024-02-29T00:00:00.000Z');
    test('2024-02-29T10:00-05:00', '2024-02-29T15:00:00.000Z');
    test('2024-02-29 10:00 +0900', '2024-02-29T01:00:00.000Z');
    test('2/29/2024 10:00 EST', '2024-02-29T15:00:00.000Z');
    test('Thu, 29 Feb 2024 10:00:00 GMT', '2024-02-29T10:00:00.000Z');
    test('Thu Feb 29 2024 10:00:00 GMT-0500 (Eastern Standard Time)', '2024-02-29T15:00:00.000Z');
    // invalid dates
    test('', null);
    test('n/a', null);
    test('2024-13-01', null);
  })

  describe('getUniqFieldNames()', function () {
    it('truncate fields, without replacing pre-exisiting names', function () {
      var fields = ['foobar2', 'foobar', 'foobar1'];
      var out = getUniqFieldNames(fields, 6);
      assert.deepEqual(out, ['foob_1', 'foobar', 'foob_2']);
    })
  })

});
