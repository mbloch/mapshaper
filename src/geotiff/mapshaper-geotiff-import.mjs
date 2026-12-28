import { initProjLibrary, setDatasetCrsInfo, tryParseCrsString, tryParseWktToProj } from '../crs/mapshaper-projections';
import { AUX_EXT, auxCrsIsWkt, parseAuxBandInfo, parseAuxCrsString, unescapeXml } from '../geotiff/mapshaper-geotiff-aux';
import { samplesAreNodataAtOffset } from '../rasters/mapshaper-raster-grid';
import { getVerticalUnitsFromMeters, parseVerticalUnits } from '../rasters/mapshaper-vertical-units';
import { getDatasetBounds } from '../dataset/mapshaper-dataset-utils';
import { probablyDecimalDegreeBounds } from '../geom/mapshaper-latlon';
import { getGeoKeyProjection, replaceProj4Projection } from '../geotiff/mapshaper-geotiff-geokeys';
import { runningInBrowser } from '../mapshaper-env';
import { getFileBase } from '../utils/mapshaper-filename-utils';
import require from '../mapshaper-require';
import { loadOptionalLib } from '../mapshaper-optional-libs';
import { getPixelCoordinatesWarning, getPixelTransform, getWorldFileBBox, getWorldTransform,
  parseWorldFile, scaleWorldTransform } from '../rasters/mapshaper-world-file';
import { message, stop, warn, warnOnce } from '../utils/mapshaper-logging';
import { createRasterPreview, getRasterViewRecipe } from '../rasters/mapshaper-raster-utils';
import { getDefaultDisplayBands, getRasterDisplayBands } from '../rasters/mapshaper-raster-display-bands';
import { readBandCategories } from './mapshaper-geotiff-categories';
import { setRasterCategoryNames } from '../rasters/mapshaper-raster-categories';
import { getCategoryColorPalette } from '../rasters/mapshaper-raster-classify';
import { markRasterSamplesAsSource } from '../rasters/mapshaper-raster-source';
import { registerGeoTIFFLZWDecoder } from './mapshaper-geotiff-lzw';
import { getGeoTIFFRowReader, readResampledGeoTIFFSamples } from './mapshaper-geotiff-resample';
import utils from '../utils/mapshaper-utils';
import { FULL_RESOLUTION_HINT, MAX_IMPORT_BANDS, getMaxImportPixelsForBands, getRasterImportSize, parseImportResolution, setReducedResolution } from '../rasters/mapshaper-raster-import-size';

var TAG_EXTRA_SAMPLES = 338;
var EXTRA_SAMPLE_ASSOCIATED_ALPHA = 1;
var EXTRA_SAMPLE_UNASSOCIATED_ALPHA = 2;
var geotiffPromise = null;
var geoKeysToProj4Promise = null;
var dynamicImportModule = Function('id', 'return import(id)');

// aux: contents of the file's .aux.xml sidecar, if it has one
// world: contents of the file's world file (e.g. .tfw), if it has one
export async function importGeoTIFF(input, optsArg, aux, world) {
  var opts = optsArg || {};
  var geotiff = await loadGeoTIFFLib();
  var source = getGeoTIFFSource(input);
  var tiff = await openGeoTIFF(source, geotiff);
  var sourceImage = await tiff.getImage();
  var georef = getGeoTIFFGeoreferencing(sourceImage, world);
  var categories = await readGeoTIFFCategories(sourceImage, aux);
  var bands, importImage, imported;
  // a raster whose values are categories is data, not an image
  if (!opts.interpretation && categories.found) {
    opts = Object.assign({}, opts, {interpretation: 'categorical'});
  }
  bands = getImportBands(sourceImage, opts);
  importImage = await selectGeoTIFFImportImage(tiff, sourceImage, opts, bands.samples.length);
  imported = await importGeoTIFFImage(importImage, input, opts, sourceImage, georef, aux, bands, categories);
  var dataset = {
    info: {
      raster_sources: [imported.source]
    },
    layers: [{
      name: input && input.filename ? getFileBase(input.filename) : null,
      raster_type: 'grid',
      raster: imported.raster
    }]
  };
  if (georef.type == 'pixels') {
    // A CRS says nothing useful about coordinates that are pixels
    warn(getPixelCoordinatesWarning(input && input.filename || 'This GeoTIFF'));
  } else {
    await importGeoTIFFCrs(dataset, sourceImage, aux);
  }
  return dataset;
}

// Where the image sits on the map, read the way GDAL reads it: from the file's
// own tags, else from a world file, else (like a plain TIFF from an image
// editor) in pixel coordinates.
// Returns {type, bbox, transform, worldFile}, where the transform is for the
// full-size image.
function getGeoTIFFGeoreferencing(image, world) {
  var bbox = readImageBoundingBox(image);
  var transform, offset;
  if (bbox) {
    transform = getImageTransform(image);
    if (geoTIFFPixelIsPoint(image)) {
      offset = getHalfPixelOffset(image);
      bbox = [bbox[0] - offset[0], bbox[1] - offset[1], bbox[2] - offset[0], bbox[3] - offset[1]];
      if (transform) {
        transform[2] -= offset[0];
        transform[5] -= offset[1];
      }
    }
    return {type: 'tags', bbox: bbox, transform: transform};
  }
  transform = world ?
    getWorldTransform(parseWorldFile(world.content)) :
    getPixelTransform(image.getHeight());
  return {
    type: world ? 'world' : 'pixels',
    worldFile: world && world.filename || null,
    bbox: getWorldFileBBox(transform, image.getWidth(), image.getHeight()),
    transform: transform
  };
}

