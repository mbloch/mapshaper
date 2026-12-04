---
title: Canyon
description: Shaded relief of a canyon in Canyonlands National Park, Utah
image: canyon6.jpg
---

# Canyon relief

Difficulty: easy

![Finished image](/docs/examples/data/canyon6.jpg)

### Steps

1. Draw a rectangle over the basemap, project it (`-proj merc`) and click **+ New frame**.

![A rectangle drawn over the basemap](/docs/images/canyon0.jpg)

2. Load a DEM: `-fetch 3dep-1m`. The DEM is needed both for removing shadows from the imagery and for creating the hillshade.

![Elevation data](/docs/images/canyon1.jpg)

3. Load imagery: `-fetch naip`

![Aerial imagery](/docs/images/canyon2.jpg)

4. Remove shadows from the imagery: `-deshadow dem=3dep-1m`

![Imagery with shadows removed](/docs/images/canyon3.jpg)

5. Adjust the colors of the imagery with the **adjust colors** panel.

![Imagery with adjusted colors](/docs/images/canyon4.jpg)

6. Make a hillshade with the **hillshade** panel.

![Hillshade](/docs/images/canyon5.jpg)

7. Blend the hillshade with the imagery: choose **blend** from the hillshade layer's menu, and the imagery under **Blend with**. You can also create the hillshade and blend it in one step: choose the imagery under **Blend with** in the **hillshade** panel, and the map shows the blended result as you adjust the hillshade settings.

![Imagery blended with the hillshade](/docs/examples/data/canyon6.jpg)

Another style of shaded relief, made with a lower sun angle and cast shadows:

![Another style of shaded relief](/docs/images/canyon7.jpg)

For details on each step, see the [Shaded relief](/docs/guides/shaded-relief.html.md) guide.
