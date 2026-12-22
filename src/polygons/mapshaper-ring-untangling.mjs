import { getRightmostArc } from '../paths/mapshaper-pathfinder-utils';
import { orient2D_robust } from '../geom/mapshaper-segment-geom';
import { forEachShapePart } from '../paths/mapshaper-shape-utils';
import { absArcId } from '../paths/mapshaper-arc-utils';
import geom from '../geom/mapshaper-geom';
import { debug } from '../utils/mapshaper-logging';

// Returns a function for removing overlaps and self-intersections from the rings
// of a single polygon shape. The interior of the polygon is the area where the
// winding number of the input rings is greater than zero (CW rings count as +1,
// holes as -1).
//
// The function returns an object:
//   simple: rings that do not touch themselves or any other ring in the shape
//     (they can be nested inside other rings)
//   untangled: non-overlapping rings that replace all the other rings
//
// Assumes that the arcs have been divided where they intersect
// (see addIntersectionCuts()).
//
export function getRingUntangler(nodes) {
  var arcs = nodes.arcs;
  var getNodeId = getNodeIdFunction(nodes);
  // most recent visitor of each node: ringOffset + (index of ring in shape)
  var nodeVisits = new Float64Array(arcs.size() * 2);
  var ringOffset = 1;

  return function(shp) {
    var tangled = findTangledRings(shp);
    var simple = [];
    forEachShapePart(shp, function(ids, i) {
      if (!tangled || !tangled[i]) simple.push(ids);
    });
    return {
      simple: simple,
      untangled: tangled ? untangleRings(shp, tangled, nodes) : []
    };
  };

  // Identify rings that touch themselves or another ring in the same shape.
  // Other rings are simple (they can be nested, but not overlapping).
  // Returns an array of flags or null if there are no tangled rings
  function findTangledRings(shp) {
    var flags = null;
    for (var i=0; i<shp.length; i++) {
      for (var j=0, ids=shp[i] || []; j<ids.length; j++) {
        var node = getNodeId(ids[j]);
        var visitor = nodeVisits[node] - ringOffset;
        if (visitor >= 0) {
          flags = flags || [];
          flags[visitor] = flags[i] = true;
        }
        nodeVisits[node] = ringOffset + i;
      }
    }
    ringOffset += shp.length;
    return flags;
  }
}

// Returns a function for getting a numerical id of the node at the end of an arc
function getNodeIdFunction(nodes) {
  var index = new Uint32Array(nodes.arcs.size() * 2); // 0: not initialized
  function toIdx(arcId) {
    return arcId < 0 ? ~arcId * 2 : arcId * 2 + 1;
  }
  return function(arcId) {
    var i = toIdx(arcId);
    if (index[i] === 0) {
      index[i] = i + 1;
      nodes.forEachConnectedArc(arcId, function(id) {
        index[toIdx(id)] = i + 1;
      });
    }
    return index[i] - 1;
  };
}