async function loadGeoTIFFLib() {
  var mod;
  if (runningInBrowser()) {
    await loadOptionalLib('geotiff');
    mod = require('geotiff');
    if (!mod || !mod.fromArrayBuffer) {
      stop('GeoTIFF library is not loaded');
    }
  } else {
    if (!geotiffPromise) {
      geotiffPromise = dynamicImportModule('geotiff');
    }
    mod = await geotiffPromise;
    mod = mod.default && !mod.fromArrayBuffer ? mod.default : mod;
  }
  registerGeoTIFFLZWDecoder(mod);
  return mod;
}

async function loadGeoKeysToProj4Lib() {
  var mod;
  if (runningInBrowser()) {
    await loadOptionalLib('geotiff');
    return require('geotiff-geokeys-to-proj4');
  }
  if (!geoKeysToProj4Promise) {
    geoKeysToProj4Promise = dynamicImportModule('geotiff-geokeys-to-proj4');
  }
  mod = await geoKeysToProj4Promise;
  return mod.default || mod;
}

async function openGeoTIFF(source, geotiff) {
  if (!source) {
    stop('Missing GeoTIFF source data');
  }
  return geotiff.fromArrayBuffer(source);
}

function getGeoTIFFSource(input) {
  var content = input && input.content;
  if (!content) return null;
  if (content instanceof ArrayBuffer) return content;
  return content.buffer.slice(content.byteOffset || 0, (content.byteOffset || 0) + content.byteLength);
}

// @bands: from getImportBands()
// @categories: from readGeoTIFFCategories()
async function importGeoTIFFImage(importImage, input, opts, sourceImage, georef, aux, bands, categories) {
  var image = importImage.image;
  var width = importImage.width;
  var height = importImage.height;
  var samples = bands.samples;
  var displayType = bands.displayBands && bands.displayBands.color.length == 1 ? 'gray' :
    samples.length >= 3 ? 'rgb' : 'gray';
  var imageBbox = georef.bbox;
  repairDeferredOffsetArrays(image);
  var noData = getNoDataValue(image);
  var pixelType = getPixelType(image);
  var bandInfo = await readBandValueInfo(sourceImage, samples, aux);
  var bandDescriptions = getBandDescriptions(bandInfo, samples);
  var scaling = getBandScaling(bandInfo);
  var perBand = bands.perBand;
  // With opts.row_reader, the pixels are left in the file, to be read a band of
  // rows at a time (see getRasterRowBlocks())
  var rowReader = opts.row_reader && width == image.getWidth() && height == image.getHeight() ?
    await getGeoTIFFRowBlockReader(image, samples, scaling, noData, perBand) : null;
  var data = rowReader ? null : await readGeoTIFFSamples(image, samples, width, height);
  var scaled = scaling && data ? applyBandScaling(data, samples.length, scaling, noData, perBand) : null;
  var verticalUnits = parseVerticalUnits(bandInfo[0].units) ||
    await readGeoKeyVerticalUnits(sourceImage);
  var sourceId = getSourceId(input);
  var raster;
  if (scaled) {
    data = scaled.samples;
  }
  if (scaling) {
    noData = getScaledNodata(noData, scaling);
    pixelType = 'float32';
  }
  raster = {
    sourceId: sourceId,
    interpretation: getRasterInterpretation(opts),
    grid: {
      width: width,
      height: height,
      bands: samples.length,
      pixelType: pixelType,
      samples: data,
      sampleBands: samples,
      nodata: noData,
      bbox: imageBbox,
      transform: georef.type == 'tags' ?
        getImageTransformForSize(width, height, imageBbox) :
        scaleWorldTransform(georef.transform,
          sourceImage.getWidth() / width, sourceImage.getHeight() / height)
    },
    derivation: {
      type: displayType,
      sourceId: sourceId,
      bands: samples
    },
    view: {
      recipe: {
        type: displayType,
        bands: samples
      }
    }
  };
  if (bands.displayBands) {
    raster.grid.displayBands = bands.displayBands;
  }
  if (bandDescriptions) {
    raster.grid.bandDescriptions = bandDescriptions;
  }
  if (verticalUnits) {
    raster.grid.verticalUnits = verticalUnits;
  }
  if (georef.type == 'pixels') {
    raster.grid.pixelCoordinates = true;
  }
  if (rowReader) {
    raster.rowReader = rowReader;
  }
  setReducedResolution(raster, sourceImage.getWidth(), sourceImage.getHeight());
  markRasterSamplesAsSource(raster.grid);
  applyGeoTIFFCategories(raster, categories);
  raster.view.recipe = getRasterViewRecipe(raster.grid, raster.view.recipe, opts);
  // A source_bands grid is only measured, never displayed
  if (runningInBrowser() && !opts.source_bands && data) {
    raster.view.preview = createRasterPreview(raster, opts);
  }
  return {
    raster: raster,
    source: getSourceInfo(input, sourceId, sourceImage, georef)
  };
}

// How to read the values of each imported band: [{units, scale, offset}].
// GDAL keeps these in its metadata tag, or in a .aux.xml sidecar, which
// takes precedence, as it does in GDAL.
// @bands: source band indexes
async function readBandValueInfo(image, bands, aux) {
  var info = [];
  var fromAux, md;
  for (var i = 0; i < bands.length; i++) {
    fromAux = aux ? parseAuxBandInfo(aux.content, bands[i]) : {};
    md = await readGDALBandMetadata(image, bands[i]);
    info.push({
      description: fromAux.description || readMetadataString(md.DESCRIPTION),
      units: fromAux.units || md.UNITTYPE || null,
      scale: fromAux.scale != null ? fromAux.scale : readMetadataNumber(md.SCALE),
      offset: fromAux.offset != null ? fromAux.offset : readMetadataNumber(md.OFFSET)
    });
  }
  return info;
}

async function readGDALBandMetadata(image, band) {
  var md = null;
  try {
    md = image.getGDALMetadata ? await image.getGDALMetadata(band) : null;
  } catch(e) {
    // an unreadable metadata tag is treated like a missing one
  }
  return md || {};
}

