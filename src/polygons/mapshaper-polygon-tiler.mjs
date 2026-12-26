import { debug } from '../utils/mapshaper-logging';
import { absArcId } from '../paths/mapshaper-arc-utils';
import { IdTestIndex } from '../indexing/mapshaper-id-test-index';
import { getHoleDivider } from '../polygons/mapshaper-polygon-holes';
import { getRingUntangler } from '../polygons/mapshaper-ring-untangling';
import { Bounds } from '../geom/mapshaper-bounds';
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
  var divide = opts.no_holes ? getHoleDivider(nodes) : null;
  var untangle = divide ? null : getRingUntangler(nodes);
  // temp vars
  var currHoles; // arc ids of all holes in shape
  var currShapeId;
  var currRingBbox;
  var tilesInShape; // accumulator for tile ids of tiles in current shape
  var ringIndex = new IdTestIndex(arcs.size(), true);
  var holeIndex = new IdTestIndex(arcs.size(), true);
  // used by procOverlappingRings()
  var ringCounts; // (number of rings using an arc) - (number using the reversed arc)
  var windings; // number of rings around each tile (plus an offset)
  var windingIds; // values are equal to windingId for tiles that have been visited
  var windingId = 0;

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
      procSeparateParts(shp || []);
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

  function procSeparateParts(shp) {
    var simpleRings = [];
    shp.forEach(function(path) {
      var parts = untangle([path]);
      if (parts.untangled.length === 0 && parts.simple.length === 1) {
        // (a simple counter-clockwise ring doesn't contain any tiles)
        if (geom.getPlanarPathArea(parts.simple[0], arcs) > 0) {
          simpleRings.push(parts.simple[0]);
        }
        return;
      }
      procShapeParts(parts);
      holeIndex.clear();
      currHoles = [];
    });
    procSimpleRings(simpleRings);
  }

  function procSimpleRings(rings) {
    if (!ringsOverlap(rings)) {
      rings.forEach(procShapeRing);
    } else if (!procOverlappingRings(rings)) {
      // Divide the rings into two groups and try again, to limit the effect of a
      // geometry problem in one place
      var n = Math.ceil(rings.length / 2);
      procSimpleRings(rings.slice(0, n));
      procSimpleRings(rings.slice(n));
    }
  }

  // Test if visiting the tiles in each ring separately would involve visiting many
  // tiles repeatedly.
  function ringsOverlap(rings) {
    if (rings.length < 3) return false;
    var bounds = new Bounds();
    var sum = 0;
    rings.forEach(function(path) {
      var bbox = arcs.getSimpleShapeBbox(path);
      sum += (bbox[2] - bbox[0]) * (bbox[3] - bbox[1]);
      bounds.mergeBounds(bbox);
    });
    return sum > bounds.area() * 2;
  }

  // Find the tiles that are inside one or more simple clockwise rings, visiting each
  // tile once. (A buffer around an intricate coastline can contain thousands of
  // overlapping rings; visiting the tiles in one ring at a time can take minutes.)
  // Method: find the number of rings around each tile. Crossing an arc changes this
  // number by the number of rings that use the arc.
  // Returns false if the numbers are not consistent (indicating a geometry problem).
  function procOverlappingRings(rings) {
    var bounds = new Bounds();
    var found = [];
    var ok = true;
    initRingCounts();
    windingId++;
    rings.forEach(function(path) {
      bounds.mergeBounds(arcs.getSimpleShapeBbox(path));
      updateRingCounts(path, 1);
    });
    var bbox = bounds.toArray();
    for (var i = 0; i < rings.length && ok; i++) {
      var tileId = arcTileIndex.getShapeIdByArcId(rings[i][0]);
      ok = tileId != -1 && (windingIds[tileId] === windingId ||
        procConnectedTiles(tileId, bbox, found));
    }
    rings.forEach(function(path) {
      updateRingCounts(path, -1);
    });
    if (ok) found.forEach(addTileToShape);
    return ok;
  }

  function initRingCounts() {
    if (ringCounts) return;
    ringCounts = new Int32Array(arcs.size());
    windings = new Int32Array(mosaic.length);
    windingIds = new Uint32Array(mosaic.length);
  }

  function updateRingCounts(path, n) {
    path.forEach(function(arcId) {
      ringCounts[absArcId(arcId)] += arcId < 0 ? -n : n;
    });
  }

  function procConnectedTiles(firstId, bbox, found) {
    var stack = [firstId], visited = [];
    var outside = null; // winding number of tiles that are outside all the rings
    windings[firstId] = 0;
    windingIds[firstId] = windingId;
    while (stack.length > 0) {
      var tileId = stack.pop();
      var tile = mosaic[tileId];
      var n = windings[tileId];
      if (!tileIsContained(tile, bbox)) {
        if (outside !== null && outside !== n) return false;
        outside = n;
        continue;
      }
      visited.push(tileId);
      for (var i = 0; i < tile.length; i++) {
        for (var j = 0; j < tile[i].length; j++) {
          var arcId = tile[i][j];
          var n2 = arcId < 0 ? n + ringCounts[~arcId] : n - ringCounts[arcId];
          var tileId2 = arcTileIndex.getShapeIdByArcId(~arcId);
          if (tileId2 == -1) {
            if (outside !== null && outside !== n2) return false;
            outside = n2;
          } else if (windingIds[tileId2] !== windingId) {
            windings[tileId2] = n2;
            windingIds[tileId2] = windingId;
            stack.push(tileId2);
          } else if (windings[tileId2] !== n2) {
            return false;
          }
        }
      }
    }
    if (outside === null) return false;
    for (i = 0; i < visited.length; i++) {
      n = windings[visited[i]] - outside;
      if (n < 0) return false;
      if (n > 0) found.push(visited[i]);
    }
    return true;
  }

  function tileIsContained(tile, bbox) {
    // (holes are inside the first ring)
    return tile[0].every(function(arcId) {
      return arcs.arcIsContained(absArcId(arcId), bbox);
    });
  }

  function procShape(shp) {
    procShapeParts(untangle(shp));
  }

  function procShapeParts(parts) {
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
    addTileToShape(tileId);
    return tileId;
  }

  function addTileToShape(tileId) {
    if (!shapeTileIndex.hasId(tileId)) {
      shapeTileIndex.setId(tileId);
      tilesInShape.push(tileId);
    }
  }
}
