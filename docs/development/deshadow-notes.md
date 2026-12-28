# -deshadow notes

## How it works

Code: `src/rasters/mapshaper-deshadow.mjs`

### Light model

The linear value of a band is `A * (S * I + D)`: A is the ground's albedo, S is direct sunlight,
D is light from the sky, and I is the cosine of the sun's angle to the ground, from the DEM (0
in shadow). To get the value of flat ground, a pixel is multiplied by
`(sin(altitude) + c) / (I + c)`, where `c = D / S`. This is known as C-correction. Shadows are
the case where I is 0.

### The sun's position

Each possible position gets the sum of two scores:

- **Shading** (`scoreSun()`): how well I matches the image's brightness. This is measured in
  tiles, because across a whole image, albedo changes with the terrain (e.g. from forested
  valleys to snowy peaks). Nearly flat tiles are left out.
- **Shadow edges** (`scoreShadowEdges()`): how often the image is darker just inside the edge of
  a shadow than just outside it.

Shading alone can favor the wrong sun if the ground cover varies with the slopes. If the sun is
high, its shadows are too small to affect the shading score, but their edges still count.

If the date of the image is known, only positions on the sun's path are tried.

If the fit is weak, it is still used if the shadows are clearly visible. They are compared with
the shadows of suns in three other directions, because dark ground on steep slopes can look like
shadow. Composites of images from many times fail this test.

### Mosaics

Parts of a mosaic can have different suns. All positions are scored in every tile, so the best
sun of any group of tiles can be found without fitting it again. Candidate suns come from
blocks, columns and rows of tiles. Each tile gets the sun that fits it and its neighbors best,
and the suns are fitted again to their tiles, until few tiles change.

Then each area has to show that its sun is better than the suns of its neighbors
(`getAreaSupport()`). For shadow edges, only the edges that one sun casts and the other doesn't
are counted. If all edges are counted, a sun that was fitted to an area always looks better
there, even if the whole image has one sun.

### Fitting c

c is measured from the ratio of sunlit to shadowed ground, or, if there are no large shadows,
from how brightness changes with slope. It is fitted for each band, and for each class of ground
by color. Forest has a larger c than rock or snow, because trees shade each other even in
sunlight.

**Lighting response.** In coarse images, slopes facing away from the sun can be darker than the
DEM predicts, because each pixel contains small shadows that the DEM doesn't show. I is raised to
a power to match (`fitShadingResponse()`).

### Small shadows

The DEM doesn't cast the shadows of features near its cell size, such as ledges. Dark pixels in
the shadows of a slightly lower sun are added to the mask. Brightness is used instead of color,
because small shadows can get more light from the ground around them than from the sky. Large
dark areas are left out, as they are usually dark ground.

These shadows are given the brightness and color of the sunlit ground next to them. With the
gains of large shadows, the bluer ones came out grayish.

`despeckle` also adds small dark areas that no slightly lower sun would shade. Trees, buildings
and water are just as dark, so areas are left out if they are on gentle terrain, are green or on
green ground, or have colors less like shadow than the other small shadows.

### Shadows found by color

Some shadows don't match the DEM's at all, e.g. in a part of the image with a lower sun. The
brightness and color ratios of known shadows and of ground that is always sunlit are each
modeled as a mixture of Gaussians. Areas that look more like shadow are added if a single
plausible sun explains them. One pixel's color is weak evidence, so whole areas are tested.

Nothing is added if there is too little ground that is always sunlit. In steep terrain, those
samples can be missing some kinds of ground (e.g. forest on slopes facing away from the sun),
which would then look like shadow.

Shadows on snow are light, so they are found separately, with a wider range of colors.

## Follow-ups

### Place mosaic seams more precisely

The regions of a mosaic (see `fitRegionSuns()`) are labeled per fit tile, and
`getCellLighting()` blends the suns of neighboring tiles bilinearly between
tile centers. Pixels within about a tile of a seam (roughly 1/15 of the
scene's width) are lit by a mix of suns. In the detail3 frame of
`__terrain/canyonlands2.msx`, a USGS mosaic whose west side was imaged in the
afternoon (sun near 236°/37°) and the rest in the morning (near 130°/40°), the
parts of the image next to the seam keep sun errors of 10–20°.

Ideas:
- Refine the labels near a seam at the cell level, by which neighboring
  sun's cast shadows agree better with the image's shadows. The shadows
  found by their colors (as in `addSignatureShadows()`) mark the shadows on
  both sides of a seam well, and leave out dark ground such as water.
- Seams between source images are usually sharp, nearly straight lines, so a
  hard boundary between regions may work better than blending across a tile.

### Bright rims along the edges of large relit shadows

Once large shadows are relit (e.g. the west side of detail3 with its own sun),
thin bright orange lines are left along the edges of some of them, about where
the shadow met the sunlit cliff. They may come from the edges of the shadow
mask in relighting (`relightShadows()`, `writeRelitSamples()`,
`EDGE_BLUR_RADIUS`), or from the sunlit pixels at a shadow's edge being
brightened as if they were in shadow.
