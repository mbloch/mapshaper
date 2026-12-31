# Command reference

## Command line syntax

Mapshaper takes a list of commands and runs them in sequence, from left to right. A command consists of the name of a command prefixed by a hyphen, followed by options for the command. If the first token is not a command, Mapshaper infers one: most file paths are treated as `-i`, while `.txt` command files are treated as `-run`.

#### Example

```bash
# Read a Shapefile,
# simplify using Douglas-Peucker,
# output as GeoJSON.
mapshaper provinces.shp \
-simplify dp 20% \
-o precision=0.00001 output.geojson
```

### Command options can take three forms:

  - Values, like `provinces.shp` and `output.geojson` in the above example

  - Flags, like `dp`

  - Name/value pairs, like `precision=0.00001`

### Common options

The following options are documented here, because they are used by many commands.

`name=` Rename the layer (or layers) modified by a command.

`target=` Specify the layer or layers targeted by a command. Takes the name of a layer, the number of a layer (first layer is 1), or a comma-separated list of layer names or numbers. Names may contain the `*` wildcard. If a layer's name is a number, like `2020`, it can be targeted by name as long as there is no layer in that position.

`+` Use the output of a command to create a new layer or layers instead of replacing the target layer(s). Use together with the `name=` option to assign a name to the new layer(s).

#### Example
```bash
# Make a derived layer containing a subset of features
# while retaining the original layer
mapshaper states.geojson \
-filter 'ST == "AK"' + name=alaska \
-o output/ target=*
```

## Index of commands

**File I/O**