// geotiff.js returns metadata items as they are in the XML
function readMetadataString(str) {
  var s = str == null ? '' : unescapeXml(String(str)).trim();
  return s || null;
}

// Descriptions of the imported bands, keyed by band number (1-based, as in
// the file), or null if none of them has one
function getBandDescriptions(bandInfo, samples) {
  var out = {};
  var found = false;
  bandInfo.forEach(function(o, i) {
    if (!o.description) return;
    out[samples[i] + 1] = o.description;
    found = true;
  });
  return found ? out : null;
}

function readMetadataNumber(str) {
  var val = str == null ? NaN : parseFloat(str);
  return isFinite(val) ? val : null;
}

// The scale and offset of each band, or null if no band is scaled
function getBandScaling(bandInfo) {
  var scales = bandInfo.map(function(o) { return o.scale != null ? o.scale : 1; });
  var offsets = bandInfo.map(function(o) { return o.offset != null ? o.offset : 0; });
  if (scales.every(function(s) { return s == 1; }) && offsets.every(function(o) { return o === 0; })) {
    return null;
  }
  return {scales: scales, offsets: offsets};
}

function getScaledNodata(nodata, scaling) {
  return nodata !== null && nodata !== undefined ?
    Math.fround(nodata * scaling.scales[0] + scaling.offsets[0]) : null;
}

// Stored values are often scaled to fit a smaller integer type, with GDAL's
// SCALE and OFFSET giving the real value: raw * scale + offset. These are
// applied here, so that elevation commands, -info and pixel readouts all see
// real values. Returns {samples, nodata} with Float32 samples.
// Nodata pixels are given the scaled nodata value, rounded to Float32 so that
// testing samples against it is exact.
// @perBand: give every sample that matches the nodata value the scaled nodata
//   value, not just the color bands of nodata pixels (for all_bands grids,
//   whose bands can have different scales)
function applyBandScaling(data, bandCount, scaling, nodata, perBand) {
  var scales = scaling.scales;
  var offsets = scaling.offsets;
  var hasNodata = nodata !== null && nodata !== undefined;
  var colorBands = Math.min(bandCount, 3);
  var out, newNodata, i, j;
  out = new Float32Array(data.length);
  newNodata = getScaledNodata(nodata, scaling);
  for (i = 0; i < data.length; i += bandCount) {
    if (hasNodata && samplesAreNodataAtOffset(data, i, bandCount, nodata)) {
      for (j = 0; j < colorBands; j++) out[i + j] = newNodata;
      j = colorBands;
    } else {
      j = 0;
    }
    for (; j < bandCount; j++) {
      out[i + j] = perBand && hasNodata && data[i + j] == nodata ? newNodata :
        data[i + j] * scales[j] + offsets[j];
    }
  }
  return {samples: out, nodata: newNodata};
}

// Units from the vertical CRS in the file's geo keys, or null. A vertical CRS
// is named by an EPSG code, which the geokeys-to-proj4 library can look up.
async function readGeoKeyVerticalUnits(image) {
  var keys = image.getGeoKeys && image.getGeoKeys() || {};
  var vertical = {};
  var lib, result, z;
  ['VerticalGeoKey', 'VerticalCSTypeGeoKey', 'VerticalUnitsGeoKey'].forEach(function(name) {
    if (keys[name] > 0) vertical[name] = keys[name];
  });
  if (Object.keys(vertical).length === 0) return null;
  try {
    lib = await loadGeoKeysToProj4Lib();
    result = lib.toProj4(vertical);
  } catch(e) {
    return null;
  }
  if (!result || result.errors && (result.errors.verticalCsNotSupported ||
      result.errors.verticalCsUnitsNotSupported)) return null;
  z = result.conversionParameters && result.conversionParameters.z;
  return getVerticalUnitsFromMeters(z);
}

function getRasterInterpretation(opts) {
  return opts.interpretation || 'image';
}

// What a GeoTIFF says about the categories of its values: a color table (a
// palette image's values are indexes into it), and GDAL's names and colors of
// each band's values (see mapshaper-geotiff-categories.mjs). The table colors
// the first band, as it does in GDAL.
// Returns {found, bands}, bands: [{names, colors}] by 0-based band index
async function readGeoTIFFCategories(image, aux) {
  var metadata = await readGeoTIFFTagString(image, 'GDAL_METADATA');
  var table = await readGeoTIFFColorTable(image);
  var bands = [], found = false, o;
  for (var i = 0; i < image.getSamplesPerPixel(); i++) {
    o = readBandCategories(metadata, aux ? aux.content : null, i);
    if (i === 0 && table) o = {names: o.names, colors: table};
    if (o.names || o.colors) found = true;
    bands.push(o);
  }
  return {found: found, bands: bands};
}

// {<index>: '#rrggbb'}, or null if the file is not a palette image
async function readGeoTIFFColorTable(image) {
  var dir = image.fileDirectory;
  var map, n, colors;
  if (getPhotometricInterpretation(image) != 3 || !dir.hasTag || !dir.hasTag('ColorMap')) return null;
  try {
    map = await dir.loadValue('ColorMap');
  } catch(e) {
    return null;
  }
  n = map ? Math.floor(map.length / 3) : 0;
  if (n === 0) return null;
  colors = {};
  for (var i = 0; i < n; i++) {
    colors[i] = '#' + [map[i], map[i + n], map[i + n * 2]].map(function(c) {
      return ((c >> 8) + 0x100).toString(16).slice(1);
    }).join('');
  }
  return colors;
}

async function readGeoTIFFTagString(image, tag) {
  var dir = image.fileDirectory;
  try {
    return dir.hasTag && dir.hasTag(tag) ? String(await dir.loadValue(tag)) : null;
  } catch(e) {
    return null; // an unreadable tag is treated like a missing one
  }
}

