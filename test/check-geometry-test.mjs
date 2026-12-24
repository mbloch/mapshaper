import assert from 'assert';
import api from '../mapshaper.js';
import { findGeometryIssues } from '../src/commands/mapshaper-check-geometry';

var internal = api.internal;

var crossing = lines([[0, 0], [10, 10]], [[0, 10], [10, 0]]);
var separate = lines([[0, 0], [10, 0]], [[0, 5], [10, 5]]);
var touching = lines([[0, 0], [10, 0]], [[5, 0], [5, 5]]); // T-junction
var connected = lines([[0, 0], [5, 0], [10, 0]], [[5, 0], [5, 5]]);

function lines() {
  return {
    type: 'GeometryCollection',
    geometries: Array.from(arguments).map(coords => ({type: 'LineString', coordinates: coords}))
  };
}

function polygons() {
  return {
    type: 'GeometryCollection',
    geometries: Array.from(arguments).map(ring => ({type: 'Polygon', coordinates: [ring]}))
  };
}

function box(x, y, size) {
  return [[x, y], [x, y + size], [x + size, y + size], [x + size, y], [x, y]];
}

async function getPoints(input, cmd) {
  var out = await api.applyCommands('-i a.json ' + (cmd || '') + ' -check-geometry + -o', {'a.json': input});
  assert.deepEqual(Object.keys(out), ['issues.json']);
  return (JSON.parse(out['issues.json']).features || []).map(function(o) {
    assert.equal(o.geometry.type, 'Point');
    assert.equal(o.properties.issue, 'crossings');
    return o.geometry.coordinates;
  }).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

function strict(input, cmd) {
  return api.applyCommands(cmd || '-i a.json -check-geometry strict detect=crossings -o out.json', input);
}

describe('-check-geometry', function () {

  describe('+ option', function() {
    it('creates a point for each intersection', async function() {
      assert.deepEqual(await getPoints(crossing), [[5, 5]]);
      assert.deepEqual(await getPoints(touching), [[5, 0]]);
      assert.deepEqual(await getPoints(polygons(box(0, 0, 4), box(2, 2, 4))), [[2, 4], [4, 2]]);
    })

    it('creates an empty layer if there are no intersections', async function() {
      assert.deepEqual(await getPoints(separate), []);
      assert.deepEqual(await getPoints(connected), []);
      assert.deepEqual(await getPoints(polygons(box(0, 0, 4), box(4, 0, 4))), []);
    })

    it('several segments crossing at one location give one point', async function() {
      var input = lines([[0, 0], [10, 10]], [[0, 10], [10, 0]], [[5, 0], [5, 10]]);
      assert.deepEqual(await getPoints(input), [[5, 5]]);
    })

    it('no intersections are found after -clean', async function() {
      assert.deepEqual(await getPoints(polygons(box(0, 0, 4), box(2, 2, 4)), '-clean'), []);
    })

    it('original layer is retained and name= is applied to the new layer', async function() {
      var out = await api.applyCommands('-i a.json -check-geometry + name=xx -o target=*', {'a.json': crossing});
      assert.deepEqual(Object.keys(out).sort(), ['a.json', 'xx.json']);
      assert.deepEqual(JSON.parse(out['a.json']), crossing);
    })
  })

  it('without +, the target layer is output unchanged', async function() {
    var out = await api.applyCommands('-i a.json -check-geometry -o', {'a.json': crossing});
    assert.deepEqual(Object.keys(out), ['a.json']);
    assert.deepEqual(JSON.parse(out['a.json']), crossing);
  })

  describe('strict option', function() {
    it('stops if there are intersections', async function() {
      await assert.rejects(strict({'a.json': crossing}),
        {name: 'UserError', message: /Found 1 crossing between features in layer "a"/});
    })

    it('continues if there are none', async function() {
      assert('out.json' in await strict({'a.json': separate}));
    })

    it('point layers, tables and empty geometry are not errors', async function() {
      assert('out.json' in await strict({'a.json': {type: 'Point', coordinates: [0, 0]}}));
      assert('out.json' in await strict({'a.json': [{id: 1}]}));
      assert('out.json' in await strict({'a.json': crossing}, "-i a.json -filter false -check-geometry strict detect=crossings -o out.json"));
    })
  })

  describe('only the target layer is checked', function() {
    var input = {'a.json': crossing, 'b.json': separate};
    var start = '-i a.json b.json combine-files -check-geometry strict detect=crossings ';

    it('target= option', async function() {
      await strict(input, start + 'target=b -o');
      await assert.rejects(strict(input, start + 'target=a -o'), /in layer "a"/);
      await assert.rejects(strict(input, start + 'target=* -o'), /in layer "a"/);
    })

    it('intersections between layers are ignored', async function() {
      var input = {'a.json': lines([[0, 0], [10, 10]]), 'b.json': lines([[0, 10], [10, 0]])};
      await strict(input, start + 'target=* -o');
    })
  })

  describe('findGeometryIssues()', function() {
    // rings are used without changing their direction (like Shapefile import)
    var ALL = ['nulls', 'self-intersections', 'crossings', 'spikes', 'winding', 'duplicates'];

    function getIssues(shapes, type, checks) {
      var paths = shapes.flat().filter(Boolean);
      var id = 0;
      var arcs = new internal.ArcCollection(paths);
      var lyr = {
        geometry_type: type || 'polygon',
        shapes: shapes.map(shp => shp && shp.map(() => [id++]))
      };
      var dataset = {layers: [lyr], arcs: arcs, info: {}};
      internal.buildTopology(dataset);
      return findGeometryIssues(lyr, dataset.arcs, checks || ALL);
    }

    function getWindingIds(shapes) {
      return getIssues(shapes, 'polygon', ['winding']).map(o => o.ids[0]);
    }

    function ccw(ring) {
      return ring.concat().reverse();
    }

    it('crossings include the ids of all the affected features', function() {
      assert.deepEqual(getIssues([[[[0, 0], [10, 10]]], null, [[[0, 10], [10, 0]]]], 'polyline', ['crossings']),
        [{type: 'crossings', point: [5, 5], ids: [0, 2]}]);
      assert.deepEqual(getIssues([[[[0, 0], [10, 10]]], [[[0, 10], [10, 0]]], [[[5, 0], [5, 10]]]], 'polyline'),
        [{type: 'crossings', point: [5, 5], ids: [0, 1, 2]}]);
    })

    it('self-intersections and crossings are separate', function() {
      var loop = [[0, 0], [10, 10], [10, 0], [0, 10]];
      var line = [[0, 2], [10, 2.5]];
      assert.deepEqual(getIssues([[loop]], 'polyline'),
        [{type: 'self-intersections', point: [5, 5], ids: [0]}]);
      // two parts of one feature
      assert.deepEqual(getIssues([[[[0, 0], [10, 10]], [[0, 10], [10, 0]]]], 'polyline'),
        [{type: 'self-intersections', point: [5, 5], ids: [0]}]);
      assert.deepEqual(getIssues([[loop], [line]], 'polyline', ['self-intersections']).map(o => o.ids), [[0]]);
      assert.deepEqual(getIssues([[loop], [line]], 'polyline', ['crossings']).map(o => o.ids), [[0, 1], [0, 1], [0, 1]]);
    })

    it('an intersection with a shared boundary can be of both types', function() {
      // the second ring of feature 0 crosses the boundary between 0 and 1
      var shapes = [[box(0, 0, 4), box(3, 1, 2)], [box(4, 0, 4)]];
      var issues = getIssues(shapes, 'polygon', ['self-intersections', 'crossings']);
      issues.sort((a, b) => b.type.localeCompare(a.type) || a.point[1] - b.point[1]);
      assert.deepEqual(issues, [
        {type: 'self-intersections', point: [4, 1], ids: [0]},
        {type: 'self-intersections', point: [4, 3], ids: [0]},
        {type: 'crossings', point: [4, 1], ids: [0, 1]},
        {type: 'crossings', point: [4, 3], ids: [0, 1]}
      ]);
    })

    it('features with no geometry', function() {
      assert.deepEqual(getIssues([null, [box(0, 0, 4)], null]), [
        {type: 'nulls', point: null, ids: [0]},
        {type: 'nulls', point: null, ids: [2]}
      ]);
      assert.equal(getIssues([null, null]).length, 2);
      assert.deepEqual(findGeometryIssues({geometry_type: 'point', shapes: [[[1, 1]], null]}, null, ALL),
        [{type: 'nulls', point: null, ids: [1]}]);
    })

    it('spikes', function() {
      var spike = [[0, 0], [0, 10], [5, 10], [5, 15], [5, 20], [5, 15], [5, 10], [10, 10], [10, 0], [0, 0]];
      assert.deepEqual(getIssues([[box(20, 0, 4)], [spike]]), [{type: 'spikes', point: [5, 20], ids: [1]}]);
      // the ring starts at the end of the spike
      var rotated = spike.slice(4, -1).concat(spike.slice(0, 5));
      assert.deepEqual(getIssues([[rotated]]), [{type: 'spikes', point: [5, 20], ids: [0]}]);
      // the line is not doubled, or the layer does not contain polygons
      var narrow = spike.map((p, i) => i == 5 ? [5.1, 15] : p);
      assert.deepEqual(getIssues([[narrow]]), []);
      assert.deepEqual(getIssues([[spike]], 'polyline'), []);
    })

    it('line connecting two parts of a ring is reported as a spike', function() {
      var ring = [[0, 0], [0, 10], [5, 10], [5, 15], [3, 18], [7, 18], [5, 15], [5, 10], [10, 10], [10, 0], [0, 0]];
      assert.deepEqual(getIssues([[ring]]).map(o => o.type), ['spikes']);
    })

    it('correct winding order', function() {
      assert.deepEqual(getWindingIds([
        [box(0, 0, 20)],
        [box(30, 0, 20), ccw(box(32, 2, 10)), box(34, 4, 4)], // island in a hole
        [box(60, 0, 5), box(70, 0, 5)],
        null
      ]), []);
    })

    it('reversed outer ring', function() {
      assert.deepEqual(getWindingIds([[box(0, 0, 4)], [ccw(box(10, 0, 4))]]), [1]);
      assert.deepEqual(getWindingIds([[box(0, 0, 4), ccw(box(10, 0, 4))]]), [0]);
    })

    it('hole with the same direction as the outer ring', function() {
      assert.deepEqual(getWindingIds([[box(0, 0, 10), box(2, 2, 4)]]), [0]);
    })

    it('part that is inside the bounding box of another part, but not nested', function() {
      var L = [[0, 0], [0, 10], [2, 10], [2, 2], [10, 2], [10, 0], [0, 0]];
      assert.deepEqual(getWindingIds([[L, box(5, 5, 2)]]), []);
      // parts share an edge
      assert.deepEqual(getWindingIds([[
        [[0, 0], [0, 10], [2, 10], [2, 6], [2, 2], [6, 2], [10, 2], [10, 0], [0, 0]],
        [[2, 2], [2, 6], [6, 6], [6, 2], [2, 2]]
      ]]), []);
    })

    it('hole that crosses the outer ring is only reported as self-intersections', function() {
      var issues = getIssues([[box(0, 0, 10), ccw(box(8, 2, 4))]]);
      assert.deepEqual(issues.map(o => o.type), ['self-intersections', 'self-intersections']);
      assert.deepEqual(issues[0].ids, [0]);
    })

    it('identical polygons', function() {
      var b = box(0, 0, 4);
      var rotated = [b[1], b[2], b[3], b[0], b[1]];
      var issues = getIssues([[b], [box(4, 0, 4)], [b], [rotated]]);
      assert.equal(issues.length, 1);
      assert.equal(issues[0].type, 'duplicates');
      assert.deepEqual(issues[0].ids, [0, 2, 3]);
    })

    it('identical polylines, in either direction', function() {
      var a = [[0, 0], [5, 1], [10, 0]];
      var issues = getIssues([[a], [a.concat().reverse()], [[[0, 0], [5, 1]]]], 'polyline');
      assert.deepEqual(issues, [{type: 'duplicates', point: [0, 0], ids: [0, 1]}]);
    })

    it('points with identical coordinates', function() {
      var lyr = {geometry_type: 'point', shapes: [[[1, 1]], null, [[2, 2]], [[1, 1], [3, 3]], [[4, 4], [4, 4]]]};
      assert.deepEqual(findGeometryIssues(lyr, null, ['duplicates']), [
        {type: 'duplicates', point: [1, 1], ids: [0, 3]},
        {type: 'duplicates', point: [4, 4], ids: [4]}
      ]);
    })
  })

  describe('detect= option', function() {
    // a bowtie-shaped line, a line that crosses it and a feature with no geometry
    var input = {
      type: 'FeatureCollection',
      features: [[[0, 0], [10, 10], [10, 0], [0, 10]], [[0, 2], [5, 2]], null].map(function(coords, i) {
        return {
          type: 'Feature',
          properties: {id: i},
          geometry: coords && {type: 'LineString', coordinates: coords}
        };
      })
    };

    async function getIssueNames(opts) {
      var out = await api.applyCommands(`-i a.json -check-geometry + ${opts} -o format=json`, {'a.json': input});
      return JSON.parse(out['issues.json']).map(o => o.issue);
    }

    it('default is all issues', async function() {
      assert.deepEqual(await getIssueNames(''), ['nulls', 'self-intersections', 'crossings']);
    })

    it('selects the issues to look for', async function() {
      assert.deepEqual(await getIssueNames('detect=crossings'), ['crossings']);
      assert.deepEqual(await getIssueNames('detect=crossings,nulls'), ['nulls', 'crossings']);
      assert.deepEqual(await getIssueNames('detect=duplicates'), []);
    })

    it('strict only applies to the selected issues', async function() {
      await strict({'a.json': input}, '-i a.json -check-geometry detect=duplicates strict -o');
      await assert.rejects(strict({'a.json': input}, '-i a.json -check-geometry detect=duplicates,nulls strict -o'),
        {name: 'UserError', message: /Found 1 feature with no geometry in layer "a"$/});
    })

    it('strict requires detect=', async function() {
      await assert.rejects(strict({'a.json': input}, '-i a.json -check-geometry strict -o'),
        {name: 'UserError', message: /strict option requires a list of issues/});
    })

    it('unknown names are errors', async function() {
      await assert.rejects(getIssueNames('detect=nulls,null'),
        {name: 'UserError', message: /Unknown issue: "null"\. Available issues: nulls, self-intersections/});
    })

    it('checks that do not apply to a layer are skipped', async function() {
      await strict({'a.json': input}, '-i a.json -check-geometry detect=winding strict -o');
    })

    it('nulls are detected in a file with only null geometry', async function() {
      var nulls = {type: 'FeatureCollection', features: [input.features[2], input.features[2]]};
      await assert.rejects(strict({'a.json': nulls}, '-i a.json -check-geometry detect=nulls,crossings strict -o'),
        /Found 2 features with no geometry/);
      await strict({'a.json': nulls}, '-i a.json -check-geometry detect=crossings strict -o');
    })

    it('features with null geometry have null geometry in the output layer', async function() {
      var out = await api.applyCommands('-i a.json -check-geometry + detect=nulls -o', {'a.json': input});
      assert.deepEqual(JSON.parse(out['issues.json']).features,
        [{type: 'Feature', geometry: null, properties: {issue: 'nulls', ids: '2'}}]);
    })
  })

  it('spikes in a GeoJSON file are detected, and removed by -clean', async function() {
    var input = {'a.json': polygons([[0, 0], [0, 10], [5, 10], [5, 15], [5, 10], [10, 10], [10, 0], [0, 0]])};
    var check = ' -check-geometry strict detect=spikes -o';
    await assert.rejects(api.applyCommands('-i a.json' + check, input), /Found 1 spike in layer "a"/);
    await api.applyCommands('-i a.json -clean' + check, input);
  })

  it('duplicate points in a CSV file', async function() {
    var csv = 'lat,lng\n1,2\n3,4\n1,2\n';
    var cmd = '-i a.csv -points x=lng y=lat -check-geometry ';
    var out = await api.applyCommands(cmd + '+ -o format=csv', {'a.csv': csv});
    assert.equal(String(out['issues.csv']), 'issue,ids\nduplicates,"0,2"');
    await assert.rejects(api.applyCommands(cmd + 'detect=duplicates strict -o', {'a.csv': csv}),
      /Found 1 group of points with identical coordinates in layer "a"/);
  })

  it('reversed ring in a Shapefile is detected, and fixed by -clean rewind', async function() {
    var dataset = {
      arcs: new internal.ArcCollection([box(0, 0, 4).reverse()]),
      layers: [{name: 'a', geometry_type: 'polygon', shapes: [[[0]]]}],
      info: {}
    };
    var input = {};
    internal.exportFileContent(dataset, {format: 'shapefile'}).forEach(o => input[o.filename] = o.content);
    await assert.rejects(api.applyCommands('-i a.shp -check-geometry strict detect=winding -o', input),
      /Found 1 polygon ring with incorrect winding order in layer "a". Use -clean rewind/);
    await api.applyCommands('-i a.shp -clean rewind -check-geometry strict detect=winding -o', input);
  })
})
