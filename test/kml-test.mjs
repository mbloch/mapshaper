import api from '../mapshaper.js';
import assert from 'assert';
import fs from 'fs';

describe('kml i/o', function () {

  it('kmz -> kml -> .geojson', async function() {
    var file = 'test/data/kml/Albania.kmz';
    var cmd = `-i ${file} -o points.kml`;
    var out = await api.applyCommands(cmd);
    var cmd2 = '-i points.kml -o format=geojson';
    var out2 = await api.applyCommands(cmd2, {'points.kml': out['points.kml']});
    var geojson = JSON.parse(out2['points.json']);
    assert.equal(geojson.features[0].geometry.type, 'Point');
  })

  it('-o format=kml syntax', async function() {
    var file = 'test/data/kml/Albania.kmz';
    var cmd = `-i ${file} -filter-fields -o format=kml`;
    var out = await api.applyCommands(cmd);
    assert(/^<kml/.test(out['Albania.kml']));
  })

  it('dates are written as ISO strings without quote marks', async function() {
    var input = {type: 'Feature', properties: {name: 'foo'}, geometry: {type: 'Point', coordinates: [1, 2]}};
    var cmd = '-i a.json -each "date = new Date(Date.UTC(2024, 1, 29))" -o a.kml';
    var out = await api.applyCommands(cmd, {'a.json': input});
    assert(out['a.kml'].includes('<value>2024-02-29</value>'));
  })

  it('null values are empty', async function() {
    var input = [{x: 1, y: 2, pop: null, note: 'null'}, {x: 3, y: 4, pop: 5, note: ''}];
    var out = await api.applyCommands('-i a.json -points -o a.kml', {'a.json': input});
    var out2 = await api.applyCommands('-i a.kml -filter-fields pop,note -o a.json format=json', out);
    assert.deepEqual(JSON.parse(out2['a.json']), [{pop: '', note: 'null'}, {pop: '5', note: ''}]);
  })

  it('null values in a "visibility" field do not hide the feature', async function() {
    var input = [{x: 1, y: 2, visibility: null}, {x: 3, y: 4, visibility: 0}];
    var out = await api.applyCommands('-i a.json -points -o a.kml', {'a.json': input});
    assert.deepEqual(out['a.kml'].match(/<visibility>.*?<\/visibility>/g), ['<visibility>0</visibility>']);
  })

  it('-o foo.kmz produces zipped KML and round-trips', async function() {
    var file = 'test/data/kml/Albania.kmz';
    var cmd = `-i ${file} -o out.kmz`;
    var out = await api.applyCommands(cmd);
    var content = out['out.kmz'];
    // Output should be binary (Buffer or Uint8Array), not a KML string
    assert(content instanceof Uint8Array || Buffer.isBuffer(content),
      'KMZ output should be binary');
    // ZIP local file header magic: 0x50 0x4B 0x03 0x04 ("PK\x03\x04")
    assert.equal(content[0], 0x50);
    assert.equal(content[1], 0x4B);
    assert.equal(content[2], 0x03);
    assert.equal(content[3], 0x04);
    // Re-import the generated KMZ to confirm it's a valid round-trip
    var cmd2 = '-i out.kmz -o format=geojson';
    var out2 = await api.applyCommands(cmd2, {'out.kmz': content});
    var geojson = JSON.parse(out2['out.json']);
    assert.equal(geojson.features[0].geometry.type, 'Point');
  })

});