// Gives the grid the names of its bands' values, and a categorical raster the
// palette of its file's colors
function applyGeoTIFFCategories(raster, categories) {
  var grid = raster.grid;
  var index, fileBand, colors, palette;
  if (!categories || !categories.found) return;
  grid.sampleBands.forEach(function(b) {
    var o = categories.bands[b];
    if (o && o.names) setRasterCategoryNames(grid, b + 1, o.names);
  });
  if (raster.interpretation != 'categorical' || !grid.samples) return;
  index = getRasterDisplayBands(grid).color[0];
  fileBand = grid.sampleBands[index];
  colors = categories.bands[fileBand] && categories.bands[fileBand].colors;
  palette = colors ? getCategoryColorPalette(grid, fileBand + 1, index, colors) : null;
  if (palette) {
    raster.view.recipe = Object.assign({}, raster.view.recipe, {palette: palette});
  }
}

// @bandCount: the number of bands to be imported, which share the import size
//   limit (see getMaxImportPixelsForBands())
async function selectGeoTIFFImportImage(tiff, sourceImage, opts, bandCount) {
  var maxPixels = getMaxImportPixelsForBands(opts, bandCount);
  var sizeOpts = Object.assign({}, opts, {maxPixels: maxPixels});
  var resolution = parseImportResolution(opts.resolution);
  var renditions = await getGeoTIFFRenditions(tiff, sourceImage);
  var source = renditions[0];
  var best = getRequestedRendition(renditions, opts.rendition);
  var bestPixels;
  if (resolution && resolution.full) {
    best = best || source;
  } else if (resolution) {
    best = best || getRenditionForWidth(renditions, resolution.width);
    if (best.width > resolution.width) {
      best = getResizedImportImage(best, getRasterImportSize(best.width, best.height, opts));
    }
  } else if (!best) {
    best = source;
    bestPixels = best.width * best.height;
    if (bestPixels > maxPixels) {
      best = getAutomaticRendition(renditions, maxPixels);
      bestPixels = best.width * best.height;
      if (bestPixels > maxPixels) {
        best = getResizedImportImage(best, getRasterImportSize(best.width, best.height, sizeOpts));
      }
    }
  }
  if (renditions.length > 1 && (runningInBrowser() || opts.rendition)) {
    message(getRenditionsMessage(renditions, best));
  }
  if (best.slug != 'full' || best.width != source.width || best.height != source.height) {
    if (resolution || opts.rendition) {
      message(getImportRenditionMessage(best, source, !!opts.rendition, false));
    } else {
      warnOnce(getImportRenditionMessage(best, source, false, true) +
        (bandCount > MAX_IMPORT_BANDS ? ' The import size limit is shared by the ' + bandCount +
          ' bands; use bands= to import fewer of them.' : '') + ' ' + FULL_RESOLUTION_HINT);
    }
  }
  return best;
}

async function getGeoTIFFRenditions(tiff, sourceImage) {
  var imageCount = await tiff.getImageCount();
  var renditions = [getRenditionInfo(sourceImage, 0)];
  var image;
  for (var i = 1; i < imageCount; i++) {
    image = await tiff.getImage(i);
    renditions.push(getRenditionInfo(image, i));
  }
  return renditions;
}

function getRenditionInfo(image, index) {
  return {
    image: image,
    index: index,
    slug: index === 0 ? 'full' : 'overview-' + index,
    width: image.getWidth(),
    height: image.getHeight()
  };
}

function getRequestedRendition(renditions, slug) {
  var match;
  if (!slug) return null;
  slug = String(slug);
  match = renditions.find(function(rendition) {
    return rendition.slug == slug || rendition.width + 'x' + rendition.height == slug;
  });
  if (!match) {
    stop('Unknown GeoTIFF rendition:', slug + '.', 'Use one of:', renditions.map(function(rendition) {
      return rendition.slug;
    }).join(','));
  }
  return match;
}

function getAutomaticRendition(renditions, maxPixels) {
  var best = renditions[0];
  var bestPixels = best.width * best.height;
  var rendition, pixels;
  for (var i = 1; i < renditions.length; i++) {
    rendition = renditions[i];
    pixels = rendition.width * rendition.height;
    if (pixels <= maxPixels && (bestPixels > maxPixels || pixels > bestPixels)) {
      best = rendition;
      bestPixels = pixels;
    } else if (bestPixels > maxPixels && pixels < bestPixels) {
      best = rendition;
      bestPixels = pixels;
    }
  }
  return best;
}

function getRenditionsMessage(renditions, selected) {
  var lines = ['GeoTIFF renditions:'];
  renditions.forEach(function(rendition) {
    lines.push('  ' + rendition.slug + ': ' + rendition.width + 'x' + rendition.height +
      (rendition.slug == selected.slug ? ' [selected]' : ''));
  });
  lines.push('Use import option rendition=<slug> to select a different rendition.');
  return lines.join('\n');
}

// @requested: the rendition= option chose the rendition
// @automatic: the import size limit chose the size
function getImportRenditionMessage(importImage, source, requested, automatic) {
  var readFrom = importImage.resampled ? importImage.sourceSlug : importImage.slug;
  var size = importImage.width + 'x' + importImage.height;
  var sourceSize = source.width + 'x' + source.height;
  if (requested && !importImage.resampled) {
    return 'Importing GeoTIFF rendition ' + readFrom + ': ' + size + ' (source: ' + sourceSize + ').';
  }
  return (automatic ? 'Automatically downsampling' : 'Downsampling') +
    ' GeoTIFF raster to ' + size + ' (source: ' + sourceSize +
    (readFrom == 'full' ? '' : ', read from ' + readFrom) + ').';
}

