---
title: Shaded relief
description: A step-by-step guide to making shaded relief maps in Mapshaper's web app.
---

# Shaded relief

![Aerial imagery of a river canyon in Canyonlands, Utah, blended with a hillshade](/docs/images/shaded-relief-intro.jpg)

Mapshaper has a set of new tools for making shaded relief maps:

- the `-fetch` command downloads elevation data and imagery
- the `-deshadow` command removes shadows from aerial imagery
- the **hillshade** UI panel and `-hillshade` command turn an elevation raster into a hillshade
- the **adjust colors** panel and `-tone` command modify the colors and contrast of images
- the **blend** panel and `-blend` command combine a hillshade with imagery and other layers
- the **color palette** panel and `-classify` command create hypsometric tints
- the `-resample`, `-blur` and `-smooth-terrain` commands change the resolution and level of detail of elevation data
- the `-sharpen` command applies an unsharp mask to a hillshade or blended image.

Panels are opened from a layer's options menu in the layers panel, and commands are typed in the console.

## First step: put elevation data into a map frame

In Mapshaper, a **map frame** is a rectangle that defines the geographical extent of a map, its projection and its output size.

### Option one: draw a frame and download a DEM to fit it

1. Turn on a basemap (**Display &rarr; Basemaps**) to draw over, and zoom to your area of interest.

2. Choose **rectangles** from the **Draw** menu in the layers panel. Click one corner of the area you want to map, then click the opposite corner. Drag the handles to adjust the rectangle.

   ![A rectangle with drag handles drawn over a basemap of the Island in the Sky district of Canyonlands, Utah](/docs/images/shaded-relief-draw-frame.jpg)

3. Reproject the rectangle to the projection you want for the finished map by typing a `proj` command in the console; for example, `proj merc` (Mercator, generally appropriate for small areas) or `proj lcc` (Lambert Conformal Conic, with parameters chosen to suit the extent of the rectangle). See [Map projections](/docs/guides/projections.html.md).

4. Click **+ New frame** in the layers panel, enter an output width and click **Fit visible layers**.

   ![The New map frame dialog, with fields for the frame name, output width, aspect ratio and margin, and buttons for fitting the frame to the visible layers or drawing it on the map](/docs/images/shaded-relief-frame-dialog.jpg)

5. Download elevation data for the frame:

   ```bash
   -fetch mapterhorn
   ```

   When `-fetch` is run, it downloads data for the area covered by the map frame and reprojects it to the frame's projection. The result should look something like this:

   ![A fetched elevation raster of a river canyon, drawn in grayscale inside a map frame](/docs/images/shaded-relief-fetch-dem.jpg)

**Choosing an elevation source.** Run `-fetch sources` to see the full list. Many sources require attribution, and `-fetch` prints the credit to use.

| Source | Coverage | Resolution | Notes |
| --- | --- | --- | --- |
| `mapterhorn` | World | 30 m, finer where national lidar is available | Requires attribution. |
| `tilezen` | World | about 10 m in the U.S., 30-90 m elsewhere | Mostly public domain. |
| `copernicus` | World | 30 m | Requires attribution. |
| `3dep` | United States | 10 m | Public domain. |
| `3dep-1m` | United States | 1 m where there is lidar, 10 m or coarser elsewhere | Public domain. |

### Option two: import your own DEM

1. Import a GeoTIFF containing elevation data.

