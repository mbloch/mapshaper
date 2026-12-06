// A TrueType font that has every character and draws each one as nothing, with
// no width. Set after another font in a stack, it is what the characters that
// font lacks fall back to, so text measured in the stack is as wide as the
// part the first font can draw: zero means the font has none of it.
//
// It is built here rather than shipped as a file because it is a few hundred
// bytes of tables. Browsers check a downloaded font's tables before using it
// (Chrome with OTS), so every table a TrueType font needs is present and
// consistent, though only cmap, hmtx and maxp matter to what it draws.
//
// cmap format 13 maps a whole range of characters to one glyph, which is what
// lets two glyphs cover all of Unicode. The surrogate range is left out
// because those are not characters.
export function makeBlankFont() {
  var tables = {
    'OS/2': makeOS2(),
    cmap: makeCmap([[0, 0xD7FF], [0xE000, 0x10FFFF]]),
    // No outlines, but OTS rejects a table with no bytes
    glyf: [u32(0)],
    head: makeHead(),
    hhea: makeHhea(),
    hmtx: [u16(0), i16(0), u16(0), i16(0)],
    loca: [u16(0), u16(0), u16(0)],
    maxp: makeMaxp(),
    name: makeName(['Mapshaper Blank', 'Regular', 'Mapshaper Blank',
      'Mapshaper Blank', 'Version 1.0', 'MapshaperBlank']),
    post: makePost()
  };
  return buildFont(tables);
}

var UNITS_PER_EM = 1000;
var ASCENT = 800;
var DESCENT = 200;
var GLYPH_COUNT = 2;

function makeHead() {
  return [
    u32(0x00010000), u32(0x00010000), // version, fontRevision
    u32(0), // checkSumAdjustment, set once the font is assembled
    u32(0x5F0F3CF5), // magicNumber
    u16(0x0003), // flags: baseline and left side bearing at 0
    u16(UNITS_PER_EM),
    u32(0), u32(0), u32(0), u32(0), // created, modified
    i16(0), i16(0), i16(0), i16(0), // xMin, yMin, xMax, yMax
    u16(0), // macStyle
    u16(8), // lowestRecPPEM
    i16(2), // fontDirectionHint
    i16(0), // indexToLocFormat: short offsets
    i16(0) // glyphDataFormat
  ];
}

function makeHhea() {
  return [
    u32(0x00010000),
    i16(ASCENT), i16(-DESCENT), i16(0), // ascender, descender, lineGap
    u16(0), // advanceWidthMax
    i16(0), i16(0), i16(0), // minLeftSideBearing, minRightSideBearing, xMaxExtent
    i16(1), i16(0), i16(0), // caretSlopeRise, caretSlopeRun, caretOffset
    i16(0), i16(0), i16(0), i16(0), // reserved
    i16(0), // metricDataFormat
    u16(GLYPH_COUNT) // numberOfHMetrics
  ];
}

function makeMaxp() {
  return [
    u32(0x00010000),
    u16(GLYPH_COUNT),
    u16(0), u16(0), u16(0), u16(0), // points, contours, composite points and contours
    u16(2), // maxZones
    u16(0), u16(0), u16(0), u16(0), u16(0), u16(0), u16(0), u16(0)
  ];
}

function makeOS2() {
  return [
    u16(4), // version
    i16(0), // xAvgCharWidth
    u16(400), u16(5), // usWeightClass, usWidthClass
    u16(0), // fsType: installable
    i16(650), i16(600), i16(0), i16(75), // subscript size and offset
    i16(650), i16(600), i16(0), i16(350), // superscript size and offset
    i16(50), i16(250), // strikeout size and position
    i16(0), // sFamilyClass
    u32(0), u32(0), u16(0), // panose
    u32(0), u32(0), u32(0), u32(0), // ulUnicodeRange1-4
    u8(78), u8(79), u8(78), u8(69), // achVendID "NONE"
    u16(0x0040), // fsSelection: regular
    u16(0), u16(0xFFFF), // usFirstCharIndex, usLastCharIndex
    i16(ASCENT), i16(-DESCENT), i16(0), // sTypoAscender, sTypoDescender, sTypoLineGap
    u16(ASCENT), u16(DESCENT), // usWinAscent, usWinDescent
    u32(1), u32(0), // ulCodePageRange1-2
    i16(0), i16(0), // sxHeight, sCapHeight
    u16(0), u16(32), u16(0) // usDefaultChar, usBreakChar, usMaxContext
  ];
}

