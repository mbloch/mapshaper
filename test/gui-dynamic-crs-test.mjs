import assert from 'assert';
import api from '../mapshaper.js';
import {
  getDisplayProjectionTransform,
  projectArcsForDisplay,
  projectPointsForDisplay
} from '../src/gui/gui-dynamic-crs';

var internal = api.internal;

describe('gui-dynamic-crs', function() {

  // ED50 and WGS 84 are more than 100 meters apart in Paris
  it('points and paths get the same datum shift on a basemap', function() {
    var ed50 = internal.parseCrsString('EPSG:4230');
    var webmerc = internal.parseCrsString('webmercator');
    var arcs = new internal.ArcCollection([[[2.35, 48.85], [2.36, 48.86]]]);
    var points = {geometry_type: 'point', shapes: [[[2.35, 48.85]]]};
    var expected = [261457.697, 6249293.007]; // from GDAL
    assertClose(projectArcsForDisplay(arcs, ed50, webmerc).toArray()[0][0], expected);
    assertClose(projectPointsForDisplay(points, ed50, webmerc).shapes[0][0], expected);
    assertClose(getDisplayProjectionTransform(ed50, webmerc)(2.35, 48.85), expected);
  });

  function assertClose(p, expected) {
    var dist = Math.hypot(p[0] - expected[0], p[1] - expected[1]);
    assert(dist < 0.01, 'off by ' + dist);
  }
});
