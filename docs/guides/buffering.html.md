---
title: Buffering
description: How Mapshaper's -buffer command creates geodesic and planar buffers, fills gaps, and builds topological polygon buffers.
---

# Buffering

`-buffer` creates buffer polygons around point, polyline or polygon features. When the input data is in longitude-latitude coordinates, Mapshaper creates geodesic buffers, so distances such as `500m` or `2km` are measured on the ground. Projected data is buffered in its planar coordinate system by default; add `geodesic` to use ground distances instead.

```bash
mapshaper rivers.shp -buffer 2km -o river_buffers.shp
```

Pink: source line. Black: buffer polygon.

![image](/docs/images/buffer-plain.png)

## One-sided buffers and offset lines

Use `left` or `right` to buffer only one side of each line. Left and right are relative to the direction of the line.

```bash
mapshaper rivers.shp -buffer 2km left -o left_bank.shp
```

A one-sided buffer stops at the line instead of crossing it. If the buffered side of a line faces the other side of the same line, the buffer extends halfway across the gap. If a line curls around on itself, the buffer can extend out through the opening.

Use `offset-left` or `offset-right` to create lines that run parallel to the original lines, instead of polygons.

```bash
mapshaper roads.shp -buffer 50m offset-right -o roads_offset.shp
```

Offset lines have the same direction as the original lines. An offset line can have several parts, and it can be missing where there is not enough room for it, such as inside a tight curve.

## Filling gaps

The `fill-gaps` option fills enclosed holes and narrow-mouthed inlets without growing the outer boundary. This is useful for filling rivers, bays, channels and other gaps inside a polygon layer while leaving the open coastline in place.

```bash
mapshaper states.shp -buffer 5km fill-gaps -o output.shp
```

The example below fills a long river inlet and some small gaps along the coastline while preserving the main outer boundary.

![image](/docs/images/buffer-fill-gaps.png)

Use `max-widening=` with `fill-gaps` to limit how wide a gap may be before it is left open.

By default `fill-gaps` leaves small isolated islands separate rather than bridging them to a neighboring landmass across a narrow channel. Add `merge-islands` to bridge them as well.

## Topological buffers

For polygon layers, the `topological` option buffers only unshared polygon boundaries, such as coastlines and holes. Shared boundaries between adjacent polygons are not buffered, and overlapping buffer areas are split between features by proximity.

```bash
mapshaper countries.shp -buffer 25km topological -o coast_buffers.shp
```

In the example below, buffers are created along coastlines, while internal borders are left unchanged.

![image](/docs/images/buffer-topological.png)

## Notes and limitations

- Geodesic buffers that cross the antimeridian are split and wrapped automatically. This support is still experimental.
- Geodesic buffer size is calculated using a spherical, not ellipsoidal, earth model, so it may not be accurate enough for GIS analysis.
- Polygon buffers that reach a pole use experimental polar handling. Geodesic line buffers cannot extend to the poles. 

See the [`-buffer` reference](/docs/reference.html.md#-buffer) for the full set of options.
