// Which MapLibre style properties mapshaper converts (see
// mapshaper-maplibre-style.mjs), so that properties it doesn't know about
// can be found in a style. Update these lists when the converter changes.

// Properties that change mapshaper's output
var CONVERTED = [
  'visibility',
  'background-color', 'background-opacity',
  'fill-color', 'fill-opacity', 'fill-layer-opacity', 'fill-outline-color',
  'fill-antialias',
  'fill-extrusion-color', 'fill-extrusion-opacity',
  'line-color', 'line-opacity', 'line-layer-opacity', 'line-width', 'line-gap-width',
  'line-dasharray', 'line-cap',
  'circle-color', 'circle-opacity', 'circle-radius', 'circle-stroke-color',
  'circle-stroke-opacity', 'circle-stroke-width',
  'symbol-placement', 'symbol-spacing', 'symbol-sort-key',
  'text-field', 'text-font', 'text-size', 'text-color', 'text-opacity',
  'text-halo-color', 'text-halo-width', 'text-transform', 'text-letter-spacing',
  'text-line-height', 'text-anchor', 'text-variable-anchor', 'text-offset',
  'text-padding', 'text-allow-overlap', 'text-ignore-placement', 'text-keep-upright',
  'text-max-angle', 'text-rotation-alignment', 'text-max-width', 'text-justify',
  'text-radial-offset',
  'icon-image', 'icon-size', 'icon-opacity', 'icon-rotate', 'icon-padding',
  'icon-allow-overlap', 'icon-ignore-placement', 'icon-rotation-alignment'
];

// Properties that are left out on purpose, because they make little or no
// difference to a flat map drawn at one zoom
var IGNORED = [
  // lines are drawn with round joins, which look much like the other kinds
  // at the widths of map lines
  'line-join', 'line-miter-limit', 'line-round-limit',
  // the map is flat
  'fill-extrusion-height', 'fill-extrusion-base', 'fill-extrusion-vertical-gradient',
  'text-pitch-alignment', 'icon-pitch-alignment'
];

var known = new Set(CONVERTED.concat(IGNORED));

// Returns the properties set in the visible layers of @styleLayers that
// mapshaper neither converts nor ignores on purpose, as an object:
// {property: [layer id, ...]}
export function findUnconvertedStyleProperties(styleLayers) {
  var found = {};
  styleLayers.forEach(function(lyr) {
    if (lyr.layout && lyr.layout.visibility == 'none') return;
    Object.keys(lyr.paint || {}).concat(Object.keys(lyr.layout || {})).forEach(function(name) {
      if (known.has(name)) return;
      (found[name] = found[name] || []).push(lyr.id);
    });
  });
  return found;
}

export function getKnownStyleProperties() {
  return {converted: CONVERTED.slice(), ignored: IGNORED.slice()};
}
