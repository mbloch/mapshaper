import { decodeMVT } from './mapshaper-mvt';
import { chooseVectorSource, getSourceStyleLayers, loadStyleDocument, openArchiveSource,
  openStyleSource } from './mapshaper-style-sources';
import { stitchVectorTiles } from './mapshaper-vector-tile-stitch';
import { applyMapLibreStyle, styleLayerIsVisible } from './mapshaper-maplibre-style';
import { compactBasemapLayers } from './mapshaper-compact-basemap';
import { loadVectorStyleLibs } from './mapshaper-vector-style-libs';
import { loadSprite } from './mapshaper-sprites';
import { CONCURRENCY, runWithConcurrency } from './mapshaper-tile-fetch';
import { PROTOMAPS_SPRITE_URL, PROTOMAPS_STYLES } from './mapshaper-fetch-sources';
import { checkTileLayers, getTileLayerFilter } from './mapshaper-fetch-layers';
import { getLatinProtomapsLayers, getLatinStyleLayers } from './mapshaper-latin-labels';
import { countTiles, getTileRange, wrapTileX, WEB_MERCATOR_RADIUS } from './mapshaper-tile-math';
import { crsHaveSameTransform, parseCrsString, setDatasetCrsInfo } from '../crs/mapshaper-projections';
import { projectDataset } from '../commands/mapshaper-proj';
import { clipLayersByBBox } from '../commands/mapshaper-clip-erase';
import { dissolveArcs } from '../paths/mapshaper-arc-dissolve';
import { DataTable } from '../datatable/mapshaper-data-table';
import { endProgress, message, progress, stop, warn } from '../utils/mapshaper-logging';
import { stopIfInterrupted } from '../utils/mapshaper-interrupt';
import { getProgressMeter } from '../utils/mapshaper-progress-meter';

// Fetches vector tiles from a PMTiles archive or the source of a MapLibre
// style, joins them into whole features and converts them into styled layers
// (with the style, or for a Protomaps basemap, a Protomaps style).

var DEFAULT_LANG = 'en';
// A map frame needs a dozen or so tiles; the tiles of a city at high zooms
// hold tens of thousands of features each
var DEFAULT_MAX_TILES = 200;
// MapLibre draws vector tiles at 512 pixels; zoom levels are defined for that size
var TILE_SIZE = 512;
var WORLD_SIZE = 2 * Math.PI * WEB_MERCATOR_RADIUS;
var FETCH_MARKS_TIME = 5000;

// @source a PMTiles archive, or a MapLibre style (see resolveFetchSource())
// @extent see getFetchExtent()
// @lonLatBbox lon-lat bounds of the extent
// Returns a dataset in the extent's coordinate system
export async function fetchVectorTileDataset(source, extent, lonLatBbox, opts, signal) {
  var centerLat = (lonLatBbox[1] + lonLatBbox[3]) / 2;
  var zoom = getDisplayZoom(extent.frameMetersPerPixel, centerLat);
  var style = null, sourceId, tiles, styleName, stylePromise, filter;
  if (source.adapter == 'style') {
    style = await loadStyleDocument(source.url, signal);
    sourceId = chooseVectorSource(style, zoom);
    tiles = await openStyleSource(style.sources[sourceId], source.url, signal);
  } else {
    tiles = await openArchiveSource(source.url, signal);
  }
  try {
    filter = getTileLayerFilter(opts.layers, opts.themes,
      source.schema || (isProtomapsBasemap(tiles.metadata) ? 'protomaps' : null));
    if (style) {
      stylePromise = source.unstyled ? null :
        loadStyleLayers(style, getSourceStyleLayers(style, sourceId, zoom), source.url, zoom, opts, signal);
    } else {
      styleName = getStyleName(source, opts, tiles.metadata);
      stylePromise = styleName == 'none' ? null : loadProtomapsStyle(styleName, opts, zoom, signal);
    }
    return await fetchStyledTiles(tiles, stylePromise, filter, source, extent, lonLatBbox, zoom, opts, signal);
  } finally {
    tiles.close();
  }
}

