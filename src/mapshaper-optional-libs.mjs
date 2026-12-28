import require from './mapshaper-require';

// Large libraries that a browser loads when they are first needed, from
// separate scripts in www/ (e.g. geotiff.js). The browser library has its own
// version of this module: src/browser/mapshaper-browser-libs.mjs

// a module in each script, for testing if the script has been loaded
var LIBS = {
  geopackage: '@ngageoint/geopackage',
  geoparquet: 'hyparquet',
  geotiff: 'geotiff',
  'vector-styles': '@maplibre/maplibre-gl-style-spec'
};

var promises = {};

// (browser only)
// The GUI usually loads the libraries for reading and writing files in
// advance, see src/gui/gui-import-utils.mjs
export async function loadOptionalLib(name) {
  if (require(LIBS[name])) return;
  if (!promises[name]) {
    promises[name] = loadScript(name + '.js');
  }
  try {
    await promises[name];
  } finally {
    delete promises[name];
  }
}

function loadScript(src) {
  return new Promise(function(resolve, reject) {
    var script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = function() {
      reject(new Error('Failed to load script: ' + src));
    };
    document.head.appendChild(script);
  });
}
