import { findProjLibs } from '../crs/mapshaper-projections';
import require from '../mapshaper-require';
import utils from '../utils/mapshaper-utils';

var projectionFiles = {
  epsg: function() { return import('mproj-nad/epsg'); },
  esri: function() { return import('mproj-nad/esri'); },
  nad27: function() { return import('mproj-nad/nad27'); },
  nad83: function() { return import('mproj-nad/nad83'); }
};

// Load the definitions used by strings like "EPSG:2263" (Rollup converts the
// definition files to modules, see rollup.config.mjs)
// @opts options of a command, or {crs: <string>}
export async function loadProjectionFiles(opts) {
  var internal = require('mproj').internal;
  var names = findProjLibs(Object.values(opts).filter(utils.isString).join(' '));
  for (var name of names) {
    if (!internal.mproj_search_libcache(name)) {
      internal.mproj_insert_libcache(name, (await projectionFiles[name]()).default);
    }
  }
}
