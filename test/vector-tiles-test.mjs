import api from '../mapshaper.js';
import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import * as styleSpec from '@maplibre/maplibre-gl-style-spec';
import { zxyToTileId, readPMTilesDirectory, findTileEntry } from '../src/fetch/mapshaper-pmtiles.mjs';
import { decodeMVT, groupMVTRings, MVT_POINT, MVT_LINESTRING, MVT_POLYGON } from '../src/fetch/mapshaper-mvt.mjs';
import { stitchVectorTiles, clipPathToTile, getAttributeKey } from '../src/fetch/mapshaper-vector-tile-stitch.mjs';
import { applyMapLibreStyle, compileProperty, parseFontName, placeLabels, getColor, styleLayerIsVisible,
  getVariableOffset, getRadialOffset, wrapLabelText } from '../src/fetch/mapshaper-maplibre-style.mjs';
import { getDisplayZoom, chooseVectorTileZoom, getAttributeFilter, styleHasIcons } from '../src/fetch/mapshaper-vector-tile-fetch.mjs';
import { compactBasemapLayers } from '../src/fetch/mapshaper-compact-basemap.mjs';
import { getSpriteSources, getSpriteFileUrl, findSpriteImage, cropImage } from '../src/fetch/mapshaper-sprites.mjs';
import { isPMTilesPath, resolveFetchSource } from '../src/fetch/mapshaper-fetch-sources.mjs';
import { resolveUrl, chooseVectorSource, getSourceStyleLayers, decompressTile } from '../src/fetch/mapshaper-style-sources.mjs';
import { mergeLabelLines, getLineLabelAnchors, checkMaxAngle, keepUpright, fitLabelKnots,
  getPathLabelBoxes, boxesOverlap, getRepeatTest, sortLinesByLength } from '../src/fetch/mapshaper-line-labels.mjs';
import { fitCurveThroughKnots } from '../src/curves/mapshaper-curve-fit.mjs';

var internal = api.internal;
var WORLD = 2 * Math.PI * 6378137;
var HALF = WORLD / 2;

// --- A minimal vector tile encoder ---

function pushVarint(arr, n) {
  while (n >= 128) {
    arr.push((n % 128) | 128);
    n = Math.floor(n / 128);
  }
  arr.push(n);
}

function pushTag(arr, field, wireType) {
  pushVarint(arr, field * 8 + wireType);
}

function pushBytes(arr, field, bytes) {
  pushTag(arr, field, 2);
  pushVarint(arr, bytes.length);
  for (var i = 0; i < bytes.length; i++) arr.push(bytes[i]);
}

function pushPacked(arr, field, ints) {
  var body = [];
  ints.forEach(function(n) { pushVarint(body, n); });
  pushBytes(arr, field, body);
}

function utf8(str) {
  return Array.from(Buffer.from(str, 'utf8'));
}

function zigzag(n) {
  return n < 0 ? -2 * n - 1 : 2 * n;
}

// @paths array of paths in tile coordinates; polygon rings are closed
function encodeGeometry(paths, type) {
  var out = [];
  var x = 0, y = 0;
  paths.forEach(function(path) {
    var pts = type == MVT_POLYGON ? path.slice(0, -1) : path;
    pts.forEach(function(p, i) {
      if (i === 0) out.push(1 | (1 << 3)); // MoveTo
      if (i == 1) out.push(2 | ((pts.length - 1) << 3)); // LineTo
      out.push(zigzag(p[0] - x), zigzag(p[1] - y));
      x = p[0];
      y = p[1];
    });
    if (type == MVT_POLYGON) out.push(7 | (1 << 3)); // ClosePath
  });
  return out;
}

function encodeValue(val) {
  var out = [];
  var buf;
  if (typeof val == 'string') {
    pushBytes(out, 1, utf8(val));
  } else if (typeof val == 'boolean') {
    pushTag(out, 7, 0);
    pushVarint(out, val ? 1 : 0);
  } else if (Number.isInteger(val) && val >= 0) {
    pushTag(out, 5, 0);
    pushVarint(out, val);
  } else if (Number.isInteger(val)) {
    pushTag(out, 6, 0);
    pushVarint(out, zigzag(val));
  } else {
    buf = Buffer.alloc(8);
    buf.writeDoubleLE(val);
    pushTag(out, 3, 1);
    out.push.apply(out, Array.from(buf));
  }
  return out;
}

// @layers array of {name, extent, features: [{id, type, properties, geometry}]}
function encodeTile(layers) {
  var out = [];
  layers.forEach(function(layer) {
    var body = [];
    var keys = [], values = [];
    pushTag(body, 15, 0);
    pushVarint(body, 2);
    pushBytes(body, 1, utf8(layer.name));
    layer.features.forEach(function(f) {
      var feat = [];
      var tags = [];
      Object.keys(f.properties || {}).forEach(function(k) {
        var v = JSON.stringify(f.properties[k]);
        if (keys.indexOf(k) == -1) keys.push(k);
        if (values.indexOf(v) == -1) values.push(v);
        tags.push(keys.indexOf(k), values.indexOf(v));
      });
      if (f.id !== undefined) {
        pushTag(feat, 1, 0);
        pushVarint(feat, f.id);
      }
      if (tags.length > 0) pushPacked(feat, 2, tags);
      pushTag(feat, 3, 0);
      pushVarint(feat, f.type);
      pushPacked(feat, 4, encodeGeometry(f.geometry, f.type));
      pushBytes(body, 2, feat);
    });
    keys.forEach(function(k) { pushBytes(body, 3, utf8(k)); });
    values.forEach(function(v) { pushBytes(body, 4, encodeValue(JSON.parse(v))); });
    pushTag(body, 5, 0);
    pushVarint(body, layer.extent || 4096);
    pushBytes(out, 3, body);
  });
  return new Uint8Array(out);
}

// --- A minimal PMTiles writer ---

// @entries array of {tileId, offset, length, runLength}, sorted by tile id
function encodeDirectory(entries) {
  var out = [];
  var last = 0;
  pushVarint(out, entries.length);
  entries.forEach(function(e) { pushVarint(out, e.tileId - last); last = e.tileId; });
  entries.forEach(function(e) { pushVarint(out, e.runLength); });
  entries.forEach(function(e) { pushVarint(out, e.length); });
  entries.forEach(function(e) { pushVarint(out, e.offset + 1); });
  return Buffer.from(out);
}

// @tiles array of {z, x, y, bytes}
// @opts.leaf put the tile entries in a leaf directory
function writePMTiles(tiles, metadata, opts) {
  opts = opts || {};
  var data = [], entries = [], offset = 0;
  var root, leaf, meta, header, zooms;
  tiles.map(function(t) {
    return {tileId: zxyToTileId(t.z, t.x, t.y), bytes: zlib.gzipSync(t.bytes)};
  }).sort(function(a, b) { return a.tileId - b.tileId; }).forEach(function(t) {
    entries.push({tileId: t.tileId, offset: offset, length: t.bytes.length, runLength: 1});
    data.push(t.bytes);
    offset += t.bytes.length;
  });
  data = Buffer.concat(data);
  if (opts.leaf) {
    leaf = encodeDirectory(entries);
    root = encodeDirectory([{tileId: entries[0].tileId, offset: 0, length: leaf.length, runLength: 0}]);
  } else {
    leaf = Buffer.alloc(0);
    root = encodeDirectory(entries);
  }
  meta = Buffer.from(JSON.stringify(metadata || {}));
  zooms = tiles.map(function(t) { return t.z; });
  header = Buffer.alloc(127);
  header.write('PMTiles', 0);
  header[7] = 3;
  var pos = 127;
  var setU64 = function(i, val) { header.writeUInt32LE(val, i); header.writeUInt32LE(0, i + 4); };
  setU64(8, pos); setU64(16, root.length); pos += root.length;
  setU64(24, pos); setU64(32, meta.length); pos += meta.length;
  setU64(40, pos); setU64(48, leaf.length); pos += leaf.length;
  setU64(56, pos); setU64(64, data.length);
  header[97] = 1; // internal compression: none
  header[98] = 2; // tile compression: gzip
  header[99] = 1; // mvt
  header[100] = Math.min.apply(null, zooms);
  header[101] = Math.max.apply(null, zooms);
  header.writeInt32LE(-1800000000, 102);
  header.writeInt32LE(-850000000, 106);
  header.writeInt32LE(1800000000, 110);
  header.writeInt32LE(850000000, 114);
  return Buffer.concat([header, root, meta, leaf, data]);
}

function tmpFile(name, buf) {
  var file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mapshaper-vt-')), name);
  fs.writeFileSync(file, buf);
  return file;
}

// lon-lat -> integer coordinates in a tile of the given zoom
function lonLatToTileCoords(lon, lat, z, x, y) {
  var n = Math.pow(2, z) * 4096;
  var px = (lon + 180) / 360 * n;
  var py = (1 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / Math.PI) / 2 * n;
  return [Math.round(px - x * 4096), Math.round(py - y * 4096)];
}

function square(x0, y0, x1, y1) {
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
}

function polygonFeature(rings, properties) {
  return {type: MVT_POLYGON, properties: properties || {}, geometry: rings};
}

