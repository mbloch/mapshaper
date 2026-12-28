import { isSvgNumber } from './svg-properties';

// A halo is a stroke around a label's text, drawn beneath it. Properties:
//
//   halo-width    how far the halo extends past the edge of the glyphs, in px.
//                 There is no halo unless this is above 0.
//   halo-color    default is white
//   halo-opacity  0-1, separate from the opacity of the text
//
// (stroke, stroke-width and stroke-opacity aren't used, because they also apply to a
// label's icon.)
//
// The stroke is twice as wide as halo-width, because its inner half is hidden by the
// text. The GUI draws it as the text's own stroke, using paint-order. Exported files
// have a second copy of the text instead (see splitLabelHalos()).

export var DEFAULT_HALO_COLOR = '#ffffff';
var HALO_PAINT_ORDER = 'stroke fill';

// The properties of the text element that belong to the halo once it has one.
// The label's own stroke properties are among them: a halo is the text's
// stroke, and a dash pattern or a second colour meant for the letters has
// nowhere left to go.
var HALO_STROKE_PROPERTIES = ['stroke', 'stroke-width', 'stroke-opacity',
  'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'paint-order'];

export function labelHasHalo(rec) {
  return !!rec && rec['halo-width'] > 0;
}

// Paints @rec's halo on @o, a rendered <text> element, and returns it.
// Leaves @o alone when the label has no halo, so that labels without one
// render exactly as they did before halos existed.
export function applyLabelHalo(o, rec) {
  var props, opacity;
  if (!labelHasHalo(rec)) return o;
  props = o.properties || (o.properties = {});
  HALO_STROKE_PROPERTIES.forEach(function(k) {
    delete props[k];
  });
  props.stroke = rec['halo-color'] || DEFAULT_HALO_COLOR;
  props['stroke-width'] = rec['halo-width'] * 2;
  opacity = rec['halo-opacity'];
  if (isSvgNumber(opacity) && Number(opacity) < 1) {
    props['stroke-opacity'] = Number(opacity);
  }
  // Round, because the default miter join puts spikes on the sharp corners of
  // letters like M and V, which read as blemishes at any halo width.
  props['stroke-linejoin'] = 'round';
  props['paint-order'] = HALO_PAINT_ORDER;
  return o;
}

// Replaces each <text> that has a halo with a group: a stroked copy of the text, and the
// text itself on top, without a stroke. Returns @o, or the group that replaces it if @o
// is a label with a halo.
//
// This is used instead of paint-order, which Illustrator and Figma ignore. Chrome and
// Safari draw one glyph at a time, so where letters overlap, a paint-order halo covers
// the letters next to it.
//
// The copy has no fill, and uses opacity because Illustrator ignores stroke-opacity.
// The label's transform and opacity are moved to the group, so the text and halo fade
// together. (Illustrator's GPU preview still draws overlapping halos too dark; see
// docs/development/label-tool-design.md.)
export function splitLabelHalos(o) {
  if (!o) return o;
  if (o.tag == 'text' && isHaloText(o)) return splitHalo(o);
  if (o.children) {
    for (var i = 0; i < o.children.length; i++) {
      o.children[i] = splitLabelHalos(o.children[i]);
    }
  }
  return o;
}

function isHaloText(o) {
  return !!o.properties && o.properties['paint-order'] == HALO_PAINT_ORDER;
}

function splitHalo(text) {
  var halo = cloneSvgObject(text);
  var group = {tag: 'g', properties: {}, children: [halo, text]};
  moveProperty(text.properties, group.properties, 'transform');
  moveProperty(text.properties, group.properties, 'opacity');
  delete halo.properties.transform;
  delete halo.properties.opacity;
  delete halo.properties['paint-order'];
  delete halo.properties['fill-opacity'];
  halo.properties.fill = 'none';
  if ('stroke-opacity' in halo.properties) {
    halo.properties.opacity = halo.properties['stroke-opacity'];
    delete halo.properties['stroke-opacity'];
  }
  HALO_STROKE_PROPERTIES.forEach(function(k) {
    delete text.properties[k];
  });
  return group;
}

function moveProperty(src, dest, k) {
  if (k in src) {
    dest[k] = src[k];
    delete src[k];
  }
}

function cloneSvgObject(o) {
  var copy = {tag: o.tag};
  if ('value' in o) copy.value = o.value;
  if (o.properties) copy.properties = Object.assign({}, o.properties);
  if (o.children) copy.children = o.children.map(cloneSvgObject);
  return copy;
}
