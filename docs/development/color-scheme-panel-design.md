# Color Scheme Panel Design

A GUI front end to `-classify` for polygon fills: sequential, diverging and
categorical color schemes, with user-editable ramps. It also colors the fill
and stroke of circles (see `circle-style-design.md`).

## Decisions

- **Placement.** A separate popup panel, opened from a "Palettes" button
  on the Fill row of the polygon style panel. The style panel is already long
  (stroke, fill, patterns, glow, presets) and the scheme editor plus its
  data-mapping controls would roughly double it.
- **Style panel indicator.** While a scheme is applied, the Fill row's swatch
  and hex field are replaced by a strip of the class colors and the field name.
  Clicking the strip reopens the scheme panel; a × removes the scheme and
  returns to a single fill. Fill opacity, stroke and the other rows keep
  working. If the stored scheme no longer matches the data (a hand-edited
  fill, a changed field), the strip shows a "modified" state.
- **Tabs.** Sequential | Diverging | Categorical (Diverging is still to
  come). Each tab keeps its own scheme while the panel is open, so switching
  back finds it as it was; the switch is part of the same undo step.
- **Live preview, one undo step per panel session.** Edits are applied to the
  map as they are made. Everything done while the panel is open becomes one
  undo step and one `-classify` command in the session history.
- **Explicit colors in commands.** The panel runs `-classify` with fully
  resolved hex colors, e.g.
  `-classify field=pop quantile classes=5 colors=#344a72,#9a4c64,...`.
  The history is readable and replays exactly, independent of how the ramp
  was built. CLI users get the same interpolation, which is `-classify`'s
  default.
- **Editing a preset makes it custom.** Pinning any tile of a preset switches
  the palette menu to "Custom". The preset's two end colors become end pins,
  the edited tile becomes a third pin, and the other tiles are interpolated.
  Choosing the preset again from the menu restores it.
- **Whole-layer scope.** `-classify` has no `ids=` option, so a scheme applies
  to every feature even when some are selected. The panel says so.

## Ramp model

A custom ramp is a list of pins, `[{t, color}]`, where `t` is a position from
0 (left end) to 1 (right end). Pins are stored by position rather than tile
index so they survive changes to the swatch count.

- Both ends are always pinned. Their colors can change; they cannot be
  unpinned.
- To resolve a ramp to `n` tiles, each pin snaps to tile
  `round(t * (n - 1))`. When two pins land on one tile, an end pin wins,
  otherwise the pin closest to the tile's own position wins.
- Unpinned tiles are interpolated in OKLCH between the nearest pinned tiles
  on either side, by tile index.
- Pinning tile `i` adds (or replaces) a pin at `t = i / (n - 1)`. Unpinning
  tile `i` removes the pins that resolve to it, except end pins.

The pure helpers are in `src/color/color-ramps.mjs` (`resolveRamp`,
`getPinnedSlots`, `setRampPin`, `clearRampPin`) and are exposed to the GUI
through `internal`.

### Why OKLCH

Ramps are interpolated in OKLCH, the polar form of OKLab: lightness, chroma
and hue are each interpolated on their own, so each changes by equal steps
from tile to tile. Hue takes the shorter way around the color wheel. A gray
end (chroma below 0.002) takes the other end's hue, so white-to-blue stays
blue.

A straight line through OKLab (the first version) also steps lightness
evenly, but between two hues it cuts across the middle of the color wheel:
midpoints lose chroma, and hue changes unevenly. RGB interpolation gives
muddy, dark midpoints; CIELAB bends blue-to-white ramps toward purple.

Equal hue steps mean a ramp passes through the hues between its ends -- navy
to yellow goes through teal and green, cream to green through tan and olive.
A user who wants a different path pins a middle tile.

OKLCH colors can fall outside sRGB. They are brought in by reducing chroma at
the same hue and lightness (a binary search for the most chroma the gamut
has there), so hue is kept first, then lightness, and chroma gives way.

Pinned colors are fixed, so steps can still differ in size from one segment
to the next. Evening those out would mean moving pinned colors, which the
model doesn't do.

`-classify interpolation=oklch` uses the same method. An `interpolation=oklab`
option for the straight line was removed once the panel moved to OKLCH.

### Vibrance

