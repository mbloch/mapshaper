import api from '../mapshaper.js';
import assert from 'assert';
import { captureLogCallsAsync } from './helpers';

var internal = api.internal;

function square(x, y, size, props) {
  var ring = [[x, y], [x, y + size], [x + size, y + size], [x + size, y], [x, y]];
  return {type: 'Feature', properties: props, geometry: {type: 'Polygon', coordinates: [ring]}};
}

function point(x, y, props) {
  return {type: 'Feature', properties: props, geometry: {type: 'Point', coordinates: [x, y]}};
}

// Returns a string, because imported objects can be modified by commands
function fc(features) {
  return JSON.stringify({type: 'FeatureCollection', features: features});
}

function parse(output) {
  return Object.keys(output).reduce(function(memo, name) {
    memo[name.replace('.json', '')] = JSON.parse(output[name]);
    return memo;
  }, {});
}

// Returns properties of features (or records) in each output file
function props(output) {
  var parsed = parse(output);
  Object.keys(parsed).forEach(function(name) {
    var o = parsed[name];
    if (o.type == 'GeometryCollection') o = {features: []}; // empty layer
    parsed[name] = o.features ? o.features.map(function(f) { return f.properties; }) : o;
  });
  return parsed;
}

// first coordinate of each feature
function corners(geojson) {
  return geojson.features.map(function(f) {
    var g = f.geometry;
    return g && (g.type == 'Point' ? g.coordinates : minCorner(g.coordinates[0]));
  });
}

function minCorner(ring) {
  return ring.reduce(function(memo, p) {
    return [Math.min(memo[0], p[0]), Math.min(memo[1], p[1])];
  }, [Infinity, Infinity]);
}

