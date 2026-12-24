import api from '../mapshaper.js';
import assert from 'assert';

var internal = api.internal;

function square(x, y, size, props) {
  var ring = [[x, y], [x, y + size], [x + size, y + size], [x + size, y], [x, y]];
  return {type: 'Feature', properties: props, geometry: {type: 'Polygon', coordinates: [ring]}};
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

describe('-join bug fixes', function () {
  var targets = [square(0, 0, 4, {id: 1}), square(10, 0, 4, {id: 2}), square(20, 0, 4, {id: 3})];

  it('polygon file is joined correctly to several polygon layers in a dataset', async function () {
    var out = await api.applyCommands('-i a.json b.json combine-files -join c.json target=a,b -o target=a,b', {
      'a.json': fc(targets),
      'b.json': fc(targets),
      'c.json': fc([square(1, 1, 1, {v: 'x'}), square(11, 1, 1, {v: 'y'})])
    });
    var expected = [{id: 1, v: 'x'}, {id: 2, v: 'y'}, {id: 3, v: null}];
    assert.deepEqual(props(out), {a: expected, b: expected});
  });

  it('undo removes the layers created by the unmatched and unjoined flags', async function () {
    var files = {
      'a.json': fc(targets),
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
      for (var opts of ['unmatched', 'unmatched unjoined']) {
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

  it('duplication works with point-method when there are more targets than sources', async function () {
    var out = await api.applyCommands('-i a.json -join b.json point-method duplication -o', {
      'a.json': fc(targets),
      'b.json': fc([square(-1, -1, 30, {v: 'big'}), square(1, 1, 2, {v: 'small'})])
    });
    assert.deepEqual(props(out).a, [{id: 1, v: 'big'}, {id: 2, v: 'big'},
      {id: 3, v: 'big'}, {id: 1, v: 'small'}]);
    assert.deepEqual(corners(parse(out).a), [[0, 0], [10, 0], [20, 0], [0, 0]]);
  });
});
