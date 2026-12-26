import { importGeoJSON } from '../geojson/geojson-import';
import { addIntersectionCuts } from '../paths/mapshaper-intersection-cuts';
import { dissolvePolygonLayer2 } from '../dissolve/mapshaper-polygon-dissolve2';
import { exportPathData } from '../paths/mapshaper-path-export';
import { groupPolygonRings } from '../polygons/mapshaper-ring-nesting';

var GROUP_SIZE = 8;

// Get the combined area of the buffers of several paths, by dissolving small groups of
// nearby buffers and then combining them. (If many buffers overlap each other, dissolving
// all of them together takes time proportional to the square of the number of buffers.)
// paths: array of paths (arrays of arc ids)
// getCoords: function for converting an array of paths to the MultiPolygon coordinates
//   of their (dissolved) buffer
// Returns MultiPolygon coordinates
export function bufferPathsInGroups(paths, arcs, getCoords) {
  var groups;
  if (paths.length <= GROUP_SIZE) return getCoords(paths);
  groups = groupByLocation(paths, function(ids) {
    var p = arcs.getVertex(ids[0], 0);
    return [p.x, p.y];
  });
  return combinePolygons(groups.map(getCoords));
}

// Dissolve a group of overlapping polygons, starting with small groups of nearby
// polygons, so that most of the overlaps are removed early.
// arr: array of MultiPolygon coordinates
// Returns MultiPolygon coordinates
export function combinePolygons(arr) {
  arr = arr.filter(function(coords) { return coords.length > 0; });
  while (arr.length > 1) {
    arr = groupByLocation(arr, getFirstPoint).map(dissolvePolygonCoords);
  }
  return arr[0] || [];
}

function getFirstPoint(coords) {
  return coords[0][0][0];
}

function dissolvePolygonCoords(arr) {
  if (arr.length == 1) return arr[0];
  var dataset = importGeoJSON({
    type: 'GeometryCollection',
    geometries: arr.map(function(coords) {
      return {type: 'MultiPolygon', coordinates: coords};
    })
  }, {type: 'polygon'});
  if (!dataset.arcs) return [];
  // (imported rings have no shared topology, so it always needs to be built)
  addIntersectionCuts(dataset, {rebuild_topology: true});
  var lyr = dissolvePolygonLayer2(dataset.layers[0], dataset, {quiet: true, silent: true});
  return lyr.shapes[0] ? getPolygonMultiPolygonCoords(lyr.shapes[0], dataset.arcs) : [];
}

// Divide items into groups of nearby items, by dividing them into vertical strips and
// sorting the items in each strip by y coordinate
function groupByLocation(arr, getPoint) {
  var items = arr.map(function(item) {
    var p = getPoint(item);
    return {item: item, x: p[0], y: p[1]};
  });
  var stripSize = GROUP_SIZE * Math.ceil(Math.sqrt(items.length / GROUP_SIZE));
  var groups = [];
  var strip;
  items.sort(function(a, b) { return a.x - b.x; });
  for (var i = 0; i < items.length; i += stripSize) {
    strip = items.slice(i, i + stripSize).sort(function(a, b) { return a.y - b.y; });
    for (var j = 0; j < strip.length; j += GROUP_SIZE) {
      groups.push(strip.slice(j, j + GROUP_SIZE).map(function(o) { return o.item; }));
    }
  }
  return groups;
}

// Reduce the size of a sequence of overlapping rings, by combining rings that are near
// each other in the sequence. (Intersecting n rings that all overlap each other takes
// time proportional to the square of n.)
// rings: array of closed rings without self-intersections
// Returns an array of rings that cover the same area. The winding direction of the
// rings is not preserved.
export function combineRingSequence(rings) {
  var output = [];
  var groups = rings.map(function(ring) { return [ring]; });
  var size = countVertices(rings);
  var next, prevSize;
  while (groups.length > 1) {
    next = [];
    for (var i = 0; i < groups.length; i += GROUP_SIZE) {
      combineGroup(groups.slice(i, i + GROUP_SIZE));
    }
    groups = next;
    prevSize = size;
    size = groups.reduce(function(memo, group) { return memo + countVertices(group); }, 0);
    if (size > prevSize * 0.8) break; // most of the overlaps are gone
  }
  return output.concat.apply(output, groups);

  function combineGroup(arr) {
    var rings = [].concat.apply([], arr);
    var polygons = rings.length == 1 ? [rings] :
      dissolvePolygonCoords(rings.map(function(ring) { return [[ring]]; }));
    if (polygons.length > 0 && polygons.every(function(rings) { return rings.length == 1; })) {
      next.push(polygons.map(function(rings) { return rings[0]; }));
    } else {
      // Rings with holes would need to be handled differently from the other rings
      output = output.concat(rings);
    }
  }
}

function countVertices(rings) {
  return rings.reduce(function(memo, ring) { return memo + ring.length; }, 0);
}

export function getPolygonMultiPolygonCoords(shape, arcs) {
  var data = exportPathData(shape, arcs, 'polygon');
  if (data.pointCount === 0) return [];
  return groupPolygonRings(data.pathData, arcs, false).map(function(paths) {
    return paths.map(function(path) {
      return path.points.map(function(p) {
        return p.concat();
      });
    });
  });
}
