import { Bounds } from '../geom/mapshaper-bounds';
import { getDatasetCRS, getScaleFactorAtXY} from '../crs/mapshaper-projections';
import { getDatasetBounds } from '../dataset/mapshaper-dataset-utils';
import { getFurnitureLayerData, getFurnitureLayerType, layerIsFurniture } from '../furniture/mapshaper-furniture-utils';
import { error, stop, warn } from '../utils/mapshaper-logging';
import { layerIsRectangle, getLayerBounds } from '../dataset/mapshaper-layer-utils';
import { layerHasRaster } from '../dataset/mapshaper-layer-type-utils';
import { getRasterBBox, getRasterWidth, getRasterHeight } from '../rasters/mapshaper-raster-utils';
import { transformPoints } from '../dataset/mapshaper-dataset-utils';
import { parseSizeParam } from '../geom/mapshaper-units';
import utils from '../utils/mapshaper-utils';
/*
{
  width: size[0],
  height: size[1],
  bbox: bounds.toArray(),
  type: 'frame'
}
*/


// @dataset the (merged) dataset being exported
export function getFrameData(dataset, exportOpts) {
  var frameLyr = findFrameLayerInDataset(dataset);
  var data;
  if (exportOpts.native_res && (frameLyr || exportOpts.gui_frame?.data)) {
    stop('The native-res option only applies to maps without a frame');
  }
  if (exportOpts.gui_frame?.data) {
    data = Object.assign({}, exportOpts.gui_frame.data, {
      bbox: exportOpts.gui_frame.data.bbox.slice()
    });
    if (exportOpts.width > 0 || exportOpts.height > 0) {
      data = resizeFrameForExport(data, exportOpts);
    }
  } else if (frameLyr) {
    data = getFrameLayerData(frameLyr, dataset.arcs, getDatasetCRS(dataset));
    if (exportOpts.width > 0 || exportOpts.height > 0) {
      data = resizeFrameForExport(data, exportOpts);
    }
  } else {
    data = calcFrameData(dataset, exportOpts);
  }
  data.invert_y = !!exportOpts.invert_y;
  data.crs = getDatasetCRS(dataset);
  return data;
}

function resizeFrameForExport(frame, opts) {
  var bounds = new Bounds(frame.bbox);
  // A stored frame is an exact geographic crop. The SVG exporter's default
  // 1px content margin applies only to frameless output.
  var outputOpts = Object.assign({}, opts, {margin: 0});
  var outputBounds = calcOutputBounds(bounds, outputOpts);
  var data = {
    type: 'frame',
    bbox: bounds.toArray(),
    bbox2: outputBounds.toArray(),
    width: Math.round(outputBounds.width()),
    height: Math.round(outputBounds.height()) || 1,
    // The authored unit still describes this frame, but an explicit output size
    // supersedes any fixed page shape, so the aspect is no longer pinned.
    aspect_ratio: null,
    units: frame.units || 'px'
  };
  if (data.width != frame.width || data.height != frame.height) {
    warn(
      `Output size ${data.width}×${data.height}px overrides the map frame's ` +
      `nominal size ${frame.width}×${frame.height}px; symbol and label sizes are not rescaled.`
    );
  }
  return data;
}

export function fitDatasetToFrame(dataset, frame) {
  var bounds = new Bounds(frame.bbox);
  var bounds2 = frame.bbox2 ? new Bounds(frame.bbox2) : new Bounds(0, 0, frame.width, frame.height);
  if (!frame.stretch) bounds.fillOut(bounds2.width() / bounds2.height());
  var fwd = bounds.getTransform(bounds2, frame.invert_y);
  transformPoints(dataset, function(x, y) {
    return fwd.transform(x, y);
  });
}

export function getFrameLayerData(lyr, arcs, crs) {
  if (!isFrameLayer(lyr, arcs)) {
    error('Invalid map frame layer');
  }
  var bounds = getLayerBounds(lyr, arcs);
  var d = getSingleFrameRecord(lyr);
  var w = d.width;
  var hasFixedAspect = utils.isFiniteNumber(d.frame_aspect_ratio) &&
    d.frame_aspect_ratio > 0;
  var aspectRatio = hasFixedAspect ? d.frame_aspect_ratio :
    bounds.width() / bounds.height();
  // prevent rounding errors (like 1000.0000000002)
  var h = Math.round(w / aspectRatio);
  var data = {
    type: 'frame',
    width: w,
    height: h,
    bbox: bounds.toArray(),
    aspect_ratio: hasFixedAspect ? d.frame_aspect_ratio : null,
    units: d.frame_units || 'px'
  };
  if (crs) data.crs = crs;
  return data;
}