// @tiles see openStyleSource()
// @stylePromise resolves to {layers, spec, sprite}, or null for unstyled layers
// @filter the tile layers to keep (see getTileLayerFilter()), or null
async function fetchStyledTiles(tiles, stylePromise, filter, source, extent, lonLatBbox, zoom, opts, signal) {
  var maxTiles = opts.max_tiles > 0 ? opts.max_tiles : DEFAULT_MAX_TILES;
  var z, range, tileCount, tileList, dataset, style;
  // the style loads while tiles are fetched; an error is reported when it is awaited
  if (stylePromise) stylePromise.catch(function() {});
  if (tiles.tileType != 'mvt') {
    stop('This archive contains ' + tiles.tileType + ' tiles. Only vector tiles (MVT) are supported');
  }
  z = opts.zoom >= 0 ? opts.zoom : chooseVectorTileZoom(zoom, tiles.minZoom, tiles.maxZoom);
  if (z < tiles.minZoom || z > tiles.maxZoom) {
    stop('Zoom level', z, 'is not available. Use a zoom from', tiles.minZoom, 'to', tiles.maxZoom);
  }
  range = getTileRange(lonLatBbox, z);
  tileCount = countTiles(range);
  if (tileCount > maxTiles) {
    stop('This would fetch ' + tileCount + ' tiles at zoom ' + z + ', more than the limit of ' + maxTiles +
      '. Fetch a smaller area, use a lower zoom= value, or raise max-tiles=');
  }
  message('Fetching ' + tileCount + ' tile' + (tileCount == 1 ? '' : 's') + ' at zoom ' + z +
    ' from ' + (source.title || source.url));
  tileList = await fetchTiles(tiles, range, filter, signal);
  dataset = stitchVectorTiles(tileList);
  projectToExtent(dataset, extent);
  clipToExtent(dataset, extent.bbox);
  if (stylePromise) {
    style = await stylePromise;
    stopIfInterrupted(signal);
    dataset = applyMapLibreStyle(dataset, filter ? filterStyleLayers(style.layers, filter) : style.layers, style.spec, {
      zoom: zoom,
      bbox: extent.bbox,
      frame: getLabelFrame(extent),
      allowOverlaps: !!opts.allow_overlaps,
      keepAttribute: getAttributeFilter(opts.lang || DEFAULT_LANG),
      sprite: style.sprite
    });
    if (opts.compact) dataset.layers = compactBasemapLayers(dataset.layers, style.layers);
  }
  // remove arcs that are no longer used (e.g. outside the extent)
  if (dataset.arcs) dissolveArcs(dataset);
  setDatasetCrsInfo(dataset, extent.crsInfo);
  if (dataset.layers.length === 0) {
    stop('No features were found for this area');
  }
  // a preset's attribution is reported by the caller
  if (!source.attribution && tiles.attribution) {
    warn('This data requires attribution: ' + stripHtml(tiles.attribution));
  }
  return dataset;
}

// '<a href="...">&copy; OpenStreetMap</a>' -> '© OpenStreetMap'
function stripHtml(str) {
  return String(str).replace(/<[^>]*>/g, '').replace(/&copy;/g, '©').replace(/&amp;/g, '&').trim();
}

// The zoom of a MapLibre map at the scale of the extent
export function getDisplayZoom(metersPerPixel, lat) {
  return Math.log(WORLD_SIZE * Math.cos(lat * Math.PI / 180) / (TILE_SIZE * metersPerPixel)) / Math.LN2;
}

// MapLibre uses tiles of the nearest zoom, and enlarges the tiles of the
// archive's highest zoom at higher zooms
export function chooseVectorTileZoom(displayZoom, minZoom, maxZoom) {
  return Math.max(minZoom, Math.min(maxZoom, Math.round(displayZoom)));
}

