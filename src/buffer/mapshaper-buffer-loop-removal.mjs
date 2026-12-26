import { quicksortIds } from '../paths/mapshaper-snapping';

// Removes small self-overlap "fold-back" loops from a constructed two-sided
// buffer outline ring before it is handed to the dissolve.
//
// When a line is buffered by a radius larger than the local radius of curvature
// of the path, the offset on the concave side of a shallow undulation crosses
// itself, leaving a small loop. These loops are pure self-overlap: the region
// they enclose is already inside the buffer, so the dissolve fills them and the
// final boundary runs straight through the crossing point. Collapsing each loop
// to its crossing point up front removes segments and self-intersections the
// dissolve would otherwise have to process, with no change to the dissolved
// area beyond the buffer's own error tolerance.
//
// The hard part is telling a pure self-overlap (safe to collapse) from a
// genuine buffer hole (a winding-0 pocket the dissolve must keep open). Pocket
// orientation looks tempting but is NOT a reliable signal: a real hole can wind
// either with or against the outer boundary depending on how the outline
// threads through the crossing, and overlaps occur in both orientations too.
// The segment gap is no help either -- a coarse self-crossing line can form a
// real hole spanning only a handful of segments.
//
// The reliable signal is on the *source path*. A hole exists only where the
// path winds far enough to enclose a region the offset cannot cover (a large
// cumulative turn between the two crossing offsets); a mere overshoot of a
// shallow concavity spans a small turn. So a crossing is collapsed only when
// the source span feeding it turns by less than `maxTurn` degrees, regardless
// of pocket orientation; otherwise it is left for the dissolve.

// Look-ahead window: how many ring segments ahead to test for a crossing. The
// turn gate (not the window) is the safety criterion in removeBufferRingLoops;
// in the dip+coverage iterative path it only bounds cost (O(n * window)).
export var BUFFER_LOOP_WINDOW = 30;

// Max source-path turn (degrees) a collapsible loop may span. Below this the
// path is too straight to have enclosed an uncovered region, so the crossing is
// a covered overshoot; above it the loop may be a real buffer hole and is left
// for the dissolve.
export var BUFFER_LOOP_MAX_TURN = 150;

// Dip-tag iterative remover: a candidate collapse is allowed only if the region
// it drops stays covered by the rest of the outline (collapseKeepsAreaCovered).
// That per-collapse winding sweep is O(spanLen * ringLen), so it is skipped when
// the dropped loop's own area is below this threshold -- such a loop cannot
// create a clip larger than the threshold, so nothing "big" is missed. In ring
// units (m^2 for planar; web-Mercator m^2 for lat/lng, whose scale factor >= 1
// keeps this an upper bound on the real area, so latitude never hides a big clip).
export var BUFFER_LOOP_CHECK_MIN_AREA = 3e4;

// The limit above is an absolute area, so it is only small relative to large
// buffers (3e4 m^2 is larger than a 90m buffer disk, and would let a collapse
// remove an entire end cap). The limit is also capped at this fraction of dist^2.
export var BUFFER_LOOP_CLIP_AREA_FRAC = 5e-4;

// Hole-fill guard (dip+coverage path). A collapse is also refused if it would
// swallow a winding-0 region (a real buffer hole or an open outer-wall notch)
// larger than this fraction of the buffer disk (pi*dist^2, passed as fillFloor =
// dist^2 * this). A genuine hole is a fixed fraction of the disk (the line wound
// far enough to leave a region the radius can't reach), while a self-overlap fold
// only pinches off a sliver orders of magnitude smaller relative to the radius --
// so a disk-relative floor separates them with a wide margin where an absolute
// area threshold does not (a 10km fold sliver and a 650m real hole have similar
// absolute areas). Leans low (toward preserving holes): a false veto only leaves
// a self-overlap for the dissolve, while a false pass deletes a real hole.
export var BUFFER_LOOP_FILL_AREA_FRAC = 5e-4;

