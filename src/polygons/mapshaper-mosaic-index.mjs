
import { TileShapeIndex } from '../polygons/mapshaper-tile-shape-index';
import { buildPolygonMosaic } from '../polygons/mapshaper-polygon-mosaic';
import { IdTestIndex } from '../indexing/mapshaper-id-test-index';
import { ArcLookupIndex } from '../indexing/mapshaper-id-lookup-index';
import { PolygonTiler } from '../polygons/mapshaper-polygon-tiler';
import { error, stop } from '../utils/mapshaper-logging';
import { profileStart, profileEnd } from '../utils/mapshaper-profile';
import geom from '../geom/mapshaper-geom';

export function MosaicIndex(lyr, nodes, optsArg) {
  profileStart('MosaicIndex.ctor');
  var opts = optsArg || {};
  var shapes = lyr.shapes;
  profileStart('mi.buildPolygonMosaic');
  var mosaic = buildPolygonMosaic(nodes).mosaic;
  profileEnd('mi.buildPolygonMosaic');
  profileStart('mi.ShapeArcIndex');
  var arcTileIndex = new ShapeArcIndex(mosaic, nodes.arcs);
  profileEnd('mi.ShapeArcIndex');
  var fetchedTileIndex = new IdTestIndex(mosaic.length, true);
  var tileShapeIndex = new TileShapeIndex(mosaic, opts);
  profileStart('mi.PolygonTiler.ctor');
  var shapeTiler = new PolygonTiler(mosaic, arcTileIndex, nodes, opts);
  profileEnd('mi.PolygonTiler.ctor');
  var weightFunction = null;
  if (!opts.simple && opts.flat) {
    weightFunction = getOverlapPriorityFunction(lyr.shapes, nodes.arcs, opts.overlap_rule);
  }
  this.mosaic = mosaic;
  this.nodes = nodes; // kludge
  this.getSourceIdsByTileId = tileShapeIndex.getShapeIdsByTileId; // expose for -mosaic command
  this.getTileIdsByShapeId = tileShapeIndex.getTileIdsByShapeId;

  profileStart('mi.assignTilesToShapes');
  shapes.forEach(function(shp, shapeId) {
    var tileIds = shapeTiler.getTilesInShape(shp, shapeId);
    tileShapeIndex.indexTileIdsByShapeId(shapeId, tileIds, weightFunction);
  });
  profileEnd('mi.assignTilesToShapes');

  if (opts.flat) {
    profileStart('mi.tileShapeIndex.flatten');
    tileShapeIndex.flatten();
    profileEnd('mi.tileShapeIndex.flatten');
  }
  profileEnd('MosaicIndex.ctor');

  // fill gaps
  // (assumes that tiles have been allocated to shapes and mosaic has been flattened)
  this.removeGaps = function(filter) {
    if (!opts.flat) {
      error('MosaicIndex#removeGaps() should only be called with a flat mosaic');
    }
    var remainingIds = tileShapeIndex.getUnusedTileIds();
    var filledIds = remainingIds.filter(function(tileId) {
      var tile = mosaic[tileId];
      return filter(tile[0]); // test tile ring, ignoring any holes (does this matter?)
    });
    // Choose every tile's owner before filling any of them. A tile that has just
    // been filled would otherwise present itself to the next one as a feature
    // boundary, so a gap divided into sections could award every section to
    // whichever feature received the first -- along a cut as long as the
    // boundaries it was meant to divide between.
    var chosen = filledIds.map(findAdjacentShapeId);
    var deferredIds = [];
    filledIds.forEach(function(tileId, i) {
      if (chosen[i] > -1) {
        tileShapeIndex.addTileToShape(chosen[i], tileId);
      } else {
        deferredIds.push(tileId);
      }
    });
    // A tile bordered only by other gaps can be filled once they have been.
    deferredIds.forEach(assignTileToAdjacentShape);
    return {
      removed: filledIds.length,
      remaining: remainingIds.length - filledIds.length
    };
  };

  this.getUnusedTiles = function() {
    return tileShapeIndex.getUnusedTileIds().map(tileIdToTile);
  };

  // Return unused tiles together with the source-feature owner of each boundary
  // arc. Used by -clean to partition multi-owner gaps before assigning them.
  this.getUnusedTileData = function(filter) {
    return tileShapeIndex.getUnusedTileIds().reduce(function(out, tileId) {
      var tile = mosaic[tileId];
      if (filter && !filter(tile[0])) return out;
      var boundary = [];
      tile[0].forEach(function(arcId) {
        var neighborTileId = arcTileIndex.getShapeIdByArcId(~arcId);
        var shapeId = neighborTileId < 0 ? -1 :
          tileShapeIndex.getShapeIdByTileId(neighborTileId);
        if (shapeId >= 0) {
          boundary.push({arcId: arcId, shapeId: shapeId});
        }
      });
      out.push({tileId: tileId, tile: tile, boundary: boundary});
      return out;
    }, []);
  };

  this.getTilesByShapeIds = function(shapeIds) {
    return getTileIdsByShapeIds(shapeIds).map(tileIdToTile);
  };

  // Experimental: assign tiles to a shape by winding-number fill instead of
  // boundary flood. The shape's rings are treated as a set of directed edges;
  // a tile belongs to the shape if the winding number of its interior is
  // nonzero. Unlike the boundary flood (PolygonTiler), this resolves
  // self-overlapping construction rings the way a true polygon union does:
  // overlapping bands accumulate winding (kept) and concave "dip-to-vertex"
  // pockets cancel against the bands that cover them (dropped). This makes the
  // post-hoc band-coverage audit and artifact-hole filter unnecessary.
  //
  // Implementation: flood integer winding deltas across the planar mosaic.
  // Crossing a mosaic arc changes the winding by the net signed number of the
  // shape's ring-darts on that arc (an integer, so no FP drift). One direct
  // ray-cast establishes the absolute winding of a seed tile; the flood is
  // bounded to the shape's bounding box (the buffer cannot extend past its
  // own rings' bbox), so the cost is proportional to the shape's footprint
  // rather than the whole mosaic.
  var windStamp = new Uint32Array(mosaic.length);
  var windVal = new Int32Array(mosaic.length);
  var tileBounds = [];
  var windCounter = 0;

  function getTileBounds(tileId) {
    var b = tileBounds[tileId];
    if (!b) {
      b = tileBounds[tileId] = nodes.arcs.getSimpleShapeBounds(mosaic[tileId][0]);
    }
    return b;
  }

  // Tiles of a buffer shape with nonzero winding numbers
  this.getWindingTilesByShapeId = function(shapeId, fillGaps) {
    return findWindingTiles(shapeId, fillGaps, false);
  };

  // Same as above, but only includes tiles with positive winding numbers (the winding
  // number of the inside of a normal CW ring is positive)
  this.getPositiveTilesByShapeId = function(shapeId) {
    return findWindingTiles(shapeId, false, true);
  };

  function findWindingTiles(shapeId, fillGaps, positive) {
    var shp = shapes[shapeId];
    if (!shp || !shp.length) return [];
    var i, r, ring, d, fwd;
    // flux: forward arc id -> net signed traversal count by the shape's rings
    var flux = new Map();
    var allArcs = [];
    for (r = 0; r < shp.length; r++) {
      ring = shp[r];
      for (i = 0; i < ring.length; i++) {
        d = ring[i];
        fwd = d >= 0 ? d : ~d;
        flux.set(fwd, (flux.get(fwd) || 0) + (d >= 0 ? 1 : -1));
        allArcs.push(d);
      }
    }
    var sb = nodes.arcs.getSimpleShapeBounds(allArcs);
    var stamp = ++windCounter;
    var ids = [];
    // A shape's footprint can span several disconnected mosaic components
    // (a multi-part feature, or one whose buffer pinches apart). A single ring
    // can also span several components, if it touches itself at a point. So seed
    // a flood from both sides of every arc and skip tiles that are already done.
    for (i = 0; i < allArcs.length; i++) {
      seedTile(allArcs[i]);
      seedTile(~allArcs[i]);
    }
    return ids.map(tileIdToTile);

    function seedTile(arcId) {
      var tileId = arcTileIndex.getShapeIdByArcId(arcId);
      if (tileId < 0 || windStamp[tileId] === stamp) return;
      floodComponent(tileId, flux, sb, stamp, ids, fillGaps, positive);
    }
  }

  // Flood one connected mosaic component containing @seedTile, assigning each
  // tile a winding number for the current shape. Conservative integer deltas
  // give the winding up to an unknown offset; the offset is fixed by anchoring
  // any neighbor known to be outside the buffer (the true exterior, or a tile
  // entirely outside the shape bbox) at winding 0. Nonzero tiles are pushed to
  // @ids. The flood is bounded to the shape bbox for speed.
  function floodComponent(seedTile, flux, sb, stamp, ids, fillGaps, positive) {
    windVal[seedTile] = 0;
    windStamp[seedTile] = stamp;
    var stack = [seedTile];
    var visited = [seedTile];
    var C = null;
    // Node keys of arcs on the buffer's true outer edge (nb < 0). The exterior
    // is not a mosaic tile, so a pinched fold-back wedge is detected by sharing
    // one of these nodes (see fillPinchedGaps).
    var outerKeys = fillGaps ? {} : null;
    var cur, ctile, cw, pp, ring2, kk, d2, nb, fwd2, nbb, delta, i, w;
    while (stack.length) {
      cur = stack.pop();
      ctile = mosaic[cur];
      cw = windVal[cur];
      for (pp = 0; pp < ctile.length; pp++) {
        ring2 = ctile[pp];
        for (kk = 0; kk < ring2.length; kk++) {
          d2 = ring2[kk];
          nb = arcTileIndex.getShapeIdByArcId(~d2);
          if (nb >= 0 && windStamp[nb] === stamp) continue;
          fwd2 = d2 >= 0 ? d2 : ~d2;
          delta = (d2 >= 0 ? -1 : 1) * (flux.get(fwd2) || 0);
          if (nb >= 0) nbb = getTileBounds(nb);
          if (nb < 0 || nbb.xmax < sb.xmin || nbb.xmin > sb.xmax ||
              nbb.ymax < sb.ymin || nbb.ymin > sb.ymax) {
            if (C === null) C = -(cw + delta); // anchor: this neighbor is winding 0
            if (outerKeys && nb < 0) {
              outerKeys[arcEndpointKey(d2, 0)] = true;
              outerKeys[arcEndpointKey(d2, -1)] = true;
            }
            continue;
          }
          windVal[nb] = cw + delta;
          windStamp[nb] = stamp;
          visited.push(nb);
          stack.push(nb);
        }
      }
    }
    if (C === null) C = 0;
    for (i = 0; i < visited.length; i++) {
      w = windVal[visited[i]] + C;
      if (positive ? w > 0 : w !== 0) ids.push(visited[i]);
    }
    if (fillGaps) {
      fillPinchedGaps(visited, stamp, C, outerKeys, ids);
    }
  }

  // Reclaim winding-zero gaps that the winding rule dropped but that are not
  // really open. Where variable geodesic offset distance breaks the planar
  // self-crossing assumption, a fold-back leaves a thin winding-zero wedge that
  // is pinched to the open exterior at a single point: a shared node (arc
  // endpoint on the buffer's outer edge), NOT a shared arc. So a wedge is
  // absorbed when its winding-zero component:
  //   - borders the outer edge nowhere across an arc (it is not the open
  //     exterior or an open concavity, which the winding rule legitimately
  //     leaves out), and
  //   - shares a boundary node with the outer edge (the pinch point).
  // This is purely topological (the analogue of -clean/removeGaps); unlike an
  // area threshold it cannot fill a genuine interior hole, whose boundary nodes
  // are all interior and never coincide with the buffer's outer edge.
  function fillPinchedGaps(visited, stamp, C, outerKeys, ids) {
    if (!outerKeys) return;
    var candidates = [];
    for (var i = 0; i < visited.length; i++) {
      if (windVal[visited[i]] + C === 0) candidates.push(visited[i]);
    }
    var isGap = function(tileId) {
      return windStamp[tileId] === stamp && windVal[tileId] + C === 0;
    };
    var pinched = collectPinchedGapTiles(candidates, isGap, outerKeys);
    for (i = 0; i < pinched.length; i++) ids.push(pinched[i]);
  }

  // Group @candidates (gap-region tile ids) into arc-connected components, then
  // return the ids of components that are pinched to the buffer's outer edge: a
  // component that borders the exterior (nb < 0) nowhere across an arc, yet
  // shares a boundary node with @outerKeys (the outer-edge nodes). @isGap tells
  // whether a neighbor tile belongs to the gap region (grows the component).
  // Purely topological, so it never reclaims a genuine interior hole (whose
  // boundary nodes are all interior).
  function collectPinchedGapTiles(candidates, isGap, outerKeys) {
    var comp = {}, out = [];
    var i, t, tile, p, ring, k, d, nb, tiles, keys, arcOpen, stack;
    for (i = 0; i < candidates.length; i++) {
      if (comp[candidates[i]] !== undefined) continue;
      tiles = [candidates[i]];
      keys = [];
      arcOpen = false;
      comp[candidates[i]] = true;
      stack = [candidates[i]];
      while (stack.length) {
        t = stack.pop();
        tile = mosaic[t];
        for (p = 0; p < tile.length; p++) {
          ring = tile[p];
          for (k = 0; k < ring.length; k++) {
            d = ring[k];
            keys.push(arcEndpointKey(d, 0), arcEndpointKey(d, -1));
            nb = arcTileIndex.getShapeIdByArcId(~d);
            if (nb < 0) {
              arcOpen = true; // borders the outer edge across an arc
              continue;
            }
            if (!isGap(nb)) continue; // selected boundary of the gap
            if (comp[nb] === undefined) {
              comp[nb] = true;
              tiles.push(nb);
              stack.push(nb);
            }
          }
        }
      }
      if (!arcOpen && sharesKey(keys, outerKeys)) {
        for (k = 0; k < tiles.length; k++) out.push(tiles[k]);
      }
    }
    return out;
  }

  function arcEndpointKey(arcId, nth) {
    var v = nodes.arcs.getVertex(arcId, nth);
    return v.x + ',' + v.y;
  }

  function sharesKey(keys, set) {
    for (var i = 0; i < keys.length; i++) {
      if (set[keys[i]]) return true;
    }
    return false;
  }

  function getOverlapPriorityFunction(shapes, arcs, rule) {
    var f;
    if (!rule || rule == 'max-area') {
      f = getAreaWeightFunction(shapes, arcs, false);
    } else if (rule == 'min-area') {
      f = getAreaWeightFunction(shapes, arcs, true);
    } else if (rule == 'max-id') {
      f = function(shapeId) {
        return shapeId; };
    } else if (rule == 'min-id') {
      f = function(shapeId) { return -shapeId; };
    } else {
      stop('Unknown overlap rule:', rule);
    }
    return f;
  }

  function getAreaWeightFunction(shapes, arcs, invert) {
    var index = [];
    var sign = invert ? -1 : 1;
    return function(shpId) {
      var weight;
      if (shpId in index) {
        weight = index[shpId];
      } else {
        weight = sign * Math.abs(geom.getShapeArea(shapes[shpId], arcs));
        index[shpId] = weight;
      }
      return weight;
    };
  }

  function tileIdToTile(id, i) {
    return mosaic[id];
  }

  // The shape sharing the longest boundary with a tile, or -1 if the tile is
  // bordered only by unassigned tiles.
  function findAdjacentShapeId(tileId) {
    var ring = mosaic[tileId][0];
    var arcs = nodes.arcs;
    var arcId, neighborShapeId, neighborTileId, arcLen;
    var shapeId = -1, maxArcLen = 0;
    for (var i=0; i<ring.length; i++) {
      arcId = ring[i];
      neighborTileId = arcTileIndex.getShapeIdByArcId(~arcId);
      if (neighborTileId < 0) continue;
      neighborShapeId = tileShapeIndex.getShapeIdByTileId(neighborTileId);
      if (neighborShapeId < 0) continue;
      arcLen = geom.getPathPerimeter([arcId], arcs);
      if (arcLen > maxArcLen) {
        shapeId = neighborShapeId;
        maxArcLen = arcLen;
      }
    }
    return shapeId;
  }

  function assignTileToAdjacentShape(tileId) {
    var shapeId = findAdjacentShapeId(tileId);
    if (shapeId > -1) {
      tileShapeIndex.addTileToShape(shapeId, tileId);
    }
  }

  function getTileIdsByShapeIds(shapeIds) {
    var uniqIds = [];
    var tileId, tileIds, i, j;
    for (i=0; i<shapeIds.length; i++) {
      tileIds = tileShapeIndex.getTileIdsByShapeId(shapeIds[i]);
      for (j=0; j<tileIds.length; j++) {
        tileId = tileIds[j];
        // uniqify tile ids (in case the shape contains overlapping rings)
        if (fetchedTileIndex.hasId(tileId)) continue;
        fetchedTileIndex.setId(tileId);
        uniqIds.push(tileId);
      }
    }
    // clearing this index allows duplicate tile ids between calls to this function
    // (should not happen in a typical dissolve)
    fetchedTileIndex.clear();
    return uniqIds;
  }
}

