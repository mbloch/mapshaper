import { internal } from './gui-core';
import { getRecoloredInset, getRecoloredPreview } from './gui-raster-preview-copies';

// A hillshade blend being previewed on a raster layer, while the blend panel
// (or the hillshade panel, blending as it shades) is open. Neither layer is
// changed: the map draws a blended copy of whichever preview of the target
// it is drawing, and leaves out the hillshade (or the elevation layer),
// whose shading the copy already has. A polygon layer has no preview to
// blend, so it is drawn on a grid of its own (see setDrawnBlendPreview()).
//
// While a slider is dragged, the part of the preview in view is blended at
// full resolution, or a box of it in the middle of the view (see
// getRecoloredInset()). When it is let go of, the whole preview is blended.
// Both are blended in workers, if they are large enough to be worth it, and
// the map keeps the last image until they are done.
var blendPreviews = new WeakMap(); // target layer -> blend
var drawnPreviews = new WeakMap(); // polygon target layer -> blend
var hiddenLayers = new WeakSet(); // hillshades left out of the map
var activeLayers = new Set(); // target layers with a preview, for closing the workers

// The grid a polygon layer is drawn on for a preview covers the hillshade,
// with about this many pixels, so that a small hillshade doesn't blur the
// polygons' edges and a large one doesn't slow the panel down
var DRAWING_PIXELS = 4e6;
var MAX_DRAWING_MAGNIFICATION = 4;
// smaller previews are blended in the main thread, which is quicker than
// handing them to workers
var MIN_WORKER_PIXELS = 2.5e5;
var MAX_BLEND_WORKERS = 6;
var BLEND_WORKER_SCRIPT = 'blend-worker.js';
// An idle worker can keep the garbage of its last tasks for a long time,
// tens of MB on a large raster, so the workers are closed this long (ms) after
// their last blend, and started again when needed
var BLEND_WORKER_IDLE_TIME = 5000;
var blendWorkers = null; // {pool, queue, idleTimer, failed}, see getBlendWorkers()

// @source the hillshade layer, or the layer whose hillshade @shading is
// @shading its shading amounts, from getShadingAmounts(); a new one keeps
//   the blended canvases of the last. With shading.limit, a bbox, the
//   shading is a drag's, which is newer than the rest of the hillshade only
//   there, so the drag's blend is kept inside it.
// @settings {strength: [shadows, highlights], chroma: [shadows, highlights],
//   shadow, highlight}, the colors being {r, g, b} in place of the
//   hillshade's, or null
// @exact blend the whole preview; while a slider is being dragged, only the
//   part in view is blended (see getRecoloredInset())
// @onReady called when the workers have blended the whole preview, for the
//   map to be redrawn
export function setRasterBlendPreview(layer, source, shading, settings, exact, onReady) {
  var blend = blendPreviews.get(layer);
  if (!blend || blend.source != source) {
    if (blend) hiddenLayers.delete(blend.source);
    blend = makeBlendState(source, shading);
    blendPreviews.set(layer, blend);
  }
  updateBlendState(blend, layer, shading, settings, exact, onReady);
}

export function clearRasterBlendPreview(layer) {
  var blend = blendPreviews.get(layer);
  if (!blend) return;
  hiddenLayers.delete(blend.source);
  blendPreviews.delete(layer);
  releaseLayer(layer);
}

export function getRasterBlendPreview(layer) {
  return blendPreviews.get(layer) || null;
}

export function rasterIsHiddenByBlendPreview(layer) {
  return hiddenLayers.has(layer);
}

// Whether @layer, a raster or polygon layer, is showing a blend
export function layerHasBlendPreview(layer) {
  return activeLayers.has(layer);
}

function makeBlendState(source, shading) {
  return {
    version: 0,
    source: source,
    shading: shading,
    onReady: null,
    buffers: new WeakMap(), // preview -> blended canvases
    grids: new WeakMap(), // preview -> shading on its grid (see getBlendGrid())
    windowGrid: null, // shading on the grid of the last window
    scratch: {} // pixel count -> working arrays
  };
}

