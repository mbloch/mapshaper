import { PathImporter, cleanPathsAfterImport } from '../paths/mapshaper-path-import';
import { buildTopology } from '../topology/mapshaper-topology';
import { mergeDatasets } from '../dataset/mapshaper-merging';
import { clipLayersByBBox } from '../commands/mapshaper-clip-erase';
import { explodePolygon } from '../commands/mapshaper-explode';
import { DataTable } from '../datatable/mapshaper-data-table';
import cmd from '../mapshaper-cmd';
import '../commands/mapshaper-dissolve';
import '../commands/mapshaper-filter'; // used by clipping
import { MVT_LINESTRING, MVT_POINT, MVT_POLYGON, groupMVTRings } from './mapshaper-mvt';
import { WEB_MERCATOR_RADIUS } from './mapshaper-tile-math';

// Joins the features of adjacent vector tiles into whole features.
//
// A tile holds the parts of features that fall within it, plus a margin
// (buffer) around it. Each tile's polygons and lines are clipped to the tile,
// and the pieces of a feature are joined by dissolving pieces with identical
// attributes (tile feature ids can't be used: some tile generators number the
// features of each tile separately). Dissolving also merges distinct features
// with identical attributes, so the results are divided into their parts.
//
// Polygon pieces share their tile edge exactly, and are dissolved with
// allow_overlaps, which joins them without merging overlapping features. Line
// pieces end on the tile edge, but adjacent tiles can cross the edge at
// slightly different points (each tile is simplified separately), so matching
// line ends on either side of an edge are first moved to a common point.

var WORLD_SIZE = 2 * Math.PI * WEB_MERCATOR_RADIUS;
var HALF_WORLD = WORLD_SIZE / 2;
// largest distance between matching line ends on a tile edge, in tile units
var SEAM_TOLERANCE = 8;

var GEOMETRY_TYPES = {};
GEOMETRY_TYPES[MVT_POINT] = 'point';
GEOMETRY_TYPES[MVT_LINESTRING] = 'polyline';
GEOMETRY_TYPES[MVT_POLYGON] = 'polygon';

// @tiles array of {z, x, y, layers}, where layers is the output of
//   decodeMVT(); x may exceed the zoom's tile count, for a range of tiles
//   that crosses the antimeridian
// Returns a dataset in Web Mercator coordinates, with a layer for each source
// layer and geometry type. A layer is named after its source layer, with a
// suffix if the source layer has more than one geometry type.
export function stitchVectorTiles(tiles) {
  var groups = [];
  var index = {};
  var keys = new Map(); // attribute key -> attributes
  var clipped = []; // datasets of polygons clipped to their tile
  var datasets;
  tiles.forEach(function(tile) {
    var dataset = addTileFeatures(tile, getGroup, keys);
    if (dataset) clipped.push(dataset);
  });
  snapSeamEndpoints(groups);
  datasets = [
    stitchPolygons(groups.filter(function(g) { return g.type == 'polygon'; }), clipped, keys),
    stitchPolylines(groups.filter(function(g) { return g.type == 'polyline'; }), keys),
    importPoints(groups.filter(function(g) { return g.type == 'point'; }))
  ].filter(Boolean);
  return orderLayers(datasets.length > 0 ? mergeDatasets(datasets) : {layers: [], arcs: null, info: {}}, groups);

  function getGroup(layerName, type) {
    var id = layerName + '\u0000' + type;
    if (!index[id]) {
      index[id] = {
        id: id,
        source: layerName,
        type: type,
        polygons: [], // features that lie within their tile
        lines: [], // line pieces
        points: []
      };
      groups.push(index[id]);
    }
    return index[id];
  }
}

// Returns a dataset of the tile's polygons that were clipped, or null
function addTileFeatures(tile, getGroup, keys) {
  var tileGroups = [];
  tile.layers.forEach(function(layer) {
    var extent = layer.extent;
    var k = WORLD_SIZE / (extent * Math.pow(2, tile.z));
    var x0 = tile.x * extent, y0 = tile.y * extent;
    var toMercator = function(p) {
      return [(x0 + p[0]) * k - HALF_WORLD, HALF_WORLD - (y0 + p[1]) * k];
    };
    layer.features.forEach(function(f) {
      var type = GEOMETRY_TYPES[f.type];
      var group = getGroup(layer.name, type);
      if (type == 'point') {
        addPoints(f, extent, toMercator, group);
      } else if (type == 'polyline') {
        addLinePieces(f, extent, toMercator, tile, group, keys);
      } else {
        addPolygon(f, extent, toMercator, group, keys, tileGroups);
      }
    });
  });
  return clipTilePolygons(tile, tileGroups);
}

