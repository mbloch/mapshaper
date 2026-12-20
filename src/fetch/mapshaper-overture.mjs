import { GeoJSONParser } from '../geojson/geojson-import';
import { cleanPathsAfterImport } from '../paths/mapshaper-path-import';
import { buildTopology } from '../topology/mapshaper-topology';
import { mergeDatasets } from '../dataset/mapshaper-merging';
import { projectDataset } from '../commands/mapshaper-proj';
import { crsHaveSameTransform, parseCrsString, setDatasetCrsInfo } from '../crs/mapshaper-projections';
import { dissolveArcs } from '../paths/mapshaper-arc-dissolve';
import { addIntersectionCuts } from '../paths/mapshaper-intersection-cuts';
import { dissolvePolygonLayer2 } from '../dissolve/mapshaper-polygon-dissolve2';
import { DataTable } from '../datatable/mapshaper-data-table';
import { getPlanarShapeArea } from '../geom/mapshaper-polygon-geom';
import cmd from '../mapshaper-cmd';
import '../commands/mapshaper-dissolve';
import { loadHyparquetCompressors, loadHyparquetLib, normalizeGeoParquetValue } from '../geoparquet/mapshaper-geoparquet-import';
import { runningInBrowser } from '../mapshaper-env';
import require from '../mapshaper-require';
import { fetchWithRetries, runWithConcurrency } from './mapshaper-tile-fetch';
import { getRequestInit } from './mapshaper-style-sources';
import { explodeDissolvedLayer, getAttributeKey } from './mapshaper-vector-tile-stitch';
import { clipToExtent } from './mapshaper-vector-tile-fetch';
import { loadScript } from './mapshaper-vector-style-libs';
import { resolveOvertureLayers } from './mapshaper-fetch-layers';
import { endProgress, message, progress, stop, warn } from '../utils/mapshaper-logging';
import { stopIfInterrupted } from '../utils/mapshaper-interrupt';
import { getProgressMeter } from '../utils/mapshaper-progress-meter';

// Fetches features of the latest Overture release from its GeoParquet files.
// Files are found with Overture's STAC catalog; each is read with HTTP range
// requests: the footer, then the bbox column of the row groups whose
// statistics overlap the area, then the other columns of the row groups that
// have features in the area.

var STAC_URL = 'https://stac.overturemaps.org/';
var ATTRIBUTION_URL = 'https://docs.overturemaps.org/attribution/';
// Overture's files are sorted spatially; a city needs a few MB of each type
var MAX_DOWNLOAD = 500e6; // bytes
var CONCURRENCY = 4;
var FETCH_MARKS_TIME = 5000;
// The lon-lat bounds of a projected extent come from a grid of points (see
// getExtentLonLatBounds()); the pad covers the extent's edges between them
var LONLAT_PAD = 0.02;

