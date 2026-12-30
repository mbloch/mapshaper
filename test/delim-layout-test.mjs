import assert from 'assert';
import { detectTableLayout } from '../src/text/mapshaper-delim-layout';

describe('mapshaper-delim-layout.mjs', function () {
  function test(str, extraLines, headerIsData, opts) {
    assert.deepEqual(detectTableLayout(str, opts), {
      extraLines: extraLines || 0,
      headerIsData: headerIsData || false
    });
  }

  describe('lines above the table', function () {
    it('title', function () {
      test('Population by state\nname,fips,pop\nAlabama,01,5\nAlaska,02,6', 1);
    })

    it('title in a tab-delimited file', function () {
      test('Population, 2020\nname\tpop\nAlabama\t5\nAlaska\t6', 1);
    })

    it('comment containing a delimiter', function () {
      test('# Source: Census, 2020\nname,fips,pop\nAlabama,01,5\nAlaska,02,6', 1);
    })

    it('more comments than records', function () {
      test('# a\n#\n# b, c\n# d\n# e\nyear,mean\n1959,315.98\n1960,316.91', 5);
    })

    it('comment with the same number of columns as the table', function () {
      test('# Source: Census, 2020\nname,pop\nAlabama,5\nAlaska,6', 1);
    })

    it('header starts with #', function () {
      test('#id,name\n1,a\n2,b');
    })

    it('titles padded with empty values', function () {
      test('Population by state,,\nReleased 2021,,\nname,fips,pop\nAlabama,01,5\nAlaska,02,6', 2);
    })

    it('blank lines are counted', function () {
      test('"Source","WDI",\n\n"Updated","2024-06-28",\n\n"Name","Code","1960","1961"\n"Aruba","ABW","5","6"\n"Angola","AGO","7","8"\n', 4);
    })

    it('table without numbers', function () {
      test('State capitals\nstate,capital\nAlabama,Montgomery\nAlaska,Juneau', 1);
    })
  })

  describe('first line contains data', function () {
    it('all numeric columns have numbers as names', function () {
      test('Alabama\t01\t5024279\nAlaska\t02\t733391', 0, true);
      test('5\n8\n9', 0, true);
    })
  })

  describe('ordinary files', function () {
    it('names and numbers', function () {
      test('name,fips,pop\nAlabama,01,5\nAlaska,02,6');
    })

    it('names are years or a sequence of numbers', function () {
      test('name,2010,2020\nAlabama,5,6\nAlaska,7,8');
      test(',0,1,2\n0,5,6,7\n1,8,9,10');
    })

    it('unnamed first column', function () {
      test(',capital\nAlabama,Montgomery\nAlaska,Juneau');
      test('\tpop\nAlabama\t5\nAlaska\t6');
    })

    it('some rows are shorter than the header', function () {
      test('name,pop,note\nAlabama,5\nAlaska,6');
    })

    it('header has no name for a column of row numbers', function () {
      test('name\tpop\n1\tAlabama\t5024279\n2\tAlaska\t733391');
    })

    it('fixed-width text with commas in numbers', function () {
      test('Name     Pop\nAlabama  5,024,279\nTexas    29,145,505\nGeorgia  10,711,908');
    })

    it('empty and very short files', function () {
      test('');
      test('\n\n');
      test('name,pop');
      test('name,pop\nAlabama,5');
    })

    it('an incomplete last line is ignored', function () {
      test('a,b,c\nd,e,f\n5', 0, false, {truncated: true});
    })
  })
})