function updateBlendState(blend, layer, shading, settings, exact, onReady) {
  if (blend.shading != shading) {
    blend.shading = shading;
    blend.grids = new WeakMap();
    blend.windowGrid = null;
  }
  // (a tinted elevation layer can be blended with its own hillshade)
  if (blend.source != layer) hiddenLayers.add(blend.source);
  activeLayers.add(layer);
  blend.settings = settings;
  blend.exact = !!exact;
  blend.onReady = onReady || null;
  blend.version++;
}

// @bbox the extent of @preview
// Returns {canvas, width, height}
export function getBlendedRasterCanvas(preview, bbox, blend) {
  return getRecoloredPreview(blend, preview, getBlender(blend, preview, bbox, false),
    getWorkerBlender(blend, preview, bbox, false));
}

// Returns {image, bbox, framed}, or null (see getRecoloredInset())
export function getBlendedRasterInset(preview, bbox, view, blend) {
  // the whole preview first: the inset stands in for it while workers blend it
  getBlendedRasterCanvas(preview, bbox, blend);
  return getLimitedInset(blend, view, function(view) {
    return getRecoloredInset(blend, preview, bbox, view, getBlender(blend, preview, bbox, false),
      getWorkerBlender(blend, preview, bbox, false));
  });
}

// The inset of @getInset(view), inside the extent of a drag's shading, if
// it has one (see setRasterBlendPreview()), and framed, since the shading
// doesn't cover the view
function getLimitedInset(blend, view, getInset) {
  var lim = blend.shading.limit;
  var inset;
  if (!lim) return getInset(view);
  inset = getInset([Math.max(view[0], lim[0]), Math.max(view[1], lim[1]),
    Math.min(view[2], lim[2]), Math.min(view[3], lim[3])]);
  return inset && !inset.framed ? Object.assign({}, inset, {framed: true}) : inset;
}

// A recolor function for getRecoloredPreview() and getRecoloredInset() that
// blends @src, an image covering @bbox, or a window of it; a polygon layer's
// drawing (@drawn) may become an overlay
function getBlender(blend, src, bbox, drawn) {
  return function(pixels, out, win) {
    var grid = getBlendGrid(blend, src, bbox, win);
    var scratch = getScratch(blend, pixels.length / 4, drawn);
    internal.runBlendPixelTask({
      pixels: pixels,
      amounts: internal.scaleShadingAmounts(grid.amounts, blend.settings.strength[0],
        blend.settings.strength[1], scratch.scaled),
      removed: grid.removed,
      opts: getPixelOptions(blend),
      overlay: isOverlay(blend, drawn),
      out: out,
      blended: scratch.blended
    });
  };
}

// A recolorAsync function for getRecoloredPreview() and getRecoloredInset()
// (see getBlender()): blends the pixels in workers, in bands of rows, or
// returns null if they are few or there are no workers
function getWorkerBlender(blend, src, bbox, drawn) {
  return function(pixels, win) {
    var n = pixels.length / 4;
    var workers = n >= MIN_WORKER_PIXELS ? getBlendWorkers() : null;
    var width = win ? win.width : src.width;
    var height = win ? win.height : src.height;
    var grid, amounts, removed, opts, overlay;
    if (!workers) return null;
    grid = getBlendGrid(blend, src, bbox, win);
    amounts = internal.scaleShadingAmounts(grid.amounts,
      blend.settings.strength[0], blend.settings.strength[1], new Float32Array(n));
    removed = grid.removed;
    opts = getPixelOptions(blend);
    overlay = isOverlay(blend, drawn);
    return runInWorkers(workers, function(pool) {
      var rows;
      if (!pool) return null; // they couldn't be started
      rows = Math.ceil(height / pool.size);
      var parts = [];
      for (var i = 0; i < pool.size && i * rows < height; i++) {
        parts.push(blendRows(pool, i, i * rows, Math.min(height, (i + 1) * rows)));
      }
      return Promise.all(parts).then(function(results) {
        var out = new Uint8Array(pixels.length);
        results.forEach(function(o) {
          out.set(o.pixels, o.start * width * 4);
        });
        return out;
      });
    });

    function blendRows(pool, i, y0, y1) {
      var a = y0 * width, b = y1 * width;
      return pool.run(i, {
        pixels: pixels.slice(a * 4, b * 4),
        amounts: amounts.slice(a, b),
        removed: removed ? removed.slice(a, b) : null,
        opts: opts,
        overlay: overlay
      }).then(function(result) {
        return {pixels: result.pixels, start: y0};
      });
    }
  };
}

