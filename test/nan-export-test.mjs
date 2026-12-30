import api from '../mapshaper.js';
import assert from 'assert';
import { captureLogCallsAsync } from './helpers';

// NaN is exported as an empty value in all formats
describe('export of NaN values', function () {
  var input = {
    type: 'FeatureCollection',
    features: [1, 2].map(function(i) {
      return {type: 'Feature', properties: {i: i}, geometry: {type: 'Point', coordinates: [i, i]}};
    })
  };
  var cmd = '-i a.json -each "num = i == 1 ? 5 : NaN, str = i == 1 ? \'a\' : NaN, all = NaN" ';

  ['a.csv', 'a.tsv', 'a.json', 'a.shp', 'a.gpkg', 'a.parquet', 'a.fgb'].forEach(function(file) {
    it(file, async function() {
      var out = await captureLogCallsAsync(async function() {
        var files = await api.applyCommands(cmd + '-o ' + file + (file == 'a.json' ? ' format=json' : ''), {'a.json': input});
        return api.applyCommands('-i ' + file + ' -o out.json format=json', files);
      });
      var records = JSON.parse(out.result['out.json']);
      assert.strictEqual(records[0].num, 5);
      assert.strictEqual(records[0].str, 'a');
      [records[1].num, records[1].str, records[0].all, records[1].all].forEach(function(val) {
        assert(val === null || val === undefined || val === '', file + ': ' + val);
      });
      assert(!/exporting as text/.test(out.log.join()));
    });
  });

  it('fixed-width text', async function() {
    var out = await api.applyCommands(cmd + '-o a.txt delimiter=" "', {'a.json': input});
    assert(!/NaN/.test(out['a.txt']));
  });
});
