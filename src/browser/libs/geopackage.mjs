import * as geopackage from '@ngageoint/geopackage';

// (bundlers recognize this expression, and add the .wasm file to their output)
geopackage.setSqljsWasmLocateFile(function() {
  return new URL('./sql-wasm.wasm', import.meta.url).href;
});

export default {
  '@ngageoint/geopackage': geopackage
};
