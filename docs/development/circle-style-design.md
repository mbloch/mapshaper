# Circle Style Panel Design

Data-driven circles in the web UI: circles sized in proportion to a data value
(graduated circles), and sequential, diverging and categorical color schemes on
their fill, stroke or both. The console can already make all of these; the
circle style panel could only set one fill, stroke and radius.

See `color-scheme-panel-design.md` for the color scheme panel this builds on,
and `symbol-tool-design.md` for symbols.

## Decisions

- **A property is a constant or follows a field.** The circle panel has a
  control for each property (fill, stroke, width, radius, opacities). While a
  property follows a data field, a strip with the field's name (and the
  scheme's colors, for a color) takes the control's place. Clicking the strip
  reopens the editor; its × goes back to a constant. The other controls keep
  working. This is what the polygon panel does for fills.
- **Editors are separate panels**, opened with the "Palettes" and "By data"
  buttons ("Color by data" and "Size by data" for plain points), in the circle
  panel's place until they close.
- **One color scheme per layer.** It can be applied to the fill, the stroke
  or both, but fill and stroke can't have a scheme each.
- **Smaller circles go on top by reordering the features.** Draw order is
  feature order, so the size panel sorts the layer.
- **Command-backed.** Everything is done with `-style`, `-classify` and
  `-sort`, so that the history replays on the command line.
- **Whole-layer scope.** Sizes and schemes apply to every feature. Selected
  circles can still be given their own constant values afterwards.

## Circle panel

    Stroke [color] [opacity]   Width [ 0.5 ]
    Fill   [color] [opacity]   [ Palettes ]
    Radius [ pop         × ]   [ By data ]
    [ Clear style ]

- The first two rows are the same as the polygon panel's. "Palettes" can also
  color the stroke (see Apply to, below). The radius has the wide column, for
  the names of fields.
- Each control writes only its own property. The panel used to write all of
  them on every edit, which would have flattened a data-driven radius when the
  stroke was changed. Exceptions, so that an edit can be seen: a stroke color
  on circles with no stroke width also sets `stroke-width=1`, and a radius on
  circles with neither fill nor stroke also sets the default fill.
- Values that differ between the circles show as a blank field.
- The radius strip is shown when nothing is selected. Selected circles show
  their own radius in the normal field.
- × on the radius strip sets `r=5`. The order of the features stays as it is.
- "Clear style" runs `-style clear` on the whole layer, whatever is selected, as
  the polygon panel's button does. The circles become plain points again; data
  fields are kept.
- Plain points, which have no circle styles yet, have a Circles section with
  the data buttons only, with their full names.

