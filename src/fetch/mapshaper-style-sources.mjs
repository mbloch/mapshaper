import require from '../mapshaper-require';
import { runningInBrowser } from '../mapshaper-env';
import { gunzipSync, isGzipped } from '../io/mapshaper-gzip';
import { stop, warn } from '../utils/mapshaper-logging';
import { stopIfInterrupted } from '../utils/mapshaper-interrupt';
import { fetchWithRetries, getTileUrl } from './mapshaper-tile-fetch';
import { openPMTiles } from './mapshaper-pmtiles';
import { styleLayerIsVisible } from './mapshaper-maplibre-style';

// A MapLibre style (https://maplibre.org/maplibre-style-spec/) and the vector
// tiles it draws. The tiles of a style's source are listed in a TileJSON
// document, listed in the style itself, or kept in a PMTiles archive
// (a pmtiles:// URL).

// Tile servers for apps ask for a few requests at a time (e.g. OpenFreeMap
// allows 4 for downloads); a PMTiles archive is a single file on a CDN
var TILE_SERVER_CONCURRENCY = 4;
// a browser sends its own User-Agent
var USER_AGENT = 'mapshaper (https://github.com/mbloch/mapshaper)';
// spec defaults of a vector source
var DEFAULT_MIN_ZOOM = 0;
var DEFAULT_MAX_ZOOM = 22;

// @url URL or (outside a browser) path of a style document
export async function loadStyleDocument(url, signal) {
  var style;
  if (/^https?:\/\//i.test(url)) {
    style = await fetchWithRetries(url, getRequestInit(), null, signal, function(resp) {
      return resp.json();
    });
    stopIfInterrupted(signal);
    if (!style) stop('Style not found:', url);
    if (style.error) stop('Unable to load the style at', url + ' (' + style.error + ')');
  } else if (runningInBrowser()) {
    stop('A style must be given as a URL');
  } else {
    style = readLocalJson(url);
  }
  validateStyleDocument(style, url);
  return style;
}

function readLocalJson(path) {
  var fs = require('fs');
  if (!fs.existsSync(path)) stop('File not found:', path);
  try {
    return JSON.parse(fs.readFileSync(path, 'utf8'));
  } catch(e) {
    stop('Unable to read', path + ' (' + e.message + ')');
  }
}

export function validateStyleDocument(style, url) {
  if (!style || typeof style != 'object' || !Array.isArray(style.layers) || !style.sources) {
    stop(url, 'is not a MapLibre style (a style has "sources" and "layers")');
  }
}

// The id of the vector source drawn by the most visible layers of @style
export function chooseVectorSource(style, zoom) {
  var counts = new Map();
  var best = null;
  style.layers.forEach(function(lyr) {
    var src = lyr.source && style.sources[lyr.source];
    if (!src || src.type != 'vector' || !styleLayerIsVisible(lyr, zoom)) return;
    counts.set(lyr.source, (counts.get(lyr.source) || 0) + 1);
  });
  counts.forEach(function(n, id) {
    if (!best || n > counts.get(best)) best = id;
  });
  if (!best) stop('The style has no vector tile layers at this zoom');
  return best;
}

// The layers of @style that draw source @sourceId, and its background
export function getSourceStyleLayers(style, sourceId, zoom) {
  var skipped = [];
  var layers = style.layers.filter(function(lyr) {
    if (lyr.type == 'background' || lyr.source == sourceId) return true;
    if (styleLayerIsVisible(lyr, zoom)) skipped.push(lyr.id);
    return false;
  });
  if (skipped.length > 0) {
    warn('Style layers that draw other sources are left out: ' + skipped.join(', '));
  }
  return layers;
}

