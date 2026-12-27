import assert from 'assert';
import { findLoadedFiles, getIgnoredImportOptions } from '../src/gui/gui-loaded-files';

describe('gui-loaded-files', function() {
  describe('findLoadedFiles()', function() {
    var states = {filename: 'data/states.shp', archive: null};
    var roads = {filename: 'roads.shp', archive: 'transport.zip'};
    var rails = {filename: 'rails.shp', archive: 'transport.zip'};
    var cities = {filename: 'cities.json', archive: 'cities.json.gz'};
    var files = [states, roads, rails, cities];

    it('matches the name of a file, with or without its path', function() {
      assert.deepEqual(findLoadedFiles('data/states.shp', files), [states]);
      assert.deepEqual(findLoadedFiles('states.shp', files), [states]);
      assert.deepEqual(findLoadedFiles('/other/dir/states.shp', files), [states]);
      assert.deepEqual(findLoadedFiles('https://example.com/a/states.shp?v=2', files), [states]);
    });

    it('matches the name of an archive', function() {
      assert.deepEqual(findLoadedFiles('transport.zip', files), [roads, rails]);
      assert.deepEqual(findLoadedFiles('data/transport.zip', files), [roads, rails]);
      assert.deepEqual(findLoadedFiles('cities.json.gz', files), [cities]);
      assert.deepEqual(findLoadedFiles('cities.json', files), [cities]);
    });

    it('returns an empty array if there is no match', function() {
      assert.deepEqual(findLoadedFiles('states', files), []);
      assert.deepEqual(findLoadedFiles('counties.shp', files), []);
    });

    it('does not guess if several files have the same name', function() {
      var a = {filename: 'a/x.json'}, b = {filename: 'b/x.json'};
      assert.deepEqual(findLoadedFiles('b/x.json', [a, b]), [b]);
      assert.deepEqual(findLoadedFiles('x.json', [a, b]), []);
    });
  });

  it('getIgnoredImportOptions()', function() {
    assert.deepEqual(getIgnoredImportOptions({files: ['a.shp'], name: 'b', input: {}}), []);
    assert.deepEqual(getIgnoredImportOptions({files: ['a.csv'], string_fields: ['id'], encoding: 'utf8'}),
      ['string-fields', 'encoding']);
    assert.deepEqual(getIgnoredImportOptions({files: ['a.shp'], snap: true}), ['snap']);
    assert.deepEqual(getIgnoredImportOptions({files: ['a.shp', 'b.shp'], combine_files: true, snap: true}), []);
  });
});
