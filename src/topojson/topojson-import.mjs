import TopoJSON from '../topojson/topojson-common';
import GeoJSON from '../geojson/geojson-common';
import { getRoundingFunction } from '../geom/mapshaper-rounding';
import utils from '../utils/mapshaper-utils';
import { ArcCollection } from '../paths/mapshaper-arcs';
import { importMetadata } from '../dataset/mapshaper-metadata';
import { layerHasPaths, divideFeaturesByType } from '../dataset/mapshaper-layer-utils';
import { forEachPoint } from '../points/mapshaper-point-utils';
import { stop } from '../utils/mapshaper-logging';
import { importCRS } from '../geojson/geojson-import';
import geom from '../geom/mapshaper-geom';
import { DataTable } from '../datatable/mapshaper-data-table';
import { cleanShapes } from '../paths/mapshaper-path-repair-utils';
import { fixInconsistentFields } from '../datatable/mapshaper-data-utils';
import { reversePath } from '../paths/mapshaper-path-utils';
import { cutStitchedShapes } from '../topojson/topojson-antimeridian';
import { buildTopology } from '../topology/mapshaper-topology';

// Convert a TopoJSON topology into mapshaper's internal format
// Side-effect: data in topology is modified
//
export function importTopoJSON(topology, opts) {
  var dataset, arcs, layers, cut;

  if (utils.isString(topology)) {
    topology = JSON.parse(topology);
  }

  if (topology.arcs && topology.arcs.length > 0) {
    // TODO: apply transform to ArcCollection, not input arcs
    if (topology.transform) {
      decodeArcs(topology.arcs, topology.transform);
    }

    if (opts && opts.precision) {
      roundCoords(topology.arcs, opts.precision);
    }

    cut = cutStitchedShapes(topology);
    arcs = new ArcCollection(topology.arcs);
  }

  layers = Object.keys(topology.objects).reduce(function(memo, name) {
    var layers = TopoJSON.importObject(topology.objects[name], arcs, opts),
        lyr;
    for (var i=0, n=layers.length; i<n; i++) {
      lyr = layers[i];
      lyr.name = name; // TODO: consider type-suffixes if different-typed layers
      memo.push(lyr);
    }
    return memo;
  }, []);

  layers.forEach(function(lyr) {
    if (layerHasPaths(lyr)) {
      // Cleaning here may be unnecessary
      // (cleanPathsAfterImport() is called in mapshaper-import.js)
      cleanShapes(lyr.shapes, arcs, lyr.geometry_type);
    }
    if (lyr.geometry_type == 'point' && topology.transform) {
      decodePoints(lyr.shapes, topology.transform);
    }
    if (lyr.data) {
      fixInconsistentFields(lyr.data.getRecords());
    }
  });

  dataset = {
    layers: layers,
    arcs: arcs,
    info: {}
  };
  if (cut) {
    buildTopology(dataset); // (also removes the original arcs of the cut shapes)
  }
  if (isValidTransform(topology.transform)) {
    // the original quantization grid can be reused on export
    dataset.info.input_topojson_transform = {
      scale: topology.transform.scale.concat(),
      translate: topology.transform.translate.concat()
    };
  }
  importCRS(dataset, topology);
  if (topology.metadata) {
    importMetadata(dataset, topology.metadata);
  }
  return dataset;
}

function isValidTransform(o) {
  return !!o && [o.scale, o.translate].every(function(arr) {
    return Array.isArray(arr) && arr.length == 2 && arr.every(utils.isFiniteNumber);
  }) && o.scale[0] !== 0 && o.scale[1] !== 0;
}

function decodePoints(shapes, transform) {
  var decodeX = getDecoder(transform.scale[0], transform.translate[0]),
      decodeY = getDecoder(transform.scale[1], transform.translate[1]);
  forEachPoint(shapes, function(p) {
    p[0] = decodeX(p[0]);
    p[1] = decodeY(p[1]);
  });
}

// Returns a function for converting quantized x or y coordinates to decoded
// coordinates.
//
// If the quantization grid is anchored at the origin (like the output of
// -o precision=), points are decoded using their distance from the origin
// instead of their distance from the corner of the dataset. This way, a point
// gets exactly the same coordinates in every file that uses the same grid.
// (Otherwise, floating point errors would prevent about a quarter of
// coordinates from matching.)
export function getDecoder(scale, translate) {
  var inv = Math.round(1 / scale),
      offs;
  if (1 / inv === scale) { // e.g. 0.01, 0.25, 1
    offs = Math.round(translate * inv);
    if (offs / inv === translate) {
      return function(c) { return (c + offs) / inv; };
    }
  } else if (scale > 1) {
    offs = Math.round(translate / scale);
    if (offs * scale === translate) {
      return function(c) { return (c + offs) * scale; };
    }
  }
  return function(c) { return c * scale + translate; };
}

