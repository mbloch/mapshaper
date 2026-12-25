
import TopoJSON from '../topojson/topojson-common';
import GeoJSON from '../geojson/geojson-export';
import utils from '../utils/mapshaper-utils';
import cmd from '../mapshaper-cmd';
import { getPresimplifyFunction } from '../topojson/topojson-presimplify';
import { Bounds } from '../geom/mapshaper-bounds';
import { exportMetadata } from '../dataset/mapshaper-metadata';
import { explodePolygon } from '../commands/mapshaper-explode';
import { forEachPoint } from '../points/mapshaper-point-utils';
import { filterEmptyArcs, getAvgSegment2 } from '../paths/mapshaper-path-utils';
import { getFeatureCount, transformPointsInLayer, layerHasPoints, getUsedArcTest } from '../dataset/mapshaper-layer-utils';
import { exportIds } from '../geojson/geojson-export';
import { exportProperties } from '../geojson/geojson-export';
import { formatLayerDates } from '../datatable/mapshaper-date-format';
import { dissolveArcs } from '../paths/mapshaper-arc-dissolve';
import { setCoordinatePrecision } from '../geom/mapshaper-rounding';
import { getFrameData, fitDatasetToFrame } from '../furniture/mapshaper-frame-utils';
import { getFormattedStringify } from '../geojson/mapshaper-stringify';
import { copyDatasetForExport, datasetHasPaths, splitDataset, getDatasetBounds } from '../dataset/mapshaper-dataset-utils';
import { getOutputFileBase } from '../utils/mapshaper-filename-utils';
import { message } from '../utils/mapshaper-logging';
import { getRepairFunction } from '../paths/mapshaper-segment-intersection-repair';

TopoJSON.getPresimplifyFunction = getPresimplifyFunction;

export function exportTopoJSON(dataset, opts) {
  var extension = '.' + (opts.extension || 'json'),
      needCopy = !opts.final || datasetHasPaths(dataset) && dataset.arcs.getRetainedInterval() > 0,
      stringify = JSON.stringify;

  if (needCopy) {
    dataset = copyDatasetForExport(dataset);
  }

  if (opts.prettify) {
    stringify = getFormattedStringify('coordinates,arcs,bbox,translate,scale'.split(','));
  }

  if (opts.width > 0 || opts.height > 0) {
    // these options create a TopoJSON with pixel coordinates, including
    // origin (0,0) in the top left corner of the viewport, generally for
    // direct conversion to SVG (many online examples using d3 are like this)
    //
    opts = utils.defaults({invert_y: true}, opts);
    fitDatasetToFrame(dataset, getFrameData(dataset, opts));
  } else if (opts.fit_bbox) {
    fitDatasetToFrame(dataset, getFrameData(dataset, {fit_bbox: opts.fit_bbox}));
  }

  if (opts.precision && opts.no_quantization) {
    setCoordinatePrecision(dataset, opts.precision, !!opts.fix_geometry);
  } else if (opts.precision && (opts.quantization || opts.topojson_precision)) {
    message(`Ignoring precision=${opts.precision} -- quantization is set by another option.`);
  }

  if (opts.singles) {
    return splitDataset(dataset).map(function(dataset) {
      return {
        content: stringify(TopoJSON.exportTopology(dataset, opts)),
        filename: (dataset.layers[0].name || 'output') + extension
      };
    });
  } else {
    return [{
      filename: opts.file || getOutputFileBase(dataset) + extension,
      content: stringify(TopoJSON.exportTopology(dataset, opts))
    }];
  }
}

// Convert a dataset object to a TopoJSON topology object
// Careful -- arcs must be a copy if further processing will occur.
TopoJSON.exportTopology = function(dataset, opts) {
  var topology = {type: "Topology", arcs: []},
      hasPaths = datasetHasPaths(dataset),
      bounds = getDatasetBounds(dataset);

  if (opts.bbox && bounds.hasBounds()) {
    topology.bbox = bounds.toArray();
  }

  if (hasPaths && opts.presimplify && !dataset.arcs.getVertexData().zz) {
    // Calculate simplification thresholds if needed
    cmd.simplify(dataset, opts);
  }
  // auto-detect quantization if arcs are present
  if (!opts.no_quantization && bounds.hasBounds() &&
      (opts.quantization || useGridQuantization(opts) || hasPaths)) {
    topology.transform = transformDataset(dataset, bounds, opts);
  }
  if (hasPaths) {
    dissolveArcs(dataset); // dissolve/prune arcs for more compact output
    topology.arcs = exportArcs(dataset.arcs, bounds, opts);
    if (topology.transform) {
      deltaEncodeArcs(topology.arcs);
    }
  }

  // export layers as TopoJSON named objects
  topology.objects = dataset.layers.reduce(function(objects, lyr, i) {
    var name = lyr.name || 'layer' + (i + 1);
    objects[name] = TopoJSON.exportLayer(lyr, dataset.arcs, opts);
    return objects;
  }, {});

  if (opts.metadata) {
    topology.metadata = exportMetadata(dataset);
  }
  return topology;
};

