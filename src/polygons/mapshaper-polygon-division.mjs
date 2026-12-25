import { getArcPresenceTest } from '../paths/mapshaper-path-utils';
import { absArcId } from '../paths/mapshaper-arc-utils';
import { MosaicIndex } from '../polygons/mapshaper-mosaic-index';
import { NodeCollection } from '../topology/mapshaper-nodes';
import { dissolvePolygonGeometry } from '../dissolve/mapshaper-polygon-dissolve';
import geom from '../geom/mapshaper-geom';

// Divide polygons along the paths of a polyline layer
// Assumes that addIntersectionCuts() has been called and that both layers use
// the same arcs.
// Returns an array containing an array of one or more shapes for each polygon.
// Polygons that are not divided are returned unchanged. The pieces of a divided
// polygon are sorted from largest to smallest.
//
// Each polygon is divided separately, so overlapping polygons are supported.
//
export function dividePolygonsByLines(polygonLyr, lineLyr, arcs) {
  var isLineArc = getArcPresenceTest(lineLyr.shapes, arcs);
  var isPolygonArc = getArcPresenceTest(polygonLyr.shapes, arcs);
  var nodes = new NodeCollection(arcs, function(arcId) {
    return isLineArc(arcId) || isPolygonArc(arcId);
  });
  var mosaicIndex = new MosaicIndex(polygonLyr, nodes, {flat: false});
  return polygonLyr.shapes.map(function(shp, shpId) {
    var tiles = shp ? mosaicIndex.getTileIdsByShapeId(shpId).map(function(tileId) {
      return mosaicIndex.mosaic[tileId];
    }) : [];
    return divideTiles(tiles, isLineArc, arcs) || [shp];
  });
}

// tiles: the mosaic tiles inside a polygon
// Returns an array of shapes, or null if the tiles are not divided by a line
function divideTiles(tiles, isLineArc, arcs) {
  var tileIndex = indexTilesByArc(tiles);
  var groups = new DisjointSets(tiles.length);
  var cuts = [];
  var areas = [];
  var pieces, pieceIds;

  // Combine adjacent tiles, unless they are separated by a line
  // (tiles can also be separated by the edges of overlapping polygons)
  tileIndex.forEach(function(tileA, arcId) {
    var tileB = tileIndex.get(~arcId);
    if (tileB === undefined || tileB === tileA) return;
    if (isLineArc(absArcId(arcId))) {
      cuts.push([tileA, tileB]);
    } else {
      groups.merge(tileA, tileB);
    }
  });

  // Two groups on either side of a line are separate pieces. (If both sides of a
  // line are in the same group, the line doesn't go all the way across.)
  pieces = new Set();
  cuts.forEach(function(cut) {
    var a = groups.find(cut[0]);
    var b = groups.find(cut[1]);
    if (a !== b) {
      pieces.add(a);
      pieces.add(b);
    }
  });
  if (pieces.size === 0) return null;

  tiles.forEach(function(tile, i) {
    var id = groups.find(i);
    areas[id] = (areas[id] || 0) + geom.getShapeArea(tile, arcs);
  });
  pieceIds = Array.from(pieces).sort(function(a, b) {
    return areas[b] - areas[a];
  });
  return dissolvePolygonGeometry(tiles, function(i) {
    // parts that are not touched by a line are added to the largest piece
    return Math.max(pieceIds.indexOf(groups.find(i)), 0);
  });
}

// Returns a Map from (directed) arc ids to the index of the tile on the inside
// of the arc
function indexTilesByArc(tiles) {
  var index = new Map();
  tiles.forEach(function(tile, i) {
    tile.forEach(function(ring) {
      ring.forEach(function(arcId) {
        index.set(arcId, i);
      });
    });
  });
  return index;
}

function DisjointSets(n) {
  var parents = [];
  for (var i=0; i<n; i++) parents.push(i);

  this.find = function(i) {
    while (parents[i] !== i) {
      parents[i] = parents[parents[i]];
      i = parents[i];
    }
    return i;
  };

  this.merge = function(a, b) {
    parents[this.find(a)] = this.find(b);
  };
}
