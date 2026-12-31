import api from '../mapshaper.js';
import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fixPath } from './helpers';
import { GeoPackageAPI } from '@ngageoint/geopackage';

function getTmpGeoPackagePath(name) {
  var unique = Date.now() + '-' + process.pid + '-' + Math.random().toString(36).slice(2);
  return path.join(os.tmpdir(), 'mapshaper-gpkg-export-' + name + '-' + unique + '.gpkg');
}

async function importGeoPackageOutput(output, filename, name) {
  var tmpPath = getTmpGeoPackagePath(name);
  fs.writeFileSync(tmpPath, Buffer.from(output[filename]));
  try {
    return await api.internal.importFileAsync(tmpPath, {});
  } finally {
    if (fs.existsSync(tmpPath)) {
      fs.unlinkSync(tmpPath);
    }
  }
}

async function readGeoPackageTableInfo(output, filename, name) {
  var tmpPath = getTmpGeoPackagePath(name + '-info');
  fs.writeFileSync(tmpPath, Buffer.from(output[filename]));
  try {
    var gpkg = await GeoPackageAPI.open(tmpPath);
    try {
      return gpkg.getFeatureTables().map(function(table) {
        var contents = gpkg.getTableContents(table);
        return {
          table: table,
          srsId: contents && (contents.srs_id ?? contents.srsId),
          bbox: contents && [contents.min_x, contents.min_y, contents.max_x, contents.max_y]
        };
      });
    } finally {
      gpkg.close();
    }
  } finally {
    if (fs.existsSync(tmpPath)) {
      fs.unlinkSync(tmpPath);
    }
  }
}

async function readGeoPackageColumnTypes(output, filename, name) {
  var tmpPath = getTmpGeoPackagePath(name + '-types');
  fs.writeFileSync(tmpPath, Buffer.from(output[filename]));
  try {
    var gpkg = await GeoPackageAPI.open(tmpPath);
    try {
      var table = gpkg.getFeatureTables()[0];
      return gpkg.connection.all('PRAGMA table_info("' + table + '")').reduce(function(memo, col) {
        memo[col.name] = col.type;
        return memo;
      }, {});
    } finally {
      gpkg.close();
    }
  } finally {
    fs.unlinkSync(tmpPath);
  }
}

