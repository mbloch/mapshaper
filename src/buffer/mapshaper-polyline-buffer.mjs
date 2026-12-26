import Flatbush from 'flatbush';
import { buildTopology } from '../topology/mapshaper-topology';
import { dissolveArcs } from '../paths/mapshaper-arc-dissolve';
import { getPolylineBufferMaker } from '../buffer/mapshaper-path-buffer-v4';
import { getBufferDistanceFunction, getBufferSimplifyFunction, dissolveBufferDataset2, getOutlineBufferDissolveOpts } from '../buffer/mapshaper-buffer-common';
import { addIntersectionCuts } from '../paths/mapshaper-intersection-cuts';
import { getRingIntersector } from '../paths/mapshaper-pathfinder';
import { fixTangentHoles } from '../dissolve/mapshaper-polygon-dissolve2';
import { MosaicIndex } from '../polygons/mapshaper-mosaic-index';
import { mergeDatasets } from '../dataset/mapshaper-merging';
import { getDatasetCRS, isLatLngCRS } from '../crs/mapshaper-projections';
import { getLayerBounds } from '../dataset/mapshaper-layer-utils';
import { DatasetEditor } from '../dataset/mapshaper-dataset-editor';
import { importGeoJSON } from '../geojson/geojson-import';
import { countCrosses, removePolygonCrosses } from '../geom/mapshaper-antimeridian-cuts';
import { getPlanarPathArea, getPlanarPathArea2, getPlanarPathPerimeter } from '../geom/mapshaper-polygon-geom';
import { exportPathData } from '../paths/mapshaper-path-export';
import { PathIndex } from '../paths/mapshaper-path-index';
import { groupPolygonRings } from '../polygons/mapshaper-ring-nesting';
import { R, D2R } from '../geom/mapshaper-basic-geom';
import { ShapeIter } from '../paths/mapshaper-shape-iter';
import { DataTable } from '../datatable/mapshaper-data-table';
import { time, timeEnd } from '../utils/mapshaper-logging';

// Smallest widths of the separate parts and holes of one-sided buffers, as a fraction
// of the buffer distance. (Holes next to the path are on the other side of the path, so
// only the smallest ones are removed.)
var MIN_FRAGMENT_WIDTH = 2e-3;
var MIN_HOLE_WIDTH = 1e-4;

export function makePolylineBuffer(lyr, dataset, opts) {
  time('buffer');
  var spherical = isLatLngCRS(getDatasetCRS(dataset));
  var oneSided = !!opts.left !== !!opts.right;
  var debug = opts.debug_offset || opts.debug_mosaic;
  var dataset2, debugDissolveOpts;
  // The undocumented 'band-method' option uses an older construction for
  // one-sided buffers, which can cross to the wrong side of the path.
  if (oneSided && !opts.band_method) {
    opts = Object.assign({}, opts, {one_sided_rays: true});
  }
  if (debug) {
    // Debug visualizations (raw offset rings, mosaic) want the whole layer's
    // geometry/topology in one dataset; keep the original global dissolve for
    // them (no artifact-hole filter runs in debug mode anyway).
    debugDissolveOpts = getOutlineBufferDissolveOpts(opts);
    dataset2 = importGeoJSON(makeShapeBufferGeoJSON(lyr, dataset, opts), {});
    dissolveBufferDataset2(dataset2, debugDissolveOpts);
    if (spherical) splitAntimeridianBufferDataset(dataset2);
  } else if (opts.one_sided_rays) {
    dataset2 = makeOneSidedBuffer(lyr, dataset, opts, spherical);
  } else {
    dataset2 = makePolylineBufferTwoSidedPerFeature(lyr, dataset, opts, spherical);
  }
  timeEnd('buffer');
  return dataset2;
}

// Split before merging so that a single crossing doesn't trigger a mosaic
// of every pair of overlapping buffers in the layer (issue #727).
function splitLineBufferAtAntimeridian(dataset) {
  if (splitAntimeridianBufferDataset(dataset)) {
    dissolveBufferDataset2(dataset, {winding_fill: true});
  }
}

// Two-sided buffer pipeline, run per source feature. Each feature's outline
// rings are dissolved (and artifact-hole filtered) in isolation, then the
// per-feature results are merged into one polygon layer (one shape per buffered
// source feature, in input order).
function makePolylineBufferTwoSidedPerFeature(lyr, dataset, opts, spherical) {
  var distanceFn = getBufferDistanceFunction(lyr, dataset, opts);
  var makerOpts = Object.assign({geometry_type: lyr.geometry_type}, opts);
  var makeShapeBuffer = getPolylineBufferMaker(dataset, makerOpts);
  var useFilter = useArtifactHoleFilter(opts);
  var outlineDissolveOpts = getOutlineBufferDissolveOpts(opts);
  // One-sided buffers also use this pipeline if the 'band-method' option is used; the
  // hole filter must then use its one-sided coverage test (see filterOutlineArtifactHolesFromShape).
  var oneSided = !!opts.left !== !!opts.right;
  var sideOpts = oneSided ? {
    side: opts.right ? -1 : 1,
    roundCaps: (opts.cap_style || 'round') == 'round'
  } : {
    flatCaps: opts.cap_style == 'flat'
  };
  var datasets = [];
  lyr.shapes.forEach(function(shape, i) {
    var distance = distanceFn(i);
    if (!distance || !shape) return;
    var retn = makeShapeBuffer(shape, distance);
    var feats = (Array.isArray(retn) ? retn : [retn]).filter(Boolean);
    if (!feats.length) return;
    var ds = importGeoJSON(getBufferGeoJSON(feats), {});
    dissolveBufferDataset2(ds, outlineDissolveOpts);
    if (useFilter) {
      applyOutlineArtifactHoleFilter(ds.layers[0], ds.arcs, lyr, dataset, opts,
        spherical, {oneSided: oneSided, sideOpts: sideOpts, srcIndex: i});
    }
    if (spherical) splitLineBufferAtAntimeridian(ds);
    datasets.push(ds);
  });
  if (!datasets.length) {
    return importGeoJSON({type: 'FeatureCollection', features: []}, {});
  }
  var merged = mergeDatasets(datasets);
  var shapes = [];
  merged.layers.forEach(function(l) {
    if (l.geometry_type == 'polygon') shapes.push.apply(shapes, l.shapes);
  });
  // Empty data table (one blank record per shape): the original global pipeline
  // imported the buffer rings as a GeoJSON layer, which left an attribute-less
  // data table on the result. mergeOutputLayersIntoDataset() copies the source
  // layer's attributes onto the buffer output only when the output has no data
  // table, so keeping this table preserves the two-sided buffer's bare
  // (GeometryCollection) output instead of inheriting the source fields.
  merged.layers = [{name: lyr.name, geometry_type: 'polygon', shapes: shapes,
    data: new DataTable(shapes.length)}];
  return merged;
}

