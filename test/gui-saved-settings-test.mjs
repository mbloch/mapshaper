import assert from 'assert';
import {
  addNamedSavedSettings, addSavedSettings, getNextSavedName, getSavedSettingsKey, isSavedNameAvailable, mergeSavedSettings,
  readSavedName, readSavedSettingsList, readSavedStyleValues, removeSavedSettings, renameSavedItem
} from '../src/gui/gui-saved-settings.mjs';

describe('gui-saved-settings.mjs', function () {
  it('names each new item with the next number, newest first', function () {
    var a = addSavedSettings([], {azimuth: 200}, 'Style', 1);
    var b = addSavedSettings(a.list, {azimuth: 250}, 'Style', 2);
    assert.equal(a.item.name, 'Style 1');
    assert.deepEqual(b.list.map(function(o) { return o.name; }), ['Style 2', 'Style 1']);
    // numbers aren't reused after a delete, unless it was the highest
    assert.equal(getNextSavedName(removeSavedSettings(b.list, 'Style 1'), 'Style'), 'Style 3');
    assert.equal(getNextSavedName(removeSavedSettings(b.list, 'Style 2'), 'Style'), 'Style 2');
    assert.equal(getNextSavedName([{name: 'Style 9x'}, {name: 'Old style 4'}], 'Style'), 'Style 1');
  })

  it('moves an item with the same settings to the top instead of adding one', function () {
    var list = addSavedSettings([], {a: 1, b: {c: 2, d: 3}}, 'Style', 1).list;
    list = addSavedSettings(list, {x: 1}, 'Style', 2).list;
    var result = addSavedSettings(list, {b: {d: 3, c: 2}, a: 1}, 'Style', 3);
    assert.equal(result.item.name, 'Style 1');
    assert.equal(result.item.created, 3);
    assert.deepEqual(result.list.map(function(o) { return o.name; }), ['Style 1', 'Style 2']);
  })

  it('renames an item to a name no other item has', function () {
    var list = [{name: 'Style 2', created: 2, settings: {a: 2}}, {name: 'Style 1', created: 1, settings: {a: 1}}];
    assert.deepEqual(renameSavedItem(list, 'Style 1', '  Red rocks ').map(function(o) { return o.name; }),
      ['Style 2', 'Red rocks']);
    assert.equal(renameSavedItem(list, 'Style 1', 'Style 2'), null);
    assert.equal(renameSavedItem(list, 'Style 1', '   '), null);
    assert.ok(isSavedNameAvailable(list, 'Style 1', 'Style 1'));
    assert.equal(readSavedName('x'.repeat(80)).length, 60);
  })

  it('saves settings under a typed name, which an item with the same settings takes', function () {
    var list = [{name: 'Style 2', created: 2, settings: {a: 2}}, {name: 'Style 1', created: 1, settings: {a: 1}}];
    var result = addNamedSavedSettings(list, {a: 3}, ' Red rocks ', 5);
    assert.deepEqual(result.item, {name: 'Red rocks', created: 5, settings: {a: 3}});
    assert.deepEqual(result.list.map(function(o) { return o.name; }), ['Red rocks', 'Style 2', 'Style 1']);
    result = addNamedSavedSettings(list, {a: 1}, 'Red rocks', 5);
    assert.deepEqual(result.list.map(function(o) { return [o.name, o.settings.a]; }),
      [['Red rocks', 1], ['Style 2', 2]]);
    // an item can keep its own name, but not take another's
    assert.equal(addNamedSavedSettings(list, {a: 1}, 'Style 1', 5).item.name, 'Style 1');
    assert.equal(addNamedSavedSettings(list, {a: 1}, 'Style 2', 5), null);
    assert.equal(addNamedSavedSettings(list, {a: 3}, '', 5), null);
  })

  it('compares settings whatever the order of their keys', function () {
    assert.equal(getSavedSettingsKey({a: 1, b: [{y: 1, x: 2}]}), getSavedSettingsKey({b: [{x: 2, y: 1}], a: 1}));
    assert.notEqual(getSavedSettingsKey({a: 1}), getSavedSettingsKey({a: 2}));
  })

  it('merges a session\'s items: new settings are added, renamed if the name is taken', function () {
    var list = [{name: 'Style 2', created: 20, settings: {a: 2}}, {name: 'Style 1', created: 10, settings: {a: 1}}];
    var merged = mergeSavedSettings(list, [
      {name: 'Style 1', created: 15, settings: {a: 3}},
      {name: 'Style 5', created: 5, settings: {a: 1}},
      {name: 'Style 7', created: 30, settings: {a: 4}}
    ], 'Style');
    assert.deepEqual(merged.map(function(o) { return [o.name, o.settings.a]; }),
      [['Style 7', 4], ['Style 2', 2], ['Style 3', 3], ['Style 1', 1]]);
  })

  it('reads lists from storage and sessions, leaving out what isn\'t an item', function () {
    assert.deepEqual(readSavedSettingsList(null), []);
    assert.deepEqual(readSavedSettingsList({name: 'Style 1'}), []);
    assert.deepEqual(readSavedSettingsList([
      {name: 'Style 1', created: 5, settings: {a: 1}},
      {name: '', settings: {}},
      {name: 'Style 2', settings: [1]},
      {name: 3, settings: {}},
      null,
      {name: 'Style 3', created: 'x', settings: {}}
    ]), [
      {name: 'Style 1', created: 5, settings: {a: 1}},
      {name: 'Style 3', created: 0, settings: {}}
    ]);
  })

  it('reads the listed style fields with string and finite number values', function () {
    var style = {fill: 'red', 'font-size': 12, 'stroke-width': Infinity, opacity: '0.5',
      stroke: {}, other: 'x', 'font-family': 'a'.repeat(1001)};
    assert.deepEqual(readSavedStyleValues(style,
      ['fill', 'font-size', 'stroke-width', 'opacity', 'stroke', 'font-family', 'missing']),
      {fill: 'red', 'font-size': 12, opacity: '0.5'});
    assert.deepEqual(readSavedStyleValues(null, ['fill']), {});
    assert.deepEqual(readSavedStyleValues([], ['fill']), {});
  })

  it('ignores a style value with a backslash, which a command could not quote', function () {
    assert.deepEqual(readSavedStyleValues({fill: 'red\\', stroke: 'blue'}, ['fill', 'stroke']),
      {stroke: 'blue'});
  })

  it('ignores inherited properties', function () {
    var style = Object.create({fill: 'red'});
    assert.deepEqual(readSavedStyleValues(style, ['fill']), {});
  })
})
