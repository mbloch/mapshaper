import { reversePath } from '../paths/mapshaper-path-utils';
import { forEachShapePart } from '../paths/mapshaper-shape-utils';
import {
  closeArcRoutes,
  openArcRoutes,
  getPathFinder,
  setBits } from '../paths/mapshaper-pathfinder';
import { getPolygonDissolver } from '../dissolve/mapshaper-polygon-dissolver';
import { PathIndex } from '../paths/mapshaper-path-index';
import { absArcId } from '../paths/mapshaper-arc-utils';
import { profileStart, profileEnd } from '../utils/mapshaper-profile';

// TODO: remove dependency on old polygon dissolve function

// assumes layers and arcs have been prepared for clipping
export function clipPolygons(targetShapes, clipShapes, nodes, type, optsArg) {
  profileStart('clipPolygons');
  var arcs = nodes.arcs;
  var opts = optsArg || {};
  var clipFlags = new Uint8Array(arcs.size());
  var routeFlags = new Uint8Array(arcs.size());
  var clipArcTouches = 0;
  var clipArcUses = 0;
  var usedClipArcs = [];
  var findPath = getPathFinder(nodes, useRoute, routeIsActive);
  var dissolvePolygon = getPolygonDissolver(nodes);

  if (!opts.bbox2) {
    profileStart('cp.dissolveTargetRings');
    targetShapes = targetShapes.map(dissolvePolygon);
    profileEnd('cp.dissolveTargetRings');
  }

  profileStart('cp.openClipRoutes');
  openArcRoutes(clipShapes, arcs, clipFlags, type == 'clip', type == 'erase', !!"dissolve", 0x11);
  profileEnd('cp.openClipRoutes');
  profileStart('cp.PathIndex#1');
  var index = new PathIndex(clipShapes, arcs);
  profileEnd('cp.PathIndex#1');
  profileStart('cp.clipShapes');
  var clippedShapes = targetShapes.map(function(shape, i) {
    if (shape) {
      return clipPolygon(shape, type, index);
    }
    return null;
  });
  profileEnd('cp.clipShapes');

  profileStart('cp.findVisibleClip');
  var visibleClipShapes = findVisibleClipShapes(clipShapes);
  profileEnd('cp.findVisibleClip');

  closeArcRoutes(clipShapes, arcs, routeFlags, true, true);
  profileStart('cp.PathIndex#2');
  index = new PathIndex(visibleClipShapes, arcs);
  profileEnd('cp.PathIndex#2');
  profileStart('cp.findInteriorPaths');
  // Add isolated interior clip rings that weren't handled by route tracing.
  // Track arcs per target: a polygon enclosing a clip box gets the box
  // even if another polygon crosses its edge.
  var arcStamps = new Uint32Array(arcs.size());
  targetShapes.forEach(function(shape, shapeId) {
    var paths = shape ? findInteriorPaths(shape, type, index, clippedShapes[shapeId], shapeId + 1) : null;
    if (paths) {
      clippedShapes[shapeId] = (clippedShapes[shapeId] || []).concat(paths);
    }
  });
  profileEnd('cp.findInteriorPaths');

  profileEnd('clipPolygons');
  return clippedShapes;

  function clipPolygon(shape, type, index) {
    var dividedShape = [],
        clipping = type == 'clip',
        erasing = type == 'erase';

    // open pathways for entire polygon rather than one ring at a time --
    // need to create polygons that connect positive-space rings and holes
    openArcRoutes(shape, arcs, routeFlags, true, false, false);

    forEachShapePart(shape, function(ids) {
      var path;
      for (var i=0, n=ids.length; i<n; i++) {
        clipArcTouches = 0;
        clipArcUses = 0;
        path = findPath(ids[i]);
        if (path) {
          // if ring doesn't touch/intersect a clip/erase polygon, check if it is contained
          // if (clipArcTouches === 0) {
          // if ring doesn't incorporate an arc from the clip/erase polygon,
          // check if it is contained (assumes clip shapes are dissolved)
          if (clipArcTouches === 0 || clipArcUses === 0) { //
            var contained = index.pathIsEnclosed(path);
            if (clipping && contained || erasing && !contained) {
              dividedShape.push(path);
            }
            // TODO: Consider breaking if polygon is unchanged
          } else {
            dividedShape.push(path);
          }
        }
      }
    });


    // Clear pathways of current target shape to hidden/closed
    closeArcRoutes(shape, arcs, routeFlags, true, true, true);
    // Also clear pathways of any clip arcs that were used
    if (usedClipArcs.length > 0) {
      closeArcRoutes(usedClipArcs, arcs, routeFlags, true, true, true);
      usedClipArcs = [];
    }

    return dividedShape.length === 0 ? null : dividedShape;
  }

  function routeIsActive(id) {
    var fw = id >= 0,
        abs = fw ? id : ~id,
        visibleBit = fw ? 1 : 0x10,
        targetBits = routeFlags[abs],
        clipBits = clipFlags[abs];

    if (clipBits > 0) clipArcTouches++;
    return (targetBits & visibleBit) > 0 || (clipBits & visibleBit) > 0;
  }

  function useRoute(id) {
    var fw = id >= 0,
        abs = fw ? id : ~id,
        targetBits = routeFlags[abs],
        clipBits = clipFlags[abs],
        targetRoute, clipRoute;

    if (fw) {
      targetRoute = targetBits;
      clipRoute = clipBits;
    } else {
      targetRoute = targetBits >> 4;
      clipRoute = clipBits >> 4;
    }
    targetRoute &= 3;
    clipRoute &= 3;

    var usable = false;
    // var usable = targetRoute === 3 || targetRoute === 0 && clipRoute == 3;
    if (targetRoute == 3) {
      // special cases where clip route and target route both follow this arc
      if (clipRoute == 1) {
        // 1. clip/erase polygon blocks this route, not usable
      } else if (clipRoute == 2 && type == 'erase') {
        // 2. route is on the boundary between two erase polygons, not usable
      } else {
        usable = true;
      }

    } else if (targetRoute === 0 && clipRoute == 3) {
      usedClipArcs.push(id);
      usable = true;
    }

    if (usable) {
      if (clipRoute == 3) {
        clipArcUses++;
      }
      // Need to close all arcs after visiting them -- or could cause a cycle
      //   on layers with strange topology
      if (fw) {
        targetBits = setBits(targetBits, 1, 3);
      } else {
        targetBits = setBits(targetBits, 0x10, 0x30);
      }
    }

    targetBits |= fw ? 4 : 0x40; // record as visited
    routeFlags[abs] = targetBits;
    return usable;
  }


  // Filter a collection of shapes to exclude paths that are hidden (e.g.
  // internal boundaries)
  function findVisibleClipShapes(clipShapes) {
    return clipShapes.map(function(shape) {
      var usableParts = [];
      forEachShapePart(shape, function(ids) {
        for (var i=0; i<ids.length; i++) {
          if (arcIsVisible(ids[i], clipFlags)) {
            usableParts.push(ids);
            break;
          }
        }
      });
      return usableParts.length > 0 ? usableParts : null;
    });
  }

  function arcIsVisible(id, flags) {
    var flag = flags[absArcId(id)];
    return (flag & 0x11) > 0;
  }

  // Search for indexed clipping paths contained in a shape; dissolve them if needed.
  // @clippedShape the shape's clipped rings (or null)
  // @stamp a number that is unique to the shape
  function findInteriorPaths(shape, type, index, clippedShape, stamp) {
    var enclosedPaths = index.findPathsInsideShape(shape),
        dissolvedPaths = [];
    if (!enclosedPaths) return null;
    // Route tracing handles shared boundaries, even when it leaves no output
    // (e.g. adjacent triangles with identical bounds). A midpoint on such an
    // arc can make the enclosure test return a false positive.
    stampArcs(shape, stamp);
    if (clippedShape) stampArcs(clippedShape, stamp);
    enclosedPaths = enclosedPaths.filter(function(ids) {
      return !ids.some(function(id) { return arcStamps[absArcId(id)] == stamp; });
    });
    if (enclosedPaths.length === 0) return null;
    // Multiple targets can use the same indexed ring.
    if (type == 'erase') enclosedPaths = enclosedPaths.map(ids => reversePath(ids.slice()));
    if (enclosedPaths.length <= 1) {
      dissolvedPaths = enclosedPaths; // no need to dissolve single-part paths
    } else {
      openArcRoutes(enclosedPaths, arcs, routeFlags, true, false, true);
      enclosedPaths.forEach(function(ids) {
        var path;
        for (var j=0; j<ids.length; j++) {
          path = findPath(ids[j]);
          if (path) {
            dissolvedPaths.push(path);
          }
        }
      });
    }

    return dissolvedPaths.length > 0 ? dissolvedPaths : null;
  }

  function stampArcs(paths, stamp) {
    for (var i=0; i<paths.length; i++) {
      for (var j=0; j<paths[i].length; j++) {
        arcStamps[absArcId(paths[i][j])] = stamp;
      }
    }
  }
} // end clipPolygons()
