import assert from 'assert';
import api from '../mapshaper.js';

// Lines that go out and back along the same route (issue #573)

var internal = api.internal;
var outAndBack = [[0, 0], [1, 0.1], [2, 1], [3, 0], [2, 1], [1, 0.1], [0, 0]];
var sideTrip = [[0, 5], [5, 5], [5.2, 7], [5, 9], [5.2, 7], [5, 5], [9, 5]];
// a loop at the end of a road
var lollipop = [[0, 0], [2, 0.1], [5, 0], [6, 1], [7, 0], [6, -1], [5, 0], [2, 0.1], [0, 0]];

function line(coordinates) {
  return {type: 'LineString', coordinates};
}

function collection() {
  return {type: 'GeometryCollection', geometries: Array.from(arguments)};
}

async function run(input, cmd, name) {
  var out = await api.applyCommands(`-i a.json ${cmd} -o ${name || 'out.json'}`, {'a.json': input});
  return JSON.parse(Object.values(out)[0]);
}

async function getCoords(coords, cmd) {
  var json = await run(line(coords), cmd);
  assert.equal(json.geometries.length, 1);
  assert.equal(json.geometries[0].type, 'LineString');
  return json.geometries[0].coordinates;
}

describe('Lines that go out and back along the same route', function () {

  it('are not changed by importing and exporting', async function () {
    assert.deepEqual(await getCoords(outAndBack, ''), outAndBack);
    assert.deepEqual(await getCoords(sideTrip, ''), sideTrip);
    assert.deepEqual(await getCoords(lollipop, ''), lollipop);
  });

  it('are preserved in TopoJSON', async function () {
    var topology = await run(collection(line(outAndBack), line(sideTrip)), '', 'out.topojson no-quantization');
    var out = await api.applyCommands('-i a.json -o b.json format=geojson', {'a.json': topology});
    assert.deepEqual(JSON.parse(out['b.json']), collection(line(outAndBack), line(sideTrip)));
  });

  ['', 'dp', 'visvalingam'].forEach(function(method) {
    it('-simplify retains the start, the end and the turning point ' + method, async function () {
      var cmd = `-simplify 1% planar ${method}`;
      assert.deepEqual(await getCoords(outAndBack, cmd), [[0, 0], [3, 0], [0, 0]]);
      assert.deepEqual(await getCoords(sideTrip, cmd), [[0, 5], [5, 5], [5, 9], [5, 5], [9, 5]]);
      var coords = await getCoords(lollipop, cmd);
      assert.deepEqual([coords[0], coords.at(-1)], [[0, 0], [0, 0]]);
    });
  });

  it('-clean removes one side of the line, and removes spikes from other lines', async function () {
    assert.deepEqual(await getCoords(outAndBack, '-clean'), outAndBack.slice(0, 4));
    assert.deepEqual(await getCoords(sideTrip, '-clean'), [[0, 5], [5, 5], [9, 5]]);
  });

  it('-clean retains a side trip that ends at another line', async function () {
    var json = await run(collection(line(sideTrip), line([[0, 9], [5, 9], [9, 9]])), '-clean');
    assert(json.geometries[0].coordinates.flat().some(p => p[0] == 5 && p[1] == 9));
  });

  it('polygon spikes do not affect topology', function () {
    var ring = [[0, 0], [0, 10], [5, 10], [5, 20], [5, 10], [10, 10], [10, 0], [0, 0]];
    var dataset = internal.importGeoJSON({type: 'Polygon', coordinates: [ring]}, {});
    internal.buildTopology(dataset);
    assert.equal(dataset.arcs.size(), 2);
  });
});

describe('Closed lines that follow polygon boundaries', function () {
  // two adjacent polygons; both rings start in the middle of an outer edge
  var a = [[0.1, 5], [0, 10], [10, 10], [10, 0], [0, 0], [0.1, 5]];
  var b = [[19.9, 5], [20, 0], [10, 0], [10, 10], [20, 10], [19.9, 5]];
  var polygons = collection.apply(null, [a, b].map(ring => ({type: 'Polygon', coordinates: [ring]})));
  var lines = collection(line(a), line(b));

  function getArcs(layers) {
    var dataset = internal.mergeDatasets(layers.map(o => internal.importGeoJSON(o, {})));
    internal.buildTopology(dataset);
    return dataset.arcs.toArray();
  }

  it('have the same topology as polygons', function () {
    var arcs = getArcs([polygons]);
    assert.equal(arcs.length, 3);
    assert.deepEqual(getArcs([lines]), arcs);
    assert.deepEqual(getArcs([polygons, lines]), arcs);
  });

  it('the start of a line can be removed by simplification', async function () {
    var json = await run(lines, '-simplify interval=1 planar dp');
    assert(!json.geometries.some(o => o.coordinates.some(p => p[1] == 5)));
  });
});
