import cmd from '../mapshaper-cmd';
import { stop, message } from '../utils/mapshaper-logging';
import utils from '../utils/mapshaper-utils';
import geom from '../geom/mapshaper-geom';
import { findSegmentIntersections } from '../paths/mapshaper-segment-intersection';
import { findSpikesInShape } from '../paths/mapshaper-spikes';
import { absArcId, findArcIdFromVertexId } from '../paths/mapshaper-arc-utils';
import { forEachArcId, getPathMetadata } from '../paths/mapshaper-path-utils';
import { PathIndex } from '../paths/mapshaper-path-index';
import {
  getArcPresenceTest2, getFeatureCount, layerHasPaths, layerHasPoints, setOutputLayerName
} from '../dataset/mapshaper-layer-utils';
import { DataTable } from '../datatable/mapshaper-data-table';
import { featureIsCurve, featureIsLabel } from '../svg/svg-feature-utils';

// Names used by the detect= option and by the "issue" field of the output layer,
// with the layer types that each check applies to
var CHECKS = {
  'nulls': ['polygon', 'polyline', 'point'],
  'self-intersections': ['polygon', 'polyline'],
  'crossings': ['polygon', 'polyline'],
  'spikes': ['polygon'],
  'winding': ['polygon'],
  'duplicates': ['polygon', 'polyline', 'point']
};

// Report geometry issues in a layer, without modifying it.
// Returns a layer containing the location of each issue if the no_replace (+)
// option is used.
// There is no general definition of invalid geometry, so the strict option
// requires the user to list the issues that should be treated as errors.
cmd.checkGeometry = function(lyr, dataset, opts) {
  var label = lyr.name ? ` in layer "${lyr.name}"` : '';
  var selected = getSelectedChecks(opts);
  // A file containing only null geometry is imported as a layer with no geometry
  // type, like a data table. If the user is looking for nulls, all of the records
  // in this kind of layer are reported.
  var allNull = !lyr.geometry_type && getFeatureCount(lyr) > 0 && !!opts.detect &&
    selected.includes('nulls');
  if (!lyr.geometry_type && !allNull) {
    message(`Nothing to check${label}: layer has no geometry`);
    return null;
  }
  var checks = allNull ? ['nulls'] :
    selected.filter(name => CHECKS[name].includes(lyr.geometry_type));
  if (checks.length === 0) {
    message(`Nothing to check${label}: ${selected.join(', ')} cannot be detected in a ${lyr.geometry_type} layer`);
    return null;
  }
  var issues = findGeometryIssues(lyr, dataset.arcs, checks);
  if (issues.length > 0) {
    (opts.strict ? stop : message)(formatIssues(issues, lyr.geometry_type, label));
  } else {
    message(`No geometry issues were found${label}` + (opts.detect ? ` (checked for ${checks.join(', ')})` : ''));
  }
  return opts.no_replace ? getIssueLayer(issues, lyr, opts) : null;
};

function getSelectedChecks(opts) {
  var names = Object.keys(CHECKS);
  if (!opts.detect) {
    if (opts.strict) {
      stop('The strict option requires a list of issues, e.g. detect=nulls,self-intersections. Available issues:', names.join(', '));
    }
    return names;
  }
  opts.detect.forEach(function(name) {
    if (!names.includes(name)) {
      stop(`Unknown issue: "${name}". Available issues:`, names.join(', '));
    }
  });
  return names.filter(name => opts.detect.includes(name));
}

// checks: names of the issues to look for (see CHECKS)
// Returns an array of objects with these properties:
//   type: name of the issue
//   point: [x, y] location of the issue, or null
//   ids: ids of the affected features, in ascending order
export function findGeometryIssues(lyr, arcs, checks) {
  var hasPaths = layerHasPaths(lyr); // false if all features have null geometry
  var issues = [];
  var intersections = null;
  if (checks.includes('nulls')) {
    issues = issues.concat(findNullShapes(lyr));
  }
  if (hasPaths && checks.includes('self-intersections')) {
    issues = issues.concat(getIntersections().selfIntersections);
  }
  if (hasPaths && checks.includes('crossings')) {
    issues = issues.concat(getIntersections().crossings);
  }
  if (hasPaths && lyr.geometry_type == 'polygon' && checks.includes('spikes')) {
    issues = issues.concat(findSpikeIssues(lyr, arcs));
  }
  if (hasPaths && lyr.geometry_type == 'polygon' && checks.includes('winding')) {
    issues = issues.concat(findWindingErrors(lyr, arcs, getIntersections));
  }
  if (hasPaths && checks.includes('duplicates')) {
    issues = issues.concat(findDuplicateShapes(lyr, arcs));
  } else if (layerHasPoints(lyr) && checks.includes('duplicates')) {
    issues = issues.concat(findDuplicatePoints(lyr));
  }
  return issues;

  function getIntersections() {
    if (!intersections) intersections = findIntersections(lyr, arcs);
    return intersections;
  }
}