// Fields of each type, apart from id. A string is a column, copied as is.
var NAME = {name: 'name', columns: ['names'], get: getName};
// The English name, where Overture has one. Features in English-speaking
// countries rarely have one: their primary name is English.
var NAME_EN = {name: 'name_en', columns: ['names'], get: function(row) {
  var common = row.names && row.names.common;
  return common && common.en || null;
}};
var SOURCE_TAGS = {name: 'source_tags', columns: ['source_tags'], get: function(row) {
  return toJSON(row.source_tags);
}};
var CORE_FIELDS = {
  address: ['number', 'street', 'unit', 'postcode', 'postal_city', 'country'],
  bathymetry: ['depth'],
  building: [NAME, NAME_EN, 'subtype', 'class', 'height', 'min_height', 'num_floors', 'is_underground', 'has_parts', 'level'],
  building_part: [NAME, NAME_EN, 'building_id', 'height', 'min_height', 'num_floors', 'is_underground', 'level'],
  connector: [],
  division: [NAME, NAME_EN, 'subtype', 'class', 'admin_level', 'country', 'region', 'population', 'wikidata',
    'parent_division_id', {
      name: 'prominence', columns: ['cartography'], get: function(row) {
        return row.cartography ? row.cartography.prominence : null;
      }
    }, {
      // subtypes of the divisions that it is the capital of, e.g. "region,county"
      name: 'capital_of', columns: ['capital_of_divisions'], get: function(row) {
        return joinValues(row.capital_of_divisions, function(o) { return o.subtype; });
      }
    }],
  division_area: [NAME, NAME_EN, 'subtype', 'class', 'admin_level', 'country', 'region', 'division_id', 'is_land', 'is_territorial'],
  division_boundary: ['subtype', 'class', 'admin_level', 'country', 'region', 'is_disputed', 'is_land', 'is_territorial',
    getPerspectiveField('accepted_by'), getPerspectiveField('disputed_by')],
  infrastructure: [NAME, NAME_EN, 'subtype', 'class', 'height', 'surface', 'level', 'wikidata', SOURCE_TAGS],
  land: [NAME, NAME_EN, 'subtype', 'class', 'surface', 'elevation', 'level', 'wikidata', SOURCE_TAGS],
  land_cover: ['subtype'],
  land_use: [NAME, NAME_EN, 'subtype', 'class', 'surface', 'elevation', 'level', 'wikidata', SOURCE_TAGS],
  water: [NAME, NAME_EN, 'subtype', 'class', 'is_salt', 'is_intermittent', 'level', 'wikidata', SOURCE_TAGS],
  place: [NAME, NAME_EN, {
    name: 'category', columns: ['taxonomy', 'categories'], get: function(row) {
      var o = row.taxonomy || row.categories;
      return o && o.primary || null;
    }
  }, 'basic_category', 'confidence', 'operating_status', {
    name: 'brand', columns: ['brand'], get: function(row) {
      return row.brand && row.brand.names && row.brand.names.primary || null;
    }
  }, {
    name: 'address', columns: ['addresses'], get: function(row) {
      return row.addresses && row.addresses[0] && row.addresses[0].freeform || null;
    }
  }, {
    name: 'website', columns: ['websites'], get: function(row) {
      return row.websites && row.websites[0] || null;
    }
  }],
  segment: [NAME, NAME_EN, 'subtype', 'class', 'subclass', {
    // route numbers, e.g. "I 5;OR 99"
    name: 'ref', columns: ['routes'], get: function(row) {
      return joinValues(row.routes, function(o) { return o.ref; }, ';');
    }
  }, {
    name: 'network', columns: ['routes'], get: function(row) {
      return joinValues(row.routes, function(o) { return o.network; }, ';');
    }
  }, {
    name: 'surface', columns: ['road_surface'], get: function(row) {
      return getWholeSegmentValue(row.road_surface);
    }
  }, {
    name: 'level', columns: ['level_rules'], get: function(row) {
      return getWholeSegmentValue(row.level_rules);
    }
  }, getSegmentFlag('is_bridge'), getSegmentFlag('is_tunnel')]
};

// Features that Overture divides into pieces: they are joined if they have
// the same attributes (apart from their ids)
// Divisions that have boundaries in Overture's division_boundary type
var BOUNDARY_SUBTYPES = ['country', 'dependency', 'region', 'county'];
// Subtypes of divisions, smallest first
var DIVISION_RANKS = ['microhood', 'neighborhood', 'macrohood', 'locality', 'localadmin', 'county',
  'macrocounty', 'region', 'macroregion', 'dependency', 'country'];

var MERGED_FEATURES = {
  segment: function() { return true; },
  // land and ocean polygons are cut into tiles of one degree
  land: function(rec) { return rec.class == 'land'; },
  water: function(rec) { return rec.class == 'ocean'; }
};

