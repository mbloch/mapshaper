import assert from 'assert';
import {
  getFontMenuGroups, addRecentFont, noteFontChoice, getSystemFontFamilies
} from '../src/gui/gui-label-fonts';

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
        ['Recent', 'Sans serif', 'Serif', 'Other fonts']);
      assert.deepEqual(groups[0].fonts, ['Zapfino', 'Georgia']);
    });

    it('leaves the recommended fonts out of the other fonts', function() {
      var groups = getFontMenuGroups(recommended, ['Arial', 'Futura', 'Helvetica'], []);
      assert.deepEqual(groups[groups.length - 1], {name: 'Other fonts', fonts: ['Futura']});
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
  });
});