// Opens the vector tiles of a style source
// @def the source in the style
// @styleUrl URL or path of the style, for resolving relative URLs
// Returns {minZoom, maxZoom, tileType, attribution, concurrency, getTile(z, x, y), close()}
// getTile() resolves to the tile's (decompressed) bytes, null if there is no
// such tile, or {error} if it could not be fetched
export async function openStyleSource(def, styleUrl, signal) {
  var url = def.url ? resolveUrl(def.url, styleUrl) : null;
  var tilejson;
  if (url && /^pmtiles:\/\//i.test(url)) {
    return openArchiveSource(url.replace(/^pmtiles:\/\//i, ''), signal);
  }
  if (url && /^mapbox:\/\//i.test(url)) {
    stop('Mapbox sources (mapbox:// URLs) are not supported');
  }
  if (url && isPMTilesUrl(url)) {
    return openArchiveSource(url, signal);
  }
  tilejson = url ? await loadTileJSON(url, signal) : def;
  if (!Array.isArray(tilejson.tiles) || tilejson.tiles.length === 0) {
    stop('The style\'s vector source has no tile URLs');
  }
  return openTileServerSource(Object.assign({}, def, tilejson), url || styleUrl, signal);
}

function isPMTilesUrl(url) {
  return /\.pmtiles(\?.*)?$/i.test(url);
}

// A PMTiles archive, opened like a style source (see openStyleSource())
// @path path or URL of the archive, or the URL of a pointer to it (see
//   loadArchivePointer())
export async function openArchiveSource(path, signal) {
  var archive;
  if (isPointerUrl(path)) path = await loadArchivePointer(path, signal);
  archive = await openPMTiles(path, signal);
  return {
    minZoom: archive.header.minZoom,
    maxZoom: archive.header.maxZoom,
    tileType: archive.header.tileType,
    attribution: archive.metadata.attribution || null,
    metadata: archive.metadata,
    getTile: archive.getTile,
    close: archive.close
  };
}

function isPointerUrl(url) {
  return /^https?:\/\/.*\.json(\?.*)?$/i.test(url);
}

// A pointer is a JSON document like {"url": "20261217.pmtiles"}, naming the
// current version of an archive (relative to the pointer's URL). Each version
// is a new file, so an update doesn't change a file that is being read.
// Returns the archive's URL
async function loadArchivePointer(url, signal) {
  var pointer = await fetchWithRetries(url, getRequestInit(), null, signal, function(resp) {
    return resp.json();
  });
  stopIfInterrupted(signal);
  if (!pointer) stop('Tile source not found:', url);
  if (pointer.error) stop('Unable to load the tile source at', url + ' (' + pointer.error + ')');
  if (typeof pointer.url != 'string' || !pointer.url) {
    stop(url, 'does not name a PMTiles archive');
  }
  return resolveUrl(pointer.url, url);
}

async function loadTileJSON(url, signal) {
  var tilejson = await fetchWithRetries(url, getRequestInit(), null, signal, function(resp) {
    return resp.json();
  });
  stopIfInterrupted(signal);
  if (!tilejson) stop('Tile source not found:', url);
  if (tilejson.error) stop('Unable to load the tile source at', url + ' (' + tilejson.error + ')');
  return tilejson;
}

// @tilejson {tiles, minzoom, maxzoom, scheme, attribution}
// @baseUrl URL that relative tile URLs are relative to
function openTileServerSource(tilejson, baseUrl, signal) {
  var template = resolveUrl(tilejson.tiles[0], baseUrl);
  var source = {url: template, scheme: tilejson.scheme == 'tms' ? 'tms' : 'xyz'};
  var init = getRequestInit();
  if (!/^https?:\/\//i.test(template)) {
    stop('Unsupported tile URL:', template);
  }
  return {
    minZoom: tilejson.minzoom >= 0 ? tilejson.minzoom : DEFAULT_MIN_ZOOM,
    maxZoom: tilejson.maxzoom >= 0 ? tilejson.maxzoom : DEFAULT_MAX_ZOOM,
    tileType: 'mvt',
    attribution: tilejson.attribution || null,
    concurrency: TILE_SERVER_CONCURRENCY,
    getTile: function(z, x, y) {
      return fetchWithRetries(getTileUrl(source, z, x, y), init, null, signal, async function(resp) {
        return decompressTile(new Uint8Array(await resp.arrayBuffer()));
      });
    },
    close: function() {}
  };
}

// Some servers send gzipped tiles without a Content-Encoding header, so
// fetch() leaves them compressed
export function decompressTile(bytes) {
  return isGzipped(bytes) ? gunzipSync(bytes) : bytes;
}

// Resolves a URL relative to a style or TileJSON URL, keeping the braces of
// tokens like {z}, which URL() would escape
export function resolveUrl(url, base) {
  if (/^[a-z][a-z0-9+.-]*:/i.test(url) || !base || !/^https?:\/\//i.test(base)) return url;
  return new URL(url, base).href.replace(/%7B/gi, '{').replace(/%7D/gi, '}');
}

export function getRequestInit() {
  return runningInBrowser() ? null : {headers: {'User-Agent': USER_AGENT}};
}
