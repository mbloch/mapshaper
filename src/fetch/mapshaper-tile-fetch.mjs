import { runningInBrowser } from '../mapshaper-env';
import require from '../mapshaper-require';
import { endProgress, progress, stop } from '../utils/mapshaper-logging';
import { getRequestSignal, interruptibleDelay, stopIfInterrupted } from '../utils/mapshaper-interrupt';
import { getProgressMeter } from '../utils/mapshaper-progress-meter';
import { decodeBsqTile, decodeElevationPixels } from './mapshaper-elevation-decoding';
import { usesBBoxToken } from './mapshaper-fetch-sources';
import { getTileRangeMercatorBBox, wrapTileX } from './mapshaper-tile-math';
import { decodeWebP, isWebP } from './mapshaper-webp-decoder';

export var ELEVATION_NODATA = -32768;

export var CONCURRENCY = 6;
var RETRIES = 3;
var RETRY_DELAY = 1000; // ms, doubled after each retry
var TIMEOUT = 60000; // ms per request
// when the progress line decides which percentages to show (see getProgressMeter())
var FETCH_MARKS_TIME = 5000;

// Fetches the tiles in @range and composites them into one grid in Web
// Mercator: a Float32 grid of elevations, or for imagery (encoding "rgb") an
// RGB grid whose coverage mask excludes missing tiles and transparent pixels.
// @signal optional AbortSignal that stops the fetch
// Returns {grid, missing, headerValues}
export async function fetchTileMosaic(source, range, signal) {
  var tileSize = source.tile_size;
  var cols = range.x1 - range.x0 + 1;
  var rows = range.y1 - range.y0 + 1;
  var width = cols * tileSize;
  var height = rows * tileSize;
  var imagery = source.encoding == 'rgb';
  var samples = imagery ? new Uint8Array(width * height * 3) :
    new Float32Array(width * height).fill(ELEVATION_NODATA);
  var coverage = imagery ? new Uint8Array(width * height) : null;
  var bbox = getTileRangeMercatorBBox(range);
  var jobs = [];
  var missing = 0;
  var headerValues = [];
  var x, y;
  for (y = range.y0; y <= range.y1; y++) {
    for (x = range.x0; x <= range.x1; x++) {
      jobs.push({x: x, y: y});
    }
  }
  var failed = 0, failure = null, fetched = 0;
  var meter = getProgressMeter({steps: true, marksTime: FETCH_MARKS_TIME}), t0 = Date.now();
  try {
    await runWithConcurrency(jobs, CONCURRENCY, fetchJob);
    if (failed < jobs.length && !(signal && signal.aborted)) progress(meter.finish(Date.now() - t0));
  } finally {
    endProgress();
  }
  stopIfInterrupted(signal);
  if (failed == jobs.length) {
    stop('Unable to fetch', failure.url + ' (' + failure.error + ')' +
      (runningInBrowser() ? '. Possible causes include no network connection, or a server that does not allow cross-domain requests (CORS).' : ''));
  }
  return {
    grid: {
      width: width,
      height: height,
      bands: imagery ? 3 : 1,
      pixelType: imagery ? 'uint8' : 'float32',
      samples: samples,
      sampleBands: imagery ? [0, 1, 2] : [0],
      nodata: imagery ? null : ELEVATION_NODATA,
      // elevation tiles are decoded to meters
      verticalUnits: imagery ? undefined : 'm',
      coverage: coverage,
      bbox: bbox,
      transform: [
        (bbox[2] - bbox[0]) / width, 0, bbox[0],
        0, -(bbox[3] - bbox[1]) / height, bbox[3]
      ]
    },
    missing: missing,
    failed: failed,
    failure: failure,
    headerValues: headerValues
  };

  async function fetchJob(job) {
    var url = getTileUrl(source, range.z, wrapTileX(job.x, range.z), job.y);
    var tile, x0, y0;
    if (signal && signal.aborted) return;
    tile = await fetchTile(url, source, signal);
    if (signal && signal.aborted) return;
    progress(meter.dot() + meter.update(Date.now() - t0, ++fetched / jobs.length));
    if (!tile) {
      if (!imagery && range.z <= source.sea_level_max_zoom) {
        fillTile(0, tileSize, samples, width, (job.x - range.x0) * tileSize, (job.y - range.y0) * tileSize);
      } else {
        missing++;
      }
      return;
    }
    if (tile.error) {
      failed++;
      failure = failure || tile;
      return;
    }
    if (tile.header) headerValues.push(tile.header);
    if (tile.width != tileSize || tile.height != tileSize) {
      stop('Expected ' + tileSize + 'x' + tileSize + ' pixel tiles, received ' +
        tile.width + 'x' + tile.height + ' from', url);
    }
    x0 = (job.x - range.x0) * tileSize;
    y0 = (job.y - range.y0) * tileSize;
    if (imagery) {
      copyImageTile(tile.rgba, tileSize, samples, coverage, width, x0, y0);
    } else {
      copyTile(tile.elevations || decodeElevationPixels(tile.rgba, source.encoding, ELEVATION_NODATA),
        tileSize, samples, width, x0, y0);
    }
  }
}

