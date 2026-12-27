---
title: Simplification
description: How to choose between Visvalingam and Douglas-Peucker, and tips for getting good-looking results from polygon and polyline simplification.
---

# Simplification

Simplification reduces the number of vertices in polylines and polygon boundaries while preserving as much of their shape as possible. It is Mapshaper's original feature, and the workhorse for reducing large, detailed datasets to a size practical for web maps.

## Choosing a method

Mapshaper offers three simplification methods, selectable as method options in the web UI's Simplification menu or flags to `-simplify` on the command line. 

- **`Douglas-Peucker`** (also known as Ramer–Douglas–Peucker). Guarantees that simplified lines stay within a fixed distance of the original. Good for stripping excess vertices to reduce file size, but tends to introduce visible spikes at high simplification.
- **`Visvalingam / effective area`**. Iteratively removes the point that forms the triangle of smallest area with its two neighbors.
- **`Visvalingam / weighted area`**. A variation on Visvalingam's algorithm that underweights points at sharp angles, so they are removed earlier than in standard Visvalingam. The result is visibly smoother lines and fewer jagged spikes at high simplification.

Weighted Visvalingam is Mapshaper's default method because it produces generalizations that look good enough for most web maps, even if they fall short of true cartographic quality. But be aware that none of these methods can approach the quality that a cartographer achieves when generalizing linework by hand. For higher-quality generalization than `-simplify` can provide, try Mapshaper's new `-smooth` command.

If you are primarily interested in removing as many vertices as possible without visible changes to the shape of the lines, you may find that Douglas-Peucker combined with an appropriate `interval=` or `resolution=` parameter gives the best results.

**Figures**

Natural Earth 10m coastlines, simplified with modified Visvalingam at 5% point retention.
![image](/docs/images/simplification-mod2.png)

Same file using Douglas-Peucker, also 5% simplification.
![image](/docs/images/simplification-dp.png)

Zoomed-in view of Norwegian coastline at 5% simplification; left: weighted Visvalingam, right: Douglas-Peucker. These figures illustrate the different ways each method removes detail. In a finished map, you would apply far less simplification than this — simplification artifacts generally should not be discernible to the naked eye.

![image](/docs/images/simplification-detail.png)

## Simplification amount

On the command line, there are three ways to specify the amount of simplification to apply: `percentage`, `interval`, and `resolution`.

