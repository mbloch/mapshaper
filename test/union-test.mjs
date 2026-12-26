import api from '../mapshaper.js';
import assert from 'assert';
import _ from 'underscore';

describe('mapshaper-union.js', function () {

  it('union of two polygons with identical fields adds disambiguating suffixes', function(done) {
    var fileA = 'test/data/features/union/polygonA.json';
    var fileB = 'test/data/features/union/polygonB.json';
    var cmd = `-i ${fileA} ${fileB} combine-files -union name=merged -o`;
    api.applyCommands(cmd, {}, function(err, out) {
      var features = JSON.parse(out['merged.json']).features;
      var records = _.pluck(features, 'properties');
      assert.deepEqual(records, [
        { name_2: null, value_2: null, name_1: 'A', value_1: 4 },
        { name_2: 'B', value_2: 8, name_1: 'A', value_1: 4 },
        { name_2: 'B', value_2: 8, name_1: null, value_1: null }
      ]);
      done();
    });
  });

  it('fields= option selects fields to retain', function(done) {
    var fileA = 'test/data/features/union/polygonA.json';
    var fileB = 'test/data/features/union/polygonB.json';
    var cmd = `-i ${fileA} ${fileB} combine-files -union fields=name name=merged -o`;
    api.applyCommands(cmd, {}, function(err, out) {
      var features = JSON.parse(out['merged.json']).features;
      var records = _.pluck(features, 'properties');
      assert.deepEqual(records, [
        { name_2: null, name_1: 'A'},
        { name_2: 'B', name_1: 'A'},
        { name_2: 'B', name_1: null}
      ]);
      done();
    });
  });

  it('fields=* retains all fields', function(done) {
    var fileA = 'test/data/features/union/polygonA.json';
    var fileB = 'test/data/features/union/polygonB.json';
    var cmd = `-i ${fileA} ${fileB} combine-files -union fields=* name=merged -o`;
    api.applyCommands(cmd, {}, function(err, out) {
      var features = JSON.parse(out['merged.json']).features;
      var records = _.pluck(features, 'properties');
      assert.deepEqual(records, [
        { name_2: null, value_2: null, name_1: 'A', value_1: 4 },
        { name_2: 'B', value_2: 8, name_1: 'A', value_1: 4 },
        { name_2: 'B', value_2: 8, name_1: null, value_1: null }
      ]);
      done();
    });
  });

  it('union of three polygons with identical fields', function(done) {
    var fileA = 'test/data/features/union/polygonA.json';
    var fileB = 'test/data/features/union/polygonB.json';
    var fileC = 'test/data/features/union/polygonC.json';
    var cmd = `-i ${fileA} ${fileB} ${fileC} combine-files -union name=merged -o`;
    api.applyCommands(cmd, {}, function(err, out) {
      var features = JSON.parse(out['merged.json']).features;
      var records = _.pluck(features, 'properties');
      assert.deepEqual(records, [
        { name_2: null, value_2: null, name_1: 'A', value_1: 4, name_3: null, value_3: null },
        { name_2: 'B', value_2: 8, name_1: 'A', value_1: 4, name_3: null, value_3: null  },
        { name_2: 'B', value_2: 8, name_1: null, value_1: null, name_3: null, value_3: null  },
        { name_2: 'B', value_2: 8, name_1: null, value_1: null, name_3: 'C', value_3: 0  },
        { name_2: null, value_2: null, name_1: null, value_1: null, name_3: 'C', value_3: 0  }
      ]);
      done();
    });
  });

  it('union of two polygons with different fields preserves field names', function(done) {
    var fileA = 'test/data/features/union/polygonA.json';
    var fileB = 'test/data/features/union/polygonB.json';
    var cmd = `-i ${fileA} -rename-fields nameA=name,valueA=value -i ${fileB} -union target=* name=merged -o`;
    api.applyCommands(cmd, {}, function(err, out) {
      var features = JSON.parse(out['merged.json']).features;
      var records = _.pluck(features, 'properties');
      assert.deepEqual(records, [
        { name: null, value: null, nameA: 'A', valueA: 4 },
        { name: 'B', value: 8, nameA: 'A', valueA: 4 },
        { name: 'B', value: 8, nameA: null, valueA: null }
      ]);
      done();
    });
  });

  it('union with a no-data layer works; default layer name is "union"', function(done) {
    var fileA = 'test/data/features/union/polygonA.json';
    var geomB = {
      type: 'Polygon',
      coordinates: [[[1, 1], [2, 2], [3, 1], [2, 0], [1, 1]]]
    }
    var cmd = `-i polygonB.json -i ${fileA} -union target=polygonA,polygonB -o`;
    api.applyCommands(cmd, {'polygonB.json': geomB}, function(err, out) {
      var features = JSON.parse(out['union.json']).features;
      var records = _.pluck(features, 'properties');
      assert.deepEqual(records, [
        { name: 'A', value: 4 },
        { name: 'A', value: 4 },
        { name: null, value: null }
      ]);
      done();
    });
  })

  it('holes in the source polygons are not added as features', async function() {
    var a = {
      type: 'Feature',
      properties: {a: 1},
      geometry: {
        type: 'Polygon',
        coordinates: [
          [[0, 0], [0, 10], [10, 10], [10, 0], [0, 0]],
          [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]
        ]
      }
    };
    var b = {
      type: 'Feature',
      properties: {b: 2},
      geometry: {
        type: 'Polygon',
        coordinates: [[[8, 8], [8, 18], [18, 18], [18, 8], [8, 8]]]
      }
    };
    var cmd = '-i a.json b.json combine-files -union -o target=union';
    var out = await api.applyCommands(cmd, {'a.json': a, 'b.json': b});
    var features = JSON.parse(out['union.json']).features;
    assert.deepEqual(_.pluck(features, 'properties'), [
      {a: 1, b: null},
      {a: 1, b: 2},
      {a: null, b: 2}
    ]);
    // the hole is still a hole
    assert.equal(features[0].geometry.coordinates.length, 2);
  });

  it('a gap enclosed by polygons of different layers is not added as a feature', async function() {
    var a = {
      type: 'Polygon',
      coordinates: [[[0, 0], [0, 6], [2, 6], [2, 2], [6, 2], [6, 0], [0, 0]]]
    };
    var b = {
      type: 'Polygon',
      coordinates: [[[6, 2], [4, 2], [4, 4], [2, 4], [2, 6], [6, 6], [6, 2]]]
    };
    var cmd = '-i a.json b.json combine-files -union -o target=union format=geojson';
    var out = await api.applyCommands(cmd, {'a.json': a, 'b.json': b});
    var output = JSON.parse(out['union.json']);
    assert.equal((output.features || output.geometries).length, 2);
  });
});