// Convert rings that touch, overlap or self-intersect to non-overlapping rings.
// The interior of the polygon is on the right side of every output arc.
//
// Winding numbers are found by walking from face to face across the arcs of the
// shape. This works for slivers and other tiny loops, which often have the
// wrong orientation, and are too small for reliable point-in-polygon tests.
//
function untangleRings(shp, tangled, nodes) {
  var arcs = nodes.arcs;
  var counts = new Map(); // net number of times each arc is used (fwd - rev)
  var faceIndex = new Map(); // directed arc id -> face on the right side
  var faces = [];
  var groups = [];
  var output = [];
  var used = new Set();
  var ringBounds = [];

  shp.forEach(function(ids, i) {
    if (!tangled[i]) return;
    ids.forEach(function(id) {
      var absId = absArcId(id);
      counts.set(absId, (counts.get(absId) || 0) + (id < 0 ? -1 : 1));
    });
  });
  // Arcs that are used equally in both directions have the same winding number
  // on both sides
  counts.forEach(function(n, id) {
    if (n === 0) counts.delete(id);
  });

  counts.forEach(function(n, id) {
    addFace(id);
    addFace(~id);
  });
  faces.forEach(function(face) {
    if (face.group === null) groups.push(getFaceGroup(face));
  });
  groups.forEach(function(group) {
    var base = groups.length > 1 || shp.length > 1 ? getExternalWinding(group) : 0;
    var offs = base - group.outerFace.winding;
    group.faces.forEach(function(face) {
      face.winding += offs;
    });
  });
  // Use arc id order, so the output does not depend on where the rings start
  Array.from(counts.keys()).sort(function(a, b) { return a - b; }).forEach(function(id) {
    addOutputRing(id);
    addOutputRing(~id);
  });
  return output;

  function traceRing(startId, filter, cb) {
    var id = startId, nextId;
    var limit = counts.size * 2;
    do {
      cb(id);
      nextId = ~getRightmostArc(id, nodes, filter);
      if (nextId == ~id || --limit < 0) {
        debug('Defective path in untangleRings()');
        return false;
      }
      id = nextId;
    } while (id != startId);
    return true;
  }

  function isUsedArc(id) {
    return counts.has(absArcId(id));
  }

  function addFace(startId) {
    if (faceIndex.has(startId)) return;
    var face = {ids: [], winding: 0, group: null};
    faces.push(face);
    traceRing(startId, isUsedArc, function(id) {
      face.ids.push(id);
      faceIndex.set(id, face);
    });
  }

  // Get a group of connected faces, with winding numbers relative to the first face
  function getFaceGroup(firstFace) {
    var group = {faces: [firstFace], outerFace: null, bounds: null};
    var minArea = Infinity;
    firstFace.group = group;
    for (var i=0; i<group.faces.length; i++) {
      var face = group.faces[i];
      // The outer face is CCW and its area is equal to all the others combined
      var area = geom.getPlanarPathArea(face.ids, arcs);
      if (area < minArea) {
        minArea = area;
        group.outerFace = face;
      }
      for (var j=0; j<face.ids.length; j++) {
        var id = face.ids[j];
        var face2 = faceIndex.get(~id);
        if (face2.group) continue;
        face2.group = group;
        face2.winding = face.winding - getCount(id);
        group.faces.push(face2);
      }
    }
    return group;
  }

  function getCount(id) {
    return id < 0 ? -counts.get(~id) : counts.get(id);
  }

  // Get winding number at the location of a group of faces, relative to
  // rings that are not connected to it.
  function getExternalWinding(group) {
    var p = arcs.getVertex(group.outerFace.ids[0], 0);
    var winding = 0;
    shp.forEach(function(ids, i) {
      if (tangled[i]) return;
      if (!ringBounds[i]) ringBounds[i] = arcs.getSimpleShapeBounds(ids);
      if (!ringBounds[i].containsPoint(p.x, p.y)) return;
      ids.forEach(function(id) {
        winding += getArcWinding(p.x, p.y, absArcId(id), arcs) * (id < 0 ? -1 : 1);
      });
    });
    groups.forEach(function(group2) {
      if (group2 == group) return;
      // the outer face contains each outer arc once and other arcs twice or not at all
      if (!group2.bounds) group2.bounds = arcs.getSimpleShapeBounds(group2.outerFace.ids);
      if (!group2.bounds.containsPoint(p.x, p.y)) return;
      group2.faces.forEach(function(face) {
        face.ids.forEach(function(id) {
          if (id >= 0) winding += getArcWinding(p.x, p.y, id, arcs) * counts.get(id);
        });
      });
    });
    return winding;
  }

  function isBoundaryArc(id) {
    return isUsedArc(id) && faceIndex.get(id).winding > 0 && faceIndex.get(~id).winding <= 0;
  }

  function isOutwardBoundaryArc(id) {
    return isBoundaryArc(~id);
  }

  function addOutputRing(startId) {
    var ids = [];
    if (used.has(startId) || !isBoundaryArc(startId)) return;
    var ok = traceRing(startId, isOutwardBoundaryArc, function(id) {
      ids.push(id);
      used.add(id);
    });
    if (ok) output.push(ids);
  }
}

// Get the contribution of one arc to the winding number of a point that is
// not on the arc (CW is positive)
function getArcWinding(x, y, absId, arcs) {
  var winding = 0;
  arcs.forEachArcSegment(absId, function(i, j, xx, yy) {
    var up = yy[i] <= y && yy[j] > y;
    var down = yy[i] > y && yy[j] <= y;
    if (!up && !down) return;
    if (xx[i] < x && xx[j] < x) return;
    var side = xx[i] > x && xx[j] > x ? (up ? 1 : -1) :
      orient2D_robust(xx[i], yy[i], xx[j], yy[j], x, y);
    if (up && side > 0) winding--;
    if (down && side < 0) winding++;
  });
  return winding;
}
