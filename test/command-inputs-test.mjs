import api from '../mapshaper.js';
import assert from 'assert';

// Run many commands on layers with missing geometry, missing data or no features.
// Commands may stop with an error message, but internal errors are bugs.

var GEOMETRY = {
  polygon: (x, y) => ({type: 'Polygon', coordinates: [[[x, y], [x, y + 2], [x + 2, y + 2], [x + 2, y], [x, y]]]}),
  polyline: (x, y) => ({type: 'LineString', coordinates: [[x, y], [x + 2, y + 1], [x + 3, y + 3]]}),
  point: (x, y) => ({type: 'Point', coordinates: [x, y]}),
  multipoint: (x, y) => ({type: 'MultiPoint', coordinates: [[x, y], [x + 1, y + 1.5]]})
};

// Commands whose output for one feature doesn't depend on a feature without geometry
var COMMANDS = `
affine shift=1,1
buffer radius="r+'km'"
clean
clip bbox=1,1,7,7
clip c.json
dissolve g calc="n=sum(n)"
dissolve g multipart
divide l.json
drop fields=n
each "k=1"
erase bbox=1,1,7,7
erase c.json
explode
filter "n>2"
filter-fields id,n
filter-islands min-vertices=5
filter-slivers min-area=1km2
fuzzy-join p.json field=z
proj webmercator -grid interval=200km
inlay c.json
innerlines
join t.csv keys=id,k
join c.json
join c.json largest-overlap
join p.json
join p.json calc="q=sum(m)"
lines
lines g
lines segments
mosaic
proj webmercator -point-to-grid interval=200000
proj webmercator -point-to-grid interval=200000 calc="q=sum(n)"
points
points inner
points vertices
polygons
proj webmercator
simplify 50%
snap interval=0.01
sort n
split-on-grid 3,3
style r=n
symbols type=star radius=r
uniq g`.trim().split('\n');

var NULL_FEATURE = feature(null, {id: 99, g: 'zz', n: 7, r: 5});

var FILES = {
  'c.json': JSON.stringify(collection([[0.5, 0.5], [5, 5]].map((p, i) => feature(GEOMETRY.polygon(p[0], p[1]), {z: i, m: 10})))),
  'l.json': JSON.stringify(collection([feature(GEOMETRY.polyline(0, 0.5), {z: 1})])),
  'p.json': JSON.stringify(collection([
    feature(GEOMETRY.point(1, 1.2), {z: 1, m: 10}), feature(GEOMETRY.point(6.5, 7), {z: 2, m: 20})
  ])),
  't.csv': 'k,z\n0,A\n1,B\n3,\n'
};

function feature(geometry, properties) {
  return {type: 'Feature', properties: properties, geometry: geometry};
}

function collection(features) {
  return {type: 'FeatureCollection', features: features};
}

function getFeatures(type) {
  return [[0, 0], [2, 0], [1, 1], [6, 6], [9, 2]].map(function(p, i) {
    return feature(GEOMETRY[type](p[0], p[1]), {id: i, g: 'aabbc'[i], n: i + 1, r: 5 * i + 5});
  });
}

function getInputs(type) {
  var features = getFeatures(type);
  return {
    'null geometry': collection([NULL_FEATURE].concat(features)),
    'all null geometry': collection([NULL_FEATURE, NULL_FEATURE]),
    'no features': collection([]),
    'no data': {type: 'GeometryCollection', geometries: features.map(feat => feat.geometry)},
    'missing values': collection(features.map((feat, i) => i == 1 ?
      feature(feat.geometry, {id: null, g: null, n: null, r: null}) : feat))
  };
}

// Returns an array of strings, or null if the command stopped with an error message
async function run(input, cmd, target) {
  var str = `-i a.json name=A ${cmd} -o out.json ${target || ''} format=geojson geojson-type=FeatureCollection`;
  try {
    var output = await api.applyCommands(str, Object.assign({'a.json': JSON.stringify(input)}, FILES));
    return Object.values(output).flatMap(buf => JSON.parse(buf).features.map(feat => JSON.stringify(feat)));
  } catch(e) {
    if (e.name != 'UserError' || /invalid output|undefined|not a function/.test(e.message)) {
      throw Error(`Internal error: ${cmd}: ${e.message}`);
    }
    return null;
  }
}

describe('commands with missing geometry and data', function () {
  Object.keys(GEOMETRY).forEach(function(type) {
    it(type + ' layers: no internal errors, and + does not change the original layer', async function() {
      this.timeout(30000);
      var inputs = getInputs(type);
      for (var name in inputs) {
        var original = await run(inputs[name], '');
        for (var cmd of COMMANDS) {
          await run(inputs[name], '-' + cmd);
          var after = await run(inputs[name], `-${cmd} + name=B`, 'target=A');
          // Some commands add vertices to the original layer, so only the data is compared
          if (after) assert.deepEqual(after.map(getData), original.map(getData), `${cmd} + (${name})`);
        }
      }
    });

    it(type + ' layers: a feature without geometry does not affect other features', async function() {
      this.timeout(30000);
      var features = getFeatures(type);
      for (var cmd of COMMANDS) {
        var expected = await run(collection(features), '-' + cmd);
        var output = await run(collection([NULL_FEATURE].concat(features)), '-' + cmd);
        if (!expected) continue;
        var missing = expected.filter(str => !output?.includes(str));
        assert.deepEqual(missing, [], cmd);
      }
    });
  });

  it('every command in the list runs on some type of layer', async function() {
    var failed = [];
    for (var cmd of COMMANDS) {
      var results = [];
      for (var type in GEOMETRY) results.push(await run(collection(getFeatures(type)), '-' + cmd));
      if (!results.some(Boolean)) failed.push(cmd);
    }
    assert.deepEqual(failed, []);
  });
});

function getData(str) {
  return JSON.parse(str).properties;
}
