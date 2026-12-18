import { runningInBrowser } from '../mapshaper-env';
import require from '../mapshaper-require';
import { stop } from '../utils/mapshaper-logging';

// The libraries for styling vector tiles are loaded when they are first
// needed: in Node with a dynamic import, and in a browser from a separate
// script (www/vector-styles.js, built from src/mapshaper-gui-vector-styles.mjs).

var dynamicImportModule = Function('id', 'return import(id)');
var STYLE_SPEC = '@maplibre/maplibre-gl-style-spec';
var BASEMAPS = '@protomaps/basemaps';
var BROWSER_SCRIPT = 'vector-styles.js';
var libsPromise = null;

// Returns {spec, basemaps}: the MapLibre style spec module (expression
// evaluation) and the Protomaps basemap styles module
export function loadVectorStyleLibs() {
  if (!libsPromise) {
    libsPromise = runningInBrowser() ? loadInBrowser() : loadInNode();
    libsPromise.catch(function() {
      libsPromise = null;
    });
  }
  return libsPromise;
}

async function loadInNode() {
  var mods = await Promise.all([dynamicImportModule(STYLE_SPEC), dynamicImportModule(BASEMAPS)]);
  return {
    spec: unwrap(mods[0], 'featureFilter'),
    basemaps: unwrap(mods[1], 'layers')
  };
}

async function loadInBrowser() {
  if (!require(STYLE_SPEC) || !require(BASEMAPS)) {
    await loadScript(BROWSER_SCRIPT);
  }
  if (!require(STYLE_SPEC) || !require(BASEMAPS)) {
    stop('The vector tile style library is not loaded');
  }
  return {
    spec: require(STYLE_SPEC),
    basemaps: require(BASEMAPS)
  };
}

// Loads a script of the web GUI (in a browser)
export function loadScript(src) {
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

// a CommonJS module imported dynamically has its exports in "default"
function unwrap(mod, name) {
  return mod[name] ? mod : mod.default;
}
