import { nodeResolve } from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import json from '@rollup/plugin-json';
import terser from '@rollup/plugin-terser';
import nodePolyfills from 'rollup-plugin-polyfill-node';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import stripComments from './rollup-strip-comments.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const onBundle = {
  name: 'onbundle',
  writeBundle() {
    // copy mapshaper.js to www/
    const src = path.join(__dirname, 'mapshaper.js');
    const dest = path.join(__dirname, 'www/mapshaper.js');
    fs.writeFileSync(dest, fs.readFileSync(src));
  }
};

const onGeoPackageBundle = {
  name: 'ongeopackagebundle',
  writeBundle() {
    const src = path.join(__dirname, 'node_modules/@ngageoint/geopackage/dist/sql-wasm.wasm');
    const dest = path.join(__dirname, 'www/sql-wasm.wasm');
    fs.writeFileSync(dest, fs.readFileSync(src));
  }
};

const onGeoParquetBundle = {
  name: 'ongeoparquetbundle',
  writeBundle() {
    const src = path.join(__dirname, 'node_modules/@bokuweb/zstd-wasm/dist/web/zstd.wasm');
    const dest = path.join(__dirname, 'www/zstd.wasm');
    fs.writeFileSync(dest, fs.readFileSync(src));
  }
};

// Replacements for several of mapshaper's modules in the browser library
const BROWSER_MODULES = {
  'src/mapshaper-env.mjs': 'src/browser/mapshaper-browser-env.mjs',
  'src/mapshaper-require.mjs': 'src/browser/mapshaper-browser-require.mjs',
  'src/mapshaper-optional-libs.mjs': 'src/browser/mapshaper-browser-libs.mjs',
  'src/utils/mapshaper-worker-pool.mjs': 'src/browser/mapshaper-browser-worker-pool.mjs'
};

const PROJ_FILES = path.join(__dirname, 'node_modules/mproj/nad');

const browserLibrary = {
  name: 'browserlibrary',
  async resolveId(source, importer, options) {
    // projection definition files, e.g. mproj-nad/epsg
    if (source.startsWith('mproj-nad/')) return path.join(PROJ_FILES, path.basename(source));
    const resolved = importer && await this.resolve(source, importer, options);
    const id = resolved && path.relative(__dirname, resolved.id).split(path.sep).join('/');
    return id in BROWSER_MODULES ? path.join(__dirname, BROWSER_MODULES[id]) : resolved;
  },
  load(id) {
    if (path.dirname(id) != PROJ_FILES) return null;
    return 'export default ' + JSON.stringify(fs.readFileSync(id, 'utf8'));
  },
  transform(code, id) {
    // mproj's function for reading projection files from disk isn't used, and
    // some bundlers stop if they find a reference to a Node module
    if (!/mproj\/dist\/mproj\.m?js$/.test(id)) return null;
    return {code: code.replace(/\brequire\('(fs|path)'\)/g, 'null'), map: null};
  },
  generateBundle() {
    // remove files that the current build doesn't generate
    fs.rmSync(path.join(__dirname, 'browser'), {recursive: true, force: true});
  },
  writeBundle() {
    [
      '@ngageoint/geopackage/dist/sql-wasm.wasm',
      '@bokuweb/zstd-wasm/dist/web/zstd.wasm'
    ].forEach(file => {
      fs.copyFileSync(path.join(__dirname, 'node_modules', file),
        path.join(__dirname, 'browser', path.basename(file)));
    });
  }
};

function onGeoPackageWarn(warning, warn) {
  // @ngageoint/geopackage includes eval() in bundled vendor code.
  // Ignore this warning to avoid printing the full minified library source.
  if (warning.code == 'EVAL') return;
  if (isVendorCircular(warning)) return;
  warn(warning);
}

// Filter out CIRCULAR_DEPENDENCY warnings whose cycle lies entirely inside
// third-party packages we don't control. Currently:
//   - polyfill-node._stream_{readable,writable,duplex}.js (Node streams
//     polyfill, well-known intentional internal circular). Rollup tags
//     these as virtual modules with a leading null byte.
//   - node_modules/d3-interpolate/src/{value,array,object}.js (d3 design).
function isVendorCircular(warning) {
  if (warning.code !== 'CIRCULAR_DEPENDENCY') return false;
  var ids = warning.ids || [];
  if (ids.length === 0) return false;
  return ids.every(function(p) {
    return /polyfill-node\b/.test(p) ||
      /\bnode_modules\/d3-interpolate\//.test(p);
  });
}