// Points in the tile's buffer are kept by the tile they fall in
function addPoints(f, extent, toMercator, group) {
  f.geometry.forEach(function(path) {
    var p = path[0];
    if (p[0] >= 0 && p[1] >= 0 && p[0] < extent && p[1] < extent) {
      group.points.push({point: toMercator(p), properties: f.properties});
    }
  });
}

function addLinePieces(f, extent, toMercator, tile, group, keys) {
  var key = getAttributeKey(f.properties, keys);
  f.geometry.forEach(function(path) {
    clipPathToTile(path, extent).forEach(function(piece) {
      group.lines.push({
        key: key,
        points: piece.map(toMercator),
        start: getSeamEnd(piece[0], extent, tile),
        end: getSeamEnd(piece[piece.length - 1], extent, tile)
      });
    });
  });
}

function addPolygon(f, extent, toMercator, group, keys, tileGroups) {
  var polygons = groupMVTRings(f.geometry);
  var feature, crossesEdge;
  if (polygons.length === 0) return;
  crossesEdge = f.geometry.some(function(ring) {
    return ring.some(function(p) {
      return p[0] < 0 || p[1] < 0 || p[0] > extent || p[1] > extent;
    });
  });
  feature = {
    key: getAttributeKey(f.properties, keys),
    polygons: polygons.map(function(rings) {
      return rings.map(function(ring) { return ring.map(toMercator); });
    })
  };
  if (crossesEdge) {
    if (!group.tileFeatures) {
      group.tileFeatures = [];
      tileGroups.push(group);
    }
    group.tileFeatures.push(feature);
  } else {
    group.polygons.push(feature);
  }
}

// Clips a tile's polygons that cross its edge
// Returns a dataset with a layer for each group, or null
function clipTilePolygons(tile, tileGroups) {
  var datasets, dataset, layers, n, bbox;
  if (tileGroups.length === 0) return null;
  datasets = tileGroups.map(function(group) {
    var ds = importPolygons(group.tileFeatures, group.id);
    group.tileFeatures = null;
    return ds;
  });
  dataset = mergeDatasets(datasets);
  if (!dataset.arcs) return null;
  buildTopology(dataset);
  n = Math.pow(2, tile.z);
  bbox = [
    tile.x / n * WORLD_SIZE - HALF_WORLD,
    HALF_WORLD - (tile.y + 1) / n * WORLD_SIZE,
    (tile.x + 1) / n * WORLD_SIZE - HALF_WORLD,
    HALF_WORLD - tile.y / n * WORLD_SIZE
  ];
  // clipping replaces dataset.arcs
  layers = clipLayersByBBox(dataset.layers.concat(), dataset, {bbox2: bbox});
  return {arcs: dataset.arcs, layers: layers, info: dataset.info};
}

function importPolygons(features, name) {
  var importer = new PathImporter({});
  var dataset;
  features.forEach(function(feature) {
    importer.startShape({_key: feature.key});
    feature.polygons.forEach(function(rings) {
      rings.forEach(function(ring, i) {
        importer.importRing(ring, i > 0);
      });
    });
  });
  dataset = importer.done();
  cleanPathsAfterImport(dataset, {});
  dataset.layers[0].name = name;
  return dataset;
}

function stitchPolygons(groups, clipped, keys) {
  var datasets = groups.filter(function(group) {
    return group.polygons.length > 0;
  }).map(function(group) {
    return importPolygons(group.polygons, group.id);
  }).concat(clipped);
  var dataset, layers;
  if (datasets.length === 0) return null;
  dataset = mergeDatasets(datasets);
  dataset.layers = combineLayersByName(dataset.layers);
  buildTopology(dataset);
  layers = cmd.dissolve(dataset.layers, dataset, {fields: ['_key'], allow_overlaps: true, silent: true});
  dataset.layers = layers.map(function(lyr) {
    return explodeDissolvedLayer(lyr, dataset.arcs, keys);
  });
  return dataset;
}