function getStyleName(source, opts, metadata) {
  var name = opts.style ? String(opts.style).toLowerCase() : source.style ||
    (isProtomapsBasemap(metadata) ? PROTOMAPS_STYLES[0] : 'none');
  if (name != 'none' && !PROTOMAPS_STYLES.includes(name)) {
    stop('Unknown style:', opts.style + '.', 'Available styles:', PROTOMAPS_STYLES.concat('none').join(', '));
  }
  if (opts.lang && name == 'none') {
    stop('lang= requires a style');
  }
  if (opts.latin_labels && name == 'none') {
    stop('latin-labels requires a style');
  }
  if (opts.compact && name == 'none') {
    stop('compact requires a style');
  }
  return name;
}

function isProtomapsBasemap(metadata) {
  return !!metadata && /protomaps/i.test(metadata.name || '');
}

// Returns {layers, spec, sprite}; sprite is null if no visible layer has icons,
// or the sprite could not be loaded
async function loadProtomapsStyle(styleName, opts, zoom, signal) {
  var libs = await loadVectorStyleLibs();
  var layers = getProtomapsStyleLayers(libs.basemaps, styleName, opts.lang, !!opts.latin_labels);
  var sprite = styleHasIcons(layers, zoom) ? await loadSprite(PROTOMAPS_SPRITE_URL + styleName, null, signal) : null;
  return {layers: layers, spec: libs.spec, sprite: sprite};
}

// @style a MapLibre style document
// @layers the style's layers that draw the fetched tiles
// @styleUrl URL or path of the style; its sprite URL may be relative to it
async function loadStyleLayers(style, layers, styleUrl, zoom, opts, signal) {
  var libs = await loadVectorStyleLibs();
  var base = /^https?:\/\//i.test(styleUrl) ? styleUrl : null;
  var sprite = style.sprite && styleHasIcons(layers, zoom) ? await loadSprite(style.sprite, base, signal) : null;
  var latin;
  if (opts.latin_labels) {
    latin = getLatinStyleLayers(layers);
    if (latin.changed === 0 && layers.some(function(lyr) { return lyr.layout && lyr.layout['text-field']; })) {
      warn('latin-labels had no effect: the labels of this style do not use the name:latin and name:nonlatin fields of the OpenMapTiles schema');
    }
    layers = latin.layers;
  }
  return {layers: layers, spec: libs.spec, sprite: sprite};
}

export function styleHasIcons(layers, zoom) {
  return layers.some(function(lyr) {
    return lyr.type == 'symbol' && !!lyr.layout && !!lyr.layout['icon-image'] && styleLayerIsVisible(lyr, zoom);
  });
}

function getProtomapsStyleLayers(basemaps, styleName, lang, latin) {
  var pairs = basemaps.language_script_pairs || [];
  var pair, layers;
  lang = lang || DEFAULT_LANG;
  pair = pairs.find(function(o) { return o.lang == lang; });
  if (pairs.length > 0 && !pair) {
    stop('Unsupported language:', lang + '.', 'Available languages:', pairs.map(function(o) { return o.lang; }).join(', '));
  }
  if (latin && pair && pair.script != 'Latin') {
    stop('latin-labels requires a language written in Latin script (e.g. en, fr or es), not', lang);
  }
  layers = basemaps.layers('protomaps', basemaps.namedFlavor(styleName), {lang: lang}).filter(function(lyr) {
    // The earth and water polygons cover the whole map, so the background
    // rectangle would be hidden
    return lyr.type != 'background';
  });
  return latin ? getLatinProtomapsLayers(layers, lang) : layers;
}

// Styled features keep their source attributes, except the name in other
// languages, which a Protomaps basemap has in dozens of fields
export function getAttributeFilter(lang) {
  return function(name) {
    return name == 'name:' + lang || !/^(name:|pgf:|name\d$|script\d?$)/.test(name);
  };
}

// The style layers that draw the selected tile layers (without the
// background, which draws no tile layer)
function filterStyleLayers(layers, filter) {
  return layers.filter(function(lyr) {
    return filter.tileLayers.includes(lyr['source-layer']);
  });
}

