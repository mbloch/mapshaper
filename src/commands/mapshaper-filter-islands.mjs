import { editShapes } from '../paths/mapshaper-shape-utils';
import { countArcsInShapes } from '../paths/mapshaper-path-utils';
import { getSliverFilter } from '../polygons/mapshaper-slivers';
import geom from '../geom/mapshaper-geom';
import { message } from '../utils/mapshaper-logging';
import utils from '../utils/mapshaper-utils';
import cmd from '../mapshaper-cmd';
import { absArcId } from '../paths/mapshaper-arc-utils';
import { markLayerChanged, noteLayerWillChange } from '../undo/mapshaper-undo-tracking';

cmd.filterIslands = function(lyr, dataset, optsArg) {
  var opts = optsArg || {};
  var arcs = dataset.arcs;
  var removed = 0;
  if (lyr.geometry_type != 'polygon') {
    return;
  }
  if (!opts.min_area && !opts.min_vertices) {
    message("Missing a criterion for filtering islands; use min-area or min-vertices");
    return;
  }

  noteLayerWillChange(lyr, {operation: 'filter-islands', unit: 'shapes'});
  removed += filterIslands(lyr, arcs, getIslandTest(lyr, dataset, opts), opts.keep_shapes);
  markLayerChanged(lyr, {operation: 'filter-islands', unit: 'shapes'});
  if (opts.remove_empty) {
    cmd.filterFeatures(lyr, arcs, {remove_empty: true, verbose: false});
  }
  message(utils.format("Removed %'d island%s", removed, utils.pluralSuffix(removed)));
};

// Returns a function for testing if a ring should be removed: a ring that falls
// short of any of the given minimums is removed.
function getIslandTest(lyr, dataset, opts) {
  var tests = [];
  if (opts.min_area) {
    // keep_shapes is not passed on, because it is applied by filterIslands()
    tests.push(getSliverFilter(lyr, dataset, {min_area: opts.min_area, sliver_control: 0}).filter);
  }
  if (opts.min_vertices) {
    tests.push(getVertexCountTest(opts.min_vertices, dataset.arcs));
  }
  return function(path) {
    return tests.some(function(test) { return test(path); });
  };
}

export function getVertexCountTest(minVertices, arcs) {
  return function(path) {
    // first and last vertex in ring count as one
    return geom.countVerticesInPath(path, arcs) <= minVertices;
  };
}

// keepShapes: (optional) retain the largest ring of each feature
function filterIslands(lyr, arcs, ringTest, keepShapes) {
  var removed = 0;
  var largestRing = null;
  var counts = new Uint8Array(arcs.size());
  countArcsInShapes(lyr.shapes, counts);

  var pathFilter = function(path, i, paths) {
    if (keepShapes && i === 0) { // first ring of a feature; none removed yet
      largestRing = findLargestRing(paths, arcs);
    }
    if (path.length == 1 && path != largestRing) { // got an island ring
      if (counts[absArcId(path[0])] === 1) { // and not part of a donut hole
        if (!ringTest || ringTest(path)) { // and it meets any filtering criteria
          // and it does not contain any holes itself
          // O(n^2), so testing this last
          if (!ringHasHoles(path, paths, arcs)) {
            removed++;
            return null;
          }
        }
      }
    }
  };
  editShapes(lyr.shapes, pathFilter);
  return removed;
}

function findLargestRing(paths, arcs) {
  var pathArea = arcs.isPlanar() ? geom.getPlanarPathArea : geom.getSphericalPathArea;
  var maxArea = -1;
  var largest = null;
  paths.forEach(function(path) {
    var area = Math.abs(pathArea(path, arcs));
    if (area > maxArea) {
      maxArea = area;
      largest = path;
    }
  });
  return largest;
}

function ringIntersectsBBox(ring, bbox, arcs) {
  for (var i=0, n=ring.length; i<n; i++) {
    if (arcs.arcIntersectsBBox(absArcId(ring[i]), bbox)) {
      return true;
    }
  }
  return false;
}

// Assumes that ring boundaries to not cross
export function ringHasHoles(ring, rings, arcs) {
  var bbox = arcs.getSimpleShapeBbox(ring);
  var sibling, p;
  for (var i=0, n=rings.length; i<n; i++) {
    sibling = rings[i];
    // try to avoid expensive point-in-ring test
    if (sibling && sibling != ring && ringIntersectsBBox(sibling, bbox, arcs)) {
      p = arcs.getVertex(sibling[0], 0);
      if (geom.testPointInRing(p.x, p.y, ring, arcs)) {
        return true;
      }
    }
  }
  return false;
}