[-i (input)](#-i-input)
[-o (output)](#-o-output)
[-fetch](#-fetch)

**Layers**

[-add-layer](#-add-layer)
[-copy](#-copy)
[-drop](#-drop)
[-frame](#-frame)
[-merge-layers](#-merge-layers)
[-rename-layers](#-rename-layers)
[-target](#-target)

**Editing**

[-add-shape](#-add-shape)
[-affine](#-affine)
[-buffer](#-buffer)
[-circles](#-circles)
[-classify](#-classify)
[-clean](#-clean)
[-clip](#-clip)
[-colorizer](#-colorizer)
[-dashlines](#-dashlines)
[-define](#-define)
[-densify](#-densify)
[-dissolve](#-dissolve)
[-divide](#-divide)
[-dots](#-dots)
[-each](#-each)
[-erase](#-erase)
[-explode](#-explode)
[-filter](#-filter)
[-filter-fields](#-filter-fields)
[-filter-islands](#-filter-islands)
[-filter-slivers](#-filter-slivers)
[-graticule](#-graticule)
[-grid](#-grid)
[-include](#-include)
[-inlay](#-inlay)
[-innerlines](#-innerlines)
[-join](#-join)
[-labels](#-labels)
[-lines](#-lines)
[-mosaic](#-mosaic)
[-point-grid](#-point-grid)
[-points](#-points)
[-polygons](#-polygons)
[-proj](#-proj)
[-rectangle](#-rectangle)
[-rectangles](#-rectangles)
[-rename-fields](#-rename-fields)
[-repel](#-repel)
[-require](#-require)
[-scalebar](#-scalebar)
[-simplify](#-simplify)
[-smooth](#-smooth)
[-snap](#-snap)
[-sort](#-sort)
[-split](#-split)
[-style](#-style)
[-symbols](#-symbols)
[-union](#-union)
[-uniq](#-uniq)

**Raster**

[-blend](#-blend)
[-blur](#-blur)
[-contours](#-contours)
[-deshadow](#-deshadow)
[-hillshade](#-hillshade)
[-resample](#-resample)
[-sharpen](#-sharpen)
[-smooth-terrain](#-smooth-terrain)
[-tone](#-tone)

**Experimental**

[-alpha-shapes](#-alpha-shapes)
[-cluster](#-cluster)
[-data-fill](#-data-fill)
[-fuzzy-join](#-fuzzy-join)
[-shape](#-shape)
[-split-on-grid](#-split-on-grid)
[-subdivide](#-subdivide)

**Control Flow**

[-if](#-if)
[-elif](#-elif)
[-else](#-else)
[-endif](#-endif)
[-run](#-run)
[-stop](#-stop)

**Information**

[-calc](#-calc)
[-check-geometry](#-check-geometry)
[-colors](#-colors)
[-comment](#-comment)
[-defaults](#-defaults)
[-encodings](#-encodings)
[-help](#-help)
[-info](#-info)
[-inspect](#-inspect)
[-print](#-print)
[-projections](#-projections)
[-quiet](#-quiet)
[-vars](#-vars)
[-verbose](#-verbose)
[-version](#-version)


## I/O Commands

### -i (input)

Input one or more files in a supported vector, table, or raster data format. Supported file types include: Shapefile, GeoJSON, TopoJSON, GeoPackage, FlatGeobuf, GeoParquet, KML, JSON data records, DBF, CSV/TSV, GeoTIFF, PNG and JPEG images with world files.

The `-i` command is assumed if `mapshaper` is followed by the path of an input data file.

Mapshaper does not fully support M and Z type Shapefiles. The M and Z data is lost when these files are imported.

When multiple input files are given, they can either be processed together (as a group of layers with shared topology) or separately (as a sequence of independent runs). Use `combine-files` to process them together, or `batch-mode` to process them separately.

For backward compatibility, multiple input files are currently processed in batch mode by default; this default will change in a future release. Mapshaper prints a deprecation notice when batch mode is triggered implicitly. Existing scripts that rely on batch processing should add the `batch-mode` flag.

**Options**

`<files>` or `files=`  File(s) to input (space-separated list). Use `-` to import from `/dev/stdin`.

In place of a file name, you can also pass data inline:

  - **JSON.** A string starting with `{` or `[` is treated as a literal JSON object or array.
  - **CSV.** A comma-delimited string is treated as inline CSV when it contains a newline (a real one or the literal escape sequence `\n`) and both the first and second lines contain at least one comma.

```bash
mapshaper -i 'lat,lon,label\n48.86,2.35,Paris\n51.51,-0.13,London' \
  -o cities.json
```

`combine-files` Import multiple files to separate layers with shared topology.

`batch-mode` Apply subsequent commands separately to each input file, as if running mapshaper multiple times with the same set of commands. Used together with `-o` to transform a directory of files. Required (in a future release) to use this batch-processing behavior.

`merge-files` (Deprecated) Merge features from multiple input files into as few layers as possible. Preferred method: import files to separate layers using `-i combine-files`, then use the `-merge-layers` command to merge layers. 

`snap`     Snap together vertices within a small distance threshold. This option is intended to fix minor coordinate misalignments in adjacent polygons. The snapping distance is 0.0025 of the average segment length.

`snap-interval=`    Specify snapping distance in source units.

`precision=`     (Deprecated) Round all coordinates to a specified precision, e.g. `0.001`. It is recommended to set coordinate precision on export, using `-o precision=`.

`no-topology`  Skip topology identification to speed up processing of large files. For use with commands like `-filter` that don't require topology.

`encoding=`	Specify encoding used for reading .dbf files and delimited text files. If the `encoding` option is missing, mapshaper will try to detect the encoding of .dbf files. Dbf encoding can also be set using a .cpg file.

`id-field=` (Topo/GeoJSON) Import values of "id" property to this data field.

`string-fields=` (CSV) List of fields to import as strings (e.g. FIPS,ZIPCODE). Using `string-fields=*` imports all fields as strings.

`field-types=` Type hints for importing delimited text. Takes a comma-separated list of field names with type hints appended; e.g. `FIPS:str,zipcode:str`. Recognized type hints include `:str` or `:string`, `:num` or `:number`. Without a type hint, fields containing text data that looks like numeric data, like ZIP Codes, will be converted to numbers.

`csv-skip-lines=` Number of lines to skip at the beginning of a CSV file. Useful when a CSV has been exported from a spreadsheet and there are rows of notes above the data section of the worksheet.

`csv-lines=` Number of data records to import from a CSV file (default is all).

`csv-field-names=` Comma-sep. list of names to assign each field. Can be used in conjunction with `csv-skip-lines=1` to replace names from an existing set of field headers.

`csv-fields=` Comma-sep. list of fields to import from a CSV-formatted input file. Fields are filtered as the file is read, which reduces the memory needed to import very large CSV files.

`decimal-comma`  Import numbers formatted with decimal commas, not decimal points. Accepted formats: `1.000,01`  `1 000,01` (both imported as as 1000.01).

`csv-filter=` A JavaScript expression for importing a subset of the records in a CSV file. Records are filtered as the file is read, which reduces the memory needed to import very large CSV files.

`json-path=` [JSON] Path to an array of data records or a GeoJSON object. For example, `json-path=data/counties` expects a JSON object with the following structure `{"data": {"counties": []}}`.

`layers=` [GeoPackage] Comma-separated list of layer names to import from a GeoPackage file. If omitted, all layers are imported.

`scaling=none|minmax|percentile` [Raster] Display scaling method for raster imports. The default is `none` for 8-bit rasters and `percentile` for non-8-bit rasters.

`scale-range=` [Raster] Output intensity range for raster display scaling, as normalized percentages. The default is `0,100`.

`percentile-range=` [Raster] Input percentile range used with `scaling=percentile`. The default is `2,98`.

`raster-type=image|categorical|continuous` [Raster] Semantic raster type. This sets the default resampling method for later raster reprojection, and how empty pixels are filled after reprojection or clipping. `image` (the default) uses bilinear resampling, and makes empty pixels transparent, using the nodata value or an alpha band. `categorical` uses nearest-neighbor resampling to preserve class/code values, and fills with the nodata value. `continuous` is for measurement rasters such as elevation models: it uses bilinear resampling like `image`, and fills with the nodata value like `categorical`, so empty pixels are never given a color value mixed in with the data.

`rendition=` [GeoTIFF] Import a specific GeoTIFF rendition, using a slug such as `full` or `overview-1`. When a GeoTIFF has internal overviews, Mapshaper lists the available slugs during import. By default, large GeoTIFFs are imported from the best available reduced-resolution overview under Mapshaper's import size limit, or resampled during import if no suitable overview is available. Use `rendition=full` to force full-resolution import.

`bands=` [GeoTIFF] Bands to import: `all`, or a comma-separated list of band numbers, starting from 1 (e.g. `bands=1,4,5`). By default, an image imports the bands it displays (gray, RGB or RGBA), and a data raster imports every band. A raster is treated as data if it is imported with `raster-type=continuous` or `raster-type=categorical`, or if its values are wider than 8 bits and it isn't a color image. A data raster displays its first imported band in gray. Commands that read a band, such as `-hillshade band=`, refer to bands by their number in the file. The import size limit is shared by the bands, so a raster with more than four bands is reduced further than one with fewer; `-info` lists the imported bands, with any band descriptions in the file.

`resolution=` [Raster] Width in pixels to import a GeoTIFF, PNG or JPEG raster at (e.g. `resolution=2000` or `resolution=2000px`), or `full` to import at full resolution. The height follows from the raster's aspect ratio, and a raster is never enlarged. By default, rasters larger than 16 million pixels are reduced to fit that size (rasters with more than four bands are reduced to 64 million samples, i.e. pixels times bands). A GeoTIFF is read from the smallest internal overview that is at least as wide as the requested width.

`vertical-units=` [Raster] Units of an elevation raster's values: `m`, `ft`, `us-ft`, `cm`, `mm` or `km`. This overrides any units given in a GeoTIFF's metadata. Without either, elevations are taken to be in meters.

`pixel-size=` [Raster] Ground size of a pixel, for a raster with no CRS (e.g. `pixel-size=30m` or `pixel-size=100ft`; a number without units is in meters). This lets `-hillshade` shade a DEM to scale when it was saved without georeferencing, for example from an image editor. Without it, `-hillshade` scales the relief of such a DEM to a typical steepness.

`name=`  Rename the imported layer (or layers).

**Example** 

```bash
# Input a Shapefile with text data in the latin1 encoding
# and see what kind of data it contains
mapshaper countries_wgs84.shp encoding=latin1 -info
```

### -o (output)

Save content of the target layer(s) to a file or files.




**Options**

`<file>|<directory>|-`  Name of output file or directory. A missing directory is created if the name ends with a slash, e.g. `-o output/`. Use `-` to export text-based formats to `/dev/stdout`.

`format=shapefile|geojson|topojson|flatgeobuf|geopackage|geoparquet|geotiff|json|dbf|csv|tsv|svg|html` Specify output format. If the `format=` option is missing, Mapshaper tries to infer the format from the output filename. If no filename is given, Mapshaper exports to the same format as the input format. A frame, which has no input format, is exported as SVG.

The `json` format is an array of objects containing data properties for each feature.

In formats with one data type per field (Shapefile, DBF, FlatGeobuf, GeoPackage and GeoParquet), a field that contains several types of data, such as numbers and strings, is exported as text. Empty strings in a numeric, boolean or date field are exported as missing values.

The `html` format writes a map as an HTML fragment and an image, in the manner of the [ai2html](https://github.com/newsdev/ai2html) script for Adobe Illustrator.

`target=` Specify layer(s) to export (comma-separated list). The default target is the output layer(s) of the previous command. Use `target=*` to select all layers.

`force`  Allow output files to overwrite input files (without this option, overwriting input files is not allowed).

`gzip`  Apply gzip compression to output files.

`zip`  Save output files in a single .zip archive.

`cut-table`  Detach attribute data from shapes and save as a JSON file.

`drop-table`  Remove attribute data from output.

`precision=`  Round all coordinates to a specified precision, e.g. `precision=0.001`. Useful for reducing the size of GeoJSON files. In quantized TopoJSON output, `precision=` sets the size of the quantization grid, which is anchored at the origin (0, 0). Files exported with the same precision share a grid, so the same point gets the same coordinates in each file &mdash; useful for map tiles. This option is ignored if `quantization=` or `topojson-precision=` is also given.

`fix-geometry` Remove segment intersections caused by rounding (via the `precision=` option) or TopoJSON quantization, by reverting intersecting areas to the original coordinates. In the case of quantized TopoJSON output, this option produces delta-encoded arcs that contain some decimal numbers. Be sure to test your software for compatibility. Note that this option is only applied if the original paths are free of intersections. Tiny polygon rings that would be reversed by rounding are also reverted to the original coordinates. Some kinds of invalid geometry, like spikes, do not get fixed.

`bbox-index`  Export a JSON file containing bounding boxes of each output layer.

`encoding=` (Shapefile/CSV) Encoding of input text (by default, Shapefile encoding is auto-detected and CSV files are assumed to be UTF-8).

`field-order=` (Shapefile/CSV) `field-order=ascending` sorts data fields in alphabetical order of field names (A-Z, case-insensitive).

`id-field=`  (Topo/GeoJSON/SVG) Specify one or more data fields to use as the "id" property of GeoJSON, TopoJSON or SVG features (comma-separated list). When exporting multiple layers, you can pass a list of field names. The first listed name that is present in a layer's attribute table will be used as the id field for that layer.

`bbox`  (Topo/GeoJSON) Add bbox property to the top-level object.

`extension=`  (Topo/GeoJSON) set file extension (default is ".json").

`prettify`  (Topo/GeoJSON) Format output for readability.

`singles`  (TopoJSON) Save each output layer as a separate file. Each output file and the TopoJSON object that it contains are named after the corresponding data layer. 

`quantization=`     (TopoJSON) Specify quantization as the maximum number of differentiable points along either dimension. Equivalent to the quantization parameter used by the [topoquantize](https://github.com/topojson/topojson-client#topoquantize) command line program. By default, mapshaper applies quantization equivalent to 0.02 of the average segment length, or reuses the quantization of the original file if the data was imported from TopoJSON. The default quantization grid is based on the extent of the dataset, so the same point can get different coordinates in different files. To make several files share a grid, use `precision=` instead.

`no-quantization`  (TopoJSON) Arc coordinates are encoded at full precision and without delta-encoding.

`presimplify` (TopoJSON) Add a threshold value to each arc vertex in the z position (i.e. [x, y, z]). Useful for dynamically simplifying paths using vertex filtering. Given W as the width of the map viewport in pixels, S as the ratio of content width to viewport width, and pz as the presimplify value of a point, the following expression tests if the point should be excluded from the output path: `pz > 0 && pz < 10000 / (W * S)`.

`topojson-precision=`	(TopoJSON) Set quantization as a fraction of the average segment length.

`ndjson`  (GeoJSON/JSON) Output newline-delimited records.

`gj2008`  (GeoJSON) Generate output that is consistent with the pre-RFC 7946 GeoJSON spec (dating to 2008).

`reverse-winding`  (GeoJSON) Reverse the winding order of GeoJSON polygon rings on export, so outer rings have clockwise order and holes have counter-clockwise order. This option will usually generate d3-compatible GeoJSON files, but it doesn't apply special spherical-geometry rules for very large polygons or ocean polygons.

`combine-layers`  (GeoJSON) Combine multiple output layers into a single GeoJSON file. All layers are included by default, even if a different target was set using the `-target` command. Use the `target=` option of `-o` to select which layers to include.

`geojson-type=`   (GeoJSON) Overrides the default output type. Possible values: "FeatureCollection", "GeometryCollection", "Feature" (for a single feature).

`no-null-props`   (GeoJSON) use `"properties": {}` instead of `"properties": null` when outputting a Feature with no attribute data.

`hoist=`  (GeoJSON) Move one or more properties to the root level of each Feature. Hoisting a field named "id" creates an id for each Feature. This option can also be used to create non-standard Feature attributes (as used by the tippecanoe program).

`metadata`  (SVG/TopoJSON/GeoJSON) Include metadata in output. In the case of SVG output, CRS and bbox data is embedded in the file, so when the SVG is re-imported the original geographic coordinates can be recovered. For GeoJSON output, this option re-emits non-structural top-level members that were present in the imported GeoJSON file, such as a legacy `crs` object, a top-level `id`, or non-standard members like `metadata`. Preserved members are passed through unchanged, so values that describe the data (e.g. a feature count) may become stale after editing. A preserved `crs` member is dropped if the dataset is reprojected with `-proj`.

`width=`    (SVG/TopoJSON) Set the width of the output dataset in pixels. When used with TopoJSON output, this option switches the output coordinates from geographic units to pixels and flips the Y axis. SVG output is always in pixels (default SVG width is 800).

`height=`    (SVG/TopoJSON) Similar to the `width` option. If both `height` and `width` are set, content is centered inside the `[0, 0, width, height]` bounding box.

`max-height=` (SVG/TopoJSON) Limit output height (units: pixels).

`margin=`   (SVG/TopoJSON) Set the margin between coordinate data and the edge of the viewport (default is 1). To assign different margins to each side, pass a list of values in the order `<left,bottom,right,top>` (similar to the `bbox=` option found in other commands).

`pixels=`  (SVG/TopoJSON) Output area in pixels (alternative to width=).

`id-prefix=` Prefix for namespacing layer and feature ids.

`svg-data=` (SVG) Export a comma-seperated list of data fields as SVG data-* attributes. Attribute names should match the following regex pattern: `/^[a-z_][a-z0-9_-]*$/`. Non-conforming fields are skipped.

`svg-scale=`   (SVG) Scale SVG output using geographical units per pixel (an alternative to the `width=` option).

`svg-bbox=<xmin,ymin,xmax,ymax>` (SVG)  Bounding box of SVG map in projected map units. By default, the extent of SVG output fits the content; this option lets you provide a custom extent. This could be useful when aligning the SVG output with other content layers, such as images or videos.

`raster-res=` (SVG) Resolution of embedded raster images, in raster pixels per SVG pixel. The default is `1`; larger values produce higher-resolution embedded images, up to the resolution of the source raster.

`linked-images` (SVG) Output raster images as separate JPEG or PNG files and link to them from SVG `<image>` elements instead of embedding them as data URIs.

`jpeg-quality=` (SVG/HTML/JPEG) JPEG quality for embedded or linked raster images, for the image of HTML output, or for JPEG output, from `1` to `100`. The default is `85`.

`responsiveness=` (HTML) `fixed` (the default) gives the map a fixed size in pixels, shrinking it to fit a narrower container (keeping its aspect ratio). `dynamic` makes the map fill the width of its container, keeping its aspect ratio.

HTML output of several frames of different widths is one file that shows one frame's map at a time, like ai2html's artboards: each map is shown from its own width up to the width of the next wider map, and the narrowest map at any smaller width. The switching is done with CSS container queries, so it follows the width of the map's container rather than the window, and needs no JavaScript. With `responsiveness=fixed`, only the narrowest map shrinks. Frames of the same width are written to separate files. A page can embed several HTML maps: element ids include a hash of the map, so maps exported to files of the same name don't collide.

`image-format=` (HTML) Format of the map image: `png` (the default) or `jpg`.

`html-labels` (HTML) Write anchored labels and text blocks as HTML text instead of SVG, placed where the SVG text would be. Their backgrounds and padding are drawn with CSS, and so fit the text as the browser lays it out. Lines break where they do in SVG. Callouts, icons and labels along paths stay in the SVG overlay, and the HTML labels are drawn above it.

`pixel-ratio=` (HTML/PNG/JPEG) Resolution of the map image, in image pixels per CSS pixel. The default is `2`, for sharp images on high-density displays.

`native-res` (PNG/JPEG) Size the image to match the pixels of the raster layers in the output, with no resampling. Use `pixel-ratio=` to enlarge the image by a fixed factor. This option requires a raster layer, can't be used with a map frame, and can't be combined with `width=`, `height=`, `max-height=`, `pixels=` or `svg-scale=`.

`fit-extent=<layer id>` (SVG) Use a layer (typically a layer containing a single rectangle) to set the extent of the map. Paths that overflow this extent are retained in the SVG output.

`point-symbol=square`  (SVG) Use squares instead of circles to symbolize point data.

`delimiter=`  (CSV) Set the field delimiter for CSV/delimited text output; e.g. `delimiter=|`.

`decimal-comma`  (CSV) Export numbers with decimal commas instead of decimal points (common in Europe and elsewhere).

`compression=`  (GeoParquet) Select Parquet column compression. One of: `snappy` `zstd` `none`. The default is `snappy`. (GeoTIFF) One of: `deflate` `none`. The default is `deflate`.

`level=`  (GeoParquet) Set the ZSTD compression level when using `compression=zstd`. Valid values are integers from 1 to 22.

`rowgroup=`  (GeoParquet) Set the number of rows in each row group. By default Mapshaper sizes row groups by their estimated size in bytes rather than by a fixed row count, aiming for around 16MB of uncompressed data per group, so that a layer of points and a layer of detailed polygons both produce groups of a similar size. Set this only if you know the access pattern you are writing for.

`show-all`  [Snapshot] All layers of the exported snapshot will be displayed when opened in the web UI.

**Example**
```bash
# Convert all the Shapefiles in one directory into GeoJSON
# files in a different directory.
mapshaper -i shapefiles/*.shp batch-mode -o geojson/ format=geojson
```

### -fetch

Download elevation or imagery tiles and import them as a new raster layer, download a vector basemap and import it as styled vector layers, or download unstyled map data from Overture. The area and coordinate system come from the map frame, or else from the target layer, or else from `bbox=` (in lat-long, when there is no target layer). Run `-fetch sources` to list the data sources.

`<source>` or `source=`  Name of a data source (elevation: tilezen, mapterhorn, copernicus, 3dep, 3dep-1m; imagery: bluemarble, blackmarble, usgs, naip, naip-cir, sentinel2, landsat, eox; vector: protomaps, openfreemap, overture), the URL template of a tile service, the URL or (on the command line) path of a [PMTiles](https://docs.protomaps.com/pmtiles/) archive of vector tiles, or the URL or (on the command line) path of a [MapLibre style](https://maplibre.org/maplibre-style-spec/).

The vector sources `protomaps` and `openfreemap` are styled OpenStreetMap basemaps: `protomaps` is a copy of a [Protomaps](https://protomaps.com/) build hosted by mapshaper and updated weekly, and `openfreemap` comes from [OpenFreeMap](https://openfreemap.org/). By default, each style layer becomes a mapshaper layer with style attributes. Icons that take their color from the style (SDF icons) are left out, and so are layers of a MapLibre style that reference other sources, such as raster hillshading.

`overture` reads the latest release of [Overture Maps](https://docs.overturemaps.org/). Features are unstyled, with an `id` and a few common fields, such as `subtype`, `class`, `name` and `name_en`. Road segments with the same attributes are joined, as are the one-degree tiles of land and ocean polygons. Attribution requirements depend on the layers; see [Overture's attribution page](https://docs.overturemaps.org/attribution/).

`themes=`  (vector) Comma-separated list of themes. Each theme selects one or more source layers, as shown in the tables below.

`layers=`  (vector) Comma-separated list of [Overture types](https://docs.overturemaps.org/schema/) or native vector tile layer names, not style layer names.

| Theme (`themes=`) | Protomaps layers (`layers=`) | OpenFreeMap layers (`layers=`) |
| --- | --- | --- |
| `boundaries` | `boundaries` | `boundary` |
| `buildings` | `buildings` | `building` |
| `earth` | `earth` | Not available |
| `landcover` | `landcover` | `landcover` |
| `landuse` | `landuse` | `landuse`, `park` |
| `places` (populated places) | `places` | `place` |
| `pois` | `pois` | `poi` |
| `roads` | `roads` | `transportation`, `transportation_name` |
| `water` | `water` | `water`, `waterway`, `water_name` |

| Overture theme (`themes=`) | Included layers (`layers=`) |
| --- | --- |
| `addresses` | `address` |
| `base` | `bathymetry`, `infrastructure`, `land`, `land_cover`, `land_use`, `water` |
| `buildings` | `building`, `building_part` |
| `divisions` | `division`, `division_area`, `division_boundary` |
| `places` (points of interest) | `place` |
| `transportation` | `connector`, `segment` |

To download Overture data, use `themes=`, `layers=` or both. For example, `-fetch overture themes=buildings layers=segment` fetches `building`, `building_part` and `segment`. Run `-fetch overture` alone to display the table without downloading data.

`fields=all`  (overture) Import all of Overture's attributes, instead of a few common ones. Nested values, such as `names` and `sources`, become JSON strings. Road segments and land tiles are not joined.

`style=`  (vector) Style of a basemap. protomaps: light (the default), dark, white, black, grayscale. openfreemap: liberty (the default), bright, positron, dark, fiord. Use none for unstyled layers (also with a style URL).

`compact`  (vector) Combine consecutive style layers of the same category and geometry type, preserving drawing order. For example, `-fetch protomaps compact` groups road lines into a transportation layer, but keeps bridges separate if a boundary layer intervenes. Each feature retains its original MapLibre style layer ID in `style_layer`. Requires a styled basemap.

`lang=`  (protomaps, overture) Language of names, as a language code. protomaps: the language of labels (default is en). overture: the language of the `name` field, for features that have a name in that language (default is each feature's local name).

`latin-labels`  (protomaps, openfreemap) Label places with their name in Latin script only. By default, where the local name is in another script (e.g. Arabic, Cyrillic or Hebrew), labels have two lines: the name in Latin script (with Protomaps, in the language of `lang=`) and the local name. A feature without a name in Latin script keeps its local name. With Protomaps, `lang=` must be a language written in Latin script, such as en, fr or es. Also works with a style URL whose labels use the `name:latin` and `name:nonlatin` fields of the OpenMapTiles schema.

`allow-overlaps`  (vector) Keep labels that overlap other labels or the edge of the frame, instead of leaving them out, so that every label in the tiles is available for choosing which to keep.

`year=`  Year of imagery, for sources with more than one (default is the latest).

`encoding=`  How a tile service's images encode their data: terrarium or mapbox (elevation), rgb (imagery) or bsq (float32 elevation from an ArcGIS exportImage URL).

`scheme=`  Tile numbering scheme of a tile service: xyz (default) or tms.

`zoom=`  Tile zoom level (default matches the resolution of the output).

`raster-res=`  Raster pixels per frame pixel (default is 2).

`bleed=`  Extra area around the frame, in frame pixels (default is 10).

`bbox=`  Area to fetch (xmin,ymin,xmax,ymax), instead of the frame.

`max-tiles=`  Maximum number of tiles to download (default is 500, or 200 for vector tiles).

Common options: `name=` `target=`

## Layer Commands

### -add-layer

Create an empty layer, for adding shapes (with `-add-shape`) or labels to. If there is a target layer, the new layer uses its coordinate system.

`geometry-type=`  (required) Type of geometry: point, polygon or polyline.

`name=`  Name of the new layer.

Common options: `target=`

### -copy

Copy the target layer or layers, of any kind: vector, raster or data-only. Each copy is added to the same dataset as its original, and the copies become the target of the next command. Copying a frame copies the layers in the frame as well.

`name=`  Name of the copy. By default, a copy has the same name as its original. Can only be used when copying a single layer. Required when copying a frame, because frames have unique names.

[`target=`](#common-options)

```bash
# Keep the states, and make a layer of the borders between them
mapshaper states.json -copy name=borders -innerlines -o output.svg

# Make a second map from the same layers, at a smaller size
mapshaper -i states.json -frame width=800 name=main \
  -copy target=main name=small \
  -frame target=small width=300 \
  -o maps/ target=main,small
```

### -drop

Delete the target layer(s) or elements within the target layer(s).

`fields=`  Delete a (comma-separated) list of attribute data fields. To delete all fields, use `fields=*`.

`geometry`  Delete all geometry.

`holes`  Delete any holes from a polygon layer.

`target=`  Layer(s) to target.

### -frame

Create a rectangular frame layer at a given display width. Frame size is used for scaling symbols and for setting the display size of SVG output. The geographical extent of the frame is based on the `bbox=` option or the bounding box of the target layer or layers, if `bbox=` is omitted. When fitting to target layers, the extent includes room for the point symbols and labels in those layers, and for the strokes and outer glows of their lines and polygons, as drawn at the frame's display size. With no margin, everything drawn falls inside the frame.

`width=`  Width of frame (e.g. 5in, 10cm, 600px; default is 800px)

`height=`  Height of frame (in addition to or instead of width= option)

`aspect-ratio=`  Aspect ratio of frame (optional)

`bbox=` Bounding coordinates of frame contents in projected map coordinates (xmin,ymin,xmax,ymax). If omitted, the bounding box of the target layer(s) is used.

`margin=` Padding around the frame's `bbox` in display units or as a percentage of the frame's width, e.g. 5cm 20px 5%. As in CSS, a percentage is of the width on every side (top and bottom included), so a single value gives an even margin. Takes one to four values in CSS order: all sides (`5%`); vertical and horizontal (`margin=10%,2%`); top, horizontal and bottom; or top, right, bottom and left (`margin='40px 2% 2% 2%'`). When the frame has a fixed width and height, the content is centered and the padding is a minimum on two sides. (The older `offset=` and `offsets=` options still work; they take a single value or a list in l,b,r,t order.)

`ignore-symbols`  Fit the frame to the coordinates of the target layers, without making room for symbols, labels and strokes

Other options: `name=` `target=`

### -merge-layers

Merge features from several layers into a single layer. Layers can only be merged if they have compatible geometry types. Target layers should also have compatible data fields, unless the `force` option is used.

`force`  Allow merging layers with inconsistent fields. When a layer is missing a particular field, the field will be added, with the values set to `undefined`. Using this option, you are still prevented from merging fields with different data types (e.g. a field containing numbers in one layer and strings in another). You are also still prevented from merging layers containing different geometry types.

`flatten` (polygon layers) Remove polygon overlaps by assigning overlapping areas to the last overlapping polygon (the topmost feature if features are rendered in sequence).

Common options: `name=` `target=`

```bash
# Example: Combine features from several Shapefiles into a single Shapefile.
# -i combine-files is used because files are processed separately by default.
mapshaper -i OR.shp WA.shp CA.shp AK.shp combine-files \
	-merge-layers \
	-o pacific_states.shp
```

### -rename-layers

Assign new names to layers. If fewer names are given than there are layers, the last name in the list is repeated with numbers appended (e.g. layer1, layer2).

`<names>` or `names=`  One or more layer names (comma-separated).

`target=`  Rename a subset of all layers.

```bash
# Example: Create a TopoJSON file with sensible object names.
mapshaper ne_50m_rivers_lake_centerlines.shp ne_50m_land.shp combine-files \
  -rename-layers water,land -o target=* layers.topojson 
```

### -target

Set the target layer or layers for the following command.

`<target>` or `target=`  Name or id of a layer (first layer is 1).

`type=`  Type of layer(s) to match (polygon, polyline or point). This is useful when importing GeoJSON files containing several types of geometry.

`isolate`  Separate the target layer from other layers that are grouped with it. Layers are grouped if they were imported together using `-i combine-files`, or if one was created from the other (e.g. using `+` or `-copy`). Some commands, including `-simplify`, `-smooth`, `-snap` and `-proj`, change every layer in a group, even if only one is targeted. After using `isolate`, these commands only change the isolated layer.

- If several layers from the same group are targeted, they stay grouped with each other.
- After a layer is isolated, its boundaries may stop matching the boundaries of the layers it was grouped with, for example if you simplify it.
- Isolating a layer can change its number, so it's best to refer to layers by name afterwards.

`name=`   Rename the target layer.

```bash
# Snap the vertices of one layer without changing the other
mapshaper -i states.shp counties.shp combine-files \
  -target counties isolate \
  -snap interval=10m \
  -o output/ target='*'
```

## Editing Commands


### -add-shape

Add a point, polyline or polygon to the target layer, or create a new layer containing the shape. Coordinates are in the target layer's coordinate system. When there is no target layer (e.g. when `-add-shape` is the first command), a new layer is created.

`coordinates=`  Vertices as a comma-separated list: `x,y` for a point, `x,y,x,y,...` for a polyline. A path that ends where it starts makes a polygon. Also accepts JSON arrays, e.g. `[[0,0],[1,1]]`.

`offsets=`  Additional vertices given as `dx,dy,...`, each one offset from the previous vertex, starting from the last vertex in `coordinates=`.

`closed`  Close an open path to make a polygon.

`extend`  Join a polyline to the polyline in the target layer that ends where the new line starts or ends, instead of adding a new feature.

`geojson=`  A GeoJSON Feature, FeatureCollection or geometry, as an alternative to `coordinates=`.

`properties=`  Attributes as a JSON object, e.g. `properties='{"name":"Route 1"}'`.

`+`  Add the shape to a new layer instead of the target layer.

Style options: any of the literal style properties accepted by [`-style`](#-style), such as `fill=`, `stroke=` and `stroke-width=`, are added to the new feature.

Common options: `name=` `target=`

#### Example
```bash
# Add a square to a new layer, using offsets
mapshaper -add-shape coordinates=0,0 offsets=0,10,10,0,0,-10 closed \
  fill=pink name=square -o square.json
```

### -affine

Transform coordinates by shifting, scaling and rotating. Not recommended for unprojected datasets.

`shift=`  X,Y shift in source units (e.g. 5000,-5000)

`scale=`  Scale (default is 1)

`rotate=`  Angle of rotation in degrees (default is 0)

`anchor=`  Center of rotation/scaling (default is center of the bounding box of the selected content)

`where=`  Use a JS expression to select a subset of features.

Common options: `target=`

### -buffer

Create buffer polygons around point, polyline or polygon features.

The buffer distance is given by the `<radius>` parameter. For layers in
longitude/latitude coordinates, distances such as `2km` or `500m` are measured
over the earth, so a one-kilometer buffer is approximately one kilometer on the ground. For projected layers, distances are measured in the layer's flat,
projected coordinate system, so be aware that results can be distorted if the layer is in a projection that does not preserve distances well across the data area.

For point layers, `-buffer` creates circular polygons. For polyline layers, it
creates rounded or flat-ended line buffers. For polygon layers, positive buffers expand polygons and shrink holes; negative buffers shrink polygons and expand holes. Negative buffers are only supported for polygon layers.

`<radius>` or `radius=` Buffer distance, as a constant or JavaScript expression.
Expressions can use data fields and geometry properties like `this.area`.
Distance units may be included in the radius value, for example `500m`, `2km`,
`1mi` or `1000ft`. If no units are given, meters are assumed when the dataset
has a known CRS. For datasets without CRS information, unitless radius values
are interpreted in source coordinate units.

`tolerance=` Acceptable radius error for line and polygon buffers. Values may be distances, such as `20m`,
or percentages of the buffer radius, such as `1%`. The default is `1%`. Buffer generation is faster using a small tolerance, but you can disable this optimization by setting `tolerance=0`.

`vertices=` [points] Number of vertices used to approximate each point buffer
circle. The default is 72.

`quad-segs=` [lines, polygons] Number of segments per quarter-circle in joins
and caps. The default is 8.

`cap-style=flat|round` [lines] End cap style for line buffers. The default is
`round`, or `flat` if the `left` or `right` option is used. A flat-cap buffer is the area covered by moving a straight edge, twice as
wide as the buffer radius, along the line at a right angle to it. If a line bends near
one of its ends, the buffer can extend past the end of the line.

`left` `right` [lines] Only buffer one side of each line. Left and right are relative to the direction of the line. One-sided buffers stop at the line instead of crossing it. If the buffered side of a line faces the other side of the same line, the buffer extends halfway across the gap. If a line curls around on itself, the buffer can extend out through the opening. With the default `tolerance=`, thin slivers of a buffer can sometimes cross the line. Use `tolerance=0` to prevent this (this can be very slow if the radius is large and the lines are detailed).

`offset-left` `offset-right` [lines] Create lines that are offset to one side of the original lines by the buffer distance, instead of buffer polygons. Offset lines have the same direction as the original lines. An offset line can have several parts, and it can be missing where there is not enough room for it, such as inside a tight curve.

`topological` [polygons] Buffer only unshared polygon boundaries, such as coastlines and empty holes. Buffer areas do not cover any
original polygon areas, and overlapping buffer areas are partitioned between features by proximity, so each point in a contested area is assigned to the nearest source polygon.

`fill-gaps` [polygons] Fill enclosed holes and narrow-mouthed inlets — gaps whose
opening is narrower than the buffer distance — without growing the outer
boundary (a river is filled up to its mouth, but the open coastline is left in
place). The filled area is partitioned among the adjacent features by proximity.

`max-widening=` [polygons, with `fill-gaps`] Fill interior gaps up to this
multiple of the buffer distance wide; wider gaps are kept open. The default is 5.
For example, with a 1km buffer distance and the default `max-widening` value, an interior gap is
filled if it is narrower than 5km and left open otherwise.

`merge-islands` [polygons, with `fill-gaps`] Also bridge a small isolated island
to a neighboring landmass when the gap between them is narrower than the buffer
distance. By default such islands are left separate (only a landmass smaller than
a disk of the mouth radius is treated as an island; gaps between larger landmasses,
such as a river between two states, are filled either way).

`geodesic` [projected data] Buffer using geodesic distances instead of projected planar distances.

Common options: `name=` `+` `target=`

```bash
# Buffer a line layer by 2 km
mapshaper roads.shp -buffer 2km -o roads_buffer.geojson

# Buffer the left side of each line
mapshaper roads.shp -buffer 2km left -o roads_left.geojson

# Create lines that are 50 meters to the right of the original lines
mapshaper roads.shp -buffer 50m offset-right -o roads_offset.geojson

# Create a topological coastline-style buffer around polygons
mapshaper counties.shp -buffer 100m topological -o counties_buffer.geojson

# Fill inlets and enclosed holes up to 500m wide without growing the coastline
mapshaper land.shp -buffer 500m fill-gaps -o land_filled.geojson
```

### -circles

Create a circle around each feature in a layer, around all of a layer's features or at a given location.

By default, each feature is replaced by the smallest circle that encloses it. Attribute data is retained. To draw circles around points, use `radius=` (or the [-buffer](#-buffer) command).

Circles in lat-long datasets are geodesic. They are divided if they cross the antimeridian and extended to the pole if they contain one. Features that extend across more than half of the globe can't be enclosed. In projected datasets, circles are drawn in projected coordinates, unless the `geodesic` option is used.

`single`          Create one circle around all the features in a layer.

`radius=`         Radius of the circles, as a distance (e.g. `50km`) or a JS expression. Circles are centered on the smallest circle that encloses each feature.

`center=<x,y>`    Create a circle at these coordinates, in a new layer. Requires `radius=`. This option works without a target layer, in which case coordinates that look like longitude and latitude are treated as such. If there is a target layer, the coordinates should use the same coordinate system as the target.

`offset=`         Padding to add to the radius, as a distance or as a percentage of the diameter.

`geodesic`        (projected data) Create circles with a constant distance on the ground, instead of on the map.

`vertices=`       Number of vertices in each circle. The default is 72, or 360 for circles made with `single` or `center=`.

Common options: `name=` `+` `target=`

```bash
# Example: Clip a layer of countries to a circle around Paris.
mapshaper countries.geojson \
  -circles center=2.35,48.85 radius=2000km name=circle \
  -clip target=countries circle \
  -o target=countries out.geojson

# Example: Create a circle around all the features in a layer, with some padding.
mapshaper islands.shp -circles single offset=5% -o circle.shp
```

### -classify

Assign colors or data values to each feature using one of several classification methods. Methods for sequential data include `quantile`, `equal-interval`, `hybrid` and `nice` or categorical classification to a data field.

`<field>` or `field=` Name of the data field to classify. On a raster layer, the band to color, e.g. `band2` (see **Classifying rasters**, below).

`band=`  [raster] Band to color, numbered from 1. An alternative to naming the band as a field.

`categorical`  Use categorical classification. Shortcut for `method=categorical`.

`save-as=`      Name of a (new or existing) field to receive the output of classification. The default output field for colors is `fill` or `stroke` (depending on geometry type) and `class` for non-color output.

`values=`       List of values to assign to data classes. If the number of values differs from the number of classes given by the (optional) `classes` or `breaks` option, then interpolated values will be calculated. Mapshaper uses d3 for interpolation.

`colors=` Takes a list of CSS colors, the name of a predefined color scheme, or `random`. Run the [-colors](#-colors) command to list all of the built-in color schemes. Similar to the `values=` option, if the number of listed colors is different from the number of requested classes, interpolated colors are calculated.

`non-adjacent`  Assign colors to a polygon layer in a randomish pattern, trying not to assign the same color to adjacent polygons. Mapshaper's algorithm balances performance and quality. Usually it can find a solution with four or five colors. If mapshaper is unable to avoid giving the same color to neighboring polygons, it will print a warning. You can resolve the problem by increasing the number of colors.

`stops=` A pair of comma-separated numbers (0-100) for limiting the output range of a color ramp.


`null-value=`   Value (or color) to use for invalid or missing data.

`classes=`      Number of data classes. This number can also be inferred from the `breaks=` or `values=` options. With `pivot=`, either the total number of classes (including the pivot class), or two numbers: the classes below and above the pivot (not counting the pivot class).

`pivot=`        Classify diverging data: classes step away from a pivot value on either side. The value is a number, `median`, `mean` or `auto` (`0` if the data has values both below and above 0, or else the median). Each side is classified separately, using `quantile`, `equal-interval`, `nice` or `hybrid` classification (or `breaks=`). The middle color of a color scheme or of a list of colors is the color of the pivot class (an even-numbered list interpolates one). With `breaks=`, a pivot that is one of the breaks divides the classes, and a pivot inside a class makes it the pivot class.

`pivot-range=`  A pair of comma-separated numbers giving the range of the pivot class. By default, the pivot class is centered on the pivot and is one class wide (for `quantile`, it holds an average class's share of the features nearest the pivot). With `pivot-range=`, `pivot=` defaults to the middle of the range.

`no-pivot-class` Omit the pivot class: the two sides meet at the pivot.

`pivot-class` Add a pivot class to `continuous` output, which has none by default. The pivot class gets the center color, without interpolation.

`breaks=`       Specify user-defined sequential class breaks (an alternative to automatic classification using `quantile`, `equal-interval`, etc.). Breaks can be values or percentages of the data range, or a mix, e.g. `breaks=0,30%,60%`; `30%` is 30% of the way from the lowest value to the highest (or between the `outer-breaks=` values, if given). The values that percentages resolve to are printed.

`outer-breaks=`  A pair of comma-separated numbers setting min and max breakpoints to use when computing class breaks. This setting overrides the default behavior, which is to use the min and max values of the data field being classified. This setting can be used to prevent extreme data values (outliers) from affecting equal-interval classification. Also useful for setting outside breakpoints for continuous color ramps (when using the `continuous` option).

`method=`       Classification method. One of: `quantile`, `equal-interval`, `nice`, `hybrid` (sequential data), `categorical`, `non-adjacent` and `indexed`. This parameter is not required if the classification method can be inferred from other options. For example, the `index-field=` parameter implies indexed classification, the `categories=` parameter implies categorical classification.

`quantile`      Use quantile classification. Shortcut for `method=quantile`.

`equal-interval` Use equal interval classification. Shortcut for `method=equal-interval`.

`nice`          Same as `method=nice`. This scheme finds equally spaced, round breakpoints that roughly divide the dataset into equal parts (similar to quantile classification).

`invert`        Reverse the order of colors/values.

`continuous`    Output continuously interpolated values, for unclassed/continuous-color maps. Discrete color values are treated as control points, determining the shape of the continuously interpolated color gradient. With `method=quantile`, each value is placed on the gradient by its rank among the data (tied values share their average rank), so the number of colors affects only the shape of the gradient; with a pivot, each side is ranked separately. With other methods, values are interpolated linearly between the class breaks.

`interpolation=`    How intermediate colors are calculated when colors are interpolated. `oklch` (the default) uses the perceptually uniform OKLCH color space. Lightness, chroma and hue are interpolated separately. This gives evenly spaced steps in lightness and color saturation, avoiding the dull midtones that RGB mixing can produce. Where an `oklch` color falls outside the sRGB gamut, it is fitted as described under `vibrance=`. `rgb` mixes colors in RGB space, which was the default before v0.8.0.

`vibrance=`    Boost the chroma (vividness or saturation) of colors interpolated in OKLCH (not available with `interpolation=rgb`). The sRGB gamut holds little chroma near black and white, so a linear ramp between a dark color and a light one may appear under-saturated. The value of `vibrance`, which varies from `0` to `1`, determines how much OKLCH chroma is added to every color of the interpolation. The default is `0`.

With OKLCH interpolation, when a color falls outside the sRGB gamut, its hue is held constant and chroma is reduced to fit. Lightness may be shifted by a small amount.

`index-field=`  Use class ids that have been precalculated and assigned to this field. Values should be integers from `0 ... n-1` (where n is the number of classes). `-1` is the null value.

`precision=`    Round data values before classification (e.g. `precision=0.1`).

`categories=`   List of values in the source data field. Using this option triggers categorical classification. If `colors=` lists fewer colors than there are categories, the colors are repeated in order. Without `categories=` (or with `categories=*`), the categories are the field's values, except empty ones (null, undefined, empty strings and NaN), which get `null-value=`.

`other=`  Default value for categorical classification. This value is used when the value of the source data field is not present in the list of values given by `categories=`. Defaults to `null-value=` or null.

**Classifying rasters**

On a data raster (such as a DEM or a land cover raster), `-classify` sets a color palette for displaying the raster in the web UI and in SVG and image output. To remove a palette, use `-style clear`.

A raster with one band is classified without naming a band. Otherwise name the band, e.g. `-classify band2` or `-classify band=2`.

Some options are not available for rasters: `save-as=`, `values=`, `index-field=`, `non-adjacent`, `method=indexed`, `method=blacki` and the key options.

Breaks are calculated from a sample of up to one million pixels. Categorical classification requires an integer band; by default the categories are all the band's values. `null-value=` sets the color of nodata pixels, which are transparent by default. `other=` colors values that are not listed in `categories=`. With `continuous quantile`, the gradient is calculated from up to 32 quantiles (or from every value, if the band has few of them).

`land-colors=`  [raster] Color an elevation raster with hypsometric tints, at fixed elevations: the name of a preset, a single color (e.g. `land-colors=#dddddd`, for solid land on a bathymetric map), or a list of colors (which needs `land-breaks=`). There are six climate zone presets (`desert`, `steppe`, `tropical`, `temperate`, `boreal` and `polar`) and three miscellaneous presets (`atlas`, `lowland` and `highland`). `blended` mixes the six climate presets by climate zone. The zones are derived from the Köppen-Geiger classification for 1991-2020 (Beck et al. 2023, Scientific Data 10, 724, CC BY 4.0). It is meant for maps of the world and of large regions. To recolor some of the presets of a blend, give each one's name before its colors, e.g. `land-colors=desert:#c9b98a,...,polar:#f4efe6,...`; presets that aren't named keep their own colors. Without `land-colors=`, `sea-colors=` colors only the sea.

`land-breaks=`  [raster] The elevation of each land color, in the band's units, lowest first. With a preset, it moves the preset's elevations, giving every one of them; the presets of a blend share their elevations.

`land-classed`  [raster] Color the land in classes rather than continuously (not with `blended`): each class runs from one elevation up to the next, and the first one also takes everything below its elevation.

`sea-colors=`  [raster] What to do with the sea area of an elevation raster. `transparent` leaves sea areas uncolored (the default with `land-colors=`); `land` colors them like other values; `pale`, `blue` or `gray` colors them by depth, with bathymetric tints at fixed depths; a single color (e.g. `sea-colors=#a6c8e0`) colors them solidly; a list of colors (which needs `sea-breaks=`) gives custom tints. `blue` and `gray` are the names of presets; for solid blue or gray, give a hex color. The sea is the area at or below 0 that connects to the edge of the raster or to pixels without a value. Basins below sea level enclosed by land, such as the Dead Sea, are not treated as sea. Inland seas that a world map's coarse pixels can enclose (the Mediterranean, Black, Caspian, Baltic and Red Seas, the Persian Gulf, Hudson Bay and a few others) come from a built-in list, even in a DEM without their depths; this needs the raster's coordinate system. Without one, an enclosed basin more than 500 m deep is treated as sea. `sea-colors=` also works with other colors for the land, given by `colors=`.

`sea-breaks=`  [raster] The depth of each sea color, in the band's units, deepest first (e.g. `sea-breaks=-6000,-2000,-200,0`). With a preset, it moves the preset's depths, giving every one of them.

`sea-classed`  [raster] Color the sea in classes rather than continuously: each class runs from one depth down to the next, and the deepest one also takes everything below its depth.

The options `hypsometric=`, `sea=` and `classed`, and lists named `sea:` in `colors=` and `breaks=`, from earlier versions, still work.

**Options for generating SVG keys**

`key-style=`         One of: simple, gradient, dataviz

`key-name= `         Name of output SVG file

`key-width=`         Width of key in pixels

`key-font-size=`     Font size of tic labels in pixels

`key-tile-height=`   Height of color tiles in pixels

`key-tic-length=`    Length of tic mark in pixels

`key-label-suffix=`  String to append to each label

`key-last-suffix=`   String to append to the last label


**Examples**

```bash
# Color a DEM with a continuous ramp from 0m to 3000m
mapshaper dem.tif -classify colors=#2b5c3f,#c9b98a,#f4efe6 continuous \
  equal-interval outer-breaks=0,3000 -o out.png

# Color a world DEM with tints that blend between climate regions
mapshaper world-dem.tif -classify land-colors=blended -proj +proj=eqearth -o world.png

# The same, with the ocean colored by depth
mapshaper world-dem.tif -classify land-colors=blended sea-colors=pale -proj +proj=eqearth -o world.png

# Custom land colors in classes, and the shallow sea in two classes
mapshaper dem.tif -classify land-colors=#b2c9ba,#e8dcb5,#c8a47e land-breaks=0,200,800 land-classed \
  sea-colors=#2f79a6,#9fd0ea sea-breaks=-50,0 sea-classed -o out.png

# Apply a sequential color ramp to a polygon dataset using quantiles.
mapshaper covid_cases.geojson \
  -classify save-as=fill quantile color-scheme=Oranges classes=6 \
  -o out.geojson

# Color the change in population on either side of 0, with a class
# for small changes
mapshaper counties.shp \
  -classify pop_change pivot=0 pivot-range=-1,1 equal-interval colors=RdBu classes=9 \
  -o out.shp
```

### -clean

This command attempts to repair various kinds of abnormal geometry that might cause problems when running other mapshaper commands or when using other software.

Features with null geometries are deleted, unless the `allow-empty` flag is used.

Polygon features are cleaned by removing overlaps and filling small gaps between adjacent polygons. Areas that are contained by more than one polygon (overlaps) are assigned to the polygon with the largest area.

A filled gap goes to the feature it shares the longest boundary with, except where it borders three or more features: such a gap is divided between them, each receiving the part of it that lies nearest, so that a crack running past several features does not become a spur on whichever one claimed it. A gap narrower than the detail of the data around it is given whole to one feature instead — that moves a boundary by less than the width of the gap, where dividing it would give several features a hair-thin sliver each.

A boundary that two neighboring features each carry their own copy of, differing only in the last digits of its coordinates, is merged into one shared boundary. Left alone, the hair-thin gap between the two copies would be filled like any other gap, and awarded to one of the features, which would then carry a zero-width spike along a boundary it shares with its neighbors — visible as a stray line as soon as that feature is drawn with an outline.

Only gaps that are completely enclosed by polygons can be filled. Use `close-outer-gaps` to reach a crack that opens onto the outside instead.

Line features are cleaned by removing self-intersections within the same path. Self-intersecting paths are split at the point of intersection and converted into multiple paths within the same feature. When two separate paths intersect in-between segment endpoints, new vertices are inserted at the point of intersection.

Point features are cleaned by removing duplicate coordinates within the same feature.

`gap-width=`  (polygons) Fill gaps narrower than this width (e.g. `2m`, `0`). Each gap’s width is estimated from its area and perimeter (roughly, how wide a long thin shape would be if straightened out), so slender cracks are filled while more compact holes of similar area, such as small lakes, are more likely to be kept. The default is an automatic width based on the geometry of the layer.

`close-outer-gaps`  (polygons) Close cracks that open onto the outside of the mosaic, up to the width set by `gap-width=`. Such a crack is not enclosed by polygons, so there is no gap for the ordinary filling to find. Its mouth is pinched shut where the two sides come within that width of each other, which encloses it, and it is then filled — or divided between its neighbors, where it borders three or more of them — like any other gap. Only the pinched pair of vertices moves, half the width of the mouth each, and interior gaps are filled exactly as they are without this option. It is opt-in because it seals off narrow openings in a coverage, which are not always mistakes.

`gap-fill-area=`  (polygons, deprecated) Use `gap-width=` instead. Gaps smaller than this area will be filled; larger gaps will be retained as holes in the polygon mosaic. Example values: 2km2 500m2 0.

`sliver-control=` (polygons, deprecated) Use `gap-width=` instead. Preferentially remove slivers (polygons with a high perimeter-area ratio). Accepts values from 0-1, default is 1. Implementation: multiplies the area of gap areas by the "Polsby Popper" compactness metric before applying area threshold.

`overlap-rule=` (polygons) Assign overlapping polygon areas to one of the overlapping features based on this rule. Possible options are: min-id, max-id, min-area, max-area (default is max-area).

`allow-overlaps` Allow features to overlap each other. The default behavior is to remove overlaps.

`snap-interval=` Snap vertices within a given threshold before performing other kinds of geometry repair. Defaults to a very small threshold. Uses source units.

`rewind` Fix errors in the winding order of polygon rings. Without this option, rings with incorrect winding order are removed, and a warning is shown if a polygon loses all of its geometry.

`allow-empty`  Allow null geometries, which are removed by default.

Common options: `target=`


### -clip

Remove features or portions of features that fall outside a clipping area.

`<source>` or `source=` Clip to a set of polygon features. Takes the filename or layer id of the clip polygons.

`bbox=<xmin,ymin,xmax,ymax>` Delete features or portions of features that fall outside a bounding box.

`bbox2=` Faster bounding box clipping than `bbox=` (experimental).

`remove-slivers` Remove tiny sliver polygons created by clipping.

`nodata-color=` (raster) Color for raster pixels removed by clipping. The default is transparent, as with [`-proj`](#-proj) `nodata-color=`.

Common options: [`name=` `+` `target=`](#common-options)

Raster layers are cropped to the bounding box of the clip polygons, and pixels whose centers are outside the polygons are removed. Clipping to a layer that is not a polygon layer crops a raster to the layer's bounding box.

```bash
# Example: Clip a polygon layer using another polygon layer.
mapshaper usa_counties.shp -clip land-area.shp -o clipped.shp
```

### -colorizer

Define a function for converting data values to colors that can be used in subsequent calls to the `-style` command.

`name=`  Name of the colorizer function.

`colors=`  List of CSS colors.

`random`  Randomly assign colors. Uses `colors=` list if given.

`breaks=`  Ascending-order list of breaks (thresholds) for creating a sequential color scheme.

`categories=`  List of data values (keys) for creating a categorical color scheme.

`other=`  Default color for categorical scheme (defaults to `nodata` color).

`nodata=` Color to use for invalid or missing data (default is white).

`precision=` Rounding precision to apply to numerical data before converting to a color (e.g. 0.1).

```bash
# Example: define a function for a sequential color scheme
# and assign colors based on data values
mapshaper data.json \
  -colorizer name=getColor \
    colors='#f0f9e8,#bae4bc,#7bccc4,#2b8cbe' breaks=25,50,75 \
  -each 'color = getColor(PCT)' \
  -o output.json

# Example: define a function for a categorical color scheme
# and use it to assign fill colors
mapshaper data.json \
  -colorizer name=calcFill colors='red,blue,green' \
    categories='Republican,Democrat,Other' \
  -style fill='calcFill(PARTY)' \
  -o output.svg
```

### -dashlines

Split lines into sections, with or without a gap.

`dash-length=`  Length of split-apart lines (e.g. 200km)
`gap-length=`   Length of gaps between dashes (default is 0)
`scaled`        Scale dashes and gaps to prevent partial dashes
`planar`        Use planar geometry
`where=`        Use a JS expression to select a subset of features.

### -define

Create variables and functions that can be used in the JavaScript expressions of later commands. Unlike most commands, `-define` can be used before any data is imported.

`<expression>` or `expression=`  One or more assignments, separated by commas.

Variables can also be used in [`{{VAR}}` interpolation](/docs/essentials/command-line.html.md#variable-interpolation). To load longer functions from a file, use [`-include`](#-include) or [`-require`](#-require). See [JavaScript expressions](/docs/guides/expressions.html.md#loading-helpers) for more information.

```bash
# Example: define a constant and a function
mapshaper routes.geojson \
  -define 'KM_PER_MILE = 1.609344, toKm = function(mi) {return mi * KM_PER_MILE}' \
  -each 'KM = toKm(MILES)' \
  -o out.geojson
```

### -densify

Add vertices along the segments of polyline and polygon features, so that no
segment is longer than a given interval. Densifying before reprojecting allows long straight segments to follow a curved path. Densifying can also improve the quality of geodesic buffers.

New vertices are interpolated along one of three paths. For lat-long datasets the
default is `geodesic`; for projected datasets the only supported mode is `planar`.

`<interval>` or `interval=` Maximum segment length. For `geodesic` and `rhumb`
interpolation this is a ground distance and may include units, for example
`100km`, `500m`, `50mi` or `1000ft` (a value without units is interpreted as
meters). For `planar` interpolation of a lat-long dataset the interval is in
decimal degrees (for example `2` or `0.5deg`); for `planar` interpolation of a
projected dataset it is in the layer's coordinate units.

`geodesic` [lat-long, default] Interpolate along the ellipsoidal shortest path
between two vertices.

`rhumb` [lat-long] Interpolate along a rhumb line (a line of constant compass
bearing).

`planar` [default for projected data] Interpolate along a straight line in the
layer's coordinate space.

### -dissolve

Aggregate groups of features using a data field, or aggregate all features if no field is given. For polygon layers, `-dissolve` merges adjacent polygons by erasing shared boundaries. For point layers, `-dissolve` replaces a group of points with their centroid. For polyline layers, `-dissolve` tries to merge contiguous polylines into as few polylines as possible.

For polygon layers, `-dissolve` repairs topology before dissolving, so it produces correct results on inputs that contain overlaps, gaps or other topology errors. The `no-repair` option skips this step for a faster (but less robust) dissolve.

`<fields>` or `fields=` (optional) Name of a data field or fields to dissolve on. Accepts a comma-separated list of field names.

`group-points`   [points] Group the points from each dissolved group of features into a multi-point feature instead of converting multiple points into a single-point centroid feature.

`weight=`  [points] Name of a field or a JS expression for generating weighted centroids. For example, the following command estimates the "center of mass" of the U.S. population: ` mapshaper census_tracts.shp -points -dissolve weight=POPULATION -o out.shp`

`planar`   [points] Treat decimal degree coordinates as planar cartesian coordinates when calculating dissolve centroids. (By default, mapshaper calculates the centroids of lat-long point data in 3D space.)

`gap-width=`  [polygons] Fill gaps narrower than this width (e.g. `2m`, `0`). Each gap’s width is estimated from its area and perimeter (roughly, how wide a long thin shape would be if straightened out), so slender cracks are filled while more compact holes of similar area, such as small lakes, are more likely to be kept. When gap filling is enabled, the default is an automatic width based on the geometry of the layer.

`gap-fill-area=`  [polygons, deprecated] Use `gap-width=` instead. Gaps smaller than this area will be filled; larger gaps will be retained as holes in the polygon mosaic. Example values: 2km2 500m2 0.

`sliver-control=` [polygons, deprecated] Use `gap-width=` instead. Preferentially remove slivers (polygons with a high perimeter-area ratio). Accepts values from 0-1, default is 1. Implementation: multiplies the area of gap areas by the "Polsby Popper" compactness metric before applying area threshold.

`allow-overlaps` [polygons] Allow dissolved groups of features to overlap each other. The default behavior is to remove overlaps.

`no-repair` [polygons] Skip topology repair before dissolving. Use when the input is known to be clean and you want a faster dissolve. Mapshaper checks for segment intersections and prints a warning if the assumption appears to be wrong, but it still performs the dissolve. Incompatible with `gap-width=`, `gap-fill-area=`, `sliver-control=` and `allow-overlaps`.

`calc=` Use built-in JavaScript functions to create data fields in the dissolved layer. See example below; see [-calc](#-calc) for a list of supported functions.

`sum-fields=` Fields to sum when dissolving (comma-sep. list).
          
`copy-fields=`  Fields to copy when dissolving (comma-sep. list). Copies values from the first feature in each group of dissolved features.

`multipart`  Group features from the target layer into multipart features, without otherwise modifying geometry.

`where=`   Use a JS expression to select a subset of features to dissolve.

Common options: `name=` `+` `target=`

```bash
# Example: Aggregate county polygons to states
mapshaper counties.shp -dissolve STATE -o states.shp

# Example: Use the calc= option to count the number of dissolved features
# and perform other calculations
mapshaper counties.shp \
  -dissolve STATE calc='n = count(),
                        total_pop = sum(POP),
                        max_pop = max(POP),
                        min_pop = min(POP)'
```


### -dissolve2

Deprecated alias for [`-dissolve`](#-dissolve). The topology-repairing behavior of `-dissolve2` has been promoted to be the default behavior of `-dissolve`. Existing scripts that use `-dissolve2` will continue to work but print a deprecation notice.

### -divide

Divide a polyline layer by a polygon layer, or divide a polygon layer by a polyline layer.

**Dividing lines by polygons.** Line features that cross polygon boundaries are divided into separate features. Data fields from the polygon layer are copied to the line layer, as in the `-join` command.

**Dividing polygons by lines.** Polygon features that are crossed by a line are divided into separate features. Each piece gets a copy of the original feature's data.

- A line only divides a polygon if it goes all the way across, either by itself or in combination with other lines. Lines that end inside a polygon have no effect.
- If a feature has parts that are not divided, like islands, they stay with the largest piece. Use [`-explode`](#-explode) first to make every part a separate feature.
- Overlapping polygons are divided separately, and still overlap afterwards.

`<file|layer>` or `source=` File or layer containing polygon features (for dividing lines) or polyline features (for dividing polygons).

`fields=`  (lines only) A comma-separated list of fields to copy from the polygon layer (see `-join` command).

`calc=` (lines only) Use JS assignments and built-in functions to convert values from the polygon layer to (new) fields the target table (see `-join` command).

Other options: `target=`

```bash
# Example: Divide counties along rivers
mapshaper counties.shp -divide rivers.shp -o divided_counties.shp
```

### -dots

Fill polygons with random points, for making dot density maps. This command should be applied to projected layers.

`<fields>` or `fields=`  List of one or more data fields containing data for the number of dots to place in each polygon.

`colors=`	List of dot colors (one color for each field  in the `fields=` parameter). Dots of different colors are placed in random sequence, so dots of one color do not consistently cover up dots of other colors in the densest areas.

`values=` List of values to assign to dots (alternative to `colors=`).

`save-as=`  Name of a (new or existing) field to receive the assigned colors or values. (By default, colors are assigned to the `fill` field.)

`r=`	Dot radius in pixels.

`evenness=`	A value from 0-1. 0 corresponds to purely random placement, 1 maintains (fairly) even spacing between the dots within each polygon. The default is 1.

`per-dot=` A number for scaling data values. For example, use `per-dot=100` to make a map that displays one dot per 100 people (or whatever entity is being visualized).

`spread=` (0, 1 or 2) How far to share fractions of dots between polygons. Used with `per-dot=`. Values are rarely an exact number of dots, so each polygon has a fraction of a dot left over. By default (`spread=1`), polygons that share a border combine these fractions to make additional dots, and each field gets the correct total number of dots. `spread=2` also includes the neighbors of those neighbors, which can improve the distribution of groups that are thinly spread. `spread=0` rounds each polygon separately, which can cause small groups to disappear from the map. Mapshaper displays the number of dots drawn and the number expected for each field.

![Three dot maps of Illinois. With spread=0, many Asian dots and all of the Other dots are missing. With spread=1 and spread=2, both groups are shown across the state.](/docs/images/dots-spread.png)

Two of five population groups in Illinois census tracts, with one dot per 2,000 people. The correct totals are 374 dots (Asian) and 240 dots (Other).

`copy-fields=` List of fields to copy from the original polygon layer to each dot feature.

`multipart` Combine groups of same-color dots into multi-part features.

Other options: `name=` `+` `target=`


### -each

Apply a JavaScript expression to each feature in a layer. Data properties are available as local variables; the feature's geometry-derived properties are available on the `this` object (e.g. `this.area`, `this.centroidX`, `this.bbox`).

**Tip:** Enclose JS expressions in single quotes when using the bash shell (Mac and Linux) to avoid shell expansion of `!` and other special characters. Using the Windows command interpreter, enclose JS expressions in double quotes.

`<expression>` or `expression=`  JavaScript expression to apply to each feature.

`where=`  Secondary boolean JS expression for targetting a subset of features.

`target=`  Layer to target.

The same expression syntax and execution context are used by all commands that support expressions. See [JavaScript expressions](/docs/guides/expressions.html.md) for the full reference. The [Basics](/docs/examples/basics.html.md) page has practical recipes that put expressions to work.

**Examples**

```bash
# Create two fields
mapshaper counties.shp \
  -each 'STATE_FIPS=COUNTY_FIPS.substr(0, 2), AREA=this.area' \
  -o out.shp

# Delete two fields
mapshaper states.shp -each 'delete STATE_NAME, delete GEOID' -o out.shp

# Rename a field
mapshaper states.shp -each 'STATE_NAME=NAME, delete NAME' -o out.shp

# Print the value of a field to the console
mapshaper states.shp -each 'console.log(NAME)'

# Assign a new data record to each feature
mapshaper states.shp -each 'this.properties = {FID: this.id}' -o out.shp
```


### -erase

Remove features or portions of features that fall inside an area.

`<source>` or `source=` File or layer containing erase polygons. Takes the filename or layer id of the erase polygons.

`bbox=<xmin,ymin,xmax,ymax>` Delete features or portions of features that fall inside a bounding box. Similar to `-clip bbox=`.

`bbox2=` Faster bounding box erasing than `bbox=` (experimental).

`remove-slivers` Remove tiny sliver polygons created by erasing.

Common options: [`name=` `+` `target=`](#common-options)

```bash
# Example: Erase a polygon layer using another polygon layer.
mapshaper usa_counties.shp -erase lakes.shp -o out.shp
```


### -explode

Divide each multi-part feature into several single-part features.

Common options: `target=`


### -filter

Apply a boolean JavaScript expression to each feature, removing features that evaluate to false.

`<expression>` or `expression=`  JS expression evaluating to `true` or `false`. Uses the same execution context as [`-each`](#-each).

`bbox=` Retains features that intersect the given bounding box (xmin,ymin,xmax,ymax).

`invert`  Invert the filter -- retain only those features that would have been deleted.

`remove-empty` Delete features with null geometry. May be used by itself or in combination with an `<expression>`.

Common options: [`name=` `+` `target=` ](#common-options)

```bash
# Example: Select counties from New England states
mapshaper usa_counties.shp \
  -filter '"ME,VT,NH,MA,CT,RI".indexOf(STATE) > -1' \
  -o ne_counties.shp
```

<!--
### -filter-detail

Remove intricate, sub-scale detail that `-smooth` cannot generalize cleanly. This is an optional preprocessing step before smoothing: features such as jetties, breakwaters, narrow inlets and fjords are too thin and too convoluted for a low-pass filter to average away, and smoothing them tends to leave kinks or even self-intersections. `-filter-detail` cuts those features out first, so the subsequent `-smooth` sees a cleaner line.

Unlike `-simplify`, it does not thin the whole line — that would starve `-smooth`, which makes a better approximation of the original when it has more vertices to work with. Instead it cuts only where there is genuine convoluted detail and leaves everything else at full resolution. It works in two phases:

1. **Find candidate chords** with a chord-length-gated weighted Visvalingam peel — the same vertex ranking `-simplify`'s default method uses. Vertices are removed least-significant first (smallest angle-weighted triangle area), so a thin feature is peeled from its tip inward and each removal sweeps the smallest possible triangle, finding the shortest chord that would slice the feature off. A vertex is only eligible when the chord that would replace it is no longer than the detail distance, which segments the line into runs that each fit within the detail scale and bounds every candidate chord.

2. **Cut selectively, span by span.** Within each run, find the span whose chord is shortest relative to the original path across it — the most convoluted *tortuosity* — and cut it to its chord when that ratio is above the threshold, then continue. Everything not cut keeps its original vertices, so gentle stretches stay at full detail. Because the decision is per span rather than per run, a small spike is removed whether it sits alone or is embedded in a long gentle stretch; removal depends on how convoluted a feature is, not on how small it is relative to the distance.

Like `-simplify` and `-smooth`, this rewrites shared arc vertices in place and always preserves arc endpoints (topology nodes), so polygon boundaries stay coincident and topology is preserved. It applies to all polygon and polyline layers in a dataset, and any pending simplification is locked in first.

**Options**

`<distance>` or `distance=`  Detail size threshold as a distance (e.g. `1km`), and the longest chord the filter is allowed to create. Convoluted features narrower than this are cut; wider features are left alone. A good starting point is the same distance you pass to `-smooth`. If the unit is omitted, uses meters for unprojected data in spherical mode, otherwise the source units.

`tortuosity=`  How convoluted a span must be before it is cut, measured as original sub-path length divided by chord length (default `2`). Higher values keep more detail (only very convoluted features are removed); values near `1` cut almost every sub-distance span.

`weighting=`  Visvalingam angle-weight coefficient (default `0.7`, matching `-simplify weighted`). Higher values rank sharply-angled (spiky) vertices as less significant; `weighting=0` ranks purely by triangle area.

`planar`  Treat lng,lat coordinates as planar x,y instead of measuring distances and areas on the sphere (the default for unprojected data). Projected data is always measured planar.

Common options: `target=`

**Examples**
```bash
# Strip convoluted coastal detail, then smooth.
mapshaper coast.shp -filter-detail 1km -smooth 1km -o out.shp

# Remove detail finer than 200m before a 1km smooth.
mapshaper coast.shp -filter-detail 200m -smooth 1km -o out.shp

# Keep more detail by only cutting the most convoluted features.
mapshaper coast.shp -filter-detail 1km tortuosity=3 -smooth 1km -o out.shp
```
-->

### -filter-fields

Delete fields in an attribute table, by listing the fields to retain. If no files are given, then all attributes are removed.

`<fields>` or `fields=`   Comma-separated list of data fields to retain.

`invert`  Invert the filter -- delete the listed fields instead of retaining them.

`allow-missing`  Skip any listed fields that don't exist, instead of stopping with an error. Useful for processing several files or layers that have different fields.

Common options: `target=`

```bash
# Example: Retain two fields
mapshaper states.shp -filter-fields FID,NAME -o out.shp
```

### -filter-islands

Remove small detached polygon rings (islands), or small groups of lines that are not connected to the rest of a layer. If `min-area=` and `min-vertices=` are both used, islands that fall below either threshold are removed.

An island is a polygon that doesn't share a boundary with any other polygon in the layer. Islands are removed together with any holes they contain. Holes in other polygons are not affected. A feature consisting of a single small island is removed entirely (leaving a feature with null geometry), unless the `keep-shapes` option is used.

For line layers, use `min-length=` to remove detached lines, like isolated pieces of a road network. Lines are connected if they share a vertex. Lines that cross without sharing a vertex, like a road and a bridge, are not connected, and neither are lines that end just short of another line. If your data is missing vertices at intersections, you can add them by running [`-clean`](#-clean) first (this also connects bridges to the lines they cross).

`min-area=` Remove small-area islands using an area threshold (e.g. 10km2). The area of an island includes any holes.

`min-vertices=` Remove low-vertex-count islands.

`min-length=` [lines] Remove groups of connected lines with a total length below this threshold (e.g. `1km`). A line that isn't connected to any other line is a group of one.

`filter-groups` Treat a group of adjacent polygons as a single island. The thresholds are applied to the group as a whole, and a group is either removed or kept in its entirety. By default, polygons that share a boundary with another polygon are never removed.

`keep-shapes` Prevent features from disappearing, by keeping the largest ring of each feature (including any holes). With `filter-groups`, this protects the entire group that the ring belongs to. For line layers, this option protects the group containing the longest part of each feature, so it only has an effect on parts of multi-part features.

`remove-empty` Delete features with null geometry.

[`target=`](#common-options)

```bash
# Example: Remove parts of a road network that are not connected to the main
# network, if they contain less than 1km of roads.
mapshaper roads.shp -filter-islands min-length=1km remove-empty -o connected.shp
```


### -filter-slivers

Remove small polygon rings.

`gap-width=` Remove rings narrower than this width (e.g. `2m`, `0`). Width is estimated from area and perimeter, the same way `-clean` estimates gap width. The default is an automatic width based on the geometry of the layer.

`min-area=` (deprecated) Use `gap-width=` instead. Area threshold for removal (e.g. 10km2).

`sliver-control=` (deprecated) Use `gap-width=` instead. Preferentially remove slivers (polygons with a high perimeter-area ratio). Accepts values from 0-1, default is 1. Implementation: multiplies the area of polygon rings by the "Polsby Popper" compactness metric before applying area threshold.

`remove-empty` Delete features with null geometry.

[`target=`](#common-options)

### -graticule

Create a graticule layer appropriate for the target dataset's projection. Bounded and interrupted projections include matching outline paths.

`polygon` Create a polygon enclosing the entire area of the graticule. Useful for creating background or outline shapes for bounded and interrupted projections.

`outline` Create the same boundary as the `polygon` option, as a polyline layer.

`interval=` Specify the spacing of graticule lines (in degrees). Common options are: 5, 10, 15, 30, 45. Default is 10.

`base=` Longitude to align meridians to (the default is 0). For example `interval=10 base=5` places meridians at 5, 15, 25 and so on, instead of 0, 10, 20.

### -grid

Create a continuous grid of square, hexagonal, rhombus, triangle or cairo polygons.

The `-grid` command should have a projected layer as its target. The cells of the grid will completely enclose the bounding box of the target layer.

This command is intended for visualizing data in a grid. Typically, you would use the `-join` command to join data from a polygon or point layer to a grid layer. Use `-join interpolate=<fields>` to interpolate data values (typically count data) from the polygon layer to the grid layer based on area. Use `-join calc='<field> = sum(<field>)'` or `-join calc='<field> = count()'` to aggregate point data values.

`type=`  Supported values: `square` `square2` `hex` `hex2` `rhombus` `rhombus2` `triangle` `triangle2` `cairo`. The `square` and `square2` types have different rotations. The `hex` and `hex2` types have different rotations. `rhombus` and `rhombus2` subdivide `hex` and `hex2` cells into rhombi; `triangle` and `triangle2` subdivide them into triangles. `cairo` is the Cairo pentagonal tessellation.

`interval=` The length of one side of a grid cell. Example values: `500m` `2km`.

`cols=` The target number of grid columns. For non-square grids, this option sets a comparable horizontal grid resolution, not an exact column count.

`rows=` The target number of grid rows. For non-square grids, this option sets a comparable vertical grid resolution, not an exact row count.

`cells=` The target number of grid cells. The actual number may be larger because the grid is extended to enclose the target layer.

`cell-scale=` Scale each grid cell from its center. Values must be greater than 0 and less than 2. Values less than 1 create gaps between cells; values greater than 1 create overlaps.

`rotate=` Rotate the grid by a given number of degrees (similar to `-affine rotate=`).

Other options: `name=` `+` `target=`


### -include

`<file>` or `file=` Path to the external .js file to load. The file should contain a single JS object. The properties of this object are converted to variables in the JS expression used by the `-each` command.

### -inlay

Inscribe a polygon layer within another polygon layer.

`<source>` or `source=`  File or layer containing polygons to inlay

Other options: `target=`

### -innerlines

Create a polyline layer consisting of shared boundaries with no attribute data.

`where=`   Filter lines using a JS expression (see the `-lines where=` option).

Other options: `name=` `+` `target=`

```bash
# Example: Extract the boundary between two states.
mapshaper states.shp -filter 'STATE=="OR" || STATE=="WA"' -innerlines -o out.shp
```


### -join

Join attribute data from a source layer or file to a target layer. If the `keys=` option is used, Mapshaper will join records by matching the values of key fields. If the `keys=` option is missing, Mapshaper will perform a spatial join. Polygons can be joined to polygons, lines or points, and lines or points can be joined to polygons. Points can also be joined to points. A multipoint feature is joined to every polygon that contains at least one of its points. A line is joined to a polygon if part of it is inside the polygon or follows its boundary (lines that only touch the boundary at a point are not joined). If lines or multipoint features are divided between several polygons, `count()` counts them in each polygon, and `sum()` causes an error, because their values would be counted more than once. A raster source can be joined to a polygon layer (see [Joining a raster](#joining-a-raster) below).

`<file|layer>` or `source=` File or layer containing data records to join, or a raster.

`keys=`  Names of two fields to use as join keys, separated by a comma. The key field from the destination table is followed by the key field from the source table. Empty keys are not matched. If the `keys=` option is missing, mapshaper performs a spatial join.

`calc=` Use JS assignments and built-in functions to convert values from the source table to (new) fields the target table. See the [`-calc` command reference](#-calc) for a list of supported functions. Useful for handling many-to-one joins. Use `target.` to refer to fields of the target layer, e.g. `calc='n = count(), per_capita = n / target.POP'`. See examples below.

`where=`  Use a boolean JS expression to filter records from the source table. The expression has the same syntax as the expression used by the `-filter` command. The functions `isMax(<field>)` `isMin(<field>)` and `isMode(<field>)` can be used in many-to-one joins to select among source records. Use `target.` to refer to fields of the target layer, e.g. `where='YEAR == target.YEAR'`.

`fields=`  A comma-separated list of fields to copy from the external table. If both `fields` and `calc` are absent, all source fields are copied (except the source key field when joining with `keys=`). If `calc` is present and `fields` is absent, no fields are copied by default unless assigned by `calc`. Use `fields=*` to copy all source fields, including any key field. Use `fields=` (empty list) to copy no fields.

`prefix=` Add a prefix to the names of fields joined from the external attribute table.

`interpolate=`  (polygon-to-polygon joins only) A list of fields to interpolate/reaggregate based on area of overlap. Interpolates fields containing count data, such as population counts or vote counts. Treats data as being uniformly distributed within polygon areas. Missing values are ignored; if all of the overlapping source polygons have missing values, the result is `null`. Also interpolates string fields containing categorical data. The value associated with the largest area of overlap between source and target polygons gets copied to the target feature.

`point-method` (polygon-to-polygon, line and raster joins only) When joining a raster, join each pixel to the polygons that contain its center, instead of weighting pixels by area. When joining lines and polygons, only test the midpoint of each line (or of each part of a multi-part line), instead of the entire line. When joining two polygon layers, use an alternate method. The default polygon-polygon join method detects areas of overlap between two polygon layers by compositing the two layers internally. This method is simpler -- it generates a temporary point layer from the source layer with the greater number of features (using the same inner-point method as the `-points inner` command), and then performs a point-to-polygon or polygon-to-point join. This method does not support the `interpolate=` option.

`largest-overlap` (polygon-to-polygon joins only) selects a single polygon to join when multiple source polygons overlap a target polygon, based on largest area of overlap.

`min-overlap-pct=` (polygon-to-polygon joins only) Only source features with at least this percentage overlap of the target feature (by area) get joined (e.g. `50%` or `0.5`).

`min-overlap-area=` (polygon-to-polygon joins only) Only source features with at least this much areal overlap of the target feature get joined.

`max-distance=` (point-to-point joins only) Join source layer points within this distance of a target layer point. If several source points are within range, the closest one is used, unless you use `calc=` to combine data from all of them.

`duplication`  Create duplicate features in the target layer on many-to-one joins.

`sum-fields=` (deprecated) A comma-separated list of fields to sum when several source records match the same target record. This option is equivalent to using the `sum()` function inside a `calc=` expression like this: `calc='FIELD = sum(FIELD)'`.

`string-fields=` A comma-separated list of fields in source CSV file to import as strings (e.g. FIPS,ZIPCODE).

`field-types=` A comma-separated list of type hints (when joining a CSV file or other delimited text file). See `-i field-types=` above.

`force`  Allow values in the target data table to be overwritten by values in the source table when both tables contain identically named fields.

`output=`  A comma-separated list of the layers to output. By default, the target layer is output with all of its features. Only the listed layers are output, so the target layer is removed if the list doesn't include `all` or `matched`. Layers in the output include geometry, if the original layers have geometry.

- `all` The target layer, including features that did not receive any data (default).
- `matched` The target layer, with only the features that received data from the source. This is similar to an inner join in SQL, except that a target feature is not repeated if it matches several source records, unless the `duplication` option is used.
- `unmatched` A layer named "unmatched", containing the target features that did not receive data.
- `unjoined` A layer named "unjoined", containing the source features or records that were not joined to any target feature.

The next command is applied to the target layer if it is included in the output (`all` or `matched`), or to the other listed layers if not. Use `-o target=*` to export all the layers.

`unjoined`  Copy unjoined records from the source table to a layer named "unjoined". This layer contains attribute data only. Use `output=` to include geometry.

`unmatched`  Copy unmatched records from the destination table to a layer named "unmatched". This layer contains attribute data only. Use `output=` to include geometry.

Other options: `encoding=` `target=`

#### Joining a raster

When the source is a raster layer or file (such as a GeoTIFF) and the target is a polygon layer, `calc=` is required, and it aggregates the values of the pixels that overlap each polygon. Band values are available as `band1`, `band2`, etc., numbered after the bands of the source file. Nodata is tested band by band: a band value equal to the nodata value (or NaN) is ignored by `sum()`, `mean()`, `median()`, `min()`, `max()` and the other numeric functions, and by `mode()`, while `count()` counts every pixel that has a valid value in some band. Pixels that are nodata in every band, or outside the area covered by a projected or clipped raster, are skipped.

By default, each pixel is treated as a rectangle and weighted by the fraction of its area inside the polygon. Aggregate functions use the weights: `sum()` is the weighted sum, which apportions count data like population between polygons; `mean()` is the weighted mean, suitable for measurements like elevation; `count()` is the total weight (the number of pixels covered, which can be fractional); `median()` and `quantile()` are weighted quantiles; and `mode()` returns the value covering the largest area. `min()`, `max()` and `collect()` ignore the weights. The weight is also available as `coverage`, e.g. `where='coverage > 0.5'`. With `point-method`, pixels are joined to the polygons that contain their centers, and every weight is 1.

`where=` filters pixels. Both `calc=` and `where=` can use `target.` to refer to fields of the target layer. Only the `calc=`, `where=`, `point-method`, `output=`, `unmatched` and `target=` options apply (except for `output=unjoined`). The raster and the polygons must use the same coordinate system, and rotated rasters are not supported.

**Examples**

Sum population counts from a population grid.

```bash
mapshaper counties.shp \
  -join population.tif calc='population = sum(band1)' \
  -o out.shp
```

Join a point layer to a polygon layer (spatial join), using the `calc=` option to handle many-to-one matches.

```bash
mapshaper states.shp \
  -join points.shp calc='median_score = median(SCORE),
                         mean_score = average(SCORE),
                         join_count = count()' \
  -o out.shp
```

Count the points in each polygon and calculate a per-capita rate, using a field from the polygon layer.

```bash
mapshaper counties.shp \
  -join stores.shp calc='stores = count(), per_capita = stores / target.POP' \
  -o out.shp
```

Copy data from a csv file to the attribute table of a Shapefile by matching values from the *STATE_FIPS* field of the Shapefile and the *FIPS* field of the csv file. (The string-fields=FIPS argument prevents FIPS codes in the CSV file from being converted to numbers.)

```bash
mapshaper states.shp \
  -join demographics.txt keys=STATE_FIPS,FIPS string-fields=FIPS \
  -o out.shp
```

Keep only the polygons that have a matching record in a csv file.

```bash
mapshaper areas.geojson \
  -join codes.csv keys=ID,ID output=matched \
  -o out.geojson
```

Keep only the ZIP Codes that overlap a district, without clipping them to the district boundary. `fields=` prevents data from being copied from the district layer. ZIP Codes that only touch the boundary are not included. If the boundaries of the two layers don't align exactly, use `min-overlap-pct=` to exclude ZIP Codes with very small overlaps.

```bash
mapshaper zipcodes.shp \
  -join district.shp fields= output=matched min-overlap-pct=1% \
  -o out.shp
```

Get a list of the countries that each river flows through.

```bash
mapshaper rivers.shp \
  -join countries.shp calc='COUNTRIES = collect(NAME)' \
  -each 'COUNTRIES = COUNTRIES ? COUNTRIES.join(", ") : ""' \
  -o out.shp
```

Split a layer into matched and unmatched features. This creates two files: areas.json and unmatched.json.

```bash
mapshaper areas.geojson \
  -join codes.csv keys=ID,ID output=matched,unmatched \
  -o output/ target=* format=geojson
```

### -labels

Style the labels in a point layer, convert points to labels, or add a single label. Labels are drawn in the web UI and exported to SVG. Style values take either a literal value or a JS expression, as with [-style](#-style).

With `coordinates=`, the command adds one label, either to the target point layer or, with `+`, to a new layer. Otherwise it styles the target layer's labels. Setting `text=` on a layer of points turns them into labels.

`text=`            Label text: a field name, a JS expression or a literal value. With `coordinates=`, the value is used as literal text. To create multiline labels, insert line delimiters into the label text. There are three possible line delimiters: the newline character, `\n` (backslash + "n"), and `<br>`. (When importing JSON data, `\n` in a JSON string is parsed as a newline and `\\n` is parsed as backslash + "n"). Note that Mapshaper doesn't accept multiline strings as input on the command line. To set some of the words in bold, wrap them in `<b>` and `</b>`, e.g. `text='High <b>terrain</b>'`; a bold stretch may span a line break. Only a matched pair counts as markup, so text like `a < b` is drawn as written. `label-text=` is accepted as another name for this option.

`coordinates=`     Add a label at `x,y`. Several coordinate pairs (`x,y,x,y,...`) make a label that follows a smooth curve through the points. Coordinates are in the target layer's coordinate system.

`where=`           Boolean JS expression for selecting the labels to style. Can not be used with `coordinates=`.

`ids=`             Comma-separated list of ids of the labels to style. Can not be used with `coordinates=`.

`font-size=`       Size of label text (default is 12)

`font-family=`     CSS font-family of labels (default is sans-serif)

`font-weight=`     CSS font-weight property of labels (e.g. bold, 700)

`font-style=`      CSS font-style property of labels (e.g. italic)

`font-stretch=`    CSS font-stretch property of labels (e.g. condensed)

`letter-spacing=`  CSS letter-spacing property of labels

`line-height=`     Line spacing of multi-line labels. As in CSS, a bare number is a multiple of the font size (e.g. `1.3`); use units for a fixed spacing (e.g. `16px`). Default is 1.1.

`label-pos=`       Position of the text relative to its anchor point: `n`, `s`, `e`, `w`, `ne`, `se`, `nw`, `sw` or `c`.

`text-anchor=`     Horizontal justification of label text. Possible values are: start, end or middle (the default). Note that `text-anchor` also decides where a block of text sits relative to its anchor point, so changing it moves a multiline label as well as justifying it; use `label-align=` to justify the lines without moving the label.

`label-align=`     How the lines of a multiline label line up with each other: `left`, `center` or `right`. Unlike `text-anchor=`, this leaves the label where its position put it, so lines can be left-aligned in a label that is centred on its anchor. Holding the label still requires the width of its text, which only the web UI can measure; a label styled on the command line is justified as asked but moves as `text-anchor=` would move it.

`dominant-baseline=` Vertical alignment of label text (e.g. central)

`dx=`              X offset of labels (default is 0)

`dy=`              Y offset of labels (default is baseline-aligned)

`label-side=`      Which side of its path a curved label's text sits on: `left` or `right`

`label-start-offset=` Where a curved label's text starts along its path, as a length or a percentage (e.g. `50%`)

`label-width=`     Width of a fixed-width text block in pixels. The web UI wraps the text to this width.

`fill=`            Text color

`opacity=`         Text opacity (e.g. `opacity=0.5`)

`halo-width=`      Width in pixels of a halo around the text (default is 0, no halo)

`halo-color=`      Halo color (default is white)

`halo-opacity=`    Halo opacity, 0-1

`callout=`         A line from a label's anchor to its text: `line`, `elbow` or `curve`

`callout-end=`     Marker at the anchor end of a callout: `arrow`, `wide-arrow` (a solid arrowhead with a blunter, 55° point), `open-arrow`, `ring` (a hollow circle around the anchor, drawn in the callout's width) or `none`

`callout-end-size=` Length of an arrowhead's sides, or a ring's diameter, in pixels (an arrowhead's default is 10 for a 1px line, and grows with the line; a ring's is twice that)

`callout-via=`     `x,y` of an elbow's corner or a point on a curve, in pixels from the anchor

`callout-attach=`  Where a callout meets its text, as `x,y` fractions of the text box

`callout-gap=`     Pixels between a callout and its anchor

`callout-padding=` Pixels between a callout and its text (default is 3)

`callout-color=`   Callout color (defaults to the text color)

`callout-width=`   Callout line width in pixels (default is 1)

`callout-opacity=` Callout opacity, 0-1

`icon=`            Symbol drawn at the label's anchor: circle, square, ring or star

`icon-size=`       Size of the anchor symbol in pixels

`icon-color=`      Color of the anchor symbol (defaults to the text color)

`icon-opacity=`    Opacity of the anchor symbol, 0-1

`css=`             Inline CSS to use as the `style=` attribute of each label

`class=`           One or more CSS classes, separated by spaces

`properties=`      With `coordinates=`, other attributes of the new label, as a JSON object

`name=`            With `coordinates=` or `+`, the name of the new layer

Common options: `+` `target=`

**Examples**

```bash
# Label cities with their names, in bold with a white halo
mapshaper cities.shp \
-labels text=NAME font-weight=bold halo-width=3 label-pos=ne \
-o map.svg

# Make a separate label layer, leaving the points as they are
mapshaper cities.shp \
-style r=3 fill=black \
-labels text=NAME + name=city-labels \
-o map.svg target=*

# Add a single label, as a new layer
mapshaper states.shp \
-labels coordinates=-119.5,37.8 text='Sierra Nevada' font-style=italic + name=labels \
-o map.svg target=*
```

### -lines

Converts points and polygons to lines. Polygons are converted to topological boundaries. Without the `<fields>` argument, external (unshared) polygon boundaries are attributed as `TYPE: "outer", RANK: 0` and internal (shared) boundaries are `TYPE: "inner", RANK: 1`. 

`<fields>` or `fields=` (Optional) comma-separated list of attribute fields for creating a hierarchy of polygon boundaries. A single field name adds an intermediate level of hierarchy with attributes: `TYPE: <field name>, RANK: 1`, and the lowest-level internal boundaries are given attributes `TYPE: "outer", RANK: 2`. A comma-separated list of fields adds additional levels of hierarchy.

`where=`  Use a JS expression for filtering polygon boundaries using properties of adjacent polygons. The expression context has objects named A and B, which represent features on eather side of a path. B is null if a path only belongs to a single feature.

`each=`   Apply a JS expression to each line (using A and B, like the `where=` option).

`groupby=`  Convert a point layer into multiple lines, using a field value for grouping.

Common options: `name=` `+` `target=`

```bash
# Example: Classify national, state and county boundaries.
mapshaper counties.shp -lines STATE_FIPS -o boundaries.shp
```

```bash
# Example: add the names of neighboring countries to each section of border
mapshaper countries.geojson \
  -lines each='COUNTRIES = A.NAME + (B ? "," + B.NAME : "")' \
  -o borders.geojson
```


### -mosaic

Flatten a polygon layer by converting overlapping areas to separate polygons.

`calc=` Use a JavaScript expression to handle many-to-one aggregation (similar to the `calc=` option of the`-join` and `-dissolve` functions). See [-calc](#-calc) for a list of supported functions.

Common options: `name=` `+` `target=`

**Example**
```bash
# Extract gaps and overlaps from a polygon layer.
# (n is 0 for gaps, including any intentional holes, and 2 or more for overlaps.)
mapshaper polygons.shp \
-mosaic calc='n = count()' \
-filter 'n !== 1' \
-o problems.shp
```


### -point-grid

Create a rectangular grid of points.

`<cols,rows>`  Size of the grid, e.g. `-point-grid 100,100`.

`interval=`    Distance between adjacent points, in source units (alternative to setting the number of cols and rows).

`bbox=`        Fit the grid to a bounding box (xmin,ymin,xmax,ymax). Defaults to the bounding box of the other data layers, or of the world if no other layers are present.

`name=`        Set the name of the point grid layer

### -points

Create a point layer, either from polygon or polyline geometry or from values in the attribute table. By default, polygon features are replaced by a single point located at the centroid of the polygon ring, or the largest ring of a multipart polygon. By default, polyline features are replaced by a single point located at the polyline vertex that is closest to the center of the feature's bounding box (this can be used to join polylines to polygons using a point-to-polygon spatial join).

`x=` Name of field containing x coordinate values. Common X-coordinate names are auto-detected (e.g. longitude, LON).

`y=` Name of field containing y coordinate values. Common Y-coordinate names are auto-detected (e.g. latitude, LAT).

`centroid` Create points at the centroid of the largest ring of each polygon feature. Point placement is currrently not affected by holes.

`inner` Create points in the interior of the largest ring of each polygon feature. Inner points are located away from polygon boundaries.

`vertices` Convert polygon and polyline features into point features containing the unique vertices in each shape.

`vertices2` Convert all the vertices in polygon and polyline features into points, including duplicate coordinates (e.g. the duplicate endpoint coordinates of polygon rings).

`endpoints` Capture the unique endpoints of polygon and polyline arcs.

`midpoints`  Find the midpoint of each path in a polyline layer.

`interpolated` Interpolate points along polylines. Requires the `interval=` option to be set. Original vertices are replaced by interpolated vertices.

`interval=` Distance between interpolated points (in meters if coordinates are unprojected, or projected units).

Common options: `name=` `+` `target=`

```bash
# Example: Create points in the interior of each polygon 
mapshaper counties.shp -points inner -o points.shp

# Example: Create points in the interior of each polygon (alternate method)
mapshaper counties.shp \
  -each 'cx=this.innerX, cy=this.innerY' \
  -points x=cx y=cy \
  -o points.shp
```

### -polygons

Convert a polyline layer to a polygon layer by linking together intersecting polylines to form rings.

`gap-tolerance=`  Close gaps ("undershoots") between polylines up to the distance specified by this option.

`from-rings`  Convert a layer of closed polyline rings into polygons. Nested rings in multipart features are converted into holes.

Common options: `target=`

### -proj

Project a dataset using a PROJ string, EPSG code or alias. This command affects all layers in the dataset(s) containing the targeted layer or layers. Information on PROJ string syntax can be found on the [PROJ website](https://proj.org/usage/index.html).

`<crs>` or `crs=`  Target CRS, given as a Proj.4 definition or an alias. Use the [`-projections`](#-projections) command to list available projections and aliases. In some projections that require additional parameters, Mapshaper can fit parameters automatically from the data extent, for example `crs=utm` selects a UTM zone. You can also pass a Proj4 string enclosed in quotes, for example `crs='+proj=utm +zone=27'`.

`densify` (Deprecated) Densification is now the default, so this option is no longer needed.

`no-densify` Turn off densification. By default, `-proj` adds vertices to long line segments wherever the projection would bend them. With `no-densify`, only the existing vertices are projected, and long segments stay straight.

`match=` Match the projection of the given layer or .prj file.

`init=` Define the pre-projected coordinate system, if unknown. This option is not needed if the source coordinate system is defined by a .prj file, or if the source CRS is WGS84. As with `crs`, you can pass a Proj4 string enclosed in quotes if the selected projection requires extra parameters, for example `init='+proj=utm +zone=33'`.

`nodata-color=` (raster) Color for output pixels that do not receive source raster content after reprojection. By default these pixels are transparent: they get the raster's nodata value, or for an 8-bit image without one, an alpha band is added. A raster that has no nodata value and is not an 8-bit image is given a nodata value that its data does not use, such as -9999.

`background=` (raster) Alias for `nodata-color=`.

`resampling=nearest|bilinear` (raster) Resampling method for raster reprojection. Overrides the default set by `-i raster-type=`. Use `bilinear` for smooth continuous-tone imagery and elevation data, and `nearest` for categorical rasters or exact cell values. Bilinear resampling skips nodata source pixels and renormalizes the remaining weights, so a nodata value is never averaged into a real one.

`target=` Layer(s) to target. All layers belonging to the same dataset as a targeted layer will be reprojected (use [`-target isolate`](#-target) to prevent this). To reproject all datasets, use `target=*`.

**Examples**
```bash
# Convert a GeoJSON file to New York Long Island state plane CRS,
# using a Proj.4 string
mapshaper nyc.json \
  -proj +proj=lcc \
        +lat_1=41.03333333333333 +lat_2=40.66666666666666 \
        +lat_0=40.16666666666666 +lon_0=-74 \
        +x_0=300000 +y_0=0 \
        +ellps=GRS80 +datum=NAD83 +units=m \
  -o out.json

# Apply the same projection using an EPSG code
mapshaper nyc.json -proj EPSG:2831 -o out.json

# Convert a projected Shapefile to WGS84 coordinates
mapshaper area.shp -proj wgs84 -o out.shp

# Use the Winkel Tripel projection with a custom central meridian
mapshaper countries.shp -proj +proj=wintri +lon_0=10 -o out.shp

# Shortcut notation for the above projection
mapshaper countries.shp -proj wintri +lon_0=10 -o out.shp

# Create Airocean-projected layers including a graticule and neatline
mapshaper countries.geojson \
-proj airocean2 \
-graticule name=graticule \
-graticule outline name=neatline \
-o target="*" output/

# Convert an unprojected U.S. Shapefile into a composite projection with Alaska
# and Hawaii repositioned and rescaled to fit in the lower left corner.
# Show Puerto Rico and the U.S. Virgin Islands
# Override the default central meridian and scale of the Alaska inset
mapshaper us_states.shp \
  -proj albersusa +PR +VI +AK.lon_0=-141 +AK.scale=0.4 \
  -o out.shp

# Show the world as two orthographic hemispheres, one above the other, with the
# lower disk overlapping the upper disk
mapshaper countries.geojson \
  -proj hemispheres2 +lon_0=65 +lat_0=15 +lon_1=-95 +lat_1=8 +gap=-0.3 \
  -graticule outline name=neatline \
  -o target="*" output/
```

`+proj=hemispheres` (Lambert Azimuthal Equal-Area) and `+proj=hemispheres2`
(orthographic) show the world as two hemispheres, one above the other, or side
by side with `+horizontal`. `+lon_0` and `+lat_0` set the center of the upper
(or left) hemisphere (default 70°E, so the hemispheres meet at 20°W and
160°E); `+lon_1` and `+lat_1` set the center of the lower (or right)
hemisphere (default `lon_0 + 180` and `lat_0`). `+gap` sets the space between
the disks as a fraction of a disk's radius (default `0`); a negative gap
makes the lower (or right) disk overlap the other disk.

Interrupted Goode Homolosine (`+proj=igh`, `+proj=igh_o`), Interrupted
Mollweide (`+proj=imoll`, `+proj=imoll_o`), rectangular tetrahedral
projections (`+proj=narukawa2022`, `+proj=markley`, `+proj=calm`), Airocean
(`+proj=airocean`, `+proj=airocean2`), and octahedral butterfly projections
(`+proj=butterfly`, `+proj=butterfly2`, `+proj=cahill_keyes`) cannot be used as
source CRSs. They can be used as destinations for vector and raster layers.
Of these, only `+proj=airocean` can be read by GDAL and other PROJ-based
software. The `_o` variants are oceanic layouts and default to `+lon_0=-160`.

`narukawa2022` uses Narukawa's published 2022 mathematical approximation of
the original AuthaGraph modeling process. `markley` and `calm` use L. P. Lee's
conformal tetrahedral face projection in two rectangular aspects. `airocean`
uses gnomonic facets and matches PROJ's `+proj=airocean`; `airocean2` uses the
Gray-Fuller facet transformation on the same layout. Both are horizontal by
default; `+orient=vertical` matches PROJ's default orientation. The former
names `dymaxion` (now `airocean2`) and `dymaxion2` (now `airocean`) still work
and keep their old coordinates.
`butterfly` and `butterfly2` use the Cahill-Keyes 12-zone facet construction in
a butterfly arrangement inspired by Cahill and Waterman; they differ only in
their default central meridians of 157.5°E and 20°W, respectively.
`cahill_keyes` uses the M-profile and also defaults to 20°W.

### -rectangle

Create a new layer containing a rectangular polygon.

`bbox=<xmin,ymin,xmax,ymax>`  Give the coordinates of the rectangle.

`source=` Create a bounding box around a given layer.

`aspect-ratio=`  Aspect ratio as a number or range (e.g. 2 0.8,1.6 ,2).

`offset=` Padding as a distance or percentage of width/height (single value or list).

`name=` Assign a name to the newly created layer.

### -rectangles

Create a new layer containing a rectangular polygon for each feature in the layer.

`aspect-ratio=`  Aspect ratio as a number or range (e.g. 2 0.8,1.6 ,2).

`bbox=` Use an expression to generate rectangle bounds for each feature. The expression should evaluate to a GeoJSON-style bbox array.

`offset=` Padding as a distance or percentage of width/height (single value or list).

`name=` Assign a name to the newly created layer.

### -rename-fields

Rename data fields. To rename a field from A to B, use the assignment operator: B=A. If there is already a field named B, it gets replaced.

`<fields>` or `fields=`  List of fields to rename as a comma-separated list. 

`allow-missing`  Skip any listed fields that don't exist, instead of stopping with an error. Useful for processing several files or layers that have different fields.

Common options: `target=`

```bash
# Example: rename STATE_FIPS to FIPS and STATE_NAME to NAME
mapshaper states.shp -rename-fields FIPS=STATE_FIPS,NAME=STATE_NAME -o out.shp
```


### -repel

Move colliding point symbols apart. The target must be a projected point layer containing symbols from [`-symbols`](#-symbols), from [`-style`](#-style) or from the `radius=` option. All targeted layers are laid out together, so symbols in different layers are moved apart from each other as well.

The command supports symbols with a circular outline: circles, pies, donuts and "ring"-type symbols. Other symbols created with the `-symbols` command, like arrows and polygons, are also supported if a `radius=` option is provided.

The layout happens in pixel space, so the command needs to know the display scale. It takes it from a [`-frame`](#-frame) if the target has one, and otherwise requires a `width=` option. Give the same width to `-repel` and to `-o`, or symbols will be spaced for a differently sized map.

`width=`      Display width of the layer in pixels. Required if the target has no frame.

`max-shift=`  How far a symbol may move, in pixels (default is 20). Accepts a number, a field name or a JS expression, so the limit can vary from symbol to symbol. A symbol with a limit of 0 gets pinned in place. Symbols too crowded to separate within `max-shift=` are left overlapping

`padding=`    Pixels of clearance to leave around each symbol (default is 0). Accepts a field name or an expression. Padding surrounds each symbol, so a pair of symbols ends up with the *sum* of their two paddings between them.

`margin=`     Pixels of clearance to leave between two symbols (default is 0). Accepts a field name or an expression. A margin gives the minimum spacing between two symbols. If two symbols have different margin values, the *greater* of their two margins is used.

`radius=`     Field or expression giving symbol radius in pixels. Use this when the layer has no symbols from `-symbols` or `-style`.

`polygons=`   Layer or file of polygons that symbols must stay inside. Each symbol is confined to the polygon its true position falls in. Symbols outside every polygon are left free to move.

`ticks=`      Number of solver passes (default is 100).

`strength=`   Portion of each overlap resolved per pass, 0-1 (default is 0.4). Higher values clear crowded areas faster but can leave symbols further from their original positions.

Common options: `target=`

```
# Put a dot in each county and keep them inside their respective states
mapshaper counties.geojson \
-proj albersusa \
-dissolve STATE + name=states \
-style fill='#eee' stroke=white \
-target counties \
-points inner + name=dots \
-style r=2 fill=magenta \
-repel width=800 polygons=states \
-o width=800 target=states,dots map.svg
```

### -require

Require a Node module or ES module for use in commands like `-each` and `-run`. The functions and data exported by a module can be used directly in expressions, unless the `alias=` option is given. Packages are also available under their own name (e.g. `-require underscore` adds both `isString()` and `underscore.isString()`).

If a package exports a name that is already used by mapshaper or JavaScript (like `max` or `isNaN`), or by a variable you have defined, the existing meaning is kept and a message is displayed. Use the package name to access these exports, e.g. `underscore.max()`. If the package name is not a valid variable name, use `global["my-package"].max()` or an alias. Names from a module file are always added, so avoid giving your own functions the same names as mapshaper's functions.

Packages can be installed in the same place as mapshaper or in the current project (the `node_modules` folder of the current directory or a parent directory).

`<module>` or `module=`  Name of an installed module or path to a module file.

`alias=` Import the module as a custom-named variable. The module's exports are only available via this name.

```bash
# Example: use the underscore module (which has been installed locally)
$ mapshaper data.json \
	-require underscore alias=_ \
	-each 'id = _.uniqueId()' \
	-o data2.json
```

```bash
# Example: import a module file containing a user-defined function 
$ mapshaper data.json \
  -require scripts/includes.mjs \
  -each 'displayname = getDisplayName(d)' \
  -o data2.json
```

### -scalebar

Add a scale bar to a map. The scale bar's settings are stored in a data-only layer.

If a map frame exists (see [-frame](#-frame)), the scale bar belongs to the frame: it is stored in the frame's dataset, running `-scalebar` again replaces it, and it is exported along with the frame (e.g. `-o target=* map.svg`). In the web UI, it is drawn in preview mode and included in SVG exports. Without a frame, each `-scalebar` command adds a standalone scale bar layer, which is included in SVG output if the layer is one of the output layers.

Scale bars appear only in SVG output; they are skipped when exporting other formats. The map must be projected. The length of the scale bar reflects the scale at the center of the map's rectangular frame.

`<label>` or `label=` Optional label giving the size and units of the scalebar, e.g. `"25 k.m."`. Supported units are kilometers, meters, miles and feet. A bare number (e.g. `150`) is a distance in the units given by `units=`. If only units are given (e.g. `km`), a length will be assigned. If the `label` property is missing, a length will be chosen automatically: the longest round distance that fits within 20% of the map's width, but not shorter than 70 pixels. If two lengths are given (e.g. `1000 km,500 miles`), a dual-unit bar will be generated, if the scale bar style supports it.

`units=` Units of a bare-number label or an automatically chosen length: `km`, `meters`, `miles` or `feet` (default is `miles`). Automatic lengths are given in meters or feet when kilometers or miles would be too long.

`style=` Scalebar style, `a`, `b` or `c`. Style `b` has tic marks. Style `c` is a bar divided into segments of alternating fill, labeled at each division. A single style `c` bar has two segments. With `dual-units`, a metric bar is drawn above an imperial bar, and both bars use the same interval: either four segments over two (e.g. `400 km` gives 4 × 100 km over 2 × 100 miles) or two over two (e.g. `50 miles` gives 2 × 25 km over 2 × 25 miles). Automatic lengths alternate between the two arrangements.

`dual-units` Show both metric and imperial distances. Implies `style=b` if no style is given. In style `a`, the second distance is a shorter bar below the first, with its label below it.

`align=` (style c with dual units) Alignment of the shorter bar with the longer one: `left`, `center` (default) or `right`.

`label-case=` Case of the units in labels, `upper` or `lower`. By default, a label written in lower case (e.g. `"100 km"`) gives lower-case units to any distances generated for it, such as the second distance of a dual-unit scalebar; other labels are drawn as written, and generated distances are in upper case.

`bar-width=` Line width of bar (the height of the bar, in style c).

`tic-length=` (style b) length of tic marks.

`color=` Color of the bar and labels (default is black).

`font-size=` `font-family=` `font-style=` `font-weight=` Label font properties.

`label-position=` Position of labels relative to the bar (`top` or `bottom`).

`position=` Position of the scalebar on the map: `top-left` (default), `top-center`, `top-right`, `bottom-left`, `bottom-center` or `bottom-right`.

`margin=` Offset in pixels from edge of map.

`remove` Remove the map frame's scale bar.


### -simplify

Mapshaper supports Douglas-Peucker simplification and two kinds of Visvalingam simplification.

Douglas-Peucker (a.k.a. Ramer-Douglas-Peucker) produces simplified lines that remain within a specified distance of the original line. It is effective for thinning dense vertices but tends to form spikes at high simplification.

Visvalingam simplification iteratively removes the least important point from a polyline. The importance of points is measured using a metric based on the geometry of the triangle formed by each non-endpoint vertex and the two neighboring vertices. The `visvalingam` option uses the "effective area" metric &mdash; points forming smaller-area triangles are removed first.

Mapshaper's default simplification method uses Visvalingam simplification but weights the effective area of each point so that smaller-angle vertices are preferentially removed, resulting in a smoother appearance.

`-simplify` also changes any layers that are grouped with the target layer: layers that were imported together using `combine-files`, or created from one another. To simplify one layer separately, use [`-target isolate`](#-target) first.

**Options**

`<percentage>` or `percentage=`  Percentage of removable points to retain. Accepts values in the range `0%-100%` or `0-1`.

`dp` `rdp`	Use Douglas-Peucker simplification.

`visvalingam`   Use Visvalingam simplification with the "effective area" metric.

`weighted`   Use weighted Visvalingam simplification (this is the default). Points located at the vertex of more acute angles are preferentially removed, for a smoother appearance.

`weighting=`  Coefficient for weighting Visvalingam simplification (default is 0.7). Higher values produce smoother output. `weighting=0` is equivalent to unweighted Visvalingam simplification.

`resolution=`  Use an output resolution (e.g. `5000` or `1000x800`) to control the amount of simplification.

`interval=`	 Specify simplification amount in units of distance (e.g. `100m`). If the distance unit is omitted (e.g. `interval=100`), uses meters when simplifying unprojected datasets in 3D space (see `planar` option below), otherwise uses the same units as the source data.

`variable`  Apply a variable amount of simplification to the paths in a polygon or polygon layer. This flag changes the `interval=`, `percentage=` and `resolution=` options to accept JavaScript expressions instead of literal values. See [JavaScript expressions](/docs/guides/expressions.html.md) for the available context.

`planar`  By default, mapshaper simplifies decimal degree coordinates in 3D space (using geocentric x,y,z coordinates). The `planar` option treats lng,lat coordinates as x,y coordinates on a Cartesian plane.

`keep-shapes`   Prevent polygon features from disappearing at high simplification. For multipart features, mapshaper preserves the part with the largest original bounding box.

`min-vertices=`   Keep at least this many vertices in each polygon ring (if the original has that many), up to the point where the ring is small enough to be removed entirely. By default, small islands and holes are often reduced to triangles before they are removed. Values of `5` or `6` give them a more natural shape, while adding few vertices. This option doesn't prevent rings from being removed. With `keep-shapes`, the rings that are prevented from disappearing also keep this many vertices.

`protect=`  Name of a point layer. Prevents simplification from moving a boundary to the other side of any of the points. For example, use this option to make sure that cities stay inside the same polygons after simplification. Simplification is rolled back in the vicinity of any points that would otherwise end up on the wrong side of a boundary. Can't be combined with `no-repair`.

`no-repair`	By default, mapshaper rolls back simplification along pairs of intersecting line segments by re-introducing removed points until the intersection disappears. It also restores a point wherever simplification has caused a polygon ring to double back along the same line, forming a spike with no width. Intersections and spikes that were present before simplification are not affected. Points are also restored wherever a boundary has moved past an island, a hole or an enclave, leaving it on the wrong side. This option disables all of these repairs.

`stats`  Display summary statistics relating to the geometry of simplified paths.

**Examples**
```bash
# Simplify counties.shp using the default algorithm,
# retaining 10% of removable vertices.
mapshaper counties.shp -simplify 10% -o simplified.shp

# Use Douglas-Peucker simplification with a 100 meter threshold.
mapshaper states.shp -simplify dp interval=100 -o simplified/

# Keep small islands from turning into triangles.
mapshaper islands.shp -simplify 5% min-vertices=6 -o simplified/

# Keep cities inside the same countries.
mapshaper cities.shp -i countries.shp -simplify 5% protect=cities -o simplified/

# Simplify the boundaries between countries, but not the outer boundary.
# (The countries are also simplified, because they share boundaries with the
# "lines" layer.)
mapshaper countries.shp \
  -lines + name=lines \
  -simplify variable percentage='TYPE == "outer" ? 1 : 0.1' target=lines \
  -o simplified.shp target=countries
```

### -smooth

Smooth the geometry of polygon and polyline features. Unlike `-simplify`, which removes vertices, `-smooth` replaces the original vertices to create fluid, generalized curves. The `<distance>` parameter controls how much smoothing is applied: larger values produce smoother output with less fine detail.

Output vertices are distributed adaptively along the smoothed line: vertices are denser along sharp bends and sparser along straight and gently-curving stretches.

By default, `-smooth` first runs a prefilter to remove intricate details that smoothing cannot generalize cleanly. Use `no-prefilter` to turn this off.

Also by default, corners between straight-line segments are detected and preserved. Use `corner-bias=` to adjust the sensitivity of corner detection or `no-corners` to turn corner preservation off.

**Options**

`<distance>` or `distance=`  Smoothing resolution as a distance (e.g. `2km`): detail finer than this is removed. The value of `distance` is approximately how far the smoothed line can deviate from the original at sharp bends, where displacement is greatest.

`gain=`  Controls a curvature correction that counteracts the tendency of smoothing to flatten bends. The default is `1` (fully corrected, so bends keep their amplitude). `gain=0` disables the correction. Values above `1` over-correct, exaggerating the curvature of bends.

`max-bend-angle=`  Maximum bend (in degrees) between consecutive output segments. The default is `8`. A larger value (e.g. `15`) keeps fewer vertices at the cost of slightly more angular joins; a smaller value keeps more vertices for smoother joins.

`corner-bias=`  Adjusts how readily corners are detected, relative to the baseline (default `0`). Positive values preserve more corners; negative values preserve fewer.

`no-corners`  By default, `-smooth` preserves sharp corners where straight-line segments meet (e.g. artificial borders) instead of rounding them. This option turns corner detection off and smooths the whole line.

`no-prefilter`  By default, `-smooth` runs a detail filter pass before smoothing to remove intricate sub-scale detail — jetties, narrow inlets, spikes — that the low-pass smoother cannot generalize cleanly and that otherwise tends to leave kinks or self-intersections. This option skips that step and smooths the input as-is.

**Examples**
```bash
# Smooth a coastline, removing detail finer than 500 meters.
mapshaper coast.geojson -smooth 1km -o smoothed.geojson

# Smooth county boundaries, rounding the sharp corners of straight-line borders
# instead of preserving them (corner preservation is on by default).
mapshaper counties.shp -smooth 500m no-corners -o smoothed.json
```

### -snap

Snap together nearby vertices. This command affects all layers in the dataset(s) containing the targeted layer or layers. To only change the targeted layers, use [`-target isolate`](#-target) first.

`interval` Snap tolerance (default is small).

`endpoints` Only snap endpoints of polyline features.

`precision=`  Round all coordinates to a given decimal precision (e.g. 0.000001).

`fix-geometry` Remove segment intersections caused by rounding or snapping by reverting intersecting areas to original coordinates. Tiny polygon rings that would be reversed are also reverted. This option is only applied if the original paths are free of intersections.

[`target=`](#common-options)

### -sort

Sort features in a data layer using a JavaScript expression.

`<expression>` or `expression=`  Apply a JavaScript expression to each feature, using the resulting values for sorting the features. Uses the same execution environment as [`-each`](#-each).

`ascending` Sort in ascending order (this is the default).

`descending` Sort in descending order.

[`target=`](#common-options)


### -split

Distributes features in the target layer to multiple output layers. If the `expression=` option is present, features with the same value are grouped together. The value of the expression is used to name the split-apart layers. If no argument is supplied, the layers are named after the original layer and numbered.

`<expression>` or `expression=`  JS expression or name of the attribute field to split on.

Common options: `+` `target=`

**Examples**
```bash
# Split features into new GeoJSON files using a data field.
# Output names are data values,
# e.g. AK.json, AL.json, etc.
mapshaper states.shp -split STATE -o format=geojson

# Use an expression to add the original layer name to the output names,
# e.g. states-AK.json, states-AL.json, etc.
mapshaper states.shp -split '"states-" + STATE' -o format=geojson

# Split source features into individual GeoJSON files (no data field supplied).
# Output names use source layer name + ascending number,
# e.g. states-1.json, states-2.json, etc.
mapshaper states.shp -split -o format=geojson
```

### -style

Add common SVG attributes for SVG export and display in the web UI. Attribute values take either a literal value or a JS expression. See [JavaScript expressions](/docs/guides/expressions.html.md) for the available context. This command was named `-svg-style` in earlier versions of mapshaper.

`where=`           Boolean JS expression for targetting a subset of features.

`clear` Remove all style properties from a layer. On a raster layer, removes the palette set by `-classify` and the opacity.

On a raster layer, `-style` accepts only `opacity=` (0-1) and `clear`.

`class=`           One or more CSS classes, separated by spaces (e.g. `class="light semi-transparent"`)

`css=`             Inline CSS to use as the `style=` attribute of each SVG symbol.

`fill=`            Fill color (e.g. `#eee` `pink` `rgba(0, 0, 0, 0.2)`). Colors can be names, hex codes, `rgb()`, `hsl()` or `oklch()`.

`fill-pattern=`    Definition string for a pattern. There are four pattern types: hatches, dots, squares and dashes. The syntax for each pattern is:

- hatches [rotation] width1 color1 [width2 color2 ...]
- dots [rotation] size color1 [color2 ...] spacing background-color
- squares [rotation] size color1 [color2 ...] spacing background-color
- dashes [rotation] dash-length space-length line-width color line-spacing background-color

Example: `hatches 45deg 2px red 2px grey`

`fill-effect=sphere`  Add a gradient effect to the bounding circle of a globe projection (e.g. `ortho` `npers`) to create a 3d effect.

`outer-glow-color=` Add a soft glow of this color outside each polygon. When every polygon in a layer has the same outer glow, the glow is applied to the layer as a whole, like a drop shadow.

`outer-glow-width=` How far the outer glow reaches from the edge, in pixels (default is 10)

`outer-glow-opacity=` Opacity of the outer glow, 0-1 (default is 1)

`inner-glow-color=` Add a soft glow of this color inside each polygon.

`inner-glow-width=` How far the inner glow reaches from the edge, in pixels (default is 10)

`inner-glow-opacity=` Opacity of the inner glow, 0-1 (default is 1)

`stroke=`          Stroke color

`stroke-width=`    Stroke width

`stroke-dasharray=` Dashes

`stroke-linecap=`  Line caps: `round` (the default), `butt` or `square`. Dashed lines default to `butt`.

`line-start=`      Marker at the first vertex of a line: `arrow`, `wide-arrow` (a solid arrowhead with a blunter, 55° point), `open-arrow`, `dot` or `none`. Each part of a multi-part line gets its own marker.

`line-end=`        Marker at the last vertex of a line: `arrow`, `wide-arrow`, `open-arrow`, `dot` or `none`.

`line-end-size=`   Length of an arrowhead's sides in pixels, or the diameter of a dot, for both ends (an arrowhead's default is 7 plus three times the stroke width; a dot's is 0.6 of that)

`line-fade=`       Share of a line's length, from 0 to 1, that fades in from transparent at its tail (e.g. `line-fade=0.4`). The tail is the start of the line, unless only the start has a marker. The fade is a straight gradient, so it suits straight or gently curved lines best.

`line-taper=`      Narrow a line toward its tail: the share of its width, from 0 to 1, that it loses there (`line-taper=1` tapers it to a point, `line-taper=0.5` to half its width). The width changes evenly along the whole line, from the tail to the head; the tail is chosen as for `line-fade=`, and a line needs no markers to taper. A tapered line is drawn as a filled shape. Its ends are round unless `stroke-linecap=` is `butt` or `square`. It can be dashed: dash and gap lengths stay the same along the line, and the dashes have butt ends unless `stroke-linecap=` says otherwise. Also accepted by `-symbols type=curve`.

`casing-color=`    Add a casing (an outline) of this color beneath each line. The casings of a layer are all drawn before any of its lines, so that lines join cleanly where they meet. A casing has the line's caps and joins, is solid under a dashed line, and stops at a line's arrowheads.

`casing-width=`    How far the casing extends past each edge of the line, in pixels (default is 1). The casing's stroke is the line's `stroke-width` plus twice this width.

`casing-opacity=`  Opacity of the casing, 0-1 (default is 1). A line's `opacity=` also fades its casing; its `stroke-opacity=` does not.

`opacity=`         Symbol opacity (e.g. `opacity=0.5`)

`r=`               Circle radius. Setting this exports points as SVG `<circle>` symbols, unless the `-o point-symbol=square` option is used.

Label options such as `label-text=`, `font-size=` and `text-anchor=` have moved to [-labels](#-labels), and point icons are made with [-symbols](#-symbols) (or `icon=` in `-labels`, for an icon at a label's anchor). `-style` still accepts the old options, including `icon=`, `icon-size=`, `icon-color=` and `icon-opacity=`, so existing scripts keep working.

Common options: `target=`

**Example**

```bash
# Apply a 2px grey stroke and no fill to a polygon layer
mapshaper polygons.geojson \
-style fill=none stroke='#aaa' stroke-width=2 \
-o out.svg

# Put an open arrowhead at the end of each line
mapshaper routes.geojson \
-style stroke=black stroke-width=1.5 line-end=open-arrow \
-o out.svg
```

### -symbols

Symbolize points as regular polygons, circles, stars, arrows, pies and donuts.

A `pie` symbol is a pie or donut chart, sized by `radius=` and divided up by `values=` and `fills=`. Add `hole=` to make it a donut. Its first wedge starts at the top of the symbol and the rest follow in clockwise order. `rotation=` changes the origin.

`type=`            Basic types: star, polygon, circle, arrow, ring, pie. Aliases: triangle, square, pentagon, etc.

`ids=`             Comma-sep. list of ids of the points to symbolize. Other points keep the symbols they have, so this restyles some of a layer's symbols.

`fill=`            Symbol fill color

`stroke=`          Symbol line color (linear symbols only)

`stroke-width=`    Symbol line width (linear symbols only)

`opacity=`         Symbol opacity

`geographic`       Make geographic shapes (polygons or polylines) instead of SVG objects

`pixel-scale=`     Set symbol scale in meters-per-pixel (for polygons option)

`rotated`          Symbol is rotated to an alternate orientation

`rotation=`        Rotation of symbol in degrees

`scale=`           Scale symbols by a multiplier

`radius=`          Distance from center to farthest point on the symbol

`sides=`           (polygon) number of sides of a polygon symbol

`points=`          (star) number of points

`point-ratio=`     (star) ratio of minor to major radius of star

`radii=`           (ring) comma-sep. list of concentric radii, ascending order

`hole=`            (pie) Radius of the hole in a donut symbol. The wedges span the space between `hole=` and `radius=`. A negative value is measured inward from the outer radius, so `radius=30 hole=-5` and `radius=30 hole=25` describe the same donut; a negative value is the shorter way to write a band of wedges of a fixed width when `radius=` comes from data. A hole as wide as the symbol is ignored, leaving a plain pie.

`values=`          (pie) Comma-separated list of wedge values. Each item can be a number, a field name or a JS expression. The values are shares of the whole symbol, so their sum is the 100% value. Missing, non-numeric and negative values count as zero, and a symbol whose values are all zero is not drawn.

`fills=`           (pie) Comma-separated list of wedge fill colors, one for each item in `values=`. A wedge whose color is missing, `none`, `transparent` or not a color is left out of the symbol, leaving a gap without shifting the other wedges.

`length=`          (arrow) length of arrow in pixels

`direction=`       (arrow) angle off of vertical (-90 = left-pointing)

`head-angle=`      (arrow) angle of tip of arrow (default is 40 degrees)

`head-width=`      (arrow) width of arrow head from side to side

`head-length=`     (arrow) length of head (alternative to head-angle). Use `head-length=0` to make headless arrows (i.e. simple lines)

`stem-width=`      (arrow) width of stem at its widest point

`stem-length=`     (arrow) alternative to length

`stem-taper=`      (arrow) factor for tapering the width of the stem (0-1)

`stem-curve=`      (arrow) curvature in degrees (default is 0)

`min-stem-ratio=`  (arrow) minimum ratio of stem to total length. This option scales down the entire symbol instead of making the stem shorter than the given ratio.

`anchor=`          (arrow) takes one of: start, middle, end (default is start)

Common options: `name=` `+` `target=`

### -union

Create a composite layer (a polygon mosaic without overlaps) from two or more target polygon layers. Holes and enclosed gaps that are not covered by any source polygon are not included in the output.

Data values are copied from source features to output features. (Areal interpolation may
be added in the future. The `-join` command currently supports areal interpolation between polygon layers using the `-join interpolate=<fields>` option.) Same-named fields in source layers are renamed in the output layer. For example, two source-layer fields named "id" will be renamed to "id_1" and "id_2".

`fields=`  Fields to retain (default is all fields).

Common options: `name=` `+` `target=`

### -uniq

Delete features with the same id as a previous feature

`<expression>` or `expression=`  JS expression to obtain the id of a feature. Uses the same expression syntax as [`-each`](#-each).

`max-count=` Allow multiple features with the same id (default is 1).

`invert` Retain only features that would ordinarily be deleted by `-uniq`.

`verbose`  Print information about each removed feature.

`target=`

```bash
# Example: Retain only the largest parts of each multipart polygon
mapshaper polygons.shp \
	-each 'fid = this.id' \
	-explode \
	-sort 'this.area' descending \
	-uniq 'fid' \
	-o out.shp
```

## Raster Commands

`-join`, `-proj`, `-clip` and `-erase` also work with raster layers. [`-fetch`](#-fetch) downloads elevation and imagery.

### -blend

Apply the shadows and highlights of a hillshade layer (made by `-hillshade`) to a raster layer, or to vector layers drawn as a raster. The hillshade layer is removed unless `+` or `keep-source` is used. If the hillshade was made with `sea=remove`, the sea is made transparent in the blended image (but not in an `overlay`).

`<source>` or `source=`  Name of the hillshade layer.

`keep-source`  Keep the hillshade layer. The targets are still replaced.

`strength=`  Multiply the opacity of the shading: one value, or two values for shadows and highlights (default is 1).

`chroma=`  Share of the target's color kept under the shading: 0 is plain stacking, 1 keeps the color, and values above 1 make it more vivid; one value, or two values for shadows and highlights (default is 0.5).

`shadow-color=`  Color of the shadows, in place of the hillshade's own (black, or the hillshade's `shadow-color=`). Its hue shows where `chroma=` is below 1; its lightness always affects how dark the shadows are.

`highlight-color=`  Color of the highlights, in place of the hillshade's own (white, or the hillshade's `highlight-color=`). Its hue shows where `chroma=` is below 1.

`base-color=`  Color of flat ground in an opaque hillshade not made by `-hillshade` (default is its most common color).

`overlay`  Keep the targets and recolor the hillshade, so that drawn over the targets it looks like the blend.

`clip`  Leave out the shading where the targets are transparent, for example outside the polygons of a vector target. By default, the shading is kept there as it would look stacked on nothing.

Common options: `name=` `target=` `+`

### -blur

Apply a Gaussian-like blur to raster layers. The command only works on projected
rasters; unprojected lat-long rasters should be reprojected first with `-proj`.

`<radius>` Blur amount, given either in pixels or as a real-world distance. This
value corresponds to `2 * sigma` of a Gaussian curve. Pixels can be written as
plain numbers or with a `px` suffix (`radius=10`, `radius=10px`); distances carry
units (`radius=500m`, `radius=2km`) and are converted using the size of a pixel
on the ground, so the same command gives a comparable amount of blur on rasters
of differing resolution. The radius can be given without the `radius=` prefix,
for example `-blur 5px` or `-blur 500m`.

Common options: `target=`

### -contours

Convert a raster layer to a polyline layer of contour lines (isolines). Add
`closed` to create polygon bands between the contour lines instead. This is most
often used with a digital elevation model, but it works on any continuous
raster.

Running `-blur` before `-contours` produces smoother lines than contouring the raw data.

Values are read at pixel centers, so ordinary contour lines span from the center
of the first pixel to the center of the last, half a pixel inside the raster's
bounds. Closed bands extend lines that reach this outer lattice to the raster
bounds and use the bounds as a fixed outer frame.

`-contours` finishes by smoothing the lines, using an interval of a quarter of a
pixel. Where smoothing causes lines to cross, the intersecting lines are left unsmoothed. Use `no-smoothing` to
skip the step and keep the raw traced geometry, which you can then smooth
yourself with `-smooth`.

By default the contour layer replaces the raster layer. Use `+` to keep the
raster as well.

`interval=` Spacing between contour levels. Levels are multiples of this value,
so `interval=100` gives levels at 100, 200, 300 and so on. If neither
`interval=` nor `levels=` is given, mapshaper picks a round interval that
divides the raster's value range into roughly fifteen steps.

`levels=` Explicit comma-separated list of contour levels, for example
`levels=0,100,500,1000`. Overrides `interval=`.

`base=` Value to align `interval=` to (the default is 0). For example
`interval=100 base=50` gives levels at 50, 150, 250 and so on.

`band=` Band to read values from, numbered from 1 as in the source file (the
default is 1). Elevation models normally have a single band.

`field=` Name of the output field holding each line's contour value. The default
is `value`. This option applies to line output, not `closed` output.

`closed` Create polygon bands instead of contour lines. Each feature has
`lower` and `upper` fields. Interior bands are lower-inclusive and
upper-exclusive; the highest band includes the raster maximum. The lowest and
highest bounds are the minimum and maximum valid raster values, while interior
bounds come from `interval=` or `levels=`.

`no-smoothing` Skip contour smoothing. With `closed`, the contour boundaries are
smoothed by default but the raster and nodata closure boundaries are not.

Common options: `name=`, `no-replace`, `target=`

```bash
# Trace 100-meter contours from an elevation model
mapshaper dem.tif -contours interval=100 -o contours.json

# Blur the data first, then label the output field ELEV
mapshaper dem.tif raster-type=continuous \
  -proj webmercator \
  -blur radius=3 \
  -contours interval=50 field=ELEV \
  -o contours.json

# Keep the raster and draw specific contours over it
mapshaper dem.tif -contours levels=500,1000,1500 + name=contours \
  -o output.svg

# Create smoothed, closed elevation bands
mapshaper dem.tif -contours interval=100 closed -o bands.json

# Trace raw lines, then smooth them by hand
mapshaper dem.tif -contours interval=100 no-smoothing \
  -smooth 40 no-corners no-prefilter \
  -o contours.json
```

### -deshadow

(Experimental) Remove terrain shadows and lighten dark slopes in an RGB aerial image, using an elevation layer to find them. Useful before applying a hillshade with `-blend`.

`<dem>` or `dem=`  Elevation layer covering the image (e.g. from `-fetch`).

`no-despeckle`  Don't brighten small dark spots that the elevation data can't account for, such as the shadows of low ledges. By default, these are brightened where they look like the image's other shadows and are on steep, unforested ground.

`verbose`  Print technical details about the correction.

Common options: `name=` `target=` `+`

### -hillshade

Convert an elevation raster to shaded relief. By default, the shading is transparent black and white, for overlaying or blending with other layers with [`-blend`](#-blend). Run `-hillshade verbose` to print all the settings used. To sharpen the result, use [`-sharpen`](#-sharpen).

`opaque`  Opaque grayscale shading. By default, shading is transparent black and white.

`azimuth=` `altitude=`  Direction and height of the main light, in degrees (defaults are 315 and 45). In opaque shading, the highlights cover the same slopes at any altitude, and flat ground gets lighter as the light rises and darker as it falls (unless `base-color=` sets its color). In transparent shading, flat ground stays clear; the highlights cover the same slopes at altitudes up to 45, and are weaker above 45.

`lighting=`  How the main light is supplemented by fainter lights from other directions. `hard` uses the main light alone, for the most contrast. `balanced` (the default) softens shadows by adding fill lights from multiple angles. `soft` uses the fill lights without the main light, so the light comes from higher up: sunny slopes get more tone, slopes facing away from the main light get more light, and canyons look deeper.

`exaggeration=`  Vertical exaggeration (default depends on the map scale).

`smoothing=`  Terrain smoothing level, from 0 (off) to 7 (default is 0). Smoothing removes small landforms and noise while retaining peaks, ridges and valleys; higher levels remove larger landforms. To use the same smoothed terrain for other purposes, such as contours, use [`-smooth-terrain`](#-smooth-terrain) instead.

`high-relief=`  How much places with partial views of the sky, such as valleys, mountain slopes and canyons, are darkened, 0-1 (default is 0.5).

`low-relief=`  Strength of shading on gentle terrain, 0-1 (default is 0.5).

`texture=`  Strength of texture shading (after Leland Brown), which darkens drainages, 0-1 (default is 0). It darkens the hillshade evenly, so slopes stay visible in darkened valleys, and can make shadows darker than the shadow color.

`shadows=`  Length of cast shadows, 0-5, as a multiple of the length of real shadows of the terrain as shaded (default is 0, no shadows). `shadows=1` gives real shadows for the sun's altitude, and higher values exaggerate them. Shadows lengthen at lower `altitude=` and higher `exaggeration=` settings; for realistic shadows, use `shadows=1 exaggeration=1`. At the default altitude (45 degrees), a real shadow is as long as the terrain is high. Shadows block most of the sun's light and leave the light of the sky, so they are darkest in valleys, more so at higher `high-relief=` settings.

`aerial=`  Aerial perspective: reduce contrast at low elevations, 0-1 (default is 0).

`sea=`  How to treat the sea: `shade` (the default) shades the sea floor like land; `flatten` shades the sea as a flat surface; `remove` (for opaque shading) also makes the sea transparent, and [`-blend`](#-blend) makes it transparent in the blended image too. The sea is the area at or below sea level that connects to open water, as in hypsometric tints: low basins inland stay land, and seas that may not reach the edge of the raster, such as the Mediterranean, Black and Caspian Seas, are found by name. Works with or without bathymetry; with `remove`, pixels without data are removed from blends too.

`max-opacity=` `highlights=`  For transparent shading, opacity of the darkest shadows (default is 0.59), and of the brightest highlights relative to it (default is 1).

`shadow-color=` `highlight-color=` `base-color=`  Colors of shadows, highlights and (with `opaque`) flat ground; `base-color=` implies `opaque`. `base-color=` is the color of flat ground under the light of the other options (`altitude=` and `lighting=`). Without it, flat ground is #d7d7d7 lit from 45 degrees, and gets lighter as the light rises and darker as it falls. A color that the shading can't give flat ground (a light color under a low light with a dark `shadow-color=`, say) comes out as close as it can.

`band=`  Band containing elevation values, numbered from 1 (default is 1).

Common options: `name=` `target=` `+`

### -resample

Change the resolution of a raster layer. This command is useful for preparing an imported elevation raster for running [`-hillshade`](#-hillshade) (which is sensitive to raster resolution).

`<resolution>` or `resolution=`  The new resolution, in one of these forms:
- `2x`  Raster pixels per frame pixel. `1x` matches the frame's pixels, and `2x` matches PNG output and high-density screens.
- `300dpi`  Pixels per inch of the frame's size (a frame pixel is 1/72 inch), for print.
- `50%`  A percentage of the raster's current size.
- `4000px`  A width in pixels; the height keeps the aspect ratio.

`crop`  Crop the raster to the map frame, plus a margin (see `bleed=`).

`bleed=`  Margin around the frame when cropping, in frame pixels (default is 10). The margin keeps the edge effects of `-hillshade` and `-blur` outside the frame. Implies `crop`.

`method=`  `average`, `bilinear`, `bicubic`, `bspline` or `nearest`. By default, a continuous-value raster is reduced with `average`, an area-weighted average of the source pixels, and enlarged with `bspline`, a smooth interpolation that keeps the enlarged result from looking pixelated. 8-bit images (RGB, RGBA or greyscale, with values from 0 to 255) are enlarged with the crisper `bicubic` method. Categorical rasters, including palette images, use `nearest`.

Common options: `name=` `target=` `+`

#### Examples
```bash
# An 800px opaque hillshade for the web at 2x resolution.
mapshaper dem.tif -frame width=800px -resample 2x crop target=dem -hillshade opaque -o hillshade.png

# An opaque hillshade for a 6-inch-wide print layout, at 300 dpi
mapshaper dem.tif -frame width=6in -resample 300dpi crop target=dem -hillshade opaque -o hillshade.tif
```

### -sharpen

Sharpen an image or a hillshade with an unsharp mask.

`<amount>` or `amount=`  Strength of the sharpening, 0-3 (default is 0.25).

`radius=`  Radius of the blur that details are measured against, in pixels (default is 3).

`threshold=`  Skip differences in lightness smaller than this, 0-1 (default is 0), to leave faint texture alone.

Common options: `name=` `target=` `+`

#### Example
```bash
# Shaded relief, lightly sharpened
mapshaper dem.tif -hillshade -sharpen -o hillshade.png
```

### -smooth-terrain

Generalize an elevation raster, as `-hillshade smoothing=` does before shading: slopes are smoothed, while ridges and valleys stay sharp. Use it to make contours or hypsometric tints from the same generalized terrain as a hillshade. The output is a float32 elevation raster. Smoothing works at the scale of the raster's pixels, so run it after [`-proj`](#-proj).

`<level>` or `level=`  Smoothing level, from 1 to 7 (default is 1). Higher levels remove larger landforms; each level matches `-hillshade smoothing=`.

`min-elevation=`  Leave terrain below this elevation unchanged, and out of the smoothing of the terrain around it. 0 keeps a coastline in place.

`band=`  Band containing elevation values, numbered from 1 (default is 1).

`verbose`  Print the settings used.

Common options: `name=` `target=` `+`

#### Example
```bash
# Contours and shaded relief from the same generalized terrain
mapshaper dem.tif -proj EPSG:5070 -smooth-terrain 2 -hillshade + -contours target=dem interval=100 -o
```

### -tone

Adjust the colors of an 8-bit RGB or RGBA image, or the tone of an 8-bit grayscale image.

`saturation=`  Multiply the colorfulness; 0 is gray (default is 1).

`lightness=`  0-2: below 1 darkens toward black, above 1 lightens toward white (default is 1).

`contrast=`  Spread (above 1) or flatten (below 1) lightness around the image's median, without clipping (default is 1).

`gamma=`  Tone curve between the image's darks and lights; above 1 lightens midtones (default is 1).

`hue-shift=`  -1 to 1: move hues toward the pivot hue (positive) or away from it (negative).

`hue-pivot=`  Hue that `hue-shift=` moves toward: a color or an OKLCH hue angle (default is 85, yellow-tan).

`opacity=`  Opacity of the result, 0-1 (default is 1).

`background=`  Color to place the result over, making it opaque.

Common options: `name=` `target=` `+`

## Experimental Commands

These commands may give unexpected results.

### -alpha-shapes

Convert a point layer to polygons that follow the outline of the points (also known as a concave hull). Useful for finding the area covered by dense groups of points, such as address points or GPS locations.

The points are connected to form triangles, and triangles with a side longer than `interval=` are removed. The remaining triangles are merged into a single multipart feature. Smaller intervals give more detailed outlines, with more holes and separate parts. Points that are not part of a triangle are left out.

`interval=`  (required) Maximum distance between connected points, e.g. `interval=2km`. If the distance unit is omitted, meters are used. For projected layers with an unknown projection, distances are in the units of the coordinates and cannot have a unit.

Common options: `name=` `+` `target=`

Attribute data is not retained. To make a separate shape for each group of points, first divide the layer using `-split`.

Points on opposite sides of the antimeridian are not connected.

**Example**
```bash
# Outline groups of points that are within 500 meters of each other
mapshaper points.geojson -alpha-shapes interval=500m -o outline.geojson

# Make one feature for each value of the "region" field
mapshaper points.geojson \
  -split region \
  -alpha-shapes target='*' interval=2km \
  -each target='*' 'region = this.layer_name' \
  -merge-layers target='*' \
  -o outlines.geojson
```

### -cluster

Group adjacent polygons into compact clusters. Each polygon is assigned a cluster id, which can be used with `-dissolve` to merge the clusters.

Clusters are formed by repeatedly merging the two adjacent polygons or clusters that are closest together, measured between their centroids. By default, this continues until there is nothing left to merge; use one or more of the options below to stop sooner. Polygons that don't share a boundary, like islands, are never merged.

The results are not optimal. In particular, some clusters may be much smaller than the limits allow.

`id-field=`  Name of the field for cluster ids (default is "cluster").

`pct=`  Amount of clustering, as a percentage. For example, `pct=80%` reduces the number of shapes by 80%.

`where=`  Limit the clusters using a JS expression. Two clusters are only merged if the expression is true for the combined cluster. The expression can use the same functions as [`-calc`](#-calc), like `count()` and `sum()`, as well as `width()` and `height()`, which return the size of the cluster's bounding box in source units.

`max-width=` `max-height=` `max-area=`  Maximum size of a cluster. Values can include units, e.g. `max-width=100km` or `max-area=5000km2`. Width and height apply to the cluster's bounding box.

`group-by=`  Only group polygons with the same value in this field.

Common options: `target=`

**Examples**
```bash
# Combine counties into groups of up to 10
mapshaper counties.shp \
  -cluster where="count() <= 10" \
  -dissolve cluster \
  -o groups.shp

# Combine census tracts within each county, with limits on population and area
mapshaper tracts.shp \
  -cluster group-by=COUNTY where="sum(POP) < 50000 && sum(this.area) < 1e9" \
  -dissolve cluster copy-fields=COUNTY sum-fields=POP \
  -o tract_groups.shp
```

### -data-fill

Fill in missing values in a field of a polygon layer, using the values of neighboring polygons.

`field=`  Name of the field to fill in.

`contiguous`  Remove non-contiguous islands of data values.

`weight-field=`  Use this field's values to weight data islands.

### -fuzzy-join

Copy a field from a point layer to a polygon layer using a spatial join, filling in polygons that contain no points to create a continuous mosaic of values. Point locations are treated as potentially unreliable (e.g. geocoded addresses). Multipoint features are not supported (use `-explode` to convert them to single points).

`<source>` or `source=`  File or layer containing the points.

`field=`  Field to join.

`dedup-points`  Remove points with the same location and field value.

`no-dropouts`  Try to retain all values from the point layer.

`contiguous`  Remove non-contiguous islands of data values.

Common options: `target=`

### -shape

Deprecated: use [`-add-shape`](#-add-shape), which accepts the same `coordinates=`, `offsets=` and `closed` options. Use `-add-shape +` to always create a new layer, as `-shape` does. Existing scripts that use `-shape` will continue to work but print a deprecation notice.

Create a new layer containing a single polyline or polygon shape.

`coordinates=<x,y,...>`  Specify vertex coordinates as a comma-separated list.

`offsets=<dx,dy,...>`   Specify vertex coordinates as a list of offsets from the previous vertex. The first vertex in the list is offset from the last coordinate in the `coordinates=` list.

`closed`  Close an open path to form a polygon shape.

`name=` Assign a name to the newly created layer.

### -split-on-grid

Split features into separate layers using a grid of cols,rows cells. Useful for dividing a large dataset into smaller files that can be loaded dynamically into an interactive map. Use `-o bbox-index` to export a file containing the name and bounding box of the shapes in each file. Empty cells are removed from the output.

`<cols,rows>`  Size of the grid, e.g. `-split-on-grid 12,10`

Common options: `target=` 

### -subdivide

Recursively divide a layer using a boolean JS expression. The expression is first evaluated against all features in the layer. If true, the features are spatially partitioned either vertically or horizontally, according to whether the aggregate bounding box is relatively tall or wide. See example below.

Subdivide expressions can call several functions that operate on a group of features. The `sum()` function takes a feature-level expression as an argument and returns the summed result after applying the expression to each feature in the group. Similar functions include `min()` `max()` `average()` and `median()`.

`<expression>` or `expression=` Boolean JavaScript expression

Common options:  `target=`

**Example**
```bash
# Aggregate census tracts into groups of less than 1,000,000 population
# and less than 100 sq km in area.
mapshaper tracts.shp
  -subdivide "sum('POPULATION') >= 1000000 && sum('this.area') > 1e8" \
  -dissolve sum-fields=POPULATION \
  -merge-layers \
  -o tract_groups.shp
```

## Control Flow Commands

### -if

The `if` command runs the following commands if a condition is met.

`<expression>` or `expression=`  Use a JavaScript expression to test a condition.

`layer=`        Name or id of layer to test (default is current target layer).

**Properties of `this`**

- `this.name`   Layer name, or <undefined> if layer is unnamed.
- `this.size`   Number of features in the layer.
- `this.empty`  True if layer contains 0 features.
- `this.data`   Array of attribute data records, one object per feature.
- `this.type`   Geometry type, one of: polygon, polyline, point, <undefined>.
- `this.bbox`   An array [xmin, ymin, xmax, ymax] with additional properties: cx, cy, height, width, left, bottom, top, right.

**Functions of `this`**

- `this.field_exists(<name>)`  Tests if a data field exists in the target layer.
- `this.field_type(<name>)`    Returns the data type of a field, or `null` if a field is empty or missing. Types include: `"string" "number" "boolean" "date" "object"`. If a field includes multiple data types (which may occur in GeoJSON), the type of the first non-empty data value is returned.
- `this.field_includes(<name>, <value>)`  Tests if a given value occurs at least once in a data field.

**Other functions**

- `layer_exists(<name>[, <type>])`  Tests if a layer exists. The name can include the `*` wildcard (`"*"` matches any layer). The optional second argument is a geometry type: `"polygon"`, `"polyline"` or `"point"`. All layers are tested, not just the target layer.
- `file_exists(<filename>)`  Tests if a file exists.

**Examples**

```bash
mapshaper -i shapes.json -if '!this.empty' -dissolve -o out/dissolved.json
```

```bash
# Remove polylines from a GeoJSON file that may contain several types of geometry,
# and print a warning if any are found
mapshaper -i data.geojson \
  -if 'layer_exists("*", "polyline")' \
    -print 'WARNING: removing polylines' \
    -target type=polyline -drop \
  -endif \
  -o combine-layers out.geojson
```

### -elif

One or more `-elif` (short for "else if") commands may be added to test for alternate conditions, following an `-if` statement. The `-elif` command accepts the same options as the `-if` command.

### -else

Run the following commands if all preceding -if/-elif conditions are false.

### -endif

Mark the end of an -if/-elif/-else sequence.

### -run

Run mapshaper commands from a [command file](/docs/essentials/command-line.html.md#command-files) or generated on-the-fly from a JS expression.

`<file|expression>`  Either:
- A path to a mapshaper [command file](/docs/essentials/command-line.html.md#command-files).
- A JS expression or template containing embedded expressions, for generating one or more mapshaper commands.

* Embedded expressions are enclosed in curly braces (see below).
* Function calls can include object literals, like `-run 'getCommand({centroids: true})'`. An object that could also be read as an embedded expression, like `{name}`, needs to be written out as `{name: name}`.
* Expressions can access `target` and `io` objects.
* Expressions can also access functions and data loaded with the `-require` command.
* Functions can be async.

Expression context:

If command has a single target layer:
`target` object provides data and information about the command's target layer
- `target.layer_name`  Name of layer
- `target.geojson`  (getter/setter) Returns a GeoJSON FeatureCollection for the layer (getter) or replaces the layer with the contents of a GeoJSON object (setter).
- `target.geometry_type` One of: polygon, polyline, point, `undefined`
- `target.feature_count` Number of features in the layer
- `target.null_shape_count` Number of features with null geometry
- `target.null_data_count` Number of features with no attribute data
- `target.bbox` GeoJSON-style bounding box
- `target.proj4` PROJ-formatted string giving the CRS (coordinate reference system) of the layer

`targets` object gives access to all layers targetted by the run command.
- by numerical index, like an array (`targets[0]` refers to the first target layer)
- by layer name (`targets.states` refers to a layer named "states")

`io` object has a method for passing data to the `-i` command.
- `io.ifile(<filename>, <data>)` Create a temp file to use as input in a `-run` command (see example 2 below)

**Example 1:** Apply a custom projection based on the layer extent.

```bash
$ mapshaper -i country.shp \
    -require projection.js \
    -run '-proj {tmerc(target.bbox)}' \
    -o
```

```javascript
// contents of projection.js file
module.exports.tmerc = function(bbox) {
  var lon0 = (bbox[0] + bbox[2]) / 2,
      lat0 = (bbox[1] + bbox[3]) / 2;
  return `+proj=tmerc lat_0=${lat0} lon_0=${lon0}`;
};
```

**Example 2:** Convert points to a Voronoi diagram using a template expression
together with an external script.

```bash
$ mapshaper points.geojson \
  -require script.js \
  -run '-i {io.ifile("voronoi.json", voronoi(target.geojson, target.bbox))}' \
  -o
```

```javascript
// contents of script.js file
module.exports.voronoi = async function(points, bbox) {
  const d3 = await import('d3-delaunay'); // installed locally
  const coords = points.features.map(feat => feat.geometry.coordinates);
  const voronoi = d3.Delaunay.from(coords).voronoi(bbox);
  const features = Array.from(voronoi.cellPolygons()).map(function(ring, i) {
    return {
      type: 'Feature',
      properties: points.features[i].properties,
      geometry: {
        type: 'Polygon',
        coordinates: [ring]
      }
    };
  });
  return {type: 'FeatureCollection', features: features};
};
```

### -stop

Stop processing (skip remaining commands). Useful when writing scripts, in combination with -if/-elif/-else.

**Example**

```bash
# Don't try to process a missing file
mapshaper -if '!file_exists("boundaries.geojson")' -stop -endif \
  -i boundaries.geojson -proj robin -o output/boundaries.shp
```

## Informational Commands


### -calc

Perform calculations on a collection of records and display the results, using a JavaScript expression. The expression can use one or more of the following built-in functions. Most functions take the name of a data field or a JS expression as the first argument.

The `calc` functions are also available in the context of `calc=` expressions, which can be used as options to `-join`, `-dissolve` and several other commands. See example below. For the full expression context (per-feature properties available inside `<expr>`, the `where=` filter syntax, etc.), see [JavaScript expressions](/docs/guides/expressions.html.md).

| function | description |
| --- | --- |
| `count ()` | returns number of records in the collection |
| `sum (<expr>)` | |
| `mean (<expr>)` | |
| `average (<expr>)` | same as mean() |
| `median (<expr>)` | |
| `mode (<expr>)` | returns most frequently occuring value in the collection (or the first such value in case of a tie). |
| `min (<expr>)` | |
| `max (<expr>)` | |
| `quartile1 (<expr>)` | first quartile |
| `quartile2 (<expr>)` | same as median() |
| `quartile3 (<expr>)` | third quartile |
| `iqr (<expr>)` | interquartile range |
| `quantile (<expr>, <pct>)` | arbitrary percentile (`<pct>` is 0-1) |
| `collect (<expr>)` | returns array containing all values |
| `collectIds ()` | returns array of feature indexes (features are indexed 0 to n-1)
| `first (<expr>)` | returns first value in the collection |
| `last (<expr>)` | returns last value in the collection |
| `every (<expr>)` | returns true if expression is true for all elements in the collection |
| `some (<expr>)` | returns true if expression is true for one or more elements in the collection |

Argument expressions take the same form as `-each` expressions. If no records are processed, `count()` and `sum()` return `0`, and the other functions return `null`.

Missing values (`null`, `undefined`, `NaN` and empty strings) are ignored by `sum()`, `mean()`, `median()`, `min()`, `max()` and the other numeric functions, while `count()` counts every record. If all the values are missing, `sum()` returns `0` and the other numeric functions return `null`. Calculations inside a function treat `null` as `0`, so `mean(pop * 2)` includes empty values of `pop`. To leave them out, use `where=`, e.g. `-calc "mean(pop * 2)" where="pop !== null"`.

**Assignments**

The `-calc` expression can take the form of one or more assignments. This creates global variables that can be accessed by subsequent expressions using the `global` namespace. For example:

```
mapshaper data.csv \
  -calc 'N = count()' \
  -if 'global.N < 5' \
  -print 'LOW SAMPLE SIZE, STOPPING' \
  -stop \
  -endif
```

**Options**

`<expression>` or `expression=` JS expression containing calls to one or more `-calc` functions.

`where=`  Perform calculations on a subset of records, using a boolean JS expression as a filter (similar to [`-filter`](#-filter) command).
`+` Save output to a layer.
`name=` Name the output layer (default name is "calc").
`target=`

**Examples**

```bash
# Calculate the sum of a data field
mapshaper ny-census-blocks.shp -calc 'sum(POPULATION)'

# Count census blocks in NY with zero population
mapshaper ny-census-blocks.shp -calc 'count()' where='POPULATION == 0'

# Using calc functions in conjunction with the `-dissolve` command
mapshaper counties.csv \
  -dissolve STATE_NAME calc='NUM_COUNTIES = count()' \
  -o states.csv
```

### -check-geometry

Check a layer for geometry issues and report how many are found. The layer is not modified.

`detect=`  Comma-separated list of issues to look for. The default is to look for all of the issues that apply to the layer's geometry type.

- `nulls`  Features with no geometry. If `nulls` is included in the `detect=` list, all the records of a layer with no geometry (such as a CSV table) are reported.
- `self-intersections`  [polygons, polylines] Places where a feature crosses itself, or touches itself at a location that is not a vertex of both paths.
- `crossings`  [polygons, polylines] Places where the paths of different features cross, or touch at a location that is not a vertex of both paths. Crossings are normal in some layers (e.g. roads), but often indicate an error in a layer of adjacent polygons.
- `spikes`  [polygons] Places where a polygon ring doubles back along the same line, forming a spike with no width or a line connecting two parts of the ring.
- `winding`  [polygons] Outer rings and holes that have the wrong direction, including holes that are outside their polygon and polygons that are nested inside another part of the same feature.
- `duplicates`  Groups of polygons or polylines that have the same geometry, or groups of points with identical coordinates.

`strict`  Stop with an error if any of the issues in the `detect=` list are found. This option requires `detect=`, because the kinds of geometry that should be treated as errors depend on how the data will be used.

`+`  Create a point layer containing the location of each issue. The layer has two data fields: `issue` (a name from the list above) and `ids`, a comma-separated list of the ids of the affected features. Ids start at 0, like `this.id` in [JavaScript expressions](/docs/guides/expressions.html.md). `nulls` issues have null geometry.

`name=`  Name of the layer created by the `+` option (default is "issues").

Common options: `target=`

Use [`-clean`](#-clean) to repair polygons with intersections or spikes, and `-clean rewind` to fix polygons with incorrect winding order. (Without the `rewind` option, `-clean` removes rings that have the wrong direction.)

GeoJSON and TopoJSON polygon rings are given a consistent direction when they are imported, so a ring that only has the wrong direction in the original file is not reported.

Several layers can be checked with one command, e.g. `target='*'`. Each layer is checked separately, so crossings between different layers are not reported.

**Example**
```bash
# Look for all kinds of issue
mapshaper counties.shp -check-geometry

# Save the locations of intersections
mapshaper counties.shp \
  -check-geometry + detect=self-intersections,crossings \
  -o issues.geojson

# Report duplicates, but only stop if there are self-intersections or null geometry
mapshaper counties.shp -simplify 10% \
  -check-geometry detect=duplicates \
  -check-geometry detect=nulls,self-intersections strict \
  -o simplified.shp
```

### -colors
Print list of built-in color schemes, grouped by source. Color schemes can be used with the `color-scheme=` option of the [-classify](#-classify) command. Scheme names are not case-sensitive.

<!-- The sources are [ColorBrewer](https://colorbrewer2.org) (Cynthia Brewer), [Tableau](https://www.tableau.com), [Matplotlib](https://matplotlib.org) (Viridis and its relatives), Fabio Crameri's [Scientific colour maps](https://www.fabiocrameri.ch/colourmaps/) (version 8.0.1, [doi:10.5281/zenodo.8409685](https://doi.org/10.5281/zenodo.8409685), MIT license) and [d3-scale-chromatic](https://github.com/d3/d3-scale-chromatic), which also supplies the ColorBrewer, Tableau and Matplotlib schemes. -->

### -comment
The following text up to the next command is treated as a comment. Useful for adding explanatory comments to a long sequence of commands.

### -encodings
Print list of supported text encodings (for .dbf import).

### -help

Print usage tips and a list of commands.

`<command>` Show options for a single command, e.g. `mapshaper -h join`.

### -info

Print information about a dataset. Useful for seeing the fields in a layer's attribute data table. Also useful for summarizing the result of a series of commands, or for debugging unexpected output.

For elevation rasters (single-band numeric rasters, and rasters imported with `raster-type=continuous`), `-info` also shows the nodata value and the number of nodata pixels, the range, mean and percentiles of the valid values, and the ground size of a pixel in meters.

For projected layers, `-info` also shows the bounding box in WGS84 lat-long coordinates (`bbox_wgs84` in JSON output), if the coordinates can be converted.

```bash
# Example: Get information about an unknown GeoJSON or TopoJSON dataset
mapshaper mystery_file.json -info
```

`save-to=` Save information to a .json file.
`+` Save output to a layer.
`name=` Name the output layer (default name is "info").

### -inspect

Print information about the data attributes of a feature.

`<expression>` or `expression=` JS expression for selecting a feature (see [JavaScript expressions](/docs/guides/expressions.html.md) for the syntax and context).

Common options: `target=`

```bash
# Example: View attribute data for a state
mapshaper states.geojson -inspect 'NAME == "Delaware"'
```

### -print

Prints a message to the console or terminal (using stdout). This command is useful in combination with the `-if/-elif/-else` commands.

```bash
# Example
mapshaper cities.json \
-if 'this.empty' \
-print FILE IS EMPTY
```

### -projections

Print list of supported proj4 projection ids and projection aliases. Projections that PROJ does not support (such as `airocean2` and `hemispheres`) are listed separately, after the PROJ projections.

### -quiet

Inhibit console messages.

### -vars

Define variables for [`{{VAR}}` interpolation](/docs/essentials/command-line.html.md#variable-interpolation). Each argument is either an inline assignment (`KEY=value`) or a path to a JSON file containing a flat object whose keys are variable names and whose values are strings, numbers or booleans.

`-vars` can be used on the command line, inside a command file, or anywhere else a command is accepted. Each invocation writes to the templating-scope variable store, overwriting any previously defined value. Use [`-defaults`](#-defaults) instead if you want set-if-unset behavior.

Values set by `-vars` are visible to `{{X}}` substitution but **not** by bare name in JS expressions (`-each`, `-filter`, `-define`, etc.). If you want a value usable from both, set it once with [`-define`](#-define) &mdash; `{{X}}` substitution falls back to the expression scope when a name isn't in the templating scope.

**Options**

`<values>` Space-separated list of `KEY=value` assignments and/or paths to JSON files containing variable definitions.

**Example**

```bash
# Set YEAR=2024 before running the command file
mapshaper -vars YEAR=2024 -run build.txt

# Load values from a JSON file, then override one of them
mapshaper -vars values.json YEAR=2030 -run build.txt
```

### -defaults

Like [`-vars`](#-vars), but writes only those keys that are not already defined. Used inside a command file to declare overridable defaults: a CLI `-vars` (or any earlier write) preempts the command file's `-defaults` for the same key.

**Options**

`<values>` Space-separated list of `KEY=value` assignments and/or paths to JSON files containing variable definitions.

**Example**

```bash
# build.txt declares YEAR=2024 as a default; this CLI invocation overrides it
mapshaper -vars YEAR=2030 -run build.txt
```

### -verbose

Print verbose messages, including the time taken by each processing step.

### -version

Print mapshaper version.