function isOverlay(blend, drawn) {
  return drawn && blend.settings.output == 'overlay';
}

// The workers, started when first needed, or null if they can't be. Blends
// wait for them to start, which takes a few ms, rather than run in the main
// thread, which can take half a second on a large preview.
function getBlendWorkers() {
  var entry = blendWorkers;
  if (!entry) {
    entry = blendWorkers = {pool: null, queue: null, idleTimer: null, failed: false};
    entry.queue = internal.startWorkerPool(BLEND_WORKER_SCRIPT, getBlendWorkerCount()).then(function(pool) {
      if (blendWorkers == entry) {
        entry.pool = pool;
        entry.failed = !pool;
      } else if (pool) {
        pool.close();
      }
    });
    closeWhenIdle(entry, entry.queue);
  }
  return entry.failed ? null : entry;
}

function closeBlendWorkers() {
  var entry = blendWorkers;
  if (!entry) return;
  clearTimeout(entry.idleTimer);
  if (entry.pool) entry.pool.close();
  blendWorkers = null;
}

// @queue the end of the blends queued so far
function closeWhenIdle(entry, queue) {
  queue.then(function() {
    if (blendWorkers != entry || entry.queue != queue) return;
    clearTimeout(entry.idleTimer);
    entry.idleTimer = setTimeout(closeBlendWorkers, BLEND_WORKER_IDLE_TIME);
  });
}

function getBlendWorkerCount() {
  return Math.max(1, Math.min(MAX_BLEND_WORKERS, internal.getProcessorCount() - 1));
}

// A worker takes one task at a time, so blends wait for the one before
function runInWorkers(entry, fn) {
  var result = entry.queue.then(function() {
    return fn(entry.pool);
  });
  clearTimeout(entry.idleTimer);
  entry.queue = result.catch(function() {});
  closeWhenIdle(entry, entry.queue);
  return result;
}

function releaseLayer(layer) {
  activeLayers.delete(layer);
  if (activeLayers.size === 0) closeBlendWorkers();
}

// The shading resampled onto the grid of @src, which covers @bbox, or onto
// @win, a window of it (see getRecoloredInset()), and the pixels that a
// hillshade made with sea=remove removes, or null. The last window's are
// kept, since a drag of a blend setting blends the same window again.
// Returns {amounts, removed}
function getBlendGrid(blend, src, bbox, win) {
  var grid = win ? {width: win.width, height: win.height, bbox: win.bbox} :
    {width: src.width, height: src.height, bbox: bbox};
  var key = win ? win.bbox.join(',') : null;
  var o = win ? blend.windowGrid : blend.grids.get(src);
  if (!o || o.src != src || o.key != key) {
    o = {
      src: src,
      key: key,
      amounts: internal.resampleShadingAmounts(blend.shading, grid),
      removed: internal.resampleRemovedPixels(blend.shading, grid)
    };
    if (win) blend.windowGrid = o;
    else blend.grids.set(src, o);
  }
  return o;
}

