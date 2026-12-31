import assert from 'assert';
import {
  parseColorList,
  parseStringList,
  splitListItems,
  splitShellTokens,
  parsePercent,
  parseNumberOrPercentList,
  splitRampLists,
  listHasRampNames
} from '../src/cli/mapshaper-option-parsing-utils';

describe('mapshaper-option-parsing-utils.js', function () {

  describe('splitRampLists()', function () {
    it('splits a list into an unnamed list and named lists', function () {
      assert.deepEqual(splitRampLists(parseColorList('#ccc,#999,sea:#003,#06c')), {'': ['#ccc', '#999'], sea: ['#003', '#06c']});
      assert.deepEqual(splitRampLists(parseColorList('Desert:red,blue,steppe:green')), {desert: ['red', 'blue'], steppe: ['green']});
      assert.deepEqual(splitRampLists(parseColorList('rgb(0, 0, 0),sea:rgb(1,2,3)')), {'': ['rgb(0,0,0)'], sea: ['rgb(1,2,3)']});
      assert.equal(splitRampLists([]), null);
    });

    it('keeps the numbers of a breaks list', function () {
      var list = parseNumberOrPercentList('0,50,sea:-6000,0');
      assert.deepEqual(list, [0, 50, 'sea:-6000', 0]);
      assert.deepEqual(splitRampLists(list), {'': [0, 50], sea: [-6000, 0]});
      assert.deepEqual(splitRampLists(parseNumberOrPercentList('sea:50%')), {sea: ['50%']});
    });

    it('rejects a list given twice', function () {
      assert.throws(function() { splitRampLists(['sea:red', 'sea:blue']); }, /given twice/);
    });

    it('listHasRampNames()', function () {
      assert(listHasRampNames(['red', 'sea:blue']));
      assert(!listHasRampNames(['red', '#00f', 0]));
      assert(!listHasRampNames(null));
    });
  });

  describe('parsePercent()', function () {
    it('correctly parse values with %', function () {
      assert.equal(parsePercent('4%'), 0.04);
      assert.equal(parsePercent('0%'), 0);
      assert.equal(parsePercent('100%'), 1);
    })

    it('correctly parse fractions', function () {
      assert.equal(parsePercent('0.04'), 0.04);
      assert.equal(parsePercent('0'), 0);
      assert.equal(parsePercent('1'), 1);
    })

    it('throws on invalid values', function () {
      assert.throws(function() {
        parsePercent('a');
      });
      assert.throws(function() {
        parsePercent('101%');
      });
      assert.throws(function() {
        parsePercent('10');
      });
      assert.throws(function() {
        parsePercent('-1%');
      });
    })

  })

  describe('parseStringList()', function () {
    var list1 = '"County FIPS,State FIPS"',
        list2 = '"County FIPS","State FIPS"';

    function test(str, target) {
      assert.deepEqual(parseStringList(str), target);
    }

    it('quoted strings with commas are accepted', function() {
      var list = '"rgb(0,0,0)","rgb(3,3,3)"';
      test(list, ['rgb(0,0,0)','rgb(3,3,3)'])
    })

    it(list1, function() {
      test(list1, ["County FIPS", "State FIPS"]);
    })

    it(list2, function() {
      test(list2, ["County FIPS", "State FIPS"]);
    })

    it('Internal quotes are ignored', function() {
      var str = "Clinton '16,Hubbell '18";
      test(str, ["Clinton '16", "Hubbell '18"]);
    })

    it('splits list containing quoted strings', function () {
      test('foo,"foo bar",baz', ['foo', 'foo bar', 'baz']);
    })

    it('splits list containing apostrophes', function () {
      test('Clinton \'16,Hubbell \'18,16+\'18 Votes', ['Clinton \'16', 'Hubbell \'18', '16+\'18 Votes']);
    })

    it('splits list containing apostrophes 2', function () {
      test('"Clinton \'16","Hubbell \'18","16+\'18 Votes"', ['Clinton \'16', 'Hubbell \'18', '16+\'18 Votes']);
    })

    it('ignores empty strings', function () {
      test('mapshaper,', ['mapshaper']);
      test('foo,,,bar', ['foo', 'bar']);
    })
  })

  describe('splitListItems()', function () {
    it('splits on commas', function() {
      assert.deepEqual(splitListItems('a,b,c'), ['a', 'b', 'c']);
    })
    it('trims spaces and quotes', function() {
      assert.deepEqual(splitListItems('"red", blue'), ['red', 'blue']);
    })
    it('keeps empty items', function() {
      assert.deepEqual(splitListItems('red,,blue'), ['red', '', 'blue']);
    })
    it('ignores commas inside parentheses', function() {
      assert.deepEqual(splitListItems('rgba(0,0,0,0.5),red'), ['rgba(0,0,0,0.5)', 'red']);
      assert.deepEqual(splitListItems('Math.max(A,B),C'), ['Math.max(A,B)', 'C']);
    })
    it('ignores commas inside brackets and braces', function() {
      assert.deepEqual(splitListItems('[R, R * 0.5]'), ['[R, R * 0.5]']);
      assert.deepEqual(splitListItems('{a:1,b:2},c'), ['{a:1,b:2}', 'c']);
    })
    it('ignores commas inside quotes', function() {
      assert.deepEqual(splitListItems('"a,b",c'), ['a,b', 'c']);
    })
    it('returns a lone item', function() {
      assert.deepEqual(splitListItems('red'), ['red']);
    })
  })

  describe('parseColorList()', function () {
    var list1 = '"white black"',
        list2 = '"white","black"',
        list3 = '"white, black"',
        list4 = '"white", "black"',
        expected = ['white', 'black'];

    var list5 = 'rgba(0, 0, 0, 0), rgb(22,32,0),aliceblue',
        expected5 = ['rgba(0,0,0,0)', 'rgb(22,32,0)', 'aliceblue'];

    it(list1, function() {
      assert.deepEqual(parseColorList(list1), expected);
    })
    it(list2, function() {
      assert.deepEqual(parseColorList(list2), expected);
    })
    it(list3, function() {
      assert.deepEqual(parseColorList(list3), expected);
    })
    it(list4, function() {
      assert.deepEqual(parseColorList(list4), expected);
    })
    it(list5, function() {
      assert.deepEqual(parseColorList(list5), expected5);
    })
    it('cmyk() colors are accepted', function() {
      var list = 'cmyk(0,0,0,0),cmyk(100 100 100 100), cmyk(0, 0, 0, 0)';
      var expect = ['cmyk(0,0,0,0)', 'cmyk(100,100,100,100)', 'cmyk(0,0,0,0)']
      assert.deepEqual(parseColorList(list), expect);
    })
    it('newer color functions are accepted', function() {
      var list = 'rgb(255 153 0 / 50%), oklch(0.5  0.1 120),hsl(36, 100%, 50%) red';
      assert.deepEqual(parseColorList(list),
        ['rgb(255 153 0 / 50%)', 'oklch(0.5 0.1 120)', 'hsl(36,100%,50%)', 'red']);
    })
    it('color scheme names are accepted', function() {
      var list = 'Category20b';
      var expect = ['Category20b']
      assert.deepEqual(parseColorList(list), expect);
    })

  })

  describe('splitShellTokens()', function () {
    var split = splitShellTokens;
    function test(src, dest) {
     assert.deepEqual(split(src), dest);
    }

    it('mapshaper', function () {
      test('mapshaper', ['mapshaper']);
    })
    it(' mapshaper ', function () {
      test(' mapshaper ', ['mapshaper']);
    })
    it(' \\n ', function () {
      test(' \n ', []);
    })
    it('\'\'', function () {
      test('', []);
    })
    it('Math.round(a)<10', function () {
      test('Math.round(a)<10', ['Math.round(a)<10']);
    })
    it('\\\'Math.round(a) < 10\\\'', function () {
      test('\'Math.round(a) < 10\'', ['Math.round(a) < 10']);
    })
    it('mapshaper -each "FID = $.id + \'\'"', function () {
      test('mapshaper -each "FID = $.id + \'\'"', ['mapshaper', '-each', "FID = $.id + ''"]);
    })

    it('mapshaper \\ -info', function () {
      test('mapshaper \\ -info', ['mapshaper', '-info']);
    })
  })

})