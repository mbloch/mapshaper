import api from '../mapshaper.js';
import assert from 'assert';

var ArcCollection = api.internal.ArcCollection,
    DataTable = api.internal.DataTable;

describe('Points to polygons and polygons to points spatial join', function () {
  describe('Bug fix: need to handle congruent / overlapping polygons', function () {

    it('join point to two congruent polygons', function(done) {
      var polygons = {
        type: 'GeometryCollection',
        geometries: [{
          type: 'Polygon',
          coordinates: [[[0,0], [0,1], [1,1], [1,0], [0,0]]]
        }, {
          type: 'Polygon',
          coordinates: [[[0,0], [0,1], [1,1], [1,0], [0,0]]]
        }]
      };
      var point = {
        type: 'Feature',
        properties: {a: 'foo'},
        geometry: {
          type: "Point", coordinates: [0.5, 0.5]
        }
      };

      api.applyCommands('-i point.json -i polygons.json -join point -o output.json',
          {'polygons.json': polygons, 'point.json': point}, function(err, o) {
          var out = JSON.parse(o['output.json']);
          assert.deepEqual(out.features[0].properties, {a: 'foo'});
          assert.deepEqual(out.features[1].properties, {a: 'foo'});
           done();
        });
    });


    it('join two congruent polygons to point', function(done) {
      var polygons = {
        type: 'FeatureCollection',
        features: [{
          type: 'Feature',
          properties: {foo: 2},
            geometry: {
            type: 'Polygon',
            coordinates: [[[0,0], [0,1], [1,1], [1,0], [0,0]]]
          }
        }, {
          type: 'Feature',
          properties: {foo: 3},
            geometry: {
            type: 'Polygon',
            coordinates: [[[0,0], [0,1], [1,1], [1,0], [0,0]]]
          }
        }]
      };
      var point = {
        type: 'Feature',
        properties: {id: "bar"},
        geometry: {
          type: "Point", coordinates: [0.5, 0.5]
        }
      };

      api.applyCommands('-i polygons.json -i point.json -join polygons calc="foo = sum(foo)" -o output.json',
          {'polygons.json': polygons, 'point.json': point}, function(err, o) {
          var out = JSON.parse(o['output.json']);
          assert.deepEqual(out.features[0].properties, {id: 'bar', foo: 5});
          done();
        });
    });
  })

  describe('multipoint features', function () {
    function square(name, x) {
      return {
        type: 'Feature',
        properties: {name},
        geometry: {type: 'Polygon', coordinates: [[[x, 0], [x, 1], [x + 1, 1], [x + 1, 0], [x, 0]]]}
      };
    }

    function multipoint(id, coordinates) {
      return {type: 'Feature', properties: {id}, geometry: {type: 'MultiPoint', coordinates}};
    }

    async function join(cmd) {
      var out = await api.applyCommands(cmd + ' -o out.json format=json', {
        'polygons.json': {
          type: 'FeatureCollection',
          features: [square('A', 0), square('B', 2), square('C', 4)]
        },
        'points.json': {
          type: 'FeatureCollection',
          features: [
            multipoint(1, [[0.5, 0.5], [2.3, 0.5], [2.6, 0.5]]), // A, B, B
            multipoint(2, [[9, 9], [2.5, 0.5]]), // outside, B
            multipoint(3, [[9, 9], [8, 8]]) // outside
          ]
        }
      });
      return JSON.parse(out['out.json']);
    }

    it('are joined to every polygon that contains one of their points', async function() {
      assert.deepEqual(await join('polygons.json -join points.json calc="n = count(), ids = collect(id)"'), [
        {name: 'A', n: 1, ids: [1]},
        {name: 'B', n: 2, ids: [1, 2]},
        {name: 'C', n: 0, ids: null}
      ]);
    })

    it('receive data from every polygon that contains one of their points', async function() {
      assert.deepEqual(await join('points.json -join polygons.json calc="n = count(), names = collect(name)"'), [
        {id: 1, n: 2, names: ['A', 'B']},
        {id: 2, n: 1, names: ['B']},
        {id: 3, n: 0, names: null}
      ]);
    })

    it('sum() is an error if a feature is divided between polygons', async function() {
      for (var opt of ['calc="n = sum(id)"', 'calc="n = sum(id) / count()"', 'fields=id sum-fields=id']) {
        await assert.rejects(join('polygons.json -join points.json ' + opt), /Unable to calculate a sum/);
      }
    })

    it('sum() is allowed if where= prevents features from being divided', async function() {
      assert.deepEqual(await join('polygons.json -join points.json where="target.name == \'B\'" calc="n = sum(id)"'),
        [{name: 'A', n: 0}, {name: 'B', n: 3}, {name: 'C', n: 0}]);
    })

    it('sum() is allowed if all the points are inside overlapping polygons', async function() {
      var out = await api.applyCommands('-i polygons.json -join points.json calc="n = sum(id)" -o format=json', {
        'polygons.json': {type: 'FeatureCollection', features: [square('A', 0), square('B', 0.5)]},
        'points.json': multipoint(5, [[0.6, 0.5], [0.8, 0.5]])
      });
      assert.deepEqual(JSON.parse(out['polygons.json']), [{name: 'A', n: 5}, {name: 'B', n: 5}]);
    })

    it('sum() can be used when polygons are joined to multipoint features', async function() {
      var out = await api.applyCommands('-i points.json -join polygons.json calc="n = sum(v)" -o format=json', {
        'polygons.json': {type: 'FeatureCollection', features: [square('A', 0), square('B', 2)].map(function(feat, i) {
          feat.properties.v = i + 1;
          return feat;
        })},
        'points.json': multipoint(1, [[0.5, 0.5], [2.5, 0.5]])
      });
      assert.deepEqual(JSON.parse(out['points.json']), [{id: 1, n: 3}]);
    })

    it('interpolate= is an error', async function() {
      await assert.rejects(join('polygons.json -join points.json interpolate=id'), /only applies to polygon-to-polygon joins/);
      await assert.rejects(join('points.json -join polygons.json interpolate=name'), /only applies to polygon-to-polygon joins/);
      await assert.rejects(join('polygons.json -join points.json keys=name,id interpolate=id'), /only applies to polygon-to-polygon joins/);
    })
  })

  describe('joinPointsToPolygons()', function () {
    it('simple point to polygon join', function () {
      var arcs = [[[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]]];
      var target = {
        arcs: new ArcCollection(arcs),
        layers: [{
          geometry_type: 'polygon',
          shapes: [[[0]]]
        }]
      };
      var src = {
        geometry_type: 'point',
        shapes:[[[0.5, 0.5]], [[2, 0]]],
        data: new DataTable([{foo: 'a'}, {foo: 'z'}])
      };
      var opts = {};
      api.internal.joinPointsToPolygons(target.layers[0], target.arcs, src, opts);
      assert.deepEqual(target.layers[0].data.getRecords(), [{foo: 'a'}] )
    })


    it('join several points to polygon', function () {
      var arcs = [[[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]]];
      var target = {
        arcs: new ArcCollection(arcs),
        layers: [{
          geometry_type: 'polygon',
          shapes: [[[0]]]
        }]
      };
      var src = {
        geometry_type: 'point',
        shapes:[[[0.5, 0.5]], [[0.25, 0.75]]],
        data: new DataTable([{count: 1, foo: 'a'}, {count: 3, foo: 'b'}])
      };
      var opts = {calc: "joins = _.count(), total=sum(count)"};
      api.internal.joinPointsToPolygons(target.layers[0], target.arcs, src, opts);
      assert.deepEqual(target.layers[0].data.getRecords(), [{
        total: 4,
        joins: 2,
        // foo: 'a',
        // count: 1
      }] )
    })

    it('simple polygon to point join', function () {
      var arcs = new ArcCollection([[[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]]]);
      var src = {
          geometry_type: 'polygon',
          shapes: [[[0]]],
          data: new DataTable([{foo: 'a'}])
      };
      var target = {
        layers: [{
          geometry_type: 'point',
          shapes:[[[0.5, 0.5]], [[2, 0]]]
        }]
      };
      var opts = {};
      api.internal.joinPolygonsToPoints(target.layers[0], src, arcs, opts);
      assert.deepEqual(target.layers[0].data.getRecords(), [{foo: 'a'}, {foo: null}] )
    })

    it('join polygon to multiple points', function () {
      var arcs = new ArcCollection([[[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]]]);
      var src = {
          geometry_type: 'polygon',
          shapes: [[[0]]],
          data: new DataTable([{foo: 'a'}])
      };
      var target = {
        layers: [{
          geometry_type: 'point',
          shapes:[[[0.5, 0.5]], [[0.25, 0.7]]]
        }]
      };
      var opts = {};
      api.internal.joinPolygonsToPoints(target.layers[0], src, arcs, opts);
      assert.deepEqual(target.layers[0].data.getRecords(), [{foo: 'a'}, {foo: 'a'}] )
    })

  })
});