// Make a buffer on the left or right side of each line.
// Returns a dataset containing one shape per source feature (shapes can be null)
function makeOneSidedBuffer(lyr, dataset, opts, spherical) {
  return mergeFeatureDatasets(lyr, 'polygon', forEachOneSidedBuffer(lyr, dataset, opts,
    function(ds) {
      dissolveArcs(ds);
      if (spherical) splitLineBufferAtAntimeridian(ds);
      return ds;
    }));
}

// Make lines that are offset to the left or right of the source lines, by extracting the
// edges of one-sided buffers that are at the full buffer distance from the source.
// Offset lines have the same direction as the source lines.
// Returns a dataset containing one shape per source feature (shapes can be null)
export function makeOffsetLines(lyr, dataset, opts) {
  time('buffer');
  var spherical = isLatLngCRS(getDatasetCRS(dataset));
  var opts2 = Object.assign({}, opts, {one_sided_rays: true, full_edges: true,
    cap_style: 'flat'});
  var output = mergeFeatureDatasets(lyr, 'polyline', forEachOneSidedBuffer(lyr, dataset, opts2,
    function(ds, feat) {
      var lines = extractOffsetLines(ds.layers[0].shapes[0], ds.arcs, feat.full_edges);
      if (opts.right) {
        lines = lines.reverse().map(function(line) { return line.reverse(); });
      }
      if (spherical) lines = splitLinesAtAntimeridian(lines);
      return lines.length === 0 ? null : importGeoJSON({
        type: 'MultiLineString',
        coordinates: lines
      }, {});
    }));
  timeEnd('buffer');
  return output;
}

// Make a one-sided buffer for each feature
// cb: receives a dataset containing one polygon shape, and the GeoJSON Feature containing
//   the undissolved buffer rings; returns a dataset or null
// Returns an array containing a dataset or null for each feature
function forEachOneSidedBuffer(lyr, dataset, opts, cb) {
  var spherical = isLatLngCRS(getDatasetCRS(dataset));
  var distanceFn = getBufferDistanceFunction(lyr, dataset, opts);
  var makerOpts = Object.assign({geometry_type: lyr.geometry_type, source_paths: true}, opts);
  var makeShapeBuffer = getPolylineBufferMaker(dataset, makerOpts);
  return lyr.shapes.map(function(shape, i) {
    var distance = distanceFn(i);
    var feats = distance && shape ? makeShapeBuffer(shape, distance) : null;
    var ds;
    if (!feats) return null;
    ds = importGeoJSON({type: 'FeatureCollection', features: feats}, {});
    dissolveOneSidedBuffer(ds, spherical ? distance / (R * D2R) : distance);
    return ds.layers[0].shapes[0] ? cb(ds, feats[0]) : null;
  });
}

// ds: dataset containing a polygon layer with the undissolved rings of a one-sided buffer
//   and a polyline layer with the source path (the buffer is on its left side). (The source path is included so that the
//   buffer has the same vertices as the path, and for finding the wrong side of the path.)
// dist: approximate buffer distance, in the units of the dataset's coordinates
function dissolveOneSidedBuffer(ds, dist) {
  // (most of the path's segments are also in the rings; this merges them)
  buildTopology(ds);
  var nodes = addIntersectionCuts(ds, {rebuild_topology: true});
  var polygonLyr = ds.layers.find(function(lyr) { return lyr.geometry_type == 'polygon'; });
  var pathLyr = ds.layers.find(function(lyr) { return lyr.geometry_type == 'polyline'; });
  var mosaicIndex = new MosaicIndex(polygonLyr, nodes,
    {flat: false, no_holes: false, per_part_holes: true});
  var pathfind = getRingIntersector(mosaicIndex.nodes);
  var isWrongSide = getWrongSideTest(pathLyr, nodes.arcs);
  var rings = [], holes = [];
  mosaicIndex.getPositiveTilesByShapeId(0).forEach(function(tile) {
    // Rays can extend slightly past the source path (partly because they are limited by a
    // simplified version of the path).
    if (isWrongSide(tile)) return;
    rings.push(tile[0]);
    holes = holes.concat(tile.slice(1));
  });
  polygonLyr.shapes = fixTangentHoles([rings.length === 0 ? null :
    pathfind(rings.concat(holes), 'dissolve')], pathfind);
  polygonLyr.shapes = polygonLyr.shapes.map(function(shp) {
    return removeThinRings(shp, nodes.arcs, dist);
  });
  polygonLyr.data = null;
  ds.layers = [polygonLyr];
}

// Remove tiny fragments and holes
function removeThinRings(shp, arcs, dist) {
  shp = (shp || []).filter(function(ring) {
    var area = getPlanarPathArea(ring, arcs);
    var width = 2 * Math.abs(area) / getPlanarPathPerimeter(ring, arcs);
    return width > dist * (area > 0 ? MIN_FRAGMENT_WIDTH : MIN_HOLE_WIDTH);
  });
  return shp.length > 0 ? shp : null;
}

// Returns a function for testing if a tile is on the wrong (right) side of the path
function getWrongSideTest(pathLyr, arcs) {
  var index = new Set();
  (pathLyr && pathLyr.shapes[0] || []).forEach(function(path) {
    path.forEach(function(arcId) { index.add(arcId); });
  });
  return function(tile) {
    var wrong = 0, right = 0, total = 0;
    tile.forEach(function(ring) {
      ring.forEach(function(arcId) {
        // (the inside of a ring is to the right of its arcs)
        var onRight = index.has(arcId);
        var onLeft = index.has(~arcId);
        var len = getPlanarPathPerimeter([arcId], arcs);
        total += len;
        if (onRight == onLeft) return; // not on the path, or the path doubles back
        if (onLeft) right += len;
        else wrong += len;
      });
    });
    // (a tile on the correct side could touch the wrong side of the path at a place
    // where the path crosses itself)
    return wrong > right && wrong > total * 0.1;
  };
}

