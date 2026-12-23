import { utils, geom, internal, error } from './gui-core';

// How far from a line, in pixels, the pointer hits it (less when zoomed out
// beyond the full extent)
export var POLYLINE_HIT_DISTANCE = 15;

// featureFilter: optional test function, accepts feature id
//
export function getShapeHitTest(layer, ext, interactionMode, featureFilter) {
  var geoType = layer.gui.displayLayer.geometry_type;
  var test;
  if (geoType == 'point' && layer.gui.style.type == 'styled' && !layer.gui.style.dotSize) {
    test = getGraduatedCircleTest(getRadiusFunction(layer.gui.style));
  } else if (geoType == 'point') {
    test = pointTest;
  } else if (interactionMode == 'edit_polygons') {
    // drawing: only the outline, so that a path can be started inside a
    // polygon, where a click would otherwise select it
    test = polygonOutlineTest;
  } else if (interactionMode == 'reshape_polygons') {
    test = polygonVertexTest;
  } else if (
      interactionMode == 'vertices' ||
      interactionMode == 'edit_lines' ||
      interactionMode == 'reshape_lines' ||
      interactionMode == 'snip_lines') {
    test = vertexTest;
  } else if (geoType == 'polyline') {
    test = polylineTest;
  } else if (geoType == 'polygon') {
    test = polygonTest;
  } else {
    error("Unexpected geometry type:", geoType);
  }
  return test;

  // Convert pixel distance to distance in coordinate units.
  function getHitBuffer(pix) {
    return pix / ext.getTransform().mx;
  }

  // reduce hit threshold when zoomed out
  function getZoomAdjustedHitBuffer(pix, minPix) {
    var scale = ext.scale();
    if (scale < 1) {
      pix *= scale;
    }
    if (minPix > 0 && pix < minPix) pix = minPix;
    return getHitBuffer(pix);
  }

  function polygonTest(x, y) {
    var maxDist = getZoomAdjustedHitBuffer(10, 1),
        cands = findHitCandidates(x, y, maxDist),
        hits = [],
        cand, hitId;
    for (var i=0; i<cands.length; i++) {
      cand = cands[i];
      if (geom.testPointInPolygon(x, y, cand.shape, layer.gui.displayArcs)) {
        hits.push(cand);
      }
    }
    if (cands.length > 0 && hits.length === 0) {
      // secondary detection: proximity, if not inside a polygon
      sortByDistance(x, y, cands, layer.gui.displayArcs);
      hits = pickNearestCandidates(cands, 0, maxDist);
    }
    return {
      ids: utils.pluck(hits, 'id')
    };
  }

  function polygonVertexTest(x, y) {
    var a = polygonTest(x, y);
    var b = polylineTest(x, y, 5);
    return {
      ids: utils.uniq(b.ids.concat(a.ids))
    };
  }

  function polygonOutlineTest(x, y) {
    return polylineTest(x, y, 5);
  }

  function vertexTest(x, y) {
    return polylineTest(x, y, 0);
  }

  function polylineTest(x, y, bufArg) {
    var maxDist = getZoomAdjustedHitBuffer(POLYLINE_HIT_DISTANCE, 2),
        bufPix = bufArg >= 0 ? bufArg : 0.05, // tiny threshold for hitting almost-identical lines
        bufDist = getZoomAdjustedHitBuffer(bufPix),
        cands = findHitCandidates(x, y, maxDist);
    sortByDistance(x, y, cands, layer.gui.displayArcs);
    cands = pickNearestCandidates(cands, bufDist, maxDist);
    return {
      ids: utils.pluck(cands, 'id')
    };
  }

  function pickNearestCandidates(sorted, bufDist, maxDist) {
    var hits = [],
        cand, minDist;
    for (var i=0; i<sorted.length; i++) {
      cand = sorted[i];
      if (cand.dist < maxDist !== true) {
        break;
      } else if (i === 0) {
        minDist = cand.dist;
      } else if (cand.dist - minDist > bufDist) {
        break;
      }
      hits.push(cand);
    }
    return hits;
  }

  function sortByDistance(x, y, cands, arcs) {
    var cand;
    for (var i=0; i<cands.length; i++) {
      cand = cands[i];
      cand.info = geom.getPointToShapeInfo(x, y, cands[i].shape, arcs);
      cand.dist = cand.info.distance;
    }
    utils.sortOn(cands, 'dist');
  }

  function pointTest(x, y) {
    var bullseyeDist = 2, // hit all points w/in 2 px
        // use small threshold when adding points; the symbol tool places
        // symbols close together, and hits larger ones on their painted area
        // (see gui-svg-hit.mjs)
        hitThreshold = interactionMode == 'edit_points' ? 12 :
          interactionMode == 'symbols' ? 8 : 25,
        toPx = ext.getTransform().mx,
        skip = getPathLabelKnotTest(),
        hits = [];

    // inlining forEachPoint() does not not appreciably speed this up
    internal.forEachPoint(layer.gui.displayLayer.shapes, function(p, id) {
      var dist;
      if (skip && skip(id)) return;
      dist = geom.distance2D(x, y, p[0], p[1]) * toPx;
      if (dist > hitThreshold) return;
      if (dist < hitThreshold && hitThreshold > bullseyeDist) {
        hits = [];
        hitThreshold = Math.max(bullseyeDist, dist);
      }
      hits.push(id);
    });
    // TODO: add info on what part of a shape gets hit?
    return {
      ids: utils.uniq(hits) // multipoint features can register multiple hits
    };
  }

  // Which features' points are not hit targets, or null if all of them are.
  //
  // The knots of a path-aligned label are construction points, not the thing
  // the user is pointing at: they sit off the glyphs, often nowhere near them,
  // so proximity to a knot reads as a hit on empty map. The label is reached by
  // hovering the text it draws, which the SVG hit test resolves to the same
  // feature (see gui-svg-hit.mjs).
  //
  // A label with no text is the exception, and has to be: it draws nothing to
  // hover, so without its knots there would be no way to reach it at all.
  //
  // Returns null for any layer that has no labels, which keeps the per-point
  // work out of the hot loop for ordinary point layers.
  function getPathLabelKnotTest() {
    var lyr = layer.gui.displayLayer;
    var records = lyr.data ? lyr.data.getRecords() : null;
    var svg = internal.svg;
    if (!records || !internal.layerHasLabels(lyr)) return null;
    return function(id) {
      var rec = records[id];
      return !!rec && svg.featureHasLabel(rec) &&
        svg.shapeIsPathLabel(lyr.shapes[id], rec);
    };
  }

  // An icon has no radius on the canvas, which draws the layer's circles
  // only; it is hit within the circle that covers it.
  function getRadiusFunction(style) {
    var o = {};
    var records = layer.gui.displayLayer.data ? layer.gui.displayLayer.data.getRecords() : null;
    var iconRadius = function(i) {
      var rec = records && records[i];
      return rec && rec.icon ? internal.svg.getIconBoundingRadius(rec) : 0;
    };
    if (style.styler) {
      return function(i) {
        o.radius = 0;
        style.styler(o, i);
        return o.radius || iconRadius(i);
      };
    }
    return function(i) {return style.radius || iconRadius(i);};
  }

  function getGraduatedCircleTest(radius) {
    return function(x, y) {
      var hits = [],
          margin = getHitBuffer(12),
          limit = getHitBuffer(50), // short-circuit hit test beyond this threshold
          data = layer.gui.displayLayer.data,
          records = data ? data.getRecords() : null,
          directHit = false,
          hitRadius = 0,
          hitDist;
      internal.forEachPoint(layer.gui.displayLayer.shapes, function(p, id) {
        var distSq = geom.distanceSq(x, y, p[0], p[1]);
        var isHit = false;
        var isOver, isNear, r, d, rpix;
        // (read from the record, which is faster than running the styler)
        if (distSq > limit * limit && !isInsideCircle(distSq, records && records[id])) return;
        rpix = radius(id);
        r = getHitBuffer(rpix + 1); // increase effective radius to make small bubbles easier to hit in clusters
        d = Math.sqrt(distSq) - r; // pointer distance from edge of circle (negative = inside)
        isOver = d < 0;
        isNear = d < margin;
        if (!isNear || rpix > 0 === false) {
          isHit = false;
        } else if (hits.length === 0) {
          isHit = isNear;
        } else if (!directHit && isOver) {
          isHit = true;
        } else if (directHit && isOver) {
          isHit = r == hitRadius ? d <= hitDist : r < hitRadius; // smallest bubble wins if multiple direct hits
        } else if (!directHit && !isOver) {
          // closest to bubble edge wins
          isHit = hitDist == d ? r <= hitRadius : d < hitDist; // closest bubble wins if multiple indirect hits
        }
        if (isHit) {
          if (hits.length > 0 && (r != hitRadius || d != hitDist)) {
            hits = [];
          }
          hitRadius = r;
          hitDist = d;
          directHit = isOver;
          hits.push(id);
        }
      });
      return {
        ids: utils.uniq(hits)
      };
    };
  }

  // for circles that are larger than the threshold of the hit test
  function isInsideCircle(distSq, rec) {
    var r = rec && rec.r > 0 ? getHitBuffer(rec.r) : 0;
    return distSq < r * r;
  }

  // Returns array of shape ids for shapes that pass a buffered bounding-box test
  function findHitCandidates(x, y, dist) {
    var arcs = layer.gui.displayArcs,
        index = {},
        cands = [],
        bbox = [];
    layer.gui.displayLayer.shapes.forEach(function(shp, shpId) {
      var cand;
      if (featureFilter && !featureFilter(shpId)) {
        return;
      }
      for (var i = 0, n = shp && shp.length; i < n; i++) {
        arcs.getSimpleShapeBbox(shp[i], bbox);
        if (x + dist < bbox[0] || x - dist > bbox[2] ||
          y + dist < bbox[1] || y - dist > bbox[3]) {
          continue; // bbox non-intersection
        }
        cand = index[shpId];
        if (!cand) {
          cand = index[shpId] = {shape: [], id: shpId, dist: 0};
          cands.push(cand);
        }
        cand.shape.push(shp[i]);
      }
    });
    return cands;
  }
}