// @source the overture preset (see resolveFetchSource())
// @extent see getFetchExtent()
// @lonLatBbox lon-lat bounds of the extent
// Returns a dataset in the extent's coordinate system, with a layer for each
// name in layers= (or one for each geometry type)
export async function fetchOvertureDataset(source, extent, lonLatBbox, opts, signal) {
  var layers = resolveOvertureLayers(opts.layers);
  var fields = getFieldsOption(opts.fields);
  var bbox = padLonLatBBox(lonLatBbox);
  var boxes = splitAtAntimeridian(bbox);
  var libs = await loadParquetLibs();
  var catalog = await fetchJSON(STAC_URL + 'catalog.json', signal);
  var release = catalog.latest;
  var reads, bytes, dataset, missing, notes;
  if (!release) {
    stop('Unable to find the latest Overture release');
  }
  message('Finding Overture data (release ' + release + ')');
  await runWithConcurrency(layers, CONCURRENCY, async function(layer) {
    layer.files = await findOvertureFiles(release, layer, boxes, signal);
  });
  reads = await planReads(layers, fields, boxes, libs, signal);
  bytes = reads.reduce(function(memo, read) { return memo + read.bytes; }, 0);
  if (bytes > MAX_DOWNLOAD) {
    stop('This would download about ' + formatMB(bytes) + ' of Overture data, more than the limit of ' +
      formatMB(MAX_DOWNLOAD) + '. Fetch a smaller area or fewer layers');
  }
  message('Downloading about ' + formatMB(bytes) + ' of Overture data');
  await runReads(reads, boxes, libs, signal);
  layers.forEach(function(layer) {
    layer.rows = reads.reduce(function(memo, read) {
      return read.layer == layer ? memo.concat(read.rows) : memo;
    }, []);
  });
  dataset = convertOvertureLayers(layers, extent, bbox, fields, opts);
  missing = layers.filter(function(layer) {
    return !dataset || !dataset.layers.some(function(lyr) {
      return getLayerType(lyr.name, layers) == layer.type;
    });
  });
  notes = await Promise.all(missing.map(function(layer) {
    if (layer.type == 'division_boundary') {
      return getMissingBoundariesNote(layer, release, splitAtAntimeridian(lonLatBbox), libs, signal);
    }
    return layer.covering && layer.covering.length > 0 ? null : 'No ' + layer.name + ' features were found in this area';
  }));
  layers.forEach(function(layer) {
    var n = layer.covering ? layer.covering.length : 0;
    var names = n > 0 ? formatDivisionNames(layer.covering) : '';
    if (n > 0 && missing.includes(layer)) {
      notes.unshift('This area is inside ' + names + '. The ' + layer.name +
        ' polygons of these divisions cover the whole area, so they were left out');
    } else if (n > 0) {
      notes.unshift('Left out ' + n + ' ' + layer.name + ' polygon' + (n == 1 ? '' : 's') +
        ' covering the whole area: ' + names);
    }
  });
  notes = notes.filter(Boolean);
  if (!dataset) {
    stop(notes.length > 0 && missing.length == 1 ? notes.join('. ') : 'No features were found for this area');
  }
  notes.forEach(function(note) { message(note); });
  reportLicensing(layers);
  return dataset;
}

// Overture's boundaries are those of countries, regions and counties, so an
// area inside a county has none. The note names the divisions that contain
// the area, if there are division points (e.g. cities) in the area.
async function getMissingBoundariesNote(layer, release, boxes, libs, signal) {
  var divisions = {name: 'divisions', type: 'division', theme: 'divisions', columns: ['hierarchies']};
  var reads, names;
  divisions.files = await findOvertureFiles(release, divisions, boxes, signal);
  reads = await planReads([divisions], null, boxes, libs, signal);
  await runReads(reads, boxes, libs, signal, true);
  names = getEnclosingDivisionNames(reads.reduce(function(memo, read) {
    return memo.concat(read.rows);
  }, []));
  return 'No boundaries cross this area' + (names ? ', which is inside ' + names : '') +
    '. Overture has the boundaries of countries, regions (e.g. states) and counties';
}

// Names of the country, region and county that contain a set of division
// points (from their hierarchies), e.g. "Lane County, Oregon, United States",
// or null if the points are in different divisions or have no hierarchies
// @rows [{hierarchies}]
export function getEnclosingDivisionNames(rows) {
  var longest = [];
  var consistent = true;
  rows.forEach(function(row) {
    var hierarchy = row.hierarchies && row.hierarchies[0];
    var names = (hierarchy || []).filter(function(o) {
      return BOUNDARY_SUBTYPES.includes(o.subtype);
    }).map(function(o) { return o.name; });
    var shorter = names.length < longest.length ? names : longest;
    var longer = shorter == names ? longest : names;
    // a region's point has only the country and region
    if (shorter.some(function(name, i) { return longer[i] != name; })) consistent = false;
    longest = longer;
  });
  return consistent && longest.length > 0 ? longest.concat().reverse().join(', ') : null;
}

