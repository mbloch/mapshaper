import { internal } from './gui-core';
import { layerHasDrawableStyle } from './gui-layer-styler';

// The layers the blend panel offers as the hillshade to blend with @target:
// hillshades (see rasterLooksLikeHillshade()) in the same frame as the target
// (or unframed, like an unframed target), with layers made by -hillshade
// first. Hillshades that -blend would stop on are left out: rotated grids,
// and layers in a projection other than the target's.
// Returns [{layer, dataset}]
export function getBlendSourceLayers(model, target) {
  var o = findLayer(model, target);
  var frame;
  if (!o) return [];
  frame = getFrameDataset(model, o.dataset);
  var layers = model.getLayers().filter(function(src) {
    return src.layer != target && layerIsHillshade(src.layer) &&
      getFrameDataset(model, src.dataset) == frame &&
      blendCrsIsCompatible(o.dataset, src.dataset);
  });
  return layers.filter(isMadeByHillshade).concat(layers.filter(function(src) {
    return !isMadeByHillshade(src);
  }));
}

// The layers the hillshade panel offers to blend the hillshade of @source (an
// elevation layer) with as it is made: layers that the blend panel would
// blend a hillshade with (see blendIsAvailable()), in the same frame, and in
// a projection that -blend accepts. Blend output is left out, since it has
// been shaded already. A tinted elevation layer comes first, as its own
// target (self: true).
// Returns [{layer, dataset, self}]
export function getHillshadeBlendTargets(model, source) {
  var o = findLayer(model, source);
  var frame, targets;
  if (!o) return [];
  frame = getFrameDataset(model, o.dataset);
  targets = model.getLayers().filter(function(t) {
    return t.layer != source && layerIsBlendTarget(t) &&
      getFrameDataset(model, t.dataset) == frame &&
      blendCrsIsCompatible(t.dataset, o.dataset);
  });
  if (layerIsBlendTarget(o)) {
    targets.unshift({layer: source, dataset: o.dataset, self: true});
  }
  return targets;
}

// @o {layer, dataset}
function layerIsBlendTarget(o) {
  var lyr = o.layer;
  var grid, params;
  if (blendTargetIsDrawn(lyr)) return drawnLayerIsBlendable(o);
  grid = internal.layerHasRaster(lyr) ? internal.getRasterGrid(lyr.raster) : null;
  if (!grid || !grid.bbox || internal.rasterGridIsRotated(grid)) return false;
  params = lyr.raster.derivation;
  return internal.rasterIsBlendTarget(lyr.raster) && !(params && params.type == 'blend');
}

// Whether the blend panel has something to do on @lyr: a raster displayed in
// color (see rasterIsBlendTarget()) that -blend can blend a hillshade with,
// or a styled polygon layer (see drawnLayerIsBlendable()), with a hillshade
// to blend
export function blendIsAvailable(model, lyr) {
  var grid, o;
  if (blendTargetIsDrawn(lyr)) {
    o = findLayer(model, lyr);
    return !!o && drawnLayerIsBlendable(o) && getBlendSourceLayers(model, lyr).length > 0;
  }
  grid = lyr && internal.layerHasRaster(lyr) ? internal.getRasterGrid(lyr.raster) : null;
  if (!grid || !grid.bbox || internal.rasterGridIsRotated(grid)) return false;
  if (!internal.rasterIsBlendTarget(lyr.raster)) return false;
  return getBlendSourceLayers(model, lyr).length > 0;
}

// A polygon layer, which -blend draws with its styles and blends as an image
// (see cmd.blendDrawnLayers())
export function blendTargetIsDrawn(lyr) {
  return !!lyr && lyr.geometry_type == 'polygon';
}

// A polygon layer with styles of its own, which -blend draws as the map shows
// them, and not a frame, which draws nothing
// @o {layer, dataset}
function drawnLayerIsBlendable(o) {
  return layerHasDrawableStyle(o.layer) && !internal.isFrameLayer(o.layer, o.dataset.arcs);
}

function isMadeByHillshade(o) {
  var params = o.layer.raster.derivation;
  return !!params && params.type == 'hillshade';
}

function findLayer(model, lyr) {
  return model.getLayers().find(function(o) {
    return o.layer == lyr;
  }) || null;
}

// The frame's dataset, or null for an unframed dataset
function getFrameDataset(model, dataset) {
  var frame = internal.getFrameForDataset(model, dataset);
  return frame ? frame.dataset : null;
}

function layerIsHillshade(lyr) {
  var grid;
  if (!internal.layerHasRaster(lyr)) return false;
  grid = internal.getRasterGrid(lyr.raster);
  return !!grid && !internal.rasterGridIsRotated(grid) &&
    internal.rasterLooksLikeHillshade(lyr.raster);
}

// As requireOverlaySourceCRS(), which -blend calls, but without stopping
function blendCrsIsCompatible(targetDataset, sourceDataset) {
  var P = internal.getDatasetCRS(targetDataset);
  var Q = internal.getDatasetCRS(sourceDataset);
  if (!P || !Q) return true;
  if (internal.isLatLngCRS(P) != internal.isLatLngCRS(Q)) return false;
  return internal.isLatLngCRS(P) || !internal.crsTransformsDiffer(P, Q);
}
