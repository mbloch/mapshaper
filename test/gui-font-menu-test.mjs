import assert from 'assert';
import {
  getFontMenuGroups, addRecentFont, noteFontChoice, getSystemFontFamilies,
  chooseFontScriptSample
} from '../src/gui/gui-label-fonts';
import { makeBlankFont } from '../src/gui/gui-blank-font';
import { createRequire } from 'module';

var require = createRequire(import.meta.url);

describe('gui font menu', function() {

  describe('getFontMenuGroups()', function() {
    var recommended = [
      {name: 'Sans serif', fonts: ['Arial', 'Helvetica']},
      {name: 'Serif', fonts: ['Georgia']}
    ];

    it('lists the recommended fonts alone when nothing else is known', function() {
      assert.deepEqual(getFontMenuGroups(recommended, [], []), recommended);
    });

    it('puts recent fonts first and other fonts last', function() {
      var groups = getFontMenuGroups(recommended, ['Arial', 'Futura', 'Georgia', 'Zapfino'],
        ['Zapfino', 'Georgia']);
      assert.deepEqual(groups.map(function(g) { return g.name; }),
        ['Recent', 'Sans serif', 'Serif', 'More fonts']);
      assert.deepEqual(groups[0].fonts, ['Zapfino', 'Georgia']);
    });

    it('leaves the recommended fonts out of the other fonts', function() {
      var groups = getFontMenuGroups(recommended, ['Arial', 'Futura', 'Helvetica'], []);
      assert.deepEqual(groups[groups.length - 1], {name: 'More fonts', fonts: ['Futura']});
    });

    it('has no other fonts group when every listed font is recommended', function() {
      var groups = getFontMenuGroups(recommended, ['Arial', 'Georgia'], []);
      assert.deepEqual(groups, recommended);
    });
  });

  describe('addRecentFont()', function() {
    it('moves a font to the front without repeating it', function() {
      assert.deepEqual(addRecentFont(['Arial', 'Georgia', 'Futura'], 'Futura', 8),
        ['Futura', 'Arial', 'Georgia']);
    });

    it('keeps at most max fonts', function() {
      assert.deepEqual(addRecentFont(['A', 'B', 'C'], 'D', 3), ['D', 'A', 'B']);
    });

    it('starts a list', function() {
      assert.deepEqual(addRecentFont(null, 'Arial', 8), ['Arial']);
    });
  });

  describe('noteFontChoice()', function() {
    var lyr = {};

    function choose(list, trial, target, names) {
      var o = {list: list, trial: trial};
      names.forEach(function(name) {
        o = noteFontChoice(o.list, o.trial, target, name, 8);
      });
      return o;
    }

    it('keeps only the last of the fonts tried on one target', function() {
      var o = choose(['Arial', 'Georgia'], null, ['labels', lyr, [3]],
        ['Futura', 'Optima', 'Gill Sans']);
      assert.deepEqual(o.list, ['Gill Sans', 'Arial', 'Georgia']);
    });

    it('puts back a listed font that was only tried', function() {
      var o = choose(['Arial', 'Georgia', 'Futura'], null, ['labels', lyr, [3]],
        ['Futura', 'Optima']);
      assert.deepEqual(o.list, ['Optima', 'Arial', 'Georgia', 'Futura']);
    });

    it('keeps the font chosen for each target', function() {
      var o = choose(['Arial'], null, ['labels', lyr, [3]], ['Futura', 'Optima']);
      o = choose(o.list, o.trial, ['labels', lyr, [4, 5]], ['Georgia', 'Didot']);
      assert.deepEqual(o.list, ['Didot', 'Optima', 'Arial']);
    });

    it('compares ids and layers, not the arrays holding them', function() {
      var o = choose(['Arial'], null, ['labels', lyr, [3, 4]], ['Futura']);
      o = choose(o.list, o.trial, ['labels', lyr, [3, 4]], ['Optima']);
      assert.deepEqual(o.list, ['Optima', 'Arial']);
      o = choose(o.list, o.trial, ['labels', {}, [3, 4]], ['Didot']);
      assert.deepEqual(o.list, ['Didot', 'Optima', 'Arial']);
    });
  });

  describe('chooseFontScriptSample()', function() {
    var LATIN = 'abcxyz';
    var HAN = '中文';
    var SIMPLIFIED = '们这说简';
    var TRADITIONAL = '們這說簡';
    var KANA = 'あア';
    var HANGUL = '한국어';

    // A font that draws the characters in @chars
    function font(chars) {
      var set = new Set(Array.from(chars));
      return function(text) {
        return Array.from(text).some(function(c) { return set.has(c); });
      };
    }

    function sample(name, chars) {
      return chooseFontScriptSample(name, font(chars));
    }

    it('gives a Latin font no sample', function() {
      assert.equal(sample('Helvetica', LATIN), '');
    });

    it('names Chinese from the font name when the characters are both kinds', function() {
      var chars = LATIN + HAN + SIMPLIFIED + TRADITIONAL + KANA;
      assert.equal(sample('PingFang SC', chars), '简体中文');
      assert.equal(sample('PingFang HK', chars), '繁體中文');
      assert.equal(sample('Microsoft YaHei', chars), '简体中文');
      assert.equal(sample('STHeiti', chars), '简体中文');
      assert.equal(sample('LiSong Pro', chars), '繁體中文');
      assert.equal(sample('SimSong', chars), '中文');
    });

    it('names Chinese from the characters when the name does not say', function() {
      assert.equal(sample('Hei', LATIN + HAN + SIMPLIFIED + KANA), '简体中文');
      assert.equal(sample('Ming', LATIN + HAN + TRADITIONAL + '这'), '繁體中文');
    });

    it('tells Japanese and Korean fonts from Chinese ones', function() {
      assert.equal(sample('Hiragino Sans', LATIN + HAN + TRADITIONAL + KANA), '日本語');
      assert.equal(sample('Apple SD Gothic Neo', LATIN + HAN + TRADITIONAL + KANA + HANGUL), '한국어');
      assert.equal(sample('Noto Sans CJK KR', LATIN + HAN + SIMPLIFIED + TRADITIONAL + KANA + HANGUL), '한국어');
    });

    it('gives a Chinese font no other sample', function() {
      assert.equal(sample('Songti SC', LATIN + HAN + SIMPLIFIED + 'བོད་ཡིག'), '简体中文');
    });

    it('tags a script that Latin fonts seldom draw', function() {
      assert.equal(sample('Thonburi', LATIN + 'ไทย'), 'ไทย');
      assert.equal(sample('Kailasa', 'བོད་ཡིག'), 'བོད་ཡིག');
      assert.equal(sample('Mongolian Baiti', LATIN + 'ᠮᠣᠩᠭᠣᠯ'), 'ᠮᠣᠩᠭᠣᠯ');
      assert.equal(sample('Microsoft Yi Baiti', LATIN + 'ꆈꌠꉙ'), 'ꆈꌠꉙ');
    });

    it('tags Arabic and Hebrew only for a font with no Latin or named for them', function() {
      assert.equal(sample('Arial', LATIN + 'العربية' + 'עברית'), '');
      assert.equal(sample('Geeza Pro', 'العربية'), 'العربية');
      assert.equal(sample('Noto Sans Arabic', LATIN + 'العربية'), 'العربية');
      assert.equal(sample('Arial Hebrew', LATIN + 'עברית'), 'עברית');
    });

    it('shows at most two samples', function() {
      assert.equal(sample('Everything', LATIN + 'ไทย' + 'ລາວ' + 'ខ្មែរ'), 'ไทย ລາວ');
    });
  });

  describe('makeBlankFont()', function() {
    it('maps every character to a glyph with no width', function() {
      var fontkit = require('fontkit');
      var font = fontkit.create(Buffer.from(makeBlankFont()));
      [0x41, 0x4E2D, 0xD55C, 0x1F600, 0x10FFFD].forEach(function(code) {
        var glyph = font.glyphForCodePoint(code);
        assert.equal(glyph.id, 1);
        assert.equal(glyph.advanceWidth, 0);
      });
    });
  });

  describe('getSystemFontFamilies()', function() {
    it('lists each family once, alphabetically', function() {
      var faces = [
        {family: 'NYTFranklin', style: 'Bold'},
        {family: 'Arial', style: 'Regular'},
        {family: 'NYTFranklin', style: 'Light'},
        {family: 'avenir next', style: 'Regular'}
      ];
      assert.deepEqual(getSystemFontFamilies(faces), ['Arial', 'avenir next', 'NYTFranklin']);
    });

    it('leaves out hidden fonts and LastResort', function() {
      var faces = [{family: '.SF NS'}, {family: 'LastResort'}, {family: 'Menlo'}, {family: ''}];
      assert.deepEqual(getSystemFontFamilies(faces), ['Menlo']);
    });

    it('leaves out Windows\' vertical and CJK extension fonts', function() {
      var faces = ['SimSun', 'SimSun-ExtB', 'SimSun-ExtG', 'MingLiU-ExtB',
        'MingLiU_HKSCS-ExtB', '@SimSun', 'Segoe UI Variable Text'].map(function(family) {
        return {family: family};
      });
      assert.deepEqual(getSystemFontFamilies(faces), ['Segoe UI Variable Text', 'SimSun']);
    });
  });
});