function lineFeature(paths, properties) {
  return {type: MVT_LINESTRING, properties: properties || {}, geometry: paths};
}

function segmentDistance(p, a, b) {
  var dx = b[0] - a[0], dy = b[1] - a[1];
  var len2 = dx * dx + dy * dy;
  var t = len2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

function findLayer(dataset, name) {
  return dataset.layers.find(function(lyr) { return lyr.name == name; });
}

function layerArea(lyr, arcs) {
  return lyr.shapes.reduce(function(sum, shp) {
    return sum + (shp ? api.geom.getPlanarShapeArea(shp, arcs) : 0);
  }, 0);
}

async function runCommands(commands) {
  var job = new internal.Job(new internal.Catalog());
  await internal.runParsedCommands(internal.parseCommands(commands), job);
  return job.catalog;
}

function findCatalogLayer(catalog, name) {
  var o = catalog.getLayers().find(function(o) { return o.layer.name == name; });
  return o ? o.layer : null;
}

describe('vector tiles (-fetch protomaps)', function () {

  describe('PMTiles', function () {
    it('zxyToTileId() numbers tiles along a Hilbert curve, after the lower zooms', function () {
      assert.equal(zxyToTileId(0, 0, 0), 0);
      assert.deepEqual([[0, 0], [0, 1], [1, 1], [1, 0]].map(function(p) {
        return zxyToTileId(1, p[0], p[1]);
      }), [1, 2, 3, 4]);
      assert.equal(zxyToTileId(2, 0, 0), 5);
    })

    it('zxyToTileId() gives each tile of a zoom a distinct id', function () {
      var ids = new Set();
      for (var x = 0; x < 8; x++) {
        for (var y = 0; y < 8; y++) ids.add(zxyToTileId(3, x, y));
      }
      assert.equal(ids.size, 64);
      assert.equal(Math.min.apply(null, Array.from(ids)), 21);
      assert.equal(Math.max.apply(null, Array.from(ids)), 84);
    })

    it('readPMTilesDirectory() and findTileEntry()', function () {
      var bytes = encodeDirectory([
        {tileId: 0, offset: 0, length: 10, runLength: 1},
        {tileId: 5, offset: 10, length: 20, runLength: 3},
        {tileId: 100, offset: 0, length: 50, runLength: 0}
      ]);
      var entries = readPMTilesDirectory(bytes);
      assert.deepEqual(entries[1], {tileId: 5, offset: 10, length: 20, runLength: 3});
      assert.equal(findTileEntry(entries, 0).length, 10);
      assert.equal(findTileEntry(entries, 7).tileId, 5); // a run of identical tiles
      assert.equal(findTileEntry(entries, 8), null);
      assert.equal(findTileEntry(entries, 1000).runLength, 0); // a leaf directory
    })

    it('readPMTilesDirectory(): an offset of 0 means the entry follows the previous one', function () {
      var bytes = Buffer.from([2, 1, 1, 1, 1, 7, 9, 4, 0]);
      var entries = readPMTilesDirectory(bytes);
      assert.equal(entries[0].offset, 3);
      assert.equal(entries[1].offset, 10);
    })

  })

  describe('MVT decoding', function () {
    it('decodes layers, attributes and geometry', function () {
      var bytes = encodeTile([{
        name: 'roads',
        extent: 4096,
        features: [
          {id: 7, type: MVT_LINESTRING, properties: {kind: 'highway', lanes: 4, oneway: true, z: -2, h: 1.5},
            geometry: [[[0, 0], [100, 50], [80, 300]]]},
          {type: MVT_POINT, properties: {name: 'Café'}, geometry: [[[5, 6]], [[7, 8]]]},
          {type: MVT_POLYGON, properties: {}, geometry: [square(0, 0, 10, 10)]}
        ]
      }]);
      var layers = decodeMVT(bytes);
      var f = layers[0].features;
      assert.equal(layers[0].name, 'roads');
      assert.equal(layers[0].extent, 4096);
      assert.equal(f[0].id, 7);
      assert.deepEqual(f[0].properties, {kind: 'highway', lanes: 4, oneway: true, z: -2, h: 1.5});
      assert.deepEqual(f[0].geometry, [[[0, 0], [100, 50], [80, 300]]]);
      assert.equal(f[1].properties.name, 'Café');
      assert.deepEqual(f[1].geometry, [[[5, 6]], [[7, 8]]]);
      assert.deepEqual(f[2].geometry, [square(0, 0, 10, 10)]); // rings are closed
    })

    it('groupMVTRings() starts a polygon at each ring that winds like the first', function () {
      var outer = square(0, 0, 100, 100);
      var hole = square(10, 10, 20, 20).reverse();
      var outer2 = square(200, 0, 300, 100);
      var polygons = groupMVTRings([outer, hole, outer2]);
      assert.equal(polygons.length, 2);
      assert.equal(polygons[0].length, 2);
      assert.equal(polygons[1][0], outer2);
    })
  })

  describe('stitching', function () {
    it('clipPathToTile() cuts lines on the tile edge', function () {
      var pieces = clipPathToTile([[-10, 50], [50, 50], [50, 120], [50, -30], [80, 50]], 100);
      assert.deepEqual(pieces, [
        [[0, 50], [50, 50], [50, 100]],
        [[50, 100], [50, 0]],
        [[61.25, 0], [80, 50]]
      ]);
    })

    it('getAttributeKey() ignores the order of attributes', function () {
      var keys = new Map();
      assert.equal(getAttributeKey({a: 1, b: 'x'}, keys), getAttributeKey({b: 'x', a: 1}, keys));
      assert.notEqual(getAttributeKey({a: 1}, keys), getAttributeKey({a: 2}, keys));
    })

    it('a polygon that covers its tile is kept (regression)', function () {
      var dataset = stitchVectorTiles([{z: 12, x: 2394, y: 1380, layers: [{name: 'earth', extent: 4096, features: [
        polygonFeature([square(-128, -128, 4224, 4224)], {kind: 'earth'})
      ]}]}]);
      var lyr = findLayer(dataset, 'earth');
      var tileSize = WORLD / Math.pow(2, 12);
      assert.equal(lyr.shapes.length, 1);
      assert(Math.abs(layerArea(lyr, dataset.arcs) / (tileSize * tileSize) - 1) < 1e-9);
    })

    it('joins the parts of a polygon in adjacent tiles, and keeps distinct features apart', function () {
      var tile = function(x, features) {
        return {z: 10, x: x, y: 500, layers: [{name: 'water', extent: 4096, features: features}]};
      };
      var dataset = stitchVectorTiles([
        tile(300, [
          polygonFeature([square(2000, 1000, 4160, 3000)], {kind: 'lake'}),
          polygonFeature([square(100, 100, 200, 200)], {kind: 'lake'})
        ]),
        tile(301, [polygonFeature([square(-64, 1000, 1000, 3000)], {kind: 'lake'})])
      ]);
      var lyr = findLayer(dataset, 'water');
      var k = WORLD / Math.pow(2, 10) / 4096;
      var areas = lyr.shapes.map(function(shp) {
        return api.geom.getPlanarShapeArea(shp, dataset.arcs) / (k * k);
      }).sort(function(a, b) { return a - b; });
      assert.equal(lyr.shapes.length, 2);
      assert(Math.abs(areas[0] - 100 * 100) < 1e-3);
      assert(Math.abs(areas[1] - 3096 * 2000) < 1e-3);
      assert.deepEqual(lyr.data.getRecords(), [{kind: 'lake'}, {kind: 'lake'}]);
    })

    it('joins line pieces whose ends differ slightly at a tile edge', function () {
      var dataset = stitchVectorTiles([
        {z: 10, x: 300, y: 500, layers: [{name: 'roads', extent: 4096, features: [
          lineFeature([[[3000, 2000], [4200, 2100]]], {kind: 'highway'})
        ]}]},
        {z: 10, x: 301, y: 500, layers: [{name: 'roads', extent: 4096, features: [
          lineFeature([[[-100, 2079], [800, 2200]]], {kind: 'highway'}) // crosses the edge 1 unit away
        ]}]}
      ]);
      var lyr = findLayer(dataset, 'roads');
      assert.equal(lyr.shapes.length, 1);
      assert.equal(lyr.shapes[0].length, 1);
      assert.deepEqual(lyr.data.getRecords(), [{kind: 'highway'}]);
    })

    it('keeps a point in the tile it falls in, and names layers by geometry type', function () {
      var point = {type: MVT_POINT, properties: {name: 'A'}, geometry: [[[4100, 10]]]};
      var point2 = {type: MVT_POINT, properties: {name: 'A'}, geometry: [[[4, 10]]]};
      var dataset = stitchVectorTiles([
        {z: 10, x: 300, y: 500, layers: [{name: 'pois', extent: 4096, features: [point, polygonFeature([square(1, 1, 5, 5)])]}]},
        {z: 10, x: 301, y: 500, layers: [{name: 'pois', extent: 4096, features: [point2]}]}
      ]);
      assert.deepEqual(dataset.layers.map(function(lyr) { return lyr.name; }), ['pois-points', 'pois-polygons']);
      assert.equal(findLayer(dataset, 'pois-points').shapes.length, 1);
    })
  })

  describe('MapLibre styles', function () {
    it('getColor()', function () {
      assert.deepEqual(getColor('rgba(255,0,16,0.5)'), {hex: '#ff0010', alpha: 0.5});
      assert.deepEqual(getColor(styleSpec.Color.parse('#80deea')), {hex: '#80deea', alpha: 1});
      assert.equal(getColor('rgba(0,0,0,0)'), null);
      assert.equal(getColor(null), null);
    })

    it('parseFontName()', function () {
      assert.deepEqual(parseFontName('Noto Sans Medium'), {'font-weight': 500, 'font-family': 'Noto Sans,sans-serif'});
      assert.deepEqual(parseFontName('Noto Sans Italic'), {'font-style': 'italic', 'font-family': 'Noto Sans,sans-serif'});
      assert.deepEqual(parseFontName('Noto Serif Regular'), {'font-family': 'Noto Serif,serif'});
      assert.deepEqual(parseFontName('Bold'), {'font-family': 'Bold,sans-serif'});
    })

    it('compileProperty() evaluates zoom and feature expressions', function () {
      var layer = {id: 'a', type: 'line', paint: {
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1, 12, 3],
        'line-color': ['match', ['get', 'kind'], 'river', '#0000ff', '#ff0000']
      }};
      var width = compileProperty(layer, 'line-width', styleSpec);
      var color = compileProperty(layer, 'line-color', styleSpec);
      assert.equal(width(null, {zoom: 11}), 2);
      assert.equal(getColor(color({properties: {kind: 'river'}}, {zoom: 11})).hex, '#0000ff');
      assert.equal(getColor(color({properties: {}}, {zoom: 11})).hex, '#ff0000');
      assert.equal(compileProperty(layer, 'line-opacity', styleSpec)(null, {zoom: 1}), 1); // default value
      assert.equal(compileProperty(layer, 'nonsense', styleSpec)(null, {zoom: 1}), null);
    })

    it('styleLayerIsVisible()', function () {
      assert(styleLayerIsVisible({minzoom: 5, maxzoom: 10}, 5));
      assert(!styleLayerIsVisible({minzoom: 5, maxzoom: 10}, 10));
      assert(!styleLayerIsVisible({layout: {visibility: 'none'}}, 5));
    })

    it('placeLabels() leaves out labels that overlap labels of higher priority or extend past the frame', function () {
      var frame = {bbox: [0, 0, 1000, 1000], unitsPerPixel: 1, width: 1000, height: 1000};
      var label = function(x, y, layerIndex, sortKey) {
        return {
          shape: [[x, y]],
          records: [{'label-text': 'Label', 'font-size': 12, 'label-pos': 'c'}],
          layerIndex: layerIndex, sortKey: sortKey, order: 0, padding: 2, placed: false
        };
      };
      var a = label(500, 500, 1, 0);
      var b = label(505, 500, 2, 0); // higher layer: placed first
      var c = label(500, 400, 1, 1);
      var d = label(5, 500, 1, 0); // extends past the left edge
      placeLabels([a, b, c, d], frame);
      assert.deepEqual([a, b, c, d].map(function(o) { return o.placed; }), [false, true, true, false]);
      // allowOverlaps keeps them all
      [a, b, c, d].forEach(function(o) { o.placed = false; });
      placeLabels([a, b, c, d], frame, true);
      assert.deepEqual([a, b, c, d].map(function(o) { return o.placed; }), [true, true, true, true]);
    })

    it('applyMapLibreStyle() converts fill, line and symbol layers', function () {
      var dataset = stitchVectorTiles([{z: 10, x: 300, y: 500, layers: [
        {name: 'water', extent: 4096, features: [polygonFeature([square(100, 100, 2000, 2000)], {kind: 'lake'})]},
        {name: 'roads', extent: 4096, features: [
          lineFeature([[[0, 3000], [4096, 3000]]], {kind: 'major_road'}),
          lineFeature([[[0, 3500], [4096, 3500]]], {kind: 'path'})
        ]},
        {name: 'places', extent: 4096, features: [
          {type: MVT_POINT, properties: {name: 'Town', 'name:fr': 'Ville', pop: 10}, geometry: [[[2048, 2048]]]}
        ]}
      ]}]);
      var b = dataset.arcs.getBounds().toArray();
      var styleLayers = [
        {id: 'bg', type: 'background', paint: {'background-color': '#eeeeee'}},
        {id: 'water', type: 'fill', source: 's', 'source-layer': 'water', paint: {'fill-color': 'rgba(0, 0, 255, 0.5)'}},
        {id: 'roads', type: 'line', source: 's', 'source-layer': 'roads', filter: ['==', 'kind', 'major_road'],
          paint: {'line-color': '#ffffff', 'line-width': 2, 'line-gap-width': 1, 'line-dasharray': [2, 1]},
          layout: {'line-cap': 'round'}},
        {id: 'casing', type: 'line', source: 's', 'source-layer': 'roads', filter: ['==', 'kind', 'major_road'],
          paint: {'line-color': '#999999', 'line-width': 3, 'line-layer-opacity': 0.5}},
        {id: 'hidden', type: 'line', source: 's', 'source-layer': 'roads', minzoom: 15, paint: {'line-color': '#000000'}},
        {id: 'labels', type: 'symbol', source: 's', 'source-layer': 'places',
          layout: {'text-field': ['get', 'name'], 'text-font': ['Noto Sans Medium'], 'text-size': 14, 'text-transform': 'uppercase'},
          paint: {'text-color': '#333333', 'text-halo-color': '#ffffff', 'text-halo-width': 1}}
      ];
      var unitsPerPixel = (b[2] - b[0]) / 500;
      var styled = applyMapLibreStyle(dataset, styleLayers, styleSpec, {
        zoom: 12,
        bbox: b,
        frame: {bbox: b, unitsPerPixel: unitsPerPixel, width: 500, height: (b[3] - b[1]) / unitsPerPixel},
        keepAttribute: getAttributeFilter('en')
      });
      assert.deepEqual(styled.layers.map(function(lyr) { return lyr.name; }), ['bg', 'water', 'roads', 'casing', 'labels']);
      assert.deepEqual(findLayer(styled, 'bg').data.getRecords(), [{fill: '#eeeeee'}]);
      assert.deepEqual(findLayer(styled, 'water').data.getRecords(), [{kind: 'lake', fill: '#0000ff', 'fill-opacity': 0.5}]);
      assert.deepEqual(findLayer(styled, 'roads').data.getRecords(), [{
        kind: 'major_road', stroke: '#ffffff', 'stroke-width': 5, 'stroke-dasharray': '10 5', 'stroke-linecap': 'round'
      }]);
      // MapLibre's default cap; the layer's opacity
      assert.deepEqual(findLayer(styled, 'casing').data.getRecords(), [{
        kind: 'major_road', stroke: '#999999', 'stroke-width': 3, 'stroke-opacity': 0.5, 'stroke-linecap': 'butt'
      }]);
      assert.deepEqual(findLayer(styled, 'labels').data.getRecords(), [{
        name: 'Town', pop: 10, 'label-text': 'TOWN', 'font-size': 14, 'font-weight': 500,
        'font-family': 'Noto Sans,sans-serif', fill: '#333333', 'halo-color': '#ffffff', 'halo-width': 1, 'label-pos': 'c'
      }]);
    })
  })

  describe('compact basemaps', function () {
    it('splits at intervening categories and geometry changes, not at changes of source layer', function () {
      var styles = [
        ['park', 'fill', 'park'],
        ['wood', 'fill', 'landcover'],
        ['river', 'line', 'waterway'],
        ['lake', 'fill', 'water'],
        ['sand', 'fill', 'landcover'],
        ['road_area', 'fill', 'transportation'],
        ['casing', 'line', 'transportation'],
        ['road', 'line', 'transportation'],
        ['country', 'line', 'boundary'],
        ['bridge', 'line', 'transportation'],
        ['lake_name', 'symbol', 'water_name'],
        ['shield', 'symbol', 'transportation_name'],
        ['cafe', 'symbol', 'poi'],
        ['city', 'symbol', 'place']
      ].map(function(a) { return {id: a[0], type: a[1], 'source-layer': a[2]}; });
      var layers = styles.map(function(s, i) {
        var geom = {fill: 'polygon', line: 'polyline', symbol: 'point'}[s.type];
        return {name: s.id, geometry_type: geom, shapes: [[[i]]], data: new internal.DataTable([{id: i}])};
      });
      var out = compactBasemapLayers(layers, styles);
      assert.deepEqual(out.map(lyr => lyr.name), ['land_1', 'waterways', 'water', 'land_2',
        'transportation_1', 'transportation_2', 'boundaries', 'transportation_bridges', 'labels', 'pois', 'places']);
      assert.deepEqual(out.flatMap(lyr => lyr.shapes), layers.flatMap(lyr => lyr.shapes));
      assert.deepEqual(out.flatMap(lyr => lyr.data.getRecords()), styles.map((s, i) => ({id: i, style_layer: s.id})));
    })

    it('requires styled vector tiles', function () {
      ['tilezen', 'overture'].forEach(function(source) {
        assert.throws(() => resolveFetchSource({source, compact: true}), /compact is/);
      });
      ['protomaps', 'openfreemap'].forEach(function(source) {
        assert.throws(() => resolveFetchSource({source, compact: true, style: 'none'}), /compact requires a style/);
      });
    })
  })

  describe('labels along lines', function () {
    it('mergeLabelLines() joins lines end to end, in either direction', function () {
      var chains = mergeLabelLines([
        [[10, 0], [20, 0]],
        [[30, 0], [20, 0]],
        [[0, 0], [10, 0]]
      ]);
      assert.equal(chains.length, 1);
      var xs = chains[0].map(function(p) { return p[0]; });
      assert(xs.join() == '0,10,20,30' || xs.join() == '30,20,10,0', xs.join());
    })

    it('mergeLabelLines() joins the straightest continuation at a junction', function () {
      var chains = mergeLabelLines([
        [[0, 0], [50, 0]],
        [[50, 0], [100, 2]], // nearly straight on
        [[50, 0], [50, 50]] // a side branch
      ]);
      var lengths = chains.map(function(c) { return c.length; }).sort();
      assert.deepEqual(lengths, [2, 3]);
      assert(chains.some(function(c) {
        return c.length == 3 && c.some(function(p) { return p[0] === 100; });
      }));
    })

    it('mergeLabelLines() keeps a loop whole', function () {
      var chains = mergeLabelLines([
        [[0, 0], [10, 0], [10, 10]],
        [[10, 10], [0, 10], [0, 0]]
      ]);
      assert.equal(chains.length, 1);
      assert.equal(chains[0].length, 5);
    })

    it('getLineLabelAnchors() spaces labels evenly, and needs room for one', function () {
      assert.deepEqual(getLineLabelAnchors(100, 120, 250), []);
      assert.deepEqual(getLineLabelAnchors(200, 120, 250), [100]);
      assert.deepEqual(getLineLabelAnchors(1000, 120, 250), [125, 375, 625, 875]);
      assert.deepEqual(getLineLabelAnchors(1000, 120, 250, true), [500]);
    })

    it('getRepeatTest() finds labels near an earlier label with the same text', function () {
      var isRepeated = getRepeatTest(100);
      assert(!isRepeated('A', [0, 0]));
      assert(isRepeated('A', [60, 60]));
      assert(!isRepeated('B', [60, 60]));
      assert(!isRepeated('A', [100, 0]));
      // a repeated label isn't remembered: this is 81 from [60, 60]
      assert(!isRepeated('A', [130, 100]));
    })

    it('sortLinesByLength() puts the longest line first', function () {
      var sorted = sortLinesByLength([[[0, 0], [3, 4]], [[0, 0], [10, 0]]]);
      assert.deepEqual(sorted.map(function(o) { return o.length; }), [10, 5]);
      assert.deepEqual(sorted[1].lengths, [0, 5]);
    })

    it('checkMaxAngle() rejects a sharp bend, but not a gradual one', function () {
      var gradual = [];
      for (var i = 0; i <= 20; i++) {
        var a = i / 20 * Math.PI / 2; // a quarter circle of radius 100
        gradual.push([100 * Math.sin(a), 100 - 100 * Math.cos(a)]);
      }
      assert(checkMaxAngle(gradual, 7.2, Math.PI / 4));
      assert(!checkMaxAngle([[0, 0], [50, 0], [50, 50]], 7.2, Math.PI / 4));
      assert(checkMaxAngle([[0, 0], [50, 0], [100, 20]], 7.2, Math.PI / 4));
    })

    it('keepUpright() reverses a path that runs right to left', function () {
      assert.deepEqual(keepUpright([[10, 0], [0, 5]]), [[0, 5], [10, 0]]);
      assert.deepEqual(keepUpright([[0, 0], [10, 5]]), [[0, 0], [10, 5]]);
    })

    it('fitLabelKnots(): a straight path needs only its ends', function () {
      assert.deepEqual(fitLabelKnots([[0, 0], [30, 0], [60, 0], [100, 0]], 3), [[0, 0], [100, 0]]);
    })

    it('fitLabelKnots(): the curve stays within the tolerance of a winding path', function () {
      var path = [];
      for (var x = 0; x <= 200; x += 4) path.push([x, 20 * Math.sin(x / 30)]);
      var knots = fitLabelKnots(path, 2);
      var curve = fitCurveThroughKnots(knots, 0.1);
      assert(knots.length > 2 && knots.length < path.length);
      path.forEach(function(p) {
        var d = Infinity;
        for (var i = 1; i < curve.length; i++) {
          d = Math.min(d, segmentDistance(p, curve[i - 1], curve[i]));
        }
        assert(d <= 2, 'distance ' + d);
      });
    })

    it('getPathLabelBoxes() covers the middle of the path', function () {
      var boxes = getPathLabelBoxes([[0, 0], [100, 0]], 60, 10);
      assert.deepEqual(boxes[0], [15, -5, 25, 5]);
      assert.deepEqual(boxes[boxes.length - 1], [75, -5, 85, 5]);
      assert.equal(boxes.length, 13);
    })

    it('boxesOverlap()', function () {
      assert(boxesOverlap([0, 0, 10, 10], [5, 5, 15, 15]));
      assert(boxesOverlap([100, 100, 200, 130], [150, 60, 160, 101]));
      assert(!boxesOverlap([0, 0, 10, 10], [10, 0, 20, 10])); // touching
      assert(!boxesOverlap([0, 0, 10, 10], [300, 300, 310, 310]));
    })

    describe('applyMapLibreStyle() with symbol-placement: line', function () {
      // two parallel roads at tile z10, 4 tile units apart, plus a short one
      function makeDataset() {
        return stitchVectorTiles([{z: 10, x: 300, y: 500, layers: [{name: 'roads', extent: 4096, features: [
          lineFeature([[[0, 1000], [2000, 1000]], [[2000, 1000], [4096, 1000]]], {kind: 'major_road', name: 'Main St', 'name:fr': 'Rue'}),
          lineFeature([[[0, 1004], [4096, 1004]]], {kind: 'major_road', name: 'Main Street', oneway: true}),
          lineFeature([[[0, 3000], [20, 3000]]], {kind: 'major_road', name: 'Short St'}),
          lineFeature([[[4096, 2000], [0, 2000]]], {kind: 'major_road', name: 'Two Line\nAvenue'})
        ]}]}]);
      }

      function style(dataset, layout, allowOverlaps) {
        var b = dataset.arcs.getBounds().toArray();
        var unitsPerPixel = (b[2] - b[0]) / 1000;
        b = [b[0], b[1] - 100 * unitsPerPixel, b[2], b[3] + 100 * unitsPerPixel];
        return applyMapLibreStyle(dataset, [{
          id: 'road_labels', type: 'symbol', source: 's', 'source-layer': 'roads',
          layout: Object.assign({'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-size': 12}, layout),
          paint: {'text-color': '#333333', 'text-halo-color': '#ffffff', 'text-halo-width': 1}
        }], styleSpec, {
          zoom: 14,
          bbox: b,
          frame: {bbox: b, unitsPerPixel: unitsPerPixel, width: 1000, height: (b[3] - b[1]) / unitsPerPixel},
          allowOverlaps: allowOverlaps,
          keepAttribute: getAttributeFilter('en')
        });
      }

      it('makes path labels along long enough lines, spaced along them, without overlaps', function () {
        var styled = style(makeDataset());
        var lyr = findLayer(styled, 'road_labels');
        var main = lyr.data.getRecords().filter(function(rec) { return rec['label-text'] == 'Main St'; });
        assert.equal(lyr.geometry_type, 'point');
        // 1000 px of road: four labels on one of the two parallel lines
        assert.equal(main.length, 4);
        assert(!lyr.data.getRecords().some(function(rec) { return rec['label-text'] == 'Short St'; }));
        lyr.shapes.forEach(function(shp) { assert(shp.length >= 2); });
        assert.equal(main[0].fill, '#333333');
        assert.equal(main[0]['halo-width'], 1);
        assert(/^0\.35em$/.test(main[0].dy), main[0].dy);
        assert(!('label-pos' in main[0]));
        assert(!('name:fr' in main[0]));
      })

      it('allowOverlaps keeps labels that overlap', function () {
        var lyr = findLayer(style(makeDataset(), {}, true), 'road_labels');
        var main = lyr.data.getRecords().filter(function(rec) { return /^Main St/.test(rec['label-text']); });
        assert.equal(main.length, 8);
      })

      it('leaves out labels near a label with the same text, even with allowOverlaps', function () {
        var dataset = stitchVectorTiles([{z: 10, x: 300, y: 500, layers: [{name: 'roads', extent: 4096, features: [
          lineFeature([[[0, 1000], [4096, 1000]]], {kind: 'major_road', name: 'Main St'}),
          lineFeature([[[0, 1004], [4096, 1004]]], {kind: 'major_road', name: 'Main St'})
        ]}]}]);
        var lyr = findLayer(style(dataset, {}, true), 'road_labels');
        assert.equal(lyr.data.getRecords().length, 4);
      })

      it('text reads left to right', function () {
        var lyr = findLayer(style(makeDataset()), 'road_labels');
        lyr.shapes.forEach(function(shp) {
          assert(shp[shp.length - 1][0] > shp[0][0]);
        });
      })

      it('each line of a multi-line label is a path label on the same curve', function () {
        var lyr = findLayer(style(makeDataset()), 'road_labels');
        var recs = lyr.data.getRecords();
        var i = recs.findIndex(function(rec) { return rec['label-text'] == 'Two Line'; });
        assert.equal(recs[i + 1]['label-text'], 'Avenue');
        assert.deepEqual(lyr.shapes[i], lyr.shapes[i + 1]);
        assert.notEqual(lyr.shapes[i], lyr.shapes[i + 1]);
        assert.equal(recs[i].dy, '-0.25em');
        assert.equal(recs[i + 1].dy, '0.95em');
      })

      it('line-center places one label at the middle of a line', function () {
        var lyr = findLayer(style(makeDataset(), {'symbol-placement': 'line-center'}), 'road_labels');
        var main = lyr.data.getRecords().filter(function(rec) { return rec['label-text'] == 'Main St'; });
        assert.equal(main.length, 1);
      })

      it('text that stays upright is spaced along lines as point labels', function () {
        var lyr = findLayer(style(makeDataset(), {'text-rotation-alignment': 'viewport'}), 'road_labels');
        var main = lyr.data.getRecords().filter(function(rec) { return rec['label-text'] == 'Main St'; });
        assert.equal(main.length, 4);
        assert.equal(main[0]['label-pos'], 'c');
        lyr.shapes.forEach(function(shp) { assert.equal(shp.length, 1); });
      })
    })
  })

  describe('icons', function () {
    it('getSpriteSources() accepts a URL or an array of sprites, relative to the style', function () {
      assert.deepEqual(getSpriteSources('https://example.com/sprites/light'),
        [{id: 'default', url: 'https://example.com/sprites/light'}]);
      assert.deepEqual(getSpriteSources([{id: 'shops', url: '../sprites/shops'}], 'https://example.com/styles/style.json'),
        [{id: 'shops', url: 'https://example.com/sprites/shops'}]);
      assert.deepEqual(getSpriteSources(undefined), []);
    })

    it('getSpriteFileUrl() adds @2x and the extension before a query string', function () {
      assert.equal(getSpriteFileUrl('https://example.com/sprite', '.json'), 'https://example.com/sprite@2x.json');
      assert.equal(getSpriteFileUrl('https://example.com/sprite?key=abc', '.png'), 'https://example.com/sprite@2x.png?key=abc');
    })

    it('findSpriteImage(): icons of sheets other than the default sheet have a prefix', function () {
      var sheets = [
        {id: 'default', index: {airport: {x: 0}}},
        {id: 'shops', index: {bakery: {x: 1}, airport: {x: 2}}}
      ];
      assert.equal(findSpriteImage(sheets, 'airport').entry.x, 0);
      assert.equal(findSpriteImage(sheets, 'shops:airport').entry.x, 2);
      assert.equal(findSpriteImage(sheets, 'bakery'), null);
      assert.equal(findSpriteImage(sheets, 'shops:bakery').entry.x, 1);
      assert.equal(findSpriteImage(sheets, 'toString'), null);
    })

    it('cropImage() copies a rectangle of pixels', function () {
      // a 3x2 image whose pixels hold their index
      var rgba = new Uint8ClampedArray(3 * 2 * 4);
      for (var i = 0; i < 6; i++) rgba.fill(i, i * 4, i * 4 + 4);
      var image = {rgba: rgba, width: 3, height: 2};
      assert.deepEqual(Array.from(cropImage(image, 1, 0, 2, 2)).filter(function(v, i) { return i % 4 === 0; }), [1, 2, 4, 5]);
      assert.equal(cropImage(image, 2, 0, 2, 1), null);
    })

    it('getVariableOffset() takes the direction of text-offset from the anchor', function () {
      assert.deepEqual(getVariableOffset('left', [1.1, 0]), [1.1, 0]);
      assert.deepEqual(getVariableOffset('right', [1.1, 0]), [-1.1, 0]);
      assert.deepEqual(getVariableOffset('right', [-1.1, 0]), [-1.1, 0]);
      assert.deepEqual(getVariableOffset('top', [0, 1]), [0, 1 - 7 / 24]);
      assert.deepEqual(getVariableOffset('bottom-left', [1, 1]), [1, 7 / 24 - 1]);
    })

    it('getRadialOffset() moves text away from its anchor, diagonally at a corner', function () {
      var d = 2 / Math.SQRT2;
      assert.deepEqual(getRadialOffset('left', 2), [2, 0]);
      assert.deepEqual(getRadialOffset('top', 2), [0, 2 - 7 / 24]);
      assert.deepEqual(getRadialOffset('bottom-right', 2), [-d, 7 / 24 - d]);
      assert.deepEqual(getRadialOffset('center', 2), [0, 0]);
    })

    it('wrapLabelText() breaks long text into even lines', function () {
      var measure = function(str) { return str.length; };
      assert.equal(wrapLabelText('Short name', 10, measure), 'Short name');
      // four lines would fit; three are more even
      assert.equal(wrapLabelText('International Airport of Somewhere', 10, measure),
        'International\nAirport of\nSomewhere');
      // a short last line is better than a long one
      assert.equal(wrapLabelText('Aaaa Bbbb Cccc\nDd', 10, measure), 'Aaaa Bbbb\nCccc\nDd');
    })

    it('applyMapLibreStyle() converts fill-outline-color unless it matches the fill', function () {
      var dataset = stitchVectorTiles([{z: 10, x: 300, y: 500, layers: [
        {name: 'parks', extent: 4096, features: [polygonFeature([square(100, 100, 2000, 2000)], {})]}
      ]}]);
      var b = dataset.arcs.getBounds().toArray();
      var fillLayer = function(id, paint) {
        return {id: id, type: 'fill', source: 's', 'source-layer': 'parks', paint: Object.assign({'fill-color': '#d8e8c8'}, paint)};
      };
      var styled = applyMapLibreStyle(dataset, [
        fillLayer('outlined', {'fill-outline-color': 'rgba(95, 208, 100, 0.5)', 'fill-opacity': 0.8}),
        fillLayer('same', {'fill-outline-color': '#d8e8c8'}),
        fillLayer('aliased', {'fill-outline-color': '#5fd064', 'fill-antialias': false})
      ], styleSpec, {zoom: 12, bbox: b});
      assert.deepEqual(findLayer(styled, 'outlined').data.getRecords(), [{
        fill: '#d8e8c8', 'fill-opacity': 0.8, stroke: '#5fd064', 'stroke-width': 1, 'stroke-opacity': 0.4
      }]);
      assert.deepEqual(findLayer(styled, 'same').data.getRecords(), [{fill: '#d8e8c8'}]);
      assert.deepEqual(findLayer(styled, 'aliased').data.getRecords(), [{fill: '#d8e8c8'}]);
    })

    it('styleHasIcons() looks for visible symbol layers with icons', function () {
      var layers = [
        {id: 'a', type: 'symbol', layout: {'text-field': 'x'}},
        {id: 'b', type: 'symbol', minzoom: 16, layout: {'icon-image': 'arrow'}}
      ];
      assert(!styleHasIcons(layers, 12));
      assert(styleHasIcons(layers, 16));
    })

    describe('applyMapLibreStyle() with a sprite', function () {
      var ICONS = {
        cafe: {href: 'data:image/png;base64,CAFE', width: 20, height: 20, sdf: false},
        shield: {href: 'data:image/png;base64,SHIELD', width: 24, height: 18, sdf: false},
        arrow: {href: 'data:image/png;base64,ARROW', width: 10, height: 10, sdf: false},
        tinted: {href: 'data:image/png;base64,SDF', width: 10, height: 10, sdf: true}
      };
      var sprite = {getIcon: function(name) { return ICONS[name] || null; }};

      // a point layer and a line layer in one tile, styled in a 1000px frame
      function styled(styleLayers, points, lines, frameOpts) {
        var dataset = stitchVectorTiles([{z: 10, x: 300, y: 500, layers: [
          {name: 'pois', extent: 4096, features: (points || []).map(function(o) {
            return {type: MVT_POINT, properties: o.properties, geometry: [[o.xy]]};
          })},
          {name: 'roads', extent: 4096, features: (lines || []).map(function(o) {
            return lineFeature([o.path], o.properties);
          })}
        ]}]);
        // the tile, in Web Mercator meters
        var size = 2 * Math.PI * 6378137 / 1024;
        var x0 = -Math.PI * 6378137 + 300 * size, y1 = Math.PI * 6378137 - 500 * size;
        var b = [x0, y1 - size, x0 + size, y1];
        var upp = size / 1000;
        return applyMapLibreStyle(dataset, styleLayers, styleSpec, Object.assign({
          zoom: 14,
          bbox: b,
          frame: {bbox: b, unitsPerPixel: upp, width: 1000, height: 1000},
          sprite: sprite
        }, frameOpts));
      }

      function poiLayer(layout) {
        return {id: 'pois', type: 'symbol', source: 's', 'source-layer': 'pois', layout: Object.assign({
          'icon-image': ['get', 'icon'],
          'text-field': ['get', 'name'],
          'text-size': 12,
          'text-offset': [1.1, 0],
          'text-variable-anchor': ['left', 'right']
        }, layout)};
      }

      function symbol(rec) {
        return JSON.parse(rec['svg-symbol']);
      }

      it('draws an icon at a point, with text beside it', function () {
        var lyr = findLayer(styled([poiLayer({'icon-size': 0.5})],
          [{xy: [2048, 2048], properties: {name: 'Corner Cafe', icon: 'cafe'}}]), 'pois');
        var rec = lyr.data.getRecords()[0];
        assert.deepEqual(symbol(rec), {type: 'image', href: ICONS.cafe.href, width: 10, height: 10});
        assert.equal(rec['label-text'], 'Corner Cafe');
        assert.equal(rec['label-pos'], 'e');
        assert.equal(rec.dx, '1.1em');
      })

      it('wraps long text and centers its lines, as text-justify says', function () {
        var name = 'The Very Long Name of a Corner Cafe';
        var rec = findLayer(styled([poiLayer({})],
          [{xy: [2048, 2048], properties: {name: name, icon: 'cafe'}}]), 'pois').data.getRecords()[0];
        assert(rec['label-text'].indexOf('\n') > 0, rec['label-text']);
        assert.equal(rec['label-text'].replace(/\n/g, ' '), name);
        assert.equal(rec['line-height'], 1.2);
        assert.equal(rec['label-pos'], 'e');
        assert.equal(rec['label-align'], 'center');
        rec = findLayer(styled([poiLayer({'text-justify': 'auto'})],
          [{xy: [2048, 2048], properties: {name: name, icon: 'cafe'}}]), 'pois').data.getRecords()[0];
        assert.equal(rec['label-align'], undefined);
      })

      it('moves text to the next variable anchor where the first is taken', function () {
        // a point with no icon, just right of the cafe, has a higher priority
        var layers = [
          poiLayer({'symbol-sort-key': ['get', 'rank']})
        ];
        var lyr = findLayer(styled(layers, [
          {xy: [2048, 2048], properties: {name: 'Corner Cafe', icon: 'cafe', rank: 2}},
          {xy: [2250, 2048], properties: {name: 'Blocker', rank: 1}}
        ]), 'pois');
        var cafe = lyr.data.getRecords().find(function(rec) { return rec['label-text'] == 'Corner Cafe'; });
        assert.equal(cafe['label-pos'], 'w');
        assert.equal(cafe.dx, '-1.1em');
      })

      it('draws an icon with no text', function () {
        var lyr = findLayer(styled([poiLayer({'text-field': ''})],
          [{xy: [2048, 2048], properties: {icon: 'cafe'}}]), 'pois');
        var rec = lyr.data.getRecords()[0];
        assert.equal(symbol(rec).href, ICONS.cafe.href);
        assert(!('label-text' in rec));
      })

      it('draws the text of a symbol whose icon is missing or is an SDF icon', function () {
        var lyr = findLayer(styled([poiLayer({})], [
          {xy: [1000, 1000], properties: {name: 'Nowhere', icon: 'missing'}},
          {xy: [3000, 3000], properties: {name: 'Tinted', icon: 'tinted'}}
        ]), 'pois');
        var recs = lyr.data.getRecords();
        assert.equal(recs.length, 2);
        recs.forEach(function(rec) {
          assert(!('svg-symbol' in rec));
          assert.equal(rec['label-pos'], 'c');
        });
      })

      it('spaces road shields along lines, with the text centered on the icon', function () {
        var layer = {id: 'shields', type: 'symbol', source: 's', 'source-layer': 'roads', layout: {
          'symbol-placement': 'line',
          'icon-image': 'shield',
          'icon-size': 0.8,
          'icon-rotation-alignment': 'viewport',
          'text-rotation-alignment': 'viewport',
          'text-field': ['get', 'ref'],
          'text-size': 8
        }};
        var lyr = findLayer(styled([layer], null, [{path: [[0, 2048], [4096, 2048]], properties: {ref: '95'}}]), 'shields');
        var recs = lyr.data.getRecords();
        assert.equal(recs.length, 4); // 1000px, one every 250px
        lyr.shapes.forEach(function(shp) { assert.equal(shp.length, 1); });
        assert.deepEqual(symbol(recs[0]), {type: 'image', href: ICONS.shield.href, width: 19.2, height: 14.4});
        assert.equal(recs[0]['label-text'], '95');
        assert.equal(recs[0]['label-pos'], 'c');
        assert.equal(recs[0].dx, '0em');
        assert.equal(recs[0].dy, '0.35em');
      })

      it('leaves out a shield that is near a shield with the same text', function () {
        var layer = {id: 'shields', type: 'symbol', source: 's', 'source-layer': 'roads', layout: {
          'symbol-placement': 'line',
          'icon-image': 'shield',
          'icon-rotation-alignment': 'viewport',
          'text-rotation-alignment': 'viewport',
          'text-field': ['get', 'ref']
        }};
        // pieces of a road 60px long, 80px apart, and a parallel road 40px away
        var lyr = findLayer(styled([layer], null, [
          {path: [[0, 2048], [246, 2048]], properties: {ref: '95'}},
          {path: [[328, 2048], [573, 2048]], properties: {ref: '95'}},
          {path: [[655, 2048], [901, 2048]], properties: {ref: '95'}},
          {path: [[328, 3000], [573, 3000]], properties: {ref: '96'}},
          {path: [[0, 2212], [4096, 2212]], properties: {ref: '95'}}
        ]), 'shields');
        var refs = lyr.data.getRecords().map(function(rec) { return rec['label-text']; });
        // the long road comes first; the pieces are too close to its shields
        assert.deepEqual(refs.sort(), ['95', '95', '95', '95', '96']);
      })

      it('turns icons that are aligned with the map along their lines', function () {
        var layer = {id: 'oneway', type: 'symbol', source: 's', 'source-layer': 'roads', layout: {
          'symbol-placement': 'line',
          'icon-image': 'arrow',
          'icon-rotate': 90,
          'symbol-spacing': 100
        }};
        var lyr = findLayer(styled([layer], null, [
          {path: [[0, 1000], [4096, 1000]], properties: {id: 1}}, // eastward
          {path: [[4096, 3000], [0, 3000]], properties: {id: 2}} // westward
        ]), 'oneway');
        var transforms = lyr.data.getRecords().map(function(rec) {
          return symbol(rec).children[0].properties.transform;
        });
        assert.equal(transforms.length, 20);
        assert(transforms.includes('rotate(90)'));
        assert(transforms.includes('rotate(270)'));
      })
    })

    it('SVG output defines an icon that is drawn more than once in <defs>', async function () {
      var sym = JSON.stringify({type: 'image', href: 'data:image/png;base64,AAAA', width: 10, height: 10});
      var other = JSON.stringify({type: 'image', href: 'data:image/png;base64,BBBB', width: 10, height: 10});
      var points = [[0, 0, sym], [10, 0, sym], [20, 0, sym], [30, 0, other]].map(function(o) {
        return {type: 'Feature', properties: {'svg-symbol': o[2]}, geometry: {type: 'Point', coordinates: [o[0], o[1]]}};
      });
      var out = await api.applyCommands('-i points.json -o points.svg', {
        'points.json': {type: 'FeatureCollection', features: points}
      });
      var svg = String(out['points.svg']);
      assert.equal(svg.split('base64,AAAA').length - 1, 1);
      assert.equal((svg.match(/<use [^>]*href="#image-/g) || []).length, 3);
      assert(/<defs>[\s\S]*<image id="image-[^"]+" x="-5" y="-5" width="10" height="10" href="data:image\/png;base64,AAAA"\/>/.test(svg), svg);
      // drawn once: left where it is
      assert(/<image [^>]*href="data:image\/png;base64,BBBB"/.test(svg));
    })
  })

  describe('zoom and attributes', function () {
    it('getDisplayZoom() follows MapLibre, with 512-pixel tiles', function () {
      var metersPerPixel = WORLD / 512 / Math.pow(2, 10);
      assert(Math.abs(getDisplayZoom(metersPerPixel, 0) - 10) < 1e-9);
      assert(Math.abs(getDisplayZoom(metersPerPixel / 2, 60) - 10) < 1e-9);
    })

    it('chooseVectorTileZoom() rounds and clamps to the archive', function () {
      assert.equal(chooseVectorTileZoom(10.4, 0, 15), 10);
      assert.equal(chooseVectorTileZoom(10.6, 0, 15), 11);
      assert.equal(chooseVectorTileZoom(17.2, 0, 15), 15);
      assert.equal(chooseVectorTileZoom(-1, 2, 15), 2);
    })

    it('getAttributeFilter() keeps the name in the chosen language only', function () {
      var keep = getAttributeFilter('de');
      assert(keep('name'));
      assert(keep('kind'));
      assert(keep('name:de'));
      assert(!keep('name:fr'));
      assert(!keep('pgf:name'));
      assert(!keep('name2'));
      assert(!keep('script'));
    })
  })

  describe('sources', function () {
    it('isPMTilesPath()', function () {
      assert(isPMTilesPath('https://example.com/a.pmtiles'));
      assert(isPMTilesPath('local/file.PMTILES'));
      assert(isPMTilesPath('https://example.com/a.pmtiles?key=1'));
      assert(!isPMTilesPath('https://example.com/{z}/{x}/{y}.pbf'));
    })

    it('resolveFetchSource()', function () {
      var preset = resolveFetchSource({source: 'protomaps'});
      var custom = resolveFetchSource({source: 'data/map.pmtiles', style: 'dark'});
      assert.equal(preset.adapter, 'pmtiles');
      assert(/\/latest\.json$/.test(preset.url));
      assert(preset.attribution);
      assert.equal(custom.adapter, 'pmtiles');
      assert.equal(custom.url, 'data/map.pmtiles');
      assert.throws(function() { resolveFetchSource({source: 'protomaps', year: 2020}); }, /year/);
      assert.throws(function() { resolveFetchSource({source: 'tilezen', style: 'dark'}); }, /style/);
    })

    it('resolveFetchSource() with a style preset or a style URL', function () {
      var preset = resolveFetchSource({source: 'openfreemap'});
      assert.equal(preset.adapter, 'style');
      assert.equal(preset.url, 'https://tiles.openfreemap.org/styles/liberty');
      assert.equal(resolveFetchSource({source: 'openfreemap', style: 'Positron'}).url, 'https://tiles.openfreemap.org/styles/positron');
      assert(resolveFetchSource({source: 'openfreemap', style: 'none'}).unstyled);
      assert.throws(function() { resolveFetchSource({source: 'openfreemap', style: 'light'}); }, /Unknown style/);
      assert.throws(function() { resolveFetchSource({source: 'openfreemap', lang: 'fr'}); }, /lang=/);
      assert.equal(resolveFetchSource({source: 'https://example.com/style.json'}).adapter, 'style');
      assert.equal(resolveFetchSource({source: 'styles/map.json'}).adapter, 'style');
      assert.equal(resolveFetchSource({source: 'https://example.com/{z}/{x}/{y}.png'}).adapter, 'xyz');
      assert(resolveFetchSource({source: 'https://example.com/style.json', style: 'none'}).unstyled);
      assert.throws(function() { resolveFetchSource({source: 'https://example.com/style.json', style: 'dark'}); }, /style=/);
    })

    it('resolveUrl() resolves URLs relative to a style, keeping {z}, {x} and {y}', function () {
      assert.equal(resolveUrl('tiles/{z}/{x}/{y}.pbf', 'https://example.com/styles/a.json'),
        'https://example.com/styles/tiles/{z}/{x}/{y}.pbf');
      assert.equal(resolveUrl('https://cdn.com/{z}/{x}/{y}.pbf', 'https://example.com/a.json'), 'https://cdn.com/{z}/{x}/{y}.pbf');
      assert.equal(resolveUrl('pmtiles://https://example.com/a.pmtiles', 'https://example.com/a.json'),
        'pmtiles://https://example.com/a.pmtiles');
    })

    it('decompressTile() unzips a gzipped tile, and leaves other tiles as they are', function () {
      var bytes = new Uint8Array(encodeTile([{name: 'roads', extent: 4096, features: []}]));
      assert.deepEqual(Array.from(decompressTile(new Uint8Array(zlib.gzipSync(bytes)))), Array.from(bytes));
      assert.equal(decompressTile(bytes), bytes);
    })

    it('chooseVectorSource() picks the vector source of the most visible layers', function () {
      var style = {
        sources: {a: {type: 'vector'}, b: {type: 'vector'}, r: {type: 'raster'}},
        layers: [
          {id: 'bg', type: 'background'},
          {id: 'a1', type: 'fill', source: 'a'},
          {id: 'b1', type: 'fill', source: 'b'},
          {id: 'b2', type: 'line', source: 'b'},
          {id: 'b3', type: 'line', source: 'b', minzoom: 12},
          {id: 'r1', type: 'raster', source: 'r'}
        ]
      };
      assert.equal(chooseVectorSource(style, 10), 'b');
      assert.deepEqual(getSourceStyleLayers(style, 'a', 10).map(function(lyr) { return lyr.id; }), ['bg', 'a1']);
    })
  })

  // Four z1 tiles around lon 0, lat 0, as in a Protomaps basemap
  function makeBasemapTiles() {
    var tiles = [];
    [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(function(t) {
      var x = t[0], y = t[1];
      var a = lonLatToTileCoords(-20, -5, 1, x, y);
      var b = lonLatToTileCoords(20, 5, 1, x, y);
      var c = lonLatToTileCoords(1, 1, 1, x, y);
      var features = {
        earth: [polygonFeature([square(-64, -64, 4160, 4160)])],
        roads: [lineFeature([[a, b]], {kind: 'highway'})],
        places: []
      };
      if (c[0] >= 0 && c[0] < 4096 && c[1] >= 0 && c[1] < 4096) {
        features.places.push({type: MVT_POINT, properties: {
          kind: 'country', name: 'Testland', 'name:en': 'Testland', 'name:fr': 'Testlande', population_rank: 12, min_zoom: 2
        }, geometry: [[c]]});
      }
      tiles.push({z: 1, x: x, y: y, bytes: encodeTile(Object.keys(features).map(function(name) {
        return {name: name, extent: 4096, features: features[name]};
      }))});
    });
    return tiles;
  }

  var FRAME = '-rectangle bbox=-10,-10,10,10 name=box -proj +proj=merc -frame width=400 ';

  describe('-fetch with a PMTiles archive', function () {
    function makeArchive(metadata, opts) {
      return tmpFile('basemap.pmtiles', writePMTiles(makeBasemapTiles(), metadata, opts));
    }

    it('style=none imports the stitched source layers', async function () {
      var file = makeArchive({name: 'Test'});
      var catalog = await runCommands(FRAME + '-fetch ' + file + ' style=none');
      var earth = findCatalogLayer(catalog, 'earth');
      var roads = findCatalogLayer(catalog, 'roads');
      assert.equal(earth.shapes.length, 1);
      assert.equal(roads.shapes.length, 1);
      assert.equal(roads.shapes[0].length, 1);
      assert.deepEqual(findCatalogLayer(catalog, 'places').data.getRecords()[0].kind, 'country');
    })

    it('tiles are found through a leaf directory', async function () {
      var file = makeArchive({name: 'Test'}, {leaf: true});
      var catalog = await runCommands(FRAME + '-fetch ' + file + ' style=none');
      assert.equal(findCatalogLayer(catalog, 'earth').shapes.length, 1);
    })

    it('a file that is not a PMTiles archive is rejected', async function () {
      var file = tmpFile('bad.pmtiles', Buffer.alloc(200));
      await assert.rejects(runCommands(FRAME + '-fetch ' + file), /Not a PMTiles archive/);
    })

    // Replaces fetch() with a server of @files (by URL) that answers range
    // requests; @etag(url, requestNumber) gives each response's ETag
    function serveRanges(files, etag) {
      var original = globalThis.fetch;
      var urls = [];
      globalThis.fetch = async function(url, init) {
        var body = files[url];
        var range = init && init.headers && init.headers.Range;
        var match = range && /^bytes=(\d+)-(\d+)$/.exec(range);
        var headers = {etag: etag ? etag(url, urls.length) : null};
        urls.push(url);
        if (match && body) body = body.subarray(+match[1], +match[2] + 1);
        return {
          status: !body ? 404 : match ? 206 : 200,
          ok: !!body,
          headers: {get: function(name) { return headers[name.toLowerCase()] || null; }},
          json: async function() { return body; },
          arrayBuffer: async function() {
            return body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength);
          }
        };
      };
      return {urls: urls, restore: function() { globalThis.fetch = original; }};
    }

    it('the protomaps preset reads the archive named by its pointer', async function () {
      var server = serveRanges({
        'https://tiles.mapshaper.org/protomaps/latest.json': {url: '20261217.pmtiles'},
        'https://tiles.mapshaper.org/protomaps/20261217.pmtiles': writePMTiles(makeBasemapTiles(), {name: 'Test'})
      }, function() { return 'W/"abc"'; });
      try {
        var catalog = await runCommands(FRAME + '-fetch protomaps style=none');
        assert.equal(findCatalogLayer(catalog, 'earth').shapes.length, 1);
        assert.equal(server.urls[0], 'https://tiles.mapshaper.org/protomaps/latest.json');
        assert(server.urls.slice(1).every(function(url) { return /20261217\.pmtiles$/.test(url); }));
      } finally {
        server.restore();
      }
    })

    it('an archive that changes while it is read is an error', async function () {
      var server = serveRanges({
        'https://example.com/basemap.pmtiles': writePMTiles(makeBasemapTiles(), {name: 'Test'}, {leaf: true})
      }, function(url, i) { return i === 0 ? '"v1"' : '"v2"'; });
      try {
        await assert.rejects(runCommands(FRAME + '-fetch https://example.com/basemap.pmtiles style=none'),
          /changed while it was being read/);
      } finally {
        server.restore();
      }
    })

    it('a pointer must name an archive', async function () {
      var server = serveRanges({'https://tiles.mapshaper.org/protomaps/latest.json': {version: '4'}});
      try {
        await assert.rejects(runCommands(FRAME + '-fetch protomaps style=none'), /does not name a PMTiles archive/);
      } finally {
        server.restore();
      }
    })

    it('a Protomaps basemap is styled', async function () {
      var file = makeArchive({name: 'Protomaps Basemap', attribution: '<a href="x">&copy; OpenStreetMap</a>'});
      var catalog = await runCommands(FRAME + '-fetch ' + file + ' style=dark');
      var earth = findCatalogLayer(catalog, 'earth');
      var label = findCatalogLayer(catalog, 'places_country');
      assert(!findCatalogLayer(catalog, 'background'));
      assert(/^#/.test(earth.data.getRecords()[0].fill));
      assert(findCatalogLayer(catalog, 'roads_highway'));
      assert.equal(label.data.getRecords()[0]['label-text'], 'TESTLAND');
      assert(!('name:fr' in label.data.getRecords()[0]));
      assert(!label.data.fieldExists('style_layer'));
    })

    it('compact groups Protomaps output after source filtering and label placement', async function () {
      var file = makeArchive({name: 'Protomaps Basemap'});
      var catalog = await runCommands(FRAME + '-fetch ' + file + ' compact themes=places layers=roads');
      var rec = findCatalogLayer(catalog, 'places').data.getRecordAt(0);
      assert.equal(rec.style_layer, 'places_country');
      assert.equal(rec['label-text'], 'TESTLAND');
      assert(findCatalogLayer(catalog, 'transportation').data.getRecords().some(r => r.style_layer == 'roads_highway'));
      assert(!findCatalogLayer(catalog, 'land'));
      await assert.rejects(runCommands(FRAME + '-fetch ' + makeArchive({name: 'Test'}) + ' compact'), /compact requires a style/);
    })

    it('lang= sets the language of labels', async function () {
      var file = makeArchive({name: 'Protomaps Basemap'});
      var catalog = await runCommands(FRAME + '-fetch ' + file + ' lang=fr');
      var label = findCatalogLayer(catalog, 'places_country');
      assert.equal(label.data.getRecords()[0]['label-text'], 'TESTLANDE');
    })
    it('errors', async function () {
      var file = makeArchive({name: 'Protomaps Basemap'});
      await assert.rejects(runCommands(FRAME + '-fetch ' + file + ' style=neon'), /Unknown style/);
      await assert.rejects(runCommands(FRAME + '-fetch ' + file + ' lang=xx'), /Unsupported language/);
      await assert.rejects(runCommands(FRAME + '-fetch ' + file + ' style=none lang=fr'), /requires a style/);
      await assert.rejects(runCommands(FRAME + '-fetch ' + file + ' style=none latin-labels'), /requires a style/);
      await assert.rejects(runCommands(FRAME + '-fetch ' + file + ' lang=ja latin-labels'), /Latin script/);
      await assert.rejects(runCommands(FRAME + '-fetch ' + file + ' zoom=5'), /Zoom level 5 is not available/);
      await assert.rejects(runCommands(FRAME + '-fetch ' + file + ' max-tiles=2'), /more than the limit of 2/);
    })
  })

  describe('-fetch with a MapLibre style', function () {
    function makeStyle(source) {
      return {
        version: 8,
        sources: {
          basemap: source,
          shading: {type: 'raster', tiles: ['https://example.com/shading/{z}/{x}/{y}.png']}
        },
        layers: [
          {id: 'bg', type: 'background', paint: {'background-color': '#eeeeee'}},
          {id: 'land', type: 'fill', source: 'basemap', 'source-layer': 'earth', paint: {'fill-color': '#cceecc'}},
          {id: 'highways', type: 'line', source: 'basemap', 'source-layer': 'roads',
            filter: ['==', ['get', 'kind'], 'highway'], paint: {'line-color': '#ff0000'}},
          {id: 'countries', type: 'symbol', source: 'basemap', 'source-layer': 'places',
            layout: {'text-field': ['get', 'name'], 'text-size': 12}},
          {id: 'hillshade', type: 'raster', source: 'shading'}
        ]
      };
    }

    // Replaces fetch() with a server of the files in @files, by URL
    function stubFetch(files) {
      var original = globalThis.fetch;
      var urls = [];
      globalThis.fetch = async function(url) {
        var body = files[url];
        urls.push(url);
        return {
          status: body ? 200 : 404,
          ok: !!body,
          headers: {get: function() { return null; }},
          json: async function() { return body; },
          arrayBuffer: async function() {
            return body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength);
          }
        };
      };
      return {urls: urls, restore: function() { globalThis.fetch = original; }};
    }

    function checkStyledLayers(catalog) {
      assert.equal(findCatalogLayer(catalog, 'land').data.getRecords()[0].fill, '#cceecc');
      assert.equal(findCatalogLayer(catalog, 'highways').data.getRecords()[0].stroke, '#ff0000');
      assert.equal(findCatalogLayer(catalog, 'countries').data.getRecords()[0]['label-text'], 'Testland');
      assert(findCatalogLayer(catalog, 'bg'));
      assert(!findCatalogLayer(catalog, 'hillshade'));
    }

    it('a local style draws the tiles of a pmtiles:// source', async function () {
      var archive = tmpFile('basemap.pmtiles', writePMTiles(makeBasemapTiles(), {name: 'Test'}));
      var style = tmpFile('style.json', JSON.stringify(makeStyle({type: 'vector', url: 'pmtiles://' + archive})));
      checkStyledLayers(await runCommands(FRAME + '-fetch ' + style));
    })

    it('compact preserves the background, road drawing order and optional style fields in SVG', async function () {
      var archive = tmpFile('basemap.pmtiles', writePMTiles(makeBasemapTiles(), {name: 'Test'}));
      var style = makeStyle({type: 'vector', url: 'pmtiles://' + archive});
      style.layers.splice(2, 0, {id: 'outline', type: 'line', source: 'basemap', 'source-layer': 'roads',
        paint: {'line-color': '#111111', 'line-width': 5}});
      style.layers[3].paint['line-dasharray'] = [3, 2];
      var file = tmpFile('style.json', JSON.stringify(style));
      var catalog = await runCommands(FRAME + '-fetch ' + file + ' compact');
      var roads = findCatalogLayer(catalog, 'transportation');
      var dataset = catalog.getLayers().find(o => o.layer == roads).dataset;
      var land = findCatalogLayer(catalog, 'land');
      assert.deepEqual(land.data.getRecords().map(r => r.style_layer), ['bg', 'land']);
      assert(roads.data.fieldExists('stroke-dasharray'));
      var paths = internal.exportLayerForSVG(roads, dataset, {}).children;
      assert.deepEqual(paths.map(p => p.properties.stroke), ['#111111', '#ff0000']);
      assert.equal(paths[0].properties['stroke-dasharray'], undefined);
      assert.equal(paths[1].properties['stroke-dasharray'], '3 2');
      var packed = await internal.exportPackedDatasets([dataset], {});
      var restored = (await internal.unpackSessionData(packed[0].content)).datasets[0];
      var saved = findLayer(restored, 'transportation');
      assert.equal(saved.batch_field, 'style_layer');
      assert.deepEqual(saved.data.getRecords().map(r => r.style_layer), ['outline', 'highways']);
    })

    it('a style URL draws the tiles listed in its TileJSON, which may be gzipped', async function () {
      var files = {
        'https://example.com/styles/basic.json': makeStyle({type: 'vector', url: '../tiles.json'}),
        'https://example.com/tiles.json': {tiles: ['tiles/{z}/{x}/{y}.pbf'], minzoom: 0, maxzoom: 1}
      };
      makeBasemapTiles().forEach(function(t) {
        files['https://example.com/tiles/1/' + t.x + '/' + t.y + '.pbf'] = t.x === 0 ? zlib.gzipSync(t.bytes) : t.bytes;
      });
      var server = stubFetch(files);
      try {
        checkStyledLayers(await runCommands(FRAME + '-fetch https://example.com/styles/basic.json'));
        assert.equal(server.urls.filter(function(url) { return /\.pbf$/.test(url); }).length, 4);
        server.urls.length = 0;
        var catalog = await runCommands(FRAME + '-fetch https://example.com/styles/basic.json style=none');
        assert(findCatalogLayer(catalog, 'earth'));
        assert(!findCatalogLayer(catalog, 'land'));
        await assert.rejects(runCommands(FRAME + '-fetch https://example.com/styles/basic.json zoom=3'),
          /Zoom level 3 is not available/);
        await assert.rejects(runCommands(FRAME + '-fetch https://example.com/missing.json'), /Style not found/);
      } finally {
        server.restore();
      }
    })

    it('a document without sources and layers is not a style', async function () {
      var file = tmpFile('data.json', JSON.stringify({type: 'FeatureCollection', features: []}));
      await assert.rejects(runCommands(FRAME + '-fetch ' + file), /is not a MapLibre style/);
    })
  })
})