// Combine datasets containing one feature each (or null)
function mergeFeatureDatasets(lyr, geometryType, datasets) {
  var merged = mergeDatasets(datasets.filter(Boolean));
  var shapes = merged.layers.map(function(lyr) { return lyr.shapes[0]; });
  merged.layers = [{
    name: lyr.name,
    geometry_type: geometryType,
    shapes: datasets.map(function(ds) { return ds ? shapes.shift() : null; })
  }];
  return merged;
}

// Get the parts of a shape's boundary that match a set of line segments
// segments: array of [a, b] arrays
// Returns an array of arrays of coordinates, in the same sequence as the segments
export function extractOffsetLines(shape, arcs, segments) {
  var iter = new ShapeIter(arcs);
  var lines = [];
  var index, tolerance;
  if (!shape || segments.length === 0) return [];
  index = new Flatbush(segments.length);
  segments.forEach(function(seg) {
    index.add(Math.min(seg[0][0], seg[1][0]), Math.min(seg[0][1], seg[1][1]),
      Math.max(seg[0][0], seg[1][0]), Math.max(seg[0][1], seg[1][1]));
  });
  index.finish();
  tolerance = Math.max(index.maxX - index.minX, index.maxY - index.minY) * 1e-9;
  shape.forEach(function(ring) {
    var points = [];
    iter.init(ring);
    while (iter.hasNext()) points.push([iter.x, iter.y]);
    extractRingParts(points);
  });
  lines.sort(function(a, b) { return a.id - b.id; });
  return lines.map(function(line) { return line.points; });

  function extractRingParts(points) {
    var n = points.length - 1;
    var ids = [];
    var start = 0;
    var line = null;
    var i, j;
    for (i = 0; i < n; i++) {
      ids.push(findSegment(points[i], points[i + 1]));
    }
    // start at the beginning of a part, unless the entire ring matches
    while (start < n && (ids[start] == -1 || ids[(start + n - 1) % n] > -1)) start++;
    for (i = 0; i < n; i++) {
      j = (start + i) % n;
      if (ids[j] == -1) {
        line = null;
        continue;
      }
      if (!line) {
        line = {id: ids[j], points: [points[j]]};
        lines.push(line);
      }
      line.id = Math.min(line.id, ids[j]);
      line.points.push(points[j + 1]);
    }
  }

  // Returns the id of a segment that contains segment ab, or -1
  function findSegment(a, b) {
    var x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2;
    var ids = index.search(x - tolerance, y - tolerance, x + tolerance, y + tolerance);
    var found = ids.filter(function(id) {
      return isNear(a, segments[id]) && isNear(b, segments[id]);
    });
    return found.length > 0 ? Math.min.apply(null, found) : -1;
  }

  function isNear(p, seg) {
    return getPointToSegmentDistanceSq(p, seg[0], seg[1]) < tolerance * tolerance;
  }
}

function splitLinesAtAntimeridian(lines) {
  return lines.reduce(function(memo, line) {
    var part = [];
    line.forEach(function(p, i) {
      var prev = line[i - 1];
      var edges = prev ? getCrossings(prev[0], p[0]) : [];
      edges.forEach(function(x) {
        var y = prev[1] + (p[1] - prev[1]) * (x - prev[0]) / (p[0] - prev[0]);
        part.push([x, y]);
        memo.push(part);
        part = [[x, y]];
      });
      part.push(p);
    });
    memo.push(part);
    return memo;
  }, []).filter(function(part) {
    return part.length > 1;
  }).map(function(part) {
    // (use the middle of a segment, because parts can start or end at the antimeridian)
    var dx = -360 * getWorldId((part[0][0] + part[1][0]) / 2);
    return part.map(function(p) { return [p[0] + dx, p[1]]; });
  });

  function getWorldId(x) {
    return Math.floor((x + 180) / 360);
  }

  // Returns x coordinates between x1 and x2 (exclusive) that are at the antimeridian
  function getCrossings(x1, x2) {
    var crossings = [];
    for (var x = getWorldId(Math.min(x1, x2)) * 360 + 180; x < Math.max(x1, x2); x += 360) {
      if (x > Math.min(x1, x2)) crossings.push(x);
    }
    return x1 < x2 ? crossings : crossings.reverse();
  }
}

function useArtifactHoleFilter(opts) {
  return !opts.debug_offset && !opts.debug_mosaic;
}

// Apply the outline artifact-hole filter to every shape in a buffer layer,
// using the parallel source layer for distance-to-path tests. Shared by the
// two-sided line buffer (per feature) and the clean-outline polygon grow.
export function applyOutlineArtifactHoleFilter(bufLyr, bufArcs, srcLyr, srcDataset,
    opts, spherical, filterOpts) {
  filterOpts = filterOpts || {};
  if (!useArtifactHoleFilter(opts)) return;
  var distanceFn = getBufferDistanceFunction(srcLyr, srcDataset, opts);
  var simplifyFn = getBufferSimplifyFunction(srcDataset, opts);
  var quadSegs = opts.quad_segs >= 2 ? opts.quad_segs : 8;
  var sagPct = 1 - Math.cos(Math.PI / 4 / quadSegs);
  var oneSided = !!filterOpts.oneSided;
  var sideOpts = filterOpts.sideOpts || null;
  var srcArcs = srcDataset.arcs;
  bufLyr.shapes = bufLyr.shapes.map(function(bufShape, i) {
    var srcIdx = filterOpts.srcIndex != null ? filterOpts.srcIndex : i;
    var srcShape = srcLyr.shapes[srcIdx];
    var distance = distanceFn(srcIdx);
    if (!bufShape || !srcShape || !(distance > 0)) return bufShape;
    if (filterOpts.skipShape && filterOpts.skipShape(srcShape, srcArcs)) return bufShape;
    var intervalPct = simplifyFn ? simplifyFn(distance) / distance : 0;
    return filterOutlineArtifactHolesFromShape(bufShape, bufArcs, srcShape,
      srcArcs, distance, intervalPct, sagPct, oneSided, sideOpts, spherical,
      filterOpts.coverageIndex || null);
  });
}

// True if some other output feature covers the inside of this hole, making it
// that feature's territory rather than an artifact of this one's
// construction. @index is a PathIndex over every output shape: a hole is
// outside its own feature by definition, so an enclosed probe can only be
// another feature's.
function holeIsNeighborTerritory(path, arcs, index) {
  var probes = getHoleInteriorProbes(getProjectedRingPoints(path, arcs, false));
  for (var i = 0; i < probes.length; i++) {
    if (index.pointIsEnclosed(probes[i])) return true;
  }
  return false;
}

