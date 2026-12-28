import * as hyparquet from 'hyparquet';
import * as hyparquetCompressors from 'hyparquet-compressors';
import * as hyparquetWriter from 'hyparquet-writer';
import * as zstdWasm from '@bokuweb/zstd-wasm';

export default {
  hyparquet,
  'hyparquet-compressors': hyparquetCompressors,
  'hyparquet-writer': hyparquetWriter,
  '@bokuweb/zstd-wasm': zstdWasm
};
