import { NodeCollection } from '../topology/mapshaper-nodes';
import { DisjointSets, groupBySet } from '../utils/mapshaper-disjoint-sets';
import { absArcId } from '../paths/mapshaper-arc-utils';
import geom from '../geom/mapshaper-geom';

// Returns groups of paths that are connected, directly or by way of other paths.
// Paths are connected if they have a vertex in common; lines that cross without
// sharing a vertex (e.g. at a bridge) are not connected.
// paths: array of paths belonging to the same layer (a path is an array of arc ids)
export function groupConnectedPaths(paths, arcs) {
  var used = new Uint8Array(arcs.size());
  var sets;
  paths.forEach(function(path) {
    path.forEach(function(id) { used[absArcId(id)] = 1; });
  });
  sets = getConnectedArcSets(arcs, used);
  paths.forEach(function(path) {
    path.forEach(function(id) { sets.merge(absArcId(path[0]), absArcId(id)); });
  });
  return groupBySet(paths, sets, function(path) { return absArcId(path[0]); });
}

// Returns a DisjointSets object containing sets of arcs that are connected, directly
// or by way of other arcs
// used: array containing a non-zero value for each arc to include. Other arcs (e.g.
//   arcs from other layers) do not connect the included arcs.
export function getConnectedArcSets(arcs, used) {
  var sets = new DisjointSets(arcs.size());
  var nodes = new NodeCollection(arcs, function(id) { return used[absArcId(id)] > 0; });
  used.forEach(function(isUsed, id) {
    if (!isUsed) return;
    [id, ~id].forEach(function(endId) {
      nodes.forEachConnectedArc(endId, function(id2) {
        sets.merge(id, absArcId(id2));
      });
    });
  });
  return sets;
}

// Sections that are used by more than one path are counted once
// Returns length in meters (lat-long data) or coordinate units
export function getPathGroupLength(paths, arcs) {
  var ids = new Set();
  var len = 0;
  paths.forEach(function(path) {
    path.forEach(function(id) { ids.add(absArcId(id)); });
  });
  ids.forEach(function(id) {
    len += geom.getPathPerimeter([id], arcs);
  });
  return len;
}