function onMainWarn(warning, warn) {
  if (isVendorCircular(warning)) return;
  warn(warning);
}

export default [{
  treeshake: false,
  input: 'src/gui/gui.mjs',
  output: [{
    strict: false,
    format: 'iife',
    file: 'www/mapshaper-gui.js'
  }],
  plugins: [stripComments()]
}, {
  treeshake: false,
  input: 'src/mapshaper-gui-modules.mjs',
  onwarn: onMainWarn,
  output: {
    file: 'www/modules.js',
    format: 'iife',
    name: 'modules'
  },
  plugins: [
    nodeResolve({
      browser: true, // Use browser versions of packages when available
      preferBuiltins: false
    }),
    commonjs(),
    json(),
    nodePolyfills(),
    stripComments()
  ]
}, {
  treeshake: false,
  input: 'src/mapshaper-gui-geopackage.mjs',
  onwarn: onGeoPackageWarn,
  output: {
    file: 'www/geopackage.js',
    format: 'iife',
    name: 'mapshaperGeoPackage'
  },
  plugins: [
    onGeoPackageBundle,
    nodeResolve({
      browser: true,
      preferBuiltins: false
    }),
    commonjs(),
    json(),
    nodePolyfills(),
    stripComments()
  ]
}, {
  treeshake: false,
  input: 'src/mapshaper-gui-geoparquet.mjs',
  onwarn: onMainWarn,
  output: {
    file: 'www/geoparquet.js',
    format: 'iife',
    name: 'mapshaperGeoParquet'
  },
  plugins: [
    onGeoParquetBundle,
    nodeResolve({
      browser: true,
      preferBuiltins: false
    }),
    commonjs(),
    json(),
    nodePolyfills(),
    stripComments()
  ]
}, {
  treeshake: false,
  input: 'src/mapshaper-gui-geotiff.mjs',
  onwarn: onMainWarn,
  output: {
    file: 'www/geotiff.js',
    format: 'iife',
    name: 'mapshaperGeoTIFF',
    inlineDynamicImports: true
  },
  plugins: [
    nodeResolve({
      browser: true,
      preferBuiltins: false
    }),
    commonjs(),
    json(),
    nodePolyfills(),
    stripComments()
  ]
}, {
  treeshake: true,
  input: 'src/mapshaper-gui-vector-styles.mjs',
  onwarn: onMainWarn,
  output: {
    file: 'www/vector-styles.js',
    format: 'iife',
    name: 'mapshaperVectorStyles'
  },
  plugins: [
    nodeResolve({
      browser: true,
      preferBuiltins: false
    }),
    commonjs(),
    json(),
    stripComments()
  ]
}, {
  // tree-shaken, so that the raster modules' unused imports stay out of a
  // script that every worker loads
  treeshake: true,
  input: 'src/mapshaper-hillshade-worker.mjs',
  output: {
    strict: false,
    format: 'iife',
    file: 'www/hillshade-worker.js'
  },
  plugins: [stripComments()]
}, {
  treeshake: true,
  input: 'src/mapshaper-deshadow-worker.mjs',
  output: {
    strict: false,
    format: 'iife',
    file: 'www/deshadow-worker.js'
  },
  plugins: [stripComments()]
}, {
  treeshake: true,
  input: 'src/mapshaper-blend-worker.mjs',
  output: {
    strict: false,
    format: 'iife',
    file: 'www/blend-worker.js'
  },
  plugins: [stripComments()]
}, {
  treeshake: true,
  context: 'null', // prevent a Rollup warning from msgpack
  input: 'src/mapshaper.mjs',
  onwarn: onMainWarn,
  output: [{
    strict: false,
    format: 'iife',
    file: 'mapshaper.js'
  }],
  plugins: [onBundle, nodeResolve(), json(), stripComments()]
}, {
  // A library for running commands in web apps. Large optional libraries are
  // in separate files, which are loaded when they are first needed.
  treeshake: true,
  input: 'src/browser/mapshaper-browser.mjs',
  onwarn: onGeoPackageWarn,
  output: {
    dir: 'browser',
    format: 'es',
    entryFileNames: 'mapshaper.mjs',
    chunkFileNames: '[name].mjs'
  },
  plugins: [
    browserLibrary,
    nodeResolve({
      browser: true,
      preferBuiltins: false
    }),
    commonjs(),
    json(),
    nodePolyfills(),
    terser({module: true})
  ]
}];
