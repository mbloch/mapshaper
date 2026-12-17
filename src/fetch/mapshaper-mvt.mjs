// Decodes Mapbox Vector Tiles (https://github.com/mapbox/vector-tile-spec).
// Pure functions, so they can be tested directly.

export var MVT_POINT = 1;
export var MVT_LINESTRING = 2;
export var MVT_POLYGON = 3;

var DEFAULT_EXTENT = 4096;

// Returns an array of layers: {name, extent, features}
// Each feature is {id, type, properties, geometry}, where type is MVT_POINT,
// MVT_LINESTRING or MVT_POLYGON and geometry is an array of paths in tile
// coordinates (x to the right, y down from the top-left corner), each an array
// of [x, y] points. Polygon rings are closed.
export function decodeMVT(bytes) {
  var pbf = new PbfReader(bytes, 0, bytes.length);
  var layers = [];
  var tag;
  while (pbf.pos < pbf.end) {
    tag = pbf.readVarint();
    if (tag >> 3 == 3 && (tag & 7) == 2) {
      layers.push(readLayer(pbf.readMessage()));
    } else {
      pbf.skip(tag & 7);
    }
  }
  return layers;
}

function readLayer(pbf) {
  var name = '', extent = DEFAULT_EXTENT;
  var keys = [], values = [], rawFeatures = [];
  var tag, field;
  while (pbf.pos < pbf.end) {
    tag = pbf.readVarint();
    field = tag >> 3;
    if (field == 1) name = pbf.readString();
    else if (field == 2) rawFeatures.push(pbf.readMessage());
    else if (field == 3) keys.push(pbf.readString());
    else if (field == 4) values.push(readValue(pbf.readMessage()));
    else if (field == 5) extent = pbf.readVarint();
    else pbf.skip(tag & 7);
  }
  return {
    name: name,
    extent: extent,
    features: rawFeatures.map(function(msg) {
      return readFeature(msg, keys, values);
    }).filter(Boolean)
  };
}

function readFeature(pbf, keys, values) {
  var id = null, type = 0, tags = null, geom = null;
  var tag, field;
  while (pbf.pos < pbf.end) {
    tag = pbf.readVarint();
    field = tag >> 3;
    if (field == 1) id = pbf.readVarint();
    else if (field == 2) tags = pbf.readPackedVarints();
    else if (field == 3) type = pbf.readVarint();
    else if (field == 4) geom = pbf.readPackedVarints();
    else pbf.skip(tag & 7);
  }
  if (type < 1 || type > 3 || !geom) return null;
  return {
    id: id,
    type: type,
    properties: readProperties(tags, keys, values),
    geometry: decodeGeometry(geom, type)
  };
}

function readProperties(tags, keys, values) {
  var properties = {};
  var key;
  for (var i = 0; tags && i < tags.length - 1; i += 2) {
    key = keys[tags[i]];
    if (key !== undefined && tags[i + 1] < values.length) {
      properties[key] = values[tags[i + 1]];
    }
  }
  return properties;
}

function readValue(pbf) {
  var val = null;
  var tag, field;
  while (pbf.pos < pbf.end) {
    tag = pbf.readVarint();
    field = tag >> 3;
    if (field == 1) val = pbf.readString();
    else if (field == 2) val = pbf.readFloat();
    else if (field == 3) val = pbf.readDouble();
    else if (field == 4) val = pbf.readSignedVarint(); // int64 (two's complement)
    else if (field == 5) val = pbf.readVarint();
    else if (field == 6) val = zigzag(pbf.readVarint());
    else if (field == 7) val = !!pbf.readVarint();
    else pbf.skip(tag & 7);
  }
  return val;
}