// Converts rows of Overture data to layers in the extent's coordinate system
// @layers [{name, type, rows}] (see resolveOvertureLayers())
// @bbox lon-lat bounds of the area
// @fields 'all', or null for the common fields
// Returns a dataset, or null if no features are in the area
export function convertOvertureLayers(layers, extent, bbox, fields, opts) {
  var dataset = importOvertureLayers(layers, fields, opts);
  var wgs84 = parseCrsString('wgs84');
  if (!dataset) return null;
  // features are joined before clipping, which divides them at the edges
  if (fields != 'all') {
    mergeOvertureFeatures(dataset, layers);
  }
  if (!crsHaveSameTransform(wgs84, extent.crsInfo.crs)) {
    // large features (e.g. countries, oceans) are clipped before projecting
    if (bbox[0] >= -180 && bbox[2] <= 180) clipToExtent(dataset, bbox);
    projectDataset(dataset, wgs84, extent.crsInfo.crs, {});
  }
  clipToExtent(dataset, extent.bbox);
  dataset.layers = dataset.layers.filter(function(lyr) {
    var layer = layers.find(function(o) { return o.type == getLayerType(lyr.name, layers); });
    if (layer.type == 'division_area' && lyr.geometry_type == 'polygon') {
      layer.covering = removeCoveringPolygons(lyr, dataset.arcs, extent.bbox);
    }
    return lyr.shapes.length > 0;
  });
  if (dataset.layers.length === 0) return null;
  if (dataset.arcs) dissolveArcs(dataset);
  setDatasetCrsInfo(dataset, extent.crsInfo);
  return dataset;
}

// Removes the polygons that cover the whole extent (clipped to the extent,
// they are its rectangle), e.g. the county, state and country of a city map.
// They add nothing to a map.
// Returns the records of the removed polygons
function removeCoveringPolygons(lyr, arcs, bbox) {
  var bboxArea = (bbox[2] - bbox[0]) * (bbox[3] - bbox[1]);
  var records = lyr.data.getRecords();
  var kept = [], removed = [];
  lyr.shapes.forEach(function(shp, i) {
    var covers = !!shp && shp.length == 1 &&
      Math.abs(getPlanarShapeArea(shp, arcs) - bboxArea) < bboxArea * 1e-9;
    if (covers) {
      removed.push(records[i]);
    } else {
      kept.push(i);
    }
  });
  if (removed.length > 0) {
    lyr.shapes = kept.map(function(i) { return lyr.shapes[i]; });
    lyr.data = new DataTable(kept.map(function(i) { return records[i]; }));
  }
  return removed;
}

// "Lane County, Oregon, United States": the names of divisions, smallest
// first, in English where Overture has an English name
export function formatDivisionNames(records) {
  var names = [];
  records.concat().sort(function(a, b) {
    return DIVISION_RANKS.indexOf(a.subtype) - DIVISION_RANKS.indexOf(b.subtype);
  }).forEach(function(rec) {
    var name = getRecordName(rec);
    if (name && !names.includes(name)) names.push(name);
  });
  return names.join(', ');
}

// With fields=all, names is a JSON string
function getRecordName(rec) {
  var names = rec.names ? JSON.parse(rec.names) : null;
  return rec.name_en || rec.name ||
    names && (names.common && names.common.en || names.primary) || null;
}

function getFieldsOption(str) {
  if (!str) return null;
  if (str != 'all') {
    stop('Unsupported fields= value:', str + '. Use fields=all to keep all of Overture\'s attributes');
  }
  return str;
}

function padLonLatBBox(bbox) {
  var dx = (bbox[2] - bbox[0]) * LONLAT_PAD;
  var dy = (bbox[3] - bbox[1]) * LONLAT_PAD;
  return [bbox[0] - dx, Math.max(-90, bbox[1] - dy), bbox[2] + dx, Math.min(90, bbox[3] + dy)];
}

// The east edge of a bbox that crosses the antimeridian is greater than 180
export function splitAtAntimeridian(bbox) {
  if (bbox[2] <= 180 && bbox[0] >= -180) return [bbox];
  if (bbox[2] > 180) {
    return [[bbox[0], bbox[1], 180, bbox[3]], [-180, bbox[1], bbox[2] - 360, bbox[3]]];
  }
  return [[bbox[0] + 360, bbox[1], 180, bbox[3]], [-180, bbox[1], bbox[2], bbox[3]]];
}

function intersectsBoxes(xmin, ymin, xmax, ymax, boxes) {
  return boxes.some(function(b) {
    return xmin <= b[2] && xmax >= b[0] && ymin <= b[3] && ymax >= b[1];
  });
}