describe('-join output=', function () {
  // adjacent squares
  var a = fc([square(0, 0, 4, {id: 1}), square(4, 0, 4, {id: 2}), square(8, 0, 4, {id: 3})]);
  var csv = 'id,v\n1,x\n3,\n7,far';

  describe('join by key', function () {
    function run(opts, end) {
      return api.applyCommands(`-i a.json -join b.csv keys=id,id ${opts} -o ${end === undefined ? 'target=*' : end}`,
        {'a.json': a, 'b.csv': csv});
    }

    it('output=matched is like an inner join', async function () {
      var out = await run('output=matched');
      assert.deepEqual(props(out), {a: [{id: 1, v: 'x'}, {id: 3, v: ''}]});
      assert.deepEqual(corners(parse(out).a), [[0, 0], [8, 0]]);
    });

    it('output=matched,unmatched splits the target layer', async function () {
      var out = await run('output=matched,unmatched');
      // unmatched features don't have joined fields
      assert.deepEqual(props(out), {a: [{id: 1, v: 'x'}, {id: 3, v: ''}], unmatched: [{id: 2}]});
      assert.deepEqual(corners(parse(out).unmatched), [[4, 0]]);
    });

    it('output=unmatched replaces the target layer', async function () {
      var out = await run('output=unmatched');
      assert.deepEqual(props(out), {unmatched: [{id: 2}]});
      assert.deepEqual(corners(parse(out).unmatched), [[4, 0]]);
    });

    it('output=all,unmatched keeps the target layer', async function () {
      var out = await run('output=all,unmatched');
      assert.deepEqual(props(out), {
        a: [{id: 1, v: 'x'}, {id: 2, v: null}, {id: 3, v: ''}],
        unmatched: [{id: 2}]
      });
    });

    it('output=all is the default', async function () {
      assert.deepEqual(await run('output=all'), await run(''));
    });

    it('output=unjoined from a CSV file is a table', async function () {
      assert.deepEqual(props(await run('output=unjoined', 'target=* format=json')),
        {unjoined: [{id: 7, v: 'far'}]});
    });

    it('matched layer is the target of the next command', async function () {
      assert.deepEqual(Object.keys(props(await run('output=matched,unmatched,unjoined', ''))), ['a']);
      assert.deepEqual(Object.keys(props(await run('output=unjoined,unmatched', 'format=json'))),
        ['unmatched', 'unjoined']);
    });

    it('new layers share topology with the target layer', async function () {
      var out = await run('output=matched,unmatched', 'target=* format=topojson o.json');
      var topology = JSON.parse(out['o.json']);
      assert.deepEqual(Object.keys(topology.objects), ['a', 'unmatched']);
      assert.equal(topology.arcs.length, 6);
    });

    it('features skipped by where= are not matched', async function () {
      var out = await run('output=matched,unmatched where="v == \'x\'"');
      assert.deepEqual(props(out), {a: [{id: 1, v: 'x'}], unmatched: [{id: 2}, {id: 3}]});
    });

    it('works if everything or nothing matches', async function () {
      var out = await run('output=matched,unmatched where="false"');
      assert.deepEqual(props(out), {a: [], unmatched: [{id: 1}, {id: 2}, {id: 3}]});
      out = await run('output=matched,unmatched where="id < 7"', 'target=unmatched');
      assert.deepEqual(props(out), {unmatched: [{id: 2}]});
      out = await api.applyCommands('-i a.json -join a.json keys=id,id output=matched,unmatched -o target=*', {'a.json': a});
      assert.deepEqual(props(out).unmatched, []);
    });

    it('works with duplication', async function () {
      var out = await api.applyCommands('-i a.json -join b.csv keys=id,id duplication output=matched,unmatched -o target=*',
        {'a.json': a, 'b.csv': 'id,v\n1,x\n1,y'});
      assert.deepEqual(props(out), {a: [{id: 1, v: 'x'}, {id: 1, v: 'y'}], unmatched: [{id: 2}, {id: 3}]});
      assert.deepEqual(corners(parse(out).a), [[0, 0], [0, 0]]);
    });

    it('unjoined features keep the coordinate system of the source', async function () {
      var b = fc([square(0, 0, 1, {id: 1}), square(10, 10, 1, {id: 9})]);
      var catalog = new internal.Catalog();
      await internal.runParsedCommands(internal.parseCommands(
        '-i a.json -proj webmercator -i b.json -join b target=a keys=id,id output=all,unjoined')
        .map(function(cmd) {
          if (cmd.name == 'i') cmd.options.input = {'a.json': a, 'b.json': b};
          return cmd;
        }), new internal.Job(catalog));
      var o = catalog.findLayer(function(lyr) { return lyr.name == 'unjoined'; });
      assert.deepEqual(o.layer.data.getRecords(), [{id: 9}]);
      assert(internal.isLatLngCRS(internal.getDatasetCRS(o.dataset)));
      assert.deepEqual(internal.getLayerBounds(o.layer, o.dataset.arcs).toArray(), [10, 10, 11, 11]);
    });
  });

  describe('spatial joins', function () {
    var b = fc([square(1, 1, 1, {v: 'x'}), square(9, 1, 1, {v: 'z'}),
      square(50, 50, 1, {v: 'far'}), square(51, 50, 1, {v: 'far2'})]);
    var expected = {
      a: [{id: 1, v: 'x'}, {id: 3, v: 'z'}],
      unmatched: [{id: 2}],
      unjoined: [{v: 'far'}, {v: 'far2'}]
    };

    ['', 'point-method'].forEach(function(method) {
      [['file', '-i a.json -join b.json'], ['layer', '-i b.json -i a.json -join b'],
        ['layer in the same dataset', '-i b.json a.json combine-files -target a -join b']].forEach(function(arr) {
        it(`polygons to polygons ${method} (source is a ${arr[0]})`, async function () {
          var out = await api.applyCommands(
            `${arr[1]} ${method} output=matched,unmatched,unjoined -o target=a,unmatched,unjoined`,
            {'a.json': a, 'b.json': b});
          assert.deepEqual(props(out), expected);
          var parsed = parse(out);
          assert.deepEqual(corners(parsed.a), [[0, 0], [8, 0]]);
          assert.deepEqual(corners(parsed.unmatched), [[4, 0]]);
          assert.deepEqual(corners(parsed.unjoined), [[50, 50], [51, 50]]);
        });
      });
    });

    it('unjoined polygons from a file have topology', async function () {
      var out = await api.applyCommands('-i a.json -join b.json point-method output=unjoined -o format=topojson o.json',
        {'a.json': a, 'b.json': b});
      var topology = JSON.parse(out['o.json']);
      assert.deepEqual(Object.keys(topology.objects), ['unjoined']);
      assert.equal(topology.arcs.length, 3);
    });

    it('source layer is not changed', async function () {
      var out = await api.applyCommands('-i b.json -i a.json -join b point-method output=matched,unjoined -o target=b',
        {'a.json': a, 'b.json': b});
      assert.deepEqual(props(out).b, [{v: 'x'}, {v: 'z'}, {v: 'far'}, {v: 'far2'}]);
    });

    it('points to points', async function () {
      var out = await api.applyCommands('-i a.json -join b.json max-distance=10km output=matched,unmatched,unjoined -o target=*', {
        'a.json': fc([point(0, 0, {id: 1}), point(5, 5, {id: 2})]),
        'b.json': fc([point(0, 0.01, {v: 'x'}), point(20, 20, {v: 'far'})])
      });
      assert.deepEqual(props(out), {a: [{id: 1, v: 'x'}], unmatched: [{id: 2}], unjoined: [{v: 'far'}]});
      assert.deepEqual(corners(parse(out).unmatched), [[5, 5]]);
      assert.deepEqual(corners(parse(out).unjoined), [[20, 20]]);
    });

    it('several target layers', async function () {
      var a2 = fc([square(20, 0, 4, {id: 4}), square(50, 50, 1, {id: 5})]);
      var catalog = new internal.Catalog();
      await internal.runParsedCommands(internal.parseCommands(
        '-i a.json a2.json combine-files -join b.json target=a,a2 output=matched,unmatched,unjoined')
        .map(function(cmd) {
          cmd.options.input = {'a.json': a, 'a2.json': a2, 'b.json': b};
          return cmd;
        }), new internal.Job(catalog));
      var layers = catalog.getLayers().map(function(o) {
        return [o.layer.name, o.layer.data.getRecords(),
          internal.getLayerBounds(o.layer, o.dataset.arcs).toArray()];
      });
      assert.deepEqual(layers, [
        ['a', [{id: 1, v: 'x'}, {id: 3, v: 'z'}], [0, 0, 12, 4]],
        ['a2', [{id: 5, v: 'far'}], [50, 50, 51, 51]],
        ['unmatched', [{id: 2}], [4, 0, 8, 4]],
        ['unjoined', [{v: 'far'}, {v: 'far2'}], [50, 50, 52, 51]],
        ['unmatched', [{id: 4}], [20, 0, 24, 4]],
        ['unjoined', [{v: 'x'}, {v: 'z'}, {v: 'far2'}], [1, 1, 52, 51]]
      ]);
    });
  });

  it('raster source', async function () {
    var catalog = new internal.Catalog();
    var dataset = internal.importGeoJSON(JSON.parse(fc([square(0, 0, 1, {id: 1}), square(5, 5, 1, {id: 2})])), {});
    dataset.layers[0].name = 'shape';
    dataset.info.crs_string = 'wgs84';
    catalog.addDataset({
      info: {crs_string: 'wgs84'},
      layers: [{
        name: 'raster',
        raster_type: 'grid',
        raster: {
          sourceId: 'raster',
          interpretation: 'continuous',
          grid: {
            width: 2, height: 2, bands: 1, pixelType: 'float32',
            samples: new Float32Array([1, 2, 3, 4]), sampleBands: [0], nodata: null,
            bbox: [0, 0, 2, 2], transform: [1, 0, 0, 0, -1, 2]
          }
        }
      }]
    });
    catalog.addDataset(dataset);
    await internal.runParsedCommands(internal.parseCommands(
      '-join raster target=shape output=matched,unmatched calc="total = sum(band1)"'), new internal.Job(catalog));
    var layers = catalog.getLayers().filter(function(o) { return o.dataset == dataset; });
    assert.deepEqual(layers.map(function(o) { return [o.layer.name, o.layer.data.getRecords()]; }),
      [['shape', [{id: 1, total: 3}]], ['unmatched', [{id: 2, total: 0}]]]);
    assert.deepEqual(internal.getLayerBounds(layers[1].layer, dataset.arcs).toArray(), [5, 5, 6, 6]);
    await assert.rejects(async function() {
      await internal.runParsedCommands(internal.parseCommands(
        '-join raster target=shape output=unjoined calc="total = sum(band1)"'), new internal.Job(catalog));
    }, /not supported when joining a raster/);
  });

  it('invalid options are errors', async function () {
    async function fails(opts, rxp) {
      await assert.rejects(async function() {
        await api.applyCommands(`-i a.json -join b.csv keys=id,id ${opts} -o`, {'a.json': a, 'b.csv': csv});
      }, rxp);
    }
    await fails('output=file.json', /Unknown output= value: "file.json".*all, matched, unmatched, unjoined/);
    await fails('output=all,matched', /not both/);
    await fails('unmatched output=all,unmatched', /unmatched flag can't be combined/);
    await fails('unjoined output=unjoined', /unjoined flag can't be combined/);
  });

  it('message lists the output layers', async function () {
    var capture = await captureLogCallsAsync(function() {
      return api.applyCommands('-i a.json -join b.csv keys=id,id output=matched,unmatched,unjoined -o',
        {'a.json': a, 'b.csv': csv});
    });
    var log = JSON.stringify(capture.log);
    assert(log.includes('a (2 features), unmatched (1 feature), unjoined (1 record)'), log);
    assert(!log.includes('separate layer'), log);
  });

  it('undo removes new layers and restores the target layer', async function () {
    var files = {
      'a.json': a,
      'b.json': fc([square(1, 1, 1, {v: 'x'}), square(50, 50, 1, {v: 'far'})])
    };
    async function run(catalog, str) {
      var commands = internal.parseCommands(str);
      commands.forEach(function(cmd) {
        cmd.options.input = Object.assign({}, files);
      });
      await internal.runParsedCommands(commands, new internal.Job(catalog));
    }
    function getState(catalog) {
      return catalog.getLayers().map(function(o) {
        return [o.layer.name, o.layer.data.getRecords(),
          o.layer.shapes && internal.getLayerBounds(o.layer, o.dataset.arcs).toArray()];
      });
    }
    for (var method of ['', 'point-method']) {
      for (var opts of ['output=matched,unmatched,unjoined', 'output=unmatched', 'output=unjoined']) {
        var catalog = new internal.Catalog();
        await run(catalog, '-i a.json');
        var before = structuredClone(getState(catalog));
        var tx = new internal.UndoTransaction('-join');
        internal.setActiveUndoTransaction(tx);
        try {
          await run(catalog, `-join b.json ${method} ${opts}`);
        } finally {
          internal.clearActiveUndoTransaction(tx);
        }
        assert.notDeepEqual(getState(catalog), before);
        internal.restoreCapturedUnits(internal.filterUnchangedRestoreUnits(tx.getCapturedUnits()));
        assert.deepEqual(getState(catalog), before, opts);
      }
    }
  });
});
