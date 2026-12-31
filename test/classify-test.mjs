import api from '../mapshaper.js';
import assert from 'assert';

describe('mapshaper-classify.js', function () {

  describe('classify command', function() {
    it('names of Object.prototype properties are ordinary values', async function() {
      var data = 'kind\nconstructor\nb\nconstructor';
      var input = {'data.csv': data};
      var cmd = 'data.csv -classify kind colors=red,blue save-as=c -o format=json';
      var out = await api.applyCommands(cmd, input);
      assert.deepEqual(JSON.parse(out['data.json']).map(d => d.c), ['red', 'blue', 'red']);

      cmd = 'data.csv -classify kind colors=red categories=b other=grey save-as=c -o format=json';
      out = await api.applyCommands(cmd, input);
      assert.deepEqual(JSON.parse(out['data.json']).map(d => d.c), ['grey', 'red', 'grey']);
    })

    it('outer-breaks option + equal-interval classification', async function() {
      var data = 'value\n0\n3\n5\n7\n10\n100'
      // three classes, two inner breaks: 4,6
      var cmd = 'data.csv -classify value outer-breaks=2,8 save-as=type values=a,b,c equal-interval -o format=json';
      var out = await api.applyCommands(cmd, {'data.csv': data});
      var target = [
        {value:0, type: 'a'},
        {value: 3, type: 'a'},
        {value: 5, type: 'b'},
        {value: 7, type: 'c'},
        {value: 10, type: 'c'},
        {value: 100, type: 'c'}];
      assert.deepEqual(JSON.parse(out['data.json']), target)
    });

  })

  describe('breaks= with percentages', function() {
    var data = 'value\n100\n140\n160\n200\n300';
    async function classify(opts) {
      var cmd = 'data.csv -classify value save-as=k ' + opts + ' -o format=json';
      var out = await api.applyCommands(cmd, {'data.csv': data});
      return JSON.parse(out['data.json']).map(function(d) { return d.k; });
    }

    it('parses numbers and percentages', function() {
      var cmd = api.internal.parseCommands('-classify value breaks=0,30%,100.5')[0];
      assert.deepEqual(cmd.options.breaks, [0, '30%', 100.5]);
    });

    it('rejects invalid values', function() {
      assert.throws(function() {
        api.internal.parseCommands('-classify value breaks=0,abc');
      }, /Invalid value in list/);
      assert.throws(function() {
        api.internal.parseCommands('-classify value breaks=0,%');
      }, /Invalid value in list/);
    });

    it('percentages are of the data range', async function() {
      // 25% of 100-300 is 150
      assert.deepEqual(await classify('breaks=25% values=a,b'), ['a', 'a', 'b', 'b', 'b']);
    });

    it('mixes values and percentages', async function() {
      assert.deepEqual(await classify('breaks=150,75% values=a,b,c'), ['a', 'a', 'b', 'b', 'c']);
    });

    it('percentages of outer-breaks= when given', async function() {
      // 50% of 0-400 is 200
      assert.deepEqual(await classify('breaks=50% outer-breaks=0,400 values=a,b'), ['a', 'a', 'a', 'b', 'b']);
    });

    it('continuous output', async function() {
      assert.deepEqual(await classify('breaks=50% continuous values=0,10,20'), [0, 4, 6, 10, 20]);
    });

    it('resolves breaks for pivot=', async function() {
      assert.deepEqual(await classify('breaks=25%,75% pivot=200 values=a,b,c'), ['a', 'a', 'b', 'b', 'c']);
    });

    it('stops if the resolved breaks do not increase', async function() {
      await assert.rejects(classify('breaks=250,50% values=a,b,c'), /should increase.*250,200/);
    });

    it('resolution', function() {
      var resolve = api.internal.resolvePercentBreaks;
      assert.deepEqual(resolve(['0%', 1.25, '100%'], [0.5, 2]), [0.5, 1.25, 2]);
      assert.deepEqual(resolve(['33%'], [0, 1000]), [330]);
      assert.deepEqual(resolve(['33.3333%'], [0, 10]), [3.33]);
      assert.deepEqual(resolve(['50%'], [0, 0.01]), [0.005]);
    });
  })

  describe('data with a single value', function() {
    async function classify(data, opts) {
      var cmd = 'data.csv -classify value save-as=k ' + opts + ' -o format=json';
      var out = await api.applyCommands(cmd, {'data.csv': data});
      return JSON.parse(out['data.json']).map(function(d) { return d.k; });
    }

    ['quantile', 'equal-interval', 'nice', 'hybrid'].forEach(function(method) {
      it(method + ': puts the value in the middle class', async function() {
        assert.deepEqual(await classify('value\n5\n5\n\n5', method + ' classes=5'), [2, 2, -1, 2]);
        // the upper of the two middle classes
        assert.deepEqual(await classify('value\n5\n5', method + ' classes=4'), [2, 2]);
      });

      it(method + ': continuous output uses the middle of the ramp', async function() {
        assert.deepEqual(await classify('value\n5\n5', method + ' continuous values=0,10'), [5, 5]);
        assert.deepEqual(await classify('value\n5\n5', method + ' continuous classes=1 values=0,10'), [5, 5]);
      });
    });

    it('the class breaks are centered on the value', function() {
      assert.deepEqual(api.internal.getSequentialBreaks([5, 5], 'nice', 3), [4, 5, 6]);
      assert.deepEqual(api.internal.getSequentialBreaks([5, 5], 'quantile', 4), [3.5, 4.5, 5.5, 6.5]);
    });
  })

  describe('data with many tied values', function() {
    it('nice breaks when the quantile breaks fall on a single value', async function() {
      var data = 'value\n0\n0\n0\n0\n10\n10\n10\n10';
      var breaks = api.internal.getSequentialBreaks([0, 0, 0, 0, 10, 10, 10, 10], 'nice', 3);
      assert(breaks[0] > 0 && breaks[2] < 10, String(breaks));
      var out = await api.applyCommands('data.csv -classify value nice save-as=k -o format=json', {'data.csv': data});
      assert.deepEqual(JSON.parse(out['data.json']).map(d => d.k), [0, 0, 0, 0, 3, 3, 3, 3]);
    });

    it('hybrid breaks with no values between the outer breaks', async function() {
      var data = 'value\n1\n5\n5\n5\n5\n5\n5\n5\n9';
      var out = await api.applyCommands('data.csv -classify value hybrid continuous values=0,4 save-as=k -o format=json', {'data.csv': data});
      assert.deepEqual(JSON.parse(out['data.json']).map(d => d.k), [0, 2, 2, 2, 2, 2, 2, 2, 4]);
    });
  })

  describe('categorical colors', function () {
    it('options use lists of quoted strings', function (done) {
      var data='plu\nAsian Indian\n"Chinese, except Taiwanese"\nFilipino';
      var cmd = "-i data.csv -classify plu categories='Asian Indian','Chinese, except Taiwanese' colors='#e6194b','#3cb44b' -o";
      api.applyCommands(cmd, {'data.csv': data}, function(err, out) {
        var target='plu,fill\nAsian Indian,#e6194b\n"Chinese, except Taiwanese",#3cb44b\nFilipino,#eee';
        assert.equal(out['data.csv'], target);
        done();
      });
    })

    it('assign a color to each value when categories=* is used', function(done) {
      var data = 'name\ncar\ntruck\ntrain\nbike';
      var cmd = '-i data.csv -classify name categories=* colors=Tableau20 -o';
      api.applyCommands(cmd, {'data.csv': data}, function(err, out) {
        var target = 'name,fill\ncar,#4c78a8\ntruck,#9ecae9\ntrain,#f58518\nbike,#ffbf79';
        assert.equal(out['data.csv'], target);
        done();
      });
    })

    it('accept numbers as categorical values', async function() {
      var data = 'name\ncar\ntruck\ntrain\nbike';
      var cmd = '-i data.csv -classify save-as=opacity name categories=car,truck,train values=0.3,0.5,0.7 null-value=0 -o format=json';
      var out = await api.applyCommands(cmd, {'data.csv': data});
      var data = JSON.parse(out['data.json']);
      assert.deepEqual(data, [{name: 'car', opacity: 0.3}, {name: 'truck', opacity: 0.5}, {name: 'train', opacity: 0.7}, {name: 'bike', opacity: 0}]);
    });

    it('accept numbers as categories', async function() {
      var data = 'code\n0\n1\n2\n3';
      var cmd = '-i data.csv -classify save-as=opacity code categories=0,1,2 values=0.3,0.5,0.7 null-value=0 -o format=json';
      var out = await api.applyCommands(cmd, {'data.csv': data});
      var data = JSON.parse(out['data.json']);
      assert.deepEqual(data, [{code: 0, opacity: 0.3}, {code: 1, opacity: 0.5}, {code: 2, opacity: 0.7}, {code: 3, opacity: 0}]);
    });

    it('accept a field with a single category', async function() {
      var data = 'name\ncar\n\ncar';
      var cmd = '-i data.csv -classify name colors=Tableau10 -o format=json';
      var out = await api.applyCommands(cmd, {'data.csv': data});
      assert.deepEqual(JSON.parse(out['data.json']).map(function(d) { return d.fill; }),
        ['#4e79a7', '#eee', '#4e79a7']);
    });

    it('accept a single category with a single color', async function() {
      var data = 'name\ncar\ntruck';
      var cmd = '-i data.csv -classify name categories=car colors=red -o format=json';
      var out = await api.applyCommands(cmd, {'data.csv': data});
      assert.deepEqual(JSON.parse(out['data.json']).map(function(d) { return d.fill; }),
        ['red', '#eee']);
    });

    it('use the middle of a sequential scheme for a single category', async function() {
      var data = 'name\ncar';
      var cmd = '-i data.csv -classify name method=categorical colors=Blues -o format=json';
      var out = await api.applyCommands(cmd, {'data.csv': data});
      assert.equal(JSON.parse(out['data.json'])[0].fill, 'rgb(109, 174, 213)');
    });

    it('repeat a list of colors that is shorter than the list of categories', async function() {
      var data = 'name\ncar\ntruck\ntrain\nbike\ncar';
      var cmd = '-i data.csv -classify name method=categorical colors=#111,#222 -o format=json';
      var out = await api.applyCommands(cmd, {'data.csv': data});
      assert.deepEqual(JSON.parse(out['data.json']).map(function(d) { return d.fill; }),
        ['#111', '#222', '#111', '#222', '#111']);
    });

    it('empty values are not categories, and get the null value', async function() {
      var data = [{name: 'car'}, {name: ''}, {name: null}, {name: 'bike'}, {}, {name: 0}];
      var cmd = '-i data.json -classify name method=categorical colors=#111,#222,#333 null-value=#999 -o';
      var out = await api.applyCommands(cmd, {'data.json': data});
      assert.deepEqual(JSON.parse(out['data.json']).map(function(d) { return d.fill; }),
        ['#111', '#999', '#999', '#222', '#999', '#333']);
    });

    it('empty numbers are not categories', async function() {
      var data = [{code: 3}, {code: null}, {code: 1}];
      var cmd = '-i data.json -classify code method=categorical colors=#111,#222 -o';
      var out = await api.applyCommands(cmd, {'data.json': data});
      assert.deepEqual(JSON.parse(out['data.json']).map(function(d) { return d.fill; }),
        ['#111', '#eee', '#222']);
    });

    it('a list of values that does not match the categories is still an error', async function() {
      var data = 'name\ncar\ntruck\ntrain';
      var cmd = '-i data.csv -classify name save-as=n values=1,2 -o format=json';
      await assert.rejects(api.applyCommands(cmd, {'data.csv': data}), /Mismatch/);
    });

  })

  describe('empty field tests', function() {
    it('test 1', function(done) {
      var data = [{foo: null}, {foo: null}];
      var cmd = '-i data.json -classify foo breaks=0,2,4 colors=random -o';
      api.applyCommands(cmd, {'data.json': data}, function(err, out) {
        var json = JSON.parse(out['data.json']);
        assert.deepStrictEqual(json, [
          {foo: null, fill: '#eee'}, {foo: null, fill: '#eee'}]);
        done();
      });
    })

    it('test 1b', function(done) {
      var data = [{foo: NaN}, {foo: NaN}];
      var cmd = '-i data.json -classify foo breaks=0,2,4 colors=random null-value=purple -o';
      api.applyCommands(cmd, {'data.json': data}, function(err, out) {
        var json = JSON.parse(out['data.json']);
        assert.deepStrictEqual(json, [
          {foo: null, fill: 'purple'}, {foo: null, fill: 'purple'}]);
        done();
      });
    })


    it('test 2', function(done) {
      var data = [{foo: null}, {foo: null}];
      var cmd = '-i data.json -classify foo null-value=-2 -o';
      api.applyCommands(cmd, {'data.json': data}, function(err, out) {
        var json = JSON.parse(out['data.json']);
        assert.deepStrictEqual(json, [
          {foo: null, class: -2}, {foo: null, class: -2}]);
        done();
      });
    })
  })

  it('error on unknown color scheme', function(done) {
    var data='value\n1\n2\n3\n4';
    api.applyCommands('-i data.csv -classify value colors=blues -o', {'data.csv': data}, function(err, out) {
      done();
    });
  });

  it('color= option accepts a color scheme name', function(done) {
    var data='value\n1\n2\n3\n4';
    api.applyCommands('-i data.csv -classify value colors=Blues -o format=json', {'data.csv': data}, function(err, out) {
      var data = JSON.parse(out['data.json']);
      assert('fill' in data[0]);
      done();
    });
  })


});