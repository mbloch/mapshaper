import assert from 'assert';
import api from '../mapshaper.js';
import { formatDateFields, formatDateForDisplay, formatDateValue } from '../src/datatable/mapshaper-date-format';

describe('mapshaper-date-format.mjs', function () {

  describe('formatDateFields()', function () {
    it('dates at midnight UTC are formatted without times', function () {
      var records = [{d: new Date('2024-02-29')}, {d: null}, {d: new Date('1850-01-01')}, {d: undefined}];
      assert.deepEqual(formatDateFields(records, ['d']),
        [{d: '2024-02-29'}, {d: null}, {d: '1850-01-01'}, {d: undefined}]);
    })

    it('if any date in a field has a time, the entire field has times', function () {
      var records = [{a: new Date('2024-02-29'), b: new Date('2024-02-29')},
        {a: new Date('2024-03-01T12:30:00Z'), b: new Date('2024-03-01')}];
      assert.deepEqual(formatDateFields(records, ['a', 'b']), [
        {a: '2024-02-29T00:00:00.000Z', b: '2024-02-29'},
        {a: '2024-03-01T12:30:00.000Z', b: '2024-03-01'}
      ]);
    })

    it('invalid dates become null and do not affect the format of other dates', function () {
      var records = [{d: new Date('')}, {d: new Date('2024-02-29')}];
      assert.deepEqual(formatDateFields(records, ['d']), [{d: null}, {d: '2024-02-29'}]);
      assert.deepEqual(formatDateFields([{d: new Date('')}], ['d']), [{d: null}]);
    })

    it('non-date values and null records are preserved', function () {
      var records = [{d: 'n/a', n: 0}, null, {d: new Date('2024-02-29'), n: 864e5}, {d: '2/29/2024', n: 1}];
      assert.deepEqual(formatDateFields(records, ['d', 'n']),
        [{d: 'n/a', n: 0}, null, {d: '2024-02-29', n: 864e5}, {d: '2/29/2024', n: 1}]);
    })

    it('source records are not modified, or copied unnecessarily', function () {
      var date = new Date('2024-02-29');
      var records = [{d: date}];
      var records2 = [{d: '2024-02-29'}];
      formatDateFields(records, ['d']);
      assert.strictEqual(records[0].d, date);
      assert.strictEqual(formatDateFields(records2, ['d']), records2);
    })
  })

  it('formatDateValue()', function () {
    assert.equal(formatDateValue(new Date('2024-02-29')), '2024-02-29');
    assert.equal(formatDateValue(new Date('2024-02-29T01:00Z')), '2024-02-29T01:00:00.000Z');
    assert.equal(formatDateValue(new Date('')), null);
  })

  it('formatDateForDisplay()', function () {
    assert.equal(formatDateForDisplay(new Date('2024-02-29')), '2024-02-29');
    assert.equal(formatDateForDisplay(new Date('2024-02-29T10:30Z')), '2024-02-29T10:30Z');
    assert.equal(formatDateForDisplay(new Date('')), '');
    assert.equal(formatDateForDisplay(null), '');
  })

  describe('export formats', function () {
    var csv = 'x,y,d,t\n0,0,2024-02-29,2024-02-29\n1,1,1999-12-31,1999-12-31T23:30:00Z';
    var importCmd = '-i a.csv -points -each "d = new Date(d), t = new Date(t)" ';
    var dates = ['2024-02-29', '1999-12-31'];
    var times = ['2024-02-29T00:00:00.000Z', '1999-12-31T23:30:00.000Z'];

    async function run(cmd) {
      var out = await api.applyCommands(importCmd + cmd, {'a.csv': csv});
      return String(Object.values(out)[0]);
    }

    function checkRecords(records) {
      assert.deepEqual(records.map(d => d.d), dates);
      assert.deepEqual(records.map(d => d.t), times);
    }

    it('GeoJSON', async function () {
      checkRecords(JSON.parse(await run('-o a.json')).features.map(f => f.properties));
    })

    it('GeoJSON with ids and hoisted properties', async function () {
      var features = JSON.parse(await run('-o a.json id-field=d hoist=t')).features;
      assert.deepEqual(features.map(f => f.id), dates);
      assert.deepEqual(features.map(f => f.t), times);
    })

    it('TopoJSON', async function () {
      var topology = JSON.parse(await run('-o a.json format=topojson'));
      checkRecords(topology.objects.a.geometries.map(o => o.properties));
    })

    it('JSON table', async function () {
      checkRecords(JSON.parse(await run('-o a.json format=json')));
      checkRecords((await run('-o a.json format=json ndjson')).split('\n').map(JSON.parse));
    })

    it('CSV', async function () {
      assert.equal(await run('-o a.csv'), 'x,y,d,t\n' +
        `0,0,${dates[0]},${times[0]}\n1,1,${dates[1]},${times[1]}`);
    })

    it('SVG labels', async function () {
      var svg = await run('-style label-text=d -o a.svg');
      assert(svg.includes('>2024-02-29</text>'));
      assert(svg.includes('>1999-12-31</text>'));
    })

    it('Date objects are preserved in expressions that use this.geojson', async function () {
      var out = await run('-each "ok = this.geojson.properties.d instanceof Date" -o a.csv');
      assert.equal(out.match(/,true$/mg).length, 2);
    })
  })
})
