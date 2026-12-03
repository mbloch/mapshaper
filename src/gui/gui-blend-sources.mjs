import { internal } from './gui-core';
import { layerHasDrawableStyle } from './gui-layer-styler';

// The layers the blend panel offers to blend the hillshade @source with:
// layers that -blend can blend a hillshade into (see layerIsBlendTarget()),
// in the same frame as the hillshade (or unframed, like an unframed
// hillshade), and in a projection that -blend accepts. Blend output can be
// blended again (with a second hillshade, say), apart from an overlay, which
// is a recolored hillshade.
// Returns [{layer, dataset}]
export function getBlendTargetLayers(model, source) {
  var o = findLayer(model, source);
  if (!o) return [];
  return findBlendTargets(model, o, function(t) {
    return !isBlendOverlay(t.layer);
  });
}

// The layers the hillshade panel offers to blend the hillshade of @source (an
// elevation layer) with as it is made: as for the blend panel, but with blend
// output left out, since it has been shaded already. A tinted elevation
// layer comes first, as its own target (self: true).
// Returns [{layer, dataset, self}]
export function getHillshadeBlendTargets(model, source) {
  var o = findLayer(model, source);
  var targets;
  if (!o) return [];
  targets = findBlendTargets(model, o, function(t) {
    return !isBlendOutput(t.layer);
  });
  if (layerIsBlendTarget(o) && !isBlendOutput(source)) {
    targets.unshift({layer: source, dataset: o.dataset, self: true});
  }
  return targets;
}

// Whether the blend panel has something to do on @lyr: a hillshade (see
// rasterLooksLikeHillshade()) with a layer to blend it with
export function blendIsAvailable(model, lyr) {
  return !!lyr && layerIsHillshade(lyr) && getBlendTargetLayers(model, lyr).length > 0;
}

// @o {layer, dataset} of the hillshade, or of the elevation layer it is made from
// @filter function({layer, dataset})
function findBlendTargets(model, o, filter) {
  var frame = getFrameDataset(model, o.dataset);
  return model.getLayers().filter(function(t) {
    return t.layer != o.layer && layerIsBlendTarget(t) && filter(t) &&
      getFrameDataset(model, t.dataset) == frame &&
      blendCrsIsCompatible(t.dataset, o.dataset);
  });
}

// A raster displayed in color (see rasterIsBlendTarget()), or a styled
// polygon layer (see drawnLayerIsBlendable())
// @o {layer, dataset}
function layerIsBlendTarget(o) {
  var lyr = o.layer;
  var grid;
  if (lyr.geometry_type == 'polygon') return drawnLayerIsBlendable(o);
  grid = internal.layerHasRaster(lyr) ? internal.getRasterGrid(lyr.raster) : null;
  if (!grid || !grid.bbox || internal.rasterGridIsRotated(grid)) return false;
  return internal.rasterIsBlendTarget(lyr.raster);
}

// A polygon layer with styles of its own, which -blend draws as the map shows
// them (see cmd.blendDrawnLayers()), and not a frame, which draws nothing
// @o {layer, dataset}
function drawnLayerIsBlendable(o) {
  return layerHasDrawableStyle(o.layer) && !internal.isFrameLayer(o.layer, o.dataset.arcs);
}

function getBlendDerivation(lyr) {
  var params = internal.layerHasRaster(lyr) ? lyr.raster.derivation : null;
  return params && params.type == 'blend' ? params : null;
}

function isBlendOutput(lyr) {
  return !!getBlendDerivation(lyr);
}

function isBlendOverlay(lyr) {
  var params = getBlendDerivation(lyr);
  return !!params && !!params.overlay;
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