Percentage is the default (you don't need to type `percentage=`). It gives the percentage of removable vertices to retain, so lower numbers = more simplification.

```bash
mapshaper provinces.geojson -simplify 20% \
  -o provinces_simplified.geojson
```

The `interval` option takes a distance threshold. With Douglas-Peucker simplification, this is the maximum deviation of the simplified line from the original. With Visvalingam-based methods, `interval=` describes the approximate size of the smallest details in the simplified output.

```bash
mapshaper provinces.geojson -simplify interval=500m \
  -o provinces_simplified.geojson
```

The `resolution=` option lets you specify the intended display size of your map in SVG units (equivalent to CSS pixels). A larger value retains more detail. Mapshaper estimates the display size using the full extent of your data, so be careful with this option if your final map will show a smaller geographic area, as the paths may be over-simplified.

```bash
mapshaper provinces.geojson -simplify resolution=800 \
  -o provinces_simplified.geojson
```

See the [`-simplify` reference](/docs/reference.html.md#-simplify) for the full set of options.


## Avoiding shape removal

At high simplification, small polygons can disappear entirely. Pass `keep-shapes` to `-simplify` (or tick **prevent shape removal** in the web UI's Simplify panel) to retain at least one ring per multipart feature, regardless of how aggressive the simplification is.

```bash
mapshaper islands.geojson -simplify 5% keep-shapes -o islands-simplified.geojson
```

## Small islands

Small islands are often reduced to triangles before they disappear. Use `min-vertices=` to give them a more natural shape:

```bash
mapshaper islands.geojson -simplify 5% min-vertices=6 -o islands-simplified.geojson
```

This doesn't affect which islands are removed. To keep small islands visible on a small-scale map, cartographers often exaggerate their size. You can do this by using `-buffer` to enlarge the small islands before simplifying:

```bash
mapshaper coast.shp \
  -explode \
  -filter 'this.area >= 5e7' + name=large \
  -filter 'this.area > 2e6 && this.area < 5e7' target=coast name=small \
  -buffer '(Math.sqrt(5e7) - Math.sqrt(this.area)) / 2' \
  -merge-layers target=large,small name=coast \
  -clean \
  -simplify interval=1500 min-vertices=6 \
  -o coast-simplified.shp
```

In this example, islands smaller than 50 sq. km (`5e7` square meters) are enlarged to roughly that size, and islands smaller than 2 sq. km are removed. The smallest islands are enlarged the most. The best values depend on the scale of your map. 50 sq. km is about 20 square pixels on a map with a scale of 1.6 km per pixel.

Enlarged islands can overlap each other or the mainland. The `-clean` command removes the overlaps, by giving each overlapping area to the larger polygon. This can leave neighboring islands touching each other, so check the result.

The `-explode` command turns each island into a separate feature. If your original features have an id field, you can recombine them at the end, e.g. `-dissolve ID copy-fields=NAME`.

Left: ordinary simplification. Right: the same islands, using the command above. Gray: original islands.

![image](/docs/images/simplification-islands.png)

## Spherical vs planar geometry

By default, Mapshaper simplifies lat/long coordinates on the surface of a sphere, using 3D geometry. This applies a consistent amount of simplification across the whole globe, including near the poles. If your data is in a projected coordinate system, simplification uses 2D planar geometry.

## Avoiding self-intersections

Heavy simplification can pull adjacent polygon edges across each other, producing self-intersections. The `-simplify` command detects and tries to remove intersections automatically by rolling back simplification where the intersections occur. It also repairs spikes: places where simplification has caused a polygon's outline to double back along the same line. Intersections and spikes that were already present in the original data are left alone. In the web UI, you can enable "detect line intersections" on the Display panel to show intersections and spikes as red dots. In this mode, you will see a button for repairing intersections caused by simplification.

The [`-clean`](/docs/reference.html.md#-clean) command will also remove intersections and spikes:

```bash
mapshaper provinces.shp -simplify 5% -clean -o provinces.geojson
```

## Keeping features on the correct side of a boundary

Simplification can also move a boundary past a small feature, so that a hole ends up outside its polygon, or an island ends up on land. `-simplify` detects this and restores enough detail to put the boundary back on the correct side. In the web UI, this happens when you run `-simplify` in the console, or when you click the button for repairing intersections. (The button doesn't appear if there are no intersections or spikes to repair.)

Points in other layers, like cities near a border or on the coast, are not protected by default. To keep them inside the same polygons, import the point layer and use the `protect=` option:

```bash
mapshaper cities.shp -i countries.shp -simplify 5% protect=cities -o simplified/
```

## Simplifying multiple layers consistently

When you import multiple layers using `-i combine-files`, Mapshaper builds a shared topology. Boundaries shared between the input layers — for example, aligned state and county polygon borders — are simplified identically across all layers, but only if their vertices are perfectly aligned to begin with. Since source layers are rarely aligned this precisely, a more reliable approach is to import the smallest available level of geography — counties, in the example below — and derive higher levels using the `-dissolve` command.

```bash
mapshaper -i states.shp counties.shp combine-files \
  -simplify 10% \
  -o out/
```

or

```bash
mapshaper -i counties.shp \
  -dissolve STATE + name=states \
  -simplify 10% \
  -o target=counties,states out/
```

The web app does **not** combine files automatically when you import multiple layers. To get the shared-topology behavior in the web app, tick **with advanced options** in the import dialog and add `combine-files` to the options field.