function decodeArcs(arcs, transform) {
  var decodeX = getDecoder(transform.scale[0], transform.translate[0]),
      decodeY = getDecoder(transform.scale[1], transform.translate[1]);

  arcs.forEach(function(arc) {
    var prevX = 0,
        prevY = 0,
        xy, x, y;
    for (var i=0, len=arc.length; i<len; i++) {
      xy = arc[i];
      x = xy[0] + prevX;
      y = xy[1] + prevY;
      xy[0] = decodeX(x);
      xy[1] = decodeY(y);
      prevX = x;
      prevY = y;
    }
  });
}


// TODO: consider removing dupes...
function roundCoords(arcs, precision) {
  var round = getRoundingFunction(precision),
      p;
  arcs.forEach(function(arc) {
    for (var i=0, len=arc.length; i<len; i++) {
      p = arc[i];
      p[0] = round(p[0]);
      p[1] = round(p[1]);
    }
  });
}

TopoJSON.importObject = function(obj, arcs, opts) {
  var importer = new TopoJSON.GeometryImporter(arcs, opts);
  var geometries = obj.type == 'GeometryCollection' ? obj.geometries : [obj];
  geometries.forEach(importer.addGeometryObject, importer);
  return importer.done();
};

//
//
TopoJSON.GeometryImporter = function(arcs, opts) {
  var idField = opts && opts.id_field || GeoJSON.ID_FIELD,
      properties = [],
      shapes = [], // topological ids
      types = [],
      dataNulls = 0,
      collectionType = null,
      shapeId;

  this.addGeometryObject = function(geom) {
    var rec = geom.properties || null;
    shapeId = shapes.length;
    shapes[shapeId] = null;
    if ('id' in geom) {
      rec = rec || {};
      rec[idField] = geom.id;
    }
    properties[shapeId] = rec;
    if (!rec) dataNulls++;
    if (geom.type) {
      this.addShape(geom);
    }
  };

  this.addShape = function(geom) {
    var curr = shapes[shapeId];
    var type = GeoJSON.translateGeoJSONType(geom.type);
    var shape;
    if (geom.type == "GeometryCollection") {
      geom.geometries.forEach(this.addShape, this);
    } else if (type) {
      this.setGeometryType(type);
      shape = TopoJSON.shapeImporters[geom.type](geom, arcs);
      // TODO: better shape validation
      if (!shape || !shape.length) {
        // do nothing
      } else if (!Array.isArray(shape[0])) {
        stop("Invalid TopoJSON", geom.type, "geometry");
      } else {
        shapes[shapeId] = curr ? curr.concat(shape) : shape;
      }
    } else if (geom.type) {
      stop("Invalid TopoJSON geometry type:", geom.type);
    }
  };

  this.setGeometryType = function(type) {
    var currType = shapeId < types.length ? types[shapeId] : null;
    if (!currType) {
      types[shapeId] = type;
      this.updateCollectionType(type);
    } else if (currType != type) {
      stop("Unable to import mixed-type TopoJSON geometries");
    }
  };

  this.updateCollectionType = function(type) {
    if (!collectionType) {
      collectionType = type;
    } else if (type && collectionType != type) {
      collectionType = 'mixed';
    }
  };

  this.done = function() {
    var layers;
    if (collectionType == 'mixed') {
      layers = divideFeaturesByType(shapes, properties, types);
    } else {
      layers = [{
        geometry_type: collectionType,
        shapes : collectionType ? shapes : null,
        data: dataNulls < shapes.length ? new DataTable(properties) : null
      }];
    }
    return layers;
  };
};

// TODO: check that interior ring bboxes are contained in external ring
// TODO: check that rings are closed
TopoJSON.importPolygonArcs = function(rings, arcs) {
  var ring = rings[0],
      imported = null, area;
  if (!arcs) stop("Invalid TopoJSON file: missing arc data.");
  area = ring ? geom.getPlanarPathArea(ring, arcs) : null;
  if (!area) {
    return null;
  }
  if (area < 0) reversePath(ring);
  imported = [ring];
  for (var i=1; i<rings.length; i++) {
    ring = rings[i];
    area = geom.getPlanarPathArea(ring, arcs);
    if (!area) continue;
    if (area > 0) reversePath(ring);
    imported.push(ring);
  }
  return imported;
};

TopoJSON.shapeImporters = {
  Point: function(geom) {
    return [geom.coordinates];
  },
  MultiPoint: function(geom) {
    return geom.coordinates;
  },
  LineString: function(geom) {
    return [geom.arcs];
  },
  MultiLineString: function(geom) {
    return geom.arcs;
  },
  Polygon: function(geom, arcColl) {
    return TopoJSON.importPolygonArcs(geom.arcs, arcColl);
  },
  MultiPolygon: function(geom, arcColl) {
    return geom.arcs.reduce(function(memo, arr) {
      var rings = TopoJSON.importPolygonArcs(arr, arcColl);
      if (rings) {
        memo = memo ? memo.concat(rings) : rings;
      }
      return memo;
    }, null);
  }
};
