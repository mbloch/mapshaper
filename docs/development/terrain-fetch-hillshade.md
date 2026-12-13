---
title: Terrain fetching and hillshading
description: Design and implementation plan for the -fetch and -hillshade commands.
---

# Terrain Fetching and Hillshading

This document describes two commands that let users add shaded relief to a map
without running a tile or rendering service:

- `-fetch` retrieves data for the current map frame from a remote source,
  composites it, and reprojects it to the frame's coordinate system.
- `-hillshade` converts an elevation raster into shaded relief.

A typical session:

```
mapshaper -i states.shp -proj albersusa -frame width=1200 \
  -fetch tilezen -hillshade -o map.svg
```

## Goals

- **Convenient defaults.** `-fetch tilezen` works out the extent, coordinate
  system and resolution from the target frame. `-hillshade` gives a good result
  with no options.
- **Client-side processing.** Everything runs in the CLI and in the browser.
  No server is involved beyond static tile hosting.
- **Post-projection shading.** Elevation is reprojected to the frame's grid
  first, then shaded. Light direction stays fixed relative to the page, and
  generalization and pixel size match the output.
- **Command-backed.** Both are ordinary commands, so the CLI, the GUI console,
  session history, undo and snapshots work without special handling.

## Why shade after reprojecting

Prerendered relief tiles bake in Web Mercator geometry, a light direction, a
vertical exaggeration and a level of detail. Reprojecting them rotates the light
(meridian convergence in conic projections), stretches shading at high
latitudes, and gives a level of detail tied to a tile zoom rather than to the
map. Elevation data has none of those problems: once it is on the output grid,
each output pixel is shaded with the correct ground cell size and the light
comes from the upper left of the page.

The same reasoning applies to terrain generalization. Generalization filters
are sized in output pixels, which is only possible after reprojection.

## -fetch

```
-fetch [source] [options]
```

