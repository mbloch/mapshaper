---
title: TopoJSON
description: How Mapshaper reads and writes TopoJSON, including quantization and multi-layer output.
---

# TopoJSON

TopoJSON is a JSON-based format that encodes geographic topology: shared boundaries between adjacent features are stored once instead of duplicated. For datasets with shared boundaries (administrative divisions, watersheds, anything with adjacency) the resulting file is often 2&ndash;5&times; smaller than the equivalent GeoJSON. A single TopoJSON file can hold multiple layers, making it a natural choice for shipping a complete map (e.g. countries + states + cities) in one HTTP request.

**File extensions:** `.json`, `.topojson` &middot; **Read:** &check; &middot; **Write:** &check; &middot; **Multi-layer:** &check;

### CLI examples

```bash
mapshaper world.topojson -info
mapshaper world.topojson -o format=geojson world.geojson
mapshaper provinces.shp -o provinces.topojson
mapshaper provinces.shp -o quantization=10000 provinces.topojson
mapshaper countries.shp states.shp -o singles output/

# Files that share a quantization grid, so their boundaries match
mapshaper tile1.shp -o precision=0.001 tile1.topojson
mapshaper tile2.shp -o precision=0.001 tile2.topojson
```

### Format-specific input options

- `id-field=` &mdash; import the `id` property of each Feature into a data field of the given name.
- `json-path=` &mdash; for files where the TopoJSON object is nested inside a larger document.

### Format-specific output options

- `quantization=` &mdash; number of distinct integer values that x and y coordinates are quantized to, *per axis*. For example, `quantization=10000` produces a 10000&times;10000 integer grid regardless of the bounding box's aspect ratio (x and y use independent scales). Lower values produce smaller files at the cost of precision. Equivalent to the [`topoquantize`](https://github.com/topojson/topojson-server/blob/master/README.md#topoquantize) CLI's parameter.
- `precision=` &mdash; set the size of the quantization grid in coordinate units, e.g. `precision=0.001`. Files exported with the same value share a grid (see [below](#matching-coordinates-in-several-files)).
- `topojson-precision=` &mdash; alternative way to set quantization, expressed as a fraction of the average segment length.
- `no-quantization` &mdash; emit full-precision arc coordinates.
- `singles` &mdash; write each layer as a separate file, named after the layer.
- `prettify` &mdash; pretty-print the JSON.
- `id-field=` &mdash; promote an attribute field to the `id` property of each output object.
- `bbox` &mdash; add a top-level `bbox` array.
- `extension=` &mdash; override the default `.json` extension (e.g. `extension=topojson`).
- `width=` / `height=` / `pixels=` / `margin=` &mdash; switch the output coordinate system from geographic units to pixels, flipping the Y axis. Useful when generating a TopoJSON intended for direct use as SVG path data.

### Practical notes

- Quantization is on by default with a value calibrated to the geometry (about 0.02 of the average segment length), which keeps files compact while staying visually lossless. Use the `quantization=` option to override the default.
- If the data was imported from a quantized TopoJSON file, Mapshaper reuses the quantization grid of the original file, so coordinates that you haven't edited stay the same. This doesn't apply if most of the vertices no longer fit the original grid, for example after using `-proj`. If you simplify a file that has a very fine grid, setting `quantization=` to a lower value can make the output smaller.
- Use `no-quantization` to save coordinates losslessly.
- TopoJSON does not store coordinate system metadata. If your data is in a projected coordinate system, you'll need to manage the projection separately.
- Output is minified by default; pass `prettify` for human-readable JSON.
- Aggressive quantization can introduce visible misalignments and sliver overlaps. If this happens, raise the `quantization=` value.

### Matching coordinates in several files

By default, and when using `quantization=`, the quantization grid is based on the extent of each file. If you export adjacent areas to separate files, the same point gets slightly different coordinates in each file, so shared boundaries don't match exactly.

To avoid this, use `precision=` with the same value for every file. The grid is anchored at the origin (0, 0) instead of the corner of the dataset, so a point gets the same coordinates in every file. If you combine the files later, mapshaper can identify their shared boundaries:

```bash
mapshaper tile1.topojson tile2.topojson combine-files -merge-layers target=* -o combined.topojson
```

`precision=` uses the units of the data: degrees for latitude-longitude coordinates (0.001 degrees is about 100 meters), or usually meters for projected coordinates. If you are simplifying the data, simplify it before dividing it into separate files. Boundaries that are simplified separately may not match.

## External resources

- [TopoJSON specification](https://github.com/topojson/topojson-specification) &mdash; the format spec on GitHub.
- [How To Infer Topology](https://bost.ocks.org/mike/topology/) &mdash; Mike Bostock's original explainer of the algorithm and data model behind TopoJSON. Required reading if you want to understand what makes the format compact.

## See also

- [Quantized TopoJSON](/docs/examples/basics.html.md#quantized-topojson)
