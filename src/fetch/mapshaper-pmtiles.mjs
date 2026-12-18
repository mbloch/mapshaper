import { gunzipSync } from '../io/mapshaper-gzip';
import require from '../mapshaper-require';
import { runningInBrowser } from '../mapshaper-env';
import { stop } from '../utils/mapshaper-logging';
import { stopIfInterrupted } from '../utils/mapshaper-interrupt';
import { fetchWithRetries } from './mapshaper-tile-fetch';

// Reads tiles from a PMTiles v3 archive, a single file of tiles that is read
// with HTTP range requests (or, outside a browser, from a local file).
// Spec: https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md

var HEADER_LENGTH = 127;
// the spec requires the header and root directory to fit in the first 16 KiB
var FIRST_READ = 16384;
// a tile is found within the root directory and at most a few leaf levels
var MAX_DEPTH = 4;
var COMPRESSION_NAMES = ['unknown', 'none', 'gzip', 'brotli', 'zstd'];
export var PMTILES_TILE_TYPES = ['unknown', 'mvt', 'png', 'jpeg', 'webp', 'avif', 'mlt'];

// @path URL or (outside a browser) local file path
// Returns {header, metadata, getTile(z, x, y), close()}
// getTile() resolves to the tile's (decompressed) bytes, null if the archive
// has no such tile, or {error} if it could not be read
export async function openPMTiles(path, signal) {
  var read = getRangeReader(path, signal);
  var first = await readOrStop(read, 0, FIRST_READ, path, signal);
  var header = readPMTilesHeader(first);
  var root = readPMTilesDirectory(decompress(
    first.subarray(header.rootOffset, header.rootOffset + header.rootLength),
    header.internalCompression));
  var metadata = {};
  var leaves = new Map(); // leaf directories, by offset
  if (header.metadataLength > 0) {
    metadata = JSON.parse(bytesToString(decompress(
      await readOrStop(read, header.metadataOffset, header.metadataLength, path, signal),
      header.internalCompression)));
  }

  async function getTile(z, x, y) {
    var id = zxyToTileId(z, x, y);
    var dir = root;
    var entry, bytes;
    if (z < header.minZoom || z > header.maxZoom) return null;
    for (var depth = 0; depth < MAX_DEPTH; depth++) {
      entry = findTileEntry(dir, id);
      if (!entry) return null;
      if (entry.runLength > 0) {
        bytes = await read(header.tileDataOffset + entry.offset, entry.length);
        if (!bytes || bytes.error) return bytes;
        return decompress(bytes, header.tileCompression);
      }
      dir = await getLeafDirectory(entry);
      if (!dir || dir.error) return dir;
    }
    return null;
  }

  // concurrent requests for the same leaf share one read
  function getLeafDirectory(entry) {
    var promise = leaves.get(entry.offset);
    if (!promise) {
      promise = read(header.leafDirectoryOffset + entry.offset, entry.length).then(function(bytes) {
        if (!bytes || bytes.error) {
          leaves.delete(entry.offset);
          return bytes;
        }
        return readPMTilesDirectory(decompress(bytes, header.internalCompression));
      });
      leaves.set(entry.offset, promise);
    }
    return promise;
  }

  return {
    header: header,
    metadata: metadata,
    getTile: getTile,
    close: function() {
      if (read.close) read.close();
    }
  };
}

async function readOrStop(read, offset, length, path, signal) {
  var bytes = await read(offset, length);
  stopIfInterrupted(signal);
  if (!bytes) stop('PMTiles archive not found:', path);
  if (bytes.error) stop('Unable to read', path + ' (' + bytes.error + ')' +
    (runningInBrowser() ? '. Possible causes include no network connection, or a server that does not allow cross-domain requests (CORS).' : ''));
  return bytes;
}

// Returns a function(offset, length) that resolves to a Uint8Array, null if
// the file does not exist, or {error}
function getRangeReader(path, signal) {
  if (/^https?:\/\//i.test(path)) {
    return getHttpRangeReader(path, signal);
  }
  if (runningInBrowser()) {
    stop('A PMTiles archive must be given as a URL');
  }
  return getFileRangeReader(path);
}

// An archive that is replaced while it is read would mix offsets from one
// file with bytes from another, so every response must have the ETag of the
// first one. The ETags are compared, rather than sent in an If-Match header,
// because If-Match makes browsers send a CORS preflight request that many
// servers refuse. A server that sends no ETag, or doesn't expose it to
// cross-domain requests, isn't checked.
function getHttpRangeReader(path, signal) {
  var etag = null;
  var changed = {};
  return async function(offset, length) {
    var init = {headers: {Range: 'bytes=' + offset + '-' + (offset + length - 1)}};
    var bytes = await fetchWithRetries(path, init, null, signal, async function(resp) {
      var tag = normalizeETag(resp.headers.get('etag'));
      // A server that ignores Range sends the whole archive, which can be
      // many gigabytes; a range at the start of a small file is all there is
      if (resp.status != 206 && !(offset === 0 && +resp.headers.get('content-length') <= length)) {
        if (resp.body && resp.body.cancel) resp.body.cancel();
        throw new Error('the server does not support range requests');
      }
      if (tag && etag && tag != etag) {
        if (resp.body && resp.body.cancel) resp.body.cancel();
        return changed;
      }
      etag = etag || tag;
      return new Uint8Array(await resp.arrayBuffer());
    });
    if (bytes === changed) {
      stop('The PMTiles archive at', path, 'changed while it was being read. Run the command again');
    }
    return bytes;
  };
}