export function calcFrameData(dataset, opts) {
  var inputBounds, outputBounds;
  if (opts.native_res) {
    return calcNativeResFrameData(dataset, opts);
  }
  if (opts.svg_bbox) {
    inputBounds = new Bounds(opts.svg_bbox);
    opts = Object.assign({margin: 0}, opts); // prevent default pixel margin around content
  } else {
    inputBounds = getDatasetBounds(dataset);
  }
  // side effect: inputBounds may be expanded to add margins
  outputBounds = calcOutputBounds(inputBounds, opts);
  return {
    bbox: inputBounds.toArray(),
    bbox2: outputBounds.toArray(),
    width: Math.round(outputBounds.width()),
    height: Math.round(outputBounds.height()) || 1,
    type: 'frame'
  };
}

// The native-res option: one output pixel per cell of the finest raster grid.
// Cells are often not square (e.g. after -resample rounds a dimension), so the
// frame is stretched to scale x and y separately rather than padded to the
// page's aspect ratio.
function calcNativeResFrameData(dataset, opts) {
  var cell = getNativeResCellSize(dataset, opts);
  var bounds = opts.svg_bbox ? new Bounds(opts.svg_bbox) : getDatasetBounds(dataset);
  var margins = parseMarginOption(opts.margin);
  bounds.padBounds(margins[0] * cell[0], margins[1] * cell[1],
    margins[2] * cell[0], margins[3] * cell[1]);
  return {
    bbox: bounds.toArray(),
    width: Math.max(1, Math.round(bounds.width() / cell[0])),
    height: Math.max(1, Math.round(bounds.height() / cell[1])),
    stretch: true,
    type: 'frame'
  };
}

// Returns [cell width, cell height] in map units
function getNativeResCellSize(dataset, opts) {
  var widths = [], heights = [];
  if (opts.width > 0 || opts.height > 0 || opts.max_height > 0 ||
      +opts.pixels || opts.svg_scale > 0 || opts.fit_bbox) {
    stop('The native-res option can not be combined with width=, height=, max-height=, pixels= or svg-scale=');
  }
  dataset.layers.filter(layerHasRaster).forEach(function(lyr) {
    var bbox = getRasterBBox(lyr.raster);
    var cols = getRasterWidth(lyr.raster);
    var rows = getRasterHeight(lyr.raster);
    if (!bbox || cols > 0 === false || rows > 0 === false) return;
    widths.push(Math.abs(bbox[2] - bbox[0]) / cols);
    heights.push(Math.abs(bbox[3] - bbox[1]) / rows);
  });
  if (widths.length === 0) {
    stop('The native-res option requires a raster layer');
  }
  return [Math.min.apply(null, widths), Math.min.apply(null, heights)];
}

// Used by mapshaper-frame  TODO: refactor
export function getFrameSize(bounds, opts) {
  var aspectRatio = bounds.width() / bounds.height();
  var height, width;
  if (opts.pixels) {
    width = Math.sqrt(+opts.pixels * aspectRatio);
  } else {
    width = +opts.width;
  }
  height = width / aspectRatio;
  return [Math.round(width), Math.round(height)];
}


export var frameReservedFields =
  ['type', 'width', 'height', 'frame_aspect_ratio', 'frame_units'];

export function parseFrameSize(arg) {
  var str = String(arg).toLowerCase();
  var units = /px|pix/.test(str) && 'px' ||
    /pt|point/.test(str) && 'pt' ||
    /in/.test(str) && 'in' ||
    /cm/.test(str) && 'cm' ||
    'px';
  return {valuePx: parseSizeParam(arg), units: units};
}

export function formatFrameSizeForDisplay(frame) {
  var units = frame.units || 'px';
  var k = units == 'in' ? 72 :
    units == 'cm' ? 28.3465 : 1;
  return formatFrameDimension(frame.width / k) + ' × ' +
    formatFrameDimension(frame.height / k) + ' ' + units;
}