// Working arrays for @n pixels, kept for the whole preview and the part in
// view, which alternate while a slider is dragged
function getScratch(blend, n, drawn) {
  var o = blend.scratch[n];
  if (!o) {
    if (Object.keys(blend.scratch).length >= 2) blend.scratch = {};
    o = blend.scratch[n] = {scaled: new Float32Array(n), blended: null};
  }
  if (drawn && !o.blended) o.blended = new Uint8Array(n * 4);
  return o;
}

// blendShadingPixels() options for a blend's settings
function getPixelOptions(blend) {
  var s = blend.settings;
  return {
    shadow: s.shadow || blend.shading.shadow,
    highlight: s.highlight || blend.shading.highlight,
    shadowChroma: s.chroma[0],
    highlightChroma: s.chroma[1],
    clip: !!s.clip,
    depthChroma: s.depthChroma || 0,
    depthFade: s.depthFade,
    evenness: s.evenness || 0,
    evennessLightness: s.evennessLightness || 0
  };
}

// A polygon layer drawn with its styles over the extent of @source, the
// hillshade (or a layer with the same grid), as -blend draws it, on a grid
// of about DRAWING_PIXELS
// @target {layer, dataset}
// Returns a promise of {pixels, width, height, bbox}
export function drawBlendTarget(model, target, source) {
  var g = internal.getRasterGrid(source.raster);
  var k = Math.min(MAX_DRAWING_MAGNIFICATION, Math.sqrt(DRAWING_PIXELS / (g.width * g.height)));
  var grid = {
    width: Math.max(1, Math.round(g.width * k)),
    height: Math.max(1, Math.round(g.height * k)),
    bbox: g.bbox.concat()
  };
  var scale = internal.getDrawingScale(model, [target], g) * grid.width / g.width;
  return internal.drawLayersOnGrid([target], grid, scale).then(function(pixels) {
    return {pixels: pixels, width: grid.width, height: grid.height, bbox: grid.bbox};
  });
}

// A hillshade blend being previewed on a polygon layer. The map draws it
// directly above the layer and leaves out the hillshade: as an overlay, which
// gives the blended image on the polygons as the map draws them, or as the
// blended image, which covers them.
// @drawing from drawBlendTarget()
// @settings as for setRasterBlendPreview(), plus output, one of BLEND_OUTPUTS,
//   and clip (see -blend's clip option)
export function setDrawnBlendPreview(layer, source, drawing, shading, settings, exact, onReady) {
  var blend = drawnPreviews.get(layer);
  if (!blend || blend.drawing != drawing || blend.source != source) {
    if (blend) hiddenLayers.delete(blend.source);
    blend = makeBlendState(source, shading);
    blend.drawing = drawing;
    drawnPreviews.set(layer, blend);
  }
  updateBlendState(blend, layer, shading, settings, exact, onReady);
}

export function clearDrawnBlendPreview(layer) {
  var blend = drawnPreviews.get(layer);
  if (!blend) return;
  hiddenLayers.delete(blend.source);
  drawnPreviews.delete(layer);
  releaseLayer(layer);
}

// @view the map's extent, as [xmin, ymin, xmax, ymax]
// Returns {image: {canvas, width, height}, bbox, inset}, inset being the
// part in view with newer settings while a slider is dragged, or null (see
// getRecoloredInset()); or null if @layer has no preview
export function getDrawnBlendImage(layer, view) {
  var blend = drawnPreviews.get(layer);
  var drawing, image;
  if (!blend) return null;
  drawing = blend.drawing;
  image = getRecoloredPreview(blend, drawing, getBlender(blend, drawing, drawing.bbox, true),
    getWorkerBlender(blend, drawing, drawing.bbox, true));
  return {
    image: image,
    bbox: drawing.bbox,
    inset: getLimitedInset(blend, view, function(view) {
      return getRecoloredInset(blend, drawing, drawing.bbox, view, getBlender(blend, drawing, drawing.bbox, true),
        getWorkerBlender(blend, drawing, drawing.bbox, true));
    })
  };
}
