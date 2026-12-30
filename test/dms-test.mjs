// references for format variations
// https://www.sunearthtools.com/dp/tools/conversion.php
// https://www.maptools.com/tutorials/lat_lon/formats
// http://www.geomidpoint.com/latlon.html

import assert from 'assert';
import { formatDMS, parseDMS } from '../src/geom/mapshaper-dms';

describe('mapshaper-dms.js', function () {

  describe('roundtrip tests', function() {
    tests('[-]DDD.DDDDD°');
    tests('[-]DDMMSS');
    tests('DD° MM′ SS.SSSSS″ [N S]');
    tests('[+-]DDMM.MMMMM', true);
    tests('[EW] DDD° MM\' SS.S"', true);
    tests('[NS] DD° MM\' SS.S"');
    tests('[NS]DDMMSS');
    tests('DD.DDDDD° [NS]');
    tests('DD° MM.MMM\' [SN]');

    function tests(fmt, isLon) {
      function test(coord) {
        var dms = formatDMS(coord, fmt);
        var coord2 = parseDMS(dms, fmt);
        var dms2 = formatDMS(coord2, fmt);
        assert.equal(dms, dms2);
      }

      it(fmt, function() {
        test(0);
        test(89.99452);
        test(-89.99452);
        test(-3.03539843345);
        test(-37.49999999999);
        test(10.00000001);
        test(10.0000001);
        test(10.000001);
        test(10.00001);
        test(10.0001);
        test(10.001);
        test(10.005);
        test(10.049);
        if (isLon) {
          test(180);
          test(-180);
          test(-179.999);
          test(-100.45140975209458);
        }
        var n = 1000; // 100000;
        while (n--) {
          test((Math.random() - 0.5) * (isLon ? 360 : 180));
        }
      })
    }
  });


  describe('format_dms() expression function', function() {
    it ('test1', async function() {
      var data = 'lat,lon\n'

    })
  })

  describe('formatDMS()', function() {
    // verified by
    var fmt1 = 'DDMMSS[WE]';
    it(fmt1, function() {
      assert.equal(formatDMS(0, fmt1), '000000E')
      assert.equal(formatDMS(180, fmt1), '1800000E')
      assert.equal(formatDMS(-180, fmt1), '1800000W')
      assert.equal(formatDMS(-180.00001, fmt1), '1800000W')
      assert.equal(formatDMS(-179.99999, fmt1), '1800000W')
    });

    it('pads degrees in degree-only formats', function() {
      assert.equal(formatDMS(0, 'DD'), '00');
      assert.equal(formatDMS(5.25, 'DDD.DDD°'), '005.250°');
      assert.equal(formatDMS(-5.25, '[-]DDD.DDD°'), '-005.250°');
      assert.equal(formatDMS(-5.25, 'DD.DD° [NS]'), '05.25° S');
    });

    it('retains precision and allows degrees wider than the requested width', function() {
      assert.equal(formatDMS(9.999, 'DDD.DD'), '010.00');
      assert.equal(formatDMS(125.5, 'DD.DD'), '125.50');
      assert.equal(formatDMS(5.25, 'D.DD'), '5.25');
      assert.equal(parseDMS('005.250°', 'DDD.DDD°'), 5.25);
    });

    var fmt2 = '[-]DDMMSS.SSS';
    it(fmt2, function() {
      assert.equal(formatDMS(-32.0451, fmt2), '-320242.360')
    })

    var fmt3 = '[+-]DdMmSs';
    it(fmt3, function() {
      assert.equal(formatDMS(32.0451, fmt3), '+32d2m42s')
      assert.equal(formatDMS(-32.0451, fmt3), '-32d2m42s')
    })

    var fmt4 = 'DD° MM′ SS.SSSSS″ [N S]';
    it(fmt4, function() {
      assert.equal(formatDMS(149.128684, fmt4), "149° 07′ 43.26240″ N")
      assert.equal(formatDMS(-35.282000, fmt4), "35° 16′ 55.20000″ S")
    })

    var fmt5 = 'DDD° MM.MMM\' [SN]';
    it(fmt5, function() {
      assert.equal(formatDMS(32.30642, fmt5), "032° 18.385' N")
      assert.equal(formatDMS(-122.61458, fmt5), "122° 36.875' S")
    })

    var fmt6 = '[NS] DD° MM′ SS.SSS″';
    it(fmt6, function() {
      assert.equal(formatDMS(35.282, fmt6), 'N 35° 16′ 55.200″')
      assert.equal(formatDMS(-35.282, fmt6), 'S 35° 16′ 55.200″')
    })
  })


  describe('format strings', function() {
    it('punctuation is matched literally', function() {
      assert.equal(formatDMS(-35.282, '(DD.MM.SS) [NS]'), '(35.16.55) S');
      assert.equal(parseDMS('(11.06.36) S', '(DD.MM.SS) [NS]'), -11.11);
      assert.strictEqual(parseDMS('11x06x36', 'DD.MM.SS'), null);
      assert.equal(parseDMS('+11 30', '+DD MM'), 11.5);
    })

    it('[NSEW] can be used for parsing', function() {
      assert.equal(parseDMS('11 30 W', 'DD MM [NSEW]'), -11.5);
      assert.equal(parseDMS('11 30 N', 'DD MM [N, S, E, W]'), 11.5);
      assert.throws(() => formatDMS(11.5, 'DD MM [NSEW]'), /Invalid DMS format/);
    })

    it('invalid formats', function() {
      ['foo', 'dd mm ss', 'DD SS', 'MM DD', 'SS MM DD', 'DD.DD MM', 'DD MM.MM SS',
        'DD [N/S]', 'DD [NW]', '[-]DD [NS]', 'South DD'].forEach(function(fmt) {
        assert.throws(() => formatDMS(35.5, fmt), /Invalid DMS format/, fmt);
        assert.throws(() => parseDMS('35', fmt), /Invalid DMS format/, fmt);
      });
    })
  })

  describe('formatDMS() input types', function() {
    it('empty and invalid values are converted to null', function() {
      [null, undefined, '', ' ', 'abc', NaN, Infinity, true, {}].forEach(function(val) {
        assert.strictEqual(formatDMS(val), null);
        assert.strictEqual(formatDMS(val, 'DD MM SS'), null);
      });
    })

    it('numeric strings are formatted', function() {
      assert.equal(formatDMS('-35.5', '[-]DD MM SS'), '-35 30 00');
      assert.equal(formatDMS(0, 'DD MM SS'), '00 00 00');
    })
  })

  describe('parseDMS()', function () {

    it('valid DMS values', function () {
      // D
      assert.equal(parseDMS('0°'), 0);
      assert.equal(parseDMS('0d'), 0);
      assert.equal(parseDMS('-1°'), -1);
      assert.equal(parseDMS('1S'), -1);

      // D M
      assert.equal(parseDMS('0°30\''), 0.5);
      assert.equal(parseDMS('-1°30'), -1.5);

      // D M.M
      assert.equal(parseDMS('-1°30.000'), -1.5);
      assert.equal(parseDMS('-1°30.000m'), -1.5);
      assert.equal(parseDMS('-1d30.000m'), -1.5);
      assert.equal(parseDMS('-1°30.02'), -1 - 30.02 / 60);

      // D M S
     assert.equal(parseDMS('11 6 36 W'), -11.11);
      assert.equal(parseDMS('11 6 36 S'), -11.11);
      assert.equal(parseDMS('-11 6 36'), -11.11);
      assert.equal(parseDMS('11 6 36 e'), 11.11);
      assert.equal(parseDMS('11d6m36 e'), 11.11);
      assert.equal(parseDMS('11D6M36 e'), 11.11);
      assert.equal(parseDMS('11 6 36 N'), 11.11);
      assert.equal(parseDMS('-11°6\'36"'), -11.11);
      assert.equal(parseDMS('11°6\'36"S'), -11.11);
      assert.equal(parseDMS('11° 6\' 36" W'), -11.11);
      assert.equal(parseDMS('11° 6′ 36″ W'), -11.11); // fancy quotes
      assert.equal(parseDMS('0° 6\' 36" s'), -0.11);
      assert.equal(parseDMS('-0° 6\' 36"'), -0.11);

      // D M S.S
      assert.equal(parseDMS('-11°7\'36.5"'), -11 - 7 / 60 - 36.5 / 3600);

      // D.D
      assert.equal(parseDMS('122.61458° W'), -122.61458)
      assert.equal(parseDMS('-122.61458°'), -122.61458)
      assert.equal(parseDMS('-122.61458D'), -122.61458)
      assert.equal(parseDMS('W122.61458°'), -122.61458)
      assert.equal(parseDMS('S122.61458°'), -122.61458)
      assert.equal(parseDMS('N122.61458°'), 122.61458)
      assert.equal(parseDMS('E122.61458°'), 122.61458)
      assert.equal(parseDMS('+122.61458°'), 122.61458)
    });

    var fmt1 = '[-]DDDMMSS.SSS';
    it(fmt1, function() {
      assert.equal(parseDMS('00000.0', fmt1), 0);
    })

    var fmt2 = '[-]DDD.DDD°';
    it(fmt2, function() {
      assert.equal(parseDMS('45.9334°', fmt2), 45.9334);
      assert.equal(parseDMS('-50.0°', fmt2), -50);
    })

    var fmt3 = '[NS]DDMMSS';
    it(fmt3, function() {
      assert.equal(parseDMS('S110636', fmt3), -11.11);
      assert.equal(parseDMS('N110636', fmt3), 11.11);
    })

    var fmt4 = 'DD° MM.MMM\' [NS]';
    it(fmt4, function() {
      assert.equal(parseDMS("11° 30.000' S", fmt4), -11.5);
      assert.equal(parseDMS("11° 30.000' N", fmt4), 11.5);
    })

    it('other DMS styles', function () {
      [
        'S 11° 6′ 36″', 's11 6 36', '11°6’36”S', "11°6'36''S", '11º6\'36"S',
        '11˚06\'36"S', '−11°6\'36"', '- 11 6 36', '-11:06:36', '11:06:36 S', '11:06:36S',
        '11°  6\'  36"  S', '11°\u00a06\'\u00a036"\u00a0S', '11 ° 6 \' 36 " S', '11d6m36S', '11d6m36s S',
        '-11d6m36s', 'S 11° 6.6′'
      ].forEach(function(str) {
        assert.equal(parseDMS(str), -11.11, str);
      });
      assert.equal(parseDMS('W 122.6'), -122.6);
      assert.equal(parseDMS('35:30'), 35.5);
    });

    it('"s" is not mistaken for south after a value in minutes', function () {
      assert.equal(parseDMS('11d6m36s'), 11.11);
      assert.equal(parseDMS('11D6M36S'), 11.11);
      assert.equal(parseDMS(formatDMS(11.11, 'DdMmSs')), 11.11);
    });

    it('empty and invalid values are converted to null', function () {
      ['0x', '', ' ', 'X122.61458°', '1.5.2', '.', null, undefined, NaN, Infinity, true, {}].forEach(function(val) {
        assert.strictEqual(parseDMS(val), null);
        assert.strictEqual(parseDMS(val, 'DD MM SS'), null);
      });
    });

    it('impossible values are converted to null', function () {
      assert.strictEqual(parseDMS('35 75 10'), null);
      assert.strictEqual(parseDMS('35 10 75'), null);
      assert.strictEqual(parseDMS('357510', 'DDMMSS'), null);
      assert.equal(parseDMS('35° 59′ 60″'), 36); // from rounding
    });

    it('numbers', function () {
      assert.equal(parseDMS(-35.5), -35.5);
      assert.equal(parseDMS(0), 0);
      assert.equal(parseDMS(-110636, '[-]DDMMSS'), -11.11);
    });
  });
});
