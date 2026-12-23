import api from '../mapshaper.js';
import assert from 'assert';
import {
  detectSizeScale, formatSizeScaleCommand, getDefaultSizeScale, getLayerSizeScale,
  getReferenceValue, getScaledRadius, getSizeFields, getUndrawnCount, layerNeedsStarterStyle,
  setLayerSizeScale, setSizeField, setSizeNegative, setSizeRadius, setSizeValue
} from '../src/gui/gui-size-scale-model.mjs';

function pointLayer(records) {
  return {
    geometry_type: 'point',
    shapes: records.map(function(rec, i) { return [[i, i]]; }),
    data: new api.internal.DataTable(records)
  };
}

function getCities() {
  return pointLayer([
    {name: 'a', lon: 1, pop: 100, chg: -5},
    {name: 'b', lon: 2, pop: 400, chg: 3},
    {name: 'c', lon: 3, pop: null, chg: 1},
    {name: 'd', lon: 4, pop: -50, chg: null},
    {name: 'e', lon: 5, pop: 1600, chg: 9},
    {name: 'f', lon: 6, pop: 0, chg: 2}
  ]);
}

async function run(lyr, cmd) {
  var features = lyr.data.getRecords().map(function(rec, i) {
    return {type: 'Feature', properties: rec, geometry: {type: 'Point', coordinates: [i, i]}};
  });
  var out = await api.applyCommands('-i in.json ' + cmd + ' -o out.json',
    {'in.json': JSON.stringify({type: 'FeatureCollection', features: features})});
  return JSON.parse(out['out.json']).features.map(function(feat) { return feat.properties; });
}

