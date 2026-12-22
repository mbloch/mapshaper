import { fixNestingErrors } from '../polygons/mapshaper-ring-nesting';
import { getRingUntangler } from '../polygons/mapshaper-ring-untangling';
import geom from '../geom/mapshaper-geom';

// Returns a function for removing overlaps and self-intersections from a single
// polygon shape (see getRingUntangler()).
//
export function getPolygonDissolver(nodes, spherical) {
  var arcs = nodes.arcs;
  var getArea = spherical && !arcs.isPlanar() ?
    geom.getSphericalPathArea : geom.getPlanarPathArea;
  var untangle = getRingUntangler(nodes);

  return function(shp) {
    var cw = [], ccw = [], parts, rings;
    if (!shp) return null;
    parts = untangle(shp);
    parts.simple.concat(parts.untangled).forEach(function(ids) {
      var area = getArea(ids, arcs);
      if (area > 0) cw.push(ids);
      if (area < 0) ccw.push(ids);
    });
    rings = cw.concat(ccw);
    if (rings.length > 1) {
      rings = fixNestingErrors(rings, arcs);
    }
    return rings.length > 0 ? rings : null;
  };
}