function copyImageTile(rgba, tileSize, dest, coverage, destWidth, x0, y0) {
  var x, y, src, i;
  for (y = 0; y < tileSize; y++) {
    src = y * tileSize * 4;
    i = (y0 + y) * destWidth + x0;
    for (x = 0; x < tileSize; x++, src += 4, i++) {
      if (rgba[src + 3] === 0) continue;
      dest[i * 3] = rgba[src];
      dest[i * 3 + 1] = rgba[src + 1];
      dest[i * 3 + 2] = rgba[src + 2];
      coverage[i] = 1;
    }
  }
}

export function getTileUrl(source, z, x, y) {
  var row = source.scheme == 'tms' ? Math.pow(2, z) - 1 - y : y;
  var url = source.url;
  if (usesBBoxToken(url)) {
    url = url.replace('{bbox-epsg-3857}', getTileRangeMercatorBBox({z: z, x0: x, x1: x, y0: y, y1: y}).join(','));
  }
  return url.replace('{z}', z).replace('{x}', x).replace('{y}', row);
}

function copyTile(elev, tileSize, dest, destWidth, x0, y0) {
  for (var y = 0; y < tileSize; y++) {
    dest.set(elev.subarray(y * tileSize, (y + 1) * tileSize), (y0 + y) * destWidth + x0);
  }
}

function fillTile(value, tileSize, dest, destWidth, x0, y0) {
  for (var y = 0; y < tileSize; y++) {
    var i = (y0 + y) * destWidth + x0;
    dest.fill(value, i, i + tileSize);
  }
}

// Returns {rgba, width, height, header} ({elevations, ...} for bsq tiles),
// null if the tile does not exist (or @signal aborted), or {url, error} if it
// could not be fetched
async function fetchTile(url, source, signal) {
  return fetchWithRetries(url, null, source.retries, signal, async function(resp) {
    var buf = await resp.arrayBuffer();
    var decoded = source.encoding == 'bsq' ?
      decodeBsqTile(buf, source.tile_size, ELEVATION_NODATA) :
      await decodeImage(buf);
    decoded.header = source.sources_header && resp.headers && resp.headers.get ?
      resp.headers.get(source.sources_header) : null;
    return decoded;
  });
}

// Fetches @url, retrying after errors, and returns what @read(response)
// returns. An error thrown by @read is retried, like a network error.
// @init optional options for fetch()
// @retries number of retries (default 3)
// Returns null if the resource does not exist (or @signal aborted), or
// {url, error} if it could not be fetched
export async function fetchWithRetries(url, init, retries, signal, read) {
  var resp, err, request;
  // (null >= 0 is true)
  if (retries === null || !(retries >= 0)) retries = RETRIES;
  if (typeof fetch != 'function') {
    stop('Fetching data requires a JavaScript runtime with fetch() (Node 18 or later)');
  }
  for (var attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) await interruptibleDelay(RETRY_DELAY * Math.pow(2, attempt - 1), signal);
    if (signal && signal.aborted) return null;
    request = getRequestSignal(signal, TIMEOUT);
    try {
      resp = await fetch(url, Object.assign({}, init, request.signal ? {signal: request.signal} : null));
      // S3 answers 403 for missing keys; the Planetary Computer answers 204 for empty tiles
      if (resp.status == 404 || resp.status == 403 || resp.status == 204) return null;
      if (!resp.ok) throw new Error('HTTP status ' + resp.status);
      return await read(resp);
    } catch(e) {
      if (signal && signal.aborted) return null;
      err = request.timedOut() ? new Error('no response after ' + TIMEOUT / 1000 + ' seconds') : e;
    } finally {
      request.end();
    }
  }
  return {url: url, error: err && err.message || String(err)};
}

// Decodes a PNG, JPEG or WebP image -> {rgba, width, height}
export async function decodeImage(buf) {
  var head = new Uint8Array(buf, 0, Math.min(buf.byteLength, 16));
  var webp = isWebP(head);
  var jpeg = head[0] == 0xFF && head[1] == 0xD8;
  var png, image;
  if (runningInBrowser()) {
    return decodeImageInBrowser(buf, webp ? 'image/webp' : jpeg ? 'image/jpeg' : 'image/png');
  }
  if (webp) return decodeWebP(buf);
  if (jpeg) {
    image = require('jpeg-js').decode(Buffer.from(buf), {useTArray: true});
    return {rgba: image.data, width: image.width, height: image.height};
  }
  png = require('pngjs').PNG.sync.read(Buffer.from(buf));
  return {rgba: png.data, width: png.width, height: png.height};
}

// Color management would alter the encoded elevation values, so it is
// turned off.
async function decodeImageInBrowser(buf, type) {
  var blob = new Blob([buf], {type: type});
  var bitmap = await createImageBitmap(blob, {colorSpaceConversion: 'none', premultiplyAlpha: 'none'});
  var w = bitmap.width, h = bitmap.height;
  var canvas = typeof OffscreenCanvas != 'undefined' ? new OffscreenCanvas(w, h) : document.createElement('canvas');
  var ctx, data;
  canvas.width = w;
  canvas.height = h;
  ctx = canvas.getContext('2d', {willReadFrequently: true});
  ctx.drawImage(bitmap, 0, 0);
  data = ctx.getImageData(0, 0, w, h).data;
  if (bitmap.close) bitmap.close();
  return {rgba: data, width: w, height: h};
}

export async function runWithConcurrency(items, limit, fn) {
  var next = 0;
  var workers = [];
  for (var i = 0; i < Math.min(limit, items.length); i++) {
    workers.push(worker());
  }
  await Promise.all(workers);

  async function worker() {
    while (next < items.length) {
      await fn(items[next++]);
    }
  }
}
