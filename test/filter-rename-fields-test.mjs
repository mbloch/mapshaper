import api from '../mapshaper.js';
import assert from 'assert';
import { captureLogCallsAsync } from './helpers';

var format = api.utils.format;
var states_shp = "test/data/shapefile/two_states.shp";

describe('mapshaper-filter-rename-fields.js', function () {

  describe('-filter-fields', function () {

    it("drop all fields", function (done) {
      var cmd = format("-i %s -filter-fields", states_shp);
      api.internal.testCommands(cmd, function(err, data) {
        assert.deepEqual(data.layers[0].data.getFields(), []);
        done();
      })
    })

    it("invert option", async function() {
      var csv = 'a,b,c,d,e\n1,2,3,4,5';
      var cmd = '-i csv.csv -filter-fields invert b,c,e -o';
      var out = await api.applyCommands(cmd, {'csv.csv': csv});
      assert.equal(out['csv.csv'], 'a,d\n1,4');
    })

    it("affects the sequence of CSV output fields", function(done) {
      var csv = 'a,b,c,d,e\n1,2,3,4,5\n6,7,8,9,10';
      var cmd = '-i csv.csv -filter-fields d,c -o';
      api.applyCommands(cmd, {'csv.csv': csv}, function(err, out) {
        assert.equal(out['csv.csv'], 'd,c\n4,3\n9,8');
        done();
      })

    })
  })

  describe('fields named after Object.prototype properties', function () {
    var csv = 'driver,constructor,pts\nHamilton,Ferrari,5';

    async function run(cmd) {
      var out = await api.applyCommands(`-i data.csv ${cmd} -o`, {'data.csv': csv});
      return String(out['data.csv']);
    }

    it('are kept when other fields are renamed', async function() {
      assert.equal(await run('-rename-fields points=pts'), 'points,driver,constructor\n5,Hamilton,Ferrari');
      assert.equal(await run('-rename-fields points=pts,x=y allow-missing'), 'points,driver,constructor\n5,Hamilton,Ferrari');
    })

    it('are kept by -filter-fields invert', async function() {
      assert.equal(await run('-filter-fields pts invert'), 'driver,constructor\nHamilton,Ferrari');
    })

    it('are reported if missing', async function() {
      await assert.rejects(run('-filter-fields toString'), /missing one or more fields/);
    })
  })

  describe('issue #379 allow-missing option', function () {
    var csv = 'a,b,c\n1,2,3';

    async function run(cmd) {
      var out = await api.applyCommands(`-i data.csv ${cmd} -o`, {'data.csv': csv});
      return String(out['data.csv']);
    }

    it('missing fields are errors by default', async function() {
      await assert.rejects(run('-filter-fields c,d'), /missing one or more fields/);
      await assert.rejects(run('-rename-fields x=a,y=d'), /missing one or more fields/);
    })

    it('-filter-fields skips missing fields', async function() {
      assert.equal(await run('-filter-fields c,d,a allow-missing'), 'c,a\n3,1');
      assert.equal(await run('-filter-fields b,d invert allow-missing'), 'a,c\n1,3');
    })

    it('-filter-fields removes all fields if none of the listed fields exist', async function() {
      var out = await api.applyCommands('-i a.json -filter-fields x,y allow-missing -o',
        {'a.json': [{a: 1}, {a: 2}]});
      assert.deepEqual(JSON.parse(out['a.json']), [{}, {}]);
    })

    it('-rename-fields skips missing fields', async function() {
      assert.equal(await run('-rename-fields x=a,y=d allow-missing'), 'x,b,c\n1,2,3');
      assert.equal(await run('-rename-fields y=d allow-missing'), csv);
    })

    it('several layers with different fields', async function() {
      var geojson = {type: 'Point', coordinates: [0, 0]}; // no attribute data
      var getRecords = (json) => JSON.parse(json).features.map(feat => feat.properties);
      var getFiles = () => ({'a.json': [{id: 1, foo: 2}], 'b.json': [{id: 3, bar: 4}], 'c.json': geojson});
      var out = await api.applyCommands(
        '-i a.json b.json c.json combine-files -filter-fields id,foo allow-missing target=* -o target=*', getFiles());
      assert.deepEqual(getRecords(out['a.json']), [{id: 1, foo: 2}]);
      assert.deepEqual(getRecords(out['b.json']), [{id: 3}]);
      assert.deepEqual(JSON.parse(out['c.json']).geometries, [geojson]);
      out = await api.applyCommands(
        '-i a.json b.json c.json combine-files -rename-fields baz=foo allow-missing target=* -o target=*', getFiles());
      assert.deepEqual(getRecords(out['a.json']), [{id: 1, baz: 2}]);
      assert.deepEqual(getRecords(out['b.json']), [{id: 3, bar: 4}]);
    })

    it('a message lists the skipped fields', async function() {
      var capture = await captureLogCallsAsync(function() {
        return run('-filter-fields a,d,e allow-missing');
      });
      assert(JSON.stringify(capture.log).includes('Skipped missing fields in layer \\"data\\": d, e'),
        JSON.stringify(capture.log));
    })
  })

  describe('-rename-fields', function () {
    it("test 1: rename two fields", function (done) {
      var cmd = format("-i %s -rename-fields lat=LAT,lng=LONG", states_shp);
      api.internal.testCommands(cmd, function(err, data) {
        if (err) throw err;
        assert.deepEqual(data.layers[0].data.getFields(), ['lat', 'lng', 'STATE_NAME', 'FIPS', 'STATE']);
        done();
      })
    })

    describe('new name is the name of an existing field', function() {
      async function run(cmd) {
        var out = await api.applyCommands(`-i data.csv ${cmd} -o`, {'data.csv': 'a,b,c\n1,2,3'});
        return String(out['data.csv']);
      }

      it('the renamed field replaces the existing field', async function() {
        assert.equal(await run('-rename-fields a=b'), 'a,c\n2,3');
        assert.equal(await run('-rename-fields c=a'), 'c,b\n1,2');
        assert.equal(await run('-rename-fields a=c,x=d allow-missing'), 'a,b\n3,2');
        assert.equal(await run('-rename-fields a=d allow-missing'), 'a,b,c\n1,2,3');
      })

      it('a message lists the replaced fields', async function() {
        var capture = await captureLogCallsAsync(function() {
          return run('-rename-fields a=b');
        });
        assert(JSON.stringify(capture.log).includes('Replaced existing field: a'),
          JSON.stringify(capture.log));
      })

      it('fields can be swapped or shifted', async function() {
        assert.equal(await run('-rename-fields a=b,b=a'), 'a,b,c\n2,1,3');
        assert.equal(await run('-rename-fields a=b,b=c'), 'a,b\n2,3');
        assert.equal(await run('-rename-fields a=a'), 'a,b,c\n1,2,3');
      })
    })

  });

});