describe('gui-size-scale-model.mjs', function () {
  it('getSizeFields() leaves out text and style fields', function () {
    var lyr = pointLayer([{name: 'a', pop: 3, r: 4, 'stroke-width': 1, 'fill-opacity': 0.5}]);
    assert.deepEqual(getSizeFields(lyr), ['pop']);
    assert.deepEqual(getSizeFields({geometry_type: 'point', shapes: []}), []);
  });

  it('the default scale passes over coordinates and ids', function () {
    assert.deepEqual(getDefaultSizeScale(getCities()),
      {field: 'pop', radius: 20, value: null, negative: 'hide'});
    assert.equal(getDefaultSizeScale(pointLayer([{id: 1, name: 'a'}])).field, 'id');
    assert.equal(getDefaultSizeScale(pointLayer([{name: 'a'}])), null);
  });

  it('a field with only negative values is sized by absolute value', function () {
    var lyr = pointLayer([{loss: -4}, {loss: -16}]);
    var scale = getDefaultSizeScale(lyr);
    assert.equal(scale.negative, 'abs');
    assert.equal(getReferenceValue(scale, lyr), 16);
  });

  it('area is in proportion to the value', function () {
    var scale = {field: 'pop', radius: 20, value: null, negative: 'hide'};
    assert.equal(getScaledRadius(1600, scale, 1600), 20);
    assert.equal(getScaledRadius(400, scale, 1600), 10);
    [0, -400, null, undefined, 'x', NaN].forEach(function(val) {
      assert.equal(getScaledRadius(val, scale, 1600), 0);
    });
    assert.equal(getScaledRadius(-400, setSizeNegative(scale, 'abs'), 1600), 10);
  });

  it('getUndrawnCount()', function () {
    var scale = getDefaultSizeScale(getCities());
    assert.equal(getUndrawnCount(scale, getCities()), 3);
    assert.equal(getUndrawnCount(setSizeNegative(scale, 'abs'), getCities()), 2);
  });

  it('a new field drops the reference value of the last one', function () {
    var scale = setSizeValue(getDefaultSizeScale(getCities()), 2000);
    assert.equal(scale.value, 2000);
    assert.equal(setSizeField(scale, 'chg', getCities()).value, null);
    assert.equal(setSizeValue(scale, 0).value, null);
  });

  describe('formatSizeScaleCommand()', function () {
    it('sizes the circles and puts smaller ones on top', async function () {
      var lyr = getCities();
      var cmd = formatSizeScaleCommand(getDefaultSizeScale(lyr), lyr);
      var records = await run(lyr, cmd);
      assert.equal(cmd, '-style r=\'round(Math.sqrt(Math.max(d["pop"], 0) / 1600) * 20, 2) || 0\' -sort \'d.r\' descending');
      assert.deepEqual(records.map(function(rec) { return [rec.name, rec.r]; }),
        [['e', 20], ['b', 10], ['a', 5], ['c', 0], ['d', 0], ['f', 0]]);
    });

    it('gives the same radii as getScaledRadius(), and the scale is found in them', async function () {
      var lyr = getCities();
      var scale = setSizeNegative(setSizeRadius(setSizeField(getDefaultSizeScale(lyr), 'chg', lyr), 17), 'abs');
      var records = await run(lyr, formatSizeScaleCommand(scale, lyr));
      records.forEach(function(rec) {
        assert.equal(rec.r, getScaledRadius(rec.chg, scale, 9));
      });
      assert.deepEqual(detectSizeScale(pointLayer(records)), scale);
    });

    it('missing values get 0, and field names are quoted', async function () {
      var name = 'Bob\'s "big" total';
      var recs = [{}, {}, {}];
      recs[0][name] = 4;
      recs[1][name] = 16;
      var lyr = pointLayer(recs);
      var scale = setSizeField(getDefaultSizeScale(getCities()), name, lyr);
      var records = await run(lyr, formatSizeScaleCommand(scale, lyr));
      assert.deepEqual(records.map(function(rec) { return rec.r; }), [20, 10, 0]);
    });

    it('starter style and target', function () {
      var lyr = getCities();
      var cmd = formatSizeScaleCommand(getDefaultSizeScale(lyr), lyr, {starter: true, target: 'cities'});
      assert(cmd.endsWith(' fill=#333333 fill-opacity=0.6 stroke=#ffffff stroke-width=0.5 target=cities' +
        ' -sort \'d.r\' descending target=cities'));
      assert.equal(layerNeedsStarterStyle(lyr), true);
      assert.equal(layerNeedsStarterStyle(pointLayer([{}, {fill: 'red'}])), false);
    });
  });

  describe('finding the scale of a layer', function () {
    it('circles sized in the console, without rounding', function () {
      var lyr = pointLayer([50, 200, 800, 3].map(function(val, i) {
        return {id: i, pop: val, r: Math.sqrt(val) * 0.5};
      }));
      var scale = getLayerSizeScale(lyr);
      assert.equal(scale.field, 'pop');
      assert.equal(scale.radius, Math.sqrt(800) * 0.5);
    });

    it('not in circles of one size, or of unrelated sizes', function () {
      assert.equal(getLayerSizeScale(pointLayer([{pop: 5, r: 3}, {pop: 5, r: 3}])), null);
      assert.equal(getLayerSizeScale(pointLayer([{pop: 5, r: 3}, {pop: 9, r: 8}])), null);
      assert.equal(getLayerSizeScale(pointLayer([{pop: 5}])), null);
    });

    it('a stored scale is kept while it fits the radii', function () {
      var lyr = pointLayer([{pop: 100, r: 5}, {pop: 400, r: 10}]);
      var scale = {field: 'pop', radius: 20, value: 1600, negative: 'hide'};
      setLayerSizeScale(lyr, scale);
      assert.equal(getLayerSizeScale(lyr), scale);
      lyr.data.getRecords()[0].r = 6;
      assert.equal(getLayerSizeScale(lyr), null);
      // e.g. undo to an earlier size
      lyr.data.getRecords()[0].r = 10;
      lyr.data.getRecords()[1].r = 20;
      assert.deepEqual(getLayerSizeScale(lyr), {field: 'pop', radius: 20, value: null, negative: 'hide'});
    });
  });
});
