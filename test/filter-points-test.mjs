import assert from 'assert';
import api from '../mapshaper.js';

describe('-filter-points', function () {
  async function getIds(points) {
    var input = {
      type: 'FeatureCollection',
      features: points.map(function(p, i) {
        return {
          type: 'Feature',
          properties: {id: i},
          geometry: p && {type: 'Point', coordinates: p}
        };
      })
    };
    var out = await api.applyCommands('-i a.json -filter-points group-interval=2 -o', {'a.json': input});
    return (JSON.parse(out['a.json']).features || []).map(function(feat) {
      assert.deepEqual(feat.geometry.coordinates, points[feat.properties.id]);
      return feat.properties.id;
    });
  }

  it('removes points that are far from other points', async function() {
    assert.deepEqual(await getIds([[1000, 0], [1050, 50], [1001, 0], [1000, 1]]), [0, 2, 3]);
  })

  it('features with null geometry do not affect other features', async function() {
    assert.deepEqual(await getIds([null, [1000, 0], [1050, 50], null, [1001, 0], [1000, 1]]), [1, 4, 5]);
  })

  it('points with identical coordinates are treated the same', async function() {
    assert.deepEqual(await getIds([[1000, 0], [1000, 0], [1001, 0], [1000, 1], [1050, 50], [1050, 50]]), [0, 1, 2, 3]);
  })

  it('no groups', async function() {
    assert.deepEqual(await getIds([[1000, 0], null]), []);
  })
})
