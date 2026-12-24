import {
  countCrosses,
  reconnectSplitParts,
  removePolylineCrosses,
  segmentCrossesAntimeridian,
  splitPathAtAntimeridian
} from '../geom/mapshaper-antimeridian-cuts';
import {
  dedup,
  isClosedPath,
  lastEl,
  snapToEdge
} from '../paths/mapshaper-coordinate-utils';

// Max distance in degrees from the antimeridian of both endpoints of a segment
// that is considered to cross the antimeridian
var MAX_EDGE_DIST = 10;

// The topojson library "stitches" polygons that were cut at the antimeridian
// (e.g. Russia, Fiji and Antarctica in the world-atlas files). The cut edges are
// removed, leaving segments that jump from one side of the map to the other.
// This function divides these shapes again.
//
// topology: a TopoJSON object containing absolute coordinates (gets modified)
// Returns true if any shapes were changed. Changed shapes get their own arcs, so
// topology needs to be rebuilt.
export function cutStitchedShapes(topology) {
  var arcs = topology.arcs;
  var changed = false;
  if (!arcs.some(hasCrossing) || !arcs.every(arcIsLatLng)) return false;
  Object.keys(topology.objects).forEach(function(name) {
    updateGeometry(topology.objects[name]);
  });
  return changed;

  function updateGeometry(geom) {
    if (!geom) return;
    if (geom.type == 'GeometryCollection') {
      geom.geometries.forEach(updateGeometry);
    } else if (geom.type == 'Polygon' || geom.type == 'MultiPolygon') {
      updateParts(geom, 'MultiPolygon', cutPolygon);
    } else if (geom.type == 'LineString' || geom.type == 'MultiLineString') {
      updateParts(geom, 'MultiLineString', cutLine);
    }
  }

  function updateParts(geom, multiType, cut) {
    var parts = geom.type == multiType ? geom.arcs : [geom.arcs];
    var parts2 = [];
    var cutCount = 0;
    if (!parts) return;
    parts.forEach(function(part) {
      var retn = cut(part);
      if (retn) cutCount++;
      parts2 = parts2.concat(retn || [part]);
    });
    if (cutCount > 0) {
      geom.type = multiType;
      geom.arcs = parts2;
      changed = true;
    }
  }

  function cutPolygon(paths) {
    var polygons = cutStitchedPolygon(paths.map(getPathCoords));
    return polygons && polygons.map(function(rings) {
      return rings.map(addArc);
    });
  }

  function cutLine(path) {
    var coords = getPathCoords(path);
    return canCutPath(coords) ?
      removePolylineCrosses(alignCrossings(coords)).map(addArc) : null;
  }

  function addArc(coords) {
    arcs.push(coords);
    return [arcs.length - 1];
  }

  function getPathCoords(path) {
    var coords = [];
    path.forEach(function(id) {
      var arc = id < 0 ? arcs[~id].slice().reverse() : arcs[id];
      arc.forEach(function(p) {
        var p2 = [p[0], p[1]];
        snapToEdge(p2);
        coords.push(p2);
      });
    });
    return dedup(coords);
  }
}

// rings: coordinates of an outer ring and any holes
// Returns an array of polygons, or null if the polygon should be left alone
export function cutStitchedPolygon(rings) {
  var crossing = rings.filter(hasCrossing);
  var outer = rings[0];
  var aroundPole = !!outer && countCrosses(outer) % 2 == 1;
  var openParts = [], outerRings = [], holes = [];
  if (crossing.length === 0 || !rings.every(isClosedPath) ||
      !crossing.every(canCutPath) || hasCrossing(outer) && isBand(outer)) return null;
  if (rings.slice(1).some(function(ring) { return countCrosses(ring) % 2 == 1; })) return null;
  if (aroundPole ? !extendsPastCrossings(outer) : !holesAreInside(rings)) return null;

  rings.forEach(function(ring, i) {
    ring = orientRing(ring, i > 0);
    splitRing(ring).forEach(function(part) {
      if (!isClosedPath(part)) {
        openParts.push(part);
      } else if (part.length > 3) {
        (i === 0 ? outerRings : holes).push(part);
      }
    });
  });
  if (openParts.length > 0) {
    outerRings = outerRings.concat(reconnectSplitParts(openParts));
  }
  if (outerRings.length === 0) return null;
  // Leave the original polygon alone if it wasn't divided cleanly
  if (!aroundPole && !areasMatch(rings, outerRings.concat(holes))) return null;
  // (all of a feature's rings end up in the same shape, so it doesn't matter
  // which outer ring the holes are grouped with)
  return outerRings.map(function(ring, i) {
    return i === 0 ? [ring].concat(holes) : [ring];
  });
}

function splitRing(ring) {
  if (!hasCrossing(ring)) return [ring];
  return splitPathAtAntimeridian(alignCrossings(startInsideMap(ring)));
}

function arcIsLatLng(arc) {
  return arc.every(function(p) {
    return Math.abs(p[0]) <= 180 + 1e-6 && Math.abs(p[1]) <= 90 + 1e-6;
  });
}