## Size by data

    Field            [ pop            v ]
    Data value [ 8804190 ]  Radius [ 20 ]
    Radius is proportional to the square root of the data value.
    Negative values  [ Don't draw     v ]
    3 features with a value of 0 or no data are not drawn.

- Area is in proportion to the value: `r = sqrt(value / ref) * radius`. There
  is no choice of scale for circles.
- **Data value** and **Radius** are read together, as in a key: a circle with
  this value has this radius. The value starts as the largest in the data, and
  clearing the field returns to that. Setting it by hand makes sizes
  comparable between layers or maps.
- **Negative values** is shown only if the field has some. They are left out,
  or sized by absolute value (for change maps, with a diverging color
  scheme). A field with no positive values starts with absolute values.
- Zero and missing values get `r=0`, which draws nothing. A note counts
  them, if there are any.
- Opening the panel applies the default scale at once: a radius of 20 for the
  first numeric field that doesn't look like a coordinate or an id. Style
  fields such as `r` and `stroke-width` are not offered.
- Circles with no fill or stroke get a starter style: a translucent dark fill
  and a thin white stroke, since sized circles overlap.

### Commands

    -style r='round(Math.sqrt(Math.max(d["pop"], 0) / 8804190) * 20, 2) || 0' -sort 'd.r' descending

- The reference value is written out as a number, so the command gives the same
  sizes when it is run on a subset of the data.
- `|| 0` turns the NaN from a value that isn't a number into 0.

### Why there is no "Smaller on top" switch

An early mockup had one. Sorting loses the original order, so switching it off
could not put the features back; the switch would be off over a sorted layer,
and the history (which keeps only the session's last command, below) would
replay to a different order than the one on the map. Undo does restore the
order.

### Sessions

While the panel is open its edits are one command session: one undo step, and
one entry in the session history. Each edit's command replaces the last one in
the history, so **every command has to be complete**: it includes the sort,
and the starter style if the layer had none when the session began (decided
once per session, because after the first edit the layer has a style).

### Finding a layer's scale

The panel has to know that a layer's radii follow a field, to show the strip
and reopen the editor. The scale last applied is kept in a `WeakMap` keyed by
layer, and is checked each time it's read by recomputing the radii. If it
doesn't fit, the scale is worked out from the data: the numeric fields are
tried in turn, with the largest circle as the reference.

So undo and redo need no hooks, and circles that were sized in the console,
or came from a snapshot or a file, are recognized. Two things can't be
recovered from the data: a hand-set reference value (it comes back as the
equivalent radius for the data's maximum), and which of two proportional
fields was used (the first is taken).

## Color by data

The color scheme panel (`color-scheme-panel-design.md`), extended to points:

- An **Apply to** menu: Fill, Stroke, or Fill and stroke. The scheme keeps
  the choice (`scheme.applyTo`), across its tabs and imported palettes.
  Commands:
  - Fill: `-classify ...`
  - Stroke: `-classify ... save-as=stroke`
  - Both: `-classify ... -style stroke=fill`
- A scheme on the stroke of circles with no stroke width also sets
  `stroke-width=1`.
- Fill and stroke opacity are constants in the circle panel, set separately,
  so a translucent fill with a solid outline of the same color is Both plus a
  lower fill opacity. A white outline is Fill plus a constant stroke.
- Plain points become circles with a radius of 5 and a thin white outline.
- The default field is the one that sizes the circles, or else the first
  numeric field that doesn't look like a coordinate or an id. Style fields
  are not offered. There are no non-adjacent colors, which need polygons, so
  categorical schemes have no Method menu.

### The color without the scheme

A property that comes off the scheme needs a constant color again. That
happens when Apply to changes, and when a strip's × is clicked, which takes the
scheme off that property only.

- The scheme's record has the constants (`scheme.constants`): the fill and
  stroke that the circles had before the scheme. They are read again when a
  session begins, so a color set in the circle panel in between is kept. If the
  circles had different colors, there is no one color to go back to, and they
  get the starter style's.
- As with sizes, only a session's last command stays in the history, so it has
  to undo what earlier ones did. After Both and then Stroke, the command is
  `-classify ... save-as=stroke -style fill='#ff0000'`. The session keeps
  track of the properties the scheme has been on
  (`gui-circle-color-model.mjs`). The tests replay the last command of several
  sessions and compare the result with running all of their commands.
- × on a fill that wasn't set before gives the starter fill rather than none,
  so that the circle can be seen.

### Finding a layer's scheme

As for polygons, the scheme is checked against the colors in the data. A
scheme on both properties that now matches only one of them is on that one,
so × is just a `-style` command, and undo needs nothing extra. The
fingerprint of continuous colors doesn't depend on the order of the features,
since sizing sorts them. Unlike sizes, a scheme can't be worked out from the
data, so circles colored in the console show no strip.

## Fixes this needed

1. The circle panel wrote every property on each edit (see Circle panel).
2. The GUI drew circles with a radius of 0 as "unstyled point" markers, though
   export leaves them out. They are now hidden if any circle in the layer has
   a size. If none has, the markers stay, so that the layer can be found.
3. Circles larger than 50px in radius could only be hit within 50px of their
   centers. They are now hit up to their edges.
4. The color scheme code assumed polygons: it checked only fills, offered
   non-adjacent colors, listed style fields such as `r` as data, and started
   from the first numeric field, which for points is often a longitude.

## Icons

The symbol panel (`symbol-tool-design.md`) has the same rows, buttons, strips
and editors for its icons:

    Stroke [color]             Width [ 1  ]
    Fill   [color]             [ Palettes ]
    Size   [ pop         × ]   [ By data ]
    Opacity [ 100% ]           Rotation [ 0 ]

- The size panel is titled "Symbol sizes" and shows Size, the width of an icon,
  instead of Radius. Size is twice the radius, so area is still in proportion
  to the value.
- The buttons are shown if the layer has data fields, and all of its symbols
  have one size, a fill and a stroke. Curves, arrows, pies, legacy `svg-symbol`
  data and labels (numbered markers too) hide them. Without the buttons, Size
  goes beside Fill.
- Opacity applies to the whole symbol, fill and stroke together
  (`icon-opacity=`, or `opacity=` for circles drawn with `r=`), so it has its own
  field instead of being part of the color rows.
- The editors style the whole layer, so opening one puts down the armed tool
  and clears the selection. Arming a tool or selecting all closes it.
- Apply to starts at Stroke if every symbol is a ring or another shape that
  carries its color in its stroke.

**Circles and icons in one layer.** The symbol tool draws its circles with
`r=`, `fill=` and `stroke=` and other shapes with `icon-size=`, `icon-fill=`
and `icon-stroke=`. Each symbol keeps the fields it has: sizes take two `-style`
commands (`where='d.icon'` and `where='!d.icon'`), and colors are classified
into `icon-fill` and then moved to `fill` for the circles.
`gui-symbol-fields.mjs` reads a symbol's size and colors from either kind.

**Restyling.** The panel restyles a symbol by making it again with `-symbols`,
one command for each distinct style. For data-driven sizes or colors that would
be a command for almost every symbol, and `-symbols` can't make a symbol of
size 0. So if there are more than four styles, or any symbol has size 0, the
panel uses `-style` to set only the property that was edited
(`gui-symbol-restyle.mjs`). A shape change keeps sizes and colors; the colors
move between fill and stroke when the new shape carries them in the other one,
and the scheme follows them.

Core changes this needed:

- `-style` accepts `icon-fill=`, `icon-stroke=`, `icon-stroke-width=`,
  `icon-rotation=` and `icon-sides=` (left out of its help, like `icon-size=`).
- `icon-size=0` draws nothing, as `r=0` does. It used to draw the default 10px.
- The adjustments to the drawn sizes of circles, rings and stars are limited for
  icons under about 2px (rings: under twice their stroke width), so that the
  smallest ones don't disappear.

## Arrows

- Length should be linear in the value, so the size editor needs an area or
  linear setting. Direction and stem width can also follow fields.
- Arrows are drawn by `-symbols`, which builds the whole symbol, so an edit has
  to rebuild the complete command from the symbol's current settings rather
  than set one property.

## Later

- A minimum radius, so that small values stay visible (no longer proportional,
  which the panel should say).
- Classed sizes. `-classify values=4,9,16 save-as=r` already works.
- A key for circle sizes.

## Status

Build order:

1. Fixes 1-3. Done.
2. Size by data. Done: `src/gui/gui-size-scale-model.mjs` (pure functions,
   tested in `test/gui-size-scale-model-test.mjs`),
   `src/gui/gui-size-scale-panel.mjs`, and the strip and button in
   `src/gui/gui-point-style-tool.mjs`.
3. Color by data, with fix 4. Done: `src/gui/gui-circle-color-model.mjs`
   (tested in `test/gui-circle-color-model-test.mjs`), and changes to
   `gui-color-scheme-panel.mjs` and `gui-color-scheme-model.mjs`. The strip is
   shared with the polygon panel (`gui-color-scheme-strip.mjs`).
4. Icons. Done: `gui-symbol-fields.mjs`, `gui-symbol-restyle.mjs` and
   `gui-symbol-panel.mjs`, tested in `test/gui-symbol-data-style-test.mjs`.
5. Arrows. Next.

Browser tests: `browser-tests/point-style-panel.spec.mjs`.
