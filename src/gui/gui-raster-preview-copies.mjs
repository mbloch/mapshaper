import { cropRasterWindow, getRasterWindow } from './gui-raster-window';

// Recolored copies of raster previews, for the tone and blend panels. Settings
// change many times a second while a slider is dragged, so a panel's preview
// keeps its canvases (and their pixel buffers) from one setting to the next.
// While a slider is dragged, the map keeps the last recoloring of the whole
// preview, and recolors only the part in view with the newer settings (as
// the hillshade panel does): at full resolution, or a box of it in the middle
// of the view.
var INSET_MAX_PIXELS = 1e6;

// @state {version, exact, buffers: WeakMap, onReady}, a
//   panel's preview of a layer; version changes with the settings, and exact
//   is false while a slider is being dragged. onReady is called when a
//   recoloring by @recolorAsync is done.
// @recolor function(pixels, out, win): writes the recolored RGBA @pixels of
//   @preview to @out; @win is the window of the preview they come from (see
//   getRasterWindow()), with its size in pixels {width, height}, or null for
//   the whole preview
// @recolorAsync optional function(pixels): returns a promise of the recolored
//   pixels of the whole preview, or null to recolor them with @recolor. The
//   last recoloring stays on the map until it is done.
// Returns {canvas, width, height}: the whole preview, recolored with the
//   settings of the last time a slider was let go of
export function getRecoloredPreview(state, preview, recolor, recolorAsync) {
  var buffers = getBuffers(state, preview);
  var full = buffers.full;
  var version = state.version;
  var promise;
  if (buffers.version == version || !(state.exact || buffers.version < 0)) return full.image;
  if (buffers.pending === version) return full.image;
  promise = buffers.version >= 0 && recolorAsync ? recolorAsync(preview.pixels) : null;  if (!promise) {
    buffers.pending = null;
    recolor(preview.pixels, full.imageData.data, null);
    full.ctx.putImageData(full.imageData, 0, 0);
    buffers.version = version;
    return full.image;
  }
  buffers.pending = version;
  promise.catch(function() { return null; }).then(function(pixels) {
    if (buffers.pending !== version) return; // a newer one was started
    buffers.pending = null;
    if (pixels) {
      full.imageData.data.set(pixels);
    } else {
      recolor(preview.pixels, full.imageData.data, null);
    }
    full.ctx.putImageData(full.imageData, 0, 0);
    buffers.version = version;
    if (state.onReady) state.onReady();
  });
  return full.image;
}

// The part of @preview (which covers @bbox) in @view, recolored with newer
// settings than getRecoloredPreview()'s, while a slider is dragged, or after
// it is let go of until getRecoloredPreview() has caught up
// @recolorAsync optional function(pixels, win), as for getRecoloredPreview().
//   One part is recolored by it at a time; the last one stays on the map
//   until it is done, and then the map is redrawn (state.onReady), which
//   starts one with the settings of then.
// Returns {image, bbox, framed}, image being {canvas, width, height} and
//   framed if it doesn't cover the view, or null if there is nothing newer
export function getRecoloredInset(state, preview, bbox, view, recolor, recolorAsync) {
  var buffers = getBuffers(state, preview);
  var inset = buffers.inset;
  var version = state.version;
  var win, key, w, h, promise;
  if (state.exact && buffers.pending != null || inset && inset.pending) return getNewerInset(buffers);
  if (state.exact || buffers.version < 0 || buffers.version == version) return null;
  win = getRasterWindow(preview.width, preview.height, bbox, view, INSET_MAX_PIXELS);
  if (!win) return null;
  key = [win.x0, win.y0, win.x1, win.y1].join(',');
  if (buffers.insetVersion == version && buffers.insetKey == key) return buffers.insetResult;
  w = win.width = win.x1 - win.x0;
  h = win.height = win.y1 - win.y0;
  if (!inset || inset.width != w || inset.height != h) {
    inset = buffers.inset = makePreviewTarget({width: w, height: h});
    inset.width = w;
    inset.height = h;
    inset.pixels = new Uint8ClampedArray(w * h * 4);
  }
  cropRasterWindow(preview.pixels, preview.width, 4, win, inset.pixels);
  promise = recolorAsync ? recolorAsync(inset.pixels, win) : null;
  if (!promise) {
    recolor(inset.pixels, inset.imageData.data, win);
    finish();
    return buffers.insetResult;
  }
  // inset.pixels and its canvas are left alone until it is done
  inset.pending = true;
  promise.catch(function() { return null; }).then(function(pixels) {
    inset.pending = false;
    if (pixels) {
      inset.imageData.data.set(pixels);
    } else {
      recolor(inset.pixels, inset.imageData.data, win);
    }
    finish();
    if (state.onReady) state.onReady();
  });
  return getNewerInset(buffers);

  function finish() {
    inset.ctx.putImageData(inset.imageData, 0, 0);
    buffers.insetVersion = version;
    buffers.insetKey = key;
    buffers.insetResult = {image: inset.image, bbox: win.bbox, framed: win.framed};
  }
}

// The last part recolored, if its settings are newer than the whole's
function getNewerInset(buffers) {
  return buffers.insetVersion > buffers.version ? buffers.insetResult : null;
}

function getBuffers(state, preview) {
  var buffers = state.buffers.get(preview);
  if (!buffers) {
    buffers = {version: -1, pending: null, full: makePreviewTarget(preview), inset: null,
      insetResult: null, insetVersion: -1, insetKey: null};
    state.buffers.set(preview, buffers);
  }
  return buffers;
}

// A canvas to draw a recolored copy of @src on
// Returns {ctx, imageData, image}, image being {canvas, width, height}
function makePreviewTarget(src) {
  var canvas = document.createElement('canvas');
  var ctx;
  canvas.width = src.width;
  canvas.height = src.height;
  ctx = canvas.getContext('2d');
  return {
    ctx: ctx,
    imageData: ctx.createImageData(src.width, src.height),
    image: {canvas: canvas, width: src.width, height: src.height}
  };
}