describe('geopackage export', function () {
  it('exports GeoPackage and round-trips via async import', async function () {
    var input = {
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        properties: {name: 'alpha', value: 1},
        geometry: {type: 'Point', coordinates: [1, 2]}
      }, {
        type: 'Feature',
        properties: {name: 'beta', value: 2},
        geometry: {type: 'Point', coordinates: [3, 4]}
      }]
    };
    var output = await api.applyCommands('-i in.json -o format=geopackage', {'in.json': input});
    var names = Object.keys(output);
    var gpkgName = names[0];
    var dataset = await importGeoPackageOutput(output, gpkgName, 'basic');

    assert.equal(names.length, 1);
    assert(/\.gpkg$/i.test(gpkgName));
    assert.equal(dataset.info.input_formats[0], 'geopackage');
    assert.equal(dataset.layers.length, 1);
    assert.equal(dataset.layers[0].geometry_type, 'point');
    assert.equal(dataset.layers[0].shapes.length, 2);
    assert.deepEqual(dataset.layers[0].data.getRecords().map(rec => rec.name), ['alpha', 'beta']);
  });

  it('exports dates to DATE and DATETIME columns', async function () {
    var csv = 'x,y,d,t,mixed,invalid\n0,0,2024-02-29,2024-02-29,2024-02-29,\n1,1,,,n/a,\n2,2,1999-12-31,1999-12-31T23:30:00Z,,2024-02-29';
    var cmd = `-i a.csv -points -each "d = d ? new Date(d) : null, t = t ? new Date(t) : null,
      mixed = mixed > '2' && mixed < '3' ? new Date(mixed) : mixed, invalid = new Date(invalid)" -o a.gpkg`;
    var output = await api.applyCommands(cmd, {'a.csv': csv});
    var types = await readGeoPackageColumnTypes(output, 'a.gpkg', 'dates');
    var dataset = await importGeoPackageOutput(output, 'a.gpkg', 'dates');
    var records = dataset.layers[0].data.getRecords();
    assert.equal(types.d, 'DATE');
    assert.equal(types.t, 'DATETIME');
    assert.equal(types.mixed, 'TEXT');
    assert.equal(types.invalid, 'DATE');
    assert.deepEqual(records.map(rec => rec.d), [new Date('2024-02-29'), null, new Date('1999-12-31')]);
    assert.deepEqual(records.map(rec => rec.t), [new Date('2024-02-29'), null, new Date('1999-12-31T23:30:00Z')]);
    assert.deepEqual(records.map(rec => rec.mixed), ['2024-02-29', 'n/a', '']);
    assert.deepEqual(records.map(rec => rec.invalid), [null, null, new Date('2024-02-29')]);
  });

  it('boolean and null values are preserved in a BOOLEAN column', async function () {
    var input = [{x: 0, y: 0, b: true, n: 1}, {x: 1, y: 1, b: false, n: 0}, {x: 2, y: 2, b: null, n: null}];
    var output = await api.applyCommands('-i a.json -points -o a.gpkg', {'a.json': input});
    var types = await readGeoPackageColumnTypes(output, 'a.gpkg', 'booleans');
    var dataset = await importGeoPackageOutput(output, 'a.gpkg', 'booleans');
    var records = dataset.layers[0].data.getRecords();
    assert.equal(types.b, 'BOOLEAN');
    assert.equal(types.n, 'INTEGER');
    assert.deepStrictEqual(records.map(rec => rec.b), [true, false, null]);
    assert.deepStrictEqual(records.map(rec => rec.n), [1, 0, null]);
  });

  describe('data fields named "id" and "geometry"', function () {
    async function roundTrip(records, opts) {
      var input = records.map((rec, i) => Object.assign({x: i, y: i}, rec));
      var output = await api.applyCommands('-i a.json -points x=x y=y -drop fields=x,y -o a.gpkg ' + (opts || ''), {'a.json': input});
      return readOutput(output);
    }

    async function readOutput(output) {
      var lyr = (await importGeoPackageOutput(output, 'a.gpkg', 'names')).layers[0];
      assert.equal(lyr.geometry_type, 'point');
      return {
        columns: Object.keys(await readGeoPackageColumnTypes(output, 'a.gpkg', 'names')),
        records: lyr.data.getRecords()
      };
    }

    it('unique integers in an "id" field are used as row ids', async function () {
      var out = await roundTrip([{id: 205, n: 'a'}, {id: 101, n: 'b'}]);
      assert.deepEqual(out.columns, ['id', 'geometry', 'n']);
      assert.deepEqual(out.records, [{id: 101, n: 'b', FID: 101}, {id: 205, n: 'a', FID: 205}]);
    });

    it('other kinds of "id" field are exported as data', async function () {
      for (var ids of [['a', 'b'], [7, 7], [5, null], [1.5, 2]]) {
        var out = await roundTrip(ids.map(id => ({id})));
        assert.deepEqual(out.columns, ['fid', 'geometry', 'id']);
        assert.deepEqual(out.records.map(rec => rec.id), ids);
        assert.deepEqual(out.records.map(rec => rec.fid), [1, 2]);
      }
    });

    it('"geometry" fields keep their name', async function () {
      var out = await roundTrip([{geometry: 'a'}]);
      assert.deepEqual(out.columns, ['id', 'geom', 'geometry']);
      assert.deepEqual(out.records, [{id: 1, geometry: 'a', FID: 1}]);
      out = await roundTrip([{Geometry: 'a', geom: 'b', id: 'c', fid: 'd'}]);
      assert.deepEqual(out.columns, ['fid_1', 'geom_1', 'Geometry', 'geom', 'id', 'fid']);
      assert.deepEqual(out.records, [{fid_1: 1, Geometry: 'a', geom: 'b', id: 'c', fid: 'd', FID: 1}]);
    });

    it('fields with names that only differ by case are renamed', async function () {
      var out = await roundTrip([{name: 'a', Name: 'b', name_1: 'c'}]);
      assert.deepEqual(out.columns, ['id', 'geometry', 'name', 'Name_2', 'name_1']);
      assert.deepEqual(out.records, [{id: 1, name: 'a', Name_2: 'b', name_1: 'c', FID: 1}]);
    });

    it('id-field= has priority over an "id" field', async function () {
      var out = await roundTrip([{id: 1, k: 8}, {id: 2, k: 9}], 'id-field=k');
      assert.deepEqual(out.records, [{fid: 8, id: 1, k: 8, FID: 8}, {fid: 9, id: 2, k: 9, FID: 9}]);
    });

    it('error if id-field= does not contain unique integers', async function () {
      await assert.rejects(roundTrip([{k: 'a'}, {k: 'b'}], 'id-field=k'), /must be unique integers/);
    });

    it('row ids and column names of an imported file are preserved', async function () {
      var records = [{id: 'a', fid: 12}, {id: 'b', fid: 15}];
      var out = await roundTrip(records);
      assert.deepEqual(out.columns, ['fid', 'geometry', 'id']);
      records = [{id: 6, fid: 12, FID: 12}, {id: 7, fid: 15, FID: 15}];
      out = await roundTrip(records);
      assert.deepEqual(out.columns, ['fid', 'geometry', 'id']);
      assert.deepEqual(out.records, records);
    });

    it('GeoPackage files with the same ids can be merged', async function () {
      var a = await api.applyCommands('-i a.json -points -o a.gpkg', {'a.json': [{x: 0, y: 0, n: 'a'}]});
      var b = await api.applyCommands('-i b.json -points -o b.gpkg', {'b.json': [{x: 1, y: 1, n: 'b'}]});
      var out = await readOutput(await api.applyCommands(
        '-i a.gpkg b.gpkg combine-files -merge-layers -o a.gpkg', Object.assign(a, b)));
      assert.deepEqual(out.records.map(rec => [rec.fid, rec.id, rec.n]), [[1, 1, 'a'], [2, 1, 'b']]);
    });
  });

  it('exports a GeoPackage that was imported with an undefined CRS', async function () {
    var input = fs.readFileSync(fixPath('data/geopackage/null_crs_gdal.gpkg'));
    var output = await api.applyCommands('-i a.gpkg -o b.gpkg', {'a.gpkg': input});
    var info = await readGeoPackageTableInfo(output, 'b.gpkg', 'null-crs');
    assert([-1, 4326].includes(info[0].srsId));
  });

  it('exports multiple layers to one .gpkg file', async function () {
    var a = {
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        properties: {name: 'a'},
        geometry: {type: 'Point', coordinates: [1, 1]}
      }]
    };
    var b = {
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        properties: {name: 'b'},
        geometry: {type: 'Point', coordinates: [2, 2]}
      }]
    };
    var output = await api.applyCommands('-i a.json b.json combine-files -o format=geopackage', {
      'a.json': a,
      'b.json': b
    });
    var names = Object.keys(output);
    var info = await readGeoPackageTableInfo(output, names[0], 'multi');

    assert.equal(names.length, 1);
    assert(/\.gpkg$/i.test(names[0]));
    assert.equal(info.length, 2);
  });

  it('exports sparse properties without binding undefined values', async function () {
    var input = {
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        properties: {a: 1},
        geometry: {type: 'Point', coordinates: [1, 2]}
      }, {
        type: 'Feature',
        properties: {b: 'x'},
        geometry: {type: 'Point', coordinates: [3, 4]}
      }]
    };
    var output = await api.applyCommands('-i in.json -o format=geopackage', {'in.json': input});
    var names = Object.keys(output);
    var dataset = await importGeoPackageOutput(output, names[0], 'sparse');
    var rows = dataset.layers[0].data.getRecords();

    assert.equal(names.length, 1);
    assert.equal(rows.length, 2);
    assert.equal(rows[0].a, 1);
    assert.equal(rows[0].b, null);
    assert.equal(rows[1].a, null);
    assert.equal(rows[1].b, 'x');
  });

  it('exports records containing undefined values', async function () {
    var input = {
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        properties: {a: 1, b: undefined},
        geometry: {type: 'Point', coordinates: [1, 2]}
      }, {
        type: 'Feature',
        properties: {a: undefined, b: 'x'},
        geometry: {type: 'Point', coordinates: [3, 4]}
      }]
    };
    var output = await api.applyCommands('-i in.json -o format=geopackage', {'in.json': input});
    var names = Object.keys(output);
    var dataset = await importGeoPackageOutput(output, names[0], 'undefined');
    var rows = dataset.layers[0].data.getRecords();

    assert.equal(rows.length, 2);
    assert.equal(rows[0].a, 1);
    assert.equal(rows[0].b, null);
    assert.equal(rows[1].a, null);
    assert.equal(rows[1].b, 'x');
  });

  it('round-trips projected GeoPackage CRS metadata', async function () {
    var srcPath = fixPath('data/geopackage/Oregon.gpkg');
    var srcBytes = fs.readFileSync(srcPath);
    var output = await api.applyCommands('-i Oregon.gpkg -o format=geopackage', {
      'Oregon.gpkg': srcBytes
    });
    var names = Object.keys(output);
    var info = await readGeoPackageTableInfo(output, names[0], 'oregon');
    var tableNames = info.map(o => o.table).sort();
    var srsIds = info.map(o => o.srsId);

    assert.equal(names.length, 1);
    assert.deepEqual(tableNames, ['land', 'roads']);
    assert.deepEqual(srsIds, [2269, 2269]);
  });

  it('round-trips custom projected CRS without authority', async function () {
    var shpPath = fixPath('data/geopackage/Oregon_customCRS.shp');
    var output = await api.applyCommands('-i "' + shpPath + '" -o format=geopackage', {});
    var names = Object.keys(output);
    var dataset = await importGeoPackageOutput(output, names[0], 'custom');

    assert.equal(names.length, 1);
    assert(dataset.info.wkt1 && dataset.info.wkt1.includes('Lambert_Conformal_Conic'));
    assert.equal(dataset.info.geopackage_crs.organization, 'NONE');
    assert.notEqual(dataset.info.geopackage_crs.organization_coordsys_id, 4326);
  });

  it('preserves a -proj assigned projection on GeoPackage round-trip', async function () {
    var input = fs.readFileSync(fixPath('data/geojson/world_land.json'));
    var output = await api.applyCommands(
      '-i world_land.json -proj +proj=robin -o format=geopackage',
      {'world_land.json': input}
    );
    var names = Object.keys(output);
    var info = await readGeoPackageTableInfo(output, names[0], 'robinson');
    var dataset = await importGeoPackageOutput(output, names[0], 'robinson');

    assert.equal(names.length, 1);
    assert.equal(info.length, 1);
    assert.notEqual(info[0].srsId, -1, 'srs_id should not be the undefined cartesian SRS');
    assert(dataset.info.wkt1 && /Robinson/i.test(dataset.info.wkt1),
      'round-tripped wkt1 should contain Robinson projection metadata');
  });

  it('exports a dataset projected with -proj epsg:<code>', async function () {
    var input = fs.readFileSync(fixPath('data/geojson/world_land.json'));
    var output = await api.applyCommands(
      '-i world_land.json -clip bbox=-75,40,-73,41 -proj epsg:2263 -o format=geopackage',
      {'world_land.json': input}
    );
    var names = Object.keys(output);
    var info = await readGeoPackageTableInfo(output, names[0], 'epsg2263');
    var dataset = await importGeoPackageOutput(output, names[0], 'epsg2263');

    assert.equal(info.length, 1);
    assert.equal(info[0].srsId, 2263);
    assert.equal(dataset.info.geopackage_crs.organization, 'EPSG');
    assert(/Lambert_Conformal_Conic/.test(dataset.info.wkt1));
  });

  it('exports CRSs with a datum shift', async function () {
    var input = {type: 'Point', coordinates: [530000, 180000]};
    var out = await api.applyCommands('-i a.json -proj init=EPSG:27700 -o a.gpkg', {'a.json': input});
    var dataset = await importGeoPackageOutput(out, 'a.gpkg', 'datum-shift');
    assert.equal(dataset.info.geopackage_crs.organization_coordsys_id, 27700);
    assert.deepEqual(dataset.layers[0].shapes, [[[530000, 180000]]]);
  });

  it('writes layer extents to gpkg_contents', async function () {
    var points = {
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        properties: {name: 'a'},
        geometry: {type: 'Point', coordinates: [1, 2]}
      }, {
        type: 'Feature',
        properties: {name: 'b'},
        geometry: {type: 'Point', coordinates: [3, -4]}
      }]
    };
    var pointsOut = await api.applyCommands('-i in.json -o format=geopackage', {'in.json': points});
    var pointsInfo = await readGeoPackageTableInfo(pointsOut, Object.keys(pointsOut)[0], 'extent-points');
    assert.deepEqual(pointsInfo[0].bbox, [1, -4, 3, 2]);

    var land = fs.readFileSync(fixPath('data/geojson/world_land.json'));
    var projOut = await api.applyCommands(
      '-i world_land.json -clip bbox=-75,40,-73,41 -proj epsg:2263 -o format=geopackage',
      {'world_land.json': land}
    );
    var projInfo = await readGeoPackageTableInfo(projOut, Object.keys(projOut)[0], 'extent-proj');
    var bbox = projInfo[0].bbox;
    assert(bbox[0] > 100000 && bbox[2] > bbox[0] && bbox[3] > bbox[1],
      'extent should be in projected units: ' + bbox);
  });

  it('exports FlatGeobuf input with EPSG and custom CRS metadata', async function () {
    var input = fs.readFileSync(fixPath('data/geojson/world_land.json'));
    var shpPath = fixPath('data/geopackage/Oregon_customCRS.shp');
    var epsgFgb = await api.applyCommands(
      '-i world_land.json -clip bbox=-75,40,-73,41 -proj epsg:2263 -o out.fgb',
      {'world_land.json': input}
    );
    var customFgb = await api.applyCommands('-i "' + shpPath + '" -o out.fgb', {});
    var epsgOut = await api.applyCommands('-i in.fgb -o format=geopackage', {'in.fgb': epsgFgb['out.fgb']});
    var customOut = await api.applyCommands('-i in.fgb -o format=geopackage', {'in.fgb': customFgb['out.fgb']});
    var epsgInfo = await readGeoPackageTableInfo(epsgOut, Object.keys(epsgOut)[0], 'fgb-epsg');
    var customDataset = await importGeoPackageOutput(customOut, Object.keys(customOut)[0], 'fgb-custom');

    assert.equal(epsgInfo[0].srsId, 2263);
    assert.equal(customDataset.info.geopackage_crs.organization, 'NONE');
    assert(/Lambert_Conformal_Conic/.test(customDataset.info.wkt1));
  });

  it('uses undefined cartesian CRS for projected data without CRS metadata', async function () {
    var input = {
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        properties: {name: 'p'},
        geometry: {type: 'Point', coordinates: [500000, 4500000]}
      }]
    };
    var output = await api.applyCommands('-i in.json -o format=geopackage', {'in.json': input});
    var names = Object.keys(output);
    var info = await readGeoPackageTableInfo(output, names[0], 'unknown-projected');

    assert.equal(names.length, 1);
    assert.equal(info.length, 1);
    assert.equal(info[0].srsId, -1);
  });

  it('applies -o precision= to exported coordinates', async function () {
    var input = {
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        properties: {id: 1},
        geometry: {type: 'LineString', coordinates: [[0, 0], [1.23456789, 1.23456789]]}
      }]
    };
    var output = await api.applyCommands('-i in.json -o format=geopackage precision=0.001', {
      'in.json': input
    });
    var dataset = await importGeoPackageOutput(output, Object.keys(output)[0], 'precision');
    var files = api.internal.exportFileContent(dataset, {format: 'geojson'});
    var geom = JSON.parse(String(files[0].content)).features[0].geometry;

    assert.deepEqual(geom.coordinates, [[0, 0], [1.235, 1.235]]);
  });

  it('a feature whose geometry collapses at the output precision has null geometry', async function () {
    var input = {
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        properties: {name: 'kept'},
        geometry: {type: 'LineString', coordinates: [[0, 0], [1, 1]]}
      }, {
        type: 'Feature',
        properties: {name: 'collapsed'},
        geometry: {type: 'LineString', coordinates: [[2, 2], [2.0000001, 2.0000001]]}
      }]
    };
    var output = await api.applyCommands('-i in.json -o format=geopackage precision=0.000001', {
      'in.json': input
    });
    var dataset = await importGeoPackageOutput(output, Object.keys(output)[0], 'collapse');
    var lyr = dataset.layers[0];

    assert.deepEqual(lyr.shapes.map(Boolean), [true, false]);
    assert.deepEqual(lyr.data.getRecords().map(rec => rec.name), ['kept', 'collapsed']);
  });

  it('layers with the same name are exported to different tables', async function () {
    var input = {type: 'GeometryCollection', geometries: [
      {type: 'Point', coordinates: [0, 0]},
      {type: 'LineString', coordinates: [[0, 0], [1, 1]]}
    ]};
    var output = await api.applyCommands('-i in.json -o a.gpkg', {'in.json': input});
    var info = await readGeoPackageTableInfo(output, 'a.gpkg', 'same-name');
    assert.deepEqual(info.map(o => o.table).sort(), ['in', 'in_1']);
  });

  it('data without geometry is exported as a table', async function () {
    var output = await api.applyCommands('-i a.csv -o a.gpkg', {'a.csv': 'a,b\n1,x\n2,y'});
    var dataset = await importGeoPackageOutput(output, 'a.gpkg', 'data-only');
    var records = dataset.layers[0].data.getRecords();
    assert.deepEqual(records.map(rec => [rec.a, rec.b]), [[1, 'x'], [2, 'y']]);
  });

  it('a field named "constructor" is renamed, so the file can be imported', async function () {
    var output = await api.applyCommands('-i a.csv -o a.gpkg', {'a.csv': 'constructor,n\nx,1'});
    var dataset = await importGeoPackageOutput(output, 'a.gpkg', 'prototype-names');
    var rec = dataset.layers[0].data.getRecords()[0];
    assert.equal(rec.constructor_1, 'x');
    assert.equal(rec.n, 1);
  });

  it('layer names can contain quote marks', async function () {
    var input = {type: 'Point', coordinates: [0, 0]};
    var output = await api.applyCommands(`-i in.json -rename-layers "it's" -o a.gpkg`, {'in.json': input});
    var dataset = await importGeoPackageOutput(output, 'a.gpkg', 'quotes');
    assert.equal(dataset.layers[0].name, "it's");
    assert.equal(dataset.layers[0].shapes.length, 1);
  });
});