// ring: closed ring (first point repeated as last) of [x, y] points.
// srcPos (optional): source-vertex position parallel to ring; NaN for points
//   (caps) with no single source segment.
// turnPrefix (optional): cumulative absolute source turn indexed by vertex.
// When srcPos+turnPrefix are supplied the source-turn gate is applied to every
// pocket; without them every self-crossing pocket within the window is
// collapsed (used in unit tests).
export function removeBufferRingLoops(ring, maxGap, srcPos, turnPrefix, maxTurn) {
  if (!ring || ring.length < 6) return ring;
  if (!(maxGap >= 2)) maxGap = BUFFER_LOOP_WINDOW;
  if (maxTurn === undefined) maxTurn = BUFFER_LOOP_MAX_TURN;
  var gated = !!(srcPos && turnPrefix);
  var n = ring.length - 1; // distinct points (the last repeats the first)
  // Compact retained points into `out` instead of splicing collapsed spans out
  // of one array. A collapse drops a span by advancing `nextRingIndex`, so the
  // ring tail is never shifted.
  var out = [ring[0]];
  var outPos = gated ? [srcPos[0]] : null;
  var segmentEnd = ring[1];
  var segmentEndPos = gated ? srcPos[1] : 0;
  var nextRingIndex = 2; // first ring vertex after segmentEnd

  while (true) {
    var anchor = out[out.length - 1];
    var anchorPos = gated ? outPos[outPos.length - 1] : 0;
    var ax = anchor[0], ay = anchor[1];
    var bx = segmentEnd[0], by = segmentEnd[1];
    var lastScanIndex = Math.min(nextRingIndex + maxGap - 2, n - 2);
    var crossing = null;
    var crossingEndIndex = 0;

    for (var scanIndex = nextRingIndex; scanIndex <= lastScanIndex; scanIndex++) {
      var c = ring[scanIndex], d = ring[scanIndex + 1];
      var hit = segHit(ax, ay, bx, by, c[0], c[1], d[0], d[1]);
      if (!hit) continue;
      // Collapse only covered overshoots (small source turn). A larger source
      // turn means the span may enclose a real buffer hole, which must be left
      // for the dissolve -- whatever the pocket's winding orientation.
      var spanTurn = gated ? getSpanTurn(anchorPos, segmentEndPos, srcPos,
        nextRingIndex, scanIndex + 1, turnPrefix) : null;
      if (gated && spanTurn >= maxTurn) {
        continue;
      }
      crossing = hit;
      crossingEndIndex = scanIndex + 1;
      break;
    }

    if (crossing) {
      // Replace the collapsed span with the crossing. Keep the same anchor and
      // rescan because the new segment may cross another nearby segment.
      segmentEnd = crossing;
      if (gated) segmentEndPos = anchorPos;
      nextRingIndex = crossingEndIndex;
      continue;
    }

    out.push(segmentEnd); // safe: anchor -> segmentEnd found no collapsible loop
    if (gated) outPos.push(segmentEndPos);
    if (nextRingIndex > n - 1) break; // no vertex left to become segmentEnd
    segmentEnd = ring[nextRingIndex];
    if (gated) segmentEndPos = srcPos[nextRingIndex];
    nextRingIndex++;
  }
  if (out.length < 4) return ring; // collapsed away; keep original
  out.push(out[0].concat());
  return out;
}

