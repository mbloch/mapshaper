import { parseColor, formatColor, getPortableColor } from '../src/color/color-utils'
import assert from 'assert';

describe('color-utils.js', function () {
  describe('parseColor()', function () {
    it('#00ff00', function () {
      const col = parseColor('#00ff00');
      assert.deepEqual(col, {r: 0, g: 255, b: 0, a: 1 });
    })

    it('#0f0 (shorthand hex)', function () {
      assert.deepEqual(parseColor('#0f0'), {r: 0, g: 255, b: 0, a: 1});
    })

    it('#0f08 (shorthand hex with alpha)', function () {
      var col = parseColor('#0f08');
      assert.deepEqual([col.r, col.g, col.b], [0, 255, 0]);
      assert.equal(col.a.toFixed(2), '0.53');
    })

    it('#00ff0080 (hex with alpha)', function () {
      var col = parseColor('#00ff0080');
      assert.deepEqual([col.r, col.g, col.b], [0, 255, 0]);
      assert.equal(col.a.toFixed(2), '0.50');
    })

    it('#00ff00ff (opaque hex with alpha)', function () {
      assert.deepEqual(parseColor('#00ff00ff'), {r: 0, g: 255, b: 0, a: 1});
    })

    it ('black', function() {
      assert.deepEqual(parseColor('black'), {r: 0, g: 0, b: 0, a: 1});
    })

    it ('rgba(0, 34, 255,0.4)', function() {
      assert.deepEqual(parseColor('rgba(0, 34, 255,0.4)'), {r: 0, g: 34, b: 255, a: 0.4});
    })

    it ('rgb(0,2,90)', function() {
      assert.deepEqual(parseColor('rgb( 0,2,90)'), {r: 0, g: 2, b: 90, a: 1});
    })

    function test(str, expected) {
      it(str, function() {
        var col = parseColor(str);
        assert.equal(col && formatColor(col), expected);
      });
    }

    // percentages (PR #751)
    test('rgb(100%, 50%, 0%)', '#ff8000');
    test('rgba(100%, 0%, 0%, 50%)', 'rgba(255,0,0,0.5)');

    test('rgb(255 153 0)', '#ff9900');
    test('rgb(255 153 0 / 50%)', 'rgba(255,153,0,0.5)');
    test('RGB(255,153,0)', '#ff9900');
    test(' #F90 ', '#ff9900');
    test('rgb(300, -5, 0)', '#ff0000');
    test('rgba(255,153,0,.5)', 'rgba(255,153,0,0.5)');
    test('hsl(36, 100%, 50%)', '#ff9900');
    test('hsl(36deg 100% 50% / 0.5)', 'rgba(255,153,0,0.5)');
    test('hsla(36, 100%, 50%, 0.5)', 'rgba(255,153,0,0.5)');
    test('oklch(0.628 0.2577 29.23)', '#ff0000');
    test('oklch(100% 0 none / 25%)', 'rgba(255,255,255,0.25)');

    it('invalid colors return null', function() {
      ['', null, undefined, 'transparent', 'foo', '#', '#ff9900zz', '#ff990', '#ff99001',
        'rgb(1,2)', 'rgb(1,2,3,4,5)', 'rgb(2x,3y,4z)', 'rgb(1,2,3,foo)', 'rgb(1,,3)',
        'rgb(1,2,3', 'rgb(1,2,3) x', 'hsl(red,1%,2%)', 'cmyk(0,0,0,0)', 33].forEach(function(val) {
        assert.strictEqual(parseColor(val), null, String(val));
      });
    });
  })

  describe('getPortableColor()', function() {
    it('converts newer color formats', function() {
      assert.equal(getPortableColor('rgb(255 153 0 / 50%)'), 'rgba(255,153,0,0.5)');
      assert.equal(getPortableColor('rgb(100%,60%,0%)'), '#ff9900');
      assert.equal(getPortableColor('oklch(1 0 0)'), '#ffffff');
    });
    it('leaves other values unchanged', function() {
      ['red', 'none', '#F90', 'rgb(255, 153, 0)', 'rgba(0,0,0,0.2)', 'url(#hash)', 'lab(50% 0 0)',
        null, undefined, 3].forEach(function(val) {
        assert.strictEqual(getPortableColor(val), val);
      });
    });
  })
})