function stitchPolylines(groups, keys) {
  var datasets = groups.map(function(group) {
    var importer = new PathImporter({});
    var dataset;
    group.lines.forEach(function(piece) {
      importer.startShape({_key: piece.key});
      importer.importLine(piece.points);
    });
    dataset = importer.done();
    cleanPathsAfterImport(dataset, {});
    dataset.layers[0].name = group.id;
    return dataset;
  }).filter(datasetHasShapes);
  var dataset, layers;
  if (datasets.length === 0) return null;
  dataset = mergeDatasets(datasets);
  buildTopology(dataset);
  layers = cmd.dissolve(dataset.layers, dataset, {fields: ['_key'], silent: true});
  dataset.layers = layers.map(function(lyr) {
    return explodeDissolvedLayer(lyr, dataset.arcs, keys);
  });
  return dataset;
}

function importPoints(groups) {
  var datasets = groups.map(function(group) {
    var importer = new PathImporter({});
    var dataset;
    group.points.forEach(function(o) {
      importer.startShape(Object.assign({}, o.properties));
      importer.importPoints([o.point]);
    });
    dataset = importer.done();
    dataset.layers[0].name = group.id;
    return dataset;
  }).filter(datasetHasShapes);
  return datasets.length > 0 ? mergeDatasets(datasets) : null;
}

function datasetHasShapes(dataset) {
  return dataset.layers[0].shapes && dataset.layers[0].shapes.length > 0;
}

// Merges layers with the same name (the parts of a layer from different tiles)
function combineLayersByName(layers) {
  var index = {};
  return layers.reduce(function(memo, lyr) {
    var dest = index[lyr.name];
    if (!lyr.shapes || lyr.shapes.length === 0) return memo;
    if (!dest) {
      dest = index[lyr.name] = {name: lyr.name, geometry_type: lyr.geometry_type, shapes: [], records: []};
      memo.push(dest);
    }
    dest.shapes = dest.shapes.concat(lyr.shapes);
    dest.records = dest.records.concat(lyr.data.getRecords());
    return memo;
  }, []).map(function(o) {
    return {name: o.name, geometry_type: o.geometry_type, shapes: o.shapes, data: new DataTable(o.records)};
  });
}

// Divides each dissolved feature into its parts, and replaces attribute keys
// with the attributes they stand for
export function explodeDissolvedLayer(lyr, arcs, keys) {
  var shapes = [], records = [];
  var src = lyr.data.getRecords();
  lyr.shapes.forEach(function(shp, i) {
    var parts;
    if (!shp) return;
    parts = lyr.geometry_type == 'polygon' && shp.length > 1 ?
      explodePolygon(shp, arcs) : shp.map(function(part) { return [part]; });
    parts.forEach(function(part) {
      shapes.push(part);
      records.push(Object.assign({}, keys.get(src[i]._key)));
    });
  });
  return {name: lyr.name, geometry_type: lyr.geometry_type, shapes: shapes, data: new DataTable(records)};
}

// Layers in the order their source layers first appear in the tiles, named
// after their source layers
function orderLayers(dataset, groups) {
  var types = {};
  groups.forEach(function(g) {
    types[g.source] = (types[g.source] || 0) + 1;
  });
  dataset.layers = groups.map(function(g) {
    var lyr = dataset.layers.find(function(lyr) { return lyr.name == g.id; });
    if (lyr) {
      lyr.name = types[g.source] > 1 ? g.source + '-' + getTypeSuffix(g.type) : g.source;
    }
    return lyr;
  }).filter(Boolean);
  return dataset;
}

function getTypeSuffix(type) {
  return type == 'point' ? 'points' : type == 'polyline' ? 'lines' : 'polygons';
}

// Features with the same attributes get the same key, regardless of the order
// of their attributes
export function getAttributeKey(properties, keys) {
  var names = Object.keys(properties).sort();
  var key = JSON.stringify(names.map(function(name) { return [name, properties[name]]; }));
  if (!keys.has(key)) keys.set(key, properties);
  return key;
}

// Clips a path to the tile square [0, size] x [0, size]. Points where the path
// crosses the edge lie exactly on the edge.
// Returns an array of pieces, each an array of [x, y] points
export function clipPathToTile(path, size) {
  var pieces = [];
  var piece = null;
  var a, b, c;
  for (var i = 0; i < path.length - 1; i++) {
    a = path[i];
    b = path[i + 1];
    c = clipSegment(a[0], a[1], b[0], b[1], size);
    if (!c || c[1] <= c[0]) {
      piece = null;
      continue;
    }
    if (!piece || c[0] > 0) {
      piece = [getClippedPoint(a, b, c[0], c[2], size)];
      pieces.push(piece);
    }
    piece.push(getClippedPoint(a, b, c[1], c[3], size));
    if (c[1] < 1) piece = null;
  }
  return pieces.filter(function(piece) {
    return piece.length > 1;
  });
}