2. If the DEM isn't in the projection you want for the map (for example, it uses lat-long coordinates or a different projected coordinate system), reproject it in one of two ways:

   - If you already have a frame in the projection you want (made as in [option one](#option-one-draw-a-frame-and-download-a-dem-to-fit-it)), drag the DEM into the frame in the layers panel. Mapshaper offers to reproject the DEM to match the frame; click **Yes**, then skip to step 4.
   - Otherwise, type a `proj` command in the console, for example `proj merc` or `proj lcc`.

3. Click **+ New frame** and choose **Fit visible layers** to create a frame around the DEM.

4. Match the DEM's resolution to the frame's output size. With the DEM layer selected, run [`-resample`](/docs/reference.html.md#-resample) in the console:

   ```bash
   -resample 2x crop
   ```

   `2x` sets two raster pixels per pixel of the frame, the resolution that `-fetch` uses by default. `1x` matches the frame's pixels, and a value like `300dpi` sets a resolution for print. `crop` discards the part of the DEM outside the frame, apart from a small margin (10 pixels by default, settable with `bleed=`).


## Next, use the hillshade panel to create a hillshade

Open the hillshade panel by selecting **hillshade** from the options menu of your elevation layer. There are two ways to use the panel:

- to make a standalone hillshade layer, which can be used by itself as a base layer for a map or blended later, or
- to make a hillshade and blend it at the same time, so you can see the final image while you adjust the hillshade's settings.

This guide shows hillshade creation and blending as separate steps first.

![The hillshade panel, with Light, Colors, Terrain and Effects controls, beside a grayscale preview of a hillshade of a winding river canyon](/docs/images/shaded-relief-hillshade-panel.jpg)

Note: the hillshade panel makes opaque hillshades. To make a transparent hillshade, with translucent shadows and highlights, you'll have to use the [`-hillshade`](/docs/reference.html.md#-hillshade) console command without the `opaque` flag.


#### Blend with

The **Blend with** menu is set to **None** by default, which makes a plain hillshade. Choose a layer containing imagery, a hypsometric tint or styled polygons to combine hillshade creation and blending in one step. See [create a hillshade and blend it at the same time](#create-a-hillshade-and-blend-it-at-the-same-time).

#### Light

- **Azimuth** is the direction of the main light source, in degrees clockwise from north. The default of 315° (northwest) lights the map from the upper left, which is the usual convention.
- **Altitude** is the angle of the light above the horizon (default 45°, a common convention).
- **Lighting** sets the fill light. **Hard** uses the main light alone, **Balanced** (the default) adds fainter fill lights around it, and **Soft** adds still more.

#### Colors

The hillshade's tones run from a **Shadow** color through a **Base** color, which is the color of flat ground, to a **Highlight** color. By default, the shadow and highlight colors are *auto*: a darker shade and a lighter tint of the base color. To combine the hillshade with imagery or a tinted raster, use the **blend** panel (see [blend the hillshade with the image](#step-two-blend-the-hillshade-with-the-image)).

**Making a colored hillshade.** You can use a hillshade with custom shadow, base and highlight colors as a simple background layer for a map. Picking a cool shadow color and a warm highlight color gives the shading a hand-painted look, especially when smoothing is added.

![The same terrain in the Dolomites in three diagonal bands: a hillshade with teal shadows and pale yellow highlights in the upper left, a pale tan hillshade in the middle, and a hillshade with purple shadows and pale yellow highlights in the lower right](/docs/images/shaded-relief-colored-hillshade.jpg)

#### Terrain

- **Smoothing** (Off, 1-7) removes noisy detail while retaining major landforms. Smoothing changes only the hillshade; to smooth elevations for other uses, like contours or tints, use the [`-smooth-terrain`](/docs/reference.html.md#-smooth-terrain) or [`-blur`](/docs/reference.html.md#-blur) console command. The figure below shows smoothing levels 5, 6 and 7, compared with no smoothing, on a scene from Olympic National Park.
- **Exaggeration** adjusts the vertical scale of the terrain. The slider is centered on an automatic value based on the scale of the map (small-scale maps get more exaggeration).

![A hillshade of a scene in Olympic National Park, Washington, in four quarters: no smoothing in the upper left, and smoothing levels 5, 6 and 7 in the upper right, lower left and lower right; higher levels have less fine detail, while the main ridges and valleys stay sharp](/docs/images/shaded-relief-smoothing-compare.jpg)

#### Effects

- **High relief** darkens valleys, canyons and other places with a restricted view of the sky, adding depth to the image.
- **Low relief** controls the prominence of subtle terrain relative to major landforms.
- **Texture** adds [*texture shading*](https://www.textureshading.com/Home.html), which emphasizes the pattern of ridges and valleys in uneven terrain.
- **Shadows** adds cast shadows. The slider sets their length as a multiple of the length of real shadows, which lengthen as **Altitude** decreases and **Exaggeration** increases.
- **Aerial** reduces contrast at low elevations, so that lowlands fade and high mountains stand out.

## Blend a hillshade with imagery

### Step one: prepare the imagery

#### Fetch imagery

With the map frame in place (see [put elevation data into a map frame](#step-one-put-elevation-data-into-a-map-frame)), run `-fetch` with the name of an imagery source, or import your own imagery.

```bash
-fetch naip
```

Built-in imagery sources:

| Source | Coverage | Resolution | Notes |
| --- | --- | --- | --- |
| `naip` | Conterminous U.S. | 0.3-1 m | Aerial photos. Use `year=` to choose a year; the default is the newest for each state. Public domain. |
| `usgs` | U.S. (world at small scales) | about 1 m | Faster than `naip`, mostly NAIP from 2017-2021. Public domain. |
| `sentinel2` | World | 10 m | Satellite image made from the least cloudy scenes of the summer of `year=` (the whole year in the tropics). The default is last year. Requires attribution. |
| `landsat` | World | 30 m | Satellite image made from the least cloudy scenes of the summer of `year=` (the whole year in the tropics), 1982 and later. The default is last year. 2012 has no usable scenes. Public domain. |
| `eox` | World | 10 m | Cloudless mosaic of Sentinel-2 images. Editions from 2018 on are licensed for non-commercial use only (CC BY-NC-SA 4.0). |
| `bluemarble` | World | 500 m | A smooth, cloud-free image for world and continental maps. |

#### Remove shadows from aerial imagery

Some imagery sources — particularly aerial photo composites like `naip` and `usgs` — contain shadows cast by the terrain. These clash with a hillshade, since the natural sun angle rarely matches the illumination direction used for hillshading. The experimental [`-deshadow`](/docs/reference.html.md#-deshadow) command uses a DEM to find shadowed areas and dark slopes, and relights them to a consistent brightness. With the imagery layer selected, run it with the name of a DEM layer.

```bash
-deshadow dem=mapterhorn
```

It also brightens small dark spots that are too fine for the DEM to account for, such as the shadows of ledges on bare rock. Add `no-despeckle` to brighten only the shadows that the DEM predicts.

![Aerial imagery of a river canyon, with the original image in the upper left and the image after -deshadow in the lower right, divided by a diagonal line](/docs/images/shaded-relief-deshadow-compare.jpg)

Composites of images taken at different times of day (like `naip` and `usgs`) combine regions with different sun angles. Mapshaper tries to detect these regions and correct each for its own sun angle, but detection isn't fully reliable. Results are also less reliable on images without distinct shadows.

#### Adjust the colors of the imagery

Most imagery benefits from color adjustment before blending. Select the imagery layer and choose **adjust colors** from its options menu to open the **Color & tone** panel.

### Step two: blend the hillshade with the image

![A river canyon in three diagonal bands: a hillshade in the upper left, the blend of the hillshade with aerial imagery in the middle, and the aerial imagery alone in the lower right](/docs/images/shaded-relief-blend-result.jpg)

To open the blending panel, select **blend** from the hillshade layer's options menu, and choose the imagery layer under **Blend with**. The menu item appears when there's a layer to blend with in the same map frame. The blending panel controls how the hillshade's shadows and highlights are combined with the image.

![The Blend hillshade panel, with Strength, Chroma and Color settings for shadows and highlights, beside a preview of aerial imagery of rugged mountains with snowfields and lakes blended with a hillshade](/docs/images/shaded-relief-blend-panel.jpg)

The **Shadows** and **Highlights** sections of the panel each have three settings. **Strength** sets the intensity of the shading. **Chroma** controls how the shading affects the image's colors. At 0, it works like an overlay of translucent black shadows and white highlights, which dulls shadowed areas and makes highlights look hazy; at 1, it works like a luminosity blend mode, changing lightness but keeping the image's color saturation. **Color** tints the shading wherever chroma is below 1.

## Blend a hillshade with hypsometric tints

A **hypsometric tint** uses a color ramp to vary color by elevation. The example below colors lowlands green, highlands tan and the highest peaks white, like a relief map in an atlas.

![A map of northern Scotland, with hypsometric tints blended with a hillshade](/docs/images/shaded-relief-tint-scotland.jpg)

First, make a hillshade (see [create a hillshade from the elevation layer](#step-two-create-a-hillshade-from-the-elevation-layer)), then choose **color palette** from the DEM's options menu and pick a hypsometric color ramp from the **Elevation** tab. To fit the colors to the terrain of your map, click **Customize** to open the **Elevations and colors** dialog, where you can move, add, remove and recolor the color stops.

![The Elevations and colors dialog, with a histogram of elevations, a column of color stops with editable break values and the share of land pixels in each band, beside a mountain range tinted from tan valleys to white peaks](/docs/images/shaded-relief-elevation-breaks.jpg)

Finish by blending the tinted elevation layer with a hillshade, as in [blend the hillshade with the image](#step-two-blend-the-hillshade-with-the-image).

## Blend a hillshade with polygons

A hillshade can also be blended with a layer of colored polygons.

![A geologic map of the Olympic Peninsula, Washington, with colored map units blended with a hillshade](/docs/images/shaded-relief-polygons.jpg)

Start with a hillshade and a polygon layer in the same map frame (see [create a hillshade from the elevation layer](#step-two-create-a-hillshade-from-the-elevation-layer)). The polygons need colors of their own, which you can give them with the **style/edit polygons** panel. Select the hillshade layer, choose **blend** from its options menu, choose the polygon layer under **Blend with**, and adjust the settings as in [blend the hillshade with the image](#step-two-blend-the-hillshade-with-the-image). For polygon layers the panel has two more settings:

- **Output** sets what the blend makes. **Image** (the default) replaces the polygons with a blended image. **Overlay** keeps the polygons as vector shapes and replaces the hillshade with a transparent layer that gives the blended appearance when it is overlaid on the polygons.
- **Clip to polygons** removes the portion of the hillshade outside the polygons.

## Create a hillshade and blend it at the same time

The hillshade panel has a new **Blend with** layer selector, which gives you an expanded hillshade panel for creating a hillshade and adjusting the blend settings at the same time, while previewing the blended image. The image below shows relief applied to a hypsometric tint. The expanded panel works with imagery and styled polygons too.

![The hillshade panel with the Blend with menu, beside a hypsometric-tinted map of Mexico blended with a hillshade that has long cast shadows](/docs/images/shaded-relief-hillshade-blend.jpg)



## See also

- [`-fetch`](/docs/reference.html.md#-fetch), [`-hillshade`](/docs/reference.html.md#-hillshade), [`-blend`](/docs/reference.html.md#-blend), [`-tone`](/docs/reference.html.md#-tone), [`-deshadow`](/docs/reference.html.md#-deshadow), [`-resample`](/docs/reference.html.md#-resample), [`-blur`](/docs/reference.html.md#-blur), [`-sharpen`](/docs/reference.html.md#-sharpen), [`-smooth-terrain`](/docs/reference.html.md#-smooth-terrain) and [`-classify`](/docs/reference.html.md#-classify) in the command reference
- [Canyon relief](/docs/examples/canyon.html.md), a shorter worked example
- [Map projections](/docs/guides/projections.html.md)
