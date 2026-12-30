import api from '../mapshaper.js';
import assert from 'assert';

// Export the same data to each format and import it again

var GIS_FORMATS = ['geojson', 'topojson', 'geopackage', 'geoparquet', 'flatgeobuf'];
var EXTENSIONS = {geojson: 'geojson', topojson: 'topojson', geopackage: 'gpkg', geoparquet: 'parquet',
  flatgeobuf: 'fgb', shapefile: 'shp', csv: 'csv', json: 'json'};

function point(props, i) {
  return {type: 'Feature', properties: props, geometry: {type: 'Point', coordinates: [i, i]}};
}

function collection(features) {
  return {type: 'FeatureCollection', features: features};
}

// Returns an array of GeoJSON Features
async function roundtrip(input, format, cmd) {
  var file = 'data.' + EXTENSIONS[format];
  var files = await api.applyCommands(`-i in.json ${cmd || ''} -o ${file} format=${format}`, {'in.json': JSON.stringify(input)});
  var output = await api.applyCommands(`-i ${file} -o out.json format=geojson geojson-type=FeatureCollection`, files);
  return JSON.parse(output['out.json']).features;
}

async function roundtripRecords(records, format, cmd) {
  var features = await roundtrip(collection(records.map(point)), format, cmd);
  return features.map(feat => feat.properties);
}

function pick(records, fields) {
  return records.map(rec => Object.fromEntries(fields.map(name => [name, rec[name]])));
}

describe('format round trips', function () {
  GIS_FORMATS.forEach(function(format) {
    describe(format, function() {
      it('values', async function() {
        var records = [
          {str: 'a "b", c\nd', int: 1, big: 3000000000, dec: 0.1, bool: true, some: null, num: '007'},
          {str: 'Ñandú 東京', int: -2, big: -3000000001, dec: 1e-7, bool: false, some: 'x', num: '1.0'}
        ];
        var output = await roundtripRecords(records, format);
        assert.deepEqual(pick(output, Object.keys(records[0])), records);
      });

      it('field names', async function() {
        var records = [{
          '名前': 'Tokyo', '人口': 14, 'a b': 1, 'a-b': 2, 'a"b': 3, "a'b": 4, 'select': 5,
          '1st': 6
        }];
        var output = await roundtripRecords(records, format);
        assert.deepEqual(pick(output, Object.keys(records[0])), records);
      });

      it('an FID field', async function() {
        var records = [{FID: 10, a: 'x'}, {FID: 20, a: 'y'}];
        var features = await roundtrip(collection(records.map(point)), format);
        assert.deepEqual(features.map(feat => feat.properties.FID || feat.id), [10, 20]);
      });

      it('features without geometry', async function() {
        var input = collection([
          point({i: 0, b: true, s: 'a'}, 0), point({i: 1, b: true, s: null}, 1), point({i: 2, b: null, s: 'c'}, 2)
        ]);
        input.features[1].geometry = null;
        var output = await roundtrip(input, format);
        assert.deepEqual(output.map(feat => [feat.properties.i, feat.properties.b, feat.properties.s]),
          [[0, true, 'a'], [1, true, null], [2, null, 'c']]);
        assert.deepEqual(output.map(feat => feat.geometry), input.features.map(feat => feat.geometry));
      });
    });
  });

  ['geopackage', 'geoparquet', 'flatgeobuf', 'shapefile'].forEach(function(format) {
    it('dates are still dates after a round trip: ' + format, async function() {
      var output = await roundtripRecords([{d: '2024-02-29'}, {d: '1999-12-31'}], format, '-each "d = new Date(d)"');
      var file = 'data.' + EXTENSIONS[format];
      var files = await api.applyCommands(`-i in.json -each "d = new Date(d)" -o ${file}`,
        {'in.json': collection([point({d: '2024-02-29'}, 0)])});
      var test = await api.applyCommands(`-i ${file} -each "isDate = d instanceof Date" -o out.json format=json`, files);
      assert.deepEqual(output.map(rec => rec.d), ['2024-02-29', '1999-12-31']);
      assert.strictEqual(JSON.parse(test['out.json'])[0].isDate, true);
    });
  });
});