// The smallest rendition at least @width pixels wide, so that resampling to
// @width reads as little data as possible without enlarging anything
function getRenditionForWidth(renditions, width) {
  return renditions.reduce(function(memo, rendition) {
    if (rendition.width >= width && rendition.width < memo.width) return rendition;
    return memo;
  }, renditions[0]);
}

function getResizedImportImage(importImage, size) {
  return Object.assign({}, importImage, {
    sourceSlug: importImage.slug,
    slug: importImage.slug + '-resampled',
    resampled: true,
    width: size.width,
    height: size.height
  });
}

// Returns {blockHeight, readRows(r0, r1)}, where readRows() returns the samples
// of rows [r0, r1) as the importer would store them
async function getGeoTIFFRowBlockReader(image, samples, scaling, nodata, perBand) {
  var readRows = useRGBRead(image, samples) ? function(r0, r1) {
    return image.readRGB({window: [0, r0, image.getWidth(), r1], interleave: true});
  } : await getGeoTIFFRowReader(await loadGeoTIFFLib(), image, samples);
  return {
    blockHeight: image.getTileHeight(),
    readRows: async function(r0, r1) {
      var data = await readRows(r0, r1);
      return scaling ? applyBandScaling(data, samples.length, scaling, nodata, perBand).samples : data;
    }
  };
}

async function readGeoTIFFSamples(image, samples, width, height) {
  var opts = {
    interleave: true,
    width: width,
    height: height
  };
  var data;
  if (useRGBRead(image, samples)) {
    return image.readRGB(opts);
  }
  if (width != image.getWidth() || height != image.getHeight()) {
    data = await readResampledGeoTIFFSamples(await loadGeoTIFFLib(), image, samples, width, height);
    if (data) return data;
  }
  opts.samples = samples;
  return image.readRasters(opts);
}

function useRGBRead(image, samples) {
  return samples.join(',') == '0,1,2' && getPhotometricInterpretation(image) == 6 && image.readRGB;
}

// The bands to import, and how to display them:
// {samples, displayBands, perBand}
//   samples: 0-based band indexes in the file
//   displayBands: grid.displayBands for the imported grid, or null if the
//     default display for the number of bands (getDefaultDisplayBands()) is
//     right
//   perBand: the bands are separate measurements, so nodata is tested band by
//     band (see applyBandScaling())
// Images import the bands they display. Data rasters (raster-type=continuous
// or categorical, or a type wider than 8 bits that isn't color) import every
// band, and display the first. bands= chooses the bands.
function getImportBands(image, opts) {
  var data = isDataRasterImport(image, opts);
  var samples;
  if (opts.source_bands) {
    return {samples: getRequestedSamples(image, opts.source_bands), displayBands: null, perBand: true};
  }
  if (opts.bands !== undefined && opts.bands !== null) {
    samples = parseImportBands(opts.bands, image.getSamplesPerPixel());
    if (getPhotometricInterpretation(image) == 6) {
      samples = getRequestedSamples(image, samples);
    }
  } else if (data) {
    samples = utils.range(image.getSamplesPerPixel());
  } else {
    samples = getDisplaySamples(image);
  }
  return {
    samples: samples,
    displayBands: getImportDisplayBands(image, samples, data),
    perBand: data
  };
}

function isDataRasterImport(image, opts) {
  var interpretation = opts.interpretation;
  if (interpretation == 'continuous' || interpretation == 'categorical') return true;
  if (interpretation == 'image') return false;
  return !/^u?int8$/.test(getPixelType(image)) && getColorSampleCount(image) == 1;
}

// Parses the bands= import option: "all", or a list of band numbers
// (1-based, e.g. "1,4,5"). Returns sorted 0-based band indexes.
export function parseImportBands(val, bandCount) {
  var str = String(val).trim().toLowerCase();
  var list;
  if (str == 'all') return utils.range(bandCount);
  list = str.split(',').map(function(s) {
    var num = Number(s.trim());
    if (s.trim() === '' || !utils.isInteger(num) || num < 1) {
      stop('Invalid bands= value:', val + '.', 'Use all, or band numbers starting from 1, e.g. bands=1,4,5');
    }
    if (num > bandCount) {
      stop(utils.format('This raster does not have band %d (it has %d %s)', num, bandCount,
        bandCount == 1 ? 'band' : 'bands'));
    }
    return num - 1;
  });
  return utils.uniq(list).sort(function(a, b) { return a - b; });
}

// grid.displayBands for a grid of the file's bands @samples, or null if the
// default display for the number of bands is right. A data raster shows its
// first band as gray. An image shows the bands it would display if all of
// them were imported; if some are missing, its first band as gray.
function getImportDisplayBands(image, samples, data) {
  var alphaSample = findAlphaSample(image, data ? 1 : 3);
  var alpha = samples.indexOf(alphaSample);
  var wanted = data ? [] : getDisplaySamples(image).slice(0, image.getSamplesPerPixel() < 3 ? 1 : 3);
  var color = wanted.map(function(b) { return samples.indexOf(b); });
  var defaults = getDefaultDisplayBands(samples.length);
  if (color.length === 0 || color.includes(-1)) {
    color = [samples.findIndex(function(b) { return b != alphaSample; })];
    if (color[0] == -1) color = [0];
  }
  if (color.join(',') == defaults.color.join(',') && alpha == defaults.alpha) {
    return null;
  }
  return {color: color, alpha: alpha};
}

// The bands that are displayed: the first band, or the first three as RGB,
// plus an alpha band if the file has one. As in GDAL, a band is alpha only if
// the ExtraSamples tag says so, so the near-infrared band of a four-band aerial
// image is left out instead of being shown as transparency. (A gray image's
// alpha band is left out too, since two-band gray + alpha is not displayed.)
function getDisplaySamples(image) {
  var samplesPerPixel = image.getSamplesPerPixel();
  var alpha;
  if (samplesPerPixel < 3) return [0];
  alpha = findAlphaSample(image, 3);
  return alpha > -1 ? [0, 1, 2, alpha] : [0, 1, 2];
}

