import api from '../mapshaper.js';
import assert from 'assert';
import { getShapeHitTest } from '../src/gui/gui-shape-hit.mjs';
import { getCanvasDisplayStyle } from '../src/gui/gui-layer-styler.mjs';

function getCircleTest(records, points) {
  var lyr = {
    geometry_type: 'point',
    shapes: points.map(function(p) { return [p]; }),
    data: new api.internal.DataTable(records)
  };
  // one map unit to the pixel
  var ext = {getTransform: function() { return {mx: 1}; }};
  return getShapeHitTest({gui: {displayLayer: lyr, style: getCanvasDisplayStyle(lyr)}}, ext, 'info');
}

describe('gui-shape-hit.mjs', function () {
  it('large circles are hit up to their edges', function () {
    var test = getCircleTest([{r: 90}], [[0, 0]]);
    assert.deepEqual(test(40, 0).ids, [0]);
    assert.deepEqual(test(85, 0).ids, [0]);
    assert.deepEqual(test(120, 0).ids, []);
  });

  it('the smallest of overlapping circles is hit', function () {
    var test = getCircleTest([{r: 90}, {r: 20}], [[0, 0], [70, 0]]);
    assert.deepEqual(test(75, 0).ids, [1]);
    assert.deepEqual(test(-70, 0).ids, [0]);
  });

  it('circles with a radius of 0 are not hit', function () {
    var test = getCircleTest([{r: 5}, {r: 0}], [[0, 0], [200, 0]]);
    assert.deepEqual(test(200, 0).ids, []);
  });
});