// One subtable, Windows Unicode full repertoire (3, 10), mapping each range
// to glyph 1
function makeCmap(ranges) {
  var parts = [
    u16(0), u16(1), // version, numTables
    u16(3), u16(10), u32(12), // platformID, encodingID, offset
    u16(13), u16(0), // format, reserved
    u32(16 + ranges.length * 12), // length
    u32(0), // language
    u32(ranges.length)
  ];
  ranges.forEach(function(range) {
    parts.push(u32(range[0]), u32(range[1]), u32(1));
  });
  return parts;
}

// Windows English names, in nameID order from 1
function makeName(strings) {
  var count = strings.length;
  var parts = [u16(0), u16(count), u16(6 + count * 12)];
  var offset = 0;
  var data = [];
  strings.forEach(function(str, i) {
    var bytes = utf16be(str);
    parts.push(u16(3), u16(1), u16(0x409), u16(i + 1), u16(bytes.length), u16(offset));
    offset += bytes.length;
    data.push(bytes);
  });
  return parts.concat(data);
}

function makePost() {
  return [
    u32(0x00030000), // version 3: no glyph names
    u32(0), // italicAngle
    i16(-100), i16(50), // underlinePosition, underlineThickness
    u32(0), // isFixedPitch
    u32(0), u32(0), u32(0), u32(0) // memory usage
  ];
}

// Tables in tag order, each starting on a four-byte boundary, as the sfnt
// format requires
function buildFont(tables) {
  var tags = Object.keys(tables).sort();
  var data = tags.map(function(tag) { return concatBytes(tables[tag]); });
  var dirSize = 12 + tags.length * 16;
  var size = dirSize;
  var offsets = data.map(function(bytes) {
    var offset = size;
    size += padLength(bytes.length);
    return offset;
  });
  var font = new Uint8Array(size);
  var view = new DataView(font.buffer);
  var log2 = Math.floor(Math.log2(tags.length));
  var searchRange = Math.pow(2, log2) * 16;
  var headOffset;
  view.setUint32(0, 0x00010000);
  view.setUint16(4, tags.length);
  view.setUint16(6, searchRange);
  view.setUint16(8, log2);
  view.setUint16(10, tags.length * 16 - searchRange);
  tags.forEach(function(tag, i) {
    var entry = 12 + i * 16;
    font.set(data[i], offsets[i]);
    for (var j = 0; j < 4; j++) view.setUint8(entry + j, tag.charCodeAt(j));
    view.setUint32(entry + 4, checksum(font, offsets[i], padLength(data[i].length)));
    view.setUint32(entry + 8, offsets[i]);
    view.setUint32(entry + 12, data[i].length);
    if (tag == 'head') headOffset = offsets[i];
  });
  view.setUint32(headOffset + 8, (0xB1B0AFBA - checksum(font, 0, size)) >>> 0);
  return font.buffer;
}

function checksum(bytes, start, length) {
  var view = new DataView(bytes.buffer);
  var sum = 0;
  for (var i = start; i < start + length; i += 4) {
    sum = (sum + view.getUint32(i)) >>> 0;
  }
  return sum;
}

function padLength(n) {
  return (n + 3) & ~3;
}

function concatBytes(parts) {
  var length = parts.reduce(function(sum, part) { return sum + part.length; }, 0);
  var bytes = new Uint8Array(length);
  var offset = 0;
  parts.forEach(function(part) {
    bytes.set(part, offset);
    offset += part.length;
  });
  return bytes;
}

function u8(n) {
  return [n & 0xFF];
}

function u16(n) {
  return [(n >> 8) & 0xFF, n & 0xFF];
}

function i16(n) {
  return u16(n & 0xFFFF);
}

function u32(n) {
  return [(n >>> 24) & 0xFF, (n >>> 16) & 0xFF, (n >>> 8) & 0xFF, n & 0xFF];
}

function utf16be(str) {
  var bytes = [];
  for (var i = 0; i < str.length; i++) {
    bytes.push.apply(bytes, u16(str.charCodeAt(i)));
  }
  return bytes;
}