// Remove artifact rings left by dissolving the self-intersecting outline rings
// made by the two-sided buffer fast path. The outline's concave-join loops can
// survive the dissolve as spurious holes (and, degenerately, as zero-area rings
// of either sign). True buffer boundaries lie at the buffer distance from the
// source path (within the error budget: presimplification interval + arc chord
// sag), so a hole is deleted when there is positive distance-based evidence
// that its entire region lies inside the true buffer, and kept otherwise.
// Filters one buffer shape (one source feature's dissolved outline); returns
// the filtered shape, or null if nothing survives.
// @coverageIndex: optional PathIndex over every output shape; a hole another
// feature covers is kept whatever the distance test says. See the topological
// polygon buffer, whose holes can be a neighbour's territory.
export function filterOutlineArtifactHolesFromShape(bufShape, bufArcs, srcShape,
    srcArcs, distance, intervalPct, sagPct, oneSided, sideOpts, spherical,
    coverageIndex) {
  var sourceSegments = null;
  var sourceParts = null;
  var keptHoles = [];
  var removedHoles = [];
  var shape2 = (bufShape || []).filter(function(path) {
    var isHole = getPlanarPathArea(path, bufArcs) < 0;
    var keep = testRing(path, isHole);
    if (isHole) (keep ? keptHoles : removedHoles).push(path);
    return keep;
  });
  if (removedHoles.length > 0) {
    shape2 = removeRingsInsideHoles(shape2, removedHoles, keptHoles, bufArcs);
  }
  return shape2.length > 0 ? shape2 : null;

  // Returns false if a ring is an artifact
  function testRing(path, isHole) {
    var points = getProjectedRingPoints(path, bufArcs, spherical);
    var projDist = getRingBufferDistance(points, distance, spherical);
    if (getRingArea(points) < (0.01 * projDist) * (0.01 * projDist)) {
      // degenerate sliver ring (either sign): always an artifact
      return false;
    }
    if (!isHole) return true;
    if (coverageIndex && holeIsNeighborTerritory(path, bufArcs, coverageIndex)) {
      return true;
    }
    if (oneSided) {
      if (!sourceParts) {
        sourceParts = getSourcePathParts(srcShape, srcArcs, spherical);
      }
      return !holeIsOneSidedArtifact(points, sourceParts, distance,
        sideOpts, intervalPct, sagPct, spherical);
    }
    if (!sourceSegments) {
      sourceSegments = getSourceSegments(srcShape, srcArcs, spherical);
    }
    if (!holeIsBufferArtifact(points, sourceSegments, distance, intervalPct,
        sagPct, spherical)) return true;
    // Distance from the path isn't enough to identify an artifact if the hole is
    // past the end of a line with flat caps
    if (!sideOpts || !sideOpts.flatCaps) return false;
    if (!sourceParts) {
      sourceParts = getContinuousPathParts(srcShape, srcArcs, spherical);
    }
    return holeIsPastFlatCap(points, sourceParts, distance, intervalPct, sagPct,
      spherical);
  }
}

// A hole can contain other parts of the same buffer. When an artifact hole is
// removed, the buffer covers the entire area of the hole, so any parts inside it
// need to be removed too, or else they would overlap the surrounding polygon.
// (Parts inside a real hole are retained, even if the real hole is nested inside
// an artifact hole.)
function removeRingsInsideHoles(shape, removedHoles, keptHoles, arcs) {
  var index = null;
  if (shape.length - keptHoles.length < 2) return shape; // no nested parts
  return shape.filter(function(path) {
    if (getPlanarPathArea(path, arcs) < 0) return true;
    if (!index) {
      index = new PathIndex(removedHoles.concat(keptHoles).map(function(path) {
        return [path];
      }), arcs);
    }
    var holeId = index.findSmallestEnclosingPolygon(path);
    return holeId == -1 || holeId >= removedHoles.length;
  });
}

// Get the nominal buffer distance in projected units, at the vertex closest to the
// equator. (The Mercator scale is extremely large at the poles, where polar buffers
// often have vertices.)
function getRingBufferDistance(points, distance, spherical) {
  var p = points[0];
  for (var i = 1; spherical && i < points.length; i++) {
    if (Math.abs(points[i][1]) < Math.abs(p[1])) p = points[i];
  }
  return getLocalBufferDistance(p, distance, spherical);
}

// Decide whether a dissolved hole is an artifact of the outline fast path.
// All distances are compared as fractions of the local buffer distance.
// - The interior of a real hole is, by definition, farther from the source
//   path than the buffer distance (less the presimplification interval),
//   so a probe inside the hole that measures >= (1 - interval) is proof
//   of a real hole.
// - A real hole's boundary lies at the buffer distance (less interval and
//   chord sag), so a hole whose entire boundary measures below that band
//   is an artifact, as is a hole whose interior probes all measure below
//   the real-hole minimum.
// Holes that cannot be resolved within the error budget are kept, except
// when their boundary dips below half the buffer distance (a signature of
// construction artifacts that real-hole boundaries cannot produce).
function holeIsBufferArtifact(points, sourceSegments, distance, intervalPct, sagPct, spherical) {
  var keepTol = 1 - intervalPct - 0.001; // interior at/above this = real hole
  var boundaryTol = 1 - intervalPct - sagPct - 0.001;
  var projDist = getRingBufferDistance(points, distance, spherical);
  var probes = getHoleInteriorProbes(points);
  var i, p, dNorm;
  if (probes.concat(getHoleEdgeProbes(points, projDist)).some(function(p) {
    return getNormalizedSourceDistance(p, sourceSegments, distance, spherical) >= keepTol;
  })) {
    return false; // evidence of a real hole
  }
  var step = Math.max(1, Math.floor(points.length / 200));
  var minNorm = Infinity, maxNorm = -Infinity;
  for (i = 0; i < points.length - 1; i += step) {
    p = points[i];
    dNorm = getNormalizedSourceDistance(p, sourceSegments, distance, spherical);
    if (dNorm < minNorm) minNorm = dNorm;
    if (dNorm > maxNorm) maxNorm = dNorm;
    // also sample the following edge's midpoint, to catch artifacts with
    // few vertices but long edges
    p = points[i + 1];
    dNorm = getNormalizedSourceDistance([(points[i][0] + p[0]) / 2,
      (points[i][1] + p[1]) / 2], sourceSegments, distance, spherical);
    if (dNorm < minNorm) minNorm = dNorm;
    if (dNorm > maxNorm) maxNorm = dNorm;
  }
  if (maxNorm < boundaryTol) return true; // boundary strictly inside the buffer
  if (probes.length > 0) return true; // all interior probes below the real-hole minimum
  return minNorm < 0.5; // no probes: fall back to the deep-dip signature
}