// Index of the first alpha sample at or after @minSample, or -1
function findAlphaSample(image, minSample) {
  var extras = getExtraSamples(image);
  var firstExtra = getColorSampleCount(image);
  var type;
  for (var i = Math.max(minSample, firstExtra); i < image.getSamplesPerPixel(); i++) {
    type = extras[i - firstExtra];
    if (type == EXTRA_SAMPLE_ASSOCIATED_ALPHA || type == EXTRA_SAMPLE_UNASSOCIATED_ALPHA) {
      return i;
    }
  }
  return -1;
}

function getExtraSamples(image) {
  var fileDirectory = image && image.fileDirectory;
  var extras = fileDirectory && fileDirectory.actualizedFields &&
    fileDirectory.actualizedFields.get(TAG_EXTRA_SAMPLES);
  if (extras === undefined || extras === null) return [];
  return typeof extras == 'number' ? [extras] : Array.from(extras);
}

// Number of samples that the photometric interpretation accounts for; any
// others are extra samples, described by the ExtraSamples tag
function getColorSampleCount(image) {
  var photometric = getPhotometricInterpretation(image);
  if (photometric == 2 || photometric == 6 || photometric == 8) return 3; // RGB, YCbCr, CIELab
  if (photometric == 5) return 4; // CMYK
  return 1;
}

// The source_bands import option (an array of 0-based band indexes) reads the
// bands a command measures (-join) rather than the ones it would display. The
// other raster commands and the renderer expect a grid of 1, 3 or 4 display
// bands, so a grid like this should not be added to the catalog. Bands the file
// doesn't have are skipped, for the command to report. The bands of a YCbCr
// image are read together, since they are converted to RGB together.
function getRequestedSamples(image, bands) {
  var samplesPerPixel = image.getSamplesPerPixel();
  var samples = bands.filter(function(i) { return i >= 0 && i < samplesPerPixel; });
  if (getPhotometricInterpretation(image) == 6) {
    samples = utils.uniq([0, 1, 2].concat(samples));
  }
  samples.sort(function(a, b) { return a - b; });
  return samples.length > 0 ? samples : [0];
}

function getNoDataValue(image) {
  var val = image.getGDALNoData && image.getGDALNoData();
  return val == null || val === '' ? null : +val;
}

function getPixelType(image) {
  var fmt = image.getSampleFormat && image.getSampleFormat();
  var bits = image.getBitsPerSample && image.getBitsPerSample();
  if (Array.isArray(fmt)) fmt = fmt[0];
  if (Array.isArray(bits)) bits = bits[0];
  var type = fmt == 3 ? 'float' : fmt == 2 ? 'int' : 'uint';
  return bits ? type + bits : type;
}

// Returns null if the file has no tiepoint, pixel scale or transformation tags
function readImageBoundingBox(image) {
  try {
    return image.getBoundingBox().map(Number);
  } catch(e) {
    return null;
  }
}

function getImageTransformForSize(width, height, sourceBbox) {
  return [
    (sourceBbox[2] - sourceBbox[0]) / width,
    0,
    sourceBbox[0],
    0,
    (sourceBbox[1] - sourceBbox[3]) / height,
    sourceBbox[3]
  ];
}

// In a PixelIsPoint file (GTRasterTypeGeoKey 2), the tags place the centers of
// the pixels, not their corners. geotiff.js ignores the key; GDAL moves the
// origin back half a pixel, and so does the importer.
function geoTIFFPixelIsPoint(image) {
  var keys;
  try {
    keys = image.getGeoKeys();
  } catch(e) {
    return false;
  }
  return !!keys && keys.GTRasterTypeGeoKey === 2;
}

// The x, y distance from the corner of a pixel to its center
function getHalfPixelOffset(image) {
  var m = image.fileDirectory.getValue('ModelTransformation');
  var res;
  if (m) {
    return [(m[0] + m[1]) / 2, (m[4] + m[5]) / 2];
  }
  res = image.getResolution();
  return [res[0] / 2, res[1] / 2];
}

function getImageTransform(image) {
  var origin = image.getOrigin && image.getOrigin();
  var resolution = image.getResolution && image.getResolution();
  if (!origin || !resolution) return null;
  return [resolution[0], 0, origin[0], 0, resolution[1], origin[1]];
}

function getPhotometricInterpretation(image) {
  var fileDirectory = image && image.fileDirectory;
  return fileDirectory && fileDirectory.actualizedFields && fileDirectory.actualizedFields.get(262);
}

function repairDeferredOffsetArrays(image) {
  var fileDirectory = image && image.fileDirectory;
  var arrays = fileDirectory && fileDirectory.deferredArrays;
  if (!arrays || !fileDirectory.actualizedFields) return;
  // Work around geotiff.js decoding big-endian deferred offset/count arrays as little-endian.
  [273, 279, 324, 325].forEach(function(tag) {
    var deferred = arrays.get(tag);
    var values;
    if (!deferred || deferred.littleEndian) return;
    values = decodeDeferredIntegerArray(deferred);
    if (!values) return;
    fileDirectory.actualizedFields.set(tag, values);
    arrays.delete(tag);
  });
}

function decodeDeferredIntegerArray(deferred) {
  var source = deferred.source && deferred.source.arrayBuffer;
  var offset = deferred.arrayOffset;
  var length = deferred.length;
  var itemSize = deferred.itemSize;
  var view, values;
  if (!source || !length || !itemSize) return null;
  view = new DataView(source, offset, length * itemSize);
  if (itemSize == 2) {
    values = new Uint16Array(length);
    for (var i = 0; i < length; i++) values[i] = view.getUint16(i * itemSize, false);
    return values;
  }
  if (itemSize == 4) {
    values = new Uint32Array(length);
    for (var j = 0; j < length; j++) values[j] = view.getUint32(j * itemSize, false);
    return values;
  }
  if (itemSize == 8 && typeof view.getBigUint64 == 'function') {
    values = [];
    for (var k = 0; k < length; k++) values[k] = Number(view.getBigUint64(k * itemSize, false));
    return values;
  }
  return null;
}