function transformDataset(dataset, bounds, opts) {
  var quantizer = getQuantizer(dataset, bounds, opts),
      repairArcs;

  if (dataset.arcs && opts.fix_geometry) {
    // try to repair intersections caused by quantization
    dataset.arcs.transformPoints(quantizer.transform);
    repairArcs = getRepairFunction(dataset.arcs, getUsedArcTest(dataset), dataset.layers);
    dataset.arcs.transformPoints(function(x, y) {
      return [Math.round(x), Math.round(y)];
    });
    repairArcs(dataset.arcs);

  } else if (dataset.arcs) {
    dataset.arcs.transformPoints(quantizer.quantize);
  }

  // support non-standard format with quantized arcs and non-quantized points
  if (!opts.no_point_quantization) {
    dataset.layers.filter(layerHasPoints).forEach(function(lyr) {
      transformPointsInLayer(lyr, quantizer.quantize);
    });
  }

  // TODO: think about handling geometrical errors introduced by quantization,
  // e.g. segment intersections and collapsed polygon rings.
  return {
    scale: quantizer.scale,
    translate: quantizer.translate
  };
}

function getQuantizer(dataset, bounds, opts) {
  var inputGrid = dataset.info && dataset.info.input_topojson_transform;
  if (useGridQuantization(opts)) {
    return getGridQuantizer(bounds, opts.precision);
  }
  if (inputGrid && !opts.quantization && !(opts.topojson_precision > 0) &&
      datasetFitsGrid(dataset, inputGrid)) {
    return getTransformQuantizer(inputGrid);
  }
  return getBoundsQuantizer(bounds, dataset.arcs, opts);
}

// Quantize to the grid of an existing TopoJSON transform
function getTransformQuantizer(o) {
  function transform(x, y) {
    return [(x - o.translate[0]) / o.scale[0], (y - o.translate[1]) / o.scale[1]];
  }
  return {
    quantize: function(x, y) {
      var p = transform(x, y);
      return [Math.round(p[0]), Math.round(p[1])];
    },
    transform: transform,
    scale: o.scale,
    translate: o.translate
  };
}

// Test if most of the vertices in a dataset are aligned to the quantization grid
// of the TopoJSON file that the dataset was imported from. Edits like filtering,
// dissolving and simplifying don't move vertices off the grid, and clipping or
// drawing adds some new vertices. If the dataset has been projected or rescaled,
// or if most of the data is from another source, the grid no longer applies.
export function datasetFitsGrid(dataset, grid) {
  var minPct = 0.9,
      tolerance = 1e-4, // in grid units (for floating point errors)
      transform = getTransformQuantizer(grid).transform,
      arcIsUsed = getUsedArcTest(dataset),
      count = 0,
      aligned = 0;

  function addPoint(x, y) {
    var p = transform(x, y);
    count++;
    if (Math.abs(p[0] - Math.round(p[0])) < tolerance &&
        Math.abs(p[1] - Math.round(p[1])) < tolerance) aligned++;
  }

  if (dataset.arcs) {
    dataset.arcs.forEach2(function(arcId, i, n, xx, yy) {
      if (arcIsUsed && !arcIsUsed(arcId)) return;
      for (var j=i + n; i<j; i++) {
        addPoint(xx[i], yy[i]);
      }
    });
  }
  dataset.layers.filter(layerHasPoints).forEach(function(lyr) {
    forEachPoint(lyr.shapes, function(p) {
      addPoint(p[0], p[1]);
    });
  });
  return count > 0 && aligned / count >= minPct;
}

function useGridQuantization(opts) {
  return opts.precision > 0 && !opts.quantization && !(opts.topojson_precision > 0);
}

// Quantize to a grid of cells derived from the bounds of the dataset
function getBoundsQuantizer(bounds, arcs, opts) {
  var fw = bounds.getTransform(calcExportBounds(bounds, arcs, opts)),
      inv = fw.invert();
  return {
    quantize: function(x, y) {
      var p = fw.transform(x, y);
      return [Math.round(p[0]), Math.round(p[1])];
    },
    transform: function(x, y) {
      return fw.transform(x, y);
    },
    scale: [inv.mx, inv.my],
    translate: [inv.bx, inv.by]
  };
}

// Quantize to a grid of square cells with sides of length @precision, anchored
// at the origin. Files exported with the same precision share the same grid
// (e.g. adjacent map tiles), and decoded coordinates match the output of
// setCoordinatePrecision().
export function getGridQuantizer(bounds, precision) {
  var inv = 1 / precision,
      toGrid, toCoord, ox, oy;
  if (inv > 1) {
    // same rounding method as getRoundingFunction()
    inv = Math.round(inv);
    toGrid = function(c) { return c * inv; };
    toCoord = function(i) { return i / inv; };
  } else {
    toGrid = function(c) { return c / precision; };
    toCoord = function(i) { return i * precision; };
  }
  // integer offsets keep quantized coordinates small, without moving the grid
  ox = Math.round(toGrid(bounds.xmin));
  oy = Math.round(toGrid(bounds.ymin));
  return {
    quantize: function(x, y) {
      return [Math.round(toGrid(x)) - ox, Math.round(toGrid(y)) - oy];
    },
    transform: function(x, y) {
      return [toGrid(x) - ox, toGrid(y) - oy];
    },
    scale: [precision, precision],
    translate: [toCoord(ox), toCoord(oy)]
  };
}

