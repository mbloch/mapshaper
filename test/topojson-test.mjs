
import api from '../mapshaper.js';
import assert from 'assert';
import { fixPath } from './helpers';
import { getDecoder } from '../src/topojson/topojson-import';
import { calcExportBounds, getGridQuantizer } from '../src/topojson/topojson-export';
var TopoJSON = api.internal.topojson,
  ArcCollection = api.internal.ArcCollection,
  Utils = api.utils;

function deepCopy(obj) {
  return JSON.parse(JSON.stringify(obj));
}

describe('topojson-export.js and topojson-import.js', function () {

  describe('calcExportBounds()', function () {
    it('default uses 0.02 of avg. segment', function () {
      var arcs = new api.internal.ArcCollection([[[0, 0], [2, 1]], [[0, 1], [2, 0]]]);
      var bounds = new api.internal.Bounds(0, 0, 2, 1);
      var bounds2 = calcExportBounds(bounds, arcs, {});
      assert.deepEqual(bounds2.toArray(), [0, 0, 50, 50]);
    })

    it('user-defined precision', function () {
      var arcs = new api.internal.ArcCollection([[[0, 0], [2, 1]]]);
      var bounds = new api.internal.Bounds(0, 0, 2, 1);
      var bounds2 = calcExportBounds(bounds, arcs, {topojson_precision: 0.1});
      assert.deepEqual(bounds2.toArray(), [0, 0, 10, 10]);
    })

    it('quantization option', function () {
      var arcs = new api.internal.ArcCollection([[[0, 0], [2, 1]]]);
      var bounds = new api.internal.Bounds(0, 0, 2, 1);
      var bounds2 = calcExportBounds(bounds, arcs, {quantization: 1000});
      assert.deepEqual(bounds2.toArray(), [0, 0, 999, 999]);
    })

  })

  describe('reusing the quantization grid of a TopoJSON input file (issue #654)', function () {
    // two squares and a triangle; the scale is different in x and y
    var transform = {scale: [0.036003600360036005, 0.016927109510951093], translate: [-180, -85.609038]};
    var input = {
      type: 'Topology',
      transform: transform,
      arcs: [
        [[6000, 7000], [0, 500], [500, 3], [0, -503], [-500, 0]],
        [[7000, 7000], [0, 500], [250, 1], [250, -1], [0, -500], [-500, 0]],
        [[100, 90], [40, 70], [33, -61], [-73, -9]]
      ],
      objects: {
        shapes: {
          type: 'GeometryCollection',
          geometries: [
            {type: 'Polygon', arcs: [[0]], properties: {id: 'a'}},
            {type: 'Polygon', arcs: [[1]], properties: {id: 'b'}},
            {type: 'Polygon', arcs: [[2]], properties: {id: 'c'}}
          ]
        }
      }
    };

    async function run(cmd, opts) {
      var out = await api.applyCommands(`-i in.json ${cmd} -o out.json format=topojson ${opts || ''}`,
        {'in.json': deepCopy(input)});
      return JSON.parse(out['out.json']);
    }

    it('unedited file keeps its transform and coordinates', async function() {
      var output = await run('');
      assert.deepEqual(output.transform, transform);
      assert.deepEqual(output.arcs, input.arcs);
    })

    it('grid is reused after removing features', async function() {
      var output = await run(`-filter "id == 'b'"`);
      assert.deepEqual(output.transform, transform);
      assert.deepEqual(output.arcs, [input.arcs[1]]);
    })

    it('grid is reused after adding a few vertices', async function() {
      var rect = (await run('-rectangle + name=r bbox=0,0,1,1 -target shapes', 'target=shapes'));
      assert.deepEqual(rect.transform, transform);
      var clipped = await run('-clip bbox=-180,-90,79.99,90');
      assert.notDeepEqual(clipped.transform, transform); // too many of these vertices are new
    })

    it('grid is not reused if coordinates are transformed', async function() {
      assert.notDeepEqual((await run('-affine shift=0.01,0')).transform, transform);
      assert.notDeepEqual((await run('-proj robin')).transform, transform);
      assert.notDeepEqual((await run('', 'width=500')).transform, transform);
    })

    it('quantization options override the original grid', async function() {
      assert.notDeepEqual((await run('', 'quantization=1000')).transform, transform);
      assert.notDeepEqual((await run('', 'topojson-precision=0.01')).transform, transform);
      assert.deepEqual((await run('', 'precision=0.1')).transform.scale, [0.1, 0.1]);
      assert.equal((await run('', 'no-quantization')).transform, undefined);
    })

    it('input without quantization gets the default grid', async function() {
      var file = await run('', 'no-quantization');
      var out = await api.applyCommands('-i in.json -o out.json format=topojson', {'in.json': file});
      var output = JSON.parse(out['out.json']);
      assert(!!output.transform);
      assert.notDeepEqual(output.transform, transform);
    })
  })

  describe('-o precision= option with quantized output', function () {
    function decodeArc(topology, i) {
      var scale = topology.transform.scale,
          translate = topology.transform.translate,
          x = 0, y = 0;
      return topology.arcs[i].map(function(p) {
        x += p[0];
        y += p[1];
        return [x * scale[0] + translate[0], y * scale[1] + translate[1]];
      });
    }

    function isMultiple(n, precision) {
      var k = n / precision;
      return Math.abs(k - Math.round(k)) < 1e-9;
    }

    it('getGridQuantizer() anchors the grid at the origin', function () {
      var bounds = new api.internal.Bounds(1.23, -4.56, 3, 2);
      var q = getGridQuantizer(bounds, 0.1);
      assert.deepEqual(q.scale, [0.1, 0.1]);
      assert.deepEqual(q.translate, [1.2, -4.6]);
      assert.deepEqual(q.quantize(1.23, -4.56), [0, 0]);
      assert.deepEqual(q.quantize(2.06, 1.94), [9, 65]);
    })

    it('getGridQuantizer() handles precision greater than 1', function () {
      var bounds = new api.internal.Bounds(-2390182.4, -1336802.8, 0, 0);
      var q = getGridQuantizer(bounds, 2.5);
      assert.deepEqual(q.scale, [2.5, 2.5]);
      assert.deepEqual(q.translate, [-2390182.5, -1336802.5]);
      assert.deepEqual(q.quantize(-2390182.4, -1336802.8), [0, 0]);
      assert.deepEqual(q.quantize(-2390170, -1336790), [5, 5]);
    })

    it('transform uses the precision as the grid unit', async function () {
      var input = {type: 'LineString', coordinates: [[1003.7, 2001.2], [1050.1, 2090.9], [1101.3, 2003.3]]};
      var out = await api.applyCommands('-i line.json -o out.json format=topojson precision=10', {'line.json': input});
      var topology = JSON.parse(out['out.json']);
      assert.deepEqual(topology.transform, {scale: [10, 10], translate: [1000, 2000]});
      assert.deepEqual(decodeArc(topology, 0), [[1000, 2000], [1050, 2090], [1100, 2000]]);
    })

    it('adjacent tiles share a grid', async function () {
      var input = {type: 'LineString', coordinates: [[0.13, 0.27], [7.31, 3.44], [13.77, 6.01], [19.9, 2.2]]};
      var cmd = '-i line.json -clip bbox=0,0,10,10 -o left.json format=topojson precision=0.25 ' +
        '-i line.json -clip bbox=10,0,20,10 -o right.json format=topojson precision=0.25';
      var out = await api.applyCommands(cmd, {'line.json': input});
      var left = JSON.parse(out['left.json']);
      var right = JSON.parse(out['right.json']);
      assert.notDeepEqual(left.transform.translate, right.transform.translate);
      [left, right].forEach(function(topology) {
        assert.deepEqual(topology.transform.scale, [0.25, 0.25]);
        assert(isMultiple(topology.transform.translate[0], 0.25));
        assert(isMultiple(topology.transform.translate[1], 0.25));
      });
      var leftArc = decodeArc(left, 0);
      var rightArc = decodeArc(right, 0);
      var leftEnd = leftArc[leftArc.length - 1];
      var rightStart = rightArc[0];
      assert.deepEqual(leftEnd, rightStart);
      assert.equal(leftEnd[0], 10);
    })

    it('points get identical coordinates in files that share a grid (issue #124)', function () {
      [0.0001, 0.001, 0.01, 0.1, 0.25, 1, 2.5, 100].forEach(function(precision) {
        var bounds = [-179.123, -12.3, 4.56].map(x => new api.internal.Bounds(x, x / 2, 180, 90));
        var quantizers = bounds.map(b => getGridQuantizer(b, precision));
        for (var x = 5; x < 180; x += 1.2345) {
          var decoded = quantizers.map(function(o) {
            return getDecoder(o.scale[0], o.translate[0])(o.quantize(x, 0)[0]);
          });
          assert.strictEqual(decoded[0], decoded[1]);
          assert.strictEqual(decoded[0], decoded[2]);
          assert(Math.abs(decoded[0] - x) <= precision / 2 + 1e-9);
        }
      });
    })

    it('getDecoder() applies the transform if the grid is not anchored at the origin', function() {
      assert.equal(getDecoder(0.036, -180)(100), 100 * 0.036 - 180);
      assert.equal(getDecoder(0.01, 0.005)(3), 3 * 0.01 + 0.005);
      assert.equal(getDecoder(2, 1)(3), 7);
      assert.equal(getDecoder(-0.5, 10)(3), 8.5);
    })

    it('combine-files identifies boundaries shared by several TopoJSON files (issue #124)', async function() {
      // two squares with a shared edge that has a vertex at (10.1, 5.3)
      var a = {type: 'Polygon', coordinates: [[[0.3, 0.1], [0.3, 10.1], [10.1, 10.1], [10.1, 5.3], [10.1, 0.1], [0.3, 0.1]]]};
      var b = {type: 'Polygon', coordinates: [[[10.1, 0.1], [10.1, 5.3], [10.1, 10.1], [20.7, 10.1], [20.7, 0.1], [10.1, 0.1]]]};
      for (var opt of ['precision=0.1', 'no-quantization']) {
        var files = await api.applyCommands(`-i a.json -o format=topojson ${opt} -i b.json -o format=topojson ${opt}`,
          {'a.json': a, 'b.json': b});
        var out = await api.applyCommands('-i a.json b.json combine-files -merge-layers target=* -innerlines -o out.json format=geojson', files);
        assert.deepEqual(JSON.parse(out['out.json']).geometries[0].coordinates, [[10.1, 10.1], [10.1, 5.3], [10.1, 0.1]]);
      }
    })

    it('decoded coordinates match no-quantization output', async function () {
      var input = {type: 'LineString', coordinates: [[-12.345, 67.891], [-11.111, 66.666], [-9.876, 68.123]]};
      var cmd = '-i line.json -o a.json format=topojson precision=0.01 ' +
        '-o b.json format=topojson precision=0.01 no-quantization';
      var out = await api.applyCommands(cmd, {'line.json': input});
      var a = JSON.parse(out['a.json']);
      var b = JSON.parse(out['b.json']);
      decodeArc(a, 0).forEach(function(p, i) {
        assert(Math.abs(p[0] - b.arcs[0][i][0]) < 1e-9);
        assert(Math.abs(p[1] - b.arcs[0][i][1]) < 1e-9);
      });
    })

    it('point layers are quantized', async function () {
      var input = {type: 'MultiPoint', coordinates: [[3.14, 2.71], [1.41, 1.73]]};
      var out = await api.applyCommands('-i points.json -o out.json format=topojson precision=0.5', {'points.json': input});
      var topology = JSON.parse(out['out.json']);
      assert.deepEqual(topology.transform, {scale: [0.5, 0.5], translate: [1.5, 1.5]});
      assert.deepEqual(topology.objects.points.geometries[0].coordinates, [[3, 2], [0, 0]]);
    })

    it('quantization= takes precedence over precision=', async function () {
      var input = {type: 'LineString', coordinates: [[0, 0], [2, 1]]};
      var out = await api.applyCommands('-i line.json -o out.json format=topojson precision=0.5 quantization=1000', {'line.json': input});
      var topology = JSON.parse(out['out.json']);
      assert.notDeepEqual(topology.transform.scale, [0.5, 0.5]);
    })
  })

  // NO LONGER PRESERVING non-standard crs property
  // it('preserve top-level crs', function(done) {
  //   var crs = {
  //     "type": "name",
  //     "properties": {"name": "urn:ogc:def:crs:OGC:1.3:CRS84"}
  //   };
  //   var input = {
  //     crs: crs,
  //     type: 'Topology',
  //     objects: {
  //       point: {
  //         type: 'Point',
  //         coordinates: [0, 0]
  //       }
  //     }
  //   };
  //   api.applyCommands('', input, function(err, data) {
  //     var output = JSON.parse(data);
  //     assert.deepEqual(output.crs, crs);
  //     done();
  //   })
  // });

  describe('exportProperties', function () {
    it('use id_field option', function () {
      var geometries = [{type: null}, {type: null}],
          records = [{idx: 0}, {idx: 1}],
          table = new api.internal.DataTable(records);

      TopoJSON.exportProperties(geometries, table, {id_field:'idx'});
      assert.deepEqual(geometries, [{
        type: null,
        properties: {idx: 0},
        id: 0
      }, {
        type: null,
        properties: {idx: 1},
        id: 1
      }])
    });

    it('default id field gets moved from table to id property', function () {
      var geometries = [{type: null}, {type: null}],
          records = [{FID: 0}, {FID: 1}],
          table = new api.internal.DataTable(records);

      TopoJSON.exportProperties(geometries, table, {});
      assert.deepEqual(geometries, [{
        type: null,
        id: 0
      }, {
        type: null,
        id: 1
      }])
    });


    // first matching name in the table is used for id property
    it('use id_field with list of fields', function () {
      var geometries = [{type: null}, {type: null}],
          records = [{ID: 0, NAME: 'a'}, {ID: 1, NAME: 'b'}],
          table = new api.internal.DataTable(records);

      TopoJSON.exportProperties(geometries, table, {id_field:['COUNTY', 'ID', 'NAME']});
      assert.deepEqual(geometries, [{
        type: null,
        properties: {ID: 0, NAME: 'a'},
        id: 0
      }, {
        type: null,
        properties: {ID: 1, NAME: 'b'},
        id: 1
      }])
    });


    it('use cut_table option', function () {
      var geometries = [{type: null}, {type: null}],
          records = [{FID: 0}, {FID: 1}],
          table = new api.internal.DataTable(records);

      TopoJSON.exportProperties(geometries, table, {id_field:'FID', cut_table: true});
      assert.deepEqual(geometries, [{
        type: null,
        id: 0
      }, {
        type: null,
        id: 1
      }])
    });
  });

  describe('filterEmptyArcs()', function () {
    //      b     d
    //     / \   / \
    //    /   \ /   \
    //   a --- c --- e

    // cc, ddd, cabc, cdec
    var arcs = [[[3, 1], [3, 1]], [[4, 3], [4, 3], [4, 3]], [[3, 1], [1, 1], [2, 3], [3, 1]],
        [[3, 1], [4, 3], [5, 1], [3, 1]]];
    var coords = new ArcCollection(arcs);

    it('Collapsed arcs are removed', function () {
      var shape = [[0, ~1, 3]],
          filtered = api.internal.filterEmptyArcs(shape, coords);
      assert.deepEqual(filtered, [[3]]);
    })
    it('Collapsed paths are removed', function () {
      var shape = [[~0, 1]],
          filtered = api.internal.filterEmptyArcs(shape, coords);
      assert.deepEqual(filtered, null);
    })
  })

  describe('Import/export tests', function() {
    it('id property is retained', function() {
      var topology = {
        type: "Topology",
        arcs: [],
        objects: {
          points: {
            type: "GeometryCollection",
            geometries: [{
              type: "Point",
              coordinates: [0, 0],
              id: 0,
              properties: {foo: 'A'}
            }]
          }
        }
      };
      var out = importExport(topology, {});
    })

    it("topology contains only points", function() {
      var topology = {
        type: "Topology",
        arcs: [],
        objects: {
          points: {
            type: "GeometryCollection",
            geometries: [
              {type: "Point", coordinates: [1, 2]},
              {type: "MultiPoint", coordinates: [[2, 3], [3, 4]]},
              {type: null}
            ]
          }
        }
      };
      var out = importExport(topology, {topojson_resolution: 0});
      assert.deepEqual(out, topology);
    })
  })

  describe('TopoJSON export', function () {

    it('-o singles option', function(done) {
      var input = {
        type: 'GeometryCollection',
        geometries: [{
          type: 'Point',
          coordinates: [0, 0]
        }, {
          type: 'LineString',
          coordinates: [[1, 1], [2, 2]]
        }, {
          type: 'Polygon',
          coordinates: [[[3, 3], [3, 4], [4, 3], [3, 3]]]
        }]
      };
      var cmd = '-i in.json -rename-layers points,lines,polygons -o format=topojson no-quantization singles';
      api.applyCommands(cmd, {'in.json': input}, function(err, output) {
        var points = JSON.parse(output['points.json']);
        var lines = JSON.parse(output['lines.json']);
        var polygons = JSON.parse(output['polygons.json']);
        assert.deepEqual(points.objects.points, {
          type: 'GeometryCollection',
          geometries: [{type: 'Point', coordinates: [0, 0]}]
        });
        assert.equal(lines.objects.lines.geometries[0].type, 'LineString');
        assert.equal(lines.objects.lines.geometries.length, 1);
        assert.equal(polygons.objects.polygons.geometries[0].type, 'Polygon');
        assert.equal(polygons.objects.polygons.geometries.length, 1);
        done();
      });

    });

    describe('-o width= option', function () {

      it('apply width and margin to points', function () {
        var input = {
          type: 'MultiPoint',
          coordinates: [[1, 1], [2, 2]]
        }
        var dataset = api.internal.importGeoJSON(input, {});
        var opts = {
          width: 800, margin: 2, bbox: true,
          no_quantization: true,
          precision: 0.001 // remove rounding errors
        };
        var output = api.internal.exportTopoJSON(dataset, opts);
        var outputObj = JSON.parse(output[0].content);
        var target = {
          type: 'Topology',
          bbox: [2, 2, 798, 798],
          arcs: [],
          objects: {
            layer1: {
              type: 'GeometryCollection',
              geometries: [{
                type: 'MultiPoint',
                coordinates: [[2, 798], [798, 2]]
              }]
            }
          }
        }
        assert.deepEqual(outputObj, target);
      })
    })

    describe('-o height= option', function () {

      it('apply height and margin to points', function () {
        var input = {
          type: 'MultiPoint',
          coordinates: [[1, 1], [2, 3]]
        }
        var dataset = api.internal.importGeoJSON(input, {});
        var opts = {
          height: 800, margin: 2, bbox: true,
          no_quantization: true,
          precision: 0.001 // remove rounding errors
        };
        var output = api.internal.exportTopoJSON(dataset, opts);
        var outputObj = JSON.parse(output[0].content);
        var target = {
          type: 'Topology',
          bbox: [2, 2, 400, 798],
          arcs: [],
          objects: {
            layer1: {
              type: 'GeometryCollection',
              geometries: [{
                type: 'MultiPoint',
                coordinates: [[2, 798], [400, 2]]
              }]
            }
          }
        }
        assert.deepEqual(outputObj, target);
      })
    })

    describe('-o width= and height= options', function () {

      it('content is centered horizontally to fit a wide bbox', function () {
        var input = {
          type: 'MultiPoint',
          coordinates: [[1, 1], [2, 3]]
        }
        var dataset = api.internal.importGeoJSON(input, {});
        var opts = {
          height: 80, width: 80, margin: 2, bbox: true,
          no_quantization: true,
          precision: 0.001 // remove rounding errors
        };
        var output = api.internal.exportTopoJSON(dataset, opts);
        var outputObj = JSON.parse(output[0].content);
        var target = {
          type: 'Topology',
          bbox: [21, 2, 59, 78],
          arcs: [],
          objects: {
            layer1: {
              type: 'GeometryCollection',
              geometries: [{
                type: 'MultiPoint',
                coordinates: [[21, 78], [59, 2]]
              }]
            }
          }
        }
        assert.deepEqual(outputObj, target);
      })

      it('content is centered vertically to fit a tall bbox', function () {
        var input = {
          type: 'MultiPoint',
          coordinates: [[1, 1], [3, 2]]
        }
        var dataset = api.internal.importGeoJSON(input, {});
        var opts = {
          height: 80, width: 80, margin: 2, bbox: true,
          no_quantization: true,
          precision: 0.001 // remove rounding errors
        };
        var output = api.internal.exportTopoJSON(dataset, opts);
        var outputObj = JSON.parse(output[0].content);
        var target = {
          type: 'Topology',
          bbox: [2, 21, 78, 59],
          arcs: [],
          objects: {
            layer1: {
              type: 'GeometryCollection',
              geometries: [{
                type: 'MultiPoint',
                coordinates: [[2, 59], [78, 21]]
              }]
            }
          }
        }
        assert.deepEqual(outputObj, target);
      })

    })


    it('default file extension is .json', function(done) {
      api.applyCommands('-i test/data/shapefile/two_states.shp -o format=topojson', {}, function(err, output) {
        assert('two_states.json' in output);
        done();
      })
    })

    it('-o extension= overrides default file extension', function(done) {
      api.applyCommands('-i test/data/shapefile/two_states.shp -o format=topojson extension=TOPOJSON', {}, function(err, output) {
        assert('two_states.TOPOJSON' in output);
        done();
      })
    })

    it("export a single point with quantization", function(done) {
      api.internal.testCommands('-i test/data/geojson/one_point.geojson', function(err, data) {
        var topology = TopoJSON.exportTopology(data, {quantization: 10000, bbox:true});
        assert.deepEqual(topology,
    // reference output from topojson program
{"type":"Topology","objects":{"one_point":{"type":"GeometryCollection","geometries":[{"type":"Point","properties":{"scalerank":2,"featurecla":"waterfall","name":"Niagara Falls","comment":"","name_alt":"","lat_y":43.087653,"long_x":-79.044073,"region":"North America","subregion":""},"coordinates":[0,0]}]}},"arcs":[],"bbox":[-79.04411780507252,43.08771393436908,-79.04411780507252,43.08771393436908],"transform":{"scale":[1,1],"translate":[-79.04411780507252,43.08771393436908]}}
          )
        done()
      });
    })

    it("export three points with quantization", function(done) {
      api.internal.testCommands('-i test/data/geojson/three_points.geojson', function(err, data) {
        var topology = TopoJSON.exportTopology(data, {quantization: 10000, bbox:true});
        assert.deepEqual(topology,
  // reference output from topojson program
{"type":"Topology","objects":{"three_points":{"type":"GeometryCollection","geometries":[{"type":"Point","properties":{"scalerank":2,"featurecla":"waterfall","name":"Niagara Falls","comment":"","name_alt":"","lat_y":43.087653,"long_x":-79.044073,"region":"North America","subregion":""},"coordinates":[0,9999]},{"type":"Point","properties":{"scalerank":2,"featurecla":"waterfall","name":"Salto Angel","comment":"","name_alt":"Angel Falls","lat_y":5.686836,"long_x":-62.061848,"region":"South America","subregion":""},"coordinates":[6942,4552]},{"type":"Point","properties":{"scalerank":2,"featurecla":"waterfall","name":"Iguazu Falls","comment":"","name_alt":"","lat_y":-25.568265,"long_x":-54.582842,"region":"South America","subregion":""},"coordinates":[9999,0]}]}},"arcs":[],"bbox":[-79.04411780507252,-25.568291925005923,-54.58299719960377,43.08771393436908],"transform":{"scale":[0.0024463566962164966,0.0068662872146589655],"translate":[-79.04411780507252,-25.568291925005923]}}

          )
        done()
      });
    })


    it("dataset with no geometry", function() {
      var dataset = {
        layers: [{
          name: 'a',
          data: new api.internal.DataTable([{foo:'a'}, {foo:'b'}])
        }]
      };
      var output = TopoJSON.exportTopology(dataset, {});
      assert.deepEqual(output.objects, {a:{
        type: "GeometryCollection",
        geometries: [{type: null, properties: {foo:'a'}},
            {type: null, properties: {foo: 'b'}}]
      }});
    })

    it("polygon with hole and null shape", function () {
      //       e
      //      / \
      //     /   \
      //    /  a  \
      //   /  / \  \
      //  h  d   b  f
      //   \  \ /  /
      //    \  c  /
      //     \   /
      //      \ /
      //       g
      //
      //   abcda, efghe
      //   0/-1,  1

      var arcs = [[[3, 4], [4, 3], [3, 2], [2, 3], [3, 4]],
          [[3, 5], [5, 3], [3, 1], [1, 3], [3, 5]]];
      var data = {
        arcs: new ArcCollection(arcs),
        layers: [{
          name: "polygons",
          geometry_type: "polygon",
          shapes: [null, [[0]], [[1], [~0]]]
        }]
      };

      var target = {
        type: "Topology",
        arcs: [[[3, 4], [4, 3], [3, 2], [2, 3], [3, 4]],
          [[3, 5], [5, 3], [3, 1], [1, 3],[3, 5]]],
        objects: {
          polygons: {
            type: "GeometryCollection",
            geometries: [{
              type: null
            }, {
              type: "Polygon",
              arcs: [[0]]
            }, {
              type: "Polygon",
              arcs: [[1], [~0]]
            }]
          }
        }
      };

      var result = TopoJSON.exportTopology(data, {no_quantization: true});
      assert.deepEqual(result, target);
    })

    it("multipolygon", function () {
      //       e
      //      / \
      //     /   \
      //    /  a  \
      //   /  / \  \
      //  h  d   b  f
      //   \  \ /  /
      //    \  c  /
      //     \   /
      //      \ /
      //       g
      //
      //   abcda, efghe
      //   0/-1,  1

      var arcs = [[[3, 4], [4, 3], [3, 2], [2, 3], [3, 4]],
          [[3, 5], [5, 3], [3, 1], [1, 3], [3, 5]]];
      var data = {
        arcs: new ArcCollection(arcs),
        layers: [{
          name: "polygons",
          geometry_type: "polygon",
          shapes: [[[0], [1], [~0]]]
        }]
      };

      var target = {
        type: "Topology",
        arcs: [[[3, 4], [4, 3], [3, 2], [2, 3], [3, 4]],
          [[3, 5], [5, 3], [3, 1], [1, 3],[3, 5]]],
        objects: {
          polygons: {
            type: "GeometryCollection",
            geometries: [{
              type: "MultiPolygon",
              arcs: [[[0]], [[1], [~0]]]
            }]
          }
        }
      };

      var result = TopoJSON.exportTopology(data, {no_quantization: true});
      assert.deepEqual(result, target);
    })
  })

  describe('Export/Import roundtrip tests', function () {
    it ('preserve feature ids', function(done) {
      var src = {
        type: 'Topology',
        arcs: [],
        objects: {
          a: {type: 'GeometryCollection', geometries: [
            {type: null, id: 0}, {type: null, id: 1}
          ]}
        }
      };
      api.applyCommands('-i input.json -o format=topojson output.json', {'input.json': src}, function(err, data) {
        assert.deepEqual(src, JSON.parse(data['output.json']));
        done();
      });
    });

    it('two states', function () {
      topoJSONRoundTrip('data/geojson/two_states.json');
    })

    it('three points', function () {
      topoJSONRoundTrip('data/geojson/three_points.geojson');
    })

    it('six counties, two null geometries', function () {
      topoJSONRoundTrip('data/geojson/six_counties_three_null.json');
    })

    it('internal state borders (polyline)', function () {
      topoJSONRoundTrip('data/ne/ne_110m_admin_1_states_provinces_lines.json');
    })
  })
})

function topoJSONRoundTrip(fname) {
  var opts = {
    format:'topojson',
    quantization: 10000
  };
  var data = api.internal.importFile(fixPath(fname));
  var files = api.internal.exportFileContent(data, opts);
  var data2 = api.internal.importFileContent(files[0].content, 'json');
  var files2 = api.internal.exportFileContent(data2, opts);
  assert.equal(files[0].content, files2[0].content);
}

function importExport(json, opts) {
  if (Utils.isObject(json)) {
    // prevent import from modifying TopoJSON coords
    // (need to stop modifying coords in-place);
    json = JSON.stringify(json);
  }
  var data = api.internal.importTopoJSON(json, opts);
  return TopoJSON.exportTopology(data, opts);
}