function getSourceId(input) {
  return input && input.filename ? getFileBase(input.filename) : 'geotiff-source';
}

function getSourceInfo(input, sourceId, image, georef) {
  var content = input && input.content;
  return {
    id: sourceId,
    filename: input && input.filename || null,
    byteLength: content && content.byteLength || null,
    storage: runningInBrowser() ? 'indexeddb-pending' : 'path',
    width: image.getWidth(),
    height: image.getHeight(),
    bands: image.getSamplesPerPixel(),
    pixelType: getPixelType(image),
    worldFile: georef.worldFile || null,
    bbox: georef.bbox,
    transform: georef.transform
  };
}

// Reads the CRS a GeoTIFF claims, if mapshaper can make sense of it. A file
// with no usable CRS metadata still imports: the raster keeps the coordinates
// in its own georeferencing, and only the things that need to know what those
// coordinates mean (reprojecting, basemaps, measuring) are unavailable. So a
// CRS that cannot be read is reported and set aside, never raised as an error.
//
// A projection GeoTIFF cannot describe travels beside the file in a .aux.xml
// sidecar, which is read when the file's own geo keys come up empty. The keys
// come first, matching how GDAL treats the two: the sidecar supplements a file
// that says nothing, rather than overruling one that does.
async function importGeoTIFFCrs(dataset, image, aux) {
  var crsInfo = await getGeoTIFFCrsInfo(image);
  var fromFile = await readCrsString(crsInfo.crsString);
  // The sidecar usually states its CRS in WKT, which has to become a proj4
  // definition before it can be used like the file's own metadata.
  var sidecarSrs = fromFile || !aux ? null : parseAuxCrsString(aux.content);
  var sidecarWkt = auxCrsIsWkt(sidecarSrs) ? sidecarSrs : null;
  var sidecarString = sidecarWkt ? tryParseWktToProj(sidecarWkt) : sidecarSrs;
  var fromSidecar = await readCrsString(sidecarString);
  var found = fromFile || fromSidecar;
  if (!found) {
    dataset.info = dataset.info || {};
    reportMissingCrs(dataset, crsInfo, sidecarString);
    return;
  }
  setDatasetCrsInfo(dataset, {crs_string: found.crsString, crs: found.crs});
  if (found.assumedDatum) {
    message('This GeoTIFF describes its projection without naming a datum;',
      'assuming WGS 84.');
  }
  if (fromSidecar) {
    message('Read the CRS from ' + (aux.filename || 'a ' + AUX_EXT + ' file') +
      ', because GeoTIFF has no way to describe this projection.');
    if (sidecarWkt) {
      // Keep the sidecar's own wording, so that exporting the raster again
      // writes back what was read rather than a re-derived approximation.
      dataset.info.wkt1 = sidecarWkt;
    }
  }
}

// Returns {crsString, crs}, or null if there is no string or it cannot be used.
async function readCrsString(str) {
  var crs, assumed;
  if (!str) return null;
  try {
    await initProjLibrary({crs: str});
  } catch(e) {
    // A projection resource that would not load leaves the string to be
    // parsed with whatever is already known.
  }
  crs = tryParseCrsString(str);
  if (crs) return {crsString: str, crs: crs};
  // A projection with no earth to sit on is tried again on a WGS-84 one, the
  // datum mapshaper assumes for any data that does not name one.
  assumed = addAssumedDatum(str);
  crs = assumed ? tryParseCrsString(assumed) : null;
  return crs ? {crsString: assumed, crs: crs, assumedDatum: true} : null;
}

// GeoTIFF metadata can describe a projection without saying what shape of earth
// it applies to: the geo keys carry a transformation and its parameters, and
// the datum keys are absent or name something the EPSG database does not have.
// Since the geokeys-to-proj4 library ends every definition with +no_defs, proj
// will not supply its usual default either, and the whole projection is lost
// over a missing ellipsoid. Returns the definition with a WGS-84 datum added,
// or null if it already has one (or is not a proj4 definition at all).
function addAssumedDatum(str) {
  if (!/\+proj=/.test(str) || /\+(datum|ellps|a|b|R|nadgrids|init)=/.test(str)) {
    return null;
  }
  return str + ' +datum=WGS84';
}

// What to say about a raster that arrives without a CRS. A file that simply has
// no CRS metadata is the ordinary case for an image, and is treated the way a
// vector file with no projection metadata is: coordinates in the decimal-degree
// range are taken for WGS-84 lat-long when something needs to know, which is
// worth saying but not worth warning about. Metadata that mapshaper could not
// make sense of is a different matter, and keeps the warning.
function reportMissingCrs(dataset, crsInfo, sidecarString) {
  if (crsInfo.absent && !sidecarString) {
    if (probablyDecimalDegreeBounds(getDatasetBounds(dataset))) {
      message('This GeoTIFF has no CRS metadata. Its coordinates are in the',
        'decimal-degree range, so WGS 84 lat-long is assumed.');
    } else {
      message('This GeoTIFF has no CRS metadata, so what its coordinates refer',
        'to is unknown, and projecting it or showing it over a basemap are',
        'unavailable. If you know the CRS, name it with -proj init=<crs>',
        'crs=<crs>');
    }
    return;
  }
  warnOnce(getGeoTIFFCrsWarning(crsInfo,
    getUnusableCrsDetail(crsInfo.crsString, sidecarString)));
}

function getUnusableCrsDetail(fileString, sidecarString) {
  var tried = [fileString, sidecarString].filter(Boolean);
  if (!tried.length) return null;
  return 'Unable to use projection ' + tried.join(' or ');
}

