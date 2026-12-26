# Line buffering (buffer-v4): architecture, failure modes, validation

Working notes from the 2026-06/07 correctness/performance work on `-buffer`
for polyline inputs. Audience: developers (or agents) continuing this
work. Tools referenced here live in `test/tools/buffer/` (see its README).

## Architecture

A polyline buffer is built in two stages (`src/buffer/`):

1. **Construction** (`mapshaper-path-buffer-v4.mjs`): paths are
   pre-simplified (Douglas-Peucker at an interval equal to the error
   budget; `tolerance=`, default 1% of the radius; end-segment bearings
   are pinned so cap geometry stays exact; `tolerance=0` disables it),
   then swept into offset rings.
   - **Two-sided buffers** use the outline fast path
     (`makeTwoSidedOutlineRing`): ONE closed, possibly self-intersecting
     ring per path (left side + cap + reversed right side + cap), with
     concave joins emitted inline as reversed arcs. This is 4-6x faster
     than per-section rings because the dissolve's cost is driven by the
     number of overlapping rings it must mosaic. **Closed** source rings are
     opened with a sub-tolerance micro-gap (`openClosedRingWithMicroGap`) so
     the same open-path builder applies (round caps close the seam) -- the
     "Unify buffer construction" change; two-sided closed rings no longer use
     per-section rings. Self-overlap loops in the outline are collapsed before
     the dissolve -- see "Two-sided outline: self-overlap loop removal" below.
   - **One-sided buffers** default to the **winding fill** with dip-to-vertex
     concave joins and no lobe-removal/audit pass (see "One-sided buffers"
     below); this supersedes the per-section + audit path for `left`/`right`.
   - **Per-section rings** (`makeLeftBufferRings`: reversed path side + offset
     side, split at concave bends whose offset segments do not intersect, with
     a sector ring covering the wedge at the split) underlie the one-sided
     builds and the `band-method` two-sided escape hatch. The
     clean-outline-winding grow (polygon buffers) and the open two-sided line
     outline share ONE constant-radius tracer (`traceCleanOffsetSide`), so a
     construction fix lands in both.
2. **Dissolve** (`dissolveBufferDataset2` in `mapshaper-buffer-common.mjs`):
   `addIntersectionCuts` + `MosaicIndex` + per-shape pathfinding. For
   polyline buffers it runs with `per_part_holes` (see below).

Two post-passes guard correctness:

- **Artifact-hole filter** (`removeOutlineArtifactHoles` in
  `mapshaper-polyline-buffer.mjs`): dissolved holes are classified against
  the true buffer region and deleted if they are artifacts of the
  self-intersecting outline (winding loops). Two-sided classification is
  distance-based (real hole boundaries lie at the buffer distance);
  one-sided classification is side-aware (bands/join sectors/caps),
  because one-sided holes can legitimately sit at any distance, including
  against the path line. Rings below (0.01r)^2 area are slivers and are
  always dropped.
- **Band-coverage audit** (`addUncoveredCutBandRings` in
  `mapshaper-path-buffer-v4.mjs`, one-sided open paths only; disable with
  `no-audit`): after construction, every original (unsimplified) segment's
  offset band is probed against the emitted rings (exact 1-D interval
  coverage along band perpendiculars). The dissolve's union semantics are
  "covered where SOME ring's winding is nonzero"; the stabber approximates
  this with the TOTAL signed winding of all rings combined (one accumulator
  rather than a per-ring table). The two differ only where rings of
  opposite winding overlap and cancel (total 0 but individually nonzero):
  there the stabber reports a gap and patches it, which is harmless because
  a band ring is a subset of the buffer. A nonzero total always implies
  some ring is nonzero, so this can never hide a real gap -- it errs only
  toward an occasional redundant patch (on `__state_innerlines.geojson` it
  produces exactly the same patches as the per-ring test, i.e. the
  one-sided rings there never cancel). Bands with an uncovered
  gap larger than the error budget get an explicit inset band-quad ring (a
  band is a subset of the true buffer, so patching is always sound).
  Auditing original vertices also catches presimplification overshoot. A
  risk gate (`findAtRiskSegments`) skips provably-safe stretches; risk
  classes, each empirically necessary: path endpoints; concave bends whose
  corner cut escapes the neighbor band (r*sin(bend) > neighbor length);
  folds (vertex pairs Euclid < 2.2r apart with Euclid < 0.8*pathDist --
  note a circle's chord/arc ratio is 2/pi ~ 0.64, so don't lower 0.8);
  sustained buffered-side turning >= 48 degrees within a 3r window
  (catches wide gentle loops; the dangerous regime is curvature radius
  below ~3.5r).

## The core failure mode (why the audit exists)

A swept outline approximates the union of per-segment offset bands. At
concave joins the construction replaces band corners with the offset
segments' intersection (or splits the ring, leaving radial edges). The cut
regions are usually covered by the neighboring band, but escape it when
segments are short relative to the corner-cut extent; cuts can also
cascade (an intersection landing near the far end of a short offset
segment can eliminate nearly whole bands). Minimal repro: 3 vertices, one
22.6-degree bend (`test/data/features/buffer/r_concave_join_dent.json`,
planar, `-buffer 1000 left tolerance=0 no-audit`, probe (-140, 863) sits
at t=0.49 / 90% depth of segment 2's band and is missing from the output;
`r_concave_join_dent_ll.json` is the lat-long twin from real data).
The harmfulness of any single cut depends on nonlocal coverage (on
`__state_innerlines.geojson` at 1km, ~38k corner-cut escapes exist but
only ~70 dent the output), which is why the audit tests emitted geometry
instead of enumerating cut mechanisms.

A related pipeline fix: `per_part_holes` (in `PolygonTiler`, used only by
the polyline-buffer dissolve). A buffer shape's rings are independent
overlapping pieces of one union; the reverse-wound pockets that the hole
divider extracts from one self-intersecting ring must not block the tile
flood of every OTHER ring (they used to, stranding covered tiles). The
polygon-buffer pipeline keeps shape-wide hole semantics: its shapes mix
buffer rings with REAL polygon holes. (2026-12: each ring is now divided
separately, because dividing them all together had the same effect.)

## Two-sided outline: self-overlap loop removal (pre-dissolve)

Where the radius exceeds the local radius of curvature, the concave-side offset
folds back and crosses itself, leaving small "overshoot" loops in the outline
ring. These are pure self-overlap -- the region they enclose is already inside
the buffer, so the dissolve fills them anyway. Collapsing each loop to its
crossing point *before* the dissolve is a **speed optimization**: dissolve cost
scales with the number of overlapping rings / self-crossings it must mosaic
(measured on innerlines 1km: aggressive removal ~420 ms vs ~500 ms baseline vs
~1300 ms with removal effectively off). It must be **area-neutral** -- a collapse
may only drop double-covered area, never real boundary.

