// Replaces ../mapshaper-optional-libs.mjs in the browser library. Rollup puts
// each of the dynamic imports in a separate file.
import { addModules } from './mapshaper-browser-require';

var loaders = {
  geopackage: function() { return import('./libs/geopackage'); },
  geoparquet: function() { return import('./libs/geoparquet'); },
  geotiff: function() { return import('./libs/geotiff'); },
  'vector-styles': function() { return import('./libs/vector-styles'); }
};

export async function loadOptionalLib(name) {
  addModules((await loaders[name]()).default);
}