The sRGB gamut holds little chroma near black and white, and much more at
mid lightness. Equal chroma steps between a dark end and a light end (both
necessarily low in chroma) therefore leave the midtones far duller than the
gamut allows.

Vibrance adds a fixed amount of OKLCH chroma to every color of the straight
OKLCH interpolation between each pair of pinned tiles, dark end included.
The amount is absolute, so the boost looks about the same at every hue.

Pinned tiles get vibrance as far as the gamut has room at their own
lightness and hue; where a pinned color reaches the edge of the gamut it
just stops changing. Its lightness never moves, and it is never marked as
adjusted. Grays are left alone. The pin keeps the user's color, which is
what the picker shows when the tile is edited. Interpolated tiles that
leave the gamut are fitted to it (see below).

With vibrance 0 this is the straight interpolation, which is the default in
the GUI (slider 0-0.09) and on the command line.

### Hue path

Hue takes the shorter way around the color wheel between two pinned colors.
Some schemes cover more than half the wheel, so a toggle button (next to the
vibrance slider) sends every segment of a custom ramp the long way around
(`hue: 'longer'` in the interpolator's options; no CLI option, since the
panel passes `-classify` its final colors). A segment with a gray end has no
hue to go around from and isn't affected.

### Lightness shift for vibrance

The gamut has little room for chroma near white, so a light end often gains
less chroma than the tile next to it, and the step between them then looks
larger than the others. To offset this, the tile next to the lighter end
moves toward it in lightness:

    L_2 = L_lin + k * max(0, gain_2 - gain_end)