// Converts command-encoded geometry into paths
export function decodeGeometry(geom, type) {
  var paths = [];
  var path = null;
  var x = 0, y = 0;
  var i = 0, cmd, count, j;
  while (i < geom.length) {
    cmd = geom[i] & 7;
    count = geom[i] >>> 3;
    i++;
    if (cmd == 1 || cmd == 2) { // MoveTo, LineTo
      for (j = 0; j < count && i + 1 < geom.length; j++) {
        x += zigzag(geom[i++]);
        y += zigzag(geom[i++]);
        if (cmd == 1 && type != MVT_POINT) {
          path = [];
          paths.push(path);
        }
        if (type == MVT_POINT) {
          paths.push([[x, y]]);
        } else if (path) {
          path.push([x, y]);
        }
      }
    } else if (cmd == 7) { // ClosePath
      if (path && path.length > 0) {
        path.push(path[0].concat());
      }
    } else {
      break; // invalid command
    }
  }
  return paths;
}

// Groups the rings of an MVT polygon into polygons, each an array of rings
// (the first is the exterior ring). Exterior and interior rings wind in
// opposite directions; the first ring is exterior, which also handles
// version 1 tiles, which could wind either way.
export function groupMVTRings(rings) {
  var polygons = [];
  var exteriorSign = 0;
  var area, sign;
  for (var i = 0; i < rings.length; i++) {
    area = getRingArea(rings[i]);
    if (area === 0) continue;
    sign = area > 0 ? 1 : -1;
    if (exteriorSign === 0) exteriorSign = sign;
    if (sign == exteriorSign || polygons.length === 0) {
      polygons.push([rings[i]]);
    } else {
      polygons[polygons.length - 1].push(rings[i]);
    }
  }
  return polygons;
}

// Surveyor's formula, in tile coordinates
function getRingArea(ring) {
  var sum = 0;
  for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    sum += (ring[j][0] - ring[i][0]) * (ring[i][1] + ring[j][1]);
  }
  return sum / 2;
}

function zigzag(n) {
  return n % 2 === 1 ? -(n + 1) / 2 : n / 2;
}

// A minimal reader for the protobuf encoding of vector tiles
function PbfReader(bytes, start, end) {
  this.bytes = bytes;
  this.pos = start;
  this.end = end;
  this.view = null;
}

PbfReader.prototype = {
  readVarint: function() {
    var bytes = this.bytes;
    var val = 0, mult = 1, b;
    do {
      b = bytes[this.pos++];
      val += (b & 0x7f) * mult;
      mult *= 128;
    } while (b & 0x80);
    return val;
  },

  // int64 values are encoded as 64-bit two's complement varints
  readSignedVarint: function() {
    var val = this.readVarint();
    return val >= 9223372036854775808 ? val - 18446744073709551616 : val;
  },

  readLength: function() {
    var len = this.readVarint();
    var start = this.pos;
    this.pos += len;
    return start;
  },

  readMessage: function() {
    var start = this.readLength();
    var reader = new PbfReader(this.bytes, start, this.pos);
    reader.view = this.view;
    return reader;
  },

  readString: function() {
    var start = this.readLength();
    return decodeUtf8(this.bytes.subarray(start, this.pos));
  },

  readPackedVarints: function() {
    var end = this.readVarint() + this.pos;
    var arr = [];
    while (this.pos < end) arr.push(this.readVarint());
    return arr;
  },

  readFloat: function() {
    var val = this.getView().getFloat32(this.pos, true);
    this.pos += 4;
    return val;
  },

  readDouble: function() {
    var val = this.getView().getFloat64(this.pos, true);
    this.pos += 8;
    return val;
  },

  getView: function() {
    var b = this.bytes;
    return this.view || (this.view = new DataView(b.buffer, b.byteOffset, b.byteLength));
  },

  skip: function(wireType) {
    if (wireType === 0) this.readVarint();
    else if (wireType == 1) this.pos += 8;
    else if (wireType == 2) this.readLength();
    else if (wireType == 5) this.pos += 4;
    else throw new Error('Invalid vector tile');
  }
};

var utf8Decoder = null;
function decodeUtf8(bytes) {
  if (!utf8Decoder) utf8Decoder = new TextDecoder();
  return utf8Decoder.decode(bytes);
}
