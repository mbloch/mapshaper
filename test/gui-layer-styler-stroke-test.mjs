import api from '../mapshaper.js';
import assert from 'assert';
import {
  getCanvasDisplayStyle, layerHasDrawableStyle
} from '../src/gui/gui-layer-styler.mjs';

function makeLayer(records) {
  return {geometry_type: 'polyline', data: new api.internal.DataTable(records)};
}

// The canvas styler mutates one style object from shape to shape (see
// drawStyledPaths() in gui-canvas.mjs), so each case styles every shape in
// turn with the same object.
function styleShapes(records) {
  var lyr = makeLayer(records);
  var base = getCanvasDisplayStyle(lyr);
  var drawStyle = Object.assign({}, base);
  return records.map(function(rec, i) {
    base.styler(drawStyle, i);
    return {strokeColor: drawStyle.strokeColor, strokeWidth: drawStyle.strokeWidth};
  });
}

describe('canvas stroke defaults', function() {
  it('keeps compact basemap batches in drawing order, even if an edited style ID repeats', function() {
    var lyr = makeLayer([
      {style_layer: 'casing', stroke: 'black', 'stroke-opacity': 0.5},
      {style_layer: 'casing', stroke: 'black', 'stroke-opacity': null},
      {style_layer: 'line', stroke: 'white', 'stroke-opacity': null},
      {style_layer: 'line', stroke: 'white', 'stroke-opacity': null}
    ]);
    // An ordinary data field with the same name doesn't affect batching.
    assert.equal(getCanvasDisplayStyle(lyr).forEachStyleRun, undefined);
    lyr.batch_field = 'style_layer';
    var base = getCanvasDisplayStyle(lyr);
    var style = Object.assign({}, base);
    base.styler(style, 0);
    assert.equal(style.strokeOpacity, 0.5);
    base.styler(style, 1);
    assert.strictEqual(style.strokeOpacity, undefined);
    lyr.data.getRecordAt(3).style_layer = 'casing';
    var runs = [];
    base.forEachStyleRun((start, end) => runs.push([start, end]));
    assert.deepEqual(runs, [[0, 2], [2, 3], [3, 4]]);
  });

  it('draws a stroke with no width 1px wide, in a layer whose other shapes have widths', function() {
    var out = styleShapes([{stroke: '#ef6f6f', 'stroke-width': 3}, {stroke: '#000000'}]);
    assert.deepEqual(out[1], {strokeColor: '#000000', strokeWidth: 1});
  });

  it('does not carry a default width over to a shape with no stroke', function() {
    var out = styleShapes([{stroke: 'red'}, {}]);
    assert.deepEqual(out[0], {strokeColor: 'red', strokeWidth: 1});
    assert.equal(out[1].strokeColor, undefined);
    assert.ok(!out[1].strokeWidth);
  });

  it('draws a width with no stroke in black, and does not carry the black over', function() {
    var out = styleShapes([{'stroke-width': 2}, {}]);
    assert.deepEqual(out[0], {strokeColor: 'black', strokeWidth: 2});
    assert.equal(out[1].strokeColor, undefined);
    assert.ok(!out[1].strokeWidth);
  });

  it('keeps a width of 0', function() {
    var out = styleShapes([{stroke: 'red', 'stroke-width': 0}]);
    assert.deepEqual(out[0], {strokeColor: 'red', strokeWidth: 0});
  });

  it('treats entirely unset style columns as unstyled', function() {
    var lyr = makeLayer([
      {stroke: undefined, 'stroke-width': undefined},
      {stroke: undefined, 'stroke-width': undefined}
    ]);
    assert.equal(layerHasDrawableStyle(lyr), false);
  });

  it('keeps a layer styled when a later shape has style values', function() {
    var lyr = makeLayer([
      {stroke: undefined, 'stroke-width': undefined},
      {stroke: 'red', 'stroke-width': 2}
    ]);
    assert.equal(layerHasDrawableStyle(lyr), true);
  });
});
