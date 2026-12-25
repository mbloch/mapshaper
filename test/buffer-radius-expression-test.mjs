import assert from 'assert';
import api from '../mapshaper.js';

function square(x, y, size) {
  return [[x, y], [x, y + size], [x + size, y + size], [x + size, y], [x, y]];
}

function feature(type, coordinates, properties) {
  return {type: 'Feature', properties: properties || {}, geometry: {type, coordinates}};
}

async function run(cmd, features) {
  var out = await api.applyCommands('-i in.json ' + cmd + ' -o out.json', {
    'in.json': {type: 'FeatureCollection', features}
  });
  var json = JSON.parse(out['out.json']);
  return json.features || json.geometries;
}

describe('-buffer radius expressions', function() {
  // projected-looking coordinates, no CRS
  var squares = [
    feature('Polygon', [square(1000, 1000, 10)], {r: 5}),
    feature('Polygon', [square(2000, 1000, 100)], {r: 50})
  ];

  // Compare a radius expression with the same values assigned to a field first
  async function sameAsField(expr, features, opts, before) {
    var pre = before || '';
    var a = await run(`${pre} -buffer "${expr}" ${opts || ''} -filter-fields`, features);
    var b = await run(`${pre} -each "R = ${expr}" -buffer R ${opts || ''} -filter-fields`, features);
    assert(b.every(Boolean));
    assert.deepEqual(a, b);
  }

  it('this.area works with polygons', async function() {
    await sameAsField('Math.sqrt(this.area) / 2', squares);
    var out = await run('-buffer "Math.sqrt(this.area) / 2" -each "w = this.width"', squares);
    assert.deepEqual(out.map(o => Math.round(o.properties.w)), [20, 200]);
  })

  it('negative distances', async function() {
    await sameAsField('-Math.sqrt(this.area) / 10', squares);
  })

  it('topological option', async function() {
    await sameAsField('Math.sqrt(this.area) / 2', squares, 'topological');
  })

  it('this.length works with polylines', async function() {
    var lines = [
      feature('LineString', [[1000, 1000], [1000, 1100]]),
      feature('LineString', [[2000, 1000], [2000, 1020], [2020, 1020]])
    ];
    await sameAsField('this.length / 10', lines);
    await sameAsField('this.length / 10', lines, 'left');
    await sameAsField('this.length / 10', lines, 'offset-left');
  })

  it('lat-long polygons', async function() {
    var features = [
      feature('Polygon', [square(10, 40, 0.01)]),
      feature('Polygon', [square(11, 40, 0.1)])
    ];
    await sameAsField('Math.sqrt(this.area) / 2', features);
  })

  it('geodesic option uses the geometry of the original projected features', async function() {
    var features = [
      feature('Polygon', [square(10, 60, 0.01)]),
      feature('Polygon', [square(11, 60, 0.1)])
    ];
    await sameAsField('this.width / 2', features, 'geodesic', '-proj webmercator');
  })

  it('polygons that need repair before buffering', async function() {
    // figure-eight
    var bowtie = feature('Polygon', [[[1000, 1000], [1000, 1100], [1100, 1000], [1100, 1120], [1000, 1000]]]);
    await sameAsField('this.width / 10', [bowtie, squares[1]]);
  })

  it('field names, units and null geometry still work', async function() {
    var out = await run('-buffer r -each "w = this.width"', squares);
    assert.deepEqual(out.map(o => Math.round(o.properties.w)), [20, 200]);
    var points = [
      feature('Point', [10, 40], {km: 1}),
      {type: 'Feature', properties: {km: 1}, geometry: null},
      feature('Point', [11, 40], {km: 2})
    ];
    out = await run('-buffer "km + \'km\'" -each "a = Math.round(this.area / 1e5)"', points);
    assert.deepEqual(out.map(o => o.properties.a), [31, 0, 126]);
  })
})
