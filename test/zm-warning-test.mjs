import api from '../mapshaper.js';
import assert from 'assert';
import { captureLogCallsAsync } from './helpers';

describe('Z/M data loss warnings', function () {

  async function getWarnings(cmd, input) {
    var capture = await captureLogCallsAsync(function() {
      return api.applyCommands(cmd, input || {});
    });
    return capture.log.filter(str => str.includes('Z/M'));
  }

  function line(z) {
    return {type: 'LineString', coordinates: [[0, 0, 0], [1, 1, z]]};
  }

  var point = {type: 'Point', coordinates: [1, 2, 3]};

  it('importing GeoJSON paths with Z values', async function () {
    var input = {type: 'GeometryCollection', geometries: [line(5), line(6)]};
    var warnings = await getWarnings('-i a.json -o', {'a.json': input});
    assert.equal(warnings.length, 1);
    assert(warnings[0].includes('lines and polygons'));
  });

  it('importing a Shapefile with Z values (Z range is missing from the file header)', async function () {
    var warnings = await getWarnings('-i test/data/shapefile/shplib/brklinz.shp -o out.json');
    assert.equal(warnings.length, 1);
  });

  it('no warning if all Z values are 0', async function () {
    assert.deepEqual(await getWarnings('-i a.json -o', {'a.json': line(0)}), []);
  });

  it('no warning if points keep their Z values', async function () {
    assert.deepEqual(await getWarnings('-i a.json -o', {'a.json': point}), []);
    assert.deepEqual(await getWarnings('-i test/data/shapefile/shplib/masspntz.shp -o out.json'), []);
  });

  it('points lose Z values in -proj and Shapefile output', async function () {
    var warnings = await getWarnings('-i a.json -proj webmercator -o', {'a.json': point});
    assert.equal(warnings.length, 1);
    assert(warnings[0].includes('-proj'));
    warnings = await getWarnings('-i a.json -o a.shp', {'a.json': point});
    assert.equal(warnings.length, 1);
    assert(warnings[0].includes('Shapefile'));
  });
});
