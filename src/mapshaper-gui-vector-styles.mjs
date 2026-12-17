import * as styleSpec from '@maplibre/maplibre-gl-style-spec';
import * as basemaps from '@protomaps/basemaps';

// Libraries for styling vector tiles (see src/fetch/mapshaper-vector-style-libs.mjs)
window.modules = window.modules || {};
window.modules['@maplibre/maplibre-gl-style-spec'] = styleSpec;
window.modules['@protomaps/basemaps'] = basemaps;