async function loadParquetLibs() {
  if (runningInBrowser() && !require('hyparquet')) {
    await loadScript('geoparquet.js');
  }
  return {
    hyparquet: await loadHyparquetLib(),
    compressors: await loadHyparquetCompressors()
  };
}

async function fetchJSON(url, signal) {
  var json = await fetchWithRetries(url, getRequestInit(), null, signal, function(resp) {
    return resp.json();
  });
  stopIfInterrupted(signal);
  if (!json || json.error) {
    stop('Unable to fetch ' + url + (json ? ' (' + json.error + ')' : ''));
  }
  return json;
}

// Returns [{url, size}] for the files of a type that overlap the area
async function findOvertureFiles(release, layer, boxes, signal) {
  var url = STAC_URL + release + '/' + layer.theme + '/' + layer.type + '/collection.json';
  var collection = await fetchJSON(url, signal);
  var items = (collection.links || []).filter(function(link) {
    return link.rel == 'item';
  }).map(function(link) {
    return new URL(link.href, url).href;
  });
  var bboxes = getItemBBoxes(collection, items.length);
  var files = [];
  items = items.filter(function(href, i) {
    var b = bboxes && bboxes[i];
    return !b || intersectsBoxes(b[0], b[1], b[2], b[3], boxes);
  });
  await runWithConcurrency(items, CONCURRENCY, async function(href) {
    var item = await fetchJSON(href, signal);
    var asset = getParquetAsset(item);
    var b = item.bbox;
    if (!asset || b && !intersectsBoxes(b[0], b[1], b[2], b[3], boxes)) return;
    files.push({url: asset.href, size: asset['file:size'] || null, item: href});
  });
  // files are found in any order
  files.sort(function(a, b) { return a.url < b.url ? -1 : 1; });
  return files;
}

// The bbox of each item: the first bbox of a collection's extent covers all
// of its items, and is followed by the bbox of each item if there are several
export function getItemBBoxes(collection, itemCount) {
  var list = collection.extent && collection.extent.spatial && collection.extent.spatial.bbox || [];
  if (itemCount == 1 && list.length == 1) return list;
  if (list.length == itemCount + 1) return list.slice(1);
  return null;
}

function getParquetAsset(item) {
  var assets = item.assets || {};
  if (assets.aws && assets.aws.href) return assets.aws;
  return Object.keys(assets).map(function(key) { return assets[key]; }).find(function(asset) {
    return /^https:/.test(asset.href) && /\.parquet$/.test(asset.href);
  }) || null;
}

// A file read with range requests (an AsyncBuffer for hyparquet)
function getRemoteFile(file, signal) {
  return {
    byteLength: file.size,
    slice: function(start, end) {
      var promise = readRange(file, start, end === undefined ? file.size : end, signal);
      // hyparquet requests the column chunks of a row group together and
      // awaits them in turn; an error is reported by the first one awaited
      promise.catch(function() {});
      return promise;
    }
  };
}

async function readRange(file, start, end, signal) {
  var init = getRequestInit() || {};
  var buf = await fetchWithRetries(file.url, Object.assign({}, init, {
    headers: Object.assign({}, init.headers, {Range: 'bytes=' + start + '-' + (end - 1)})
  }), null, signal, function(resp) {
    return resp.arrayBuffer();
  });
  stopIfInterrupted(signal);
  if (!buf || buf.error) {
    stop('Unable to read Overture data from ' + file.url + (buf ? ' (' + buf.error + ')' : ''));
  }
  return buf;
}

async function getFileSize(url, signal) {
  var size = await fetchWithRetries(url, Object.assign({method: 'HEAD'}, getRequestInit()), null, signal, function(resp) {
    return Number(resp.headers.get('content-length'));
  });
  stopIfInterrupted(signal);
  if (!(size > 0)) {
    stop('Unable to read Overture data from ' + url);
  }
  return size;
}

