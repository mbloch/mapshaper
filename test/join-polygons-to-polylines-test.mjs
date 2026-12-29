import api from '../mapshaper.js';
import assert from 'assert';


describe('Polygons to polylines spatial joins', function () {

  var lines = {
    type: 'GeometryCollection',
    geometries: [{
      type: 'LineString',
      coordinates: [[0, 0], [1, 1], [2, 2]]
    }, {
      type: 'LineString',
      coordinates: [[3, 3], [4, 4]]
    }]
  }

  var polygon = {
    type: 'Polygon',
    coordinates: [[[0, 0], [0, 3], [3, 3], [3, 0], [0, 0]]]
  };

  it ('polyline to polygon', function(done) {
    var cmd = '-i targ.json -join point-method src.json calc="n = count()" -o';
    api.applyCommands(cmd, {'targ.json': polygon, 'src.json': lines}, function(err, out) {
      var json = JSON.parse(out['targ.json']);
      var expect = {n: 1};
      assert.deepEqual(json.features[0].properties, expect)
      done();
    })
  });

  it ('polygon to polyline', function(done) {
    var cmd = '-i targ.json -join point-method src.json calc="n = count()" -o';
    api.applyCommands(cmd, {'targ.json': lines, 'src.json': polygon}, function(err, out) {
      var json = JSON.parse(out['targ.json']);
      assert.deepEqual(json.features[0].properties, {n: 1})
      assert.deepEqual(json.features[1].properties, {n: 0})
      done();
    })
  });

  describe('joining by overlap', function () {
    var internal = api.internal;

    function fc(geometries) {
      return {
        type: 'FeatureCollection',
        features: Object.keys(geometries).map(function(id) {
          return {type: 'Feature', properties: {id: id}, geometry: geometries[id]};
        })
      };
    }

    function line(...coordinates) {
      return {type: 'LineString', coordinates};
    }

    function squareRing(x, y, size) {
      return [[x, y], [x, y + size], [x + size, y + size], [x + size, y], [x, y]];
    }

    // two adjacent squares, one with a hole, and a detached square
    var polygons = {
      a: {type: 'Polygon', coordinates: [squareRing(10, 10, 10), squareRing(13, 13, 4).reverse()]},
      b: {type: 'Polygon', coordinates: [squareRing(20, 10, 10)]},
      c: {type: 'Polygon', coordinates: [squareRing(100, 50, 5)]}
    };
    var lines = {
      crossesBoth: line([5, 12], [35, 12.5]), // no vertices inside the polygons
      insideA: line([11, 11], [12, 19]),
      inHole: line([14, 14], [16, 16]),
      onSharedEdge: line([20, 10], [20, 20]),
      touchesA: line([5, 15], [10, 15]),
      touchesCorner: line([5, 25], [10, 20]),
      outside: line([40, 40], [50, 50]),
      // the longest part is outside
      multipart: {type: 'MultiLineString', coordinates: [[[40, 0], [90, 0]], [[25, 15], [26, 15]]]}
    };
    var polygonsByLine = {
      crossesBoth: ['a', 'b'],
      insideA: ['a'],
      inHole: null,
      onSharedEdge: ['a', 'b'],
      touchesA: null,
      touchesCorner: null,
      outside: null,
      multipart: ['b']
    };
    var linesByPolygon = {
      a: ['crossesBoth', 'insideA', 'onSharedEdge'],
      b: ['crossesBoth', 'onSharedEdge', 'multipart'],
      c: null
    };

    function getIds(json) {
      return Object.fromEntries(json.features.map(function(feat) {
        return [feat.properties.id, feat.properties.ids];
      }));
    }

    function getGeometry(json) {
      return Object.fromEntries(json.features.map(function(feat) {
        return [feat.properties.id, feat.geometry];
      }));
    }

    [['file', '-i t.json -join s.json'], ['layer', '-i s.json -i t.json -join s'],
      ['layer in the same dataset', '-i s.json t.json combine-files -target t -join s']].forEach(function(arr) {
      it(`source is a ${arr[0]}`, async function() {
        var cmd = arr[1] + ' calc="ids = collect(id)" -o gj2008 target=t';
        var out = await api.applyCommands(cmd, {'t.json': fc(lines), 's.json': fc(polygons)});
        assert.deepEqual(getIds(JSON.parse(out['t.json'])), polygonsByLine);
        out = await api.applyCommands(cmd, {'t.json': fc(polygons), 's.json': fc(lines)});
        assert.deepEqual(getIds(JSON.parse(out['t.json'])), linesByPolygon);
      })
    })

    it('vertices are not added to the target or source layer', async function() {
      var out = await api.applyCommands('-i s.json -i t.json -join s fields= -o gj2008 target=*',
        {'t.json': fc(lines), 's.json': fc(polygons)});
      assert.deepEqual(getGeometry(JSON.parse(out['t.json'])), lines);
      var expected = await api.applyCommands('-i s.json -o gj2008', {'s.json': fc(polygons)});
      assert.deepEqual(JSON.parse(out['s.json']), JSON.parse(expected['s.json']));
    })

    it('issue #224 output=matched selects overlapping features', async function() {
      function getFiles() { return {'lines.json': fc(lines), 'polygons.json': fc(polygons)}; }
      var out = await api.applyCommands('-i lines.json -join polygons.json fields= output=matched -o', getFiles());
      var json = JSON.parse(out['lines.json']);
      assert.deepEqual(json.features.map(o => o.properties),
        [{id: 'crossesBoth'}, {id: 'insideA'}, {id: 'onSharedEdge'}, {id: 'multipart'}]);
      out = await api.applyCommands('-i polygons.json -join lines.json fields= output=matched,unjoined -o target=*', getFiles());
      assert.deepEqual(JSON.parse(out['polygons.json']).features.map(o => o.properties), [{id: 'a'}, {id: 'b'}]);
      assert.deepEqual(JSON.parse(out['unjoined.json']).features.map(o => o.properties.id),
        ['inHole', 'touchesA', 'touchesCorner', 'outside']);
    })

    it('duplication option', async function() {
      var out = await api.applyCommands('-i t.json -join s.json prefix=p_ duplication -o',
        {'t.json': fc({crossesBoth: lines.crossesBoth}), 's.json': fc(polygons)});
      assert.deepEqual(JSON.parse(out['t.json']).features.map(o => o.properties),
        [{id: 'crossesBoth', p_id: 'a'}, {id: 'crossesBoth', p_id: 'b'}]);
    })

    it('null geometry', async function() {
      var out = await api.applyCommands('-i t.json -join s.json calc="ids = collect(id)" -o',
        {'t.json': fc({empty: null, insideA: lines.insideA}), 's.json': fc({none: null, a: polygons.a})});
      assert.deepEqual(getIds(JSON.parse(out['t.json'])), {empty: null, insideA: ['a']});
    })

    it('simplification is applied, but is not made permanent', async function() {
      var target = internal.importGeoJSON(fc({detour: line([0, 0], [5, 8], [10, 0])}), {});
      var source = internal.importGeoJSON(fc({a: {type: 'Polygon', coordinates: [squareRing(4, 5, 2)]}}), {});
      async function join() {
        await api.cmd.join(target.layers[0], target,
          {layer: source.layers[0], dataset: source}, {calc: 'n = count()'});
        return target.layers[0].data.getRecords()[0].n;
      }
      assert.equal(await join(), 1);
      target.arcs.setThresholds([[Infinity, 1, Infinity]]).setRetainedInterval(2);
      assert.equal(await join(), 0);
      assert.equal(target.arcs.getRetainedInterval(), 2);
      assert.equal(target.arcs.getVertexData().xx.length, 3);
    })

    it('undo restores the target layer', async function() {
      var target = internal.importGeoJSON(fc(lines), {});
      var source = internal.importGeoJSON(fc(polygons), {});
      var before = structuredClone([target.layers[0].data.getRecords(), target.layers[0].shapes, target.arcs.toArray()]);
      var tx = new internal.UndoTransaction('-join');
      internal.setActiveUndoTransaction(tx);
      try {
        await api.cmd.join(target.layers[0], target,
          {layer: source.layers[0], dataset: source}, {calc: 'n = count()'});
      } finally {
        internal.clearActiveUndoTransaction(tx);
      }
      assert.equal(target.layers[0].data.getRecords()[0].n, 2);
      internal.restoreCapturedUnits(internal.filterUnchangedRestoreUnits(tx.getCapturedUnits()));
      assert.deepEqual([target.layers[0].data.getRecords(), target.layers[0].shapes, target.arcs.toArray()], before);
    })

    it('sum() is an error if a line is divided between polygons', async function() {
      function join(lineIds, opts, polys) {
        var source = Object.fromEntries(lineIds.map(function(id) { return [id, lines[id]]; }));
        return api.applyCommands(`-i t.json -join s.json ${opts} -o format=json`,
          {'t.json': fc(polys || polygons), 's.json': fc(source)});
      }
      await assert.rejects(join(['crossesBoth'], 'calc="n = sum(1)"'), /Unable to calculate a sum/);
      await assert.rejects(join(['onSharedEdge'], 'calc="n = sum(1)"'), /Unable to calculate a sum/);
      var out = await join(['insideA'], 'calc="n = sum(1)"');
      assert.deepEqual(JSON.parse(out['t.json']).map(function(d) { return d.n; }), [1, 0, 0]);
      // point-method only uses the midpoint of the line
      out = await api.applyCommands('-i t.json -join s.json point-method calc="n = sum(1)" -o format=json',
        {'t.json': fc(polygons), 's.json': fc({x: {type: 'LineString', coordinates: [[12, 12], [24, 12]]}})});
      assert.deepEqual(JSON.parse(out['t.json']).map(function(d) { return d.n; }), [1, 0, 0]);
      // the line is inside both of these polygons
      out = await join(['insideA'], 'calc="n = sum(1)"', {
        a: {type: 'Polygon', coordinates: [squareRing(10, 10, 10)]},
        b: {type: 'Polygon', coordinates: [squareRing(5, 5, 20)]}
      });
      assert.deepEqual(JSON.parse(out['t.json']).map(function(d) { return d.n; }), [1, 1]);
    })

    it('point-method skips parts of a line that have collapsed', async function() {
      var loop = [[25, 15], [25.1, 15], [25.1, 15.1], [25, 15.1], [25, 15]];
      function getFiles(parts) {
        return {'polygons.json': fc(polygons), 'lines.json': fc({x: {type: 'MultiLineString', coordinates: parts}})};
      }
      async function join(parts) {
        var out = await api.applyCommands('-i lines.json -simplify 0% -join polygons.json point-method ' +
          'calc="ids = collect(id)" -o format=json', getFiles(parts));
        return JSON.parse(out['lines.json'])[0].ids;
      }
      var line = [[11, 11], [11.5, 14], [12, 19]];
      assert.deepEqual(await join([line, loop]), ['a']);
      assert.deepEqual(await join([loop, line]), ['a']);
      assert.deepEqual(await join([loop]), null);
    })

    it('polygon-to-polygon options are errors', async function() {
      for (var opt of ['largest-overlap', 'min-overlap-pct=10%', 'min-overlap-area=1km2', 'interpolate=id']) {
        await assert.rejects(api.applyCommands(`-i t.json -join s.json ${opt} -o`,
          {'t.json': fc(lines), 's.json': fc(polygons)}), /only applies to polygon-to-polygon joins/);
      }
    })
  })
})