// a weak ETag (W/"...") names the same version as the strong one
function normalizeETag(str) {
  return str ? str.replace(/^W\//, '') : null;
}

function getFileRangeReader(path) {
  var fs = require('fs');
  var fd;
  if (!fs.existsSync(path)) stop('File not found:', path);
  fd = fs.openSync(path, 'r');
  var read = async function(offset, length) {
    var buf = Buffer.alloc(length);
    var n = fs.readSync(fd, buf, 0, length, offset);
    return new Uint8Array(buf.buffer, buf.byteOffset, n);
  };
  read.close = function() {
    fs.closeSync(fd);
  };
  return read;
}

export function readPMTilesHeader(bytes) {
  var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  var magic = bytesToString(bytes.subarray(0, 7));
  if (bytes.length < HEADER_LENGTH || magic != 'PMTiles') {
    stop('Not a PMTiles archive');
  }
  if (bytes[7] != 3) {
    stop('Unsupported PMTiles version:', bytes[7] + '.', 'Only version 3 is supported');
  }
  return {
    rootOffset: getUint64(view, 8),
    rootLength: getUint64(view, 16),
    metadataOffset: getUint64(view, 24),
    metadataLength: getUint64(view, 32),
    leafDirectoryOffset: getUint64(view, 40),
    leafDirectoryLength: getUint64(view, 48),
    tileDataOffset: getUint64(view, 56),
    tileDataLength: getUint64(view, 64),
    internalCompression: bytes[97],
    tileCompression: bytes[98],
    tileType: PMTILES_TILE_TYPES[bytes[99]] || 'unknown',
    minZoom: bytes[100],
    maxZoom: bytes[101],
    bounds: [
      view.getInt32(102, true) / 1e7,
      view.getInt32(106, true) / 1e7,
      view.getInt32(110, true) / 1e7,
      view.getInt32(114, true) / 1e7
    ]
  };
}

// Returns an array of entries: {tileId, offset, length, runLength}, sorted by
// tile id. An entry with a runLength of 0 points to a leaf directory.
export function readPMTilesDirectory(bytes) {
  var pos = {i: 0};
  var n = readVarint(bytes, pos);
  var entries = [];
  var tileId = 0;
  var i, val;
  for (i = 0; i < n; i++) {
    tileId += readVarint(bytes, pos);
    entries.push({tileId: tileId, offset: 0, length: 0, runLength: 0});
  }
  for (i = 0; i < n; i++) entries[i].runLength = readVarint(bytes, pos);
  for (i = 0; i < n; i++) entries[i].length = readVarint(bytes, pos);
  for (i = 0; i < n; i++) {
    val = readVarint(bytes, pos);
    // 0 means the entry follows the previous one
    entries[i].offset = val === 0 && i > 0 ? entries[i - 1].offset + entries[i - 1].length : val - 1;
  }
  return entries;
}

// The entry for a tile, or for the leaf directory that may contain it
export function findTileEntry(entries, tileId) {
  var lo = 0, hi = entries.length - 1;
  var mid, entry;
  while (lo <= hi) {
    mid = (lo + hi) >> 1;
    if (tileId > entries[mid].tileId) {
      lo = mid + 1;
    } else if (tileId < entries[mid].tileId) {
      hi = mid - 1;
    } else {
      return entries[mid];
    }
  }
  // the preceding entry may be a leaf directory or a run of identical tiles
  if (hi >= 0) {
    entry = entries[hi];
    if (entry.runLength === 0 || tileId - entry.tileId < entry.runLength) return entry;
  }
  return null;
}

// Tile ids number the tiles of each zoom along a Hilbert curve, after the
// tiles of all lower zooms
export function zxyToTileId(z, x, y) {
  var n = Math.pow(2, z);
  var id = (Math.pow(4, z) - 1) / 3; // number of tiles at lower zooms
  var rx, ry, t;
  if (z > 26) stop('Unsupported zoom level:', z);
  if (x < 0 || y < 0 || x >= n || y >= n) stop('Invalid tile:', z + '/' + x + '/' + y);
  for (var s = n / 2; s >= 1; s /= 2) {
    rx = (x & s) > 0 ? 1 : 0;
    ry = (y & s) > 0 ? 1 : 0;
    id += s * s * ((3 * rx) ^ ry);
    if (ry === 0) {
      if (rx === 1) {
        x = n - 1 - x;
        y = n - 1 - y;
      }
      t = x;
      x = y;
      y = t;
    }
  }
  return id;
}

function decompress(bytes, compression) {
  if (compression == 2) return gunzipSync(bytes);
  if (compression <= 1) return bytes; // none, or unknown (assumed uncompressed)
  stop('Unsupported PMTiles compression:', COMPRESSION_NAMES[compression] || compression);
}

// Varints can exceed 32 bits (byte offsets in large archives), so they are
// accumulated with arithmetic, not bit operations
function readVarint(bytes, pos) {
  var val = 0, mult = 1, b;
  do {
    b = bytes[pos.i++];
    val += (b & 0x7f) * mult;
    mult *= 128;
  } while (b & 0x80);
  return val;
}

function getUint64(view, offset) {
  return view.getUint32(offset, true) + view.getUint32(offset + 4, true) * 4294967296;
}

function bytesToString(bytes) {
  return new TextDecoder().decode(bytes);
}