// Reads the footer of each file and finds the row groups to read
// Returns [{layer, file, metadata, rowStart, rowEnd, columns, bytes}]
async function planReads(layers, fields, boxes, libs, signal) {
  var files = [];
  layers.forEach(function(layer) {
    layer.files.forEach(function(file) {
      files.push({layer: layer, file: file});
    });
  });
  await runWithConcurrency(files, CONCURRENCY, async function(o) {
    if (!o.file.size) o.file.size = await getFileSize(o.file.url, signal);
    o.buffer = getRemoteFile(o.file, signal);
    o.metadata = await libs.hyparquet.parquetMetadataAsync(o.buffer);
  });
  return files.reduce(function(memo, o) {
    var available = getColumnNames(o.metadata, libs.hyparquet);
    var columns = o.layer.columns ? o.layer.columns.filter(function(name) {
      return available.includes(name);
    }) : getColumnsToRead(o.layer.type, fields, available);
    return memo.concat(findRowGroups(o.metadata, columns, boxes).map(function(group) {
      return Object.assign(group, {layer: o.layer, buffer: o.buffer, metadata: o.metadata, columns: columns, rows: []});
    }));
  }, []);
}

function getColumnNames(metadata, hyparquet) {
  return hyparquet.parquetSchema(metadata).children.map(function(child) {
    return child.element.name;
  });
}

// Columns for the fields of a type, and the geometry
export function getColumnsToRead(type, fields, available) {
  var columns = fields == 'all' ? available.filter(function(name) {
    return name != 'bbox';
  }) : CORE_FIELDS[type].reduce(function(memo, field) {
    return memo.concat(typeof field == 'string' ? [field] : field.columns);
  }, ['id', 'geometry']);
  return columns.filter(function(name, i) {
    return available.includes(name) && columns.indexOf(name) == i;
  });
}

// Row groups whose bbox statistics overlap the area
// Returns [{rowStart, rowEnd, bytes}]; bytes is the size of their columns
// (including the bbox column)
export function findRowGroups(metadata, columns, boxes) {
  var groups = [];
  var rowStart = 0;
  metadata.row_groups.forEach(function(rg) {
    var rowEnd = rowStart + Number(rg.num_rows);
    var chunks = {};
    rg.columns.forEach(function(chunk) {
      var meta = chunk.meta_data;
      if (meta) chunks[meta.path_in_schema.join('.')] = meta;
    });
    if (rowGroupOverlaps(chunks, boxes)) {
      groups.push({rowStart: rowStart, rowEnd: rowEnd, bytes: getChunkBytes(chunks, columns.concat('bbox'))});
    }
    rowStart = rowEnd;
  });
  return groups;
}

function rowGroupOverlaps(chunks, boxes) {
  var xmin = getStatistic(chunks['bbox.xmin'], 'min');
  var ymin = getStatistic(chunks['bbox.ymin'], 'min');
  var xmax = getStatistic(chunks['bbox.xmax'], 'max');
  var ymax = getStatistic(chunks['bbox.ymax'], 'max');
  // without statistics, a row group is read
  if ([xmin, ymin, xmax, ymax].some(isNaN)) return true;
  return intersectsBoxes(xmin, ymin, xmax, ymax, boxes);
}

function getStatistic(meta, which) {
  var stats = meta && meta.statistics;
  var val = stats ? stats[which + '_value'] : null;
  if (val === null || val === undefined) val = stats ? stats[which] : null;
  return val === null || val === undefined ? NaN : Number(val);
}

function getChunkBytes(chunks, columns) {
  return Object.keys(chunks).reduce(function(memo, path) {
    return columns.includes(path.split('.')[0]) ? memo + Number(chunks[path].total_compressed_size || 0) : memo;
  }, 0);
}

// @quiet true to skip the progress meter
async function runReads(reads, boxes, libs, signal, quiet) {
  var meter = getProgressMeter({steps: true, marksTime: FETCH_MARKS_TIME});
  var t0 = Date.now(), done = 0;
  try {
    await runWithConcurrency(reads, CONCURRENCY, async function(read) {
      if (signal && signal.aborted) return;
      await readRowGroup(read, boxes, libs);
      if (!quiet) progress(meter.dot() + meter.update(Date.now() - t0, ++done / reads.length));
    });
    if (!quiet && !(signal && signal.aborted)) progress(meter.finish(Date.now() - t0));
  } finally {
    if (!quiet) endProgress();
  }
  stopIfInterrupted(signal);
}

