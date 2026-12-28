import { getMeasuredTextWidth } from './svg-label-metrics';

// Aligns the lines of a label (label-align=) without moving the label.
//
// text-anchor can't be used for this, because it also sets the label's position: changing
// it moves the text by half or all of its width. So x is moved by the same amount in the
// other direction. This depends on the width of the text (see svg-label-metrics.mjs). If
// the text can't be measured, the lines are still aligned, but the label moves.
//
// See docs/development/label-tool-design.md.

// How far to the left of x the text sits, as a fraction of its own width
var anchorOffsets = {start: 0, middle: 0.5, end: 1};

var alignAnchors = {left: 'start', center: 'middle', right: 'end'};

export function parseLabelAlign(str) {
  var align = String(str).trim().toLowerCase();
  return align in alignAnchors ? align : null;
}

// The text-anchor an alignment is rendered as, or null if there isn't one --
// an unset property, or a value that reached the record from an expression or
// a data file rather than through the commands, which reject one.
export function getAlignmentAnchor(align) {
  var parsed = align ? parseLabelAlign(align) : null;
  return parsed ? alignAnchors[parsed] : null;
}

// How far x has to move to leave the block where it was, in px. Zero unless
// the record carries an alignment that disagrees with the anchor its position
// implies and a measurement to work from.
//
// @positionAnchor is supplied by the caller rather than read from the record,
// partly to keep this module out of a cycle with the position table in
// svg-properties.mjs, and partly because the comparison is against the anchor
// the *position* implies: an explicit text-anchor is the thing label-align
// replaces, so treating it as where the block belongs would hold the label in
// a place it was never drawn.
export function getAlignmentShift(rec, positionAnchor) {
  var anchor = getAlignmentAnchor(rec && rec['label-align']);
  var width;
  if (!anchor || anchor == positionAnchor) return 0;
  width = getMeasuredTextWidth(rec);
  if (!width) return 0;
  return (anchorOffsets[anchor] - anchorOffsets[positionAnchor]) * width;
}

// Re-exported so that a reader of the shift can ask the same question about
// the width it depends on.
export { getMeasuredTextWidth };