where each gain is the chroma actually gained (as far as the gamut has room
at the straight interpolation's lightness), and the shift stops at the end's
lightness. If the light end takes the full boost, there is no shift. A white
or gray end gains nothing, so the next tile gets the whole shift. The other
tiles are evenly spaced in lightness from the shifted tile to the darker
end. k is 0.2, set by eye with a temporary slider.

Earlier versions:

- Vibrance went to a "reference color" next to the end with less chroma,
  with the other tiles on a line from it to the other end. That left the dark
  end of ramps like Oranges too dull.
- A first attempt lightened the tile next to any near-white end, whether or
  not vibrance was on; testing showed the imbalance came from vibrance.
An earlier version added vibrance along an arch, c_lin(t) + vibrance *
(4t(1 - t))^shape, with a Shape slider; the flat version above looked better.

A first version filled a share of the room left in the gamut at each tile.
That traced the gamut's outline rather than a smooth curve: on a navy to
cream ramp, the tile nearest the lime cusp (where the gamut is very wide)
reached 0.186 chroma while its neighbors had 0.08-0.11, and stood out.

### Fitting to the gamut

An interpolated color outside sRGB keeps its hue. Its lightness may move up
to 0.05, and up to 20% of the lightness step between tiles in that segment,
to where the gamut has room for more of its chroma. Within that range it
takes the lightness that brings it closest to its ideal color, by a color
difference that weights lightness twice as heavily as chroma,

    (2 * dL)^2 + (chroma lost)^2

since viewers notice lightness differences more, and even lightness steps
matter more than even chroma steps. Chroma is then reduced to fit. Where the
gamut gains little chroma with lightness (dark cyans, for instance), this
moves lightness very little and the color is mostly dulled instead.

Tiles moved by more than 0.003 in lightness or chroma are marked with a red
triangle under the tile, where pinned tiles have a dot; its tooltip gives the
lightness shift and the chroma lost.

Where the gamut is tight, clipped tiles fall behind their boosted neighbors,
so large vibrance values can make one tile stand out. The boost is not
capped automatically: the marks show where this happens, and lowering
vibrance until they go away removes it.

Compared with Björn Ottosson's
[sRGB gamut clipping](https://bottosson.github.io/posts/gamutclipping/)
(2021): `oklchToRgb()` is his constant-lightness method, and
`fitLightness()` makes the same trade as his adaptive methods (a little
lightness for more chroma), but with a cap on the lightness shift, which
keeps the lightness steps of a ramp even. His projections have no such cap,
and are meant for clipping the pixels of images, so we don't use them. His
analytic gamut intersection (from an approximation of the gamut's cusp)
could replace the bisection in `findMaxChroma()`, but that search is
already cheap (about 0.13 µs). The cost of fitting is the many searches
`fitLightness()` makes per color (about 8 µs for a color outside the
gamut). If continuous `-classify` output on large layers needs to be
faster, sampling each interval into a lookup table would do more.

## Layer record

The panel needs to know which scheme produced a layer's fills, both to show
the strip and to reopen the editor in the same state. `-classify` writes only
the final colors, so the GUI keeps a small record on the layer, roughly:

```js
lyr.classify = {type, field, method, n, preset, pins, nullColor}
```

It must be covered by undo/redo along with the fill values. How undo snapshots
layer properties still needs to be checked before this is built.

See `layer-metadata.md` for the limits of the current record (a GUI-only
`WeakMap`, see Status) and the deferred design for persistent layer metadata.

## CLI additions

- `interpolation=oklch|rgb` on `-classify`. It affects interpolation
  between user colors in `colors=`, `stops=` and `continuous` output.
  Numeric `values=` are unaffected. The default was `rgb` at first, so that
  existing outputs wouldn't change, and became `oklch` in v0.8.0 (see
  `raster-palette-design.md`); `interpolation=rgb` gives the old colors.
- `vibrance=` (0-1) on `-classify`, for `oklch`, scaled to OKLCH chroma
  (1 adds 0.09, the top of the panel's slider); not available with
  `interpolation=rgb`.
- `pivot=`, `pivot-range=`, `no-pivot-class`, `pivot-class` and
  `classes=lo,hi` for diverging schemes (see Diverging schemes).
- With `continuous`, N colors give N-1 intervals (see Continuous ramps).
- Possibly later: placeholder slots in `colors=` (e.g. `#334,*,*,#fd5`) to
  express pinned ramps on the command line.

## Categorical schemes

A categorical scheme is a palette of swatches, of which the first n are used
on the map: a categorical preset (batlowS by default), or a custom list.
The panel shows the whole palette, with a bar under the swatches in use.
Dragging a swatch moves it in the palette; dragging one into the swatches in
use pushes the last of them out of use, and dragging one out brings the
first unused one in. The shuffle button puts the whole palette, used and
unused, in a random order. A preset that is moved or shuffled keeps its name
(the scheme stores the new order as indexes into the preset's colors), and
choosing it from the menu puts it back in order. Editing a swatch makes a
custom list of the palette's colors; one that grows past them goes on with
Tableau20 colors it doesn't have. There are no pins and no interpolation.

Two methods:

- **Categories** (`-classify method=categorical`): each unique value of a
  text or number field gets a swatch, in the order the values first appear,
  which is the order `-classify` uses. If there are more values than
  swatches, they share swatches in turn; a tile's tooltip lists the values it
  colors. The swatch count is capped at the number of values, and choosing a
  field resets it to that number (up to the palette's size). The panel gives
  `-classify` one color per swatch, and `-classify` now repeats a `colors=`
  list that is shorter than the categories, so the command stays short for
  fields with many values.
- **Non-adjacent** (`-classify method=non-adjacent`): no field; neighboring
  polygons get different colors. This takes over from the style panel's old
  Random fill button.

The swatch count goes up to the palette's size (20 for custom lists).
Non-adjacent starts with 5. Palettes of more than 12 swatches are drawn in
two rows.

## No-data color

A "No data" row (a chit and a hex field, with the number of features it
applies to) sets `-classify null-value=`. Its default is `-classify`'s own,
`#eee`, and then the command leaves the option out. Both tabs share the
color, and non-adjacent schemes, which have no field, hide the row.

No data is what `-classify` treats as missing: for sequential schemes, any
value that isn't a finite number; for categorical schemes, null, undefined,
empty strings and NaN. `-classify` used to make an empty value a category of
its own, which would have given it a swatch; categories found from the data
now leave empty values out, so that they get the null value.

## Diverging schemes

A diverging scheme is two sequential schemes back to back around a pivot
value, optionally sharing a neutral class at the pivot. The classification
is in `src/classification/mapshaper-diverging.mjs` and
`getDivergingClassValues()` in `mapshaper-classify-ramps.mjs`; the panel's
Diverging tab uses the same layout function (`internal.getDivergingLayout`).

### Model

- **Pivot value**: a number, `median` or `mean`. Default (`auto`): 0 if the
  data has both negative and positive values, otherwise the median. The
  panel always shows it, since the default is a convenience, not a guess at
  the map's meaning.
- **Neutral (pivot) class**, on by default. It straddles the pivot and takes
  the center color. Its range is either given (`pivot-range=-1,1`) or
  automatic: one class wide, centered on the pivot -- half a step either
  side for equal interval and nice, and for quantile and hybrid the share of
  features one class holds, taken from those nearest the pivot (the range
  reaches halfway to the next value out, so no value sits on its edge).
  With the neutral class off, the pivot is a break, and features equal to
  the pivot go to the upper side, as with other breaks ([lower, upper)).
- **Classes per side.** Each side is classified on its own data with the
  chosen method, so quantile and equal interval stay exact within a side
  even when the pivot is set by hand. `classes=N` (the total, including the
  neutral class) gives the two sides classes of the same size:
  - equal interval: one step for both sides, the largest that gives N
    classes, so the longer side's classes reach just to the end of its data;
  - nice: of the nice steps (1, 2, 2.5, 5 x 10^k) near that step, the one
    whose total comes closest to N;
  - quantile, hybrid: the side classes are split in proportion to each
    side's feature count, each side with features getting at least one.

  The side with less data gets fewer classes. `classes=lo,hi` sets the
  counts directly (with nice, the nearest nice step can change them). The
  default is 7 classes (6 with `no-pivot-class`), or the length of a
  `colors=`/`values=` list.
- **Colors and truncation.** With K classes on the longer side, the scheme
  is built with 2K+1 colors (K per side and the center), and the shorter
  side drops its outermost colors, so the nth color from the pivot means the
  same thing on both sides. Presets use `getColorRamp(name, 2K+1)`: the
  ColorBrewer set for K <= 5, the d3 interpolator beyond. A `colors=` list
  with an odd count has its middle color as the center; with an even count,
  the center is interpolated between the middle two. Each half of a list
  is interpolated separately, center outward. `invert` builds the colors
  with the sides swapped and reverses them.

### CLI

```bash
-classify change colors=RdBu pivot=0 classes=7 quantile
-classify change colors=RdBu pivot=0 pivot-range=-0.5,0.5 classes=3,3 equal-interval
-classify income colors=#b35806,#f7f7f7,#542788 pivot=median classes=4,6
```

- `pivot=` (or `pivot-range=`) turns on diverging classification;
  `no-pivot-class` drops the neutral class, and `pivot-range=` sets its
  range (with `pivot=` defaulting to the middle of the range).
- A `colors=` list with one color per class is used as given when the two
  sides have the same number of classes, or when `classes=lo,hi` is given;
  otherwise it is treated as a ramp with its center at the pivot.
- The panel passes `pivot=`, `classes=` and all 2K+1 of its tile colors.
  -classify finds the same K from the data, so the list is its full ramp,
  used as given (no interpolation), and it takes the same tiles for the
  classes as the panel shows in use.
- `breaks=` works with `pivot=`: a pivot at a break divides the classes; a
  pivot inside a class makes that class the neutral class (an error with
  `no-pivot-class`). `pivot-range=` can't be combined with `breaks=`.
- `invert`, `null-value=`, `precision=`, `outer-breaks=` and
  `interpolation=`/`vibrance=` work as before, and `continuous` (see
  Continuous ramps). `stops=` and the categorical methods are rejected with
  `pivot=`.
- A message reports the pivot and the classes on each side, before the
  usual table of class ranges.

### Panel

- A Diverging tab between Sequential and Categorical. The scheme keeps the
  layout -classify will find (`scheme.layout`, refreshed by
  `updateDivergingLayout()` after each change and when the panel opens).
- Presets are the ColorBrewer and Crameri diverging schemes (RdBu by
  default); the preset menu on each tab groups presets by source, from
  `getColorSchemeGroups()`. A custom ramp has
  pins at both ends and at the center (t = 0.5), which stays pinned; each
  half is an OKLCH ramp, with vibrance. There is no long-hue option: each
  half runs from a low-chroma center, where the hue path makes little
  difference.
- Tiles: 2K+1, low side, center, high side. A bar under the tiles marks the
  ones classes use: the shorter side's outer tiles have none, and without
  a pivot class there is a gap at the center. Each tile in use has its
  class's data range as a tooltip.
- Data mapping: pivot (Auto, Median, Mean or Value, with the resolved value
  shown, and the number of features on each side below), the pivot class
  switch, Sides (same class size, with a total of classes; or the same
  number per side), and the count.
- Not yet: `pivot-range=` (the panel's pivot class is always automatic).
- Later: a small histogram or strip plot with the pivot and breaks, which
  could also let the pivot be dragged.

### Edge cases

- All the data on one side of the pivot: that side gets every class, with a
  warning.
- A neutral range that covers all the data, or crosses its min or max.
- A side with fewer distinct values than classes (quantile especially).
- `classes=N` with a neutral class and an even N.
- A pivot outside the data's range: every class is on one side.

### Phases

1. Classification core: pivot resolution, neutral range, per-side breaks for
   each method (pure functions, unit tested). Done.
2. Diverging color assignment: ColorBrewer sets, interpolation, truncation.
   Done.
3. CLI options, messages, docs and tests. Done.
4. GUI model and panel, browser tests. Done.
5. Continuous diverging ramps (see Continuous ramps). Done.
6. Later: distribution plot, keys.

## Continuous ramps

Unclassed colors for sequential and diverging schemes, with -classify's
`continuous` flag: the tiles become control points, and each feature's color
is interpolated between the two around its value.

### How -classify places the colors

- The colors sit at the class breaks: the first at the data's minimum, the
  last at its maximum, the inner ones at the breaks the method finds. A value
  between two breaks is interpolated between their colors. So the method
  still matters -- it places the control points in the data (equal interval
  gives a linear ramp, quantile one that evens out the histogram).
- Change: with `continuous`, a list of N colors gives N-1 intervals by
  default, so each color is a control point, used as given. (Before, N
  colors made N classes and N+1 colors, re-interpolated from the list.)
- The panel passes `continuous classes=N-1` and its tile colors
  (interpolated in OKLCH, the default). Not `vibrance=`: the tiles already have it, and the interpolation
  between them would add it again.

### Panel

- An icon toggle beside the reverse button (pressed state like the long-hue
  button's), with a gradient icon: a rounded rectangle filled from
  transparent to the icon color. Tooltip "Continuous colors (unclassed)".
  Shown on the sequential and diverging tabs, presets included.
- A gradient bar (about 12px) over half-height tiles (about 14px), which stay
  clickable and pinnable as the control points. Each stop is under the
  center of its tile, with the end colors held over the outer half-tiles.
  The gradient is built from samples of the same interpolator -classify uses
  (about 6 per interval), not a CSS `in oklch` gradient, whose gamut mapping
  differs.
- Tile tooltips give the data value at each stop ("1806 (min)", "2016",
  "5434 (max)").
- The gradient's extent shows which tiles are used, so the black bar is not
  drawn in this mode.
- Starting the mode with 5 or more stops: with 2-3, vibrance and the long hue
  path show only at the stops, since -classify interpolates directly between
  them.

### Diverging

- -classify takes `pivot=` with `continuous`.
- The center color is never a stop of the interpolation. Each side is its
  own gradient, of its own tiles only: a side with m classes becomes m
  intervals, with m + 1 tiles from the one next to the center outward. So
  each side has one more tile than in the classed layout (K = the longer
  side's m + 1), and a side with data always has a gradient of at least two
  tiles.
- The pivot class is off by default in this mode. Off, the center tile is
  unused (as in the classed layout without one), and the two gradients meet
  at the pivot, each starting at its own first tile, so there is a step
  there. The panel draws two bars with a gap at the center tile.
- On, the pivot class is a discrete class outside the interpolation: a flat
  band of the center color across its range, and the two gradients start at
  its edges.
- The panel keeps the switch's setting for each mode, so that turning
  continuous on and off doesn't lose it. On the command line, `continuous`
  has no pivot class unless `pivot-class` (a new flag, the opposite of
  `no-pivot-class`; automatic range) or `pivot-range=` is given; classed
  output keeps its pivot class by default. The panel always passes one of
  the two flags.
- A list of colors still has the center color in the middle (2K+1 colors),
  so the same list works in both modes; without a pivot class the center
  color is ignored.
- Equal interval and nice: the sides end at the pivot (or the band's edge)
  +/- K steps, not at the data's min and max, so that equal distances from
  the pivot get equally strong colors; the shorter side's gradient stops
  partway between two tiles, at the end of its data. Quantile and hybrid
  sides run to their own data extents, as in the classed layout.
- A side with no data: no gradient on that half, and the ramp is the other
  side's gradient alone.

### Other changes needed

- The layer record checks that every fill is one of the scheme's colors,
  which interpolated fills aren't. Keep a fingerprint of the fills (a hash
  of the fill column) when the scheme is applied, and check that instead.
- The style panel's strip and the palette button show the gradients rather
  than blocks, end to end: each gradient runs from its first stop to its
  last, without the flat half-tiles of the panel's bar, and a pivot class
  takes a tile's width.

## Preset ranges

Some presets end in near-black or near-white (davos, oslo, batlowW), which a
map may not want. A sequential or diverging preset can use part of its ramp:

- `scheme.range` is `{start, end, base}`, 0-1 in the preset's own direction,
  so reversing a preset doesn't change it; null means the whole ramp. The
  tiles are evenly spaced over the range, and changing the number of colors
  resamples within it. The panel sends the tile colors in `colors=`, so
  `-classify` needs nothing new (its `stops=` option does the same thing on
  the command line, but not with `pivot=`).
- Trimming one tile's width off each end and taking two colors away leaves
  the other tiles as they were: davos at 5 colors over 1/6-5/6 is the
  7-color davos minus its first and last colors. (An earlier × button on
  the end tiles did this in one click; it was dropped as the range handles
  do the same and more.)
- ColorBrewer's 3-9 color sets are hand-picked, not samples of d3's
  interpolators (a channel can differ by 40 or more), so a range over one
  of them would change all its colors. `base` is the number of tiles when
  the range was first narrowed; `getColorRampSection()` interpolates
  between the colors of the set of that size, if the preset has one, and
  otherwise uses the preset's interpolator.
- In the vibrance row (which presets don't otherwise use), a strip of the
  whole ramp, shaded outside the range, with a handle at each end. Handles
  drag, and a double-click restores the whole ramp. They took arrow keys
  once, as the interface's only tab stop; that was dropped, since the
  interface is pointer-only (see `www/page.css`). The range keeps at least 10% of the ramp.
- A diverging range is trimmed the same amount at both ends, so the center
  color stays at the pivot. Diverging tiles can't be removed, since the
  number of tiles follows the classes on each side.
- Choosing another preset, or editing a tile (which makes a custom ramp),
  clears the range.

## Custom breaks

The Breaks row has the method's menu in its left column and a Customize
button in its right (categorical schemes keep a full-width Method menu and no
button). Customize opens a dialog to the left of the panel
(`gui-class-breaks-dialog.mjs`): a 40-bin histogram of the field (linear, or
log when the data are all above 0), a triangle under it at each break, and
under that the classes from low to high: a stack of color tiles (gradients
for continuous colors, from `getBreakClassSwatches()`), each with its number
of features, and at each boundary between two tiles a rule out to a field
with the break's value. Typing a value or dragging a triangle (or arrow
keys on a focused triangle) moves a break, and the map follows as the panel
applies each change.

- A scheme with custom breaks has `method: 'breaks'`, `breaks`, and
  `baseMethod`, the method they started from. The menu shows a Custom entry
  while the breaks are custom; choosing a method drops them. They are also
  dropped by a change that leaves them with nothing to mean: a new field,
  pivot or pivot class, or switching between classes and continuous colors.
- The command is `method=breaks breaks=...`, which `-classify` already takes,
  with or without `continuous` and `pivot=`. A continuous scheme's breaks are
  its inner stops; its ends stay at the data's min and max.
- A new number of colors keeps a sequential scheme's custom breaks
  (`resizeBreaks()`): a break is added at the median of the class with the
  most features, and the one between the two neighboring classes with the
  fewest features between them is taken away. A diverging scheme's breaks go
  back to the method's, since its number of classes is split between the
  sides.
- Diverging: the breaks are those of the layout. Without a pivot class the
  pivot is one of them, and stays put (a grey triangle and a disabled field).
  With one, its edges move, but stay on their own sides of the pivot, which
  is drawn as a dashed line. The command gives the pivot as a number
  (`scheme.breakPivot`, rounded as `-classify` rounds the breaks, so that it
  is still one of them).
- A break stays between its neighbors and within the data's range. A dragged
  break goes to the roundest value within half a pixel of the pointer
  (`getRoundestNumber()`).

## Exporting a palette

An Export row at the bottom of the panel has a button for each format, so
there is no format to choose in a second step (an Import button can join
them). Each saves a file named for the layer and field (`counties-pop.cpt`).
Both formats have the scheme as applied to the data: its class breaks or
stops, not just its colors. The formatting is in `gui-color-scheme-export.mjs`,
apart from the panel, so that a command could use it later.

- Both start from `getExportClasses()`: `{from, to, color}` for a class,
  `{from, to, colors: [low, high]}` for a stretch of continuous colors, or
  `{value, color}` for a category. Classes run from the data's min to its
  max (a diverging layout's extent, which can reach past the data). A
  continuous diverging scheme's sides are separate stretches, since the
  colors jump at the pivot, and a pivot class is a flat class between them.
- GMT (`.cpt`): a line for each class, `from color to color` with colors as
  r/g/b, then `B` and `F` (the end colors) and `N` (the no-data color).
  Categories are `key color ;label` lines; a key can't have spaces, so they
  become underscores in the key, and the label keeps them.
- JSON has no standard for color schemes, so the format is our own:
  `type`, `field`, `palette`, `method`, `continuous`, `pivot` (diverging),
  `interpolation` (`oklch`, for continuous colors), `classes`, `nullColor`,
  and for classes, `breaks` and `colors` (one more color than breaks, which
  is what `d3.scaleThreshold()` takes). `expression` is the scheme as a
  Mapbox GL / MapLibre style expression for `fill-color`: `step` for classes,
  `interpolate` for continuous colors (one for each run of stretches that
  meet at the same color, chosen between by `case` where the colors jump),
  `match` for categories, all inside a `case` that gives features without
  a number the no-data color. Arrays of numbers and colors are on one line.
- Fixed elevations also have `elevations`, for editing the colors by hand:
  `units` (the band's), `stops` (in those units), the colors at the stops
  (`colors` for one preset; for a blend, `blend`, with every preset's
  colors, recolored or not), and `sea` (`palette`, `stops` and `colors`,
  or null; a solid sea has one color, at 0, and so does solid land, in
  `colors` and `stops`). Transparent land has only
  `units` and `sea`. A blend's
  `classes` and `expression` are those of the preset it uses where it can't
  blend; a web map can't mix the presets by climate.
- Continuous quantile colors are placed by rank, which stops at values can
  only approach, and the panel interpolates in OKLCH where a web map
  interpolates in RGB, so continuous exports are close to the map rather
  than exact. Classes and categories are exact.
- Non-adjacent colors have no classes, so the buttons are disabled.
- Both formats have the `-classify` command that colors the layer with the
  scheme: a `# mapshaper: -classify ...` comment in the GMT table (which GMT
  skips), and `command` in the JSON. It's what an import rebuilds the scheme
  from, and it can be run in the console as it is.

## Importing a palette

The Import button, at the left of the Export row, opens a popup where the
class breaks dialog goes (one closes the other). A palette file dropped on
it, or text pasted while it's open, is imported;
the app otherwise loads dropped and pasted files as data, so the popup keeps
its drops and pastes from the page (pastes into other text fields go
through). An import is a scheme change like any other: it's applied, it's
in the panel's undo state, and a scheme of another type goes on its own tab.
The popup closes after an import, or stays open with a message for text
that isn't a palette, or a note about what of the palette couldn't be used.
Parsing and conversion are in `gui-color-scheme-import.mjs`.

- A mapshaper export gives back its scheme from its command: the field,
  method, breaks, pivot, pivot class, classes per side, continuous colors
  and no-data color. The colors are pinned at every tile, so the ramp is
  the same; a preset that gives the same colors (as it was or reversed)
  comes back as that preset. What the command doesn't have is what was
  baked into the colors: vibrance, the long hue path, part of a preset's
  range. If the layer doesn't have the command's field, the palette is
  imported as one from another program. The method and pivot go back into
  the panel's command as they are, so a command with a method the panel
  doesn't write, or a pivot that isn't a number or one of the Pivot menu's
  choices, is imported the same way: a file, or a saved palette from a
  session, can come from anywhere.
- Fixed elevations come back from their command (`land-colors=`,
  `land-breaks=`, `land-classed`, `sea-colors=`, `sea-breaks=`,
  `sea-classed`, or the older `hypsometric=`, `colors=` and `breaks=` with
  their named lists, `classed`, `sea=`, as `getElevationOptions()` reads
  them; also the still older `breaks=` with `outer-breaks=`), with a JSON file's `elevations` taking precedence,
  so that colors edited there are the ones imported. Stops in other
  `units` are converted to the band's. Colors and stops that are a
  preset's give the preset. They have to be one at each of the presets'
  stops (and the sea's); a palette with other stops, e.g. from before the
  presets changed, is imported by its classes, with a note.
- A GMT table from another program has ranges of values or categories.
  Ranges that cover the data become a sequential scheme: classes as custom
  breaks (leaving out classes the data don't reach), or continuous colors
  as stops at the data's min, the table's values between and its max, with
  the colors GMT gives them there (interpolated in RGB). A table can't say
  that it's diverging, so it isn't. Categories go to the first field (the
  scheme's, if it's categorical) whose every value has a category, matched
  by key or label.
- Otherwise (ranges that don't cover the data, categories no field has, more
  classes than the panel has colors, a JSON array or a list of CSS colors)
  only the colors are imported, into the current scheme, which keeps its
  field and method: a sequential ramp gets a tile for each color, a
  diverging ramp has its colors spread over its tiles, and continuous
  colors are sampled at the tiles.
- GMT colors can be r/g/b, h-s-v, c/m/y/k, #rrggbb, names or gray levels,
  or older tables' columns of numbers, read by `COLOR_MODEL` (RGB or HSV).
  B and F are not imported; N is the no-data color. Patterns and skipped
  ("-") colors can't be imported.

## Panel contents (sequential, first version)

- Palette menu with ramp previews (presets plus "Custom"), swatch count.
- A row under the tiles with the vibrance slider and two icon buttons: the
  long hue path and reverse. Presets keep only the reverse button.
- Tile row; clicking a tile opens the color picker and pins the tile. A dot
  under each pinned tile; clicking a dot unpins it. End dots are drawn
  differently because they can't be unpinned.
- Null-data color chit.
- Data mapping: field and method (quantile, equal interval, nice, hybrid).
- Deferred: class table, key, export.

## Status

Phase 2 is in place for polygon layers:

- `src/gui/gui-color-scheme-panel.mjs` is the popup;
  `src/gui/gui-color-scheme-model.mjs` holds its state as pure functions
  (unit tests in `test/gui-color-scheme-model-test.mjs`).
- The style panel has a "Palettes" button beside the Fill color (where the Random fill button was; that button is removed for now). While a scheme is
  applied, the fill's swatch and hex value are replaced by the scheme's
  colors; clicking them reopens the panel, and × unsets the fills.
- The layer record lives in a `WeakMap` keyed by layer, not on the layer, and
  is checked against the data each time it is read: if any fill is not one of
  the scheme's colors (or the `-classify` null color), or the field is gone,
  the scheme is treated as gone. Undo and redo of a panel session restore the
  record that went with the fills. It is not saved in snapshots or `.msx`
  files.
- The panel's edits run in a console command session (see the undo guide),
  so a session is one undo entry and one `-classify` in the history.
  Repeated scheme commands are also culled from the exported history.
- Opening the panel applies the default scheme at once, to the first numeric
  field.
- Browser tests: `browser-tests/color-scheme-panel.spec.mjs`.

Sequential, Diverging and Categorical tabs are in place, with continuous
ramps on the first two.

## Phases

1. Core helpers: OKLab conversion, ramp resolution, `interpolation=oklch`.
2. Sequential classed ramps in the GUI, the style panel strip, the layer
   record, and merged undo for a panel session.
3. Categorical schemes (done).
4. Diverging schemes: the CLI pivot options and the panel tab (done).
5. Continuous (unclassed) ramps, class table and key.
