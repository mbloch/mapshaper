import api from '../mapshaper.js';
import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { getFieldTypes, getMixedFieldMessage } from '../src/datatable/mapshaper-mixed-fields';

function toRecords(values) {
  return values.map(function(val, i) { return {x: i, y: i, val: val}; });
}

// Returns the values of a field after exporting to a format and importing again,
// and any messages about mixed types
async function roundtrip(values, format) {
  var messages = [];
  var file = 'out.' + format;
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mapshaper-mixed-'));
  var restore = api.internal.getLoggingSetter();
  var output, dataset;
  api.internal.setLoggingFunctions(function() {
    messages.push(Array.from(arguments).join(' '));
  }, assert.fail, assert.fail, function() {});
  try {
    output = await api.applyCommands('-i in.json -points -o ' + file, {'in.json': toRecords(values)});
  } finally {
    restore();
  }
  try {
    Object.keys(output).forEach(function(name) {
      fs.writeFileSync(path.join(dir, name), output[name]);
    });
    dataset = await api.internal.importFileAsync(path.join(dir, file), {});
  } finally {
    fs.rmSync(dir, {recursive: true});
  }
  return {
    values: dataset.layers[0].data.getRecords().map(function(rec) { return rec.val ?? null; }),
    messages: messages.filter(function(msg) { return msg.includes('Field contains'); })
      .map(function(msg) { return msg.slice(msg.indexOf('[val]')); })
  };
}

describe('fields with mixed types', function () {

  it('getFieldTypes()', function() {
    function test(values, expected) {
      assert.deepEqual(getFieldTypes('val', toRecords(values)), expected);
    }
    test([], []);
    test([null, undefined], []);
    test([null, 1, 2], ['number']);
    test([1, 'a', 2, 'b', true], ['number', 'string', 'boolean']);
    test([new Date(), {a: 1}], ['date', 'object']);
    test(['', 1], ['number']);
    test([1, ''], ['number']);
    test(['', null], ['string']);
    assert.deepEqual(getFieldTypes('val', [null, {}, {val: 1}]), ['number']);
  });

  it('getMixedFieldMessage()', function() {
    assert.equal(getMixedFieldMessage('pop', ['number', 'string']),
      '[pop] Field contains numbers and strings; exporting as text');
    assert.equal(getMixedFieldMessage('pop', ['number', 'string', 'date']),
      '[pop] Field contains numbers, strings and dates; exporting as text');
  });

  ['shp', 'fgb', 'gpkg', 'parquet'].forEach(function(format) {
    describe(format, function() {
      it('mixed fields are exported as text, with a message', async function() {
        var a = await roundtrip([5, 'n/a', 7.5], format);
        assert.deepEqual(a.values, ['5', 'n/a', '7.5']);
        assert.deepEqual(a.messages, ['[val] Field contains numbers and strings; exporting as text']);
        var b = await roundtrip(['n/a', 5], format);
        assert.deepEqual(b.values, ['n/a', '5']);
        assert.deepEqual(b.messages, ['[val] Field contains strings and numbers; exporting as text']);
      });

      it('empty strings are missing values in a numeric field, in any position', async function() {
        assert.deepEqual(await roundtrip([5, '', 7], format), {values: [5, null, 7], messages: []});
        assert.deepEqual(await roundtrip(['', 5, 7], format), {values: [null, 5, 7], messages: []});
      });

      it('empty strings are missing values in boolean and date fields', async function() {
        var a = await roundtrip(['', true, false], format);
        assert.deepEqual(a, {values: [null, true, false], messages: []});
        var date = new Date(Date.UTC(2024, 1, 29));
        var b = await roundtrip(['', date], format);
        assert.strictEqual(b.values[0], null);
        assert.equal(new Date(b.values[1]).toISOString(), date.toISOString());
        assert.deepEqual(b.messages, []);
      });

      it('empty strings are preserved in text fields', async function() {
        assert.deepEqual(await roundtrip(['', 'a'], format), {values: ['', 'a'], messages: []});
        assert.deepEqual(await roundtrip(['', ''], format), {values: ['', ''], messages: []});
      });
    });
  });
});