`source` is a preset name (`tilezen`) or a URL template. The first bare
argument is the source, so `-fetch tilezen` and `-fetch source=tilezen` are
equivalent. `-fetch sources` prints the presets, grouped into elevation and
imagery, with each one's coverage, resolution, years, lowest zoom and license
terms (from the presets' `coverage`, `resolution` and `terms` fields), and
fetches nothing.

Elevation presets: `tilezen`, `mapterhorn`, `copernicus`, `3dep`, `3dep-1m`. Imagery
presets: `bluemarble`, `blackmarble`, `usgs`, `naip`, `naip-cir`, `sentinel2`,
`landsat`, `eox` (see [Imagery](#imagery) and
[Planetary Computer](#planetary-computer)).

### Scope

`-fetch` is defined by being frame-aware, not by format: it works out what to
request from the frame (extent, resolution and coordinate system), then fetches,
composites and reprojects. Loading a single file from a URL as-is belongs to
`-i`.

Phase 1 implements XYZ elevation tiles. The source layer is designed around
adapters, so other kinds of source can be added without changing the command:

| Adapter | Status | Examples |
| --- | --- | --- |
| XYZ/TMS tiles with an elevation encoding | Phase 1 | Tilezen (Terrarium), Mapbox Terrain-RGB |
| XYZ/TMS imagery tiles | Done | NASA GIBS, USGS, EOxCloudless |
| Cloud-Optimized GeoTIFF (windowed reads) | Planned | OpenTopography SRTM |
| Planetary Computer mosaics (registered search, then XYZ tiles) | Done | NAIP, Sentinel-2, Landsat, Copernicus DEM, 3DEP |
| Bbox requests (`{bbox-epsg-3857}`: ArcGIS exportImage, WMS) | Custom URLs | any WMS or ArcGIS `exportImage` URL |
| Vector tiles / PMTiles | Later | see `future-directions.md` |

A preset is data: a named bundle of adapter options plus metadata (license,
zoom range, attribution check). Options given on the command line override the
preset's.

### Options

- `source=` preset name or URL template containing `{z}`, `{x}` and `{y}`,
  or `{bbox-epsg-3857}` (replaced by each tile's Web Mercator bounds, as in
  MapLibre), which lets WMS and ArcGIS export URLs act as tile URLs.
- `year=` edition of a preset that has several (`blackmarble`, `eox`;
  default the latest), or year of imagery (`naip`, default the newest of each
  state; `sentinel2` and `landsat`, default last year). An error for other
  sources.
- `encoding=` encoding of custom tiles: `terrarium` (default) or `mapbox`
  for elevation, `rgb` for imagery, or `bsq` for float32 elevation from an
  ArcGIS ImageServer `exportImage` URL with `format=bsq&pixelType=F32` (and
  `size=256,256`, the tile size of custom sources).
- `scheme=` `xyz` (default) or `tms` for custom tiles.
- `zoom=` tile zoom level, overriding automatic selection.
- `raster-res=` raster pixels per frame pixel (default 2). The GUI on
  high-density screens and PNG output draw two device pixels per frame pixel,
  so a raster at 1 is blurred by upsampling; comparisons showed resolution was
  the largest single cause of soft, rounded ridges. The name matches
  `-o raster-res=`.
- `bleed=` extra border around the frame, in frame pixels (default 10). Keeps
  hillshading and generalization filters from producing artifacts at the frame
  edge. SVG export crops rasters to the frame, so the bleed never shows. The
  name and units match `-graticule bleed=` (default 0); `margin=` would be
  confused with `-frame margin=`, which is inside the frame.
- `bbox=` extent to fetch (in the target's coordinate system, or lat-long when
  there is no target).
- `max-tiles=` safety cap on the number of tiles (default 500).
- `name=` name of the new layer (default is the preset name, or `elevation` or
  `imagery` for a URL).
- `target=` layer or frame whose extent to use.

### Defaults derived from the frame

- **Frame:** the target layer's frame, or the session's only frame. Without a
  frame, the target layers' extent and coordinate system are used, at a
  nominal width of 800 pixels; without targets, `bbox=` is required.
- **Extent:** the frame's bbox, expanded by `bleed=`.
- **Coordinate system:** the frame's.
- **Resolution:** the frame's ground meters per pixel, divided by `raster-res=`.

### Zoom selection

Tile ground resolution at zoom `z` and latitude `phi` is
`2 pi R cos(phi) / (256 * 2^z)`. The chosen zoom is the smallest one whose
resolution is at least as fine as the output pixels, so the source is 1-2x finer
than the output. This is evaluated at the latitude of the frame's center; Web
Mercator tiles get finer on the ground toward the poles, so high-latitude maps
automatically use higher zooms.

The mosaic is reprojected with area averaging: each output pixel is the
average of the source pixels under its footprint, weighted by how much of the
footprint each one covers. This antialiases without the detail loss of a blur
prefilter (an earlier version blurred the mosaic by the source/output
resolution ratio, which was the largest avoidable loss of ridge detail in the
pipeline). Fetching one zoom finer and averaging retained even more detail,
but at four times the tile count.

Area averaging replaced reprojecting at twice the output resolution with
bilinear sampling and averaging 2x2 blocks. The results are practically the
same (area averaging is a little sharper), but the four-times-larger working
grid is gone: a fetch takes less than half the peak memory and about half the
time, which let the output limit rise from 12 to 48 million pixels.

### Pipeline

1. Resolve the frame, extent, coordinate system and output size.
2. Sample the expanded extent on a grid and inverse-project the samples to
   lat-long. Longitudes are treated as a circular range, so frames that cross
   the antimeridian fetch a contiguous strip of tiles. Latitudes are clamped
   to the Web Mercator limit (about 85 degrees).
3. Choose the zoom and tile range; stop if the tile count exceeds `max-tiles=`.
4. Fetch tiles with limited concurrency and retries. A missing tile (404)
   becomes nodata.
5. Decode each tile to elevations and composite them into a Web Mercator
   Float32 grid.
6. Reproject the mosaic onto the output grid with
   `projectRasterGridForward()` (`sample_method: 'average'`, nodata-aware).
7. Add the result as a new `continuous` raster layer in its own dataset, in
   the frame (if the target is in it), at the bottom of the layer stack.

### Decoding

- Terrarium: `elevation = R * 256 + G + B / 256 - 32768`.
- Mapbox Terrain-RGB: `elevation = -10000 + (R * 65536 + G * 256 + B) * 0.1`.
- The image format is detected from the file signature, not the URL.
- Node decodes PNG with `pngjs`, which is already a dependency, and lossless
  WebP with a built-in decoder (`src/fetch/mapshaper-webp-decoder.mjs`, about
  10 ms per 512px tile; verified byte-for-byte against libwebp's `dwebp`).
  Lossy WebP is rejected, since it can't carry encoded elevations intact.
- The browser decodes with `createImageBitmap(blob, {colorSpaceConversion:
  'none', premultiplyAlpha: 'none'})`. Color management would otherwise alter
  the encoded values.

### Licensing

Each preset records its license. The Tilezen tiles combine public-domain
sources (SRTM, GMTED2010, ETOPO1, USGS NED/3DEP) with national datasets that
require attribution (EU-DEM, Canada CDEM, UK LIDAR, Norway, and others). Each
tile names its sources in an `x-amz-meta-x-imagery-sources` response header,
which the bucket exposes to browsers. The `tilezen` preset reads it and warns
when a fetched tile includes a source that requires attribution, naming the
sources.

The `mapterhorn` preset (`https://tiles.mapterhorn.com/{z}/{x}/{y}.webp`,
512px lossless WebP Terrarium tiles) always warns: its global base layer is
Copernicus GLO-30 and most of its high-resolution national sources require
attribution, and the project asks for "© Mapterhorn". Zooms 0-12 are global;
13-17 exist only where high-resolution national data is available and are
404 elsewhere, so automatic zoom selection stops at 12 (`auto_max_zoom`) and
higher zooms must be requested with `zoom=`. Mapterhorn has no bathymetry: at
zooms 0-12 it serves some open-ocean tiles at elevation 0 and skips others
(404), so missing tiles at those zooms are filled with 0
(`sea_level_max_zoom`). Left as nodata, they showed up as tile-shaped gaps in
cast shadows off the Pacific coast of Mexico, since nodata pixels stop shadows.

Comparison with Tilezen, same frame and hillshade settings: at small scales
(France, about 800 m per pixel) and where both use USGS data (Mount Rainier)
the hillshades are practically identical. At large scales in areas with
national lidar (Bernese Oberland, about 23 m per pixel) Mapterhorn is far
more detailed: three times the surface roughness, and peaks within a few
meters of their true height. It is also faster: about a quarter as many
tiles at the same resolution, served from a CDN.

### Imagery

Presets with `encoding: 'rgb'` keep tile colors instead of decoding
elevations. Tiles (JPEG, decoded in Node with `jpeg-js`, or PNG) are
composited into an RGB mosaic with a coverage mask, so missing tiles and
transparent pixels are excluded from resampling rather than blended in.
The mosaic is reprojected with area averaging, with uncovered pixels
transparent. The result is an `image` raster with an `rgb` recipe: RGB if
every pixel is covered, else RGBA.

| Preset | Layer | Zooms | License |
| --- | --- | --- | --- |
| `bluemarble` | GIBS `BlueMarble_NextGeneration` (no relief shading) | 0-8 | NASA, no restrictions |
| `blackmarble` | GIBS `VIIRS_Black_Marble`, `year=` 2012 or 2016 | 0-8 | NASA, no restrictions |
| `usgs` | The National Map `USGSImageryOnly` | 0-16 | Public domain |
| `eox` | EOxCloudless Sentinel-2 mosaics, `year=` 2016, 2018-2025 | 0-16 (auto to 14) | 2016 CC BY 4.0; 2018+ CC BY-NC-SA 4.0 |

Notes:

- None of these need a key. GIBS and EOX use `{z}/{y}/{x}` (row before
  column) URLs.
- `usgs` covers the world at low zooms and the United States at higher zooms;
  elsewhere the server answers 404, so those tiles are transparent.
- `usgs` is a cached tile service, mostly NAIP at 1 m from 2017-2021; `naip`
  has newer and sharper NAIP.
- Failed requests are retried three times, waiting 1, 2 and 4 seconds, with a
  60 second timeout per request. A tile that still fails becomes a gap with a
  warning; the command stops only if every tile fails, or if the fetched
  imagery is entirely transparent.
- Sentinel-2 pixels are 10 m, about a zoom 14 pixel; zooms 15-16 are
  enlarged, so automatic selection stops at 14.
- A preset with editions lists them in `years`, each with the settings that
  differ (URL, title, attribution, license). EOX's 2016 layer is named
  `s2cloudless_3857`, without the year, and its 2018 mosaic credits
  "2017 & 2018" data.
- Licensing messages: GIBS and USGS print a requested credit; `eox` warns with
  its required attribution for the year, and for 2018 and later that the
  data is for non-commercial use only. Using EOX's public endpoints in
  commercial production apps is prohibited by its terms.
- GIBS daily layers (MODIS, VIIRS true color) and a generic `gibs layer=`
  source were considered and left out for now: daily imagery is cloudy and
  has swath gaps, and a generic source would need each layer's zoom range and
  format from the 5.8 MB capabilities document.

### Planetary Computer

Six presets use the Microsoft Planetary Computer data API, which needs no key
and allows cross-origin requests. A mosaic is a registered item search: `-fetch`
posts the search (collection, filters and drawing order) to
`/api/data/v1/mosaic/register`, then fetches ordinary 512px tiles from
`/mosaic/{id}/tiles/WebMercatorQuad/{z}/{x}/{y}@2x`. Elevation is served as
Terrarium (`algorithm=terrarium`, bilinear resampling), so it goes through the
same decoding and `-hillshade` as the other elevation presets.

| Preset | Collection | Search | Zooms | License |
| --- | --- | --- | --- | --- |
| `naip` | `naip`, bands 1,2,3 | `year=` (2010-), else newest first | 11-18 | Public domain |
| `naip-cir` | `naip`, bands 4,1,2 (color infrared) | as `naip` | 11-18 | Public domain |
| `sentinel2` | `sentinel-2-l2a`, `visual` (true color) | season of `year=`, cloud cover <= 10%, least cloudy first | 9-16 (auto to 13) | Copernicus, attribution |
| `landsat` | `landsat-c2-l2`, red/green/blue | as `sentinel2`; Landsat 4, 5, 8 and 9 | 8-14 (auto to 11) | Public domain |
| `copernicus` | `cop-dem-glo-30` | | 8-14 (auto to 12) | Copernicus DEM, attribution |
| `3dep` | `3dep-seamless`, 10 m items | | 8-16 (auto to 13) | Public domain |

Notes:

- The zoom ranges start where the server does: below them it refuses the
  request (NAIP) or returns empty tiles (HTTP 204, treated as missing), since
  a tile would need too many items. When the lowest zoom would take more than
  `max-tiles=`, the error says so rather than suggesting a lower
  `raster-res=`.
- NAIP: each state is flown in one year, every two or three years. Without
  `year=` the mosaic draws the newest items first, so it shows the newest
  imagery of each state. Recent years of some states are 0.3 m (Colorado
  2023; the USGS image service has Colorado 2019 at 0.6 m). Tiles are PNG, so
  areas outside the coverage are transparent; JPEG would make them black.
- Seasons: `sentinel2` and `landsat` search June-September of `year=` north
  of the Tropic of Cancer, December-March (ending in `year=`) south of the
  Tropic of Capricorn, and the whole year in between. The default is last
  year, the most recent complete season.
- These are mosaics of whole scenes, not cloud-free composites: the least
  cloudy scene covering each pixel is drawn, so a scene's clouds and the
  edges between scenes can show (more often with Landsat). EOxCloudless is a
  true composite, but non-commercial since 2018.
- Landsat 7 is excluded: its images since 2003 have gaps in stripes. 2012
  has only Landsat 7, so `landsat year=2012` finds nothing.
- Before fetching, `-fetch` searches the STAC API (`/api/stac/v1/search`)
  for the items in the area, using the `fields` extension to get only their
  dates, states and resolutions. It prints a summary, e.g. "Imagery: 2023
  (CO, 0.3 m): 2023-09-25" for NAIP, or the number of scenes and their date
  range for Sentinel-2 and Landsat, and stores it in
  `raster_sources[0].acquisitions`. If no items match, it stops with a
  message (for NAIP, the years available in the area). If the search fails,
  it warns and fetches anyway.
- `3dep-1m` is not a Planetary Computer mosaic (its 3DEP collections are 10
  and 30 m, and the lidar-derived ones 2 m): it requests each 512px tile's
  bounds from the USGS 3DEPElevation ImageServer (`exportImage`, bilinear),
  which serves the best available DEM: 1 m where there is lidar, 1/3
  arc-second elsewhere. Tiles come as `format=bsq&pixelType=F32`: raw
  little-endian float32 values by row, then a validity bitmask (one bit per
  pixel, first pixel in the high bit); errors come as JSON with HTTP status
  200. Uncached tiles take 3-7 seconds, and the server answers 502 for spells
  of 10-15 seconds, so the preset retries 5 times (up to about 30 seconds).
  An area of 6 x 4 km at zoom 16 (about 1 m) takes 120 tiles and about 100
  seconds. Near Sedona it matches the USGS 1 m DEM product within 0.2 m on
  average (the 10 m `3dep`: 2.8 m).
- Comparisons: `3dep` matches `tilezen` (same 10 m data). `copernicus`
  matches `mapterhorn` where Mapterhorn uses GLO-30 (Himalaya); where
  Mapterhorn has national lidar (Switzerland), it is smoother.
- Other Microsoft imagery: Bing Maps aerial imagery and Azure Maps'
  `microsoft.imagery` tiles need a key and are billed; Azure Maps can be used
  with a custom URL. Planet-NICFI (4.77 m, tropics) is non-commercial and
  needs approval. The Planetary Computer's GeoTIFFs (and the requester-pays
  `naip-*` buckets on AWS) would need a COG adapter.

### Provenance

The new dataset's `info.raster_sources` records the preset, URL, year, zoom, tile
count and the parameters used. This is what a later "re-fetch for the current
frame" action in the GUI would need. A fetched raster is a snapshot of the frame
at fetch time: running `-proj` or resizing the frame afterwards leaves it at
the wrong resolution, so `-fetch` should come after `-proj` and `-frame`.

## -hillshade

```
-hillshade [options]
```

Replaces the target elevation raster with shaded relief. `+` keeps the
elevation layer and adds the shading as a new layer named `hillshade`, the
same pattern as other mapshaper commands.

### Options

- `azimuth=` direction of the main light, in degrees clockwise from north
  (default 315).
- `altitude=` light angle above the horizon, in degrees (default 45). The
  slopes brighter than flat ground are those within about 90 - altitude
  degrees of the light: 10 degrees at an altitude of 80, 80 degrees at 10.
  With flat ground fixed at the base color, the highlights would shrink to
  a sharp spot under a high light and spread over most slopes facing a low
  one. So the two styles treat altitude differently:
  - Opaque: a slope's tone is a function of its angle to the light alone,
    the function it has at 45 degrees (`getOpaqueShadeScale()` rescales the
    sun's light to the light on flat ground at 45 degrees, and the tone curve
    is that of 45 degrees). Only the sun's light is rescaled: the sky's is
    the same under any altitude (`combineAmbientLight()`). Rescaling both,
    as the shading did until the sky's light was added to it, dimmed the
    slopes facing a low light too: on the Tetons (3DEP 1 m), the brightest
    highlight (99.9th percentile) was #dadada at 20 degrees and #bebebe at
    10, against #f8f8f8 at 45, and flat ground #929292 and #737373. Now the
    brightest highlight is #fbfbfb at both, and flat ground #b0b0b0 and
    #989898. The highlights cover the same slopes at any
    altitude, and the shadow and highlight colors stay at the ends of the
    ramp, while flat ground moves along it: lighter as the light rises,
    darker as it falls, and the base color only at 45 degrees. That's also
    what real light does. (Fixing flat ground at the base color instead, as
    the transparent style does, was tried and rejected: it lightened the
    whole scene under a low light and darkened it under a high one, the
    opposite of real light.) `-blend` reads flat ground's color as no
    change, as in a transparent hillshade. It used to read the ramp's base
    color as no change, so that a blend lightened or darkened flat ground
    as the hillshade does, but then flat ground under a high light was a
    highlight, and a highlight tint colored every plain.
    `base-color=` is the color of flat open ground under the given light,
    not the ramp's base color: `findRampBaseColor()` finds the ramp's base
    (by Newton's method in OKLab) that gives flat ground that color, so a
    color chosen in the hillshade panel under a low light is the color of
    flat ground there. The derivation records both (`base_color`, which
    pastes back as `base-color=`, and `ramp_base_color`). Some colors are out of reach: under a low
    light flat ground is partway from the base color to the shadow color, so
    a dark chosen shadow can need a base lighter than white, and the ramp's
    hues run the short way around from shadow to base; under a high light
    flat ground can reach the highlight color (at 70 degrees and above with
    the default lights). Those come out as close as the ramp can.
    Flat open ground sees the whole sky, so `high-relief=` doesn't change its
    color.
    The hillshade panel shows the colors under its light: Base is flat
    ground's color, Shadow and Highlight the ramp's ends. It keeps the
    ramp's colors under the default light (the base color at 45 degrees,
    and a chosen shadow color before the shading darkens it; see
    `getAmbientDarkening()`), so a chosen base color changes with the light
    as a derived one does, and writes the shown colors to the command.
  - Transparent: flat ground stays clear, since the hillshade is an overlay
    and a veil would change every tint color under it. Above 45 degrees the
    highlights are scaled down by the angle between flat ground and the
    brightest slope over its value at 45 degrees with the same lighting
    (10/45 at 80 degrees with `lighting=hard`;
    `getHillshadeHighlightScale()`), so a high light looks diffuse rather
    than focused on a spot. Below 45 degrees the highlights are drawn as at
    45 degrees, on the slopes within the same angle of the light
    (`highlightMaxShade` in `getHillshadeTones()`, which rescales the shade
    for highlights alone, as `getOpaqueShadeScale()` does for both). On a
    dome, the highlight keeps a radius of about 44 degrees from the light at
    any altitude up to 45, where it grew to over 100 degrees at 10. Slopes
    between those and flat ground, which are brighter than flat ground but
    farther from the light, are left clear; shadows are unchanged. The
    highlights of a high light can't be widened the same way: the slopes
    they would need are darker than flat ground, so only a veil over flat
    ground (as much as a 0.5-opacity white at 80 degrees) could highlight
    them.
  At 45 degrees neither changes anything.
- `lighting=` the lights around the main azimuth, as relative azimuth and
  weight. Multiple lights reduce harsh shadows and keep landforms facing away
  from the main light legible.
  All the lights of a scheme are at `altitude=`, and the weights are
  normalized so that flat ground gets 1. Because the side lights' horizontal
  parts partly cancel, a scheme's blended light comes from higher up than
  the main light: at 45 degrees, about 57° for `balanced` and 65° for
  `soft`.
  - `balanced` (default): -90° 0.1, -45° 0.2, 0° 0.3, +45° 0.2, +90° 0.1
    (the main light was 0.4 until v0.8.15). Slopes turned equally far
    either way from the main light get the same light. Steep walls facing
    the light get a little less of it than flat ground (0.95 of it for a
    70° wall at 45 degrees), which drew a dark line around the tops of
    mesas when the shading came from the lights alone. Lowering half the
    main light and the ±45° lights (to 0.5 and 0.7 of its altitude) lit the
    walls better, but with the sky's share of the light (see `high-relief=`)
    the line is no longer strong, so they were dropped. It replaced a lopsided default (-90°
    0.15, -45° 0.2, 0° 0.45, +45° 0.2), whose combined light came from
    about 12° counterclockwise of the main azimuth, so that west-facing
    slopes were much brighter than north-facing ones under a 315° light.
  - `hard`: the main light alone.
  - `soft`: -90° 0.1, -45° 0.2, +45° 0.2, +90° 0.1, `balanced` without its
    main light. The blend is higher and has less directional contrast: at
    45 degrees a 70° slope facing the light gets 0.79 of flat ground's light
    (0.95 with `balanced`), and a 45° slope facing away 0.37 (0.26), so
    sunny slopes get more tone and canyons look deeper. Earlier versions
    spread the main light over three altitudes and added low lights at
    ±110° (and before that ±135°) to reach slopes facing away from the
    main light. Lights added between existing ones (e.g. every 30°) change
    almost nothing: Lambert shading is linear, so lights only differ from
    their combined direction where a slope faces away from one of them.
  - Undocumented, for experiments: a list of `azimuth:weight[:altitude]`
    entries, e.g. `lighting=-45:0.3,0:0.4,45:0.3`. Azimuths are relative to
    `azimuth=`; altitude defaults to `altitude=`. With opposing lights (e.g.
    `0:0.6,180:0.4:20`) a slope turned from the blend of lights can be
    brighter than the one facing it, because the lights it turns away from
    give no negative light, so `getHillshadeMaxShade()` also searches slopes
    and aspects for the brightest. Without the search, the blend
    underestimated it, and the brightest slopes merged into a flat patch of
    full highlight.
  - A `gdal` scheme imitating GDAL's `-multidirectional` weighting (Mark
    1992: equal lights at -90°, -45°, 0° and +45°, each weighted at every
    pixel by cos² of the angle between the light and the direction the slope
    faces) was removed. Slopes came out in pairs of equal brightness (e.g.
    facing W and NW), with a sharp step between the lit and shaded halves,
    and since smoothing, `ambient=` and the tone curve still applied, the
    output was not GDAL's anyway.
- `exaggeration=` vertical exaggeration. The default increases with the map's
  ground pixel size (1 at 50 m per pixel and below, about 4.5 at 1 km, capped at
  10), because relief flattens out at small scales. It is the square root of
  the pixel size over 50 m, rounded to a multiple of 0.25 so that it is easy
  to read and adjust, and is printed when it is chosen automatically (e.g.
  `Exaggeration: 4.25 (automatic)`; `-info` shows the pixel size). Smoothing
  always uses the automatic value, so `exaggeration=` changes the shading but
  not how much detail smoothing keeps (see Generalization).
- `smoothing=` terrain smoothing level, from 0 to 7 (default 0), described
  under Generalization (presets in
  `src/rasters/mapshaper-terrain-smoothing-options.mjs`). 0 (or `off`) is no
  smoothing. Levels 1 and 2 are feature-preserving smoothing (FPS) presets;
  level 3 adds combed detail back to an FPS preset; levels 4-7 sieve and comb
  steep terrain and comb gentle terrain. The FPS presets all use dynamic
  smoothing:

  | level | `fps-passes=` | `fps-threshold=` | `fps-radius=` | `fps-slope-factor=` | `fps-pre-blur=` |
  |---|---|---|---|---|---|
  | 1 | 1 | 10 | 3 | 0.6 | 0 |
  | 2 | 2 | 15 | 5 | 1 | 0 |
  | 3 (its FPS stage) | 2 | 20 | 7 | 1.3 | 2.5 |

  All use `fps-min-threshold=1`, `fps-slope-radius=10` and `fps-levels=1`.
  They were chosen by comparing test renderings of several example datasets.
  Earlier names (`low`, `medium`, `high`, `auto`) and the experimental
  `lowpass` method (with `lowpass-radius=`) were removed. Until v0.8.22 the
  levels ran from 1 to 4, all FPS; v0.8.22 added combing as levels 4-7, and
  v0.8.23 replaced level 3 and levels 4-7 with the current methods.
  The default was level 1 until v0.8.8. It became 0 when `-smooth-terrain`
  was added: level 1 usually looks a little better, but that was the only
  argument for it, and with smoothing on by default, `-hillshade` would have
  needed a special rule not to smooth the output of `-smooth-terrain` again.
  Now `-hillshade` shades the elevations it is given unless asked to smooth
  them.
- The FPS settings that refine a level (`fps-*=`, `maximum-change=`) were
  `-hillshade` options until `-smooth-terrain` took them over.
- `light-adjust=`, `high-relief=` (formerly `ambient=`), `texture=`,
  `aerial=` (experimental) lighting refinements, described under Lighting
  experiments. `high-relief=` defaults to 0.5, the others to 0 (off). The
  shading has since been reimplemented as light from the sun and the sky
  (see Sky light, below, `computeSkyView()` and `getAmbientTones()`), with
  `high-relief=` setting how much of the sky light a hidden sky takes away.
  The places it darkens (valleys, canyons, hollows) are mostly in high
  relief, which `low-relief=` complements. Its
  tone curve is fixed: light 1.25 times that of flat ground gets the full
  highlight (`AMBIENT_MAX_LIGHT`, about the brightest slope under the former
  `balanced` lights at 45 degrees) under any `altitude=` and `lighting=`,
  and the sun's light follows the altitude, as in the opaque tones. It was fitted to the
  brightest slope under the actual lights, which undid the change of light:
  at 10 degrees, where slopes facing the sun get nearly three times the
  light of flat ground, the scene went gray and flat, and at 80 degrees,
  where no slope gets much more than flat ground, it went harsh (the spread
  between the 10th and 90th percentile tones of
  `test/data/geotiff/sedona-elev.tif` was 0.28 at 10 degrees, 0.95 at 45
  and 1.61 at 80; fitted at 45 degrees, 0.50, 0.95, 1.07). Lighting did the
  same: `hard`, and `balanced` once its lights were lowered (below), light
  their brightest slope 1.39 times as well as flat ground, against 1.26 for
  the former `balanced`, so their curve was gentler and their shadows
  lighter. Its highlights aren't clipped at the full highlight: tones above
  a knee, 0.6 of the full highlight (`AMBIENT_HIGHLIGHT_KNEE`), approach it
  exponentially. Clipped, the brightest sunny slopes became flat
  white patches: at `high-relief=0.5`, 42% of the lit pixels of Mount Hood, 14%
  of Sedona's, 7% of Canyonlands' and 4% of the Alps' (50%, 20%, 10%, 7% at
  1). The rolloff keeps their detail and leaves the median lit tone of the
  Alps and Canyonlands unchanged; Mount Hood's falls from 0.88 to about
  0.8. Knees of 0.5 and 0.7 were also tried; lower dulls sunny slopes more.
  Shade and sky are computed at twice the exaggeration
  (`AMBIENT_EXAGGERATION`), since these tones have less contrast than
  those of the former tone curve.
- Two styles: shadow (the default) and opaque (the `opaque` flag). They were
  chosen with `style=shadow` or `style=opaque` until there were only two;
  `-blend` and `-sharpen` still read `style=opaque` in the settings of
  hillshades made then (`isOpaqueHillshade()`).
  - shadow is black shadows and white highlights with transparency: flat
    ground is fully transparent, shaded slopes get darker and lit slopes
    lighter. It uses ordinary compositing, so it looks the same in the GUI,
    SVG, PNG and graphics editors. By default the brightest highlights get
    the same opacity as the darkest shadows; highlights double the contrast
    across ridgelines, which makes ridges read much more crisply than shadows
    alone.
  - opaque colors every pixel from a ramp that runs from `shadow-color=`
    (full shadow) through `base-color=` (flat ground) to `highlight-color=`
    (the brightest slope), so every pixel is opaque. The tones are the
    shadow style's at full strength: a shadow tone is how far the pixel is
    from the base toward the shadow color, and a highlight tone how far
    toward the highlight color, so full shadow is the shadow color itself.
    `max-opacity=` and `highlights=` are errors in this style; the colors
    set the contrast instead. (They used to scale the tones, with the alpha
    of the colors, which made the ends of the ramp unreachable without
    saying so: with `max-opacity=1`, full shadow was black, while with less
    the shadow color was never shown.) The ramp is interpolated in OKLCH,
    as `-tint` ramps are (`getHillshadeColorRamp()`), so lightness changes
    in perceptually even steps and colors of different hues keep their
    chroma between them: a teal shadow and a pale yellow highlight pass
    through green rather than gray, the look of Swiss-style relief. Hue takes
    the shorter way around the color wheel, so colors of nearly opposite
    hues (navy and orange) pass through a third hue (purple); a base color
    sets the middle. The ramp was first blended in sRGB over a `#b4b4b4`
    base (the GDAL/Esri sin(altitude) × 255 at 45°).
- `base-color=` color of flat ground in the opaque style, e.g. a land tint;
  it implies `opaque`. The three
  colors are tied by a weight of 0.8: the base is 80% of the lightness from
  the shadow color to the highlight color (`getHillshadeRampColors()`). The
  highlight color defaults to white. A missing base color is 80% of the way
  from the shadow color to the highlight color (in OKLCH), or `#d7d7d7` if
  the shadow color is missing too. A missing shadow color has the base's
  hue and chroma (reduced to fit the sRGB gamut). A base no lighter than
  `#d7d7d7` gets a shadow lightness in the ratio of the default colors'
  lightness (`#686868` / `#d7d7d7`, about 0.59 in OKLab), so that a darker
  base keeps the same contrast: `#808080` gets a `#3b3b3b` shadow. A
  lighter base would then sit ever higher on the ramp to white (93% for
  `#f5f3ef`), with almost no room for highlights and a mid-gray shadow, so
  it gets the shadow that keeps it where the default base is, 75% of the
  way from the shadow to white: `#f2f2f2` gets `#cccccc`, `#e0d8c0` gets
  `#736b56`. The two rules meet at `#d7d7d7` (`getHillshadeShadowColor()`).
  A white base would get a white shadow, and no shading. Until v0.8.8 the shadow got
  the lightness that put the base at 80% of the way to the highlight
  color, which was black for any base darker than `#bebebe` and made
  mid-tone bases harsh. Extrapolating the hue and chroma as well would
  multiply small differences between the base and highlight colors into a
  strong, unrelated color. With all three colors given nothing is derived.
  The defaults are `#686868` → `#d7d7d7` → `#ffffff`: the shadow color
  that a `#dfdfdf` base got by the 80% rule, with the base darkened to 75%
  of the way to white, for more highlight headroom. The shading darkens a
  derived shadow color, and raises a default `max-opacity=`, by 0.075 of
  its lightness or opacity (`getAmbientDarkening()`), so the default shadow
  is `#5e5e5e` and the default `max-opacity=` 0.59 (rounded to two
  decimals, so printed settings reproduce it). The share once grew with
  `high-relief=`, from -0.15 at 0 through 0 at 0.5 to 0.15 at 1, and then from
  0 at 0 to 0.15 at 1; but that tied the strength of every shadow to the
  setting for occlusion, so `high-relief=0` looked washed out and `high-relief=1`
  dark and contrasty everywhere. It is now the share of the default
  `high-relief=0.5` at any setting.
  The weight 0.8 is 1 / `getHillshadeMaxShade()` with the former default
  lights (the brightest slope was 1.25 times as bright as flat ground; 1.21
  with `lighting=balanced` until its lights were lowered). It is fixed so that `altitude=` and `lighting=`
  don't change the colors. This gives
  the shadow half of the ramp four times the lightness range of the
  highlight half, as the highlight tones are scaled four times as much:
  slopes tilted a little toward and away from the light change lightness
  equally. It is fixed rather than following the lights, so `altitude=`
  changes the relief but not the colors. Earlier versions blended a black
  shadow and a white highlight with a base at a fixed position on that
  ramp: first 71% (`#a1a1a1`), the position of flat ground in Lambertian
  shading lit from 45° (sin 45° of full illumination), then 87%
  (`#d3d3d3`), because even OKLab lightness steps make partial shadows
  darker than the sRGB blending the conventional `#b4b4b4` was paired with
  (a shadow tone of 0.5 was 90 with sRGB over `#b4b4b4`, 60 with OKLab over
  `#a1a1a1`, 80 over `#d3d3d3`), and mountain relief went nearly black; but
  full shadow was still black. The `#dfdfdf` base was chosen by eye, then
  darkened to `#d7d7d7` with the spline tone curve (see `low-relief=`). The
  two-color forms are a quick way to color relief; matching a reference map
  usually takes all three colors, because a reference's midtones are often
  more saturated than any blend of its extremes (a Swiss relief measured
  had chroma 0.06 in its midtones against 0.03-0.05 for blends of its
  darkest and lightest colors).
- `sea=flatten|remove` flattens the sea found as for hypsometric tints
  (`getRasterSeaMask()` with `getInlandSeaSeeds()`: at or below sea level and
  connected to the raster's edge or nodata, plus named inland seas, since
  the Mediterranean and Black Seas often don't reach the edge of a DEM; low
  basins inland stay land). Each connected sea is set to its highest
  elevation, its surface (`flattenSeaElevations()`), so the Caspian stays
  below the land around it. The grid carries the mask as `sea`, which takes
  the place of the `min-elevation=` mask in smoothing (sea pixels are reset
  after it) and in the land mask of the effects; `sea=` and `min-elevation=`
  can't be combined. `remove` also leaves the sea transparent in
  `writeHillshadeRgba()`, and `-blend` removes it from the blended image (see
  raster-blend.md). It is allowed only for opaque hillshades: in a
  transparent one, flat ground is transparent too, so `-blend` couldn't tell
  the sea from it. The panel's Sea areas row (Shade, Flatten, Remove) is
  shown when the raster has sea or nodata; Flatten and Remove share one
  flattened terrain, and differ only in the RGBA output.
- `min-elevation=` raises lower elevations to this value; `min-elevation=0`
  flattens everything below sea level, inland basins included, which the
  shadow style then leaves transparent.
  Raising (rather than masking as nodata) keeps coastal slopes shading
  naturally and keeps land below sea level. It is applied before
  generalization, so the sea floor is not blurred into coastal land, and again
  after, resetting raised pixels so blurred land does not shade a flat sea.
  After smoothing, land may sink at most halfway to the minimum. FPS can
  carry a coastal slope down past sea level, and clamping those pixels to the
  minimum made the sea spread over low-lying land: with `smoothing=high`,
  0.75% of land pixels in France at zoom 7 went flat (`medium`: 0.57%),
  mostly within a few pixels of the coast and starting below 10 m, with
  visible patches around the Rhône delta and in southern Brittany. Leaving
  the sea out of smoothing, the way nodata is, barely helped (0.65%), since
  the cause is FPS refitting rather than averaging with the sea.
- `max-opacity=` 0-1 opacity of the darkest shadows (default 0.59, 0.55
  raised by the shading's darkening; see `base-color=`; shadow style only).
- `highlights=` opacity of the brightest highlights (a slope facing the light),
  as a ratio of `max-opacity=` (shadow style only; default 1). It was
  raised from 0.6 to 1 while highlights were scaled to a single light's
  brightest slope, which no slope reaches under the blend of lights (see
  below), and returned to 0.6 once highlights reached full strength. It was
  lowered to 0.5 to suit typical aerial imagery, and raised to 1 with the
  spline tone curve (see `low-relief=`), which weakened highlights on gently lit
  slopes: at 30° from the brightest slope, 1 gives about the opacity that
  0.5 gave with the former curve (0.11 against 0.10). Blended with seven
  imagery scenes (`-blend` defaults), highlights at 1 still added a fifth
  to a quarter as much light as shadows took away in the mountain scenes,
  and less over light rock; 0.75 and 1.25 also looked natural. It only
  scales the highlights: the tone curve's shape in this style doesn't
  depend on it (see `low-relief=`). Over a background of
  lightness v (0-1), a shadow of opacity a darkens it by a·v and a highlight
  lightens it by a·(1 - v), so highlights gain on darker backgrounds. Averaging
  each where it occurs, the two balanced on backgrounds of about 0.42 at 0.6
  (0.35-0.49 across six DEMs), against imagery medians of 0.22-0.48 (typically
  0.30-0.40); 0.5 balances at about 0.38. Over light backgrounds highlights
  have little room to lighten, so the lower value costs little there. The highlight
  range is scaled to this maximum, not clipped; the product is capped at 1.
  The full highlight goes to light 1.25 times that of flat ground
  (`AMBIENT_MAX_LIGHT`; see `high-relief=`), under any lights. Before the sky
  light, it went to the slope facing the blend of lights
  (`getHillshadeMaxShade()`), which was 1.21 times as bright as flat ground
  with the default lights at 45° (1.25 with the former default). The range was first scaled to a single
  light's 1.41, which no slope reaches under the blend: highlights topped out
  at about 0.65 of full strength, and in the opaque style sunny slopes stayed
  near the base color (median 0.37 of the way to the highlight color on
  mountain relief, 0.54 after the fix).
  A white overlay can only lighten a background by its distance from white, so
  on light backgrounds a higher ratio adds little; `highlight-color=` helps
  more there.
- `shadow-color=`, `highlight-color=` replace black shadows and white
  highlights, in both styles. A warm highlight such as `#fff0b4` stays
  visible on white or cream backgrounds through its hue, after Imhof's warm
  light and cool shadow. In the shadow style, the alpha of an rgba() color
  scales the opacity of its tones; the opaque style ignores alpha. The
  defaults differ in the opaque style (see `base-color=`).
- `low-relief=` strength of shading on gentle slopes, 0-1 (default 0.5,
  which leaves the shading alone). Applies to both styles. Gentle slopes
  are steepened (above 0.5) or flattened (below 0.5) before they are lit:
  the gradient of the shade (at the exaggeration of shading, not the sky)
  is scaled by `1 + k / (1 + g² / s²)`, with `k = low-relief / 0.5 - 1`
  (-1 to 1), where g is the gradient and s the tangent of 10° when
  steepening, 30° when flattening (`getLowReliefSlope()`). Flat ground is
  scaled by `1 + k` (0 to 2) and steep slopes keep their shading, so it
  sets how much lowland detail shows beside mountains. The scaled gradient
  keeps rising with the gradient. Flat ground keeps its tone, so it
  doesn't change the colors. It replaced `gamma=`, which scaled flat
  ground by 1 / gamma, and is on the same scale as `high-relief=`, whose
  occlusion mostly darkens high relief: 0 to 1, with the natural shading
  at 0.5.
  - At 1, the 2nd-98th percentile tones of low-relief terrain went from
    -0.24/0.32 to -0.28/0.38, and at 0 to -0.12/0.16, while the median of
    the Alps barely moved (-0.44 at 0.5, -0.45 at 1). At 0, gentle slopes
    are nearly flat, but low-relief detail fades rather than vanishing,
    since the 30° transition leaves moderate slopes some shading. Scaling
    flat ground by 3 (gamma 1/3) left a bright spot and a crease on the
    gentle top of a dome; a 20° transition there pinched the dome's sunniest
    slopes into a star, and wider ones darkened mountains. When flattening,
    30° weakened low relief more than 10° (-0.15/0.22 against -0.21/0.28
    at a third of the gradient). Scaling the sky's gradient as well darkened
    mountain valleys when steepening.
  - Before this, gamma was a curve of the tones, scaling those within
    about 0.1 of the full shadow or highlight by about 1 / gamma
    (`x + c w (1 - e^(-x / w))`, normalized, with `c = 1 / gamma - 1` and
    `w = 0.1`). On a dome at gamma 1/3 it lifted the sunny side into a
    bright, flat disk with a sharp edge, and at 3 it changed little. Faint
    tones are also those of steep slopes facing across the light, and
    raising faint highlights raises the whole sunny side of a smooth form.
    Keeping the full highlight at 1 means compressing brighter tones
    somewhere, as a lift of all of them or a plateau near white. A curve
    with its gain spread over a band of 0.25 and a soft shoulder near the
    full highlight, rather than a uniform compression, made the disk larger
    and darkened the Alps' median tone from -0.44 to -0.85.
  - Until v0.8.15, `gamma=` (default 0.7) was the steepness of the tone
  curve where slopes meet flat ground. That tone curve no longer shades
  the output, which uses the tones of light from the sun and sky (see
  `high-relief=`), and the default 0.7 had no counterpart there. The tone curve
  (`getToneCurves()`) makes lightness a cubic spline of the angle between a
  slope and the brightest slope: the highlight color at 0°, the base color
  on flat ground (34° from the brightest slope with the default lights) and
  the shadow color at 90°, flat at both ends. Lightness changes at the same
  rate on both sides of flat ground; that rate is the average (the whole
  lightness range over 90°) divided by gamma, so 1 is even and lower values
  give gentle slopes more contrast. Below about 0.5 (with the default
  colors) the rate is capped, as a steeper one would make the spline turn
  back, and lower values change nothing. In the shadow style the base is
  placed at 2/3 of the way from full shadow to the brightest highlight,
  where max-opacity / (max-opacity + highlight opacity) put it with
  `highlights=0.5`. It used to follow that ratio, so raising `highlights=`
  also strengthened the shadows (by 4-14% of their darkening on imagery
  between 0.5 and 1.5); fixed, `highlights=` and `max-opacity=` only scale
  the tones.
  - Before the spline, tone = darkness ^ gamma, where darkness was 0 on flat
    ground and 1 in full shadow, with the same curve for highlights. 0.5 was
    first chosen by comparing renderings of France (zoom 7) and Mount
    Rainier (zoom 11), since 1 left gentle terrain such as the Massif
    Central nearly invisible; manual testing then settled on 0.75 together
    with default sharpening, which restores local contrast that the lower
    gamma had flattened, and later on 0.7. On a dome, the brightest slopes
    were a disc of nearly uniform highlight with a sharp edge: the power
    curve's infinitely steep start concentrated contrast just past flat
    ground, in a ring, and shading changes with the square of the angle near
    the brightest slope, so the slopes inside the ring got nearly the same
    tone.
  - Curves of the angle tried before the spline: power curves with a finite
    starting slope, separate for highlights and shadows, and a variant with
    lighter shadow midtones. They softened the ring a little but kept the
    sharp-edged disc. The spline is also flat at the brightest slope, but
    it matches the rate of change on both sides of flat ground, so the
    disc's edge is soft; it was preferred on domes and on terrain
    (Yellowstone). It darkens
    deep shadows more than the power curve (the darkest 1% of Yellowstone's
    pixels went from gray 134 to 125), while giving them about 20% more
    local contrast. A slope at the dark end, to keep contrast between the
    darkest slopes, was tried and not preferred: only about 0.6% of pixels
    are more than 75° from the brightest slope, and the slope lightened the
    shadows at 60-80° and lowered their contrast.
- `verbose` prints the settings used, including automatic ones such as
  `exaggeration=`, as command options that can be pasted back into a command,
  plus the ground pixel size. The global `-verbose` command prints them too.
- `band=` band to read elevations from, numbered from 1 (default 1).
- `workers=` number of worker threads; 0 runs everything in the main thread.
  By default, rasters of at least 500,000 pixels use one worker per CPU core,
  up to 16, and smaller rasters none. The output is the same either way, so
  the setting is not recorded in the derivation. See Workers.
- `name=`, `target=`, `+`.

### Cell size

Shading needs horizontal distances in the same units as elevation (meters).
For each row, the cell size in ground meters is the cell size in map units,
times the coordinate system's meters per unit, divided by the projection's
scale factor at that row (`getScaleFactorAtXY()`). Lat-long grids use the
length of a degree at the row's latitude. With an unknown coordinate system,
map units are assumed to be meters, with a warning.

### Algorithm

1. Read the elevation band into a Float32 channel, with a validity mask from the
   grid's coverage and nodata.
2. Smooth the terrain (below).
3. Optionally compute per-pixel light adjustments (`light-adjust=`).
4. Compute slope and aspect with Horn's method. Invalid neighbors are replaced
   by the center value, so shading stops cleanly at nodata.
5. Accumulate weighted Lambertian shading for each light, normalized by the
   value of flat ground.
6. Compute the sky each pixel sees (`computeSkyView()`), and mix its light
   with the shading (`combineAmbientLight()`; see Sky light).
7. Optionally apply aerial perspective (`aerial=`).
8. Convert light to tones (`getAmbientTones()`), and optionally add texture
   shading (`texture=`).
9. Remove bright lines one pixel wide (`removeThinHighlights()`), with a
   morphological opening of the tones by a 2x2 square.
10. Write RGBA (`uint8`). Invalid pixels are transparent.

Without step 9, ridge crests often get a one-pixel line brighter than both
faces, which reads as a knife edge. Horn's 3x3 window at a crest blends the two
faces into a gentler slope; when the lit face is steeper than the brightest
slope (about 34 degrees with the default lights), the blend is closer to the
brightest slope than either face. Sky light adds to it: the crest sees the
whole sky, and the pixels just below it see less, because their uphill
horizon is the crest. On the Glacier National
Park 3DEP 1 m frame (default settings, which then included `smoothing=1`), pixels at least 16 gray levels brighter
than both neighbors across some direction fell from 0.56% to 0.13%; 90% of
pixels are unchanged, and the image darkens by 0.3 gray levels on average.
Rejected alternatives: lowering pixels brighter than both neighbors across one
of four directions breaks staircased diagonal crests into dots (the line is two
pixels wide at each step); a 3x3 opening makes the terrain blotchy; not letting
`high-relief=` lighten crests leaves the darkened pixels below them.

The output is a 4-band RGBA image (`interpretation: 'image'`, display scaling
`none`), which uses the raster renderer's fast 8-bit path and keeps
transparency in SVG export (PNG is chosen automatically for images with alpha).

### Sky light

Shading is light from the lights of `lighting=` plus light from the sky,
as a share of the light on flat open ground (`combineAmbientLight()`):

```
light = 0.55 * shade * lit + 0.45 * max(0, sky^(2 * ambient) + tilt)
tilt = 0.6 * skyTilt * (skyTilt > 0 ? lit : 1)
```

where `lit` is 1 outside cast shadows (see `shadows=`, below). A cast shadow
blocks the sky's tilt only on slopes facing the light. On a slope facing
away, the tilt is negative, the light of the bright sky toward the sun that
the slope doesn't see; scaling it by `lit` too (through v0.8.17) made the
darkest slopes lighter in shadow than out of it.

`sky` is the cosine-weighted share of the sky a pixel sees above its
horizon, in 16 directions, at steps that grow to 38 pixels within a
radius of 48 (`computeSkyView()`, `getHorizonSteps()`); sky below
the horizontal counts down to the pixel's own plane, so flat ground and
open planar slopes get 1, and valleys and hollows less. The sky is
brighter toward the light, 1.6 times as bright at the main azimuth and 0.4
opposite (`SKY_TILT`); `skyTilt` is the light that tilt adds, positive on
slopes facing the light, negative on slopes facing away and 0 on flat open
ground. The sky's share, 0.45 (`SKY_SHARE`), is what keeps slopes facing
away from the sun lighter than the valleys below them, and rounds forms.
Since the tilt follows the cosine of the angle to the azimuth, it is the sum
of an east and a north part, `skyTilt = sin(azimuth) * skyEast + cos(azimuth)
* skyNorth`: `computeSkyView()` returns those two, which don't depend on the
light, and `combineAmbientLight()` applies the azimuth. So the panel doesn't
recompute the sky when the azimuth changes.

`computeSkyView()` searches the horizons one direction and one distance at a
time, over bands of 32 rows, reading the grid at a fixed offset. Searching 16
directions from each pixel in turn missed the cache on most samples. On the
2440 × 2243 Olympics DEM it now takes 4.0 s in one thread instead of 6.0 s,
with the same result. Two things that didn't help: ending a pixel's search
once no higher terrain within the radius could rise above its horizon (the
highest point nearby is nearly always far above it), and a tighter inner
loop (typed arrays, no bounds checks).

`high-relief=` raises the share of the sky a pixel sees to the power of twice
the setting: at 0.5 a pixel gets the share it sees, as it physically would;
at 1, its square, and at 0 the whole sky. Only pixels that don't see the
whole sky change, so canyons and valleys darken while open terrain keeps
its light: on a canyon frame (12.7 m pixels), raising `high-relief=` from
0.5 to 1 moved the mean tone of canyon floors from -0.38 to -0.58, and the
90th-percentile tone of open ground from 0.38 to 0.36 (measured with the
earlier linear form, below). Raising the sky's share with the setting
instead darkened canyons too, but dimmed the highlights of open slopes as
much.

The setting was first linear, scaling the sky a pixel doesn't see by twice
the setting, `1 - 2 * ambient * (1 - sky)`, which is the same at 0 and 0.5.
At 1 it took all of the sky's light from pixels that see half of the sky or
less, leaving only the light of the sun there: on Mexico (548 m pixels,
exaggeration 3.25), 5% of the terrain above 500 m, and in the shadows of
`shadows=1` such valleys became flat patches of the shadow color. The power
darkens about as much on average (mean light of the sky on that terrain
0.71 with both), but never to nothing.

The tones of `getAmbientTones()` also roll off toward full shadow below a
knee of 0.6 (`AMBIENT_SHADOW_KNEE`), as highlights do, rather than being
clipped where the light falls below about a quarter of flat ground's: at
no light they reach 0.92 of full shadow. Clipped, 27% of the terrain in full
shadow on Mexico (`shadows=1 high-relief=1`) was the flat shadow color.
This lightens the darkest tones of all hillshades a little.

The radius was 24 at first (steps to 19 pixels); at 24, the floors of
canyons wider than about 50 pixels saw most of the sky and stayed light.
The sky view is computed at every setting (the tilt still applies at
`high-relief=0`), in workers on larger rasters. On an 840 × 725 canyon DEM,
`-hillshade workers=0` took 0.96 s, against 0.65 s for the previous
version, which searched 24 pixels.

### Generalization

Smoothing (`smoothing=` and `-smooth-terrain`) has three methods, which
together make a progression from light to heavy generalization:

- Levels 1 and 2: feature-preserving smoothing (FPS), below.
- Level 3: FPS with texture, an FPS result with some of the removed detail
  combed and added back (see Levels 3-7, below).
- Levels 4-7: a volume sieve and combing on steep terrain, blended with
  plain combing on gentle terrain (see Combing and Levels 3-7, below).

FPS (Sun et al. 2007, as adapted
for DEMs by Lindsay et al. 2019) is in `src/rasters/mapshaper-terrain-smoothing.mjs`.
Each pass (called a round in the code):

1. Compute surface normals of the exaggerated surface.
2. Smooth the normals over a 9x9 window, weighting neighbors by
   `(dot - cos 20°)^2` and ignoring neighbors whose normal differs by more than
   20°. Normals on opposite sides of a ridge or valley don't mix, so crests
   stay sharp while noise on each face is averaged away.
3. Refit elevations to the smoothed normals (5 iterations), predicting each
   pixel from its 8 neighbors' tangent planes.
   A pixel at the foot or rim of a cliff can take the cliff's normal, and the
   cliff's plane, extended past the crease, puts it meters below or above its
   neighbors: dark specks along mesa rims in Canyonlands (5 m DEM), which
   moved with the smoothing level. Where the grade changes by more than 1
   between a pixel's two sides (fully at 2), a neighbor's plane may move the
   pixel toward the neighbor but not farther from it than at the start of the
   round, and a pixel with little support from its neighbors' planes is held
   toward its starting height. Freezing the height differences across these
   breaks instead also removes the specks, but most pixels of a rough cliff
   wall count as breaks (79% of those steeper than 60° in Canyonlands), so
   walls stay rough. At `smoothing=3` in Canyonlands, dark specks the
   smoothing creates (more than 40 levels below the median of their
   neighbors) fell from 983 to 35, and one-pixel pits and peaks deeper than
   2 m from 1443 to 117, while elevations on slopes steeper than 45° moved
   99% as far as without the limit. Smoothing takes about 2% longer.

Settings:

- `fps-threshold=` (10° at level 1): lower values preserve more slope changes as
  features, keeping ridges sharper but also more small-scale texture; higher
  values approach a blur. Normals are measured on the surface exaggerated by
  the automatic exaggeration, so a larger automatic value has a similar effect
  to lowering the threshold.
- `fps-radius=` (3 at level 1, a 7x7 window): the size of bumps averaged away.
  Cost per round grows with the square of the window width.
- `maximum-change=` (default off): after each round, elevations are clamped
  to within this many meters of their original values, protecting summits and
  narrow gorges from being shaved down.

The current FPS presets are those of levels 1-3 (see Options);
`fps-passes=`, `fps-threshold=`, `fps-radius=`, `fps-pre-blur=` and the
dynamic smoothing options override their values. Level 3's pre-blur (a blur
of radius 2.5 pixels, as in `-blur`, before FPS) removes small detail that
FPS would otherwise turn into facets, while FPS restores much of the
sharpness of crests. More passes don't generalize much more: beyond three or
four, FPS facets slopes instead of removing small landforms, which is why
heavier generalization needed other methods. The FPS presets replaced the
presets below, which the notes in this section and under Dynamic smoothing
refer to. Those used a fixed
threshold (`high`: two-level smoothing, with the values of the coarse level):

| Preset | Levels | Passes | Threshold | Radius |
|---|---|---|---|---|
| `low` | 1 | 1 | 15° | 4 |
| `medium` | 1 | 3 | 20° | 4 |
| `high` | 2 | 3 | 20° | 4 |

`low` and `medium` were chosen from a grid of passes (1, 3, 6) and thresholds
(15-35°), rendered on the Bernese Oberland (Mapterhorn zoom 12) and France
(zoom 7), and measured by mean absolute Laplacian of the shading (fine detail)
and its standard deviation (contrast):

- Raising the threshold removes small landforms: detail falls steadily from
  15° to 35° at every pass count, in both regions, while contrast and the main
  crests are kept.
- Passes give diminishing, then negative, returns. One pass removes most data
  noise; three give chiseled ridges. In the Oberland six passes have more fine
  detail than three at every threshold, because slopes break into flat facets
  with sharp creases (the glassy look also seen on Mount Rainier).

`high` uses two-level smoothing (`twoLevelSmooth()`):

1. Average the elevations down 2x. This removes landforms smaller than about
   two pixels, and each FPS window then covers four times the ground area.
2. Run the FPS passes on the coarse grid.
3. Upsample with Catmull-Rom interpolation, extrapolating linearly past the
   grid edges (and completing partial blocks of odd-sized grids) so that
   tilted planes stay planar.
4. Run one FPS pass at full resolution (20°, radius 4). Without it, upsampled
   crests are jagged.
5. `maximum-change=` is applied to the result.

It is roughly one zoom level more generalized than single-level FPS with a
high threshold (4 passes, 30°, radius 5, the earlier `high`), and faster than
`medium`: on France (1640x1477), smoothing takes 1.3 s against 2.1 s for
`medium` and 3.4 s for the earlier `high`. Steep one-pixel features that
single-level FPS keeps as ridges are removed. Relief also flattens: shading
contrast in France fell about 25%, since averaging lowers peaks and fills
valleys, so more exaggeration may suit it.

Shading at half resolution and upsampling the shading with directional cubic
convolution interpolation (DCCI, a cheaper relative of NEDI) was also tried. It
was faster still (0.8 s through shading) and DCCI kept crests cleaner than
bicubic upsampling, but ambient light, aerial perspective and the tone input
run at half resolution, and the result looked slightly softer than two-level
smoothing. The prototype is `/tmp/hillshade-proto/multires.mjs`.

FPS normals at the grid edges use one-sided differences over the actual span.
Dividing by the full two-pixel span, as before, halved edge slopes, and the
refit then tilted whole planes by up to half a meter in tests.

Normals are measured on the exaggerated surface, so automatic exaggeration
effectively lowers the threshold at small scales, where more generalization is
wanted. A scale-aware `auto` could raise the threshold with exaggeration.

Smoothing always uses the automatic exaggeration, even when `exaggeration=` is
given: users treat `exaggeration=` as styling (more or less dramatic shading),
not as a setting for how much detail is kept. Smoothing with the given value,
as before, kept more detail at higher exaggeration, since slope changes looked
sharper to the thresholds. On the Glacier National Park 3DEP 1 m frame
(automatic exaggeration 1) at `exaggeration=3`, the two differ by 1.4 gray
levels on average (1.5% of pixels by 10 or more): fine facets on slopes are
softer, crests and drainages the same. This also lets smoothing run apart from
shading, on an elevation layer.

Windows of entirely flat ground are skipped. On a 1600x1436 map of France,
each pass takes about a second. FPS must run on unblurred data: low-pass
filtering first turns valleys into worm-like grooves, and sharpening first
leaves halos that FPS preserves as false ridges.

An earlier method, `smoothing=lowpass` (since removed), followed the approach
of Terrain Sculptor (Leonowicz, Jenny and Hurni, 2010): low-pass filter the terrain, then
restore major ridges and valleys by blending toward local maximum and minimum
filters, weighted by curvature measured at a broader scale. It was faster but
softened ridges. With `lowpass-radius=g` (Gaussian sigma in pixels):

- `low` = blur(elevation, g)
- `broad` = blur(elevation, 2.5g)
- `hi`, `lo` = blur(max/min filter(elevation, round(0.6g)), g)
- curvature `k` = Laplacian of `broad`, scaled by twice its mean absolute value
  and clamped to [-1, 1]
- ridges (`k < 0`): `low + 0.5 |k| (hi - low)`
- valleys (`k > 0`): `low - 0.3 k (low - lo)`

All steps were linear-time filters over the output grid, taking a few hundred
milliseconds on a 1600x1200 map in plain JavaScript.

#### Dynamic smoothing

A fixed threshold is too high for gentle terrain. In the plains of northern
Botswana (Tilezen zoom 9, 400 m pixels, automatic exaggeration 2.8), the
median slope of the exaggerated surface, averaged over 10 pixels, is under 1°,
so the two sides of a shallow drainage differ by only a few degrees. `medium`
averages them away, while steep ridges, whose faces differ by tens of
degrees, stay sharp. `fps-min-threshold=` gives each pixel its own threshold
(`getSlopeThresholds()`):

    threshold = min(fps-threshold, fps-min-threshold + fps-slope-factor * mean slope)

Slope is in degrees on the exaggerated surface, measured at each pixel and
averaged with a Gaussian blur of `fps-slope-radius=` pixels (default 10).
Averaging slope magnitudes, rather than taking the slope of blurred
elevations, keeps a mountain's opposing slopes from canceling out. Each
FPS level sets its own slope factor (0.6 to 1.3); these notes used 3. With `fps-min-threshold=1`, thresholds in that area
range from about 2° (10th percentile) through 3.4° (median) to 11° (90th
percentile); `-verbose` prints these percentiles.

The threshold never rises above the preset's (or `fps-threshold=`), so steep
terrain gets exactly the preset's smoothing, and the dynamic part only reduces
smoothing where the terrain is gentle. Letting it rise further (up to 40°)
generalized mountains more, but they looked smeared next to `medium`.
Thresholds from 5-8° in the plains looked no different from `medium`; 1-2°
kept drainages about as crisp as `low`. Varying the number of passes with
slope (1 in the plains to 4 in the mountains) made little difference, with or
without dynamic thresholds.

In two-level smoothing, the threshold map is averaged down for the coarse
pass and capped at 20° for the full-resolution pass. That alone barely helps
gentle terrain, because the 2x averaging removes drainages a few pixels wide
before any threshold can protect them. So with `fps-blend=lo,hi` (default
5,15), gentle terrain takes single-level FPS (with the same dynamic
thresholds) instead: the result blends from single-level, where the threshold
is below `lo`, to two-level, above `hi`, with a smoothstep weight. Both
surfaces are smoothed consistently and the weight changes gradually, so the
blend shows no seams. In the plains `high` then looks like dynamic `medium`,
and in the mountains like `high`. The extra single-level pass makes `high`
take about twice as long: on the Botswana grid (3240x1997), the whole
`-hillshade` run went from 6.3 s to 12.5 s, against 8.2 s for `medium` and
8.6 s for dynamic `medium`. `fps-blend=off` uses the two-level result
everywhere.

Earlier attempts to restore drainages after smoothing failed. Blending the
original elevations back into channels, found with the texture-shading
signal, cut narrow grooves into the broad troughs that smoothing makes, and
brought back noise pits and gully texture in the mountains. Restoring whole
valley cross-sections toward `low` smoothing looked coherent, but amounted to
`low` in valleys and `medium` elsewhere. The lesson that carried over: a sharp
feature placed into a smoother surface looks pasted on, while two surfaces
that are each smoothed consistently blend well under a gradual mask.

The slope factor and minimum were tuned on one flat region; the FPS presets
all use dynamic smoothing.

#### Combing

FPS keeps crests sharp, but it leaves slopes as planar facets, and more passes
facet them further instead of removing larger landforms. Manual relief
shading generalizes mountains differently: it keeps the ribs and gullies that
run down slopes, and removes the roughness between them. Combing
(`src/rasters/mapshaper-terrain-combing.mjs`, levels 4-7 in v0.8.22 and part
of levels 3-7 since) does that:

1. A structure surface S keeps the large forms: the terrain is averaged down
   by a factor (4 times the scale, rounded, at least 2), smoothed there by a
   strong FPS (3 passes, 60° threshold), and upsampled with a cubic B-spline.
2. The detail it removes, z - S, is blurred to the width of a rib and
   averaged along the fall lines of S with a straight kernel, symmetric along
   its axis so it leaves no seams at crests and valley axes, where the fall
   lines reverse. That keeps detail that varies across the fall lines and
   averages away detail that varies along them (bumps, benches).
3. Where the fall lines have no clear direction (peaks, saddles, flats) or
   the detail varies more along them than across them (cliffs, benches,
   crests), a direction-neutral blur of z is used instead, with gradual
   weights.
4. The combed detail is added back to S, strengthened on steep slopes.

Distances are in pixels times a scale (0.25 to 1), tuned on 5-500 m DEMs.
The structure surface isn't blurred, mixed with a blur of z, or clamped to
the local range of z, as it was in v0.8.22. The blur and mix rounded crests,
which shaded as bright lines along ridges; without them, the clamp left
divots on smooth slopes (olympics.tif) and raised lips along the rims of
mesas (canyonlands2.tif).

#### Levels 3-7

Combing scales well to heavy generalization, but alone it kept too many small
landforms in mountains, and it changed the style abruptly between FPS at
level 3 and combing at level 4: FPS faceted, combing soft. The current levels
(`src/rasters/mapshaper-terrain-generalize.mjs`, presets in
`mapshaper-terrain-smoothing-options.mjs`) bridge the two:

- Level 3 (texture) is FPS level 3's result (the base), with half of the
  detail it removed (z - base), combed around the base at scale 0.25, added
  back. The base keeps the crests sharp, and the combed detail restores the
  ribs and gullies of its facets. Adding all of the detail back (detail 1)
  was compared, and rejected. Combing works on elevations with invalid
  pixels filled in (from the whole grid, for tiles), but FPS leaves invalid
  pixels at their input values (e.g. -32768), so the base takes the filled
  elevations there; otherwise the detail would be huge at nodata pixels,
  and the blurs would carry it meters into the terrain next to them.
- Levels 4-7 (sieve) remove small landforms from steep terrain with a volume
  sieve, then comb what is left; gentle terrain is combed instead.

The sieve works on the detail z - S, rounded to centimeters. A volume opening
lowers each peak whose volume above its level is below a threshold to the
highest level at which its connected region (8-neighbors) has that volume,
with a union-find pass over the pixels in order of elevation (after Meijster
and Wilkinson); a closing, the opening of the negated detail, fills pits the
same way. It removes small forms however tall they are, and leaves larger
ones with their edges intact. The volume is in pixels times pixels times a
pixel's width in elevation, times the cube of the scale, so it scales with
the comb's distances and the pixel size.

The landforms that the sieve keeps keep their fine texture and ragged
edges (the contours of the rough detail), which shade as welts. So the
sieved terrain is combed around S at the level's scale, which removes both,
while the sieve has removed the small landforms combing alone would keep.
Sieving and combing everywhere looked better in mountains but removed too
much low relief in lowlands, where plain combing at a larger scale (`blend`)
kept more of the landforms that stand out from their surroundings. So the
two are blended by steepness: a smoothstep of the mean slope of the
exaggerated S, averaged with a blur of 40 pixels, from 8° (all combing) to
20° (all sieve). Averaging slope magnitudes tells mountains from lowlands
without vanishing on crests and valley floors.

| level | method | scale | volume | blend |
|---|---|---|---|---|
| 3 | texture (FPS level 3, detail 0.5) | 0.25 | | |
| 4 | sieve | 0.25 | 2400 | 0.35 |
| 5 | sieve | 0.35 | 1400 | 0.5 |
| 6 | sieve | 0.5 | 3000 | 0.7 |
| 7 | sieve | 0.7 | 1700 | 1 |

Each volume was set so that the slopes of the result depart from the input's
as much (RMS, on zermatt.tif) as those of plain combing at `blend`. The
`blend` scales are those of v0.8.22's levels 4-7, so each level generalizes
about as much as before, with the sieve deciding what is removed in
mountains.

A landform of any size can change the sieve's result, so it has no reach for
tiling. Instead it runs on fixed 768-pixel blocks of the whole grid, each sieved
with a margin of 180 pixels times the scale, keeping the result inside the
block. So the result doesn't depend on the tiling, and the block, not the
tile, sets what the sieve sees. A landform that reaches past the margin can
be cut short and removed; at this margin, the result differs from sieving
the whole grid by more than 1 cm at under 0.2% of pixels (at most about 1 m)
on 5-30 m DEMs. The volume uses the cell size of each block's middle row.
Blocks and tiles with no steep terrain within the comb's reach skip the
sieve and the steep combing, and tiles with only steep terrain skip the
plain combing, so the sieve costs time only where there is steep terrain.

Other generalizations were tried for levels 4-7, behind the GUI's
`smoothing-testing` flag, and rejected; of them, the sieve was the closest
to usable:

- Drainage hierarchy: valley and ridge lines draining at least an area,
  found on a half-resolution grid, with a smooth membrane pinned to them. It
  came closest to the faces and creases of Eduard (a relief shading program
  that imitates Swiss manual shading), but left notches at confluences and
  slightly raised valley floors, needed the whole grid (9-10 s on
  zermatt.tif, in one thread), and its line density would vary with
  resolution and terrain.
- Crease: a shock filter that sharpened the gradients of S, then rebuilt the
  terrain from them. It looked painterly, with brush-stroke streaks, and took
  16 s on zermatt.tif.
- The sieve alone (welts, above), and the sieve and combing everywhere (too
  little lowland relief, above).

Smoothing alone (`-smooth-terrain`, with workers on an 18-core Mac) takes:

| | level 3 | level 4 | level 7 |
|---|---|---|---|
| zermatt.tif (2440x1897, 21 m) | 1.31 s | 1.36 s | 1.80 s |
| v0.8.22 | 1.10 s | 0.66 s | 0.86 s |
| canyonlands2.tif (3240x2267, 5 m) | 1.98 s | 2.00 s | 2.92 s |
| v0.8.22 | 1.63 s | 0.83 s | 1.12 s |

On a 16-megapixel grid, level 7 took 5.7 s and a peak of 4.1 GB, against
3.5 s and 3.6 GB in v0.8.22.

Open: the steepness thresholds are angles on the exaggerated surface, so on
coarse grids, where slopes are gentler, they shift the blend toward combing.
On africa.tif (487 m pixels) all of the terrain counts as gentle, and levels
4-7 are plain combing at their `blend` scale.

### Lighting experiments

These options are exposed for experimentation; the defaults may change once
good values are known.

- `light-adjust=d` turns the light by up to `d` degrees (0-60) toward the
  direction that crosses the local landform grain. The grain is the dominant
  gradient orientation from a structure tensor smoothed over about 10 pixels;
  the turn is scaled by the tensor's coherence, so jumbled terrain is left
  alone. Ridges parallel to the light (a 90° difference) are ambiguous, since
  turning either way is equally valid, so the turn fades to 0 there to keep
  neighboring pixels consistent. Works best with `lighting=hard`, since the
  multi-light schemes already reduce the problem.
- `ambient=w` (since reimplemented, lighting the terrain with the sky as well
  as the sun) darkens tones where the sky is hidden, with weight `w` (0-1),
  as a shadow layer of opacity `2 * w * max-opacity * (1 - openness)` over
  the tones (`applyAmbientTones()`; opaque shading uses 1 for max-opacity),
  where openness is
  `1 - mean(sin(horizon angle))` over 8 directions within about 24 pixels.
  Openness is 1 on flat ground and on planar slopes (uphill and downhill
  horizons cancel), below 1 in valleys and above 1 on ridges, so deep valleys
  darken and crests brighten.

  Until this version, `ambient=` darkened the shading before the tone curve,
  `shade = shade * (1 - w * (1 - openness))`. That treated sunlight as if
  the terrain blocked it too, and it took most of the highlights from sunlit
  slopes in valleys: highlights span only the shading from flat ground (1) to
  the brightest slope (about 1.21), so a loss of 0.1 is half their range,
  while shadows span 0 to 1. Physically, a hidden part of the sky takes the
  same amount of light from a slope however much sun the slope gets, i.e.
  `shade - w * (1 - openness)` (sky and direct light added, with directional
  contrast rescaled), but that differs little from the multiplicative form,
  since sunlit slopes are at most about 1.21 times as bright as flat ground;
  it mostly darkens shaded slopes more. Darkening the tones instead
  takes opacity from highlights and shadows alike. With the scale of 2, the
  default gives about the same coverage of dark shadows as the earlier
  version and two to three times its highlights. That left sunlit floors and
  walls of valleys looking too bright, so highlights are now reduced 1.8
  times as fast (`AMBIENT_HIGHLIGHT_FACTOR`), as if sky light were a larger
  share of the light. A highlight spans less shading per unit of opacity than
  a shadow, so a factor of 1 takes about 2.4 times less light from sunlit
  slopes than from shaded ones, and about 2.4 takes the same amount, which
  grays out sunlit valleys again. 1.6 and 2.4 were also rendered; the factor
  leaves shaded slopes and open ground unchanged. Opaque, `base-color=#aaa`;
  share of pixels at least 25 levels above the base, and 70 levels below it:

  | Scene | no ambient | earlier | tones, factor 1 | tones, factor 1.8 |
  |---|---|---|---|---|
  | Hood (3DEP 1 m) | 31% / 22% | 20% / 27% | 27% / 29% | 24% / 29% |
  | Zion (Mapterhorn) | 24% / 18% | 12% / 25% | 19% / 27% | 15% / 28% |
  | Grand Canyon (Tilezen) | 24% / 16% | 9% / 23% | 19% / 24% | 13% / 24% |
  | Denali (Mapterhorn) | 20% / 17% | 8% / 22% | 15% / 24% | 11% / 25% |

  Narrow drainages get crisper dark lines than before, a little like
  `texture=`, where the earlier version put a gray haze over whole valleys.

  Before the multiplicative form, the first version blended additively,
  `(1 - w) * shade + w * openness`, which pulls every pixel toward flat
  brightness: at `w=0.5` it halved directional contrast everywhere, cutting
  highlight coverage in the Alps (France, zoom 7) from 7.8% to 1.1% and
  fading the Massif Central. The multiplicative form keeps gentle terrain
  nearly unchanged; in the Alps highlights still fall to 2.9% (lit faces
  inside valleys see less sky) while shadows rise from 11.8% to 14.8%,
  adding depth. It costs about 0.5 s on a 2400 × 2000 grid. The default is
  0.5, chosen in manual testing for the sense of depth it adds. With
  `min-elevation=`, pixels at or below the minimum are left out, so a
  flattened sea stays transparent instead of darkening along the coast.
- `texture=o` (0-1, default 0) darkens drainages using texture shading after
  Leland Brown (2010). `T` is a fractional Laplacian of the elevations,
  positive on ridges and negative in drainages. Ridges are left alone. Where
  `T < 0` it lowers the hillshade's signed tones after the tones are
  computed, `tone -= 0.75 * o * log(1 + 2 * -T)` (`TEXTURE_DEPTH`,
  `TEXTURE_DRAINAGE_GAIN`), so `max-opacity=` lightens the
  directional hillshade without affecting the texture (`max-opacity=0`
  shows the texture alone). Tones can fall below -1: opaque shading then
  darkens the shadow color toward black, at the lightness rate of the
  ramp's shadow half (black at about -2.2 with the default colors;
  `getHillshadeColorRamp()`), and transparent shading reaches full opacity.
  `-blend` reads the darker colors as stronger shading.
  - The darkening keeps growing with the depth of a drainage. It was
    `0.75 * o * tanh(-T)`, which levels off: on `yellowstone.tif` (2040 ×
    1469) at `texture=1`, `tanh` was above 0.9 for 17% of drainage pixels
    (33% in the mountains of the west half, 61% in one crop), so the lower
    parts of mountain valleys turned into bands of one dark tone, with an
    abrupt edge. Doubling `T` under a `tanh` gave the mountains back their
    strength but saturated more; the logarithm darkens them about as much on
    average (in that crop, with the local gain below: mean 0.57, against
    0.60 for `tanh(2T)` and 0.38 for `tanh(T)`) with no plateau.
  - Until v0.8.15 the texture was composited as a shadow layer of opacity
    `a = o * tanh(-T)`, `tone -= a * (1 + min(tone, 0))`. That converges on -1 as `a`
    nears 1 and scales the hillshade's own contrast by `1 - a`, so at high
    values whole canyons flattened to the shadow color. On Canyonlands
    (8 m pixels) at `texture=1`, `lighting=soft`, `high-relief=0`, the tones
    where the texture was strong (`a > 0.8 o`) had a standard deviation of
    0.15; lowering them by the same amount gives 0.35 at the same mean
    darkness (0.75 was chosen to match it). Compositing toward black
    instead turned canyons black.
  - `texture-highlights=r` (default 0) lightens ridges with the positive half
    of `T`, as a highlight layer of up to `min(1, o * r)` opacity in
    `highlight-color=`: `tone += a * (1 - max(tone, 0))`, the mirror of the
    former shadow rule. Alps with `texture=0.5`: shadow/highlight 19.8%/2.7% at
    `r=0`, 17.7%/3.9% at 0.5, 16.3%/5.7% at 1. Over light backgrounds, most
    of the visible effect is cancelling shadow on the shaded sides of crests.
  - Earlier versions multiplied the shade value before the tone curve, so
    `max-opacity=` scaled both together. That version first brightened ridges
    too, with the full signed form; it was then changed to darken drainages
    only, and `texture-highlights=` brings back the ridge half as a separate
    control. Brown filters
  in the frequency domain (spectrum × |k|^α); we approximate that with a sum
  of differences of Gaussians at half-octave scales, weighted by σ^-α, which
  needs no FFT and reuses the nodata-aware box blur. Scales of 8 pixels and
  more are blurred on copies of the grid averaged in blocks of 2, 4, 8 ...
  pixels, leaving blurs of at least 4 pixels; the blurs of each copy are summed
  there and interpolated to the full grid once. The blocks are aligned with
  the whole grid, so tiles get the same result. On the Olympics DEM this took
  0.55 s instead of 0.92 s, and moved the field by at most 1.6% of its 98th
  percentile (0.2% on average); smaller reduced blurs strayed further (5% at
  2 pixels). Grids without invalid pixels skip the weighted blur, which took
  twice as long for the same result. `texture-detail=` is α
  (default 0.6, was 0.5); higher values favor smaller landforms. Compared with
  ambient, it carves the whole valley hierarchy. Alps (France, zoom 7), with
  default ambient (the earlier, multiplicative version): 14.8% shadow and 2.9% highlight; adding `texture=0.5`
  gives 19.8% and 2.7%; `texture=0.5 max-opacity=0.3` gives 13.9% and 1.4%;
  the texture alone (`max-opacity=0`) is 6.9% shadow.
  - Brown's scales are unbounded, so a plain ringed by mountains reads as a
    giant drainage. Uncapped, shadow on the flat Po plain rose from 3.1% to
    11.1%. Scales were first capped at 24 pixels (4.1%; a 48-pixel cap gave
    5.5%, 96 gave 8.1%), which keeps nearly all of the ridge carving.
  - A fixed cap fits a small grid but not a large one: on a 1 m DEM of
    Mount Hood (2040 × 1824), 24 pixels is a ravine, and the texture lost the
    larger valleys. The cap is now 1/16 of the grid's size, `sqrt(w * h) / 16`,
    and at least 24 pixels (`getTextureMaxScale()`): 46 pixels for the Alps
    at zoom 7, 121 for Hood. It is a fraction of the whole grid, so tiles and
    the panel's previews use the same cap. A cap of 1/8 added more valley
    hierarchy, but also broad gray washes over basins.
  - Gentle terrain got almost no texture: at `texture=1`, the median opacity
    of drainages was 0.04 in low hills against 0.42 in the Alps. A gain
    (`applyTextureGain()`) multiplies `T` by `0.25 / (m * e)`, between 1 and 8,
    where `m` is the average gradient around the pixel (a blur of the
    gradients with a radius of half the largest texture scale, leaving out a
    flattened sea) and `e` is the automatic exaggeration. Mountains get a
    gain of 1. The user's `exaggeration=` still scales `T`, since `e` is the
    automatic value.
  - The gain was first one value for the whole DEM, from its median
    gradient. A DEM of mountains and plains got the plains' gain everywhere:
    `yellowstone.tif` got 4.7, which saturated the mountains' drainages (see
    above). With the local gain, the mountains get 1 and the plains about 6.
  - Measured with `bench/texture/measure.mjs` (git-ignored) on five DEMs (the
    Alps, the Dolomites, Hood, low hills and the Canyonlands), with the
    global gain and `tanh`: mean darkening of the drainages at `texture=1`
    was 0.17-0.24 on all five.
  - Brown stretches the result by percentiles of the extent, which would
    make adjacent extents render differently. Instead the differences are
    divided by the pixel size and multiplied by the exaggeration, like a
    slope, and scaled by a fixed factor (1/8) that brings France at zoom 7 to
    about 1 at the 98th percentile. Rugged terrain at high zoom saturates
    more (the Bernese Oberland's 98th percentile is about 2.4).
  - With `min-elevation=`, the flattened sea is excluded from the blurs as
    well as from the result. Otherwise it acts as a deep basin, and coastal
    land got bright, banded halos.
  - It costs about 0.45 s on a 2400 × 2000 grid.
  - Texture is a measure of concavity, which peaks at the foot of a valley
    wall, where it meets a nearly flat floor (more so after smoothing), so
    texture drew dark bands there, darker than the floor and the wall above.
    Lower `texture-detail=` made them worse (thick, nearly black at 0.2),
    since the broad scales put the deepest values there. `texture-curve=`
    (hidden, default 0.6) raises the drainage darkening `d` to a power,
    relative to 0.3 (`d' = 0.3 * (d / 0.3)^c`), which brings the deepest
    values down toward the rest of the wall and strengthens faint drainages
    a little. Chosen with `texture-detail=0.6` by eye on the Olympic
    Mountains (55.7 m, `texture=0.91`). Shifting the zero point of the
    texture, so that slightly convex ground got a little shadow, darkened
    everything and left the bands.
- `shadows=s` (0-5, default 0) adds cast shadows (`computeCastShadows()`).
  Shadows reach `s` times the length of real shadows of the sun at
  `altitude=` (`getShadowLengthRatio()`: `s / tan(altitude)` times the
  height of the terrain), cast by the terrain at the exaggeration of
  shading, so they lengthen with a lower sun and a higher `exaggeration=`.
  `shadows=1` is real shadows (of real terrain at `exaggeration=1`), so
  that users after realism can find it; the panel's slider reaches it at a
  third of its length (the setting is `5 * position^1.46`, position 0-1),
  in tenths, and shows the setting as a multiple (`1.0×`). Lengthening shadows
  beyond the shading sun's isn't an established practice in cartography:
  manual relief shading left cast shadows out, and ray-traced relief (e.g.
  in Blender) lengthens them with a lower sun or more exaggeration.
  The first version reached `15^s` (`s` 0-1) times the height of the
  terrain, at the automatic exaggeration, whatever the altitude and
  exaggeration, which felt wrong when lowering the sun; the next, `5^s`
  times real shadows, put real shadows at the bottom of the slider. There
  is no cap on the length: a sun 10° high gives real shadows 5.7 times the
  height of the terrain, and `shadows=5` 28 times; at `altitude=0`,
  everything downwind of higher terrain is in shadow. The highest edge of the sun's disc is kept short of
  vertical for a sun near the zenith.
  - One sweep along the light's direction, a column (or row) at a time,
    carries a shadow surface and the distance to the terrain that casts it.
    The surface falls along the slope of the lowest edge of the sun's disc,
    and rises to the terrain wherever the terrain is higher. A pixel below
    the surface is in the penumbra, and in full shadow at the depth the
    highest edge of the disc would reach. The disc has a radius of 1°
    (`SHADOW_DISC_RADIUS`, about four times the real sun's), so penumbras
    widen with distance from the terrain that casts them: shadows are crisp
    near it and soften toward their ends. The lowest edge's slope is kept
    to at least a quarter of the light's (`SHADOW_MIN_LOW`), which only
    matters for a larger disc under a very low light. Where the light
    crosses a line between pixels, the previous line is interpolated.
  - Shadows are then spread sideways (`spreadShadowsAcross()`): each
    shadowed pixel spreads its shadow along a line straight across the
    light, a staircase of pixels with one per column (or row), with a tent
    whose half-width is the tangent of the disc's radius times the distance
    to the terrain that casts it, keeping the total amount of shadow. The
    staircase keeps each pixel's value, which resampling onto rotated
    lines would blur. A line's tents are added up as differences of their
    coefficients, and averages under a tent come from running sums, so the
    time doesn't depend on the size of the disc, as it did with a loop over
    each tent's pixels.
  - The disc widens across the light with longer shadows
    (`getShadowDiscWidth()`), into an oval: its half-width is 1° times
    `k^shadow-softening`, where `k` is `shadows=` times the exaggeration
    relative to the automatic one, when above 1, and the hidden
    `shadow-softening=` defaults to 0.7. A shadow is as wide as the
    terrain that casts it at its base and widens at the disc's angle, so
    with a round 1° disc, long shadows of isolated peaks became thin
    spikes, with light gaps between them (Mexico at 548 m, `shadows=5` at
    four times the automatic exaggeration, where `k` is 20). A wider disc
    widens the shadows so that they merge. The defaults, and anything
    shorter, keep the round disc.
  - The oval's height is set so that shadows fade along the light over as
    much as they spread across it at their ends: the fade ends at `1 + t`
    times their length, where `t` is the tangent of the half-width (the
    share of the distance to the terrain that a shadow spreads sideways),
    and starts at `(1 + t) * (1 - 2t)` times it (at the terrain that casts
    them when `t` is 0.5 or more), or the fade is longer if the round disc
    gives more. Under the oval, shadows fade evenly with the distance; a
    fade by the tangent of the terrain's height (as with the round disc)
    would be almost all light when it starts near the terrain. A larger
    round disc was tried first: its lowest edge was lower, so the spikes
    got longer as they got fainter. Then the height was kept at 1°, which
    left the far ends of large shadows sharp while their sides were
    blurred (Mount Hood at 5.6 m, light from the west, `k` 20). Then the
    fade ran from `1 - t` to `1 + t` times the length, which matched the
    sideways spread halfway along the fade, so the sides near the ends,
    farther from the terrain, were up to `1 + t` times blurrier than the
    ends. Matching at the ends shortens the dark part of large shadows
    (Mexico at softening 1, `t` 0.36: about 5% less shadow overall).
  - The spread first ran down the sweep's columns (or rows), at an angle
    to a diagonal light. At softening 1 (a half-width of 20° in Mexico),
    columns spread very differently from their neighbors left north-south
    streaks in the shadow field, though they were hard to see in the
    finished hillshade.
  - The first version's disc spanned ±25% of the slope of the light, so
    each penumbra was about half as long as its shadow, and its sideways
    spread was the slope of the light times the distance (four times the
    disc's), to hide thin streaks cast across flat ground by isolated peaks
    at long shadow lengths. Both scale with the length of the shadow, so
    they were invisible at coarse resolution (Mexico, 548 m) but blurred
    shadows next to the terrain casting them on detailed DEMs (the Tetons,
    3DEP 1 m at 4.9 m pixels, `shadows=0.5`). Discs of 0.5°, 1° and 2° were
    compared there; 0.5° looked hard and 2° soft. With the fixed disc, the
    longest shadows (`shadows=1`, a light about 4° high) cover most
    mountain terrain with hard shadows, and gaps between the shadows of
    peaks show as light streaks across flat ground (the Alps' lakes).
  - The sweep also carries the surface of the highest edge of the disc, with
    its own distance, and keeps the darker of the two shadows they give
    (the same for one casting terrain). The spread also gives each pixel
    the average of its neighbors under a tent, if that is darker.
    Without these, the Tetons with a low sun showed light streaks running
    downwind from outcrops whose tops just reached the shadow of a distant
    ridge, moving with the shadow length. The lowest edge's surface came
    from the distant ridge, whose wide penumbra replaced the outcrop's own
    full shadow; and pixels shadowed from far away spread their shadow
    widely into neighbors already in full shadow from the outcrop (lost
    past full shadow), while those neighbors spread nothing back.
  - The tent of that average is the average of the tents spread over the
    pixel, weighted as they are spread, and lit pixels within tents get it
    too. With each pixel's own tent, neighbors whose shadows came from
    terrain at very different distances (37 and 180 pixels away, in
    Mexico) averaged over very different spans, which under a 20° disc
    left sharp streaks along the light; the spread itself was faint there,
    lost on nearby full shadow, so the average decided each pixel's shadow.
    With the 1° disc, it changed 0.13% of pixels by more than 0.05 (the
    Tetons at `shadows=5`).
  - About 0.2-0.35 s on 8.3 million pixels (Mexico), whatever the disc.
  - Shadows take away a share of the sun's light and of the sky's tilt
    toward it, which the terrain casting the shadow also hides
    (`combineAmbientLight()`): `lit = 1 - strength * shadow`. Slopes facing
    away from the sun have little of either to lose, and terrain in shadow
    keeps the light of the sky, which `high-relief=` lowers in valleys, so
    shadows darken with it. At strength 1 the terrain in shadow is lit by an
    even sky alone.
  - The strength follows `high-relief=` (`getShadowStrength()`):
    `0.55 + 0.2 * high-relief`, from 0.55, 0.65 and 0.75 at 0, 0.5 and 1,
    chosen by eye on the Tetons with a testing slider. A single strength
    (0.8) looked too dark at low settings and too light at high ones. A
    hidden `shadow-strength=` overrides it; the panel has no slider for it,
    since a slider would always override the link.
  - Blocking only the sun's light, at strength 0.6, left terrain in shadow
    lit from the sun's side by the rest of the sun's light and the sky's
    tilt, so it didn't read as shadow. On Mexico (`azimuth=58 altitude=39
    shadows=1`, terrain above 500 m in full shadow), the standard deviation
    of tones in shadow was 0.15 at `high-relief=0`, against 0.26 in sun; it
    is now 0.05. At `high-relief=1`, 27% of it was the flat shadow color
    (see Sky light); now none is, and shadows darken with the setting (mean
    tone -0.66, -0.74 and -0.78 at 0, 0.5 and 1).
  - The first version lowered the tones evenly after texture shading
    (`tone -= 0.35 * shadow`), which kept the form of the terrain in shadow
    but added to the darkening of `high-relief=`: on the Alps (`shadows=0.5`),
    shadowed pixels pushed past full shadow went from 27% at `high-relief=0`
    to 56% at 1, mostly in valleys. Only 6% of shadowed pixels were slopes
    with little direct light. Removing 60% of the sun's light instead (the
    version above), those that reached full shadow, but not past it, were
    0%, 6% and 33% at 0, 0.5 and 1.
  - Invalid pixels cast no shadow and stop the shadows of terrain upwind. A
    sea flattened by `min-elevation=` still receives shadows.
- `aerial=k` (0-1) reduces contrast at low elevations:
  `shade = 1 + (shade - 1) * (1 - k * (1 - t))`, where `t` is elevation
  normalized between its 2nd and 98th percentiles. High mountains keep full
  contrast and lowlands fade.
- `altitude=` (existing) lower values give longer, darker shadows and fewer
  highlights.
- Sharpening is a separate command, `-sharpen`
  (`src/rasters/mapshaper-raster-sharpen.mjs`), not a stage of `-hillshade`.
  For a shadow-style hillshade it decodes the alpha back to signed tones
  (shadow opacity negative, highlight opacity positive, flat ground 0) and
  applies an unsharp mask: `tone += a * (tone - blur(tone))`, with
  `amount=a` (default 0.25) and a Gaussian of `radius=` pixels (default 3).
  `threshold=` (default 0, in opacity units) ignores smaller differences and
  reduces larger ones by it. Other images are sharpened by lightness. Because
  it runs on the finished hillshade, it sharpens texture shading too, and the
  tones it reads are rounded to 8 bits. Flat ground (a tone of exactly 0) is left alone, so a sea flattened by
  `min-elevation=` gets no halo along the coast; overshoot is clipped only by the 0-1
  range of opacity, not by the shadow and highlight caps. Unlike sharpening
  the elevations before smoothing, which leaves halos that FPS preserves as
  false grooves, this only adds tonal contrast.

The window sizes are fixed in pixels, so they cover more ground on
small-scale maps.

### Workers

Smoothing and shading take nearly all of the time, and every step of both
depends only on pixels within a fixed distance (its reach). So the grid is
split into overlapping tiles, which workers process separately: each tile's
core gets the same values as processing the whole grid, bit for bit, as long
as the margin around it covers the reach. The one exception is rare: blurs
keep running sums (in float64) that start at the tile's edge, which are exact
for elevations but not for values spanning a wide range, like the squared
gradients of combing. Those can round differently, by about one float32 step;
at level 3 on a 2346 x 2333 grid, one pixel differed. The tests of combing's
tiling allow 1e-4 m. There are up to three stages, each
a round trip to the workers, because the reach of the whole pipeline in one
stage (hundreds of pixels with `texture=` on a large grid) would mean much
more duplicated work. Margins, including 2 spare pixels:

1. Smoothing (skipped at `smoothing=0`): at levels 1 and 2, one stage
   (`smoothTerrain()`) of 40 and 53 pixels (29 of each for the dynamic
   thresholds), and more with `fps-levels=2`. Two-level smoothing works on
   2x2 blocks, so its tiles start on even rows and columns. Levels 3-7 run
   in stages of their own (`getCombStages()`), each a round trip, and pass
   intermediate grids between them:
   - level 3: FPS level 3 (63 pixels), then the combing of the detail around
     it (24 pixels);
   - levels 4-7: the structure surface (64 to 122 pixels), steepness
     (121 pixels), the sieve (45 to 126 pixels; tile cores are whole
     768-pixel blocks, see Levels 3-7), then the combing and blend (105
     to 272 pixels). Computing steepness separately avoids repeating FPS
     in the margins of the slope blur. An entirely gentle grid skips the
     sieve stage. Within each final tile, each comb runs on the bounding
     box of the core pixels that use it, plus its own margin. At level 7
     the steep comb needs only 79 pixels of margin because it already has
     the structure surface. Only the gentle comb's coarse FPS needs the
     full 272. Windows that make a structure surface start on multiples of
     the coarse grid's factor, so the coarse grid matches the whole grid's.
2. Texture (`computeTextureField()`; only with `texture=`): the reach of the
   largest texture scale, which grows with the grid (the blur of the gain's
   average gradient reaches less far). It has its own tiles,
   because the layout minimizes the largest tile: with a 120-pixel margin in
   every stage, a 2000-pixel grid would get few tiles.
3. Shading to signed tones (`shadeTerrain()`): 42 pixels (the sky view and
   the thin-highlight filter), reading the texture field from the previous
   stage.

The main thread reads the elevations, computes the two values that need the
whole grid (the elevation range of `aerial=`), and writes
the RGBA output. Cast shadows (`shadows=`) can reach across the whole grid,
so they are computed on the whole grid between the texture and shading
stages, by one worker (or the main thread without workers), and each
shading tile gets a copy of its part.

The reach of each algorithm is computed from its settings, next to it
(`getFpsReach()`, `getSkyViewReach()` and so on). Two kinds of mocha tests
check it, so a change to an algorithm that widens its reach fails a test
instead of leaving seams. One compares tiled and whole results for each
option. The other changes one pixel and checks that the result changes no
farther away than the reach, without the spare pixels. This one is stricter:
when a reach was set one pixel too short, only it failed. For shading, the
measured spread equals the computed reach; for smoothing it can fall short,
because smoothing ignores neighbors whose slopes differ too much (`high`
measured 60 pixels, against 76 computed). So a reach can't be measured
instead of computed: on other terrain, changes may spread farther.

The layout is the split into up to one tile per worker whose largest tile,
margins included, is smallest, since the slowest tile sets the running time.
Tiles beat strips: on a 3000 x 2000 grid with 16 workers, horizontal strips
duplicated 51% of the pixels and 4 x 4 tiles 18%. The shape of the tile
made no difference to the speed of the algorithms themselves.

On that grid (an 18-core Mac, 16 workers), the whole command took 0.8 s
instead of 5.9 s with the default settings of the time (which smoothed), 0.7 s instead of 4.9 s with
`smoothing=high`, and 1.0 s instead of 7.8 s with `texture=0.5`. In the GUI,
the main thread also stays responsive while workers run.

Workers load `www/hillshade-worker.js`, a separate bundle of about 140 KB
built from the pure raster modules; loading `mapshaper.js` in each worker
would add about 29 MB of memory per worker. In Node the script is found next
to `mapshaper.js`; in the browser, relative to the page. The browser can't
share memory between workers without cross-origin isolation headers, which
GitHub Pages can't send, so tiles are copied and the results transferred.
If workers can't be started (the script is missing, or mapshaper's source
modules are loaded directly), the command runs in the main thread.

`-deshadow` uses the same pool to run the whole correction of an image of at
least 250,000 pixels in one worker (`www/deshadow-worker.js`, built from
`src/mapshaper-deshadow-worker.mjs`), so that the GUI stays responsive. The
worker sends `{progress}` messages (the share of the work done) before its
result. The command prints a dot each second, and if the work looks long
after 7 seconds, some percentages as they're reached
(`src/utils/mapshaper-progress-meter.mjs`).

### The hillshade panel

The GUI's hillshade panel (`src/gui/gui-hillshade-tool.mjs`, opened from a
DEM's menus) previews `-hillshade` on the map and runs it on Apply, so the
command is what goes into the session history and the undo stack. The
settings and the command they make are in `gui-hillshade-settings.mjs`
(pure, with mocha tests); the command leaves out settings at their
defaults. The panel starts on the opaque style, so its defaults give
`-hillshade opaque`: the blend panel applies an opaque hillshade to imagery,
which leaves less need for a transparent overlay.

To follow a slider, the shading stage is split in two
(`mapshaper-hillshade-stages.mjs`). `computeShadingFields()` computes the
neighborhood work: the shade (the lights and refinements), the sky and its
tilt (`computeSkyView()`) and the texture field of `texture=`. These depend
only on the smoothed terrain and: the shade on the light (`azimuth=`,
`altitude=`, `lighting=`, `light-adjust=`), the exaggeration and
`low-relief=`; the sky on the exaggeration; the texture on
`texture-detail=` (it is computed at exaggeration 1, since it is
proportional to the exaggeration). `combineShadingFields()` then
turns them into signed tones pixel by pixel: the sky light (`high-relief=`,
and the azimuth of its tilt), `aerial=`, the tones (`max-opacity=`,
`highlights=`), the strength of texture and its exaggeration, and the 1-pixel
thin-highlight filter.
`shadeTerrain()` is the two in a row, so the command is unchanged. The
fields can be computed on the worker pool (`runShadingFieldsStage()`, a
`fields` stage, and a `texture` stage on larger tiles) and combined on the
whole grid, which gives the same result as combining in tiles. The texture's
cap comes from the size of the whole grid, and the slope of its gain from
the DEM's automatic exaggeration, so a preview of part of the grid gets the
same texture.

The panel reads the elevations once (`readHillshadeTerrain()`) and gets the
command's settings from its options (`getHillshadeShading()`), so it shades
exactly as the command would. It keeps the smoothed terrain for each
smoothing level and the fields with the settings they were computed for.
A setting that only recombines (colors, High relief, texture strength,
aerial) redraws at once. While a slider is dragged, only the part of the raster in view is
shaded, at full resolution, and drawn over the last full image. If that
part is larger than 1 million pixels, a box of 1 million pixels with the
shape of the view is shaded in the middle of it, with a thin frame. A light,
exaggeration or Low relief slider reshades the box (with a margin for the reach of
the shade), and the latest sky and texture fields are cropped and
reused, even if the sky was computed for another exaggeration
(before the first sky fields, the draft is lit as if open to the sky). On a
reprojected map, where a box of the raster isn't a box on the map, the
drag preview is made instead from every k-th pixel of the terrain, so
that it has about 1 million pixels. When the slider is let go of, or a button is
clicked, the missing fields are computed at full size, on workers, and the
preview is the same image that Apply makes (a browser test checks this).
Only one full-size computation runs at a time; changes in the meantime
start another when it is done. The workers stay open between computations
(`createHillshadeWorkerPool()`), rather than starting for each one, until the
panel closes or they have been idle for 5 seconds: an idle worker can keep the
garbage of its last tasks for a long time, which on a 7-megapixel DEM added
about 70 MB across the workers with each full-size computation.
On the Olympics DEM in Chromium (16 workers), a new azimuth recomputes only
the shade, in about 30 ms, and a new exaggeration the shade and the sky, in
about 0.5 s; then combining the fields and drawing take a few hundred ms on
the main thread.

The preview is drawn in place of the elevation layer (a stand-in layer from
`gui-hillshade-preview.mjs`, which `drawRasterLayer()` uses), so the
elevation layer is not changed until Apply.

Some options are left out of the panel: `light-adjust=`, `min-elevation=`
(the Sea areas row writes `sea=`, which used to be a Bathymetry row writing
`min-elevation=0`) and `band=`. `texture-detail=`, `texture-curve=`, `texture-highlights=`
and `shadow-softening=` have sliders shown with the URL flag `?hillshade-testing`, for tuning. An
opaque
hillshade's shadow and highlight colors are derived from the base color
until one is chosen (`getHillshadeShadowColor()` and
`getHillshadeHighlightColor()`); the color fields always show the colors,
as they are under the panel's light (see `base-color=`). The High relief
and Low relief sliders are `high-relief=` and `low-relief=`.

#### Blending as the hillshade is made

An opaque grayscale hillshade looks very different once it's blended, so
the panel can blend while the hillshade is adjusted. Its "Blend with" menu
lists the layers that the blend panel's menu would, in the elevation
layer's frame, apart from blend output, which has been shaded already
(`getHillshadeBlendTargets()` in `gui-blend-sources.mjs`). The blend panel,
opened on a hillshade, has the same menu and controls. With one chosen:

- The Colors section gives way to the blend panel's Shadows and Highlights
  sections, plus Output and Clip for a polygon layer, and a "Keep hillshade"
  checkbox (`gui-hillshade-blend-controls.mjs`). The hillshade is made with
  the default colors (`getBlendedHillshadeSettings()`), since the blend's
  colors take their place.
- Apply runs `-hillshade … name=hillshade -blend source=hillshade
  target=<layer> …` as one edit, so one undo step and one line of the session
  history (`getHillshadeBlendCommand()`). The hillshade's name is one no
  layer has (`getUnusedLayerName()`), and -blend removes it unless "Keep
  hillshade" is checked.
- A tinted elevation layer (one with a palette) is offered first, as "(this
  layer)": -hillshade then always uses `+`, so the layer is still there to
  blend. With "Keep elevation", -blend uses `+` too, adding the blend beside
  the tinted layer (and `-drop` removes the hillshade, which `+` keeps,
  unless "Keep hillshade" is checked); without it, the blend replaces the
  tinted layer. The preview blends the layer's own display and doesn't hide
  it, as it hides another target's source.
- The map shows the target blended with the hillshade, in place of both the
  hillshade preview and the elevation layer, using the blend panel's preview
  (`setRasterBlendPreview()`, `setDrawnBlendPreview()`). The target is shown
  even when it isn't otherwise visible (`layerHasBlendPreview()` in
  `layerIsInView()`).
- The blend's shading is read from each hillshade image with
  `getShadingAmounts()` and the image's derivation, as `-blend` reads the
  hillshade layer, so the full-size preview is the image Apply makes (checked
  pixel for pixel in a throwaway browser test).
- A drag of a hillshade slider shades the window as usual, and the part of
  the target in view is blended with it at full resolution, as the blend
  panel does (a box in the middle of the view if it's over 1 million
  pixels). When the hillshade's window is itself a box, the blend's is kept
  inside it (`shading.limit`), since the shading is newer only there. A drag
  of a blend slider skips the hillshade work and reblends the latest
  shading. A blend made after a release uses the latest full-size shading,
  since a draft's may cover only the window, and a draft isn't blended until
  the target has a full-size blend.
- Blending costs about 100–150 ns a pixel on one thread (98 ms for 1 million
  pixels, 360–600 ms for 4 million), so an image or window of 250,000
  pixels or more is blended in rows across up to 6 workers
  (`www/blend-worker.js`, `runBlendPixelTask()`), both in a drag and on
  release. One window is blended at a time; the map keeps the last one until
  the next is done, and then starts one with the latest settings. The blend
  panel works the same way. In Chromium with a 1-million-pixel window, a
  drag of a blend slider takes about 17 ms of the main thread per step
  (110 ms when blending in the main thread), and a drag of a hillshade
  slider about 85 ms (190 ms), most of it shading the hillshade's window.

The panel opens with the settings of the last Apply on the elevation layer
(hillshade settings, blend target and blend settings), so a blend can be
adjusted by undoing it and opening the panel again.

#### Saved styles

A bookmark button in the panel's title bar opens a menu of saved styles, so
that settings being worked on can be kept while the panel is closed (to blur
the elevations, fetch a larger area, or edit the layer being blended with) and
used again later. A style is the hillshade settings and the blend settings,
without the blend target or output, which depend on the layers. Saving takes
one click, with no prompt for a name: "Save current settings" adds "Style 1",
"Style 2", and so on, numbered after the highest number in use, and saving
settings that are already saved moves that style to the top instead of adding
a copy. The menu stays open with the new style's name selected in a text field
in its row, so typing a name and pressing Enter names it, and anything else
(Escape, or a click elsewhere) keeps the numbered name. A pencil, shown on the
row under the pointer, opens the same field to rename an older style. Names
are unique: a name another style has gets a red border, Enter leaves it to be
fixed, and a click elsewhere keeps the old name. Clicking a style sets the
panel's settings (the blend target, output and checkboxes stay as they are);
each style has a delete button, which deletes it without asking and leaves
the menu open.

When the panel is closed without Apply after its settings changed, the
settings are kept as "Last unapplied settings" at the top of the menu, replacing
the last ones. The panel itself still opens with the settings of the last
Apply. The row's pencil saves them as a style: its field starts with the next
numbered name (or the name of a style that already has these settings, which
then moves to the top under the typed name), and a name saves them in place of
the row. Escape, or a click elsewhere without changing the name, leaves them
unsaved, since the pencil may have been clicked by mistake; Enter saves them
under the name in the field.

Styles belong to the session, not the browser: they are kept in memory and
saved in snapshots (`gui.saved_settings`, `{hillshade: [{name, created,
settings}]}`), including the snapshots kept for recovering a session. The last
unapplied settings are kept in memory only, until the page is closed. Opening
a snapshot, whether it starts the session or is added to one, merges its
styles into the session's: styles whose settings are already saved are
skipped, and one whose name is taken gets the next free number. Since a session can come from anywhere and the settings
end up in commands, `readSavedHillshadeSettings()` and
`readSavedBlendSettings()` check each setting when a style is applied: numbers
are clamped to the slider's range, choices must be one of the menu's, colors
must be `#rrggbb`, and anything else gets the default.

The same menu, working the same way, saves the color palettes panel's palettes
(see `raster-palette-design.md`) and the styles of the label panel and the
layer style panel (see "Saved styles are a bookmark menu in the title bar" in
`label-tool-design.md`). `gui-saved-settings.mjs` has the pure list helpers
(naming, renaming, duplicates, merging, validation), the kinds of saved settings,
and `readSavedStyleValues()`, which checks the label and layer styles.
`gui-saved-settings-store.mjs` keeps the lists in memory, and
`gui-saved-settings-menu.mjs` is the title-bar menu, which takes functions that
get and set the panel's settings. A new kind needs an entry in
`SAVED_SETTINGS_KINDS`, a reader that checks its settings, and the menu. The
kind can be a function, for a panel whose kind depends on its layer (the layer
style panel's `polygon` or `line`). Save current settings does nothing when
`getSettings()` gives null (a palette with no classes), and `show()` hides the
bookmark for layers that a panel doesn't save settings for. A panel with an
`o.disabled()` test calls `update()` when it refreshes its controls, which
disables the bookmark and closes the menu when the panel has nothing to style,
or when the kind has changed.

## -smooth-terrain

```
-smooth-terrain [level] [options]
```

Replaces the target elevation raster with a float32 copy smoothed the way
`-hillshade smoothing=` smooths it (`src/commands/mapshaper-smooth-terrain.mjs`),
so that contours and tints can use the same generalized terrain as the
hillshade. `-smooth-terrain N` followed by `-hillshade` gives the same image,
byte for byte, as `-hillshade smoothing=N`. Smoothing used to happen only inside
`-hillshade`, whose output is an image; a separate command was simpler than a
`-hillshade` option that would also replace the elevation layer.

The output raster's derivation records the settings (`terrain_smoothing`, in
the form `verbose` prints them; levels 4-7, which take no options, record
only the level). Smoothing measures slopes with the automatic vertical
exaggeration (see Generalization) and divides it back out, so the output is in
the input's elevation units. Values below `min-elevation=` and invalid pixels
are copied unchanged. Other bands are copied as they are.

### Options

- `level=` (or the first argument) 1-7, default 1: the presets listed under
  `-hillshade`. 0 is an error, since the command has nothing else to do.
  The FPS options below apply to levels 1-3 (at level 3, to the FPS that its
  texture starts from); at levels 4-7 they are an error.
- `min-elevation=` as in `-hillshade`, in the raster's elevation units.
- `fps-passes=` (1-20) overrides the level's number of FPS passes.
- `fps-levels=` 1 (single-level FPS, the default) or 2 (two-level smoothing;
  see Generalization). With 2, `fps-passes=`, `fps-threshold=` and
  `fps-radius=` apply to the downsampled level; the full-resolution pass that
  follows always uses 1 pass, 20° and radius 4.
- `fps-threshold=` (above 0 and below 90), `fps-radius=`, `maximum-change=`
  (experimental) FPS settings, described under Generalization. They refine
  the level's preset.
- `fps-pre-blur=` (0-20 pixels) overrides the radius of the blur before FPS
  (2.5 at level 3, 0 otherwise).
- `fps-min-threshold=` (default 1), `fps-slope-factor=` (default from the
  level; 1 otherwise), `fps-slope-radius=` and, for two-level smoothing,
  `fps-blend=` control dynamic smoothing; see Dynamic smoothing under
  Generalization. `fps-min-threshold=` equal to `fps-threshold=` gives a fixed
  threshold, and is how the settings record one.
- `band=`, `verbose`, `workers=` (hidden; 0 runs in the main thread), `name=`,
  `target=`, `+`.

The FPS options are hidden from the help, as they were in `-hillshade`.
Smoothing runs in tiles on the worker pool, like the smoothing stage of
`-hillshade` (see Workers).

## Implementation layout

- `src/fetch/mapshaper-tile-math.mjs` — tile coordinates, ground resolution,
  zoom selection, circular longitude ranges (pure).
- `src/fetch/mapshaper-elevation-decoding.mjs` — elevation encodings (pure).
- `src/fetch/mapshaper-fetch-sources.mjs` — presets.
- `src/fetch/mapshaper-tile-fetch.mjs` — fetching, image decoding, mosaicking.
- `src/fetch/mapshaper-webp-decoder.mjs` — lossless WebP decoding for Node.
- `src/commands/mapshaper-fetch.mjs` — the command: extent, reprojection,
  dataset creation.
- `src/rasters/mapshaper-hillshade.mjs` — shading and lighting refinements
  (pure).
- `src/rasters/mapshaper-terrain-smoothing.mjs` — feature-preserving
  smoothing (pure).
- `src/rasters/mapshaper-terrain-combing.mjs` — combing and its structure
  surface (pure).
- `src/rasters/mapshaper-terrain-generalize.mjs` — the texture of level 3
  and the sieve of levels 4-7 (pure).
- `src/rasters/mapshaper-terrain-smoothing-options.mjs` — the smoothing
  levels, the FPS options and the settings they record.
- `src/rasters/mapshaper-box-blur.mjs` — the blurs used by all of these
  (pure, no imports).
- `src/rasters/mapshaper-hillshade-stages.mjs` — the smoothing and shading
  stages and their reach (pure; what workers run).
- `src/rasters/mapshaper-raster-tiles.mjs` — tile layouts, copying tiles out
  and their cores back (pure).
- `src/rasters/mapshaper-hillshade-runner.mjs` — runs the stages in this
  thread or in workers.
- `src/utils/mapshaper-worker-pool.mjs`, `mapshaper-worker-messages.mjs` —
  starting Node and browser workers, and the messages they exchange.
- `src/mapshaper-hillshade-worker.mjs` — entry point of
  `www/hillshade-worker.js`.
- `src/commands/mapshaper-hillshade.mjs` — the command.
- `src/gui/gui-hillshade-tool.mjs`, `gui-hillshade-settings.mjs`,
  `gui-hillshade-preview.mjs`, `gui-hillshade-blend-controls.mjs` — the GUI's
  hillshade panel.
- `src/gui/gui-saved-settings.mjs`, `gui-saved-settings-store.mjs`,
  `gui-saved-settings-menu.mjs` — saved styles (see Saved styles).

## Testing

Mocha tests never touch the network:

- Tile math, zoom selection and longitude ranges as pure functions.
- Elevation decoding against known values.
- Hillshade on synthetic surfaces: flat ground is transparent in the shadow
  style; a slope facing the light is lit and one facing away is shaded;
  nodata becomes transparent; generalization reduces noise but keeps a ridge.
- Smoothing levels 3-7 on synthetic terrain
  (`test/terrain-generalize-test.mjs`, `test/terrain-combing-test.mjs`):
  finite output and unchanged nodata; the sieve equals plain combing on
  gentle terrain, removes a bump from a steep slope but keeps a large hill,
  and leaves no lip around a mesa; tiled and staged results match the whole
  grid's.
- `-fetch` with a stubbed `globalThis.fetch` that serves generated Terrarium
  PNG tiles, checking the extent, coordinate system, decoded elevations and
  the tile cap.
- `-hillshade` and `-hillshade +` through `applyCommands`.

## Later phases

1. COG adapter (OpenTopography SRTM, any public COG), using windowed and
   overview reads through `geotiff`.
2. USGS 3DEP ImageServer adapter for high-resolution US data.
3. Offer area-averaging resampling in `-proj` (`resampling=average`); it is
   already in `projectRasterGridForward()`, used by `-fetch`.
4. A GUI "Add terrain" action that issues `-fetch` and `-hillshade`, and an
   offer to re-fetch when the frame changes.
5. A disk cache for tiles in the CLI.
6. A public-domain-only tile pyramid (ETOPO 2022 / GMTED2010 at low zooms,
   NASADEM / SRTM above), possibly with per-pixel min/max bands so
   generalization can preserve peaks and narrow canyons.
