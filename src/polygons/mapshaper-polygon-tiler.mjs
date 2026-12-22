import { debug } from '../utils/mapshaper-logging';
import { absArcId } from '../paths/mapshaper-arc-utils';
import { IdTestIndex } from '../indexing/mapshaper-id-test-index';
import { getHoleDivider } from '../polygons/mapshaper-polygon-holes';
import { getRingUntangler } from '../polygons/mapshaper-ring-untangling';
import geom from '../geom/mapshaper-geom';

// Associate mosaic tiles with shapes (i.e. identify the groups of tiles that
//   belong to each shape)
//
export function PolygonTiler(mosaic, arcTileIndex, nodes, opts) {
  var arcs = nodes.arcs;
  var visitedTileIndex = new IdTestIndex(mosaic.length, true);
  // Membership index, cleared once per shape (not per ring like
  // visitedTileIndex). It dedupes tilesInShape: overlapping rings of one shape
  // re-traverse each other's tiles (visitedTileIndex is cleared between rings so
  // a ring can flood across tiles an earlier ring already claimed), but a tile
  // must be emitted to the shape only once. Without this, a feature with many
  // heavily overlapping rings (e.g. a multi-part coastline buffered by a radius
  // far larger than the gaps between parts) pushed the same tiles once per ring,
  // growing tilesInShape without bound until Array#push threw "Invalid array
  // length" (a ~4M-tile mosaic accumulated billions of duplicate entries).
  var shapeTileIndex = new IdTestIndex(mosaic.length, true);
  var divide = opts.per_part_holes || opts.no_holes ? getHoleDivider(nodes) : null;
  var untangle = divide ? null : getRingUntangler(nodes);
  // temp vars
  var currHoles; // arc ids of all holes in shape
  var currShapeId;
  var currRingBbox;
  var tilesInShape; // accumulator for tile ids of tiles in current shape
  var ringIndex = new IdTestIndex(arcs.size(), true);
  var holeIndex = new IdTestIndex(arcs.size(), true);

  // return ids of tiles in shape
  this.getTilesInShape = function(shp, shapeId) {
    var cw = [], ccw = [], retn;
    tilesInShape = [];
    shapeTileIndex.clear();
    currHoles = [];
    currShapeId = shapeId;
    if (opts.per_part_holes) {
      // Treat each ring of the shape as an independent piece of a union
      // (used by the buffer dissolve): holes extracted from a
      // self-intersecting ring only block the tile traversal of that
      // ring's own sub-rings. With shape-wide holes (below), one ring's
      // reverse-wound pockets would block the traversal of every other
      // ring, cutting tiles out of areas those rings legitimately cover.
      (shp || []).forEach(function(part) {
        cw = [];
        ccw = [];
        currHoles = [];
        divide([part], cw, ccw);
        ccw.forEach(procShapeHole);
        holeIndex.setIds(currHoles);
        cw.forEach(procShapeRing);
        holeIndex.clear();
      });
    } else if (opts.no_holes) {
      divide(shp, cw, ccw);
      // ccw.forEach(internal.reversePath);
      // cw = cw.concat(ccw);
      cw.forEach(procShapeRing);
    } else {
      procShape(shp || []);
    }
    retn = tilesInShape;
    // reset tmp vars, etc
    tilesInShape = null;
    holeIndex.clear();
    currHoles = null;
    return retn;
  };

  function procShape(shp) {
    var parts = untangle(shp);
    var cw = [];
    parts.simple.forEach(function(ids) {
      var area = geom.getPlanarPathArea(ids, arcs);
      if (area > 0) cw.push(ids);
      if (area < 0) procShapeHole(ids);
    });
    if (parts.untangled.length > 0) {
      // Every ring needs to block traversal: untangled rings can be holes inside
      // the simple rings, and traversal can start from the edge of these holes.
      parts.untangled.forEach(procShapeHole);
      cw.forEach(procShapeHole);
    }
    holeIndex.setIds(currHoles);
    cw.forEach(procShapeRing);
    // The polygon interior is on the right side of all untangled rings, including
    // holes, so there's no need to separate them (tiny holes may have an
    // incorrect area).
    parts.untangled.forEach(function(ids) {
      // traversal starts from the last arc; reversing makes it start from the first
      procShapeRing(ids.slice().reverse());
    });
  }

  function procShapeHole(path) {
    currHoles = currHoles ? currHoles.concat(path) : path;
  }

  function procShapeRing(path) {
    currRingBbox = arcs.getSimpleShapeBbox(path);
    ringIndex.setIds(path);
    procArcIds(path);
    ringIndex.clear();
    // allow overlapping rings to visit the same tiles
    visitedTileIndex.clear();
  }

  // optimized version: traversal without recursion (to avoid call stack oflo, excessive gc, etc)
  function procArcIds(ids) {
    var stack = ids.concat();
    var arcId, tileId;
    while (stack.length > 0) {
      arcId = stack.pop();
      tileId = procRingArc(arcId);
      if (tileId >= 0) {
        accumulateTraversibleArcIds(stack, mosaic[tileId]);
      }
    }
  }

  function accumulateTraversibleArcIds(ids, tile) {
    var arcId, ring;
    for (var j=0, n=tile.length; j<n; j++) {
      ring = tile[j];
      for (var i=0, m=ring.length; i<m; i++) {
        arcId = ring[i];
        if (arcIsTraversible(arcId)) {
          ids.push(~arcId);
        }
      }
    }
  }

  function arcIsTraversible(tileArc) {
    var neighborArc = ~tileArc;
    var traversible = !(ringIndex.hasId(tileArc) || ringIndex.hasId(neighborArc) || holeIndex.hasId(tileArc) || holeIndex.hasId(neighborArc));
    return traversible;
  }

  function procRingArc(arcId) {
    var tileId = arcTileIndex.getShapeIdByArcId(arcId);
    if (tileId == -1 || visitedTileIndex.hasId(tileId)) return -1;
    if (arcs.arcIsContained(absArcId(arcId), currRingBbox) === false) {
      // don't cross boundary of the current ring or of any hole in the current shape
      // TODO: this indicates a geometry bug that should be fixed
      debug('Out-of-bounds ring arc', arcId);
      return -1;
    }
    visitedTileIndex.setId(tileId);
    // Emit each tile to the shape at most once (see shapeTileIndex). The tile is
    // still returned so traversal continues across it into not-yet-claimed tiles.
    if (!shapeTileIndex.hasId(tileId)) {
      shapeTileIndex.setId(tileId);
      tilesInShape.push(tileId);
    }
    return tileId;
  }
}