// Test if (part of) a hole is past the end of a line with flat caps, in an area that is
// not covered by any other part of the line's buffer.
function holeIsPastFlatCap(points, sourceParts, distance, intervalPct, sagPct, spherical) {
  var depthPct = 1 - intervalPct - sagPct - 0.001;
  var ends = getPathEnds(sourceParts);
  var probes = ends.length === 0 ? [] : getHoleInteriorProbes(points).concat(
    getHoleEdgeProbes(points, getRingBufferDistance(points, distance, spherical)));
  return probes.some(function(p) {
    var r = getLocalBufferDistance(p, distance, spherical);
    return ends.some(function(end) {
      var dx = p[0] - end.x, dy = p[1] - end.y;
      return dx * dx + dy * dy < r * r && dx * end.ux + dy * end.uy > 0;
    }) && !pointIsInFlatCapBuffer(p, sourceParts, r * depthPct);
  });
}

// Returns the location and (outward) direction of each end of the open paths
function getPathEnds(parts) {
  var ends = [];
  parts.forEach(function(part) {
    var n = part.length;
    if (n < 2 || part[0][0] === part[n - 1][0] && part[0][1] === part[n - 1][1]) return;
    addEnd(part[0], part[1]);
    addEnd(part[n - 1], part[n - 2]);
  });
  return ends;

  function addEnd(p, inner) {
    ends.push({x: p[0], y: p[1], ux: p[0] - inner[0], uy: p[1] - inner[1]});
  }
}

// Test if a point is alongside a segment or in the wedge on either side of a bend
// (see addFlatCapPatches())
function pointIsInFlatCapBuffer(p, parts, r) {
  return parts.some(function(part) {
    var n = part.length;
    var closed = part[0][0] === part[n - 1][0] && part[0][1] === part[n - 1][1];
    var prev = closed && n > 2 ? part[n - 2] : null;
    var a, b, dx, dy, px, py, dot, cross, lenSq, prevDot;
    for (var i = 0; i < n - 1; i++) {
      a = part[i];
      b = part[i + 1];
      dx = b[0] - a[0];
      dy = b[1] - a[1];
      px = p[0] - a[0];
      py = p[1] - a[1];
      lenSq = dx * dx + dy * dy;
      dot = px * dx + py * dy;
      cross = px * dy - py * dx;
      if (dot >= 0 && dot <= lenSq && cross * cross <= r * r * lenSq) return true;
      // On the outside of a bend, a point in the wedge is past the end of one segment
      // and before the start of the next one. On the inside, it's the opposite.
      if (prev && px * px + py * py <= r * r) {
        prevDot = px * (a[0] - prev[0]) + py * (a[1] - prev[1]);
        if (prevDot >= 0 && dot <= 0 || prevDot <= 0 && dot >= 0) return true;
      }
      prev = a;
    }
    return false;
  });
}

// One-sided counterpart of holeIsBufferArtifact(). A one-sided buffer is
// not a distance contour: the region is the union of each segment's band
// on the buffered side, the concave wedge sectors at vertices, and (for
// round caps) the half-disk wrapping the end of the traversal, so real
// holes can lie at any distance from the path (including against the path
// line itself). Instead of distances, samples are tested for coverage by
// that union, shrunk by the error budget: a point that is deeply covered
// must be inside the true buffer, so a hole whose interior probes are all
// deeply covered is an artifact, and one with any uncovered probe is real
// (a real hole's interior is outside the buffer by definition).
function holeIsOneSidedArtifact(points, sourceParts, distance, sideOpts, intervalPct, sagPct, spherical) {
  var probes = getHoleInteriorProbes(points);
  var i, p;
  probes = probes.concat(getHoleEdgeProbes(points,
    getLocalBufferDistance(points[0], distance, spherical)));
  for (i = 0; i < probes.length; i++) {
    if (!pointIsCoveredBySource(probes[i], sourceParts, distance, sideOpts,
        intervalPct, sagPct, spherical)) {
      return false; // evidence of a real hole
    }
  }
  if (probes.length > 0) return true;
  // no valid interior probes (degenerate ring): require the whole boundary
  // to be deeply covered
  var step = Math.max(1, Math.floor(points.length / 200));
  for (i = 0; i < points.length - 1; i += step) {
    p = [(points[i][0] + points[i + 1][0]) / 2, (points[i][1] + points[i + 1][1]) / 2];
    if (!pointIsCoveredBySource(points[i], sourceParts, distance, sideOpts,
        intervalPct, sagPct, spherical) ||
        !pointIsCoveredBySource(p, sourceParts, distance, sideOpts,
        intervalPct, sagPct, spherical)) {
      return false;
    }
  }
  return true;
}

