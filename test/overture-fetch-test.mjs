import api from '../mapshaper.js';
import assert from 'assert';
import { resolveOvertureLayers, getTileLayerFilter, checkTileLayers } from '../src/fetch/mapshaper-fetch-layers.mjs';
import { findRowGroups, formatDivisionNames, getAllFields, getColumnsToRead, getCoreFieldsFunction,
  getEnclosingDivisionNames, getItemBBoxes, splitAtAntimeridian } from '../src/fetch/mapshaper-overture.mjs';
import { resolveFetchSource } from '../src/fetch/mapshaper-fetch-sources.mjs';

// these need the projection library, which the bundle loads
var internal = api.internal;

describe('-fetch overture', function () {

  describe('themes and source layers', function () {
    it('layers= selects native Overture types and themes= selects whole themes', function () {
      assert.deepEqual(resolveOvertureLayers(['segment', 'division_area']), [
        {type: 'segment', theme: 'transportation'},
        {type: 'division_area', theme: 'divisions'}
      ]);
      assert.deepEqual(resolveOvertureLayers(null, ['places', 'buildings']), [
        {type: 'place', theme: 'places'},
        {type: 'building', theme: 'buildings'},
        {type: 'building_part', theme: 'buildings'}
      ]);
    })

    it('combines themes and layers without fetching a type twice', function () {
      var layers = resolveOvertureLayers(['segment', 'water', 'water'], ['transportation', 'transportation']);
      assert.deepEqual(layers.map(function(o) { return o.type; }), ['connector', 'segment', 'water']);
    })

    it('returns an empty selection for help and rejects old aliases and unknown themes', function () {
      assert.deepEqual(resolveOvertureLayers(null), []);
      assert.throws(function() { resolveOvertureLayers(['roads']); }, /Unknown Overture layer: roads/);
      assert.throws(function() { resolveOvertureLayers(['places']); }, /Unknown Overture layer: places/);
      assert.throws(function() { resolveOvertureLayers(['land'], ['roads']); }, /Unknown Overture theme: roads/);
    })

    it('tile themes expand according to the schema; layer names are always literal', function () {
      assert.deepEqual(getTileLayerFilter(null, ['roads', 'water'], 'protomaps').tileLayers, ['roads', 'water']);
      assert.deepEqual(getTileLayerFilter(null, ['roads', 'pois'], 'openmaptiles').tileLayers,
        ['transportation', 'transportation_name', 'poi']);
      assert.deepEqual(getTileLayerFilter(['water', 'landuse'], null, 'openmaptiles').tileLayers, ['water', 'landuse']);
      assert.deepEqual(getTileLayerFilter(['water', 'aeroway'], ['water'], 'openmaptiles').tileLayers,
        ['water', 'waterway', 'water_name', 'aeroway']);
      assert.deepEqual(getTileLayerFilter(['roads'], null, null).tileLayers, ['roads']);
      assert.equal(getTileLayerFilter(null, null, 'protomaps'), null);
      assert.throws(function() { getTileLayerFilter(null, ['earth'], 'openmaptiles'); }, /Unknown theme.*earth/);
      assert.throws(function() { getTileLayerFilter(null, ['water'], null); }, /Use layers=/);
    })

    it('checkTileLayers() stops if none of the requested layers are in the tiles', function () {
      var filter = getTileLayerFilter(['park'], ['water'], 'openmaptiles');
      checkTileLayers(filter, ['waterway', 'building']);
      assert.throws(function() { checkTileLayers(filter, ['buildings']); }, /Layers in the tiles: buildings/);
    })
  })

  describe('options', function () {
    it('the overture preset', function () {
      assert.equal(resolveFetchSource({source: 'overture', themes: ['base']}).adapter, 'overture');
      assert.throws(function() { resolveFetchSource({source: 'overture', style: 'dark'}); }, /style=/);
      assert.throws(function() { resolveFetchSource({source: 'overture', zoom: 12}); }, /zoom=/);
    })

    it('fields= is only for Overture; layers= is only for vector data', function () {
      assert.throws(function() { resolveFetchSource({source: 'protomaps', fields: 'all'}); }, /fields=/);
      assert.throws(function() { resolveFetchSource({source: 'tilezen', layers: ['roads']}); }, /layers=/);
      assert.throws(function() { resolveFetchSource({source: 'tilezen', themes: ['roads']}); }, /themes=/);
      assert.equal(resolveFetchSource({source: 'protomaps', layers: ['roads']}).schema, 'protomaps');
      assert.equal(resolveFetchSource({source: 'openfreemap', themes: ['roads']}).schema, 'openmaptiles');
    })
  })

  describe('reading', function () {
    it('splitAtAntimeridian()', function () {
      assert.deepEqual(splitAtAntimeridian([10, 0, 20, 5]), [[10, 0, 20, 5]]);
      assert.deepEqual(splitAtAntimeridian([170, 0, 190, 5]), [[170, 0, 180, 5], [-180, 0, -170, 5]]);
    })

    it('getItemBBoxes(): a bbox per item follows the overall bbox', function () {
      var a = [0, 0, 1, 1], b = [1, 1, 2, 2], all = [0, 0, 2, 2];
      assert.deepEqual(getItemBBoxes({extent: {spatial: {bbox: [all, a, b]}}}, 2), [a, b]);
      // one item: the overall bbox is the item's
      assert.deepEqual(getItemBBoxes({extent: {spatial: {bbox: [all]}}}, 1), [all]);
      assert.equal(getItemBBoxes({extent: {spatial: {bbox: [all]}}}, 2), null);
    })

    it('findRowGroups() selects row groups by bbox statistics', function () {
      function chunk(path, min, max, size) {
        return {meta_data: {path_in_schema: path.split('.'), total_compressed_size: BigInt(size),
          statistics: min === null ? undefined : {min_value: min, max_value: max}}};
      }
      function group(rows, xmin, xmax, ymin, ymax) {
        return {num_rows: BigInt(rows), columns: [
          chunk('id', null, null, 100),
          chunk('names.primary', null, null, 50),
          chunk('sources', null, null, 1000),
          chunk('bbox.xmin', xmin, xmin + 1, 10), chunk('bbox.xmax', xmax - 1, xmax, 10),
          chunk('bbox.ymin', ymin, ymin + 1, 10), chunk('bbox.ymax', ymax - 1, ymax, 10)
        ]};
      }
      var metadata = {row_groups: [group(10, 0, 5, 0, 5), group(20, 10, 15, 0, 5), group(5, null, null, null, null)]};
      // a row group without statistics is read
      assert.deepEqual(findRowGroups(metadata, ['id', 'names'], [[11, 1, 12, 2]]), [
        {rowStart: 10, rowEnd: 30, bytes: 190},
        {rowStart: 30, rowEnd: 35, bytes: 190}
      ]);
    })

    it('getEnclosingDivisionNames() names the divisions that contain an area without boundaries', function () {
      function point(names) {
        var subtypes = ['country', 'region', 'county', 'locality', 'neighborhood'];
        return {hierarchies: [names.map(function(name, i) { return {subtype: subtypes[i], name: name}; })]};
      }
      var eugene = point(['United States', 'Oregon', 'Lane County', 'Eugene']);
      var plaza = point(['United States', 'Oregon', 'Lane County', 'Eugene', 'River Edge Plaza']);
      var oregon = point(['United States', 'Oregon']);
      var corvallis = point(['United States', 'Oregon', 'Benton County', 'Corvallis']);
      assert.equal(getEnclosingDivisionNames([oregon, eugene, plaza]), 'Lane County, Oregon, United States');
      assert.equal(getEnclosingDivisionNames([eugene, corvallis]), null);
      assert.equal(getEnclosingDivisionNames([{hierarchies: null}]), null);
      assert.equal(getEnclosingDivisionNames([]), null);
    })

    it('getColumnsToRead()', function () {
      var available = ['id', 'geometry', 'names', 'subtype', 'class', 'routes', 'road_flags', 'sources', 'bbox'];
      assert.deepEqual(getColumnsToRead('segment', null, available),
        ['id', 'geometry', 'names', 'subtype', 'class', 'routes', 'road_flags']);
      assert.deepEqual(getColumnsToRead('segment', 'all', available), available.slice(0, -1));
    })
  })

  describe('fields', function () {
    it('roads: name, route numbers, whole-segment rules and flags', function () {
      var rec = getCoreFieldsFunction('segment', {lang: 'fr'})({
        id: 'a', names: {primary: 'Main St', common: {fr: 'Rue Principale'}},
        subtype: 'road', class: 'primary', subclass: null,
        routes: [{ref: 'I 5', network: 'US:I'}, {ref: 'OR 99', network: 'US:OR'}, {ref: 'I 5', network: 'US:I'}],
        road_surface: [{value: 'paved', between: null}],
        level_rules: [{value: 1, between: [0.2, 0.4]}],
        road_flags: [{values: ['is_bridge'], between: null}, {values: ['is_tunnel'], between: [0, 0.5]}]
      });
      assert.deepEqual(rec, {id: 'a', name: 'Rue Principale', name_en: null, subtype: 'road', class: 'primary', subclass: null,
        ref: 'I 5;OR 99', network: 'US:I;US:OR', surface: 'paved', level: null, is_bridge: true, is_tunnel: false});
    })

    it('the primary name without lang=, or if there is no name in the language', function () {
      var row = {id: 'a', names: {primary: 'Köln', common: {en: 'Cologne'}}};
      assert.equal(getCoreFieldsFunction('division', {})(row).name, 'Köln');
      assert.equal(getCoreFieldsFunction('division', {lang: 'ja'})(row).name, 'Köln');
      assert.equal(getCoreFieldsFunction('division', {lang: 'en'})(row).name, 'Cologne');
    })

    it('name_en is the English name, where there is one', function () {
      var get = getCoreFieldsFunction('division_area', {});
      var rec = get({id: 'a', names: {primary: 'ירושלים', common: {en: 'Jerusalem', fr: 'Jérusalem'}}});
      assert.equal(rec.name, 'ירושלים');
      assert.equal(rec.name_en, 'Jerusalem');
      assert.strictEqual(get({id: 'b', names: {primary: 'Eugene'}}).name_en, null);
      assert.strictEqual(get({id: 'c', names: null}).name_en, null);
    })

    it('places, boundaries and POIs', function () {
      var place = getCoreFieldsFunction('division', {})({id: 'a', names: {primary: 'Eugene'}, subtype: 'locality',
        population: BigInt(159150), cartography: {prominence: 76},
        capital_of_divisions: [{division_id: 'x', subtype: 'county'}]});
      var boundary = getCoreFieldsFunction('division_boundary', {})({id: 'b', subtype: 'country', is_disputed: true,
        perspectives: {mode: 'disputed_by', countries: ['IN', 'PK']}});
      var poi = getCoreFieldsFunction('place', {})({id: 'c', names: {primary: 'Cafe'},
        taxonomy: {primary: 'coffee_shop'}, brand: {names: {primary: 'Acme'}},
        addresses: [{freeform: '1 Main St'}], websites: ['https://a.com']});
      assert.equal(place.population, 159150);
      assert.equal(place.prominence, 76);
      assert.equal(place.capital_of, 'county');
      assert.equal(boundary.disputed_by, 'IN,PK');
      assert.equal(boundary.accepted_by, null);
      assert.equal(poi.category, 'coffee_shop');
      assert.equal(poi.brand, 'Acme');
      assert.equal(poi.address, '1 Main St');
      assert.equal(poi.website, 'https://a.com');
    })

    it('fields=all: nested values are JSON strings', function () {
      var rec = getAllFields({id: 'a', geometry: {}, bbox: {}, height: 3.5, level: BigInt(2),
        names: {primary: 'A'}, sources: [{dataset: 'OpenStreetMap'}], empty: null});
      assert.deepEqual(rec, {id: 'a', height: 3.5, level: 2, names: '{"primary":"A"}',
        sources: '[{"dataset":"OpenStreetMap"}]', empty: null});
    })
  })

  describe('convertOvertureLayers()', function () {
    var wgs84 = {crs: internal.parseCrsString('wgs84'), crs_string: 'wgs84'};
    var extent = {bbox: [0, 0, 10, 10], crsInfo: wgs84};

    function line(id, coords, props) {
      return Object.assign({id: id, subtype: 'road', class: 'residential',
        geometry: {type: 'LineString', coordinates: coords}}, props);
    }

    function square(id, x, y, cls) {
      return {id: id, class: cls, subtype: cls, geometry: {type: 'Polygon',
        coordinates: [[[x, y], [x, y + 1], [x + 1, y + 1], [x + 1, y], [x, y]]]}};
    }

    function convert(layers, fields, ext) {
      return internal.convertOvertureLayers(layers.map(function(o) {
        return Object.assign(resolveOvertureLayers([o.name])[0], {rows: o.rows});
      }), ext || extent, [-1, -1, 11, 11], fields, {});
    }

    it('joins road segments with the same attributes', function () {
      var rows = [
        line('a', [[1, 1], [2, 1]]),
        line('b', [[2, 1], [3, 1]]),
        line('c', [[3, 1], [4, 1]], {class: 'primary'}),
        line('d', [[1, 5], [2, 5]])
      ];
      var lyr = convert([{name: 'segment', rows: rows}]).layers[0];
      var records = lyr.data.getRecords();
      assert.equal(lyr.name, 'segment');
      assert.equal(lyr.shapes.length, 3);
      assert.deepEqual(records.map(function(rec) { return rec.class; }).sort(), ['primary', 'residential', 'residential']);
      assert(records.every(function(rec) { return rec.id === null; }));
      // fields=all keeps the segments
      assert.equal(convert([{name: 'segment', rows: rows}], 'all').layers[0].shapes.length, 4);
    })

    it('joins tiles of land, and keeps other land features', function () {
      var rows = [square('a', 1, 1, 'land'), square('b', 2, 1, 'land'), square('c', 5, 5, 'wetland')];
      var lyr = convert([{name: 'land', rows: rows}]).layers[0];
      assert.deepEqual(lyr.data.getRecords().map(function(rec) { return [rec.class, rec.id]; }),
        [['land', null], ['wetland', 'c']]);
    })

    it('keeps merged and unmerged polygons in sync when intersections renumber arcs', function () {
      function tiles(name, x, cls, other) {
        return {name: name, rows: [
          square('c', x + 1, 1.5, other),
          square('a', x, 1, cls),
          square('b', x + 1, 1, cls)
        ]};
      }
      var land = tiles('land', 1, 'land', 'wetland');
      var water = tiles('water', 5, 'ocean', 'bay');
      // Land alone used to throw; with another layer it silently lost the land tiles.
      assert.equal(convert([land]).layers[0].shapes.length, 2);
      var dataset = convert([land, water]);
      assert.deepEqual(dataset.layers.map(function(lyr) {
        return lyr.data.getRecords().map(function(rec, i) {
          return [rec.class, rec.id, api.geom.getPlanarShapeArea(lyr.shapes[i], dataset.arcs)];
        });
      }), [
        [['land', null, 2], ['wetland', 'c', 1]],
        [['ocean', null, 2], ['bay', 'c', 1]]
      ]);
    })

    it('a layer with several types of geometry is divided', function () {
      var rows = [line('a', [[1, 1], [2, 2]]), {id: 'b', geometry: {type: 'Point', coordinates: [3, 3]}}];
      var names = convert([{name: 'water', rows: rows}]).layers.map(function(lyr) { return lyr.name; });
      assert.deepEqual(names.sort(), ['water-lines', 'water-points']);
    })

    it('features are clipped to the extent and projected', function () {
      var merc = {crs: internal.parseCrsString('webmercator'), crs_string: 'webmercator'};
      var rows = [line('a', [[-5, 1], [5, 1]]), line('b', [[20, 20], [21, 21]], {class: 'primary'})];
      var dataset = convert([{name: 'segment', rows: rows}], null, {bbox: [0, 0, 1e6, 1e6], crsInfo: merc});
      var bounds = dataset.arcs.getBounds();
      assert.equal(dataset.layers[0].shapes.length, 1);
      assert(Math.abs(bounds.xmin) < 1e-6);
      assert(Math.abs(bounds.xmax - 5 * 111319.49) < 1);
    })

    it('returns null if no features are in the area', function () {
      assert.strictEqual(convert([{name: 'segment', rows: [line('a', [[20, 20], [21, 21]])]}]), null);
    })

    it('division areas that cover the whole area are left out', function () {
      function area(id, subtype, name, rings) {
        return {id: id, subtype: subtype, class: 'land', names: {primary: name},
          geometry: {type: 'Polygon', coordinates: rings}};
      }
      var big = [[-5, -5], [-5, 15], [15, 15], [15, -5], [-5, -5]];
      var hole = [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]];
      var rows = [
        area('a', 'country', 'Country', [big]),
        area('b', 'county', 'County', [big]),
        area('c', 'locality', 'City', [[[1, 1], [1, 3], [3, 3], [3, 1], [1, 1]]]),
        area('d', 'region', 'Region with a hole', [big, hole])
      ];
      var layer = Object.assign(resolveOvertureLayers(['division_area'])[0], {rows: rows});
      var lyr = internal.convertOvertureLayers([layer], extent, [-1, -1, 11, 11], null, {}).layers[0];
      assert.deepEqual(lyr.data.getRecords().map(function(rec) { return rec.id; }), ['c', 'd']);
      assert.equal(formatDivisionNames(layer.covering), 'County, Country');
      // no layer if all polygons cover the area
      layer = Object.assign(resolveOvertureLayers(['division_area'])[0], {rows: rows.slice(0, 2)});
      assert.strictEqual(internal.convertOvertureLayers([layer], extent, [-1, -1, 11, 11], null, {}), null);
      assert.equal(layer.covering.length, 2);
    })

    it('formatDivisionNames() prefers English names, also with fields=all', function () {
      assert.equal(formatDivisionNames([
        {subtype: 'country', name: 'ישראל', name_en: 'Israel'},
        {subtype: 'region', names: JSON.stringify({primary: 'מחוז הצפון', common: {en: 'North District'}})},
        {subtype: 'locality', name: 'צפת'}
      ]), 'צפת, North District, Israel');
    })
  })
})