function formatFrameDimension(value) {
  var rounded = Math.round(value * 100) / 100;
  return String(rounded);
}

export function isFrameReservedField(name) {
  return frameReservedFields.includes(name);
}

export function demoteFrameLayer(lyr, operation) {
  var rec = lyr.data && lyr.data.getRecords()[0];
  if (!rec) return;
  operation = operation || 'frame';
  lyr.data.captureTableBefore({operation: operation});
  frameReservedFields.forEach(function(field) {
    delete rec[field];
  });
  lyr.data.markChanged({operation: operation});
}

export function getSingleFrameRecord(lyr) {
  if (!lyr || !lyr.data || !lyr.shapes ||
      lyr.shapes.length != 1 || lyr.data.size() != 1) {
    return null;
  }
  return lyr.data.getReadOnlyRecordAt(0) || null;
}

// @lyr dataset layer
export function isFrameLayer(lyr, arcs) {
  var rec = getSingleFrameRecord(lyr);
  return !!rec &&
    lyr.geometry_type == 'polygon' &&
    rec.type == 'frame' &&
    utils.isFiniteNumber(rec.width) &&
    rec.width > 0 &&
    layerIsRectangle(lyr, arcs);
}

export function findFrameLayerInDataset(dataset) {
  return utils.find(dataset.layers, function(lyr) {
    return isFrameLayer(lyr, dataset.arcs);
  });
}

// Furniture (scalebars, etc.) belongs to a frame by sharing its dataset.
// Furniture in a dataset without a frame is an ordinary standalone layer.
export function getFrameFurnitureLayers(dataset) {
  if (!dataset || !findFrameLayerInDataset(dataset)) return [];
  return dataset.layers.filter(layerIsFurniture);
}

export function findFrameFurnitureLayer(dataset, type) {
  return getFrameFurnitureLayers(dataset).find(function(lyr) {
    return getFurnitureLayerType(lyr) == type;
  }) || null;
}

// True for a map frame and for the furniture that belongs to it: layers that
// describe the map layout rather than holding map content.
export function isFrameComponentLayer(lyr, dataset) {
  if (!dataset) return false;
  if (isFrameLayer(lyr, dataset.arcs)) return true;
  return layerIsFurniture(lyr) && !!findFrameLayerInDataset(dataset);
}

// Checks the frames that the catalog would hold after adding layers and
// removing others, so that a change can be refused before it is made:
// a dataset holds at most one frame, and frame names are unique.
// @additions [{layer, dataset}] layers about to be added
// @removals layers about to be removed
export function assertFrameUpdateIsValid(catalog, additions, removals) {
  var removed = removals || [];
  var frames = catalog.getLayers().concat(additions || []).filter(function(o) {
    return !removed.includes(o.layer) && isFrameLayer(o.layer, o.dataset.arcs);
  });
  frames = frames.filter(function(o, i) {
    return frames.findIndex(function(o2) {
      return o2.layer == o.layer;
    }) == i;
  });
  assertValidFrames(frames);
}

export function assertValidFrames(frames) {
  var names = [];
  frames.forEach(function(o, i) {
    var name = o.layer.name;
    if (frames.findIndex(function(o2) { return o2.dataset == o.dataset; }) < i) {
      stop('A dataset can contain only one map frame:', getFrameName(o));
    }
    if (name && names.includes(name)) {
      stop('Map frame names must be unique. Use name= to give the new frame a different name:', name);
    }
    names.push(name);
  });
}

export function assertCatalogCanAddDatasets(catalog, datasets, removals) {
  var existingDatasets = catalog.getDatasets();
  var additions = [];
  datasets.forEach(function(dataset) {
    if (existingDatasets.includes(dataset)) return;
    dataset.layers.forEach(function(lyr) {
      additions.push({layer: lyr, dataset: dataset});
    });
  });
  assertFrameUpdateIsValid(catalog, additions, removals);
}

function getFrameName(o) {
  return o.layer.name || '[unnamed frame]';
}

export function getFrameLayerBounds(lyr) {
  return new Bounds(getFurnitureLayerData(lyr).bbox);
}