// Test if point p lies inside the true one-sided buffer region, shrunk by
// the error budget on every boundary: within (r - depth margin) of a
// segment with its perpendicular foot on the segment (at least a side
// margin onto the buffered side), or inside the join sector between two
// adjacent segments' perpendiculars at an interior vertex (the round-join
// fan at convex bends, the wedge at concave bends), or inside a round end
// cap's half-disk. Points outside the shrunken region report uncovered,
// so hole classification errs toward keeping holes and tile repair errs
// toward not adding tiles.
function pointIsCoveredBySource(p, sourceParts, distance, sideOpts, intervalPct, sagPct, spherical) {
  var rLocal = getLocalBufferDistance(p, distance, spherical);
  var depthMax = rLocal * (1 - intervalPct - sagPct - 0.001);
  var sideMin = rLocal * (intervalPct + 0.001);
  var side = sideOpts.side;
  var i, j, part, closed, a, b, abx, aby, apx, apy, den, len, t, leftDist;
  var ex, ey, distSq, bearing, bearingPrev, capVert, capPrev, fx, fy;
  for (i = 0; i < sourceParts.length; i++) {
    part = sourceParts[i];
    closed = part.length > 1 && part[0][0] === part[part.length - 1][0] &&
      part[0][1] === part[part.length - 1][1];
    bearingPrev = null;
    for (j = 1; j < part.length; j++) {
      a = part[j - 1];
      b = part[j];
      abx = b[0] - a[0];
      aby = b[1] - a[1];
      den = abx * abx + aby * aby;
      if (den === 0) continue;
      apx = p[0] - a[0];
      apy = p[1] - a[1];
      len = Math.sqrt(den);
      bearing = Math.atan2(abx, aby);
      leftDist = side * (abx * apy - aby * apx) / len;
      if (leftDist >= sideMin && leftDist <= depthMax) {
        t = (apx * abx + apy * aby) / den;
        if (t >= 0 && t <= 1) return true; // inside the segment's band
      }
      // join sector at the vertex between the previous and this segment:
      // covered if within radius of the vertex and angularly between the
      // two segments' buffered-side perpendiculars
      if (bearingPrev !== null &&
          (distSq = apx * apx + apy * apy) <= depthMax * depthMax &&
          pointInJoinSector(Math.atan2(apx, apy), bearingPrev, bearing, side,
            sideMin / Math.max(Math.sqrt(distSq), sideMin))) {
        return true;
      }
      bearingPrev = bearing;
    }
    if (closed && part.length > 2) {
      // closure vertex: sector between the last and first segments
      a = part[0];
      b = part[1];
      abx = b[0] - a[0];
      aby = b[1] - a[1];
      if (abx !== 0 || aby !== 0) {
        apx = p[0] - a[0];
        apy = p[1] - a[1];
        distSq = apx * apx + apy * apy;
        if (bearingPrev !== null && distSq <= depthMax * depthMax &&
            pointInJoinSector(Math.atan2(apx, apy), bearingPrev,
              Math.atan2(abx, aby), side,
              sideMin / Math.max(Math.sqrt(distSq), sideMin))) {
          return true;
        }
      }
    }
    if (sideOpts.roundCaps && !closed && part.length > 1) {
      // round cap half-disk at the end of the traversal (the start of the
      // path for right-side buffers, which traverse the path reversed)
      if (side === 1) {
        capVert = part[part.length - 1];
        capPrev = part[part.length - 2];
      } else {
        capVert = part[0];
        capPrev = part[1];
      }
      fx = capVert[0] - capPrev[0];
      fy = capVert[1] - capPrev[1];
      len = Math.sqrt(fx * fx + fy * fy);
      ex = p[0] - capVert[0];
      ey = p[1] - capVert[1];
      if (len > 0 && ex * ex + ey * ey <= depthMax * depthMax &&
          (ex * fx + ey * fy) / len >= sideMin) {
        return true;
      }
    }
  }
  return false;
}

// Test if the direction phi (radians, from a path vertex) falls within the
// joint coverage sector between the buffered-side perpendiculars of the
// two segments meeting at the vertex, shrunk by an angular margin: the
// short way around from one perpendicular to the other, which traverses
// the round-join fan at convex bends and the concave wedge at concave
// ones.
function pointInJoinSector(phi, bearing1, bearing2, side, angMargin) {
  var n1 = bearing1 - side * Math.PI / 2;
  var n2 = bearing2 - side * Math.PI / 2;
  var span = angleDelta2(n1, n2);
  var t = angleDelta2(n1, phi);
  if (span >= 0) {
    return t >= angMargin && t <= span - angMargin;
  }
  return t <= -angMargin && t >= span + angMargin;
}

