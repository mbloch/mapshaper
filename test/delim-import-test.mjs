import api from '../mapshaper.js';
import assert from 'assert';
import helpers from './helpers';
import fs from 'fs';
import {
  importDelim,
  importDelim2,
  guessDelimiter,
  getFieldTypeHints,
  adjustRecordTypes
} from '../src/text/mapshaper-delim-import';

var internal = api.internal,
    utils = api.utils,
    fixPath = helpers.fixPath;

function stringifyEqual(a, b) {
  assert.equal(JSON.stringify(a), JSON.stringify(b));
}

describe('mapshaper-delim-import.js', function() {

  describe('importDelim2() releases the caller\'s buffer reference', function () {
    // When the caller passes a Buffer/ArrayBuffer, importDelim2 wraps it
    // in a BufferReader (which keeps its own reference) and then nulls
    // input.content so we don't hold both the source bytes and the
    // parsed records in memory for the duration of the parse.
    it('nulls input.content for Buffer input', function () {
      var input = {filename: 'test.csv', content: Buffer.from('a,b\n1,2')};
      var dataset = importDelim2(input, {});
      assert.equal(dataset.layers[0].data.size(), 1);
      assert.equal(input.content, null);
    });

    it('leaves input.content alone when content is already a string', function () {
      var input = {filename: 'test.csv', content: 'a,b\n1,2'};
      importDelim2(input, {});
      // String is the parse target; nulling would lose data.
      assert.equal(typeof input.content, 'string');
    });
  });

  describe('Auto-detecting UTF-8 and UTF-16 with BOM', function () {
    var content = `election_dt	county_name	polling_place_id	polling_place_name	precinct_name	house_num	street_name	city	state	zip
11/05/2019	ALAMANCE	1	ALAMANCE CIVITAN CLUB HOUSE	COBLE	3328	DOCTOR PICKETT RD	BURLINGTON	NC	27215`;

    it('utf16be sample', function (done) {
      var cmd = '-i test/data/text/utf16_le_bom.csv -o out.tsv'; //
      api.applyCommands(cmd, {}, function(err, output) {
        assert.equal(output['out.tsv'], content);
        done();
      });
    })

    it('utf16le sample', function (done) {
      var cmd = '-i test/data/text/utf16_be_bom.csv -o out.tsv'; //
      api.applyCommands(cmd, {}, function(err, output) {
        assert.equal(output['out.tsv'], content);
        done();
      });
    })

    it('utf8 sample', function (done) {
      var cmd = '-i test/data/text/utf8_bom.csv -o out.tsv'; //
      api.applyCommands(cmd, {}, function(err, output) {
        assert.equal(output['out.tsv'], content);
        done();
      });
    })
  })

  describe('csv decoding with -i', function () {

    it('-i csv-dedup-fields', function(done) {
      var csv = 'foo,foo,foo\na,b,c';
      var cmd = '-i csv-dedup-fields csv.csv -o';
      api.applyCommands(cmd, {'csv.csv': csv}, function(err, out) {
        var str = out['csv.csv'];
        assert.equal(str, 'foo1,foo2,foo3\na,b,c');
        done();
      });
    })

    it('duplicate field names are changed by default', function() {
      stringifyEqual(importRecords('name,pop,pop\na,1,2'), [{name: 'a', pop1: 1, pop2: 2}]);
      stringifyEqual(importRecords('pop,pop,pop2\n1,2,3'), [{pop1: 1, pop3: 2, pop2: 3}]);
      stringifyEqual(importRecords('name,pop,pop\na,1,2', {csv_fields: ['pop2']}), [{pop2: 2}]);
    })

    it('blank field names are not changed', function() {
      stringifyEqual(importRecords('name,pop,pop,,\na,1,2,,'), [{name: 'a', pop1: 1, pop2: 2}]);
      assert.throws(function() {
        importRecords('name,,\na,1,2', {csv_dedup_fields: true});
      }, /Column 2 contains data but has no name/);
    })

    it('-i csv-lines= csv-field-names= csv-fields= options', function(done) {
      var cmd = '-i test/data/text/states.csv csv-fields=A,D ' +
        'csv-field-names=A,B,C,D,E,F csv-skip-lines=1 csv-lines=2 -o format=json';
      api.applyCommands(cmd, {}, function(err, out) {
        var json = JSON.parse(out['states.json']);
        assert.deepEqual(json, [{ A: 'Alabama', D: 'AL' }, { A: 'Alaska', D: 'AK' }]);
        done();
      })
    });

    it('-i field-types= works with :str type hint', function (done) {
      var input = "fips\n00001";
      api.applyCommands('-i input.csv field-types=fips:str -o output.csv', {'input.csv': input}, function(err, output) {
        if (err) throw err;
        assert.equal(err, null);
        assert.equal(output['output.csv'], "fips\n00001");
        done();
      });
    })

    it('handle missing values in numeric fields', function(done) {
      var target = `Residence_Addresses_Latitude,Residence_Addresses_Longitude,Residence_Addresses_LatLongAccuracy,County,Voters_FIPS,Precinct
38.25722,-119.226515,GeoMatch5Digit,MONO,051,BRIDGEPORT
,,,MONO,051,BRIDGEPORT`;
      api.applyCommands('-i test/data/text/empty_fields.csv string-fields=Voters_FIPS -info -o data.csv',  function(err, out) {
        var output = out['data.csv'].toString();
        assert.equal(output, target);
        done();
      });
    })

    it('handle missing values in numeric fields 2', function(done) {
      var target = `County,Voters_FIPS,Precinct,Residence_Addresses_Latitude,Residence_Addresses_Longitude,Residence_Addresses_LatLongAccuracy
LOS ANGELES,037,ALTADENA-0046,34.1911,-118.158,GeoMatchRooftop
LOS ANGELES,037,ALTADENA-0048,,,`;
      api.applyCommands('-i test/data/text/empty_fields2.csv string-fields=Voters_FIPS  -o data.csv',  function(err, out) {
        var output = out['data.csv'].toString();
        assert.equal(output, target);
        done();
      });
    })

    it('filter fields with csv-fields= option', function(done) {
      var target = `County,Residence_Addresses_Latitude,Residence_Addresses_Longitude
LOS ANGELES,34.1911,-118.158
LOS ANGELES,,`;
      api.applyCommands('-i test/data/text/empty_fields2.csv csv-fields=County,Residence_Addresses_Latitude,Residence_Addresses_Longitude  -o data.csv',  function(err, out) {
          var output = out['data.csv'].toString();
          assert.equal(output, target);
          done();
        });
      })

    it('handle empty files', function(done) {
      api.applyCommands('-i empty.csv -o', {'empty.csv': ''}, function(err, out) {
        assert(!err);
        assert.strictEqual(out['empty.csv'], '');
        done();
      });
    });

    it('handle files with no data rows', function(done) {
      api.applyCommands('-i empty.csv -o', {'empty.csv': 'ID,STATE,VALUE'}, function(err, out) {
        assert(!err);
        // field names are lost
        assert.strictEqual(out['empty.csv'], '');
        done();
      });
    });

    it('missing fields are filled out with nulls', function(done) {
      api.applyCommands('-i test.csv -o', {'test.csv': 'ID,STATE,VALUE\n1\n2,WA,300'}, function(err, out) {
        assert(!err);
        assert.strictEqual(out['test.csv'], 'ID,STATE,VALUE\n1,,\n2,WA,300');
        done();
      });
    });

    it('extra fields are dropped', function(done) {
      api.applyCommands('-i test.csv -o', {'test.csv': 'ID,STATE\n1,OR,3000\n2,WA'}, function(err, out) {
        assert(!err);
        assert.strictEqual(out['test.csv'], 'ID,STATE\n1,OR\n2,WA');
        done();
      });
    });

    it('latin-1', function (done) {
      var buf = internal.encodeString('chars,chars2\r\n»¼ü©Å÷,è绿', 'latin1');
      api.applyCommands('-i chars.csv encoding=latin1 -o out.tsv', {'chars.csv': buf}, function(err, output) {
        assert.equal(output['out.tsv'], 'chars\tchars2\n»¼ü©Å÷\tè?');
        done();
      })
    })

    it('big5', function (done) {
      var buf = internal.encodeString('a|b\r\n長生殿|彈詞', 'big5');
      api.applyCommands('-i chars.csv encoding=big5 -o delimiter=; out.csv', {'chars.csv': buf}, function(err, output) {
        assert.equal(output['out.csv'], 'a;b\n長生殿;彈詞');
        done();
      })
    })
  })


  function importRecords(str, opts) {
    var dataset = importDelim(str, opts);
    return dataset.layers[0].data.getRecords();
  }

  describe('importDelim()', function() {
    it('handle empty  fields', function() {
      var csv = "number,name\n3,foo\n,\n";
      var records = importRecords(csv);
      var target = [{number: 3, name: 'foo'}, {number: null, name: ''}];
      assert.deepStrictEqual(records, target);
    })

    it('detect numeric field when first record is empty', function() {
      var str = 'a,b,c\n,"",0\n3,4,5';
      var records = importRecords(str);
      var target = [{a:null, b:null, c:0}, {a:3, b:4, c:5}];
      assert.deepStrictEqual(records, target);
    })

    it('detect numeric field when whitespace is present', function() {
      var str = 'a\tb\tc\n 3\t4 \t  5  ';
      var records = importRecords(str);
      var target = [{a:3, b:4, c:5}];
      assert.deepStrictEqual(records, target);
    })

    it('detect numeric field when field contains "NA" (from R export) or "NaN"', function() {
      var str = 'a,b,c,d\n  NA,4,NA,NaN\n3,"NA",NA,9';
      var records = importRecords(str);
      var target = [{a:null, b:4, c:"NA", d: null}, {a:3, b:null, c:"NA", d: 9}];
      assert.deepStrictEqual(records, target);
    })

    it('detect string field when first value looks like a number', function() {
      var str = 'a,b\n2,0\n4a,8x';
      var records = importRecords(str);
      var target = [{a:'2', b:'0'}, {a:'4a', b:'8x'}];
      assert.deepStrictEqual(records, target);
    })

    it('retain whitespace in string fields', function() {
      var str = 'a,b,c\n" ", , a ';
      var records = importRecords(str);
      var target = [{a:' ', b:' ', c:' a '}];
      assert.deepStrictEqual(records, target);
    })

    it('type hints prevent auto-detection of number fields', function() {
      var str = 'a\tb\tc\n3\t4\t5';
      var records = importRecords(str, {field_types: ['a:str','b:string']});
      var target = [{a:"3", b:"4", c:5}];
      assert.deepStrictEqual(records, target);
    })

    it('type hints force numeric conversion', function() {
      var str = 'a\tb\tc\nfour\t\t5';
      var records = importRecords(str, {field_types: ['a:num','b:number']});
      var target = [{a:null, b:null, c:5}];
      assert.deepStrictEqual(records, target);
    })

    it('ignore unnamed columns', function() {
      stringifyEqual(importRecords('\n\n'), [{}]);
      stringifyEqual(importRecords(',foo,\na,b,\n'), [{foo:'b'}]);
    })

    it('error if an unnamed column contains data (except the first column)', function() {
      assert.throws(function() {
        importRecords('name,,pop\nAlabama,,1\nAlaska,02,2\n');
      }, /Column 2 contains data but has no name.*csv-skip-lines=1 csv-field-names=/);
      assert.throws(function() {
        importRecords(',foo,\na,b,c\n');
      }, /Column 3 contains data/);
    })

    it('unnamed columns are allowed if they are excluded by csv-fields= or named by csv-field-names=', function() {
      var str = 'name,,pop\nAlabama,01,a\n';
      stringifyEqual(importRecords(str, {csv_fields: ['name', 'pop']}), [{name: 'Alabama', pop: 'a'}]);
      stringifyEqual(importRecords(str, {csv_skip_lines: 1, csv_field_names: ['name', 'id', 'pop'], string_fields: ['id']}),
        [{name: 'Alabama', id: '01', pop: 'a'}]);
    })

    it('error about an unnamed column mentions lines above the table', function() {
      var str = 'Population by state,,\nReleased 2021,,\nname,fips,pop\nAlabama,01,5\nAlaska,02,6\n';
      assert.throws(function() {
        importRecords(str);
      }, /first 2 lines.*csv-skip-lines=2/);
      assert.throws(function() {
        importRecords(str, {csv_skip_lines: 1});
      }, /first 2 lines.*csv-skip-lines=2/);
    })

    it('ignore whitespace column names', function() {
      stringifyEqual(importRecords(' ,  ,foo, \na, ,c,\n'), [{foo: 'c'}]);
    })
  })

  describe('infer export delimiter from filename, if possible', function () {
    it('.tsv implies tab-delimited text', function (done) {
      var cmd = '-i test/data/text/two_states.csv -o output.tsv';
      api.applyCommands(cmd, {}, function(err, output) {
        assert.ok(output['output.tsv'].indexOf('\t') > -1); // got tabs
        done();
      })
    })

    it('use input delimiter if export filename is ambiguous', function (done) {
      var cmd = '-i test/data/text/two_states.csv -o output.txt';
      api.applyCommands(cmd, {}, function(err, output) {
        var o = output[0];
        assert.ok(output['output.txt'].indexOf(',') > -1); // got commas
        done();
      })
    })

    it('use comma as default delimiter if other methods fail', function (done) {
      var cmd = '-i test/data/shapefile/two_states.shp -o output.txt';
      api.applyCommands(cmd, {}, function(err, output) {
        var o = output[0];
        assert.ok(output['output.txt'].indexOf(',') > -1); // got commas
        done();
      })
    })

    it('.csv in output filename implies comma-delimited text', function (done) {
      var cmd = '-i test/data/text/two_states.tsv -o output.csv';
      api.applyCommands(cmd, {}, function(err, output) {
        var o = output[0];
        assert.ok(output['output.csv'].indexOf(',') > -1); // got commas
        done();
      })
    })
  })

  describe('Importing dsv with encoding= option', function() {
    it ('utf16 (be)', function(done) {
      var cmd = '-i test/data/text/utf16.txt encoding=utf16';
      api.internal.testCommands(cmd, function(err, data) {
        assert.deepEqual(data.layers[0].data.getRecords(), [{NAME: '国语國語'}])
        done();
      });
    })

    it ('utf16 (be) with BOM', function(done) {
      var cmd = '-i test/data/text/utf16bom.txt encoding=utf16';
      api.internal.testCommands(cmd, function(err, data) {
        var rec = data.layers[0].data.getRecords()[0];
        assert.deepEqual(rec, {NAME: '国语國語'})
        done();
      });
    })

    it ('utf16be with BOM', function(done) {
      var cmd = '-i test/data/text/utf16bom.txt encoding=utf-16be';
      api.internal.testCommands(cmd, function(err, data) {
        var rec = data.layers[0].data.getRecords()[0];
        assert.deepEqual(rec, {NAME: '国语國語'})
        done();
      });
    })

    it ('utf16le with BOM', function(done) {
      var cmd = '-i test/data/text/utf16le_bom.txt encoding=utf16le';
      api.internal.testCommands(cmd, function(err, data) {
        var rec = data.layers[0].data.getRecords()[0];
        assert.deepEqual(rec, {NAME: '国语國語'})
        done();
      });
    })

    it ('utf8 with BOM', function(done) {
      var cmd = '-i test/data/text/utf8bom.txt';
      api.internal.testCommands(cmd, function(err, data) {
        var rec = data.layers[0].data.getRecords()[0];
        assert.deepEqual(rec, {NAME: '国语國語'})
        done();
      });
    })

  })


  describe('parseNumber()', function() {
    it('undefined -> null', function() {
      assert.strictEqual(utils.parseNumber(undefined), null);
    })

    it ('"" -> null', function() {
      assert.strictEqual(utils.parseNumber(""), null);
    })

    it ('"1e3" -> 1000', function() {
      assert.equal(utils.parseNumber('1e3'), 1000);
    })

    it (',, -> null', function() {
      assert.strictEqual(utils.parseNumber(',,'), null);
    })

    it (', -> null', function() {
      assert.strictEqual(utils.parseNumber(','), null);
    })

    it ('. -> null', function() {
      assert.strictEqual(utils.parseNumber('.'), null);
    })

    it('parses decimal numbers', function() {
      assert.equal(utils.parseNumber('-43.2'), -43.2)
    })

    it('parses decimal numbers with positive sign', function() {
      assert.equal(utils.parseNumber('+43.2'), 43.2)
    })

    it('parses numbers with spaces', function() {
      assert.equal(utils.parseNumber('-2.0  '), -2)
      assert.strictEqual(utils.parseNumber('  0'), 0)
    })

    it('identifies numbers with comma delimiters', function() {
      assert.strictEqual(utils.parseNumber('3,211'), 3211)
      assert.strictEqual(utils.parseNumber('-2,000,000.0  '), -2e6)
    })

    it('identifies scientific notation', function() {
      assert.strictEqual(utils.parseNumber('1.3e3'), 1.3e3);
    })

    it('reject alphabetic words', function() {
      assert.strictEqual(utils.parseNumber('Alphabet'), null)
    })

    it('parse hex numbers', function() {
      assert.strictEqual(utils.parseNumber('0xcc'), 0xcc);
    })

    it('reject empty strings', function() {
      assert.strictEqual(utils.parseNumber(''), null)
      assert.strictEqual(utils.parseNumber(' '), null)
    })

    it('rejects street addresses', function() {
      assert.strictEqual(utils.parseNumber('312 Orchard St'), null);
    })

    it('rejects dates', function() {
      assert.strictEqual(utils.parseNumber('2013-12-03'), null);
    })
  })

  describe('parseIntlNumber()', function() {
    it('csv-decimal-comma option', function(done) {
      var csv = 'num\n"20,1"\n"-5,0"';
      var cmd = '-i data.csv decimal-comma -o format=json';
      api.applyCommands(cmd, {'data.csv': csv}, function(err, out) {
        assert.deepEqual(JSON.parse(out['data.json']), [{num: 20.1}, {num: -5}]);
        done();
      });
    })


    it('comma decimal', function() {
      assert.equal(utils.parseIntlNumber('123,10'), 123.10);
    })

    it('point separator', function() {
      assert.equal(utils.parseIntlNumber('1.000.000'), 1e6);
    })

    it('point and comma', function() {
      assert.equal(utils.parseIntlNumber('1.000.000,5'), 1000000.5);
    })

    it('space and comma', function() {
      assert.equal(utils.parseIntlNumber('1 000 000,5'), 1000000.5);
    })
  })


  describe('guessDelimiter()', function () {
    it('guesses CSV', function () {
      assert.equal(guessDelimiter("a,b\n1,2"), ',');
    })

    it("guesses TSV", function() {
      assert.equal(guessDelimiter("a\tb\n1,2"), '\t');
    })

    it('imports all named fields when a TSV header starts with an empty field', function () {
      var dataset = importDelim('\tcount\nrow-id\t2', {});
      assert.deepEqual(dataset.layers[0].data.getRecords(), [{count: 2}]);
      assert.equal(dataset.info.input_delimiter, '\t');
    });

    it("guesses pipe delim", function() {
      assert.equal(guessDelimiter("a|b\n1,2"), '|');
    })

    it("guesses semicolon delim", function() {
      assert.equal(guessDelimiter("a;b\n1;2"), ';');
    })

    it('ignores quoted delimiters in CSV headers', function () {
      var dataset = importDelim('"a|b",count\nvalue,2', {});
      assert.equal(dataset.info.input_delimiter, ',');
      assert.deepEqual(dataset.layers[0].data.getRecords(), [{ 'a|b': 'value', count: 2 }]);
    })

    it('header contains a quote mark', function () {
      assert.equal(guessDelimiter('size 5";count\n1;"a,b"'), ';');
      assert.equal(guessDelimiter('5"x|6",7"\n'), '|');
    })

    it('finds the delimiter after an escaped quote and line break in a header', function () {
      assert.equal(guessDelimiter('"a,""b\nc";count\r\nvalue;2'), ';');
    })
  })

  describe('csv_skip_lines option: delimiter is detected after the skipped lines', function () {
    function test(str, linesToSkip, delim, records, opts) {
      var dataset = importDelim2({content: str}, Object.assign({csv_skip_lines: linesToSkip}, opts));
      assert.equal(dataset.info.input_delimiter, delim);
      assert.deepEqual(dataset.layers[0].data.getRecords(), records);
    }

    it('title containing spaces', function () {
      test('Census data\na,b\n1,2', 1, ',', [{a: 1, b: 2}]);
    })

    it('title containing other delimiters', function () {
      test('Source: "Census, 2020"\r\nA|B, C\r\n\r\na;b\r\n1;2', 3, ';', [{a: 1, b: 2}]);
    })

    it('quoted line break in a skipped line', function () {
      test('"Census\ndata, 2020"\na\tb\n1\t2', 1, '\t', [{a: 1, b: 2}]);
    })

    it('skipped text is longer than the text sample', function () {
      var notes = 'Some notes, etc. '.repeat(300) + '\n';
      test(notes + notes + 'a|b\n1|2', 2, '|', [{a: 1, b: 2}]);
    })

    it('UTF-16 text', function () {
      var notes = 'Some notes, etc. '.repeat(300) + '\n';
      var content = Buffer.from('\ufeff' + notes + 'a|b\n1|2', 'utf16le');
      // using the bundled function, because decoding UTF-16 requires iconv-lite
      var dataset = internal.importDelim2({content: content}, {csv_skip_lines: 1});
      assert.deepEqual(dataset.layers[0].data.getRecords(), [{a: 1, b: 2}]);
    })

    it('space-aligned text', function () {
      test('Parts, 2020\nsize  name\n12    bolt\n14    nut', 1, ' ',
        [{size: 12, name: 'bolt'}, {size: 14, name: 'nut'}]);
    })

    it('all lines are skipped', function () {
      test('a;b\n1;2', 5, ',', []);
    })
  })

  describe('getFieldTypeHints()', function () {
    it('identify number and string types', function () {
      var opts = {field_types: "fips:string,count:number,other".split(',')};
      var index = getFieldTypeHints(opts);
      assert.deepEqual(index, {fips: 'string', count: 'number'})
    })

    it('accept alternate type names', function () {
      var opts = {field_types: "fips:s,count:n,other:STR".split(',')};
      var index = getFieldTypeHints(opts);
      assert.deepEqual(index, {fips: 'string', count: 'number', other: 'string'})
    })

    it('accept + prefix for numeric types', function () {
      var opts = {field_types: "+count,+other".split(',')};
      var index = getFieldTypeHints(opts);
      assert.deepEqual(index, {count: 'number', other: 'number'})
    })

    it('accept inconsistent type hints', function () {
      var opts = {field_types: "fips,count,fips:str".split(',')};
      var index = getFieldTypeHints(opts);
      assert.deepEqual(index, {fips: 'string'})
    })

    it('accept inconsistent type hints 2', function () {
      var opts = {field_types: "fips:str,count,fips".split(',')};
      var index = getFieldTypeHints(opts);
      assert.deepEqual(index, {fips: 'string'})
    })
  })

  describe('adjustRecordTypes()', function () {
    it('convert numbers by default', function () {
      var records = [{foo:"0", bar:"4,000,300", baz: "0xcc", goo: '300 E'}];
      adjustRecordTypes(records);
      stringifyEqual(records, [{foo:0, bar:4000300, baz: 0xcc, goo: '300 E'}])
    })

    it('protect string-format numbers with type hints', function() {
      var records = [{foo:"001", bar:"001"}],
          opts = {field_types: ['foo:string', 'bar']};
      adjustRecordTypes(records, opts);
      stringifyEqual(records, [{foo:"001", bar:1}])
    })

    it('protect string-format numbers with string-fields= option', function() {
      var records = [{foo:"001", bar:"001"}],
          opts = {string_fields: ['foo']};
      adjustRecordTypes(records, opts);
      stringifyEqual(records, [{foo:"001", bar:1}])
    })

    it('string-fields=* matches all fields', function() {
      var records = [{foo:"001", bar:"001"}],
          opts = {string_fields: ['*']};
      adjustRecordTypes(records, opts);
      stringifyEqual(records, [{foo:"001", bar:"001"}])
    })

    it('bugfix 1: handle numeric data (e.g. from dbf)', function() {
      var records = [{a: 0, b: 23.2, c: -12}],
          opts = {field_types: ['a', 'b:number', 'c']};
      adjustRecordTypes(records, opts);
      stringifyEqual(records, [{a: 0, b: 23.2, c: -12}])
    })

  })


  describe('importDelim2() type detection matches adjustRecordTypes()', function () {
    var values = ['', ' ', '1', '-2.5', '3,000', '1,5', 'NA', 'NaN', '0x1f', '1e3', 'abc', ' 4 ', '001'];
    var names = ['a', 'b', 'c', 'a'];
    var optionSets = [
      {},
      {field_types: ['a:str']},
      {field_types: ['b:num']},
      {field_types: ['*:num']},
      {string_fields: ['*']},
      {string_fields: ['c'], field_types: ['c:num']},
      {decimal_comma: true}
    ];
    // seeded random number generator (mulberry32)
    var seed = 9876;
    function random(n) {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return Math.floor(((t ^ t >>> 14) >>> 0) / 4294967296 * n);
    }

    optionSets.forEach(function(opts) {
      it(JSON.stringify(opts), function () {
        for (var trial=0; trial<100; trial++) {
          var header = names.slice(0, 1 + random(names.length));
          var lines = [header.join(',')];
          var rowCount = random(6);
          // mostly use values from a few types, so that some fields are numeric
          var pool = values.slice(0, 3 + random(values.length - 2));
          for (var i=0; i<rowCount; i++) {
            lines.push(header.map(function() {
              return '"' + pool[random(pool.length)] + '"';
            }).join(','));
          }
          var csv = lines.join('\n');
          var expected = internal.readDelimRecords(new internal.BufferReader(Buffer.from(csv)), ',', opts);
          adjustRecordTypes(expected, opts);
          var output = importDelim2({content: Buffer.from(csv)}, opts);
          assert.deepStrictEqual(output.layers[0].data.getRecords(), expected, csv);
        }
      });
    });
  });

  describe('importDelim2()', function () {
    it('import from a file', function () {
      var input = {
        filename: 'test/data/text/states.csv'
      };
      var output = api.internal.importDelim2(input);
      var records = output.layers[0].data.getRecords();
      assert.equal(records.length, 52)
      assert.deepEqual(records[0], {
        STATE_NAME: 'Alabama',
        STATE_FIPS: 1,
        SUB_REGION: 'East South Central',
        STATE_ABBR: 'AL',
        POP2010: 4779736,
        POP10_SQMI: 92.5
      })
    })

    it('import file with filter', function () {
      var input = {
        filename: 'test/data/text/states.csv'
      };
      var opts = {
        csv_filter: 'STATE_NAME == "Colorado"'
      };
      var output = api.internal.importDelim2(input, opts);
      var records = output.layers[0].data.getRecords();
      assert.equal(records.length, 1)
      assert.deepEqual(records[0], {
        STATE_NAME: 'Colorado',
        STATE_FIPS: 8,
        SUB_REGION: 'Mountain',
        STATE_ABBR: 'CO',
        POP2010: 5029196,
        POP10_SQMI: 48.30
      })
    })

    it('import string with filter', function () {
      var str = fs.readFileSync('test/data/text/states.csv', 'utf8');
      var input = {
        content: str
      };
      var opts = {
        csv_filter: 'STATE_NAME == "Colorado"',
        csv_fields: 'STATE_NAME,SUB_REGION,POP2010,POP10_SQMI'.split(',')
      };
      var output = api.internal.importDelim2(input, opts);
      var records = output.layers[0].data.getRecords();
      assert.equal(records.length, 1)
      assert.deepEqual(records[0], {
        STATE_NAME: 'Colorado',
        SUB_REGION: 'Mountain',
        POP2010: 5029196,
        POP10_SQMI: 48.30
      })
    })

  })

  describe('importDelim()', function () {
    it('apply row filter before counting lines', function() {
      var str = 'foo\na\nb\nc\nd\ne\nf';
      var dataset = importDelim(str, {csv_lines: 2, csv_filter:'foo != "a" && foo != "c"'});
      var arr = dataset.layers[0].data.getRecords();
      assert.deepEqual(arr, [{foo: 'b'}, {foo: 'd'}])
    })

    it('should detect tab delimiter', function () {
      var str = 'a\tb\n1\t"boo ya"'
      var dataset = importDelim(str);
      stringifyEqual(dataset.layers[0].data.getRecords(), [{a: 1, b: 'boo ya'}]);
      assert.equal(dataset.info.input_delimiter, '\t')
    })

    it('comma delim', function () {
      var str = 'a,b\n"1","2"';
      var data = importDelim(str);
      stringifyEqual(data.layers[0].data.getRecords(), [{a: 1, b: 2}]);
    })

    it('missing string field is imported as empty string', function() {
      var str = 'a,b\nc,d\ne';
      var data = importDelim(str);
      assert.deepStrictEqual(data.layers[0].data.getRecords(), [{a: 'c', b: 'd'}, {a: 'e', b: ''}])
    });

    it('missing number is imported as null', function() {
      var str = 'a,b\n,1\n2,3';
      var data = importDelim(str);
      assert.deepStrictEqual(data.layers[0].data.getRecords(), [{a: null, b: 1}, {a: 2, b: 3}])
    });

    it('parse csv with quoted field including comma', function () {
      var str = 'a,b\n1,"foo, bar"'
      var data = importDelim(str);
      stringifyEqual(data.layers[0].data.getRecords(), [{a: 1, b: 'foo, bar'}]);
    })

    it('import tab-delim, quoted string', function () {
      var str = 'a\tb\n1\t"boo ya"'
      var data = importDelim(str);
      stringifyEqual(data.layers[0].data.getRecords(), [{a: 1, b: 'boo ya'}]);
    })

    it('import pipe-delim, trailing newline', function () {
      var str = 'a|b\n1|"boo"\n'
      var data = importDelim(str);
      stringifyEqual(data.layers[0].data.getRecords(), [{a: 1, b: 'boo'}]);
    })

    it('import single column of values w/ mixed return types', function () {
      var str = 'a\n1\r\n0\r30'
      var data = importDelim(str);
      stringifyEqual(data.layers[0].data.getRecords(), [{a: 1}, {a: 0}, {a: 30}]);
    })

  })

});