// @data frame data, including crs property if available
// Returns a single value: the ratio or
export function getMapFrameMetersPerPixel(data) {
  var bounds = new Bounds(data.bbox);
  var k, toMeters, metersPerPixel;
  if (data.crs) {
    // TODO: handle CRS without inverse projections
    // scale factor is the ratio of coordinate distance to true distance at a point
    k = getScaleFactorAtXY(bounds.centerX(), bounds.centerY(), data.crs);
    toMeters = data.crs.to_meter;
  } else {
    // Assuming coordinates are meters and k is 1 (not safe)
    // A warning should be displayed when relevant furniture element is created
    k = 1;
    toMeters = 1;
  }
  metersPerPixel = bounds.width() / k * toMeters / data.width;
  return metersPerPixel;
}


// bounds: Bounds object containing bounds of content in geographic coordinates
// returns Bounds object containing output bounds
// side effect: bounds param is modified to match the output frame
export function calcOutputBounds(bounds, opts) {
  var padX = 0,
      padY = 0,
      offX = 0,
      offY = 0,
      width = bounds.width(),
      height = bounds.height(),
      margins = parseMarginOption(opts.margin),
      marginX = margins[0] + margins[2],
      marginY = margins[1] + margins[3],
      // TODO: add option to tweak alignment of content when both width and height are given
      wx = 0.5, // how padding is distributed horizontally (0: left aligned, 0.5: centered, 1: right aligned)
      wy = 0.5, // vertical padding distribution
      width2, height2, size2, kx, ky;

  if (opts.fit_bbox) {
    // scale + shift content to fit within a bbox
    offX = opts.fit_bbox[0];
    offY = opts.fit_bbox[1];
    width2 = opts.fit_bbox[2] - offX;
    height2 = opts.fit_bbox[3] - offY;
    marginX = marginY = 0; // TODO: support margins

  } else if (opts.svg_scale > 0) {
    // alternative to using a fixed width (e.g. when generating multiple files
    // at a consistent geographic scale)
    width2 = width / opts.svg_scale + marginX;
    height2 = 0;
  } else if (+opts.pixels) {
    size2 = getFrameSize(bounds, opts);
    width2 = size2[0];
    height2 = size2[1];
  } else {
    height2 = opts.height || 0;
    width2 = opts.width || (height2 > 0 ? 0 : 800); // 800 is default width
  }

  if (height2 > 0) {
    // vertical meters per pixel to fit height param
    ky = (height || width || 1) / (height2 - marginY);
  }
  if (width2 > 0) {
    // horizontal meters per pixel to fit width param
    kx = (width || height || 1) / (width2 - marginX);
  }

  if (!width2) { // height2 and ky are defined, set width to match
    kx = ky;
    width2 = width > 0 ? marginX + width / kx : height2; // export square graphic if content has 0 width (reconsider this?)
  } else if (!height2) { // width2 and kx are set, set height to match
    ky = kx;
    height2 = height > 0 ? marginY + height / ky : width2;
    // limit height if max_height is defined
    if (opts.max_height > 0 && height2 > opts.max_height) {
      ky = kx * height2 / opts.max_height;
      height2 = opts.max_height;
    }
  }

  // add padding, if needed
  if (kx > ky) { // content is wide -- need to pad vertically
    ky = kx;
    padY = ky * (height2 - marginY) - height;
  } else if (ky > kx) { // content is tall -- need to pad horizontally
    kx = ky;
    padX = kx * (width2 - marginX) - width;
  }

  bounds.padBounds(
    margins[0] * kx + padX * wx,
    margins[1] * ky + padY * wy,
    margins[2] * kx + padX * (1 - wx),
    margins[3] * ky + padY * (1 - wy));

  if (!(width2 > 0 && height2 > 0)) {
    error("Missing valid height and width parameters");
  }
  if (!(kx === ky && kx > 0)) {
    error("Missing valid margin parameters");
  }

  return new Bounds(offX, offY, width2 + offX, height2 + offY);
}

export function parseMarginOption(opt) {
  var str = utils.isNumber(opt) ? String(opt) : opt || '';
  var margins = str.trim().split(/[, ] */);
  if (margins.length == 1) margins.push(margins[0]);
  if (margins.length == 2) margins.push(margins[0], margins[1]);
  if (margins.length == 3) margins.push(margins[2]);
  return margins.map(function(str) {
    var px = parseFloat(str);
    return isNaN(px) ? 0 : px; // 0 is default
  });
}