async function getGeoTIFFCrsInfo(image) {
  var keys = image.getGeoKeys && image.getGeoKeys() || {};
  var code = keys.ProjectedCSTypeGeoKey;
  var customProjection;
  if (!hasCrsGeoKeys(keys)) {
    // Asked about a file that says nothing, the geokeys-to-proj4 library
    // answers "+proj=longlat" rather than nothing, having taken the silence for
    // a geographic CRS. That is a guess about the coordinates, not something
    // read out of the file, and mapshaper makes it later and better, from the
    // coordinate range, in the same way it does for a vector file with no
    // projection metadata.
    return {crsString: null, absent: true};
  }
  if (isGeoTIFFAuthorityCode(code)) {
    return {crsString: 'EPSG:' + code};
  }
  customProjection = await getGeoTIFFCustomProjection(keys);
  if (customProjection.crsString) return customProjection;
  code = keys.GeographicTypeGeoKey;
  if (isGeoTIFFAuthorityCode(code)) return {crsString: 'EPSG:' + code};
  return {crsString: null, warning: customProjection.warning};
}

function getGeoTIFFCrsWarning(crsInfo, detail) {
  if (detail || crsInfo && crsInfo.warning) {
    logGeoTIFFCrsWarningDetails(detail, crsInfo && crsInfo.warning);
  }
  return 'The GeoTIFF does not contain usable CRS data';
}

// Keys that say something about the CRS itself, as opposed to how the pixels
// are laid out (GTRasterTypeGeoKey) or what the file calls things (the
// citation keys).
var CRS_GEO_KEYS = [
  'GTModelTypeGeoKey',
  'GeographicTypeGeoKey', 'GeogGeodeticDatumGeoKey', 'GeogEllipsoidGeoKey',
  'GeogPrimeMeridianGeoKey', 'GeogSemiMajorAxisGeoKey',
  'GeogSemiMinorAxisGeoKey', 'GeogInvFlatteningGeoKey',
  'ProjectedCSTypeGeoKey', 'ProjectionGeoKey', 'ProjCoordTransGeoKey'
];

function hasCrsGeoKeys(keys) {
  return CRS_GEO_KEYS.some(function(name) {
    return keys[name] !== undefined && keys[name] !== null;
  });
}

function isGeoTIFFAuthorityCode(code) {
  return code > 0 && code != 32767;
}

// Reads a projection that the file spells out in its geo keys, rather than
// naming by a code.
//
// The bulk of the work is done by the geokeys-to-proj4 library, which knows the
// EPSG database and so reads datums, ellipsoids and units thoroughly. Its
// reading of the projection parameters themselves is loose, though: it drops
// the central meridian of a polar stereographic projection, the azimuth of an
// oblique Mercator, and the true-scale parallel of a Mercator. So the
// projection part of its answer is replaced with mapshaper's own reading of the
// same keys, for the projections mapshaper knows how to write.
async function getGeoTIFFCustomProjection(keys) {
  var converted = await getGeoTIFFProj4FromGeoKeys(keys);
  var projection = getGeoKeyProjection(keys);
  if (!projection) return converted;
  if (converted.crsString) {
    return {crsString: replaceProj4Projection(converted.crsString, projection)};
  }
  return {
    crsString: getGeoTIFFEllipsoidProjection(keys, projection),
    warning: converted.warning
  };
}

// A last resort for a file whose datum the library could not read: the
// projection as mapshaper reads it, on an ellipsoid taken straight from the
// geo keys.
function getGeoTIFFEllipsoidProjection(keys, projection) {
  var units = getGeoTIFFLinearUnits(keys);
  var ellipsoid = getGeoTIFFEllipsoid(keys);
  if (!units || !ellipsoid) return null;
  return projection + ' ' + ellipsoid + ' ' + units;
}

async function getGeoTIFFProj4FromGeoKeys(keys) {
  var geokeysToProj4, result;
  try {
    geokeysToProj4 = await loadGeoKeysToProj4Lib();
    result = geokeysToProj4.toProj4(keys);
  } catch(e) {
    return {crsString: null, warning: {type: 'GeoKey converter error', error: e.message || e}};
  }
  if (result && result.proj4) {
    return {crsString: normalizeGeoTIFFProj4(result.proj4)};
  }
  return {crsString: null, warning: result && result.errors || null};
}

function normalizeGeoTIFFProj4(str) {
  return String(str).replace(/\s\+axis=[^ ]+/g, '').trim();
}

function logGeoTIFFCrsWarningDetails(parseError, converterDetails) {
  if (typeof console == 'undefined' || !console.warn) return;
  console.warn('Unable to import GeoTIFF CRS metadata', {
    parseError: parseError || null,
    converterDetails: converterDetails || null
  });
}

function getGeoTIFFLinearUnits(keys) {
  var code = keys.ProjLinearUnitsGeoKey;
  if (!code || code == 9001) return '+units=m';
  if (code == 9002) return '+units=ft';
  if (code == 9003) return '+to_meter=0.3048006096012192';
  return null;
}

function getGeoTIFFEllipsoid(keys) {
  if (keys.GeographicTypeGeoKey == 4326) return '+datum=WGS84';
  if (isFinite(keys.GeogSemiMajorAxisGeoKey) && isFinite(keys.GeogInvFlatteningGeoKey)) {
    return '+a=' + keys.GeogSemiMajorAxisGeoKey + ' +rf=' + keys.GeogInvFlatteningGeoKey;
  }
  if (isFinite(keys.GeogSemiMajorAxisGeoKey) && isFinite(keys.GeogSemiMinorAxisGeoKey)) {
    return '+a=' + keys.GeogSemiMajorAxisGeoKey + ' +b=' + keys.GeogSemiMinorAxisGeoKey;
  }
  return null;
}
