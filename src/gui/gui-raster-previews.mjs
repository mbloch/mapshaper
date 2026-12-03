import { internal } from './gui-core';
import { releaseRasterViewportPreview } from './gui-raster-viewport-preview';
import { releaseRasterReprojectedPreview } from './gui-raster-reprojected-preview';

// The images the map draws a raster layer from: its whole-raster preview (see
// createRasterPreview()), with the canvas made from it, and the sharper or
// reprojected images of the part in view. The map releases them for layers in
// other frames than the one shown (see releaseRasterLayerPreviews()), which in
// a session with many frames would otherwise take more memory than the
// rasters, and the preview is made again when the layer is drawn.

// A raster's whole-raster preview, made if it is missing, or null if the
// raster has no samples to make it from
export function getRasterPreview(raster) {
  var preview = internal.getRasterPreview(raster);
  var grid = preview ? null : internal.getRasterGrid(raster);
  if (preview) return preview;
  if (!grid || !grid.samples) return null;
  raster.view = raster.view || {};
  raster.view.preview = internal.createRasterPreview(raster, raster.view.previewOpts || {});
  return raster.view.preview;
}

export function releaseRasterLayerPreviews(lyr) {
  var view = lyr.raster && lyr.raster.view;
  if (view) delete view.preview;
  releaseRasterViewportPreview(lyr);
  releaseRasterReprojectedPreview(lyr);
}
