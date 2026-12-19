import assert from 'assert';
import * as styleSpec from '@maplibre/maplibre-gl-style-spec';
import { layers, namedFlavor } from '@protomaps/basemaps';
import { getLatinProtomapsLayers, getLatinStyleLayers } from '../src/fetch/mapshaper-latin-labels.mjs';
import { resolveFetchSource } from '../src/fetch/mapshaper-fetch-sources.mjs';

function evaluate(field, properties) {
  var expr = styleSpec.expression.createExpression(field, styleSpec.latest.layout_symbol['text-field']);
  var value = expr.value.evaluate({zoom: 10}, {properties: properties});
  return value && value.sections ? value.sections.map(function(o) { return o.text; }).join('') : String(value);
}

function getTextField(styleLayers, id) {
  return styleLayers.find(function(lyr) { return lyr.id == id; }).layout['text-field'];
}

describe('latin-labels', function () {

  describe('Protomaps basemap', function () {
    var haifa = {name: 'חיפה', script: 'Hebrew', 'name:en': 'Haifa', 'name:fr': 'Haïfa'};
    var village = {name: 'علعال', script: 'Arabic'};
    var munich = {name: 'München', 'name:en': 'Munich'};

    it('the default labels are bilingual', function () {
      var styleLayers = layers('protomaps', namedFlavor('light'), {lang: 'en'});
      assert.equal(evaluate(getTextField(styleLayers, 'places_locality'), haifa), 'Haifa\nחיפה');
    })

    it('labels have the name in lang=, or a Latin name, or the local name', function () {
      var en = getLatinProtomapsLayers(layers('protomaps', namedFlavor('light'), {lang: 'en'}), 'en');
      var fr = getLatinProtomapsLayers(layers('protomaps', namedFlavor('light'), {lang: 'fr'}), 'fr');
      var field = getTextField(en, 'places_locality');
      assert.equal(evaluate(field, haifa), 'Haifa');
      assert.equal(evaluate(field, munich), 'Munich');
      assert.equal(evaluate(field, village), 'علعال');
      field = getTextField(fr, 'places_locality');
      assert.equal(evaluate(field, haifa), 'Haïfa');
      // a local name in Latin script comes before the English name
      assert.equal(evaluate(field, munich), 'München');
    })

    it('other labels are unchanged', function () {
      var styleLayers = layers('protomaps', namedFlavor('light'), {lang: 'en'});
      var latin = getLatinProtomapsLayers(styleLayers, 'en');
      ['places_country', 'roads_shields', 'address_label'].forEach(function(id) {
        assert.deepEqual(getTextField(latin, id), getTextField(styleLayers, id));
      });
      assert.notDeepEqual(getTextField(latin, 'roads_labels_major'), getTextField(styleLayers, 'roads_labels_major'));
    })
  })

  describe('OpenMapTiles styles', function () {
    var bilingual = ['case', ['has', 'name:nonlatin'],
      ['concat', ['get', 'name:latin'], '\n', ['get', 'name:nonlatin']],
      ['coalesce', ['get', 'name_en'], ['get', 'name']]];

    function style(field) {
      return [
        {id: 'land', type: 'fill'},
        {id: 'label', type: 'symbol', layout: {'text-field': field, 'text-size': 12}},
        {id: 'shield', type: 'symbol', layout: {'text-field': ['to-string', ['get', 'ref']]}}
      ];
    }

    it('labels have the Latin name, or the local name', function () {
      var result = getLatinStyleLayers(style(bilingual));
      var field = result.layers[1].layout['text-field'];
      assert.equal(result.changed, 1);
      assert.equal(result.layers[1].layout['text-size'], 12);
      assert.equal(evaluate(bilingual, {name: 'حيفا', 'name:latin': 'Haifa', 'name:nonlatin': 'حيفا'}), 'Haifa\nحيفا');
      assert.equal(evaluate(field, {name: 'حيفا', 'name:latin': 'Haifa', 'name:nonlatin': 'حيفا'}), 'Haifa');
      assert.equal(evaluate(field, {name: 'Eugene', 'name:latin': 'Eugene'}), 'Eugene');
      // without a Latin name, name_en is a copy of the local name
      assert.equal(evaluate(field, {name: 'הר עיקש', name_en: 'הר עיקש', 'name:nonlatin': 'הר עיקש'}), 'הר עיקש');
    })

    it('token strings of older styles', function () {
      var result = getLatinStyleLayers(style('{name:latin}\n{name:nonlatin}'));
      assert.equal(result.layers[1].layout['text-field'], '{name:latin}');
    })

    it('other styles are unchanged', function () {
      var result = getLatinStyleLayers(style(['get', 'name']));
      assert.equal(result.changed, 0);
      assert.deepEqual(result.layers, style(['get', 'name']));
    })
  })

  it('latin-labels is only for styled vector tiles', function () {
    assert.throws(function() { resolveFetchSource({source: 'tilezen', latin_labels: true}); }, /latin-labels is only/);
    assert.throws(function() { resolveFetchSource({source: 'overture', latin_labels: true}); }, /latin-labels is not/);
    assert.throws(function() { resolveFetchSource({source: 'openfreemap', style: 'none', latin_labels: true}); }, /requires a style/);
    assert(resolveFetchSource({source: 'openfreemap', latin_labels: true}));
  })
})