// Liang-Barsky clipping of segment a-b to a square
// Returns [t0, t1, edge0, edge1], where t0 and t1 are the parameters of the
// clipped segment's ends, and edge0 and edge1 are the edges they lie on
// (-1 if they are a and b), or null if the segment is outside the square
// Edges: 0 left, 1 right, 2 top, 3 bottom
function clipSegment(ax, ay, bx, by, size) {
  var dx = bx - ax, dy = by - ay;
  var pp = [-dx, dx, -dy, dy];
  var qq = [ax, size - ax, ay, size - ay];
  var t0 = 0, t1 = 1, e0 = -1, e1 = -1;
  var p, r;
  for (var k = 0; k < 4; k++) {
    p = pp[k];
    if (p === 0) {
      if (qq[k] < 0) return null;
      continue;
    }
    r = qq[k] / p;
    if (p < 0) {
      if (r > t1) return null;
      if (r > t0) {
        t0 = r;
        e0 = k;
      }
    } else {
      if (r < t0) return null;
      if (r < t1) {
        t1 = r;
        e1 = k;
      }
    }
  }
  return [t0, t1, e0, e1];
}

function getClippedPoint(a, b, t, edge, size) {
  var x = edge === 0 ? 0 : edge == 1 ? size : t === 0 ? a[0] : t == 1 ? b[0] : a[0] + t * (b[0] - a[0]);
  var y = edge == 2 ? 0 : edge == 3 ? size : t === 0 ? a[1] : t == 1 ? b[1] : a[1] + t * (b[1] - a[1]);
  return [x, y];
}

// Identifies the tile edge (seam) that a line end lies on, if any.
// Returns {seam, side, along} or null. @along is the position along the
// seam, in tile units.
function getSeamEnd(p, size, tile) {
  if (p[0] === 0 || p[0] == size) {
    return {
      seam: 'v' + (tile.x + (p[0] === 0 ? 0 : 1)) + ',' + tile.y,
      side: p[0] === 0 ? 1 : 0,
      along: p[1]
    };
  }
  if (p[1] === 0 || p[1] == size) {
    return {
      seam: 'h' + tile.x + ',' + (tile.y + (p[1] === 0 ? 0 : 1)),
      side: p[1] === 0 ? 1 : 0,
      along: p[0]
    };
  }
  return null;
}

// Moves the ends of line pieces that meet at a tile edge to a common point.
// An end is matched to the nearest end of a piece with the same attributes on
// the other side of the edge.
export function snapSeamEndpoints(groups) {
  groups.forEach(function(group) {
    var seams = new Map();
    if (group.type != 'polyline') return;
    group.lines.forEach(function(piece) {
      addEnd(piece.start, piece.points[0]);
      addEnd(piece.end, piece.points[piece.points.length - 1]);
      function addEnd(end, point) {
        var id, sides;
        if (!end) return;
        id = end.seam + '|' + piece.key;
        sides = seams.get(id);
        if (!sides) seams.set(id, sides = [[], []]);
        sides[end.side].push({along: end.along, point: point, vertical: end.seam[0] == 'v'});
      }
    });
    seams.forEach(function(sides) {
      if (sides[0].length > 0 && sides[1].length > 0) {
        matchSeamEnds(sides[0], sides[1]);
      }
    });
  });
}

function matchSeamEnds(a, b) {
  var pairs = [];
  a.forEach(function(p) {
    b.forEach(function(q) {
      var dist = Math.abs(p.along - q.along);
      if (dist <= SEAM_TOLERANCE) pairs.push([dist, p, q]);
    });
  });
  pairs.sort(function(x, y) { return x[0] - y[0]; });
  pairs.forEach(function(pair) {
    var p = pair[1], q = pair[2], i;
    if (p.matched || q.matched) return;
    p.matched = q.matched = true;
    i = p.vertical ? 1 : 0; // the coordinate along the seam
    p.point[i] = q.point[i] = (p.point[i] + q.point[i]) / 2;
  });
}
