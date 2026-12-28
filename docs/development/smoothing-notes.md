# -smooth and -filter-detail notes

How `-smooth` works, and how its constants were chosen. User documentation is in
`docs/reference.md`.

## The filter

Code: `src/smooth/mapshaper-smooth-algos.mjs`

A path is treated as a set of signals (its coordinates) that vary with distance along the
path. Smoothing is a low-pass filter of these signals.

**Calibration.** The distance parameter is approximately the largest displacement of the line
at sharp features, such as acute bends. It is not a strict limit: a tall, narrow spike can be
displaced by about its own height. In frequency terms, detail with a wavelength of about
`KERNEL_STRENGTH` (5) times the distance is reduced by half (-6 dB), and finer detail by more.
`KERNEL_STRENGTH` only affects the width of the kernel. Corner detection, output sampling,
the prefilter and the removal of small islands depend on the distance alone.

**Method.** Each point is a weighted least-squares fit of a second-degree polynomial to the
points around it. A plain weighted average pulls bends inward; the quadratic term corrects
this. There are two kernels:

- `gaussian` (the default, and the only documented one). This is a Savitzky-Golay smoother.
- `paek`, an exponential kernel (Bodansky et al. 2002), used by ArcGIS. With the quadratic
  term, its results are only slightly different.

If there are too few points for a fit, the weighted average is used.

**Strength and curve exaggeration.** The gain multiplies the quadratic correction: 0 is a plain
average, 1 is the full correction, and more than 1 exaggerates curves. A stronger filter has a
larger correction, so the same gain has more effect. This is by design.

**Tapered weights.** The weight at the edge of the window is subtracted from all weights, so
they reach zero there. Otherwise, vertices entering and leaving the window cause small jumps,
which the quadratic fit amplifies into visible kinks.

**Lat-long data** is smoothed as geocentric x, y, z. Averaging degrees would distort shapes
toward the poles. Geocentric coordinates also need no special handling at the poles or the
antimeridian. Distances along the path are great-circle distances.

**Ends of open paths.** The path is extended by reflecting it through its endpoint. This keeps
the endpoint exactly in place, and the curve leaves it smoothly. With a one-sided window, the
end was pulled inward, and moving it back left a long, kinked last segment.

**Rings.** If the window is wider than half the perimeter, a ring shrinks toward a point (or
becomes a circle, once its area is restored). So the scale is limited to
`MAX_RING_SCALE_FACTOR` (0.42, or 1 / (2 * `WINDOW_RADIUS_FACTOR`)) of the perimeter. Smaller
rings lose some area, which is restored by scaling them around their centroid. Neither step
has a noticeable effect on large rings.

**Output vertices.** The curve is sampled densely, and then thinned in one pass. A vertex is
kept where the curve has turned by a given angle since the last one. This limits the angle
between segments, which Douglas-Peucker doesn't do. Long, gentle bends turn slowly, so a
vertex is also added where the segment would be too far from the curve (estimated as chord *
turn / 8).

**Rescanning.** When `refineBounds()` and the corner filter remove an item, they continue from
just before it instead of starting over. The result is the same. Starting over took quadratic
time, and hung on large rings with vertices farther apart than the smoothing distance.

## Corners

Code: `src/smooth/mapshaper-smooth-corners.mjs`

Many boundaries combine natural curves with straight, surveyed lines. Smoothing would round
the corners of the straight parts. So corners next to straight runs are found and kept in
place, and the parts between them are smoothed separately.

A corner has to pass two tests: the turn has to be sharp and concentrated near the vertex, and
there has to be a straight run beside it. The second test removes spikes along coastlines.

Most false corners were on coarse or simplified coastlines, where a gentle curve is made of a
few long segments that look like straight runs. The thresholds were chosen to prevent this:

- `STRAIGHT_DEV_FACTOR` (0.02): how far a straight run can be from its chord, as a share of the
  chord's length. This allows a curve of about 9 degrees. It was lowered from 0.03 (about 14
  degrees) after a coastline island got false corners at both ends of a stretch that curved by
  about 10 degrees. Distance from the chord is used, rather than the sum of the turns, so
  that a ragged but straight border passes.
- `PIN_TURN_RATIO` (5): a corner has to turn at least this many times as much as the run beside
  it. This only affects corners of less than about 46 degrees.
- `MIN_PIN_RUN_LEN_FACTOR` (2): a run has to be this many times as long as the smoothing scale
  to keep a corner. At a factor of 1, runs of one or two segments passed.
- `MIN_RUN_RADIUS_FACTOR` (3): the tightest curve in a run that is copied without smoothing. At
  a factor of 1, a short run could turn by 57 degrees, so ordinary coastline passed. At 3, it
  can turn by about 19 degrees.

**Automatic corner bias.** If the median segment is longer than `AUTO_BIAS_RATIO` (0.15) of the
smoothing distance, the window for measuring turns contains too few segments, and ordinary
bends look like corners. Corners are then detected as if the distance were larger. This only
removes corners. Corners beside long straight runs are kept.

**`corner-bias=`** changes the distance used for finding corners, and not the smoothing. For
example, `corner-bias=-1 1km` finds the same corners as a distance of 2km. Thresholds that are
angles or ratios don't change.

**Straight runs that end in a small jog** (e.g. where a surveyed border meets a coast) need a
separate test, because the turn is spread out by the window. This test uses the turn at a
single vertex. It only applies to open paths.

## Detail filter

Code: `src/paths/mapshaper-detail-filter.mjs`

This removes small, intricate features (jetties, narrow inlets) before smoothing. The rest of
the line keeps all of its vertices, because smoothing works better with more detail.

1. Vertices are removed in the order of weighted Visvalingam simplification, but only if the
   new segment is no longer than the detail distance. Thin features are removed from the tip
   inward, which finds the shortest segment that cuts each one off.
2. If a spike has long, bare sides, the vertices at its base are never removed in step 1. Pairs
   of these that are very close together are joined. (Joining vertices that are farther apart
   could make the line cross itself.)
3. A cut is only kept if the original path was convoluted (at least `tortuosity` times as long
   as the new segment). Otherwise, the original vertices are restored.

**Roundness.** Path length divided by segment length can't tell a needle from a round loop. A
ring starts and ends at the same place, so its ratio is infinite, and whole small islands were
removed. So a loop is protected if its area divided by its perimeter is at least `roundness`
times the detail distance. (For a circle, area divided by perimeter is half the radius.)