function findNullShapes(lyr) {
  var issues = [];
  for (var i=0, n=getFeatureCount(lyr); i<n; i++) {
    if (!lyr.shapes?.[i]?.length) {
      issues.push({type: 'nulls', point: null, ids: [i]});
    }
  }
  return issues;
}

// Returns an object with these properties:
//   selfIntersections: issues affecting one feature (or several features that
//      share the same paths)
//   crossings: issues affecting the paths of different features
//   selfIntersectingArcs: Set of the arcs that intersect the same feature
// An intersection can be of both types, if it involves the shared boundary of two
// features.
function findIntersections(lyr, arcs) {
  // The default tolerance is used, because with zero tolerance, several segments
  // that meet at one location can give points with slightly different coordinates
  var intersections = findSegmentIntersections(arcs, {
    arcFilter: getArcPresenceTest2([lyr], arcs)
  });
  var ii = arcs.getVertexData().ii;
  var selfIntersectingArcs = new Set();
  // intersections with the same coordinates are combined
  var selfGroups = new Map();
  var crossingGroups = new Map();
  var shapeIndex = new Map(); // ids of the shapes that use each intersecting arc
  var pairs = intersections.map(function(o) {
    var pair = [findArcIdFromVertexId(o.a[0], ii), findArcIdFromVertexId(o.b[0], ii)];
    shapeIndex.set(pair[0], new Set()).set(pair[1], new Set());
    return pair;
  });
  if (pairs.length > 0) {
    lyr.shapes.forEach(function(shp, shpId) {
      forEachArcId(shp || [], function(arcId) {
        shapeIndex.get(absArcId(arcId))?.add(shpId);
      });
    });
  }
  intersections.forEach(function(o, i) {
    var idsA = Array.from(shapeIndex.get(pairs[i][0]));
    var idsB = Array.from(shapeIndex.get(pairs[i][1]));
    var shared = idsA.filter(id => idsB.includes(id));
    var key = o.x + ',' + o.y;
    if (shared.length > 0) {
      selfIntersectingArcs.add(pairs[i][0]).add(pairs[i][1]);
      addToGroup(selfGroups, key, [o.x, o.y], shared);
    }
    if (idsA.some(a => idsB.some(b => a != b))) {
      addToGroup(crossingGroups, key, [o.x, o.y], idsA.concat(idsB));
    }
  });
  return {
    selfIntersections: getGroupedIssues(selfGroups, 'self-intersections'),
    crossings: getGroupedIssues(crossingGroups, 'crossings'),
    selfIntersectingArcs: selfIntersectingArcs
  };
}

function findSpikeIssues(lyr, arcs) {
  var issues = [];
  lyr.shapes.forEach(function(shp, shpId) {
    findSpikesInShape(shp, arcs).forEach(function(o) {
      issues.push({type: 'spikes', point: [o.x, o.y], ids: [shpId]});
    });
  });
  return issues;
}

// Outer rings should be clockwise (in mapshaper's internal representation), and
// nested rings should have the opposite direction to the ring that contains them.
function findWindingErrors(lyr, arcs, getIntersections) {
  var issues = [];
  lyr.shapes.forEach(function(shp, shpId) {
    var rings = getPathMetadata(shp || [], arcs, 'polygon');
    var index = rings.length > 1 ?
      new PathIndex(shp.map(function(ids) {return [ids];}), arcs) : null;
    rings.forEach(function(ring) {
      if (!ringIsReversed(ring, rings, index)) return;
      // whether a ring is nested is not well-defined if it crosses another ring
      if (index && ringIsIntersected(ring)) return;
      var p = arcs.getVertex(ring.ids[0], 0);
      issues.push({type: 'winding', point: [p.x, p.y], ids: [shpId]});
    });
  });
  return issues;

  function ringIsIntersected(ring) {
    var index = getIntersections().selfIntersectingArcs;
    return ring.ids.some(id => index.has(absArcId(id)));
  }

  function ringIsReversed(ring, rings, index) {
    var containerId = index ? index.findSmallestEnclosingPolygon(ring.ids) : -1;
    if (containerId == -1) return ring.area < 0;
    var container = rings[containerId];
    // PathIndex can mistake an adjacent ring for a nested ring if they share an
    // edge, so checking that the ring is really inside its container
    return container.area > 0 == ring.area > 0 &&
      testRingInRing(ring.ids, container.ids, arcs);
  }
}