function hasCrossing(coords) {
  return countCrosses(coords) > 0;
}

// Test if all the segments that span the map have both ends near its edges
function canCutPath(coords) {
  return hasCrossing(coords) && getCrossings(coords).every(function(seg) {
    return isNearEdge(seg[0]) && isNearEdge(seg[1]);
  });
}

function getCrossings(coords) {
  var segments = [];
  for (var i=1; i<coords.length; i++) {
    if (segmentCrossesAntimeridian(coords[i-1], coords[i])) {
      segments.push([coords[i-1], coords[i]]);
    }
  }
  return segments;
}

function isNearEdge(p) {
  return Math.abs(p[0]) >= 180 - MAX_EDGE_DIST;
}

function isOnEdge(p) {
  return Math.abs(p[0]) == 180;
}

// Test for a rectangle or band that extends across the map (e.g. a world outline)
function isBand(ring) {
  return ring.every(isOnEdge) || ring.length == 5 && ring.every(function(p, i) {
    var p2 = ring[(i + 1) % 4];
    return i == 4 || p[0] == p2[0] || p[1] == p2[1];
  });
}

// Test if a ring with an odd number of crossings extends closer to the pole than
// its crossings. If not, the ring already has an edge along the pole or along
// the edge of a clipped map.
function extendsPastCrossings(ring) {
  var sign = getPoleSign(ring);
  var limit = getCrossings(ring).reduce(function(memo, seg) {
    return Math.max(memo, seg[0][1] * sign, seg[1][1] * sign);
  }, -Infinity);
  return ring.some(function(p) { return p[1] * sign > limit; });
}

function getPoleSign(ring) {
  return getCrossings(ring)[0][0][1] < 0 ? -1 : 1;
}

// Holes are outside the outer ring if the ring is an area that extends across
// the map, like an ocean, instead of a shape that crosses the antimeridian.
function holesAreInside(rings) {
  var outer = getBounds(unwrapRing(rings[0]));
  return rings.slice(1).every(function(ring) {
    var b = getBounds(unwrapRing(ring));
    return b[1] >= outer[1] && b[3] <= outer[3] && [-360, 0, 360].some(function(dx) {
      return b[0] + dx >= outer[0] && b[2] + dx <= outer[2];
    });
  });
}

function getBounds(ring) {
  return ring.reduce(function(b, p) {
    return [Math.min(b[0], p[0]), Math.min(b[1], p[1]),
      Math.max(b[2], p[0]), Math.max(b[3], p[1])];
  }, [Infinity, Infinity, -Infinity, -Infinity]);
}

// Make longitudes continuous, by letting them go outside the -180, 180 range
function unwrapRing(ring) {
  var offs = 0;
  return ring.map(function(p, i) {
    if (i > 0 && segmentCrossesAntimeridian(ring[i-1], p)) {
      offs += p[0] < 0 ? 360 : -360;
    }
    return [p[0] + offs, p[1]];
  });
}

// CW rings have positive area
function getUnwrappedArea(ring) {
  var coords = unwrapRing(ring);
  var x0 = coords[0][0];
  var sum = 0;
  for (var i=1; i<coords.length; i++) {
    sum += (coords[i][0] - x0) * coords[i-1][1] - (coords[i-1][0] - x0) * coords[i][1];
  }
  return sum / 2;
}

// Outer rings need to be CW and holes CCW, on the sphere
function orientRing(ring, isHole) {
  var isCW;
  if (countCrosses(ring) % 2 == 1) {
    // CW rings go east around the south pole and west around the north pole
    isCW = lastEl(unwrapRing(ring))[0] > ring[0][0] == getPoleSign(ring) < 0;
  } else {
    isCW = getUnwrappedArea(ring) > 0;
  }
  return isCW == isHole ? ring.slice().reverse() : ring;
}

// Rotate a ring so it doesn't start on the antimeridian
function startInsideMap(ring) {
  var i = ring.findIndex(function(p) { return !isOnEdge(p); });
  return i > 0 ? ring.slice(i).concat(ring.slice(1, i + 1)) : ring;
}

// Some crossings connect points on opposite edges at different latitudes, because
// a cut edge next to the crossing was removed. Add the missing vertex.
function alignCrossings(coords) {
  return coords.reduce(function(memo, p) {
    var pp = lastEl(memo);
    if (pp && isOnEdge(pp) && pp[0] == -p[0] && pp[1] != p[1]) {
      memo.push([pp[0], p[1]]);
    }
    memo.push(p);
    return memo;
  }, []);
}

function areasMatch(rings, rings2) {
  var area = getTotalArea(rings.map(function(ring, i) { return orientRing(ring, i > 0); }));
  return Math.abs(getTotalArea(rings2) - area) <= Math.abs(area) * 1e-6;
}

function getTotalArea(rings) {
  return rings.reduce(function(memo, ring) { return memo + getUnwrappedArea(ring); }, 0);
}