Code: `src/buffer/mapshaper-buffer-loop-removal.mjs`.
- **Default** (open two-sided line, closed ring line via micro-gap, AND the
  clean-outline polygon grow -- expanding + topological): the multi-pass
  **dip+coverage** remover, `removeBufferRingLoopsIterative` with construction dip
  tags and the exact scanline coverage check (full design below, "Dip-tag
  iterative remover"). Collapses far more self-overlap than the older methods
  (0 self-intersections on the NE/SD border fixture vs 4 for the removed
  crossing-direction method, 98 for the source-turn gate) while staying
  area-exact on dense meshes and keeping real holes.
- **Band-method winding-fill** (only with the undocumented `band-method` option): still
  uses `removeBufferRingLoops` with the source-turn gate (`srcPos`/`turnPrefix`).
  That path is separate from clean-outline loop removal.
- **Opt out:** `-no-loop-removal` skips pre-dissolve collapse entirely.

**Correctness oracle.** The dissolve of the *un-removed* offset
(`no-loop-removal`) is the exact buffer, so loop removal is correct iff its
dissolved area equals the `no-loop-removal` area. To *localize* errors,
symmetric-difference the two dissolved polygons (`-erase snap-interval=0`, tag
each sliver with its area): the clips cluster into a few dozen discrete lobes,
not diffuse noise. Note `snap-interval=0` -- the default import snap hides the
sub-tolerance slivers.

**Dense-mesh over-collapse (removed crossing-direction method; SOLVED by dip+coverage).**
The old crossing-direction remover (`removeBufferRingLoopsByDirection`, removed
2026-07) clipped real area wherever overshoot loops overlapped densely
(`__state_innerlines.geojson`: ~36-43 discrete lobe-clips at 10-50km, ~500x more
clip area than spurious-bulge area -- a real bias, not noise). Root cause: the
winding *sign* of a self-crossing loop classifies covered-overlap-vs-real-boundary
correctly only for a **minimal** loop; the greedy forward scan collapses
non-minimal spans whose *net* winding sign is unreliable -- a **local-information
ceiling**. The dip+coverage default breaks the ceiling with a *nonlocal*
per-collapse decision (an exact winding-number coverage integral against the whole
ring, below): on innerlines 10km its symmetric difference vs `no-loop-removal` has
**no clip above the 3e4 m^2 floor** (largest residual 26k, left for the dissolve),
zero spurious additions, and it preserves every hole.

### Rejected loop-removal experiments (2026-07 -- do not re-tread without new ideas)

Oracle for all: area-neutrality vs `no-loop-removal` on `__greenland_merc.fgb`
and `__state_innerlines.geojson` at 10/50km.

- **Crossing-direction collapse** (`removeBufferRingLoopsByDirection`): classified
  each minimal self-crossing sub-loop by winding *sign* (same as parent = collapse,
  opposite = hole). Area-neutral on simple cases but clipped real lobes in dense
  meshes and on Greenland at 30km (~1.7% area). Removed with the A/B CLI flags.
- **Widen the scan window.** Counterproductive: bigger window = *worse* drift
  (innerlines 10km: win30 2.4e-4 -> win120 1.3e-3 -> win300 2.1e-3). A wider
  look-ahead lets the greedy scan reach farther same-wound crossings and chord
  across *more* real area. Window=30 limits the damage; it is not the cause.
- **Innermost-first stack walk** (collapse the tightest minimal loop first,
  classifying as it forms, instead of forward-from-anchor greedy). More
  aggressive -> fewer vertices -> faster, and exact on Greenland + the error
  fixture. But drift on innerlines was NOT better (often worse): collapsing
  *more* minimal loops just clips more, because the winding *sign* itself is
  unreliable in dense overlaps. Restructuring the walk cannot fix a signal
  problem.
- **Minimality / simplicity gate** (refuse to collapse a span containing another
  self-crossing). Cut drift ~4x, but raised vertex count to source-turn-gate
  levels (innerlines 10km 69k -> 108k -- as slow as the gate downstream) and adds
  an O(span^2) check. No net win.
- **Area cap on the dropped loop** (refuse collapses whose removed area exceeds
  ~0.05-0.1*dist^2, latitude-corrected via `cosh(y/R)` under web Mercator; O(1),
  no provenance). Cut *aggregate* drift 3-4x for far fewer extra vertices than
  the gate, and cleanly **subsumes the `turn==1` guard** (fixes
  `greenland_merc_line_error` on its own, monotonically safe -- only ever refuses
  a collapse). But it only *shrinks* the errors: a genuine fold-back overshoot
  and a small real lobe can have the same area, so it still leaves hundreds of
  local clips. Rejected -- reduced error is not error-free.

The through-line: loop removal is a **speed-vs-correctness trade**. Aggressive
local collapse is fast but clips real area in dense overlaps; dip+coverage is
(near-)area-neutral on the clean-outline paths, while `no-loop-removal` is exact
but slowest.

### Dip-tag iterative remover + exact scanline coverage check (2026-07)

`removeBufferRingLoopsIterative` is the sole clean-outline loop remover for
two-sided line/ring buffers and the clean-outline polygon grow. It is a
multi-pass forward-collapse whose span gate is the offset
ring's cumulative turn with **construction-tagged reversed concave-join ("dip")
cusps excluded** (`dipTags` from `makeTwoSidedOutlineRing`; see
`ringAbsTurnPrefix`). Excluding the fold cusps reconstructs the source stretch's
real turn without needing source provenance, so the turn gate can classify
overshoot-vs-hole from ring geometry alone. On `__state_innerlines` 10km the raw
dip-tag remover (accept every gated collapse) cut loop-removal error area ~6x vs
the removed crossing-direction default but still left ~34 discrete clips > 1e5 m^2.

**Why cheap local signals can't finish the job.** Labelling every collapse
good/bad against the known error lobes showed `segmentTurn2` (crossing
handedness), the loop's winding **sign**, dropped-loop **area**, real-vertex
count, chord "detour", and source-index gap all *correlate* with badness but
**overlap** the good tail -- a big safe fold and a small real lobe coincide in
every one. These errors are single-covered **real lobes**, not opposite-wound
holes, so they share the local orientation of a genuine overlap. A tuned veto
(refuse any suspect: `real turn >= 60` AND `>= 2` real verts) got the big clips
to ~8 but was expensive -- it refuses ~15% of collapses, most of them *valid*
folds, so far more loops fall through to the dissolve.

**The fix: an exact per-collapse coverage decision, cheap enough to run.**
`collapseKeepsAreaCovered` measures how much of the region a collapse would drop
becomes **uncovered** and refuses only when that exceeds `BUFFER_LOOP_CHECK_MIN_AREA`
(3e4). Coverage is a winding-*number* test against the **stable pass-input ring**
(not the mid-pass output), so it is independent of collapse order: a point in the
dropped loop `L` stays covered iff `windingFullRing(p) - windingLoop(p) != 0`. For
a two-sided outline the main body always covers the interior, so a fold has
`|winding| >= 2` (body + fold) and survives, while real boundary has `|winding|
== 1` and drops to 0. The uncovered area is **integrated with a horizontal
scanline** rather than point-sampled -- point sampling was tried first and missed
interior uncovered pockets that sit away from the sampled boundary (an audit
found ~11 such accepted loops), so it is not reliable for zero clips.

Made affordable by: (1) an **area pre-filter** -- a loop whose own area is below
the threshold cannot clip more than the threshold, so only large loops are swept;
the threshold is in ring units and, since the web-Mercator scale factor is `>= 1`
everywhere, is an upper bound on real m^2 so no big clip is skipped at any
latitude. (2) A per-pass **y-band edge index** (`buildEdgeYIndex`) so each
scanline touches only local edges, not the whole ring. (3) A **base-winding**
split so only crossings inside the loop's narrow x-range are sorted. Result on
innerlines 10km: **0 clips > 1e5 m^2** (total missing 3e4 m^2, a single sliver),
build ~0.5s default -> ~0.85s, i.e. faster than the veto it replaces; exact on
`greenland_merc_line_error` (30km buffer matches the reference to 6e-13) with no
Greenland regression.

**No turn gate on the dip path -- coverage is the sole arbiter.** Once the
scanline coverage check exists, the tag-excluded turn gate is not just redundant
but harmful. A tight hairpin (source path turning more than a semicircle over a
short span) produces an *interior, fully-covered* self-overlap whose tag-excluded
turn still exceeds `BUFFER_LOOP_MAX_TURN` (150 deg), so the turn gate refuses it
*before* coverage runs and the loop survives into the output. On the NE/SD state
border at 10km (`test/data/features/buffer/x_ne_sd_border.json`) this left 11
such interior loops uncollapsed, all with source turn 160-225 deg and coverage
uncovered-area 0 (`x_ne_sd_unremoved_loop*.json`). `collapseRingLoopsPass` now
skips the turn gate entirely on the coverage path (`coveragePath = !gated &&
dipTags`); the source-turn and geometric paths, which have no coverage check,
keep it. Effect: the border's 19 self-intersections drop to 0, **no new clips**
on innerlines or any Greenland line dataset (missing *and* extra big-clip counts
stay 0), and the build is **~20-30% faster** (10km innerlines ~0.85s -> ~0.65s,
30km Greenland ~2.2s -> ~1.5s) because collapsed loops no longer fall through to
the more expensive dissolve. End caps are preserved: collapsing a cap uncovers
real boundary, which coverage refuses (verified on `__greenland_merc_open`). This
is why the turn gate's old rationale ("caps exceed maxTurn so are never
collapsed") is now handled correctly by coverage instead of a blunt threshold.

### Making dip+coverage the default: hole-safety hardening (2026-07)

Promoting the dip+coverage remover from opt-in to the default (for two-sided
line/ring buffers *and* the clean-outline polygon grow -- expanding + topological)
surfaced two correctness gaps the "0 big clips" metric never exercised, because
that metric only measured **uncovering**. Both are about the remover **filling a
real winding-0 region** (a buffer hole, or an open outer-wall notch), which *adds*
coverage and so is invisible to the uncovered-area check. The suite caught them
(annulus of a closed ring, `m_loops` real holes, self-crossing-line holes):

1. **Opposite-wound hole protection** (per-candidate signed-area test in
   `collapseRingLoopsPass`). A dropped sub-loop wound opposite to the parent ring
   bounds a real hole; the collapse is refused outright, regardless of area. This
   is the cheap catch for holes that are cleanly opposite-wound within the window
   (e.g. an annulus interior). The area pre-filter alone would have filled any
   hole below `3e4` m^2. The test is an `O(span)` `loopAreaSign` run only on the
   crossings the collapse actually evaluates -- an earlier version pre-scanned the
   whole ring each pass (`markOppositeWoundHoleVertices`, `O(n*maxGap)` + a
   per-pass `Uint8Array`), which added ~15% to a dense line buffer for no extra
   safety; the per-candidate form is as fast as doing no hole work at all. A
   same-wound overshoot fold that happens to *wrap* a hole is not caught here but
   by the fill guard below (the wrapping loop's area is >= the wrapped hole's, so
   any hole big enough to matter clears the pre-filter and is measured as filled).

2. **Disk-relative hole-fill guard.** Some collapses reconnect/fill a hole whose
   boundary is *not* an opposite-wound sub-loop in the window (a topological
   change with no area delta -- `m_loops 650m` dropped a hole 3->2 that every
   source-provenance method keeps). The same scanline that integrates uncovered
   area now also integrates **filled** area (`_lastFillArea`: `wl != 0 && wf ==
   0`), and a collapse is refused if it would fill more than `dist^2 *
   BUFFER_LOOP_FILL_AREA_FRAC` (5e-4). The floor is **disk-relative** because an
   absolute area cannot separate the two populations: a 10km fold sliver
   (~8.6e-5 of the disk) and a 650m real hole (~1e-2 of the disk) have similar
   *absolute* areas, but differ ~100x relative to the radius. The guard leans low
   (toward preserving holes -- a false veto only leaves a self-overlap for the
   dissolve). The area pre-filter skip is `min(uncoveredFloor, fillFloor)` so a
   loop too small to *either* clip or fill still skips the scanline (perf: large
   buffers keep the same `3e4` budget as before; small buffers scan more but are
   cheap).

Result: the border fixture still cleans to 0 self-intersections, `m_loops` and
the annulus keep every hole, innerlines 10km has no clip above the floor, and the
polygon-grow default routes dip tags through `BufferBuilder` +
`buildCleanOutlineRings` (previously discarded). The fan-apart outer-wall notches
that gap-patch fills are *also* filled by the remover when their inward dip
self-crosses (a valid subset-of-buffer fill, same fold class as the border
loops); `no-gap-patch` therefore fills some gaps the loop remover reaches
(`test/buffer-test.mjs` "gap-patch" tests updated to assert gap-patch is still
*required*, not that it is the sole filler). Regression: `test/buffer-loop-
removal-test.mjs` "default remover: strips self-overlaps, keeps holes".

### Accept-side hardening (2026-07-02)

An evaluation with adversarial synthetic rings (drive the module directly -- it
has no imports; enable the coverage path with an all-zeros dipTags array; see
`test/buffer-loop-removal-test.mjs` "coverage-path guards") found two
ACCEPT-side holes. One is fixed; the other is documented below for future work.

**Net-signed-area cancellation (FIXED).** The scanline pre-filter used the net
shoelace area of the dropped loop, but a SELF-CROSSING span (figure-eight) has
opposite-wound lobes whose signed areas cancel: a loop hiding a 4e4 real lobe
measured a net of 1.7e4, skipped the scanline, and clipped the lobe the
non-cancelling control refuses. |net| bounds the winding regions only for a
simple loop; the bbox bounds them always. The skip in `collapseUncoveredArea`
is now: bbox area < floor, OR net < floor AND the loop has no self-crossing
(`loopEdgesCross`, O(span^2) with span <= window+2 edges, run only in the
suspicious small-net/large-bbox band). The opposite-wound guard shares the
net-sign weakness, but a wrong-way pass there falls through to the (now
always-run) scanline, whose fill guard measures the true winding regions.
Cost: ~1.5-4% of end-to-end build in isolation, fully offset by the kept
housekeeping changes below (final module times at or below the pre-fix
baseline on innerlines 2km/10km and greenland_merc 30km).

**Scanline row starvation (KNOWN LIMITATION -- fix designed, implemented,
measured, and REVERTED for cost).** `loopUncoveredArea`'s rows are uniform
with a hard cap of 40, so dy scales with the loop bbox height; a real region
thinner than dy in y (bbox inflated by a construction spike, or by km-long
offset edges from straight source runs) can fall entirely between row
midpoints and measure as zero, wrongly allowing the collapse. Synthetic repro:
the "tall thin spike" case in the coverage-path guard tests (which currently
passes only via the self-cross guard's effect on an earlier in-span collapse
-- if it starts failing, this hole is exposed again). The reverted fix, should
it ever be needed (recoverable from git history, 2026-07-02):

- In addition to the uniform rows, sample a row through the midpoint of every
  gap between consecutive distinct loop-vertex ys wider than dy (<= span extra
  rows; collect ly0[0..le), insertion-sort, emit gap midpoints, re-sort).
- Weight each row by the y-interval it represents (cell boundaries halfway to
  neighboring rows, ends clamped to the bbox): weights sum to bbox height and
  reduce to the plain midpoint rule when rows are uniform; accumulate
  `total/fill += rowSum * rowWeight` instead of multiplying by dy at the end.
- Any region bounded in y by loop vertices then always gets a row. Residual: a
  region bounded purely by band-edge crossings with no loop vertex in its
  y-range can still fall between rows.
- Measured cost: +4-8% of end-to-end build (innerlines 2km/10km, greenland
  30km) -- the vertYs sort runs on every sweep, and extra rows on tall loops
  each pay O(band edges). Gating the vertex rows on the cap actually biting
  (`h > rows * target`) recovers only about half of that. Real-world effect on
  those datasets: sub-tolerance only (one innerlines 2km feature's deviation
  vs no-loop-removal went 27.7k -> 12.3k m^2, both under the 3e4 floor), which
  is why it was judged not worth the cost.

**Real-data validation of the accept-side risk (2026-07-02).** Variant A/B
timing + output comparison on innerlines 2km/10km and greenland_merc 30km
found NO out-of-spec accept on any of them: the fixes' only output effects
were sub-tolerance boundary wobble (greenland 30km: net area vs the oracle
went +945k -> +295k m^2 out of 6.4e12, spread in slivers all < 100 m^2 -- no
discrete filled hole anywhere near the 450k disk-relative fill floor).
Diff-procedure caveat recorded the hard way: per-feature buffer outputs
OVERLAP each other, so a raw `-erase` symmetric difference reports giant
mirror artifacts (the same tile as both missing and extra); compare
per-feature areas (`-each 'A=$.area'` -> csv) or dissolve per feature first.

**Housekeeping kept from the same evaluation** (behavior-identical; suite +
x_ne_sd 10km area oracle drift 3.6e-9):

- **Lazy per-pass setup**: the y-band edge index and parent orientation are
  built on the first candidate that reaches the coverage check, not per pass
  (most rings and most passes never get that far).
- **dipTags demoted to a flag**: the per-vertex tag values were dead since the
  turn gate left the coverage path, so tags are no longer threaded through
  passes (`ringAbsTurnPrefix` lost its dead tag branch).

**Rejected pass restructurings (2026-07-02 -- measured, then removed for code
complexity; do not re-tread without a real-data workload that needs them).**
Copy-on-write pass output (collapse-free pass returns the input ring uncopied)
and dirty-region rescanning for passes >= 2 (record collapse sites, rescan
only [site-window, site+window+2] plus a forced window after new collapses;
skipping only forgoes refuse->accept flips that the per-collapse coverage
argument doesn't soundly license anyway). Both were behavior-identical and
large wins on the remover in isolation (200k-vertex microbench: calm ring
-33%, sparse-folds -44%, dense-folds -4%), but the remover is a small share of
real pipelines: end-to-end effect on innerlines/greenland was within noise, so
neither justified the extra state threading in `collapseRingLoopsPass`.

Known theoretical gap (not reproduced, unchanged): coverage is judged
per-collapse against the stable pass-input ring; two same-pass collapses whose
dropped regions overlap geometrically could jointly uncover a region each
individually leaves covered (winding 2 contributed entirely by the two folds,
no body coverage). "Independent of collapse order" holds per decision, not
jointly.

**Where the time actually goes (2026-07-02 profile; innerlines via phases.mjs
with a no-loop-removal flag added).** Core pipeline at 2km: base construction
~112ms, loop removal ~220ms, dissolve ~177ms (vs 892ms with no-loop-removal);
at 10km: ~87 / ~322 / ~238ms (vs 1263ms raw). The remover cuts
self-intersections 75,414 -> 4,687 (-94%) and halves vertices; fitting
dissolve cost = a*verts + b*crossings across the two configurations gives
~1.1ms per 1k verts + ~8ms per 1k crossings, so the residual 4,687 crossings
cost only ~38ms of the remaining dissolve -- "remove more loops" has a ~6%
end-to-end ceiling on this data. The remover's own cost is dominated by the
coverage sweep: `loopUncoveredArea` self-time is ~21% of TOTAL pipeline CPU
(12,129 sweeps at 2km; 65-90% of remover time), the largest single function.
Measured dead ends for reducing it (do not re-tread without a new idea):
- flat typed-array copies of band-edge coords (avoid ring[i][j] pointer
  chasing in the row loop): +-0 at 2km, -18% sweep time at 10km -- the only
  attempt that helped at all, and only marginally;
- per-row counting-sort bucketing of band edges: WORSE (per-sweep allocation
  overhead exceeds the savings; per-sweep bands are small);
- raising the skip floor to a flat 3e4 (disabling the fill-guard-only sweep
  band below it): ~15ms at 2km -- the cheap sub-3e4 sweeps are not the cost;
  the big-loop sweeps that remain under any floor are.
An incremental cross-row base-winding cursor could in principle beat the
per-row rescans, but the same pattern caused winding-state drift bugs in the
band-audit stabber (see "FAILED OPTIMIZATION: incremental-winding stabber")
-- high risk, moderate reward. Conclusion: the stage split is now roughly
balanced (2km CLI: ~21% I/O, ~17% construction, ~34% remover, ~27% dissolve)
with no >10% single win visible at acceptable complexity.

### coarse-bridge evaluated as a default: REJECTED -- coarse joins CAN become output boundary (2026-07-02)

The undocumented `coarse-bridge` flag swaps `makeConcaveJoin` (full-resolution
reversed dip arc) for `makeCoarseConcaveJoin` (as few as one vertex,
90-degree `CLEAN_OUTLINE_BRIDGE_STEP`). It is a real ~10-17% win (innerlines
2km core 505 -> 429ms, 10km 644 -> 532ms; dissolve alone -29%/-45%), but its
premise -- "the reversed bridge only bounds a self-overlap loop, so
resolution cannot affect the boundary" -- is FALSE, and the win comes
precisely from the unsound part:

- **Post-removal vertex counts differ 18-31%** (2km: 125.0k fine vs 102.2k
  coarse; 10km: 85.4k vs 58.8k). Collapsed dips vanish either way; the
  savings are the dips the remover REFUSED to collapse -- i.e. exactly the
  ones the coverage check judged potentially real boundary.
- **Geometry, one safe direction only**: coarse vertices sit ON the
  radius-dist circle around the bend vertex, and chords of that circle stay
  inside the closed disk, which is inside the true buffer -- so coarse joins
  can never ADD area outside the true buffer. All failures are inward: dents
  and holes, with per-chord sagitta up to (1-cos45)*r ~ 0.29r at step 90.
- **When a dip is real boundary**: dips are emitted only where consecutive
  offset segments fail to intersect even extended (near-U-turn bends; the
  corner-cut extent exceeds the arm length). Where nothing else covers the
  wedge, the true boundary IS the arc around the bend vertex, the remover
  rightly refuses the collapse (uncovering guard), and the bridge is output.
  On two-sided lines the OTHER side's convex round fan traces the same circle
  and usually masks the wedge, but not always.
- **Demonstrated failures** (oracle = fine no-loop-removal):
  1. Planar line U-turn `[[0,0],[100,0],[0,2]]` (bearing turn ~178.9deg),
     dist=1000, tolerance=0: coarse clips 2,118 m^2 -- an ~11m boundary dent,
     over the 10m default tolerance at that radius.
  2. `__greenland_500k_polygon.json -buffer 15km` (polygon grow = SINGLE-sided
     trace, no masking fan): coarse output has **two spurious km-scale holes**
     (4-vertex chord-triangle slivers, at 80.1N and 70.2N) at default
     tolerance. Their at-radius vertices defeat the artifact-hole filter's
     distance classification (boundary max ~ r reads as "real hole").
  3. Construction emits ~130-146 fewer rings under coarse (gap-patch /
     exposure behavior changes downstream of the coarser joinPoints).
  Line fixtures otherwise show only aggregate drifts of ~1e-6 relative
  (m_loops hole counts stable), vs ~1e-8 for fine -- the damage is local and
  data-dependent, which is worse than uniformly visible.
- **If the ~10-17% is ever wanted as default**: the sound shape is
  exposure-gated coarsening -- emit the coarse bridge only when the wedge is
  provably interior, else the full arc. Shrinking
  `CLEAN_OUTLINE_BRIDGE_STEP` instead does not work: matching the
  1%-tolerance sagitta budget needs ~16deg steps, barely coarser than the
  default 11.25deg arc resolution, so the gain evaporates.

### Exposure-gated coarse bridges + remover clip budget (2026-07-02, prototyped and SHIPPED as default)

The gated form was prototyped the same day and holds up; it is now the
default construction. Two cooperating guards:

1. **Exposure gate** (`traceCleanOffsetSide` dip branch): at every dip, probe
   the full-resolution arc + tips against the source path (`wedgeIsExposed`;
   each probe uses its own radius with a 0.98 margin, erring toward
   "exposed"). Covered wedge -> emit `makeCoarseConcaveJoin`; exposed wedge
   -> keep the full arc (it is potential true output boundary -- only arc
   points can be, since every interior wedge point is within dist of the
   bend vertex). Probing with the FINE arc also keeps fan-apart gap-patch
   detection byte-identical to the old default. This alone fixes both
   demonstrated coarse-bridge failures (U-turn dent, greenland polygon
   spurious holes).
2. **Neighborhood clip budget** (`removeBufferRingLoopsIterative`): the gate
   is not sufficient -- collapsed coarse dips each legally clip up to the
   remover's per-collapse floor (the chord-to-arc lens is single-covered
   where only the fold's own winding spans it), and fold CLUSTERS (river
   bends) compound several near-floor accepts into one visible dent (102k
   m^2 on the innerlines 2km Sabine River cluster: accepts of 28k+20k+3k+1k
   at one spot, each individually legal). The remover now tracks accepted
   clip area in a radius-scaled grid (cell = max(1km, dist), dist recovered
   from the disk-relative fillFloor), keyed by the CLIP's own
   area-centroid (accumulated in the scanline sweep -- loop-bbox centers do
   NOT work: overlapping clips' loops can center kilometers apart), and
   refuses an accept that would push its cell past the floor. Worst-case
   neighborhood dent: 2x the floor (clips straddling a cell edge). Zero-clip
   collapses (the common case) skip the budget entirely. This also hardens
   the fine path's previously-theoretical same-neighborhood compounding gap.

Failed intermediate designs (do not re-tread): probing the coarse chords'
midpoints for lens coverage (never fires -- the fold's own winding covers the
lens pre-collapse; what matters is the remover's post-collapse accounting);
"one coarse dip per scan window" cluster rule (correct -- byte-identical
output at 2km -- but the win lives exactly in the clusters, so it kept none
of it); budget cells keyed by loop-bbox center (misses overlapping clips);
fixed 1km budget cells (polar-Mercator loop bboxes span millions of units ->
the old all-touched-cells accounting timed out the t_antarctica tests, and
harmless big-radius accepts exhausted budgets everywhere).

Results (vs the fine default; suite 3150 green): innerlines 2km 646 -> 581ms
(-10%), 10km 776 -> 682ms (-12%), greenland line 30km 1701 -> 1355ms (-20%).
Repro checks: U-turn exact, greenland polygon 15km keeps exactly 1 hole,
m_loops hole counts + drifts at fine level (~1e-8..1e-9), x_ne_sd 0
crossings. Innerlines 2km per-feature |area - oracle|: fine 267.8k m^2 total
/ worst feature -13.4k; gated+budget 271.6k / worst -34.5k (= the budgeted
floor, by design; was -118k with the gate alone). `coarse-bridge` remains as
the unguarded force-everywhere escape hatch.

## Flat caps (2026-12)

**Definition.** A flat-cap buffer is the area swept by a segment of length 2r that moves
along the path at a right angle to it and rotates at each bend: a band on both sides of
each segment, plus a wedge on both sides of each bend. The wedge on the inside of a bend
only matters if the segments on both sides of the bend are short relative to r. Without
it, a tight curve gets a series of separate "fingers" that depend on the placement of
its vertices.

**Failure mode.** The outline ring winds +1 around each band and outer wedge and -1
around each inner wedge. The -1 is normally offset by the two overlapping bands, but near
an end of the path the last band can be too short, leaving a total of 0. A flat-cap outline
equals the round-cap outline less a half disk past each end, so gaps can only occur
inside these half disks. `addFlatCapPatches()` adds the bands and wedges that extend into
them. Nothing is added if the path is straight near its ends.

**Closed lines** have no ends, so the micro-gap is always closed with round caps.

**Hole filter.** Distance from the path can't identify an artifact past a flat cap, so
holes there are also tested against the definition (`holeIsPastFlatCap()`).

**Validation.** Compared to the definition (built from separate polygons with shapely),
with `tolerance=0`: no differences for 1500 random planar lines, 600 lat-long lines at 60N
and across the antimeridian, and the open lines of `state_innerlines` at 1, 5 and 20km.
With the default tolerance, the output can differ by a large area near an end, because a
very small bend can sweep a large wedge past the end of the line. This is
desirable: wedges caused by wiggles smaller than the tolerance are left out.

**Cost.** Unnoticeable at typical sizes. The worst case is `tolerance=0` with a radius that
is very large relative to the segments (innerlines at 20km: 1.4s -> 10s; 0.4s -> 0.7s with
the default tolerance).

## One-sided buffers: winding-fill construction, no lobe-removal pass (current default)

One-sided line buffers (`left`/`right`, and the `offset-*` lines that build on
them) are built by the **winding fill**, run per feature
(`makePolylineBufferPerFeature` in `mapshaper-polyline-buffer.mjs`):

- The offset ring is a single continuous loop -- offset curve + end caps + the
  source path as the inner edge. Concave bends use the **dip-to-vertex** join
  (`mapshaper-path-buffer-v4.mjs`, the `opts.winding_fill && joinAngle < 0`
  branch): walk the incoming offset to its end, dip back to the original path
  vertex, then walk out the outgoing offset. No section splits, join-sector
  rings, or band-coverage audit.
- The dissolve keeps the nonzero-winding tiles of that construction
  (`getWindingTilesByShapeId`). The source path is spliced in as a coincident
  polyline so it cuts the rings and pins the buffer's inner edge to the path;
  the path layer is dropped after `addIntersectionCuts`.

**No wrong-side "lobe removal" pass runs.** Two removers were built and both
measured strictly *worse* than doing nothing (innerlines 1km left / NC/SC 2km
left):

| pipeline | innerlines dents | NC/SC buf×path crossings |
| --- | --- | --- |
| legacy section-split + band-coverage audit | 0 | ~1066 |
| **winding construction only (shipped)** | **21** | **447** |
| winding + topological flood remover | 4114 | 1103 |
| winding + per-tile geometric (complement-principle) vote | 4200 | 1172 |

The topological flood (`removeWrongSideLobes`, since deleted) walls itself at
the path and floods the buffered side; it both *under-keeps* (legitimate band
tiles at concave bends are topologically separated from the seeds -> ~4093
coverage dents) and *over-keeps* (the band and a wrong-side lobe stay connected
across a fold, so the flood leaks and the jagged kept/dropped boundary crosses
the path *more* than the raw construction). The per-tile geometric vote
(still used by the `offset-*` split pipeline, `getFrontTilesByShapeId`)
misclassifies band tiles right at concave bends, where the nearest-foot cross
product is ~0. Both failure modes are at the same hard cases (folds, concave
bends), so neither remover is viable. The residual wrong-side lobes that
survive on self-approaching paths (e.g. `s_NC_SC_border.json`) originate in the
offset construction and cannot be cleaned at the tile level without
reintroducing dents.

**Clipper2 review (no transferable fix).** Clipper2's offsetter
(`CPP/Clipper2Lib/src/clipper.offset.cpp`) removes spurious offset regions by
constructing concave joins as deliberately **negative**-winding regions
(`OffsetPoint`, the "is concave" branch inserts `[perp_k, vertex, perp_j]`)
and finishing with a **Positive**-fill union (`ExecuteInternal`). mapshaper
already replicates that exact 3-point dip, but:

- Clipper2 never offsets *one* side of an open path. `OffsetOpenPath` always
  offsets both flanks and caps the ends -- a two-sided closed polygon. The
  negative-region trick cleans concave spikes and over-shrink reversals in that
  two-sided result; it does not address one-sided wrong-side area.
- mapshaper's one-sided ring is already cleanly **positive** (verified: a
  positive-fill rule gives an identical result to the shipped nonzero rule, and
  a negative-fill rule empties the buffer). The wrong-side lobes are
  positive-winding excursions from *self-approaching path geometry*, not
  negative concave folds, so positive fill has nothing to discard.

The constructive takeaway: Clipper2's clean *two-sided* construction is the
solid building block. A robust one-sided buffer is best pursued as
clean-two-sided + a robust **path split** (the `offset-*` pipeline's basis);
the open problem there is tile classification at the medial axis where two path
strands are equidistant, not the construction.

### Why a topological path-split is *not* more robust than the winding fill

The natural alternative to the per-tile complement vote is a **per-component
flood**: treat the source path + end-cap "walls" as barriers, flood the
two-sided footprint across the remaining (non-path) arcs, and label each
connected component front or back. This is only correct if the path + caps form
a *watertight* divider -- every footprint region must be reachable from exactly
one side. A probe (since removed) measured this directly, and the idea fails for
a concrete, intrinsic reason. Three findings, on `__state_innerlines.geojson`
(1km) and `s_NC_SC_border.json` (2km):

1. **The two-sided construction has no coverage gaps on the centerline.** A
   centerline point is at distance 0 from the path, so a correct two-sided
   buffer must contain it. Dense sampling of every source segment found **0
   uncovered of 558,890** (innerlines) and **0 of 22,515** (NC/SC). The split's
   basis is sound along the path body -- dents come from the *one-sided*
   construction, not the two-sided one.

2. **A winding footprint is identical to the boundary-flood footprint.** The
   suspicion was that `PolygonTiler` (boundary flood, `getTileIdsByShapeIds`)
   drops self-overlap tiles that a winding fill would keep. It does not: for
   both NC/SC features the two footprints matched tile-for-tile (`wind-only 0`).
   `PolygonTiler` already assigns self-overlap tiles, so there is no footprint
   trick to recover.

3. **The divider is watertight along the path body but leaks at the ends.** With
   path + caps as barriers, the flood splits the body cleanly (NC/SC: 178/185
   and 689/692 path arcs are interior dividers with footprint tiles on both
   flanks) but every "detached" arc -- a divider gap -- sits at a path
   **endpoint**: open caps, and points where one feature's endpoint meets
   another's (a border junction). One flooded component then spans ~50% of the
   footprint (front + back joined through the gap).

The leak is **geometrically intrinsic** at those ends. Where a path is
near-closed or self-approaching (NC/SC shape 0's two open ends are ~1.5 km
apart at a 2 km radius, so the end caps overlap), the front and back bands
physically merge into one region of the plane; no path-based divider can
separate what is genuinely connected. This is the *same* geometry that produces
wrong-side lobes, and robust cap-sealing (marching the wall out until it clears
the band, `extendToExitBuffer`) does not change it. So the per-component flood
is no more robust than the shipped winding construction on exactly the hard
cases, and it is slower (whole two-sided buffer + split vs. one-sided
construction). The `offset-*` pipeline therefore keeps the **local per-tile
complement vote** (`getFrontTilesByShapeId`), which tolerates the merge by
classifying each tile by its own nearest-foot side rather than by connectivity.

## Approaches tried and rejected (do not re-tread without new ideas)

- Architectures that put fold/wedge coverage back into a single ring's
  winding (inline concave arcs, dip-to-vertex slits, wedge-arc
  double-cover splits, deferred "safe" splits): all fail at scale. A
  closed ring fundamentally cannot represent the union of swept bands
  once the path folds over itself: a fold-lens and a courtyard hole are
  boundary-identical but need opposite answers (the sweep pairing is not
  in the ring). Several of these passed every small fixture and the full
  test suite, then produced thousands of dents on
  `__state_innerlines.geojson` -- small-fixture green proves nothing
  here; always run `test/tools/buffer/audit.mjs` on innerlines.
- A topological per-component flood split for one-sided buffers (path +
  caps as barriers, flood the two-sided footprint, label components
  front/back): leaks where the path is near-closed/self-approaching or
  meets a junction, because front and back bands genuinely merge there --
  no divider can separate connected regions. Same hard cases as wrong-side
  lobes, and slower. See "Why a topological path-split is not more robust"
  above.
- Blanket protective band-quads at concave joins: correct but ~5x
  dissolve cost (tens of thousands of quads).
- Cheap local gates for which cuts matter (escape-angle thresholds,
  band-vs-radial crossing tests, fold-magnitude bounds): each pruned too
  little or reintroduced dents; coverage is nonlocal.
- Tile-level repair in the dissolve (re-adding unclaimed mosaic tiles
  that pass a coverage test): cannot fix the real cases -- the lost
  regions are never enclosed by construction geometry, so the mosaic has
  no faces there to restore. (The mosaic itself was exonerated: at every
  dissected dent, the constructed rings genuinely fail to enclose the
  region; `test/tools/buffer/diagnose.mjs` shows this per-stage.)
- An incrementally-maintained winding cursor in the audit's stabber
  (walking coverage state along the path instead of recomputing per
  stab): ~2x faster but caused a small, wobbling audit regression from
  floating-point drift at near-tangent crossings. Backed out; the shipped
  stabber recomputes base windings per stab in one pass over
  vertical-slab-indexed edges.
- Speeding up the stabber's winding seed. Profiling shows the stabber is
  ~90% of the audit's cost, and within it the per-stab cost is dominated
  by the winding seed: an upward ray that scans a full-height, width-r
  slab of edges (a north-south path piles its whole edge set into one
  slab; ~310 edge tests per stab at 1km on innerlines). At 1km ~78% of
  segments are at risk, so pruning the risk gate further is not available.
  Tried and rejected: (a) capping the seed ray at a few r instead of
  carrying it out to the ring bounding box -- ~2.4x faster but reintroduces
  9-16 dents on innerlines, because a far fold can cover the band and the
  seed must reach truly outside every ring (the nonlocal-coverage problem
  again); (b) a single outward ray along the band perpendicular indexed in
  a 2D grid, optionally with a coarse "skip empty blocks" layer -- exact
  and conceptually cleaner, but meandering paths make the ray cross a large
  mostly-empty bounding box, so it was at best ~10% faster (519 vs 583 ms)
  while adding a DDA and a coarse grid. The seed is an irreducible nonlocal
  query; no cheap, safe shortcut was found.
- A post-dissolve audit (construct without the audit, dissolve, then probe
  the clean dissolved polygon with ordinary point-in-polygon and patch
  dents) would delete the stabber's per-ring/winding machinery, but the
  patch step has to merge the band quads back into the shared-arc topology
  (a second, localized dissolve), trading the stabber's complexity for
  topology-merge complexity rather than removing it. Not pursued.

## Polygon buffers and source repair (2026-12)

Randomized tests compared buffers to a brute-force distance calculation. The
problems were not caused by the geodesic gap patches.

- **Shrinking polygons, shrinking holes, and growing polygons that have islands
  inside holes** now use a two-sided line buffer of the polygon's rings
  (`getBoundaryBandFunction`). Edges of this band that are inside the source,
  reversed, are the shrunken polygon. Edges outside the source are the grown
  polygon. The earlier inward offset (now only used by `band-method`) kept parts
  that should have vanished and lost parts of polygons with several rings.
- **Topological** buffers use the band around the unshared boundary.
- Simple grown polygons still use the one-sided clean outline, which is faster.
- **Source repair** (`mapshaper-buffer-source.mjs`): polygons that cross
  themselves, double back, share edges between parts or have overlapping or
  misnested rings are dissolved first. The methods above assume that a polygon's
  rings are its edges.
- **Antimeridian**: polygons that cross it, or that were divided there and are being
  shrunk, are converted to continuous longitudes (up to 540) before
  buffering. A ring that crosses the antimeridian has to be divided together with
  its holes, and the divided parts dissolved. `arcs.isPlanar()` guesses from the
  coordinate range, so `matchArcsToCRS()` overrides it.
- **Loop removal**: the clip limit scales with the square of the radius (the old
  30,000 m^2 limit clipped the caps of small buffers). Coverage uses the sign of
  the winding number, like the dissolve. Loops that were already removed in a pass
  don't count as coverage. Otherwise, two copies of a doubled-back line's tip
  could each be removed because the other one covered it.
- **Hole filter**: a ring-shaped hole with an island in it needs probes near its
  edges. Probes in the middle can all land in the island.

- **Dividing overlaps** (topological and fill-gaps): medial lines don't reach the
  end of a shared border, where the gap has no width, so the overlap there used to
  go to one polygon. `mapshaper-buffer-corner-cuts.mjs` adds a line that starts at
  the shared corner and follows the points that are equally far from both polygons.
  (A straight line along the bisector was less accurate: the first segment of a
  detailed coastline can point in any direction.) A line has to leave the overlap to
  have any effect.
- **Lat-long distances**: medial lines and tile owners are found in Mercator
  coordinates, because a degree of longitude is shorter at high latitudes. Buffer
  distances are multiplied by the local scale. `getBandedGrid()` uses a separate
  grid for each range of scales; with one grid, Antarctica made a buffer of the
  world's countries 7x slower.

Topological and fill-gaps output only overlaps where the source polygons overlap.
Use `-clean` first to remove these overlaps.

Not fixed: long lat-long edges (around 100 km) with a small radius can be
off by several percent of the radius.

## Validation procedure

1. `npm run build && npm test` (the m_loops hole-count tests are very
   sensitive to winding mistakes).
2. `test/tools/buffer/audit.mjs` on `__state_innerlines.geojson` at 1km:
   left/right x default/tolerance=0 must all report 0 failures.
3. The fixtures: `r_concave_join_dent*.json` (covered with the audit,
   dented with `no-audit` -- both locked in `test/buffer-test.mjs`);
   `b_open_loop.json` at radius 136654 left (planar) exercises the
   sustained-curvature risk class (area must be ~206289, not ~187820).
4. Differential matrices: one-sided outputs across the
   `test/data/features/buffer/` fixtures should differ from an
   unaudited/unfiltered run only by area increases (dent fills) and
   sliver-hole cleanup; left-of-path must equal right-of-reversed-path
   exactly.
5. `test/tools/buffer/phases.mjs` for cost: two-sided must be unaffected by
   one-sided changes; on innerlines at 1km the audit adds roughly +45%
   (the data is genuinely at-risk almost everywhere at that radius),
   ~+25% at 100m, ~0 on smooth data.
6. **Two-sided loop removal** (area-neutrality): compare `-buffer <r>`
   dissolved area against `-buffer <r> no-loop-removal` on
   `__greenland_merc.fgb` and `__state_innerlines.geojson` at 10/50km. Any
   drift is a loop-removal error; the current default is near-exact on
   Greenland but leaves ~1e-4 net drift (discrete lobe-clips) on innerlines
   -- see "Two-sided outline: self-overlap loop removal". Small fixtures pass
   trivially; the innerlines mesh is the discriminating case.

## Offset lines (`offset-left` / `offset-right`)

`-buffer ... offset-left|offset-right` on a polyline layer outputs a **line**
layer: the outside edge of the one-sided buffer polygon (the offset curve),
with the round caps removed and the ends squared off perpendicular to the
path endpoints. Implemented by `makeOffsetLines` in
`mapshaper-polyline-buffer.mjs`; wired in `mapshaper-buffer.mjs`
(`offset_left`/`offset_right` map to a one-sided `left`/`right` build).

Construction reuses the **split** one-sided pipeline (the better basis for
offsets, see below):

1. `buildSplitBufferDataset` builds, per feature, the two-sided buffer rings
   plus a coincident path "wall" (the source path extended past each open end
   so it cuts the round caps boundary-to-boundary), both tagged `__bufsrc`.
2. One `addIntersectionCuts`; `getPathArcsByShape` recovers each shape's
   directed path arcs by `__bufsrc`.
3. Per shape, `getFrontTilesByShapeId` keeps the requested side and the rings
   are dissolved (`pathfind('dissolve')`) to boundary rings.
4. The boundary of a one-sided buffer polygon is `offset curve + caps +
   path edge`. The path edge is dropped by a **topological arc-id filter**
   (`extractNonPathRuns`: keep maximal runs of arcs not in the shape's path
   set). The remaining caps are trimmed **geometrically** (`trimCapVertices`:
   drop run-end vertices that fall outside a path endpoint's perpendicular
   line, computed in local meters). A ring with no path arc is the offset
   loop of a closed source ring and is kept whole.
5. Runs are emitted as `LineString`s (basic cleanup only: zero-length runs,
   including caps that trim away entirely, are dropped).

**Why the split pipeline, not the winding fill.** Both one-sided methods
splice the path in as coincident arcs, so either could support the path-edge
filter. The split method is the better basis because the offset curve *is*
its well-tested two-sided outline restricted to the front side, so it carries
fewer wrong-side lobes, and it builds one whole-dataset topology rather than
the per-feature winding pipeline. Crucially, **offsets are far cleaner than
the one-sided buffer audits suggest**: most residual wrong-side artifacts fold
back along the path edge, which the path-edge filter discards for free. On
`__state_innerlines.geojson` at 1km the one-sided buffer audit flags ~73-134
wrong-side lobes, but the extracted offset line crosses the source path only
**once per side**.

**Validation** (locked in `test/buffer-test.mjs`, "offset-left /
offset-right options"): output is a line, not a polygon; on a planar L-path
the left (concave) offset is exactly `[[0,10],[90,10],[90,100]]` (square ends,
no caps) and the right (convex) offset rounds the corner on the radius-r arc;
a straight path gives a clean parallel offset; offset-left+offset-right
together and offsets on non-line layers are rejected. For manual inspection,
overlay the offset against the source paths (`kind:"offset"` vs `kind:"path"`)
as in `buffer-inspect/offset_{left,right}.geojson`.

Known gaps: antimeridian splitting is not applied to offset output yet (local
data is unaffected).

A line that hooks back at its end can lose its entire offset, e.g. planar
`[[0,0],[30,0],[30,5],[25,5]]` (x1000) with `-buffer 4000 offset-left` (2026-12).
