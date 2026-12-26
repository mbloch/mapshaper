import {
  buildSegmentIndex,
  collectCandidateArcPaths
} from '../buffer/mapshaper-buffer-voronoi';
import { traceBisector } from '../buffer/mapshaper-buffer-bisector';

// Where the shared border of two polygons reaches the outside, the two buffers
// overlap in the area around the end of the border. The functions in this file
// make lines for dividing these areas. Each line starts at the shared corner and
// follows the points that are equally far from both polygons until it leaves the
// overlap.
//
// (The medial lines in mapshaper-buffer-voronoi.mjs divide gaps between polygons.
// They don't reach shared corners, where the width of the gap is 0.)

// coordDistances: buffer distance of each shape, in the units of the arcs
// getScale: function for getting the scale at a y coordinate (see
//   buildInterFeatureMedialLines())
// Returns an array of lines (arrays of [x, y] points)
export function getSharedCornerCuts(shapes, coordDistances, arcs, getScale) {
  var paths = collectCandidateArcPaths(shapes, coordDistances, arcs);
  var corners = findSharedCorners(paths);
  var index;
  if (corners.length === 0) return [];
  index = buildSegmentIndex({paths: paths}, coordDistances, getScale);
  return corners.map(function(o) {
    return traceBisector(o.point, o.angle, o.ownerA, o.ownerB, index).points;
  }).filter(function(line) {
    return line.length > 1;
  });
}

// Find the points where one unshared edge of a polygon ends and an unshared edge
// of a different polygon begins.
// paths: unshared parts of polygon boundaries (see collectCandidateArcPaths())
export function findSharedCorners(paths) {
  var index = new Map();
  var corners = [];
  paths.forEach(function(path) {
    var pts = path.points;
    var n = pts.length;
    addPathEnd(pts[0], pts[1], path.owner, path.forward);
    addPathEnd(pts[n - 1], pts[n - 2], path.owner, !path.forward);
  });
  index.forEach(function(ends) {
    // Skipping points where several polygons touch at a vertex
    if (ends.length != 2) return;
    var a = ends[0].outgoing ? ends[0] : ends[1];
    var b = ends[0].outgoing ? ends[1] : ends[0];
    if (!a.outgoing || b.outgoing || a.owner == b.owner) return;
    // Polygons are to the right of their edges, so the outside is reached by
    // turning counterclockwise from a's edge to b's edge
    var turn = b.angle - a.angle;
    if (turn <= 0) turn += 2 * Math.PI;
    corners.push({
      point: a.point,
      ownerA: a.owner,
      ownerB: b.owner,
      angle: a.angle + turn / 2
    });
  });
  return corners;

  // outgoing: the polygon's boundary leads away from the point
  function addPathEnd(p, p2, owner, outgoing) {
    var key = p[0] + ',' + p[1];
    var end = {
      point: p,
      owner: owner,
      outgoing: outgoing,
      angle: Math.atan2(p2[1] - p[1], p2[0] - p[0])
    };
    if (index.has(key)) {
      index.get(key).push(end);
    } else {
      index.set(key, [end]);
    }
  }
}