// Export arcs as arrays of [x, y] and possibly [z] coordinates
function exportArcs(arcs, bounds, opts) {
  var fromZ = null,
      output = [];
  if (opts.presimplify) {
    fromZ = getPresimplifyFunction(bounds.width());
  }
  arcs.forEach2(function(arcId, i, n, xx, yy, zz) {
    var arc = [], p;
    for (var j=i + n; i<j; i++) {
      p = [xx[i], yy[i]];
      if (fromZ) {
        p.push(fromZ(zz[i]));
      }
      arc.push(p);
    }
    output.push(arc.length > 1 ? arc : null);
  });
  return output;
}

// Apply delta encoding in-place to an array of topojson arcs
function deltaEncodeArcs(arcs) {
  arcs.forEach(function(arr) {
    var ax, ay, bx, by, p;
    for (var i=0, n=arr.length; i<n; i++) {
      p = arr[i];
      bx = p[0];
      by = p[1];
      if (i > 0) {
        p[0] = bx - ax;
        p[1] = by - ay;
      }
      ax = bx;
      ay = by;
    }
  });
}

// Calculate the x, y extents that map to an integer unit in topojson output
// as a fraction of the x- and y- extents of the average segment.
function calcExportResolution(arcs, k) {
  // TODO: think about the effect of long lines, e.g. from polar cuts.
  var xy = getAvgSegment2(arcs);
  return [xy[0] * k, xy[1] * k];
}

// Calculate the bounding box of quantized topojson coordinates using one
// of several methods.
export function calcExportBounds(bounds, arcs, opts) {
  var unitXY, xmax, ymax;
  if (opts.topojson_precision > 0) {
    unitXY = calcExportResolution(arcs, opts.topojson_precision);
  } else if (opts.quantization > 0) {
    unitXY = [bounds.width() / (opts.quantization-1), bounds.height() / (opts.quantization-1)];
  } else {
    // default -- auto quantization at 0.02 of avg. segment len
    unitXY = calcExportResolution(arcs, 0.02);
  }
  xmax = Math.ceil(bounds.width() / unitXY[0]) || 0;
  ymax = Math.ceil(bounds.height() / unitXY[1]) || 0;
  return new Bounds(0, 0, xmax, ymax);
}

TopoJSON.exportProperties = function(geometries, table, opts) {
  var properties = exportProperties(table, opts),
      ids = exportIds(table, opts);
  geometries.forEach(function(geom, i) {
    if (properties) {
      geom.properties = properties[i];
    }
    if (ids) {
      geom.id = ids[i];
    }
  });
};

// Export a mapshaper layer as a TopoJSON GeometryCollection
TopoJSON.exportLayer = function(lyr, arcs, opts) {
  var n = getFeatureCount(lyr),
      geometries = [],
      exporter = TopoJSON.exporters[lyr.geometry_type] || null,
      shp;
  for (var i=0; i<n; i++) {
    shp = exporter && lyr.shapes[i];
    if (shp) {
      geometries[i] = exporter(shp, arcs, opts);
    } else {
      geometries[i] = {type: null};
    }
  }
  if (lyr.data) {
    TopoJSON.exportProperties(geometries, formatLayerDates(lyr).data, opts);
  }
  return {
    type: "GeometryCollection",
    geometries: geometries
  };
};

TopoJSON.exportPolygonGeom = function(shape, coords, opts) {
  var geom = {};
  shape = filterEmptyArcs(shape, coords);
  if (!shape || shape.length === 0) {
    geom.type = null;
  } else if (shape.length > 1) {
    geom.arcs = explodePolygon(shape, coords, opts.invert_y);
    if (geom.arcs.length == 1) {
      geom.arcs = geom.arcs[0];
      geom.type = "Polygon";
    } else {
      geom.type = "MultiPolygon";
    }
  } else {
    geom.arcs = shape;
    geom.type = "Polygon";
  }
  return geom;
};

TopoJSON.exportLineGeom = function(shape, coords) {
  var geom = {};
  shape = filterEmptyArcs(shape, coords);
  if (!shape || shape.length === 0) {
    geom.type = null;
  } else if (shape.length == 1) {
    geom.type = "LineString";
    geom.arcs = shape[0];
  } else {
    geom.type = "MultiLineString";
    geom.arcs = shape;
  }
  return geom;
};

TopoJSON.exporters = {
  polygon: TopoJSON.exportPolygonGeom,
  polyline: TopoJSON.exportLineGeom,
  point: GeoJSON.exportPointGeom
};