// Reads the bbox column of a row group, then the other columns of the rows
// that overlap the area
async function readRowGroup(read, boxes, libs) {
  var opts = {file: read.buffer, metadata: read.metadata, compressors: libs.compressors};
  var bboxes = await libs.hyparquet.parquetReadObjects(Object.assign({
    columns: ['bbox'], rowStart: read.rowStart, rowEnd: read.rowEnd
  }, opts));
  var hits = [];
  var first, rows;
  bboxes.forEach(function(row, i) {
    var b = row.bbox;
    if (b && intersectsBoxes(b.xmin, b.ymin, b.xmax, b.ymax, boxes)) hits.push(i);
  });
  if (hits.length === 0) return;
  first = hits[0];
  rows = await libs.hyparquet.parquetReadObjects(Object.assign({
    columns: read.columns, rowStart: read.rowStart + first, rowEnd: read.rowStart + hits[hits.length - 1] + 1
  }, opts));
  read.rows = hits.map(function(i) {
    return rows[i - first];
  });
}

// Returns a lon-lat dataset with the layers of each requested name, or null
// if no features were found
function importOvertureLayers(layers, fields, opts) {
  var datasets = layers.map(function(layer) {
    return importOvertureRows(layer.rows, layer, fields, opts);
  }).filter(Boolean);
  var dataset;
  if (datasets.length === 0) return null;
  dataset = mergeDatasets(datasets);
  if (dataset.arcs) buildTopology(dataset);
  return dataset;
}

// Returns a dataset with a layer for each type of geometry, or null
function importOvertureRows(rows, layer, fields, opts) {
  var parser = new GeoJSONParser({});
  var getRecord = fields == 'all' ? getAllFields : getCoreFieldsFunction(layer.type, opts);
  var dataset, layers;
  rows.forEach(function(row) {
    if (!row.geometry) return;
    parser.parseObject({type: 'Feature', geometry: row.geometry, properties: getRecord(row)});
  });
  dataset = parser.done();
  cleanPathsAfterImport(dataset, {});
  layers = dataset.layers.filter(function(lyr) {
    return lyr.geometry_type && lyr.shapes.length > 0;
  });
  if (layers.length === 0) return null;
  layers.forEach(function(lyr) {
    lyr.name = layers.length > 1 ? layer.name + '-' + getTypeSuffix(lyr.geometry_type) : layer.name;
  });
  dataset.layers = layers;
  return dataset;
}

function getTypeSuffix(type) {
  return type == 'point' ? 'points' : type == 'polyline' ? 'lines' : 'polygons';
}

// The Overture type of an output layer (named after a layer in layers=,
// possibly with a suffix for its geometry type)
function getLayerType(name, layers) {
  var layer = layers.find(function(layer) {
    return name == layer.name || /^-(points|lines|polygons)$/.test(name.slice(layer.name.length)) &&
      name.indexOf(layer.name) === 0;
  });
  return layer ? layer.type : null;
}

export function getCoreFieldsFunction(type, opts) {
  var fields = CORE_FIELDS[type];
  return function(row) {
    var rec = {id: getValue(row.id, 'id')};
    fields.forEach(function(field) {
      var val = typeof field == 'string' ? getValue(row[field], field) : field.get(row, opts);
      rec[field.name || field] = val === undefined ? null : val;
    });
    return rec;
  };
}

// Nested values are JSON strings
export function getAllFields(row) {
  var rec = {};
  Object.keys(row).forEach(function(key) {
    if (key == 'geometry' || key == 'bbox') return;
    rec[key] = getValue(row[key], key);
  });
  return rec;
}

function getValue(val, key) {
  val = normalizeGeoParquetValue(val, key);
  if (val === undefined) return null;
  return val && typeof val == 'object' ? toJSON(val) : val;
}

function toJSON(val) {
  if (val === null || val === undefined) return null;
  return JSON.stringify(normalizeGeoParquetValue(val));
}

// The name in the language of lang=, or else the primary name
function getName(row, opts) {
  var names = row.names;
  var common = names && names.common;
  var lang = opts && opts.lang;
  return lang && common && common[lang] || names && names.primary || null;
}

function joinValues(arr, get, sep) {
  var values = [];
  (arr || []).forEach(function(o) {
    var val = o && get(o);
    if (val && !values.includes(val)) values.push(val);
  });
  return values.length > 0 ? values.join(sep || ',') : null;
}