// @filter the tile layers to keep, or null
async function fetchTiles(tiles, range, filter, signal) {
  var jobs = [];
  var found = [];
  var layerNames = [];
  var missing = 0, failed = 0, failure = null, fetched = 0;
  var meter = getProgressMeter({steps: true, marksTime: FETCH_MARKS_TIME});
  var t0 = Date.now();
  var x, y;
  for (y = range.y0; y <= range.y1; y++) {
    for (x = range.x0; x <= range.x1; x++) {
      jobs.push({x: x, y: y});
    }
  }
  try {
    await runWithConcurrency(jobs, tiles.concurrency || CONCURRENCY, async function(job) {
      var bytes;
      if (signal && signal.aborted) return;
      bytes = await tiles.getTile(range.z, wrapTileX(job.x, range.z), job.y);
      if (signal && signal.aborted) return;
      progress(meter.dot() + meter.update(Date.now() - t0, ++fetched / jobs.length));
      if (!bytes) {
        missing++;
      } else if (bytes.error) {
        failed++;
        failure = failure || bytes;
      } else {
        try {
          job.layers = decodeMVT(bytes);
          found.push(job);
          if (filter) job.layers = selectTileLayers(job.layers, filter, layerNames);
        } catch(e) {
          failed++;
          failure = failure || {error: 'invalid vector tile'};
        }
      }
    });
    if (failed < jobs.length && !(signal && signal.aborted)) progress(meter.finish(Date.now() - t0));
  } finally {
    endProgress();
  }
  stopIfInterrupted(signal);
  if (failed == jobs.length) {
    stop('Unable to fetch tiles (' + failure.error + ')');
  }
  if (missing + failed == jobs.length) {
    stop('No tiles were found for this area');
  }
  if (failed > 0) {
    warn(failed + ' of ' + jobs.length + ' tiles could not be fetched (' + failure.error +
      '); those areas have no data. The server may be busy; try again later');
  }
  if (filter) checkTileLayers(filter, layerNames);
  // tiles arrive in any order; stitching them in a fixed order gives the
  // same output every time
  found.sort(function(a, b) { return a.y - b.y || a.x - b.x; });
  return found.map(function(job) {
    return {z: range.z, x: job.x, y: job.y, layers: job.layers};
  });
}

// Returns the layers of a tile that the filter keeps
// @names names of the layers seen in the tiles, for reporting missing layers
function selectTileLayers(layers, filter, names) {
  return layers.filter(function(lyr) {
    if (!names.includes(lyr.name)) names.push(lyr.name);
    return filter.tileLayers.includes(lyr.name);
  });
}

function projectToExtent(dataset, extent) {
  var src = parseCrsString('webmercator');
  var dest = extent.crsInfo.crs;
  if (!crsHaveSameTransform(src, dest)) {
    projectDataset(dataset, src, dest, {});
  }
}

export function clipToExtent(dataset, bbox) {
  var layers;
  if (dataset.arcs) {
    layers = clipLayersByBBox(dataset.layers, dataset, {bbox2: bbox});
  } else {
    layers = dataset.layers.map(function(lyr) {
      return clipPointLayer(lyr, bbox);
    });
  }
  dataset.layers = layers.filter(function(lyr) {
    return lyr.shapes && lyr.shapes.length > 0;
  });
}

function clipPointLayer(lyr, bbox) {
  var records = lyr.data ? lyr.data.getRecords() : null;
  var shapes = [], kept = [];
  lyr.shapes.forEach(function(shp, i) {
    var p = shp && shp[0];
    if (p && p[0] >= bbox[0] && p[0] <= bbox[2] && p[1] >= bbox[1] && p[1] <= bbox[3]) {
      shapes.push(shp);
      if (records) kept.push(records[i]);
    }
  });
  return Object.assign({}, lyr, {shapes: shapes, data: records ? new DataTable(kept) : null});
}

// The part of the extent that labels must fit in (the frame, without bleed)
function getLabelFrame(extent) {
  var bbox = extent.frameBBox;
  return {
    bbox: bbox,
    unitsPerPixel: extent.unitsPerPixel,
    width: (bbox[2] - bbox[0]) / extent.unitsPerPixel,
    height: (bbox[3] - bbox[1]) / extent.unitsPerPixel
  };
}
