import { decodeImage, fetchWithRetries } from './mapshaper-tile-fetch';
import { encodePng } from '../svg/mapshaper-svg';
import { warn } from '../utils/mapshaper-logging';

// Icons from the sprite of a MapLibre style
// (https://maplibre.org/maplibre-style-spec/sprite/): a PNG sheet of icons,
// and a JSON index of where each icon is on the sheet. The @2x sheets are
// used, which match the pixel ratio of PNG output.

var SPRITE_RETRIES = 1;

// The sprite property of a style (a URL, or an array of {id, url}) ->
// [{id, url}], with URLs resolved relative to @styleUrl
export function getSpriteSources(sprite, styleUrl) {
  var list = Array.isArray(sprite) ? sprite : sprite ? [{id: 'default', url: sprite}] : [];
  return list.map(function(o) {
    return {id: o.id, url: styleUrl ? new URL(o.url, styleUrl).href : o.url};
  });
}

// 'https://example.com/sprite?key=abc', '.json' ->
// 'https://example.com/sprite@2x.json?key=abc'
export function getSpriteFileUrl(url, ext) {
  var i = url.indexOf('?');
  return i > -1 ? url.slice(0, i) + '@2x' + ext + url.slice(i) : url + '@2x' + ext;
}

// Returns a Sprite, or null (with a warning) if no sheet could be loaded
export async function loadSprite(sprite, styleUrl, signal) {
  var sources = getSpriteSources(sprite, styleUrl);
  var sheets = await Promise.all(sources.map(function(src) {
    return loadSpriteSheet(src, signal);
  }));
  sheets = sheets.filter(Boolean);
  return sheets.length > 0 ? new Sprite(sheets) : null;
}

async function loadSpriteSheet(src, signal) {
  var index, image, err;
  index = await fetchWithRetries(getSpriteFileUrl(src.url, '.json'), null, SPRITE_RETRIES, signal, function(resp) {
    return resp.json();
  });
  if (index && !index.error) {
    image = await fetchWithRetries(getSpriteFileUrl(src.url, '.png'), null, SPRITE_RETRIES, signal, async function(resp) {
      return decodeImage(await resp.arrayBuffer());
    });
  }
  if (signal && signal.aborted) return null;
  if (!image || image.error) {
    err = index && index.error || image && image.error;
    warn('Unable to load icons from ' + src.url + (err ? ' (' + err + ')' : '') + '; symbols are drawn without them');
    return null;
  }
  return {id: src.id, index: index, image: image};
}

// @sheets [{id, index, image: {rgba, width, height}}]
export function Sprite(sheets) {
  var cache = new Map();

  // Returns {href, width, height, sdf} (size in CSS pixels), or null if the
  // sprite has no icon named @name
  this.getIcon = function(name) {
    if (!cache.has(name)) cache.set(name, makeIcon(name));
    return cache.get(name);
  };

  function makeIcon(name) {
    var found = findSpriteImage(sheets, name);
    var e, pixels, ratio;
    if (!found) return null;
    e = found.entry;
    pixels = cropImage(found.sheet.image, e.x, e.y, e.width, e.height);
    if (!pixels) return null;
    ratio = e.pixelRatio > 0 ? e.pixelRatio : 1;
    return {
      href: 'data:image/png;base64,' + encodePng({pixels: pixels, width: e.width, height: e.height}),
      width: e.width / ratio,
      height: e.height / ratio,
      sdf: !!e.sdf
    };
  }
}

// Icons of a sheet other than the default sheet are named "<sheet id>:<name>"
export function findSpriteImage(sheets, name) {
  var sheet, key;
  for (var i = 0; i < sheets.length; i++) {
    sheet = sheets[i];
    if (sheet.id == 'default') {
      key = name;
    } else if (name.indexOf(sheet.id + ':') === 0) {
      key = name.slice(sheet.id.length + 1);
    } else {
      continue;
    }
    if (sheet.index && Object.prototype.hasOwnProperty.call(sheet.index, key)) {
      return {sheet: sheet, entry: sheet.index[key]};
    }
  }
  return null;
}

// RGBA pixels of a rectangle of @image, or null if it is not inside the image
export function cropImage(image, x, y, w, h) {
  var out, row;
  if (!(w > 0 && h > 0 && x >= 0 && y >= 0 && x + w <= image.width && y + h <= image.height)) return null;
  out = new Uint8ClampedArray(w * h * 4);
  for (row = 0; row < h; row++) {
    out.set(image.rgba.subarray(((y + row) * image.width + x) * 4, ((y + row) * image.width + x + w) * 4), row * w * 4);
  }
  return out;
}