// Countries that accept or dispute a boundary, e.g. "IN,PK"
function getPerspectiveField(mode) {
  return {
    name: mode, columns: ['perspectives'], get: function(row) {
      var o = row.perspectives;
      return o && o.mode == mode && o.countries ? o.countries.join(',') : null;
    }
  };
}

// Segments have rules that apply to the whole segment or to part of it
// ("between"); only the rules for the whole segment are used
function getWholeSegmentValue(rules) {
  var rule = (rules || []).find(function(o) {
    return o && !o.between;
  });
  return rule && rule.value !== undefined ? normalizeGeoParquetValue(rule.value) : null;
}

function getSegmentFlag(flag) {
  return {
    name: flag, columns: ['road_flags', 'rail_flags'], get: function(row) {
      return (row.road_flags || []).concat(row.rail_flags || []).some(function(o) {
        return o && !o.between && o.values && o.values.includes(flag);
      });
    }
  };
}

// Intersection cuts can replace the shapes of every path layer. Do this
// once, before taking any subsets, so none retain obsolete arc ids.
function mergeOvertureFeatures(dataset, layers) {
  var tests = dataset.layers.map(function(lyr) {
    return MERGED_FEATURES[getLayerType(lyr.name, layers)];
  });
  var needsCuts = dataset.layers.some(function(lyr, i) {
    var test = tests[i], count = 0;
    if (!test || lyr.geometry_type != 'polygon') return false;
    return lyr.data.getRecords().some(function(rec, j) {
      return lyr.shapes[j] && test(rec) && ++count == 2;
    });
  });
  if (needsCuts) addIntersectionCuts(dataset, {});
  dataset.layers = dataset.layers.map(function(lyr, i) {
    return tests[i] ? mergeFeatures(lyr, dataset, tests[i]) : lyr;
  });
}

// Joins the features of a layer that pass @test and touch each other, if
// they have the same attributes apart from their ids. The joined features
// come first, without ids.
function mergeFeatures(lyr, dataset, test) {
  var records = lyr.data.getRecords();
  var keys = new Map();
  var merged = {shapes: [], records: []};
  var kept = {shapes: [], records: []};
  var subset, dissolved, exploded;
  lyr.shapes.forEach(function(shp, i) {
    var dest = shp && test(records[i]) ? merged : kept;
    dest.shapes.push(shp);
    dest.records.push(records[i]);
  });
  if (merged.shapes.length < 2) return lyr;
  subset = {
    name: lyr.name,
    geometry_type: lyr.geometry_type,
    shapes: merged.shapes,
    data: new DataTable(merged.records.map(function(rec) {
      return {_key: getAttributeKey(Object.assign({}, rec, {id: null}), keys)};
    }))
  };
  // cmd.dissolve() would cut the dataset again for a polygon subset.
  dissolved = lyr.geometry_type == 'polygon' ?
    dissolvePolygonLayer2(subset, dataset, {fields: ['_key'], allow_overlaps: true, silent: true}) :
    cmd.dissolve([subset], dataset, {fields: ['_key'], silent: true})[0];
  exploded = explodeDissolvedLayer(dissolved, dataset.arcs, keys);
  return {
    name: lyr.name,
    geometry_type: lyr.geometry_type,
    shapes: exploded.shapes.concat(kept.shapes),
    data: new DataTable(exploded.data.getRecords().concat(kept.records))
  };
}

function reportLicensing(layers) {
  var themes = layers.map(function(layer) { return layer.theme; });
  var notes = [];
  if (themes.some(function(theme) { return theme != 'places' && theme != 'addresses'; })) {
    notes.push('© OpenStreetMap contributors, Overture Maps Foundation (ODbL)');
  }
  if (layers.some(function(layer) { return layer.type == 'land_cover'; })) {
    notes.push('ESA WorldCover (CC BY 4.0)');
  }
  if (themes.includes('places')) {
    notes.push('Overture Maps Foundation (places: CDLA Permissive 2.0)');
  }
  if (themes.includes('addresses')) {
    notes.push('address data from sources with various licenses');
  }
  warn('This data requires attribution: ' + notes.join('; ') + '. See ' + ATTRIBUTION_URL);
}

function formatMB(bytes) {
  var mb = bytes / 1e6;
  return (mb < 10 ? Math.round(mb * 10) / 10 : Math.round(mb)) + ' MB';
}
