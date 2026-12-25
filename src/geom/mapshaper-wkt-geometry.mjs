import { roundToDigits2 } from '../geom/mapshaper-rounding';
import { stop } from '../utils/mapshaper-logging';
import utils from '../utils/mapshaper-utils';

// Conversion between WKT (well-known text) and GeoJSON geometry objects.
// These functions are available in JS expressions as format_wkt() and parse_wkt().

var geojsonTypes = [
  'Point', 'LineString', 'Polygon', 'MultiPoint', 'MultiLineString',
  'MultiPolygon', 'GeometryCollection'
];

// Number of levels of parentheses around the coordinates of each type
var nesting = {
  Point: 1,
  LineString: 1,
  MultiPoint: 1,
  Polygon: 2,
  MultiLineString: 2,
  MultiPolygon: 3
};

// geom: GeoJSON geometry object, or null
// decimals: (optional) round coordinates to this number of decimal places
// Returns a WKT string, or null if there is no geometry
export function formatWKT(geom, decimals) {
  if (geom === null || geom === undefined) return null;
  if (!geojsonTypes.includes(geom.type)) {
    stop('format_wkt() expected a GeoJSON geometry, like this.geometry');
  }
  if (decimals !== undefined && !(utils.isInteger(decimals) && decimals >= 0)) {
    stop('format_wkt() expected a non-negative integer number of decimals, received:', decimals);
  }
  return formatGeometry(geom, decimals);
}

function formatGeometry(geom, decimals) {
  var name = geom.type.toUpperCase();
  if (geom.type == 'GeometryCollection') {
    if (!geom.geometries.length) return name + ' EMPTY';
    return name + ' (' + geom.geometries.map(function(o) {
      return formatGeometry(o, decimals);
    }).join(', ') + ')';
  }
  var coords = geom.coordinates;
  if (!coords || !coords.length) return name + ' EMPTY';
  // A point is written like a list containing one position
  if (geom.type == 'Point') coords = [coords];
  var hasZ = getFirstPosition(coords).length > 2;
  return name + (hasZ ? ' Z ' : ' ') + formatList(coords, hasZ ? 3 : 2, decimals);
}

function getFirstPosition(coords) {
  while (Array.isArray(coords[0])) coords = coords[0];
  return coords;
}

function formatList(arr, dims, decimals) {
  return '(' + arr.map(function(item) {
    return Array.isArray(item[0]) ?
      formatList(item, dims, decimals) :
      formatPosition(item, dims, decimals);
  }).join(', ') + ')';
}

function formatPosition(p, dims, decimals) {
  var str = '';
  for (var i=0; i<dims; i++) {
    // Z may be missing from some positions
    var val = i < p.length ? p[i] : 0;
    if (i > 0) str += ' ';
    str += decimals === undefined ? val : roundToDigits2(val, decimals);
  }
  return str;
}

// str: WKT string (an EWKT prefix, like "SRID=4326;", is accepted and ignored)
// Returns a GeoJSON geometry object, or null if the string is empty or if it
// represents an empty geometry, like "POINT EMPTY"
// M values are discarded, because GeoJSON doesn't support them.
export function parseWKT(str) {
  if (str === null || str === undefined) return null;
  if (!utils.isString(str)) {
    stop('parse_wkt() expected a string, received:', str);
  }
  if (!str.trim()) return null;
  var tokens = str.replace(/^\s*SRID\s*=\s*\d+\s*;/i, '').match(/[(),]|[^\s(),]+/g) || [];
  var i = 0;
  var geom = readGeometry();
  if (i < tokens.length) fail();
  return geom;

  function fail() {
    stop('Unable to parse WKT geometry:', str.length > 60 ? str.substr(0, 60) + '...' : str);
  }

  function accept(token) {
    if (tokens[i] !== token) return false;
    i++;
    return true;
  }

  function expect(token) {
    if (!accept(token)) fail();
  }

  function acceptWord(rxp) {
    if (!rxp.test(tokens[i] || '')) return null;
    return tokens[i++].toUpperCase();
  }

  function readGeometry() {
    var word = acceptWord(/^[a-z]+$/i);
    if (!word) fail();
    var type = findType(word);
    var dims = '';
    if (!type) {
      // the dimension can be attached to the type, e.g. POINTZ
      dims = /(ZM|Z|M)$/.exec(word)?.[0] || '';
      type = dims && findType(word.slice(0, -dims.length));
    }
    if (!type) stop('Unsupported WKT geometry type:', word);
    if (!dims) dims = acceptWord(/^(z|m|zm)$/i) || '';
    if (acceptWord(/^empty$/i)) return null;
    if (type == 'GeometryCollection') {
      return {type: type, geometries: readList(readGeometry).filter(Boolean)};
    }
    var coords = readNestedList(nesting[type], type == 'MultiPoint', dims);
    if (type == 'Point') {
      if (coords.length != 1) fail();
      coords = coords[0];
    }
    // coords are empty if every part is empty, e.g. MULTIPOLYGON (EMPTY)
    return coords.length > 0 ? {type: type, coordinates: coords} : null;
  }

  // Returns an array containing one or more comma-separated items
  function readList(readItem) {
    var arr = [];
    expect('(');
    do {
      arr.push(readItem());
    } while (accept(','));
    expect(')');
    return arr;
  }

  function readNestedList(depth, isMultiPoint, dims) {
    return readList(function() {
      if ((depth > 1 || isMultiPoint) && acceptWord(/^empty$/i)) return null;
      if (depth > 1) return readNestedList(depth - 1, false, dims);
      // points in a multipoint may have parentheses: ((1 2), (3 4)) or (1 2, 3 4)
      var hasParens = isMultiPoint && accept('(');
      var p = readPosition(dims);
      if (hasParens) expect(')');
      return p;
    }).filter(Boolean);
  }

  function readPosition(dims) {
    var p = [];
    while (i < tokens.length && !/^[(),]$/.test(tokens[i])) {
      p.push(Number(tokens[i++]));
    }
    var expected = dims ? 2 + dims.length : 0;
    if (p.length < 2 || p.length > 4 || expected && p.length != expected || !p.every(isFinite)) {
      fail();
    }
    // remove M
    return dims == 'M' ? p.slice(0, 2) : p.slice(0, 3);
  }
}

function findType(word) {
  return geojsonTypes.find(function(type) {
    return type.toUpperCase() == word;
  });
}
