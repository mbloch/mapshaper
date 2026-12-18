import assert from 'assert';
import * as styleSpec from '@maplibre/maplibre-gl-style-spec';
import { layers, namedFlavor } from '@protomaps/basemaps';
import { findUnconvertedStyleProperties, getKnownStyleProperties } from '../src/fetch/mapshaper-style-coverage.mjs';

describe('maplibre-style-coverage', function () {
  it('the known properties are style spec properties', function () {
    var specNames = new Set();
    Object.keys(styleSpec.latest).filter(function(key) {
      return /^(paint|layout)_/.test(key);
    }).forEach(function(key) {
      Object.keys(styleSpec.latest[key]).forEach(function(name) { specNames.add(name); });
    });
    var known = getKnownStyleProperties();
    known.converted.concat(known.ignored).forEach(function(name) {
      assert(specNames.has(name), name + ' is not in the style spec');
    });
  })

  it('findUnconvertedStyleProperties() lists unknown properties by layer', function () {
    var found = findUnconvertedStyleProperties([
      {id: 'a', type: 'line', paint: {'line-color': '#000', 'line-translate': [1, 1]}, layout: {'line-join': 'miter'}},
      {id: 'b', type: 'line', paint: {'line-translate': [2, 2]}},
      {id: 'c', type: 'line', paint: {'line-blur': 2}, layout: {visibility: 'none'}}
    ]);
    assert.deepEqual(found, {'line-translate': ['a', 'b']});
  })

  // fails when a new version of @protomaps/basemaps uses a property that the
  // converter doesn't handle
  var flavors = ['light', 'dark', 'white', 'black', 'grayscale'];
  flavors.forEach(function(flavor) {
    it('the Protomaps ' + flavor + ' style uses only converted properties', function () {
      var found = findUnconvertedStyleProperties(layers('protomaps', namedFlavor(flavor), {lang: 'en'}));
      assert.deepEqual(found, {});
    })
  })
})
