import api from '../mapshaper.js';
import assert from 'assert';

describe('Points to points spatial join', function () {

  describe('lat-long coords', function () {
    var a = 'test/data/features/join/ex3_pointA.json';
    var b = 'test/data/features/join/ex3_pointB.json';

    it('antimeridian cross, etc', function (done) {
      var cmd = `-i ${a} -join ${b} max-distance=500km calc='ids = collect(id)' -o out.json`;
      api.applyCommands(cmd, {}, function(err, out) {
        var json = JSON.parse(out['out.json']);
        assert.deepEqual(json.features[0].properties, {ids: ['A', 'B']})
        done();
      });
    })

    it('joining projected + unprojected datasets causes error', function (done) {
      var cmd = `-i ${a} -proj init=merc -join ${b} max-distance=500km calc='ids = collect(id)' -o out.json`;
      api.applyCommands(cmd, {}, function(err, out) {
        assert.equal(err.name, 'UserError');
        done();
      });
    })

  })

  describe('projected coords, max-distance= option', function () {
    var a = 'test/data/features/join/ex2_pointA.json';
    var b = 'test/data/features/join/ex2_pointB.json';
    it('test1', function(done) {
      var cmd = `-i ${a} -join ${b} max-distance=12 calc='ids = collect(id)' -o out.json`;
      api.applyCommands(cmd, {}, function(err, out) {
        var json = JSON.parse(out['out.json']);
        assert.deepEqual(json.features[0].properties, {ids: ['A', 'B']})
        done();
      });
    })

    it('test2', function(done) {
      var cmd = `-i ${a} -join ${b} max-distance=1 calc='ids = collect(id)' -o out.json`;
      api.applyCommands(cmd, {}, function(err, out) {
        var json = JSON.parse(out['out.json']);
        assert.deepEqual(json.features[0].properties, {ids: ['A']})
        done();
      });
    })
  })



  describe('source points are matched in order of distance (issue #286)', function () {
    function point(coordinates, id) {
      return {
        type: 'Feature',
        properties: id ? {id} : {},
        geometry: coordinates && {
          type: Array.isArray(coordinates[0]) ? 'MultiPoint' : 'Point',
          coordinates
        }
      };
    }

    async function join(target, source, opts) {
      var input = {
        'a.json': {type: 'FeatureCollection', features: [target]},
        'b.json': {type: 'FeatureCollection', features: source}
      };
      var out = await api.applyCommands(`-i a.json -join b.json ${opts} -o out.json`, input);
      return JSON.parse(out['out.json']).features[0].properties;
    }

    var projected = [
      point([1008, 1000], 'far'),
      point([1005, 1000], 'middle'),
      point([1000, 1001], 'near'),
      point([1500, 1000], 'outside')
    ];

    it('nearest point is joined (projected coords)', async function() {
      assert.deepEqual(await join(point([1000, 1000]), projected, 'max-distance=10'), {id: 'near'});
    })

    it('calc= functions receive the nearest point first (projected coords)', async function() {
      assert.deepEqual(await join(point([1000, 1000]), projected, `max-distance=10 calc='ids = collect(id)'`),
        {ids: ['near', 'middle', 'far']});
    })

    it('nearest point is joined (lat-long coords)', async function() {
      var source = [point([10.03, 10], 'far'), point([10, 10.01], 'near'), point([10.02, 10], 'middle')];
      assert.deepEqual(await join(point([10, 10]), source, 'max-distance=5km'), {id: 'near'});
    })

    it('distance is measured from the closest point of a multipoint target', async function() {
      var target = point([[1000, 1000], [1500, 1001]]);
      assert.deepEqual(await join(target, projected, `max-distance=10 calc='ids = collect(id)'`),
        {ids: ['near', 'outside', 'middle', 'far']});
    })

    it('null source geometry does not cause the wrong record to be joined', async function() {
      var source = [point(null, 'null'), point([1001, 1000], 'match'), point([9000, 9000], 'outside')];
      assert.deepEqual(await join(point([1000, 1000]), source, 'max-distance=5'), {id: 'match'});
    })
  })

  it('simple one-point join', function(done) {
    var a = {
      type: 'Point',
      coordinates: [1, 1]
    };
    var b = {
      type: 'Feature',
      properties: {id: 'foo'},
      geometry: {type: 'Point', coordinates: [1, 1]}
    };
    api.applyCommands('-i a.json -join b.json -o', {'a.json': a, 'b.json': b}, function(err, output) {
      var features = JSON.parse(output['a.json']).features;
      assert.deepEqual(features[0].properties, {id: 'foo'});
      done();
    });
  });
})
