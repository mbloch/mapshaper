---
title: Canyon
description: Shaded relief of a canyon in Canyonlands National Park, Utah
image: canyon6.jpg
---

# Canyon relief

Difficulty: easy

![Finished image](/docs/examples/data/canyon6.jpg)

### Steps

1. Create a map frame: draw a rectangle over one of the built-in basemaps, project it (`-proj merc`) and click **+ New frame**.

![A rectangle drawn over the basemap](/docs/images/canyon0.jpg)

2. Load a DEM into the frame: `-fetch 3dep-1m`. The DEM is needed both for creating the hillshade and possibly also for removing shadows from the imagery.

![Elevation data](/docs/images/canyon1.jpg)

3. Load imagery into the frame: `-fetch naip`

![Aerial imagery](/docs/images/canyon2.jpg)

4. If the imagery contains large cast shadows, remove them: `-deshadow dem=3dep-1m`

![Imagery with shadows removed](/docs/images/canyon3.jpg)

5. Adjust the colors of the imagery with the **adjust colors** panel.

![Imagery with adjusted colors](/docs/images/canyon4.jpg)

6. Make a hillshade with the **hillshade** panel.

![Hillshade](/docs/images/canyon5.jpg)

7. Blend the hillshade with the imagery: choose **blend** from the hillshade layer's menu, and the layer containing the imagery from the panel that pops up.

![Imagery blended with the hillshade](/docs/examples/data/canyon6.jpg)

Another style of shaded relief, made with a lower sun angle and cast shadows:

![Another style of shaded relief](/docs/images/canyon7.jpg)

For details on each step, see the [Shaded relief](/docs/guides/shaded-relief.html.md) guide.