// Assumes that the rings do not cross
function testRingInRing(ids, containerIds, arcs) {
  var iter = arcs.getShapeIter(ids);
  var x, y, hit;
  iter.hasNext();
  x = iter.x;
  y = iter.y;
  while (iter.hasNext()) {
    hit = geom.testPointInRing((x + iter.x) / 2, (y + iter.y) / 2, containerIds, arcs);
    if (hit != -1) return hit == 1;
    // segment is on the edge of the container; try the next one
    x = iter.x;
    y = iter.y;
  }
  return false;
}

// Find groups of polygons or polylines that are made of the same arcs
function findDuplicateShapes(lyr, arcs) {
  var groups = new Map();
  lyr.shapes.forEach(function(shp, shpId) {
    if (!shp || shp.length === 0) return;
    var ids = [];
    forEachArcId(shp, function(id) {ids.push(absArcId(id));});
    var p = arcs.getVertex(shp[0][0], 0);
    addToGroup(groups, ids.sort((a, b) => a - b).join(','), [p.x, p.y], [shpId]);
  });
  return getGroupedIssues(groups, 'duplicates', 2);
}

function findDuplicatePoints(lyr) {
  var records = lyr.data ? lyr.data.getRecords() : [];
  var groups = new Map();
  lyr.shapes.forEach(function(shp, shpId) {
    if (!shp || shp.length > 1 && featureHasKnots(records[shpId])) return;
    shp.forEach(function(p) {
      addToGroup(groups, p[0] + ',' + p[1], [p[0], p[1]], [shpId]);
    });
  });
  return getGroupedIssues(groups, 'duplicates', 2);
}

// The points of a curve or path label are its knots; closed curves repeat a knot
function featureHasKnots(rec) {
  return !!rec && (featureIsCurve(rec) || featureIsLabel(rec));
}

function addToGroup(groups, key, point, ids) {
  var group = groups.get(key);
  if (!group) {
    groups.set(key, group = {point: point, ids: new Set(), count: 0});
  }
  group.count++;
  ids.forEach(function(id) {group.ids.add(id);});
}

function getGroupedIssues(groups, type, minCount) {
  var issues = [];
  groups.forEach(function(group) {
    if (minCount && group.count < minCount) return;
    issues.push({
      type: type,
      point: group.point,
      ids: Array.from(group.ids).sort((a, b) => a - b)
    });
  });
  return issues;
}

function formatIssues(issues, geometryType, label) {
  var duplicates = geometryType == 'point' ? 'points with identical coordinates' :
    'identical ' + geometryType + 's';
  var counts = [
    formatCount('nulls', '%,d feature%s with no geometry'),
    formatCount('self-intersections', '%,d self-intersection%s'),
    formatCount('crossings', '%,d crossing%s between features'),
    formatCount('spikes', '%,d spike%s'),
    formatCount('winding', '%,d polygon ring%s with incorrect winding order'),
    formatCount('duplicates', '%,d group%s of ' + duplicates)
  ].filter(Boolean);
  // -clean without the rewind option removes these rings
  var hint = issues.some(o => o.type == 'winding') ?
    '. Use -clean rewind to fix the winding order' : '';
  return 'Found ' + counts.join(', ') + label + hint;

  function formatCount(type, fmt) {
    var n = issues.filter(o => o.type == type).length;
    return n > 0 ? utils.format(fmt, n, utils.pluralSuffix(n)) : '';
  }
}

function getIssueLayer(issues, lyr, opts) {
  var output = {
    geometry_type: 'point',
    shapes: issues.map(o => o.point ? [o.point] : null),
    data: new DataTable(issues.map(o => ({issue: o.type, ids: o.ids.join(',')})))
  };
  setOutputLayerName(output, lyr, 'issues', opts);
  return output;
}