// Flags, by absolute arc id, for arcs with no mosaic tile on one of their sides:
// the border between the mosaic and the space outside it. Space that polygons
// enclose becomes a tile, however narrow, so an arc facing untiled space faces
// the outside, and a gap there is one that gap filling cannot reach.
//
// Only the mosaic is needed, not the tile assignment a MosaicIndex goes on to
// make, so this builds the cheaper half on its own.
export function getOutsideFacingArcFlags(nodes) {
  var mosaic = buildPolygonMosaic(nodes).mosaic;
  var arcTileIndex = new ShapeArcIndex(mosaic, nodes.arcs);
  var flags = new Uint8Array(nodes.arcs.size());
  for (var i = 0; i < flags.length; i++) {
    if (arcTileIndex.getShapeIdByArcId(i) < 0 ||
        arcTileIndex.getShapeIdByArcId(~i) < 0) {
      flags[i] = 1;
    }
  }
  return flags;
}

// Map arc ids to shape ids, assuming perfect topology
// (an arcId maps to at most one shape)
// Supports looking up a shape id using an arc id.
export function ShapeArcIndex(shapes, arcs) {
  var n = arcs.size();
  var index = new ArcLookupIndex(n);
  var shapeId;
  shapes.forEach(onShape);

  function onShape(shp, i) {
    shapeId = i;
    shp.forEach(onPart);
  }
  function onPart(path) {
    var arcId;
    for (var i=0, n=path.length; i<n; i++) {
      arcId = path[i];
      index.setId(arcId, shapeId);
    }
  }

  // returns -1 if shape has not been indexed
  this.getShapeIdByArcId = function(arcId) {
    return index.getId(arcId);
  };
}
