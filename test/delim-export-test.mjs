import api from '../mapshaper.js';
import assert from 'assert';
var utils = api.utils;
import iconv from 'iconv-lite';
import { DataTable } from '../src/datatable/mapshaper-data-table';
import { importDelim } from '../src/text/mapshaper-delim-import';
import { exportDelim, exportLayerAsDSV, getDelimValueFormatter } from '../src/text/mapshaper-delim-export';

describe('mapshaper-delim-export.js', function() {

  describe('getDelimValueFormatter()', function () {
    var csv = getDelimValueFormatter(',');
    var tsv = getDelimValueFormatter('\t');
    it('Applies quotes when needed', function () {
      assert.equal(csv('"'), '""""');
      assert.equal(csv('"yes" or "no"'), '"""yes"" or ""no"""');
      assert.equal(csv('\n\n'), '"\n\n"');
      assert.equal(csv('a\r'), '"a\r"');
      assert.equal(csv(',,'), '",,"');
      assert.equal(csv('\t'), '\t');
      assert.equal(tsv(',,'), ',,');
      assert.equal(tsv('\t'), '"\t"');
      assert.equal(tsv('a\tb'), '"a\tb"');
    })
    it('Number formatting', function () {
      assert.equal(csv(0), '0');
      assert.equal(csv(-45), '-45');
      assert.equal(csv(5.6), '5.6');
    })
    it('Decimal comma', function() {
      var csv = getDelimValueFormatter(',', {decimal_comma: true});
      assert.equal(csv(0), '"0"');
      assert.equal(csv(5.6), '"5,6"');
      assert.equal(csv(-0.66), '"-0,66"');
    })

  })

  describe('csv export with encoding=', function () {
    // iconv-lite's latin1 output changed in version 0.4.16 (? replacement stopped working)
    // reverted to v0.4.15
    it('latin-1', function (done) {
      var buf = utils.createBuffer('foo,bar\nétranger,外国人');
      var buf2 = iconv.encode('foo,bar\nétranger,外国人', 'latin1');
      api.applyCommands('-i input.csv -o output.csv encoding=latin-1', {'input.csv': buf}, function(err, output) {
        var csv = output['output.csv'];
        var str = api.internal.decodeString(csv, 'latin-1');
        assert.equal(str, 'foo,bar\nétranger,???');
        done();
      });
    })
    it('ascii', function (done) {
      var buf = utils.createBuffer('foo,bar\nétranger,外国人');
      api.applyCommands('-i input.csv -o output.csv encoding=ascii', {'input.csv': buf}, function(err, output) {
        var csv = output['output.csv'];
        var str = api.internal.decodeString(csv, 'ascii');
        assert.equal(str, 'foo,bar\n?tranger,???')
        done();
      });
    })
    it('utf-16be', function (done) {
      var buf = utils.createBuffer('foo,bar\nétranger,外国人');
      api.applyCommands('-i input.csv -o output.csv encoding=utf-16be', {'input.csv': buf}, function(err, output) {
        var csv = output['output.csv'];
        var str = api.internal.decodeString(csv, 'utf-16be');
        assert.equal(str, 'foo,bar\nétranger,外国人')
        done();
      });
    })
  })

  describe('exportLayerAsDSV()', function() {
    it('>10000 rows are exported as Buffer by default', function() {
      var rows = [],
          i=0;
      while(i++ < 10001) {
        rows.push({i: i, foo: 'bar'});
      }
      var layer = {data: new DataTable(rows)};
      var buf = exportLayerAsDSV(layer, ',');
      var str = buf.toString();
      var lines = str.split('\n');
      assert(Buffer.isBuffer(buf));
      assert.equal(lines.length, 10002);
      assert.equal(lines[0], 'i,foo');
      assert.equal(lines[lines.length - 1], '10001,bar');
      // and as string if to_string option is passed
      assert.equal(exportLayerAsDSV(layer, ',', {to_string: true}), str);
    })

    it('objects are exported as JSON', function() {
      var data = new DataTable([{foo: {}, bar: {a: 2}}]);
      var csv = exportLayerAsDSV({data: data}, ',');
      var target = 'foo,bar\n{},"{""a"":2}"';
      assert.equal(csv, target);
    });

    it('booleans are exported as "true" and "false"', function() {
      var data = new DataTable([{foo: true, bar: false}]);
      var csv = exportLayerAsDSV({data: data}, ',');
      var target = 'foo,bar\ntrue,false';
      assert.equal(csv, target);
    })

    it('dates are exported as ISO strings without extra quotes', function() {
      var data = new DataTable([{d: new Date(Date.UTC(2024, 1, 29))}, {d: null}, {d: new Date('')}]);
      assert.equal(exportLayerAsDSV({data: data}, ','), 'd\n2024-02-29T00:00:00.000Z\n\n');
      assert.equal(exportLayerAsDSV({data: data}, ' '),
        ['d', '2024-02-29T00:00:00.000Z', '', ''].map(s => s.padEnd(24)).join('\n'));
    })

    it('DBF date fields are exported to CSV and JSON as the same text', async function() {
      var csv = 'id,date\n1,2024-02-29\n2,1999-12-31';
      var dbf = await api.applyCommands('-i data.csv -each "date = new Date(date)" -o data.dbf', {'data.csv': csv});
      var out = await api.applyCommands('-i data.dbf -o data.csv -o data.json', {'data.dbf': dbf['data.dbf']});
      assert.equal(out['data.csv'].toString(),
        'id,date\n1,2024-02-29T00:00:00.000Z\n2,1999-12-31T00:00:00.000Z');
      assert.deepEqual(JSON.parse(out['data.json']).features.map(feat => feat.properties.date),
        ['2024-02-29T00:00:00.000Z', '1999-12-31T00:00:00.000Z']);
    })

    it('arrays are exported as JSON', function() {
      var data = new DataTable([{foo: [], bar: ["a", "b"]}]);
      var csv = exportLayerAsDSV({data: data}, ',');
      var target = 'foo,bar\n[],"[""a"",""b""]"';
      assert.equal(csv, target);
    });
  });

  describe('field_order= option', function () {
    it('field-order=ascending sorts in case-insensitive A-Z order', function () {
      var str = 'Z,A,b,D,c\nfoo,foo,foo,foo,bar';
      var dataset = importDelim(str, {});
      var output = exportLayerAsDSV(dataset.layers[0], ',', {field_order: 'ascending'});
      assert.equal(output, 'A,b,c,D,Z\nfoo,foo,bar,foo,foo');
    })
  })

  describe('import/export roundtrip', function() {
    function roundtrip(str) {
      var dataset = importDelim(str, {});
      var output = exportDelim(dataset, {});
      return output[0].content;
    }
    it('strings and numbers are preserved', function() {
      var input = 'a,b,c\nfoo,0,3';
      assert.equal(roundtrip(input), input);
    })

    it('semicolons are preserved', function() {
      var input = 'a;b;c\nfoo;0.3;0';
      assert.equal(roundtrip(input), input);
    })

    it('empty strings are preserved', function() {
      var input = 'a,b,c\nfoo,3,\n,,';
      assert.equal(roundtrip(input), input);
    })

    it('quoting is applied correctly', function() {
      var a = 'a,b,c,d,e\n"""",",,","a\nb","c\r",\t';
      var b = 'a|b|c|d|e\n""""|"||"|"a\nb"|"c\r"|,';
      assert.equal(roundtrip(a), a);
      assert.equal(roundtrip(b), b);
    })

  })

})