function angleDelta2(a, b) {
  var d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

// Get the projected coordinates of each path, with continuous x coordinates if a path
// crosses the antimeridian. (Paths that cross are also added on either side of the map.)
function getContinuousPathParts(shape, arcs, spherical) {
  var iter = new ShapeIter(arcs);
  var width = projectBufferPoint(360, 0, spherical)[0];
  var parts = [];
  (shape || []).forEach(function(path) {
    var points = [];
    var offs = 0, crosses = false, prevX;
    iter.init(path);
    while (iter.hasNext()) {
      if (spherical && points.length > 0 && Math.abs(iter.x - prevX) > 180) {
        offs += iter.x > prevX ? -360 : 360;
        crosses = true;
      }
      points.push(projectBufferPoint(iter.x + offs, iter.y, spherical));
      prevX = iter.x;
    }
    if (points.length < 2) return;
    parts.push(points);
    if (crosses) {
      parts.push(shiftPoints(points, -width), shiftPoints(points, width));
    }
  });
  return parts;
}

function shiftPoints(points, dx) {
  return points.map(function(p) { return [p[0] + dx, p[1]]; });
}

function getSourcePathParts(shape, arcs, spherical) {
  var iter = new ShapeIter(arcs);
  return (shape || []).map(function(part) {
    var points = [];
    iter.init(part);
    while (iter.hasNext()) {
      points.push(projectBufferPoint(iter.x, iter.y, spherical));
    }
    return points;
  });
}

// Returns up to 12 points inside the ring, made by nudging edge midpoints
// inward by roughly half the ring's local thickness and verifying them
// with a point-in-ring test.
// @maxNudge: (optional) limit on how far to nudge
function getHoleInteriorProbes(points, maxNudge) {
  var nudge = getHoleProbeNudge(points);
  var probes = [];
  var step = Math.max(1, Math.floor((points.length - 1) / 12));
  var i, a, b, mx, my, ex, ey, len, px, py;
  if (!(nudge > 0)) return probes;
  if (maxNudge < nudge) nudge = maxNudge;
  for (i = 0; i < points.length - 1 && probes.length < 12; i += step) {
    a = points[i];
    b = points[i + 1];
    ex = b[0] - a[0];
    ey = b[1] - a[1];
    len = Math.sqrt(ex * ex + ey * ey);
    if (!(len > 0)) continue;
    mx = (a[0] + b[0]) / 2;
    my = (a[1] + b[1]) / 2;
    // try both perpendicular directions; keep the one inside the ring
    px = mx - ey / len * nudge;
    py = my + ex / len * nudge;
    if (pointInRing(px, py, points)) {
      probes.push([px, py]);
    } else {
      px = mx + ey / len * nudge;
      py = my - ex / len * nudge;
      if (pointInRing(px, py, points)) probes.push([px, py]);
    }
  }
  return probes;
}

function getHoleProbeNudge(points) {
  var perim = getRingPerimeter(points);
  return perim > 0 ? getRingArea(points) / perim : 0;
}

// Fractions of the buffer distance
var HOLE_EDGE_PROBE_DEPTHS = [0.15, 0.03];

// Probes close to the edge of a hole. A hole can contain other parts of the same
// buffer (e.g. the buffer of an island in a lake), and if one of these fills most
// of the hole, then all of the ordinary interior probes can land on it.
function getHoleEdgeProbes(points, projDist) {
  var nudge = getHoleProbeNudge(points);
  return HOLE_EDGE_PROBE_DEPTHS.reduce(function(memo, k) {
    return k * projDist < nudge ?
      memo.concat(getHoleInteriorProbes(points, k * projDist)) : memo;
  }, []);
}

function getNormalizedSourceDistance(p, sourceSegments, distance, spherical) {
  var d = getPointToSegmentsDistance(p, sourceSegments);
  return d / getLocalBufferDistance(p, distance, spherical);
}

function getProjectedRingPoints(path, arcs, spherical) {
  var iter = new ShapeIter(arcs);
  var points = [];
  iter.init(path);
  while (iter.hasNext()) {
    points.push(projectBufferPoint(iter.x, iter.y, spherical));
  }
  return points;
}

function getRingArea(points) {
  var sum = 0;
  for (var i = 0, j = points.length - 1; i < points.length; j = i++) {
    sum += (points[j][0] + points[i][0]) * (points[j][1] - points[i][1]);
  }
  return Math.abs(sum / 2);
}

function getRingPerimeter(points) {
  var sum = 0;
  for (var i = 1; i < points.length; i++) {
    sum += Math.sqrt((points[i][0] - points[i-1][0]) * (points[i][0] - points[i-1][0]) +
      (points[i][1] - points[i-1][1]) * (points[i][1] - points[i-1][1]));
  }
  return sum;
}

function pointInRing(x, y, points) {
  var inside = false;
  for (var i = 0, j = points.length - 1; i < points.length; j = i++) {
    if ((points[i][1] > y) !== (points[j][1] > y) &&
        x < (points[j][0] - points[i][0]) * (y - points[i][1]) /
          (points[j][1] - points[i][1]) + points[i][0]) {
      inside = !inside;
    }
  }
  return inside;
}

function getSourceSegments(shape, arcs, spherical) {
  var iter = new ShapeIter(arcs);
  var segments = [];
  (shape || []).forEach(function(part) {
    var prev = null;
    var offs = 0; // for keeping x coordinates continuous across the antimeridian
    var start = segments.length;
    var crosses = false;
    var x, prevX, p;
    iter.init(part);
    while (iter.hasNext()) {
      x = iter.x;
      if (spherical && prev && Math.abs(x - prevX) > 180) {
        offs += x > prevX ? -360 : 360;
        crosses = true;
      }
      p = projectBufferPoint(x + offs, iter.y, spherical);
      if (prev) segments.push([prev, p]);
      prev = p;
      prevX = x;
    }
    if (crosses) {
      // the buffer may be on either side of the map
      addShiftedSegments(segments, start, projectBufferPoint(360, 0, spherical)[0]);
    }
  });
  return indexSourceSegments(segments);
}

function addShiftedSegments(segments, start, dx) {
  var end = segments.length;
  [-dx, dx].forEach(function(offs) {
    for (var i = start; i < end; i++) {
      segments.push(segments[i].map(function(p) { return [p[0] + offs, p[1]]; }));
    }
  });
}

// Consecutive source segments are spatially coherent (they trace a path), so
// grouping them into fixed-size chunks with bounding boxes lets a point-to-path
// distance query skip whole groups that are already farther than the closest
// segment found so far. A single buffered shape's source path can have many
// thousands of segments, and the artifact-hole filter measures the source
// distance for every probe and boundary sample of every candidate hole, so the
// naive all-segments scan dominated large buffers.
var SOURCE_SEGMENT_CHUNK_SIZE = 32;

function indexSourceSegments(segments) {
  var chunks = [];
  for (var i = 0; i < segments.length; i += SOURCE_SEGMENT_CHUNK_SIZE) {
    var end = Math.min(i + SOURCE_SEGMENT_CHUNK_SIZE, segments.length);
    var xmin = Infinity, ymin = Infinity, xmax = -Infinity, ymax = -Infinity;
    for (var j = i; j < end; j++) {
      var a = segments[j][0], b = segments[j][1];
      if (a[0] < xmin) xmin = a[0];
      if (a[0] > xmax) xmax = a[0];
      if (b[0] < xmin) xmin = b[0];
      if (b[0] > xmax) xmax = b[0];
      if (a[1] < ymin) ymin = a[1];
      if (a[1] > ymax) ymax = a[1];
      if (b[1] < ymin) ymin = b[1];
      if (b[1] > ymax) ymax = b[1];
    }
    chunks.push({start: i, end: end, xmin: xmin, ymin: ymin, xmax: xmax, ymax: ymax});
  }
  return {segments: segments, chunks: chunks};
}

function getLocalBufferDistance(p, distance, spherical) {
  return spherical ? distance / Math.cos(Math.atan(Math.sinh(p[1] / R))) : distance;
}

function projectBufferPoint(x, y, spherical) {
  return spherical ? [x * D2R * R, Math.log(Math.tan(Math.PI / 4 + y * D2R / 2)) * R] :
    [x, y];
}

function unprojectBufferPoint(x, y, spherical) {
  return spherical ? [x / (D2R * R), (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) / (D2R)] :
    [x, y];
}

// Accepts either an indexed source ({segments, chunks}, from getSourceSegments)
// or a plain array of [a, b] segments (small ad-hoc lists, e.g. cap regions).
function getPointToSegmentsDistance(p, src) {
  if (src.chunks) return getPointToIndexedSegmentsDistance(p, src);
  var minSq = Infinity;
  var distSq;
  for (var i = 0; i < src.length; i++) {
    distSq = getPointToSegmentDistanceSq(p, src[i][0], src[i][1]);
    if (distSq < minSq) minSq = distSq;
  }
  return Math.sqrt(minSq);
}

// Same result as scanning every segment, but with a bounding-box prefilter.
// A chunk's box distance is a lower bound on the distance to any of its
// segments, so a chunk whose box is farther than the closest segment found so
// far cannot contain a closer one and is skipped. We first scan the chunk with
// the nearest box to seed a tight bound (so the prune is effective regardless
// of where along the path the point lies), then prune the rest. No per-query
// allocation or sorting.
function getPointToIndexedSegmentsDistance(p, src) {
  var chunks = src.chunks, segments = src.segments;
  var px = p[0], py = p[1];
  var n = chunks.length;
  var bestSq = Infinity;
  var nearIdx = -1, nearBoxSq = Infinity, boxSq;
  for (var c = 0; c < n; c++) {
    boxSq = segmentChunkBoxDistSq(px, py, chunks[c]);
    if (boxSq < nearBoxSq) { nearBoxSq = boxSq; nearIdx = c; }
  }
  if (nearIdx >= 0) bestSq = scanSegmentChunk(px, py, segments, chunks[nearIdx], bestSq);
  for (var k = 0; k < n; k++) {
    if (k === nearIdx) continue;
    if (segmentChunkBoxDistSq(px, py, chunks[k]) >= bestSq) continue;
    bestSq = scanSegmentChunk(px, py, segments, chunks[k], bestSq);
  }
  return Math.sqrt(bestSq);
}

function scanSegmentChunk(px, py, segments, chunk, bestSq) {
  for (var i = chunk.start; i < chunk.end; i++) {
    var distSq = getPointToSegmentDistanceSq2(px, py, segments[i][0], segments[i][1]);
    if (distSq < bestSq) bestSq = distSq;
  }
  return bestSq;
}

// Min squared distance from point (px, py) to a chunk's bounding box; 0 inside.
function segmentChunkBoxDistSq(px, py, chunk) {
  var dx = px < chunk.xmin ? chunk.xmin - px : (px > chunk.xmax ? px - chunk.xmax : 0);
  var dy = py < chunk.ymin ? chunk.ymin - py : (py > chunk.ymax ? py - chunk.ymax : 0);
  return dx * dx + dy * dy;
}

function getPointToSegmentDistanceSq2(px, py, a, b) {
  var dx = b[0] - a[0];
  var dy = b[1] - a[1];
  var qx = px - a[0];
  var qy = py - a[1];
  var den = dx * dx + dy * dy;
  var t = den ? (qx * dx + qy * dy) / den : 0;
  var ex, ey;
  if (t < 0) t = 0;
  if (t > 1) t = 1;
  ex = qx - t * dx;
  ey = qy - t * dy;
  return ex * ex + ey * ey;
}

function getPointToSegmentDistanceSq(p, a, b) {
  var dx = b[0] - a[0];
  var dy = b[1] - a[1];
  var qx = p[0] - a[0];
  var qy = p[1] - a[1];
  var den = dx * dx + dy * dy;
  var t = den ? (qx * dx + qy * dy) / den : 0;
  var ex, ey;
  if (t < 0) t = 0;
  if (t > 1) t = 1;
  ex = qx - t * dx;
  ey = qy - t * dy;
  return ex * ex + ey * ey;
}

export function makeShapeBufferGeoJSON(lyr, dataset, opts) {
  var distanceFn = getBufferDistanceFunction(lyr, dataset, opts);
  var makerOpts = Object.assign({geometry_type: lyr.geometry_type}, opts);
  var makeShapeBuffer = getPolylineBufferMaker(dataset, makerOpts);
  var arr = [];
  lyr.shapes.forEach(function(shape, i) {
    var distance = distanceFn(i);
    var retn;
    if (!distance || !shape) return;
    // retn might be an array of features or a single feature
    retn = makeShapeBuffer(shape, distance);
    if (Array.isArray(retn)) {
      arr.push.apply(arr, retn);
    } else if (retn) {
      arr.push(retn);
    }
  });
  return getBufferGeoJSON(arr);
}

function getBufferGeoJSON(arr) {
  var geojsonType = arr?.[0].type;
  // TODO: make sure that importer supports null geometries (not standard GeoJSON);
  return geojsonType == 'Feature' ? {
    type: 'FeatureCollection',
    features: arr
  } : {
    type: 'GeometryCollection',
    geometries: arr
  };
}

// Convert buffer geometry that extends past the antimeridian to the standard
// longitude range.
// Returns true if any polygons may have been divided. The parts of a divided
// polygon can overlap other parts of the same shape.
export function splitAntimeridianBufferDataset(dataset) {
  var lyr = dataset.layers[0];
  var bounds;
  if (!lyr || lyr.geometry_type != 'polygon' || !dataset.arcs) return false;
  bounds = getLayerBounds(lyr, dataset.arcs);
  if (bounds.xmin >= -180 && bounds.xmax <= 180) return false;
  var editor = new DatasetEditor(dataset);
  dataset.layers.forEach(function(lyr2) {
    if (lyr2.geometry_type == 'polygon') {
      lyr2.shapes = lyr2.shapes.map(function(shape) {
        return groupCrossingRings(shape, dataset.arcs);
      });
      editor.editLayer(lyr2, getAntimeridianRingSplitter());
    } else if (lyr2.geometry_type == 'point') {
      editor.editLayer(lyr2, wrapPointCoords);
    } else {
      editor.editLayer(lyr2, function(coords) { return coords; });
    }
  });
  editor.done();
  return true;
}

// Sort the rings of a shape so that holes come after the ring that contains them
function groupCrossingRings(shape, arcs) {
  if (!shape || shape.length < 2) return shape;
  return groupPolygonRings(exportPathData(shape, arcs, 'polygon').pathData, arcs)
    .reduce(function(memo, group) {
      group.forEach(function(path) { memo.push(path.ids); });
      return memo;
    }, []);
}

// Returns a DatasetEditor callback.
// A ring and its holes have to be divided together: a hole that crosses the
// antimeridian doesn't make sense as a separate polygon.
function getAntimeridianRingSplitter() {
  var group = [];
  return function(ring, i, shape) {
    var isHole = getPlanarPathArea2(ring) < 0;
    var retn = [];
    if (i === 0) group = [];
    if (group.length > 0 && !isHole) {
      retn = splitRingGroup(group);
      group = [];
    }
    group.push(wrapRingLongitudes(ring));
    if (i == shape.length - 1) {
      retn = retn.concat(splitRingGroup(group));
    }
    return retn;
  };
}

function splitRingGroup(rings) {
  return rings.some(function(ring) { return countCrosses(ring) > 0; }) ?
    removePolygonCrosses(rings) : rings;
}

function wrapPointCoords(p) {
  return [wrapLongitude(p[0]), p[1]];
}

function wrapRingLongitudes(ring) {
  return ring.map(function(p) {
    return [wrapLongitude(p[0]), p[1]];
  });
}

function wrapLongitude(lng) {
  while (lng < -180) lng += 360;
  while (lng > 180) lng -= 360;
  return lng;
}