// Signed area (x2) of the sub-loop X -> segmentEnd -> ring[lo..hi] -> X.
function loopAreaSign(xx, xy, segEndX, segEndY, ring, lo, hi) {
  var s = (xx * segEndY - segEndX * xy);
  var px = segEndX, py = segEndY;
  for (var k = lo; k <= hi; k++) {
    var q = ring[k];
    s += px * q[1] - q[0] * py;
    px = q[0]; py = q[1];
  }
  s += px * xy - xx * py;
  return s; // >0 CCW, <0 CW
}
function ringSignedArea(ring) {
  var s = 0;
  for (var i = 0; i < ring.length - 1; i++) {
    s += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return s;
}

// Absolute source turn spanned by a crossing candidate. The span covers the
// anchor position `apos`, its successor `bpos`, and ring positions srcPos[lo..hi].
// A pocket touching a cap (NaN position) is never treated as a covered overshoot.
function getSpanTurn(apos, bpos, srcPos, lo, hi, turnPrefix) {
  if (apos !== apos || bpos !== bpos) return Infinity; // NaN cap
  var posLo = apos < bpos ? apos : bpos;
  var posHi = apos > bpos ? apos : bpos;
  for (var k = lo; k <= hi; k++) {
    var p = srcPos[k];
    if (p !== p) return Infinity; // NaN
    if (p < posLo) posLo = p;
    if (p > posHi) posHi = p;
  }
  return turnPrefix[posHi] - turnPrefix[posLo];
}

// Multi-pass collapse. Iterating lets the collapse of tight inner overshoot
// loops shorten the spans of the loops that wrap them, so a wrapper whose span
// was too long (or too-large-turn, on the gated paths) on one pass can become
// collapsible on the next -- the multi-pass "peel simple interior loops first"
// idea. With dipTags supplied (clean-outline rings; the tags act as a flag,
// see below) each candidate is decided by the exact coverage check plus the
// opposite-wound hole guard; otherwise the source-turn or geometric turn gate
// applies (maxTurn; caps' 180-degree arcs exceed it and are never collapsed).
// @fillFloor (coverage path): max winding-0 area a collapse may swallow; a
// collapse filling a larger hole/notch is refused (see BUFFER_LOOP_FILL_AREA_FRAC).
// Callers pass dist^2 * BUFFER_LOOP_FILL_AREA_FRAC; defaults to the uncovered
// floor when omitted (unit tests without a buffer distance).
export function removeBufferRingLoopsIterative(ring, maxGap, srcPos, turnPrefix, maxTurn, dipTags, maxPasses, fillFloor) {
  if (!ring || ring.length < 6) return ring;
  if (!(maxGap >= 2)) maxGap = BUFFER_LOOP_WINDOW;
  if (maxTurn === undefined) maxTurn = BUFFER_LOOP_MAX_TURN;
  if (!(maxPasses >= 1)) maxPasses = 12;
  if (!(fillFloor >= 0)) fillFloor = BUFFER_LOOP_CHECK_MIN_AREA;
  var clipFloor = Math.min(BUFFER_LOOP_CHECK_MIN_AREA,
    fillFloor / BUFFER_LOOP_FILL_AREA_FRAC * BUFFER_LOOP_CLIP_AREA_FRAC);
  var gated = !!(srcPos && turnPrefix);
  // dipTags acts purely as a flag here: a ring built by the clean-outline
  // construction opts into the coverage-checked path. The per-vertex tag
  // values are not consulted (the tag-excluded turn gate was removed in favor
  // of the exact coverage check), so the tags are not threaded through passes.
  var coverage = !gated && !!dipTags;
  // Neighborhood clip budget, shared by all passes over this ring: each
  // accepted collapse's uncovered (clipped) area accumulates in a coarse
  // grid, and an accept that would push any touched cell past the per-collapse
  // floor is refused instead. Individually sub-floor clips are the design's
  // tolerance, but several of them can land in the SAME neighborhood (dense
  // fold clusters -- routine with coarse bridge geometry, theoretically
  // possible with overlapping same-pass collapses) and compound into a
  // floor-scale dent; the budget bounds the damage per neighborhood to the
  // same floor that bounds it per collapse.
  // Cell size scales with the buffer radius (recovered from the disk-relative
  // fillFloor) so a neighborhood is radius-scale at any latitude/units; clip
  // attribution is O(1) per accept (center cell), so a dent straddling a cell
  // edge is bounded by 2x the floor rather than 1x.
  var budgetCell = Math.sqrt(fillFloor / BUFFER_LOOP_FILL_AREA_FRAC) || 1;
  var clipBudget = coverage ? {map: new Map(), cell: budgetCell, floor: clipFloor} : null;
  var work = ring, workPos = gated ? srcPos : null;
  for (var pass = 0; pass < maxPasses; pass++) {
    var res = collapseRingLoopsPass(work, maxGap, workPos, turnPrefix, maxTurn,
      coverage, fillFloor, clipBudget);
    if (res.ring.length === work.length) return res.ring; // stable
    work = res.ring; workPos = res.srcPos;
  }
  return work;
}

// One greedy forward-collapse pass (mirrors removeBufferRingLoops' compaction).
// The span gate is, in order of preference:
//   - the reliable source-path turn (getSpanTurn) when srcPos+turnPrefix given;
//   - else the exact coverage check when `coverage` is set (clean-outline rings);
//   - else the ring's cumulative turn with a geometric cusp threshold.
// Returns {ring, srcPos} so the caller can iterate.
function collapseRingLoopsPass(ring, maxGap, srcPos, turnPrefix, maxTurn, coverage, fillFloor, clipBudget) {
  var gated = !!(srcPos && turnPrefix);
  var n = ring.length - 1;
  // The coverage path defers entirely to the exact coverage check, so it needs
  // neither a turn gate nor a cumulative-turn prefix; the other two paths
  // (source-turn, geometric) have no coverage check and keep the turn gate.
  var ringTurn = (!gated && !coverage) ? ringAbsTurnPrefix(ring) : null;
  // The edge index and the parent orientation are built lazily, on the
  // first candidate that survives to the coverage check: most rings (and most
  // passes) never get that far, and both are O(ring length) to compute.
  var covIndex = null;
  var parentCCW = false, parentKnown = false;
  var out = [ring[0]];
  var outPos = gated ? [srcPos[0]] : null;
  var segmentEnd = ring[1];
  var segmentEndPos = gated ? srcPos[1] : 0;
  var nextRingIndex = 2;
  while (true) {
    var anchor = out[out.length - 1];
    var anchorPos = gated ? outPos[outPos.length - 1] : 0;
    var ax = anchor[0], ay = anchor[1], bx = segmentEnd[0], by = segmentEnd[1];
    var lastScanIndex = Math.min(nextRingIndex + maxGap - 2, n - 2);
    var crossing = null, crossingEndIndex = 0;
    for (var s = nextRingIndex; s <= lastScanIndex; s++) {
      var c = ring[s], d = ring[s + 1];
      var hit = segHit(ax, ay, bx, by, c[0], c[1], d[0], d[1]);
      if (!hit) continue;
      if (coverage) {
        // Opposite-wound hole protection. The coverage check only guards against
        // UNCOVERING area, so it cannot catch a collapse that FILLS a real
        // winding-0 hole (filling adds coverage), and its area pre-filter treats
        // any sub-floor loop as safe to drop. A dropped sub-loop wound OPPOSITE
        // to the parent ring bounds such a hole, so refuse the collapse outright
        // -- this keeps real holes (annulus interiors, self-crossing-line
        // pockets) the coverage check alone misses, at the cost of only an
        // O(span) signed-area test on the crossings the collapse actually
        // evaluates. A same-wound overshoot fold that happens to WRAP a hole is
        // caught instead by the fill guard in the coverage check.
        if (!parentKnown) {
          parentCCW = ringSignedArea(ring) >= 0;
          parentKnown = true;
        }
        if ((loopAreaSign(hit[0], hit[1], bx, by, ring, nextRingIndex, s) >= 0) !== parentCCW) {
          continue;
        }
        // No turn gate on the coverage path: the exact coverage check is the
        // arbiter. It measures how much of the dropped region would become
        // uncovered and refuses collapses that would clip a significant lobe
        // (see docs/development/buffer-line-notes.md), catching real lobes and
        // end caps that a cheap turn/area/winding signal cannot separate from
        // safe folds. The turn gate was both leaving valid interior loops
        // uncollapsed (tight hairpins whose source turn exceeds the cap) and
        // slowing the pipeline by deferring their removal to the dissolve.
        if (!covIndex) covIndex = buildRingIndex(ring, n);
        if (!collapseKeepsAreaCovered(ring, n, hit, segmentEnd, nextRingIndex, s, covIndex, fillFloor, clipBudget)) {
          continue; // dropping this loop would uncover or fill real area -- leave it
        }
      } else {
        // Source-turn / geometric paths: no coverage check, so gate on cumulative
        // turn (caps and large real bends exceed maxTurn and are never collapsed).
        var spanTurn = gated ?
          getSpanTurn(anchorPos, segmentEndPos, srcPos, nextRingIndex, s + 1, turnPrefix) :
          (ringTurn[s] - ringTurn[nextRingIndex - 1]);
        if (spanTurn >= maxTurn) continue;
      }
      crossing = hit;
      crossingEndIndex = s + 1;
      break;
    }
    if (crossing) {
      segmentEnd = crossing;
      if (gated) segmentEndPos = anchorPos;
      nextRingIndex = crossingEndIndex;
      continue;
    }
    out.push(segmentEnd);
    if (gated) outPos.push(segmentEndPos);
    if (nextRingIndex > n - 1) break;
    segmentEnd = ring[nextRingIndex];
    if (gated) segmentEndPos = srcPos[nextRingIndex];
    nextRingIndex++;
  }
  if (out.length < 4) return {ring: ring, srcPos: srcPos}; // collapsed away; keep original
  out.push(out[0].concat());
  if (gated) outPos.push(outPos[0]);
  return {ring: out, srcPos: gated ? outPos : null};
}

// Cumulative absolute turn (degrees) indexed by ring vertex, EXCLUDING fold
// cusps. prefix[k] = sum of |turn| at ring vertices 1..k-1, skipping the
// near-180-degree cusps where the offset doubles back on itself (an artifact of
// the self-crossing offset, with no corresponding source bend). A normal offset
// join's turn equals its source bend angle, so the remaining sum reconstructs
// the source stretch's cumulative turn -- the loop-removal signal -- without
// source provenance. Only the provenance-free geometric path uses this (the
// clean-outline rings use the exact coverage check instead); the purely
// geometric cusp threshold can over-collapse real sharp bends (e.g. a fjord
// mouth), which is one reason the coverage check replaced it as the default.
var CUSP_TURN = 135;
function ringAbsTurnPrefix(ring) {
  var n = ring.length - 1;
  var prefix = new Float64Array(n + 1);
  var RAD = 180 / Math.PI;
  for (var k = 1; k < n; k++) {
    var a = ring[k - 1], b = ring[k], c = ring[k + 1];
    var e1x = b[0] - a[0], e1y = b[1] - a[1];
    var e2x = c[0] - b[0], e2y = c[1] - b[1];
    var cross = e1x * e2y - e1y * e2x;
    var dot = e1x * e2x + e1y * e2y;
    var ang = Math.abs(Math.atan2(cross, dot)) * RAD;
    prefix[k] = prefix[k - 1] + (ang > CUSP_TURN ? 0 : ang);
  }
  prefix[n] = prefix[n - 1];
  return prefix;
}

// Fast strict-interior segment crossing; returns [x, y] or null. Buffer join
// vertices are approximation geometry, so the float test is adequate here (a
// robust BigInt confirmation was measured to change nothing, since any residual
// imprecision is resolved by the dissolve downstream).
function segHit(ax, ay, bx, by, cx, cy, dx, dy) {
  if (ax < cx && ax < dx && bx < cx && bx < dx ||
      ax > cx && ax > dx && bx > cx && bx > dx ||
      ay < cy && ay < dy && by < cy && by < dy ||
      ay > cy && ay > dy && by > cy && by > dy) return null;
  var abx = bx - ax, aby = by - ay, cdx = dx - cx, cdy = dy - cy;
  var den = abx * cdy - aby * cdx;
  if (den === 0) return null;
  var acx = cx - ax, acy = cy - ay;
  var t = (acx * cdy - acy * cdx) / den;
  var u = (acx * aby - acy * abx) / den;
  if (t <= 1e-9 || t >= 1 - 1e-9 || u <= 1e-9 || u >= 1 - 1e-9) return null;
  return [ax + t * abx, ay + t * aby];
}

// Exact per-collapse coverage test. A collapse drops the loop
// L = [X, b, ring[nextRingIndex..s], X] and replaces anchor->b..c->d with
// anchor->X->d; it is area-neutral iff the dropped region stays covered by the
// rest of the outline. The dropped span is mostly reversed-arc "dip" folds
// (double-covered self-overlap, safe to drop), but it may also swallow a genuine
// offset lobe (single-covered real boundary). We measure exactly how much of the
// dropped region would become UNCOVERED and refuse the collapse when that exceeds
// a "big clip" threshold; small residual clips are left for the dissolve.
//
// Coverage is decided by winding against the stable pass-input ring (not the
// mid-pass output), so it is independent of collapse order: a point in the loop
// is still covered afterward iff windingFullRing(point) - windingLoop(point) != 0.
// For a two-sided line outline the main body always covers the buffer interior,
// so a fold has |winding| >= 2 (body + fold) and survives losing one layer, while
// real boundary has |winding| == 1 and drops to 0. The uncovered area is
// integrated with a horizontal scanline (below) rather than point-sampled, so an
// interior uncovered pocket cannot be missed.
//
// An area pre-filter keeps this off the hot path: a loop whose own area is below
// the threshold cannot produce a clip above it, so only large loops are swept.
// The threshold is in ring units; under web Mercator the scale factor is >= 1
// everywhere, so it is an upper bound on the real m^2 area and no genuinely large
// clip is skipped regardless of latitude.
function collapseKeepsAreaCovered(ring, n, X, b, nextRingIndex, s, index, fillFloor, clipBudget) {
  // Area pre-filter keeps the scanline off the hot path: a loop can neither clip
  // nor fill more than its own (absolute winding) area, so it is safe to skip
  // whenever the loop is below BOTH thresholds; collapseUncoveredArea guards the
  // self-crossing case where the net shoelace under-reports that area. (Filling
  // a winding-0 region never reaches the uncovered floor, so the fill floor must
  // join the skip test -- otherwise small folds that could fill a small hole
  // would be skipped, or every collapse would be scanned.)
  var clipFloor = clipBudget.floor;
  var floor = Math.min(fillFloor, clipFloor);
  var u = collapseUncoveredArea(ring, n, X, b, nextRingIndex, s, index, floor);
  if (u < 0) return true; // loop below both floors -- too small to clip or fill
  // Reject if the collapse would clip a real lobe (uncovered) OR swallow a real
  // hole/notch (filled). The uncovered floor is an absolute "big clip" bound; the
  // fill floor scales with the buffer disk (dist^2) because a real hole's area is
  // a fixed fraction of the disk while a fold sliver is orders of magnitude
  // smaller relative to the radius (see BUFFER_LOOP_FILL_AREA_FRAC).
  if (!(u < clipFloor && _lastFillArea < fillFloor)) return false;
  // Neighborhood budget (see removeBufferRingLoopsIterative): a sub-floor clip
  // is only accepted while its neighborhood's accumulated clips stay under the
  // floor. Zero-clip collapses (the common case) skip this entirely.
  if (u > 0) {
    // Key on the clipped region's own centroid (accumulated by the sweep):
    // overlapping clips from different collapses then share a cell even when
    // their loops' bboxes differ by kilometers. Two dents straddling a cell
    // edge can still each spend a budget, so the worst-case neighborhood dent
    // is 2x the per-collapse floor.
    var cell = clipBudget.cell;
    var key = Math.floor(_lastClipX / cell) + ':' + Math.floor(_lastClipY / cell);
    var spent = clipBudget.map.get(key) || 0;
    if (spent + u >= clipFloor) return false;
    clipBudget.map.set(key, spent + u);
  }
  index.removed.push(copyLastLoop());
  return true;
}

// Remember the most recently measured loop
function copyLastLoop() {
  var o = _lastLoop, scr = _covScratch;
  return {
    x0: scr.lx0.slice(0, o.count), y0: scr.ly0.slice(0, o.count),
    x1: scr.lx1.slice(0, o.count), y1: scr.ly1.slice(0, o.count),
    minx: o.minx, maxx: o.maxx, miny: o.miny, maxy: o.maxy
  };
}

// Returns the area of the dropped region a collapse would leave uncovered, or -1
// when the loop is provably too small to matter (scanline skipped). See
// collapseKeepsAreaCovered for the winding rationale.
//
// The skip must not trust the net shoelace area alone: a SELF-CROSSING span
// (figure-eight) has lobes of opposite winding whose signed areas cancel, so a
// near-zero net can hide winding regions far above the floor. |net| bounds the
// regions only for a simple loop; the bbox bounds them always. So the scanline
// is skipped when the bbox is under the floor, or when the net is under the
// floor AND the loop has no self-crossing (O(span^2) pairwise test, span <=
// maxGap+2 edges -- run only in the suspicious small-net/large-bbox band).
function collapseUncoveredArea(ring, n, X, b, nextRingIndex, s, index, floor) {
  var i, loopLen = s - nextRingIndex + 3; // X, b, ring[next..s]
  // Loop area (shoelace over X, b, ring[next..s]) and bounding box.
  var area2 = 0, px = X[0], py = X[1];
  var minx = X[0], maxx = X[0], miny = X[1], maxy = X[1];
  var qx = b[0], qy = b[1];
  if (qx < minx) minx = qx; else if (qx > maxx) maxx = qx;
  if (qy < miny) miny = qy; else if (qy > maxy) maxy = qy;
  area2 += px * qy - qx * py; px = qx; py = qy;
  for (i = nextRingIndex; i <= s; i++) {
    qx = ring[i][0]; qy = ring[i][1];
    area2 += px * qy - qx * py; px = qx; py = qy;
    if (qx < minx) minx = qx; else if (qx > maxx) maxx = qx;
    if (qy < miny) miny = qy; else if (qy > maxy) maxy = qy;
  }
  area2 += px * X[1] - X[0] * py;
  var smallNet = Math.abs(area2) / 2 < floor;
  if (smallNet && (maxx - minx) * (maxy - miny) < floor) return -1;
  var scr = coverageScratch(n + loopLen);
  var lx0 = scr.lx0, ly0 = scr.ly0, lx1 = scr.lx1, ly1 = scr.ly1;
  // Loop edges (X->b, b->ring[next..s], ring[s]->X), built before the band
  // collection so the self-cross test can run first.
  var lc = 0;
  lx0[lc] = X[0]; ly0[lc] = X[1]; lx1[lc] = b[0]; ly1[lc] = b[1]; lc++;
  lx0[lc] = b[0]; ly0[lc] = b[1]; lx1[lc] = ring[nextRingIndex][0]; ly1[lc] = ring[nextRingIndex][1]; lc++;
  for (i = nextRingIndex; i < s; i++) {
    lx0[lc] = ring[i][0]; ly0[lc] = ring[i][1]; lx1[lc] = ring[i + 1][0]; ly1[lc] = ring[i + 1][1]; lc++;
  }
  lx0[lc] = ring[s][0]; ly0[lc] = ring[s][1]; lx1[lc] = X[0]; ly1[lc] = X[1]; lc++;
  if (smallNet && !loopEdgesCross(lx0, ly0, lx1, ly1, lc)) return -1; // simple: |net| == area
  // Collect the parts of the ring that can cross any scanline to the left of the
  // loop's right side
  var le = collectRingEdges(ring, index, minx, maxx, miny, maxy, scr);
  var u = loopUncoveredArea(ring, le, lx0, ly0, lx1, ly1, lc, minx, maxx, miny, maxy, scr, floor, index);
  _lastLoop.count = lc;
  _lastLoop.minx = minx;
  _lastLoop.maxx = maxx;
  _lastLoop.miny = miny;
  _lastLoop.maxy = maxy;
  return u;
}

// True if any two non-adjacent loop edges cross (strict interior). Adjacent
// edges share an endpoint and cannot strictly cross, so they are skipped.
function loopEdgesCross(lx0, ly0, lx1, ly1, lc) {
  for (var i = 0; i < lc - 1; i++) {
    for (var j = i + 2; j < lc; j++) {
      if (i === 0 && j === lc - 1) continue; // adjacent via closure at X
      if (segHit(lx0[i], ly0[i], lx1[i], ly1[i], lx0[j], ly0[j], lx1[j], ly1[j])) {
        return true;
      }
    }
  }
  return false;
}

// Index for finding the ring edges that are near a loop: a tree of bounding boxes,
// in which each leaf contains RING_LEAF_SIZE consecutive edges and each parent node
// contains RING_NODE_SIZE consecutive child nodes.
var RING_LEAF_SIZE = 8;
var RING_NODE_SIZE = 4;

function buildRingIndex(ring, n) {
  var levels = [];
  var size = RING_LEAF_SIZE;
  var count = Math.ceil(n / size);
  var boxes = new Float64Array(count * 4);
  var i, j, k, x, y, o;
  for (i = 0; i < count; i++) {
    var minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
    for (j = i * size, k = Math.min(n, j + size); j <= k; j++) {
      x = ring[j][0]; y = ring[j][1];
      if (x < minx) minx = x;
      if (x > maxx) maxx = x;
      if (y < miny) miny = y;
      if (y > maxy) maxy = y;
    }
    o = i * 4;
    boxes[o] = minx; boxes[o + 1] = miny; boxes[o + 2] = maxx; boxes[o + 3] = maxy;
  }
  levels.push({boxes: boxes, size: size, count: count});
  while (count > 1) {
    var parentCount = Math.ceil(count / RING_NODE_SIZE);
    var parents = new Float64Array(parentCount * 4);
    for (i = 0; i < parentCount; i++) {
      o = i * 4;
      parents[o] = parents[o + 1] = Infinity;
      parents[o + 2] = parents[o + 3] = -Infinity;
    }
    for (i = 0; i < count; i++) {
      j = i * 4;
      o = Math.floor(i / RING_NODE_SIZE) * 4;
      if (boxes[j] < parents[o]) parents[o] = boxes[j];
      if (boxes[j + 1] < parents[o + 1]) parents[o + 1] = boxes[j + 1];
      if (boxes[j + 2] > parents[o + 2]) parents[o + 2] = boxes[j + 2];
      if (boxes[j + 3] > parents[o + 3]) parents[o + 3] = boxes[j + 3];
    }
    size *= RING_NODE_SIZE;
    count = parentCount;
    boxes = parents;
    levels.push({boxes: boxes, size: size, count: count});
  }
  return { levels: levels, n: n,
    // sign of the winding number of the area covered by the ring
    coverSign: ringSignedArea(ring) > 0 ? -1 : 1,
    // loops that have already been removed from the ring in the current pass
    removed: [] };
}

// Find the ring edges that cross the y-range of a loop's bounding box, except for
// edges to the right of the box. Writes the ids of the first and last vertices to
// scr.band0 and scr.band1, and returns the number of edges.
// Edges to the left of the box only contribute to the winding number at the box's
// left edge. A run of consecutive edges changes this number by the same amount as a
// straight line from the start to the end of the run, so an entire node of the tree
// can be replaced by one edge.
function collectRingEdges(ring, index, minx, maxx, miny, maxy, scr) {
  var levels = index.levels, n = index.n;
  var band0 = scr.band0, band1 = scr.band1;
  var count = 0;
  visit(levels.length - 1, 0);
  return count;

  function visit(level, i) {
    var o = i * 4;
    var boxes = levels[level].boxes, size = levels[level].size;
    if (boxes[o + 1] > maxy || boxes[o + 3] < miny || boxes[o] > maxx) return;
    var first = i * size;
    var last = Math.min(n, first + size);
    var j;
    if (boxes[o + 2] < minx) {
      band0[count] = first;
      band1[count++] = last;
    } else if (level > 0) {
      var end = Math.min(levels[level - 1].count, (i + 1) * RING_NODE_SIZE);
      for (j = i * RING_NODE_SIZE; j < end; j++) visit(level - 1, j);
    } else {
      for (j = first; j < last; j++) {
        var ay = ring[j][1], by = ring[j + 1][1];
        if (ay < miny && by < miny || ay > maxy && by > maxy) continue;
        if (ring[j][0] > maxx && ring[j + 1][0] > maxx) continue;
        band0[count] = j;
        band1[count++] = j + 1;
      }
    }
  }
}

var _covScratch = null;
var _lastLoop = {count: 0, minx: 0, maxx: 0, miny: 0, maxy: 0};
function coverageScratch(cap) {
  if (!_covScratch || _covScratch.cap < cap) {
    _covScratch = {
      cap: cap,
      lx0: new Float64Array(cap), ly0: new Float64Array(cap),
      lx1: new Float64Array(cap), ly1: new Float64Array(cap),
      band0: new Int32Array(cap), band1: new Int32Array(cap),
      xs: new Float64Array(cap), df: new Int8Array(cap),
      dl: new Int8Array(cap), order: new Int32Array(cap)
    };
  }
  return _covScratch;
}

// Sweep the removed loop L and measure two area quantities the collapse would
// change, both integrated with horizontal scanlines across L's bounding box (at
// each scanline the winding of the full ring and of the loop are step functions
// of x, reconstructed from the sorted edge crossings). For a point inside L
// (windingLoop != 0), the winding after the collapse is windingFull - windingLoop:
// (The dissolve only keeps areas where the winding number has the same sign as the
// ring as a whole, so areas with a winding number of the opposite sign are
// uncovered.)
//   - UNCOVERED: was covered and would become uncovered. This is the "big clip" a
//     collapse of a real single-covered lobe would make.
//   - FILLED: was a hole/exterior and would become covered. This is a real buffer hole (or an open outer-wall notch) the
//     collapse would swallow -- undetectable by the uncovered measure alone,
//     since filling adds coverage rather than removing it.
// Returns the uncovered area and writes the filled area to _lastFillArea.
// The first @be entries of scr.band0 and scr.band1 are the ring edges that can reach
// the loop's y-band (see collectRingEdges).
var _lastFillArea = 0;
var _lastClipX = 0, _lastClipY = 0;
function loopUncoveredArea(ring, be, lx0, ly0, lx1, ly1, le, minx, maxx, miny, maxy, scr, floor, index) {
  var coverSign = index.coverSign;
  var h = maxy - miny;
  _lastFillArea = 0;
  if (h <= 0 || maxx <= minx) return 0;
  // Known limitation: rows are uniform with a hard cap, so dy scales with the
  // loop's bbox height and a region thinner than dy in y can fall between row
  // midpoints unmeasured (only reachable via a loop whose bbox is much taller
  // than the region -- not observed outside synthetic data). A designed fix
  // (vertex-guided rows) was implemented, measured at 4-8% of buffer build
  // time, and reverted; see "Scanline row starvation" in
  // docs/development/buffer-line-notes.md to re-add it if it is ever needed.
  var target = Math.sqrt(floor) / 4;
  var rows = Math.round(h / (target > 0 ? target : h));
  if (rows < 8) rows = 8; else if (rows > MAX_COVERAGE_ROWS) rows = MAX_COVERAGE_ROWS;
  var dy = h / rows;
  var band0 = scr.band0, band1 = scr.band1;
  var xs = scr.xs, df = scr.df, dl = scr.dl, order = scr.order;
  var total = 0, fill = 0, momX = 0, momY = 0, r, i, before, after;
  // Find the edges that cross each scanline (visiting each edge once is much
  // faster than testing every edge against every scanline).
  var rc = _rowCrossings;
  rc.count = 0;
  for (r = 0; r < rows; r++) {
    rc.first[r] = -1;
    rc.baseFull[r] = 0;
    rc.xmin[r] = Infinity;
    rc.xmax[r] = -Infinity;
  }
  // The loop's edges have to be added first (see addRowCrossings)
  for (i = 0; i < le; i++) {
    addRowCrossings(rc, lx0[i], ly0[i], lx1[i], ly1[i], true, miny, dy, rows);
  }
  for (i = 0; i < be; i++) {
    var p1 = ring[band0[i]], p2 = ring[band1[i]];
    addRowCrossings(rc, p1[0], p1[1], p2[0], p2[1], false, miny, dy, rows);
  }
  // Subtract loops that have already been removed. (Two loops can cover the same
  // area, e.g. where a path doubles back on itself. One of them has to be kept.)
  for (i = 0; i < index.removed.length; i++) {
    var o2 = index.removed[i];
    if (o2.minx >= maxx || o2.maxx <= minx || o2.miny >= maxy || o2.maxy <= miny) continue;
    for (var j = 0, n2 = o2.x0.length; j < n2; j++) {
      var y0 = o2.y0[j], y1 = o2.y1[j];
      if (y0 < miny && y1 < miny || y0 > maxy && y1 > maxy ||
          o2.x0[j] >= maxx && o2.x1[j] >= maxx) continue;
      addRowCrossings(rc, o2.x1[j], y1, o2.x0[j], y0, false, miny, dy, rows);
    }
  }
  for (r = 0; r < rows; r++) {
    var y = miny + (r + 0.5) * dy;
    // Winding number of the ring just left of the loop, plus the crossings between
    // the loop's left and right edges (only these need sorting).
    var m = 0;
    for (i = rc.first[r]; i != -1; i = rc.next[i]) {
      xs[m] = rc.xs[i]; df[m] = rc.df[i]; dl[m] = rc.dl[i]; order[m] = m; m++;
    }
    sortByX(order, xs, m);
    var wf = rc.baseFull[r], wl = 0, prevx = minx;
    for (i = 0; i < m; i++) {
      var o = order[i], xk = xs[o];
      if (wl !== 0 && xk > prevx) {
        before = wf * coverSign > 0;
        after = (wf - wl) * coverSign > 0;
        if (before && !after) {
          total += xk - prevx;
          momX += (xk + prevx) / 2 * (xk - prevx); momY += y * (xk - prevx);
        }
        else if (after && !before) fill += xk - prevx;
      }
      wf += df[o]; wl += dl[o]; prevx = xk;
    }
  }
  _lastFillArea = fill * dy;
  if (total > 0) { _lastClipX = momX / total; _lastClipY = momY / total; }
  return total * dy;
}

// Reusable storage for the scanline crossings of one loop: a linked list of
// crossings for each row (in the order that they were added).
var MAX_COVERAGE_ROWS = 40;
var _rowCrossings = {
  count: 0,
  first: new Int32Array(MAX_COVERAGE_ROWS),
  last: new Int32Array(MAX_COVERAGE_ROWS),
  baseFull: new Int32Array(MAX_COVERAGE_ROWS), // winding number left of the loop
  xmin: new Float64Array(MAX_COVERAGE_ROWS), // x-range of the loop
  xmax: new Float64Array(MAX_COVERAGE_ROWS),
  xs: [], df: [], dl: [], next: []
};

// Add the places where an edge of the loop or an edge of the ring crosses a scanline.
// The loop's edges are added first; then, ring edges to the left of the loop only
// change the winding number on that side, and edges to the right are ignored.
function addRowCrossings(rc, x1, y1, x2, y2, isLoop, miny, dy, rows) {
  var up = y2 > y1;
  var sign = up ? 1 : -1;
  var start = firstRowFrom(up ? y1 : y2, miny, dy, rows);
  var end = firstRowFrom(up ? y2 : y1, miny, dy, rows);
  for (var r = start; r < end; r++) {
    var x = x1 + (miny + (r + 0.5) * dy - y1) / (y2 - y1) * (x2 - x1);
    if (isLoop) {
      if (x < rc.xmin[r]) rc.xmin[r] = x;
      if (x > rc.xmax[r]) rc.xmax[r] = x;
    } else if (x <= rc.xmin[r]) {
      rc.baseFull[r] += sign;
      continue;
    } else if (x >= rc.xmax[r]) {
      continue;
    }
    var id = rc.count++;
    rc.xs[id] = x;
    rc.df[id] = isLoop ? 0 : sign;
    rc.dl[id] = isLoop ? sign : 0;
    rc.next[id] = -1;
    if (rc.first[r] == -1) rc.first[r] = id;
    else rc.next[rc.last[r]] = id;
    rc.last[r] = id;
  }
}

// Index of the first scanline with a y coordinate of at least @y
function firstRowFrom(y, miny, dy, rows) {
  var r = Math.ceil((y - miny) / dy - 0.5);
  if (r < 0) r = 0;
  if (r > rows) r = rows;
  // (correct for rounding)
  while (r > 0 && miny + (r - 0.5) * dy >= y) r--;
  while (r < rows && miny + (r + 0.5) * dy < y) r++;
  return r;
}

// Sort index array `order[0..m)` by xs[order[k]] ascending. Most scanlines only have
// a few crossings, so an insertion sort is fastest. If many parts of a buffer overlap
// (e.g. a large buffer around an intricate coastline), there can be thousands.
function sortByX(order, xs, m) {
  if (m > 24) {
    quicksortIds(xs, order, 0, m - 1);
    return;
  }
  for (var i = 1; i < m; i++) {
    var oi = order[i], xi = xs[oi], j = i - 1;
    while (j >= 0 && xs[order[j]] > xi) { order[j + 1] = order[j]; j--; }
    order[j + 1] = oi;
  }
}
