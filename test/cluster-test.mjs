import assert from 'assert';
import api from '../mapshaper.js';

describe('mapshaper-cluster.js', function () {
  // areas: 1, 2, 3, 6
  var polys = {
    type: "GeometryCollection",
    geometries: [{
      type: "Polygon",
      coordinates: [[[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]]]
    }, {
      type: "Polygon",
      coordinates: [[[1, 0], [1, 1], [3, 1], [3, 0], [1, 0]]]
    }, {
      type: "Polygon",
      coordinates: [[[0, 1], [0, 4], [1, 4], [1, 1], [0, 1]]]
    }, {
      type: "Polygon",
      coordinates: [[[1, 1], [1, 5], [3, 5], [3, 1], [1, 1]]]
    }]
  };


  it ('clusters everything by default', function(done) {

    api.applyCommands('-i input.json -cluster -o format=csv output.csv', {'input.json': polys}, function(err, output) {
      if (err) throw err;
      var target = 'cluster\n0\n0\n0\n0';
      assert.equal(output['output.csv'], target);
      done();
    });
  })

  it ('uses max-height parameter', function(done) {
    api.applyCommands('-i input.json -cluster id-field=aggId max-height=1 -o format=csv output.csv', {'input.json': polys}, function(err, output) {
      var target = 'aggId\n2\n2\n0\n1';
      assert.equal(output['output.csv'], target);
      done();
    });
  })

  it ('uses max-width parameter', function(done) {
    api.applyCommands('-i input.json -cluster id-field=aggId max-width=1 -o format=csv output.csv', {'input.json': polys}, function(err, output) {
      var target = 'aggId\n2\n0\n2\n1';
      assert.equal(output['output.csv'], target);
      done();
    });
  })

  it ('pct=50%', function(done) {
    api.applyCommands('-i input.json -cluster id-field=aggId pct=50% -o format=csv output.csv', {'input.json': polys}, function(err, output) {
      var target = 'aggId\n1\n1\n1\n0';
      assert.equal(output['output.csv'], target);
      done();
    });
  })

  it ('pct=1%', function(done) {
    api.applyCommands('-i input.json -cluster id-field=aggId pct=1% -o format=csv output.csv', {'input.json': polys}, function(err, output) {
      var target = 'aggId\n0\n1\n2\n3';
      assert.equal(output['output.csv'], target);
      done();
    });
  })

  it ('pct=1', function(done) {
    api.applyCommands('-i input.json -cluster id-field=aggId pct=1 -o format=csv output.csv', {'input.json': polys}, function(err, output) {
      var target = 'aggId\n0\n0\n0\n0';
      assert.equal(output['output.csv'], target);
      done();
    });
  })

  it ('works with -dissolve test1', function(done) {
    api.applyCommands('-i input.json -cluster id-field=aggId -dissolve aggId -o format=csv output.csv', {'input.json': polys}, function(err, output) {
      var target = 'aggId\n0';
      assert.equal(output['output.csv'], target);
      done();
    });

  })

  it ('works with -dissolve test2', function(done) {
    api.applyCommands('-i input.json -cluster id-field=aggId pct=0.5 -dissolve aggId -o format=csv output.csv', {'input.json': polys}, function(err, output) {
      var target = 'aggId\n1\n0';
      assert.equal(output['output.csv'], target);
      done();
    });

  })

  it ('maintains groups', function(done) {
    var geojson = {
      type: "FeatureCollection",
      features: [{
        type: "Feature",
        properties: {group: "a"},
        geometry: {
          type: "Polygon",
          coordinates: [[[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]]]
        }
      }, {
        type: "Feature",
        properties: {group: "a"},
        geometry: {
          type: "Polygon",
          coordinates: [[[1, 0], [1, 1], [3, 1], [3, 0], [1, 0]]]
        }
      }, {
        type: "Feature",
        properties: {group: "b"},
        geometry: {
          type: "Polygon",
          coordinates: [[[0, 1], [0, 4], [1, 4], [1, 1], [0, 1]]]
        }
      }, {
        type: "Feature",
        properties: {group: "b"},
        geometry: {
          type: "Polygon",
          coordinates: [[[1, 1], [1, 4], [3, 4], [3, 1], [1, 1]]]
        }
      }]
    };

    api.applyCommands('-i input.json -cluster group-by=group id-field=grouping -o format=csv output.csv', {'input.json': geojson}, function(err, output) {
      // group b is merged first (coordinates are lat-long, so its centroids are slightly closer)
      var target = 'group,grouping\na,1\na,1\nb,0\nb,0';
      assert.equal(output['output.csv'], target);
      done();
    });

  })

  describe('limits', function() {
    // n x n grid of unit squares with a sequential id
    function grid(n, getData) {
      var features = [];
      for (var i=0; i<n*n; i++) {
        var x = i % n, y = Math.floor(i / n);
        features.push({
          type: 'Feature',
          properties: Object.assign({id: i}, getData ? getData(i) : null),
          geometry: {
            type: 'Polygon',
            coordinates: [[[x, y], [x, y+1], [x+1, y+1], [x+1, y], [x, y]]]
          }
        });
      }
      return {type: 'FeatureCollection', features: features};
    }

    async function cluster(input, opts, calc) {
      var out = await api.applyCommands(`-i in.json -cluster ${opts} -dissolve cluster ` +
        `calc="n = count(), ids = collect(id), ${calc || 'w = 0'}" -o out.json format=json`, {'in.json': input});
      return JSON.parse(out['out.json']);
    }

    // check that clusters contain one cell or two cells from the same row, and that no
    // more cells could be combined
    function checkHorizontalPairs(out, n) {
      var singles = [];
      out.forEach(function(d) {
        assert(d.n <= 2);
        if (d.n == 1) singles.push(d.ids[0]);
        else assert(d.ids[1] - d.ids[0] == 1 && d.ids[1] % n > 0);
      });
      assert(singles.every(id => id % n == n - 1 || !singles.includes(id + 1)));
      assert(out.length < n * n);
    }

    it('where= limits the number of features', async function() {
      var out = await cluster(grid(8), 'where="count() <= 4"');
      assert(out.every(d => d.n <= 4));
      assert(out.some(d => d.n == 4));
      assert.equal(out.reduce((sum, d) => sum + d.n, 0), 64);
      assert(out.length < 32);
    })

    it('where= can combine several conditions', async function() {
      var out = await cluster(grid(8, i => ({pop: i})),
        'where="count() < 5 && (sum(pop) < 100 || max(pop) < 40)"', 'pop = sum(pop), max = max(pop)');
      assert(out.every(d => d.n == 1 || d.n < 5 && (d.pop < 100 || d.max < 40)));
      assert(out.some(d => d.n > 1));
    })

    it('where= supports functions that need all of the values', async function() {
      var out = await cluster(grid(6), 'where="median(id) < 20 && collect(id).length <= 3"', 'med = median(id)');
      assert(out.every(d => d.n == 1 || d.n <= 3 && d.med < 20));
      assert(out.some(d => d.n == 3));
    })

    it('a rejected pair can be merged later', async function() {
      // mean of the first two features is too high until the second and third are merged
      var strip = grid(3, i => ({val: [6, 10, 0][i]}));
      strip.features.length = 3;
      var out = await cluster(strip, 'where="mean(val) < 6"');
      assert.deepEqual(out.map(d => d.n), [3]);
    })

    it('where= can use the size of the cluster', async function() {
      var out = await cluster(grid(6), 'where="width() <= 2 && height() <= 1"');
      checkHorizontalPairs(out, 6);
    })

    it('where= expression needs an aggregate function', async function() {
      await assert.rejects(cluster(grid(2), 'where="id > 1"'), /a function that applies to a cluster/);
      await assert.rejects(cluster(grid(2), 'where="count()"'), /must return true or false/);
    })

    it('limits can have units', async function() {
      // degrees: a cell is about 111km wide
      checkHorizontalPairs(await cluster(grid(4), 'max-width=230km max-height=115km'), 4);
      checkHorizontalPairs(await cluster(grid(4), 'max-width=2 max-height=1'), 4);
      assert.equal((await cluster(grid(4), 'max-area=20000km2')).length, 16);
      await assert.rejects(cluster(grid(2), 'max-width=5km2'), /Expected a distance/);
    })

    it('group-by= distinguishes 0, empty string and null', async function() {
      var out = await cluster(grid(4, i => ({g: [0, '', null, 'a'][Math.floor(i / 4)]})), 'group-by=g');
      assert.equal(out.length, 4);
    })

    it('group-by= error if field is missing', async function() {
      await assert.rejects(cluster(grid(2), 'group-by=foo'), /Missing a field named: foo/);
    })

    it('accepts empty layers and null shapes', async function() {
      var input = grid(3);
      input.features[4].geometry = null;
      var out = await cluster(input, 'where="count() < 20"');
      assert.deepEqual(out.map(d => d.n).sort(), [1, 8]);
      await api.applyCommands('-i in.json -filter false -cluster where="count() < 3" -o out.json', {'in.json': grid(2)});
    })
  });

  describe('compileGroupCalcExpression()', function() {
    it('gives the same results as -calc', function() {
      var vals = [3, 1, null, 7, 7, 2];
      var lyr = {data: new api.internal.DataTable(vals.map((a, i) => ({a: a, b: i})))};
      ['count()', 'sum(a)', 'sums([a, b])', 'average(a)', 'mean(b)', 'median(b)', 'quantile(b, 0.9)', 'iqr(b)',
        'quartile1(b)', 'quartile2(b)', 'quartile3(b)', 'min(b)', 'max(a)', 'mode(a)', 'collect(a)',
        'collectIds()', 'first(a)', 'last(a)', 'every(b >= 0)', 'every(a > 1)', 'some(a > 6)', 'some(a > 8)',
        'sum(a) > 100 && sum(b) > 1 || max(b) == 5'].forEach(function(exp) {
        var calc = api.internal.compileGroupCalcExpression(lyr, null, exp);
        var data = vals.map((val, i) => calc.getFeatureData(i));
        var a = calc.mergeData(calc.mergeData(data[0], data[1]), data[2]);
        var b = calc.mergeData(data[3], calc.mergeData(data[4], data[5]));
        var result = calc.getResult(calc.mergeData(a, b));
        var expected = api.internal.evalCalcExpression(lyr, null, exp);
        if (typeof expected == 'number') {
          assert(Math.abs(result - expected) < 1e-12, exp);
        } else {
          assert.deepEqual(result, expected, exp);
        }
      });
    })
  });
});
