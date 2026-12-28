import { expect, test } from '@playwright/test';
import fs from 'fs';
import path from 'path';

// Tests the library in browser/ (built from src/browser/mapshaper-browser.mjs),
// which isn't part of the web UI
var ORIGIN = 'http://library.test';
var CONTENT_TYPES = {'.mjs': 'text/javascript', '.wasm': 'application/wasm'};

test.beforeEach(async function({context, page}) {
  await context.route(ORIGIN + '/**', function(route) {
    var name = path.basename(new URL(route.request().url()).pathname);
    if (!name) return route.fulfill({contentType: 'text/html', body: '<!doctype html>'});
    return route.fulfill({
      contentType: CONTENT_TYPES[path.extname(name)],
      body: fs.readFileSync(path.join('browser', name))
    });
  });
  await page.goto(ORIGIN + '/');
});

// Returns the names of the files that were loaded while running the commands
async function convert(page, format, file) {
  var files = [];
  page.on('request', function(req) {
    files.push(path.basename(req.url()));
  });
  var output = await page.evaluate(async function([format, file]) {
    var {applyCommands} = await import('/mapshaper.mjs');
    var point = {type: 'Feature', properties: {name: 'a'}, geometry: {type: 'Point', coordinates: [2, 1]}};
    var tmp = await applyCommands('-i in.json -o ' + file + ' ' + format, {'in.json': point});
    var out = await applyCommands('-i ' + file + ' -o out.json', tmp);
    return JSON.parse(out['out.json']).features[0];
  }, [format, file]);
  expect(output.properties.name).toBe('a');
  expect(output.geometry.coordinates).toEqual([2, 1]);
  return files;
}

test('optional libraries are only loaded when they are needed', async function({page}) {
  var files = await convert(page, 'format=shapefile', 'tmp.zip');
  expect(files).not.toContain('geopackage.mjs');
  expect(files).not.toContain('geoparquet.mjs');
  expect(await page.evaluate(() => 'mapshaper' in window || 'modules' in window)).toBe(false);
});

test('GeoPackage', async function({page}) {
  expect(await convert(page, '', 'tmp.gpkg')).toContain('sql-wasm.wasm');
});

test('GeoParquet', async function({page}) {
  expect(await convert(page, 'compression=zstd', 'tmp.parquet')).toContain('zstd.wasm');
});

test('EPSG codes', async function({page}) {
  var coords = await page.evaluate(async function() {
    var {applyCommands} = await import('/mapshaper.mjs');
    var out = await applyCommands('-i in.json -proj EPSG:3857 -o out.json', {'in.json': {type: 'Point', coordinates: [180, 0]}});
    return JSON.parse(out['out.json']).geometries[0].coordinates;
  });
  expect(coords[0]).toBeCloseTo(20037508.34, 1);
});
