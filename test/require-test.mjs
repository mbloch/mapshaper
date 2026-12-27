import api from '../mapshaper.js';
import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { captureLogCallsAsync } from './helpers';
import { isReservedName } from '../src/expressions/mapshaper-expression-globals';


describe('mapshaper-require.js', function () {
  describe('-require command', function () {

    it('import a .mjs file (ES module file)', async function() {
      var json = [{foo: 'A quick brown fox jumps over the lazy dog'}];
      var file = 'test/data/features/require/test_module2.mjs';
      var cmd = `data.json -require ${file} -each "count = wc(foo)" -o`;
      var out = await api.applyCommands(cmd, {'data.json': json});
      var result = JSON.parse(out['data.json']);
      assert.deepEqual(result, [{foo: 'A quick brown fox jumps over the lazy dog', count: 9}])
    })

    it('define a new command and run it', async function() {
      var json = [{foo: 'bar'}];
      var script = 'test/data/features/require/command1.js';
      var cmd = `-i data.json -require ${script} -set-foo baz -o`;
      var out = await api.applyCommands(cmd, {'data.json': json});
      var json = JSON.parse(out['data.json']);
      assert.deepEqual(json, [{foo: 'baz'}])
    });

    it('define a new command and run it 2', async function() {
      var json = [{lng: 0, lat: 1}];
      var script = 'test/data/features/require/command2.js';
      var cmd = `-i data.json -require ${script} -make-points x=lng y=lat -o`;
      var out = await api.applyCommands(cmd, {'data.json': json});
      var expect = {
        type: 'FeatureCollection',
        features: [{
          type: 'Feature',
          properties: {lng: 0, lat: 1},
          geometry: {
            type: 'Point',
            coordinates: [0, 1]
          }
        }]
      };
      assert.deepEqual(JSON.parse(out['data.json']), expect)
    })

    it('require a named module and use it', function (done) {
      var json = [{foo: 'bar'}];
      var cmd = '-i in.json -require underscore alias=_ -each "str = _.isString(foo)" -o out.json';
      api.applyCommands(cmd, {'in.json': json}, function(err, result) {
        assert.deepEqual(JSON.parse(result['out.json']), [{foo: 'bar', str: true}]);
        done();
      });
    })

    it('-require does not require a target', function (done) {
      var json = [{foo: 'bar'}];
      var cmd = '-require underscore alias=_ -i in.json -each "str = _.isString(foo)" -o out.json';
      api.applyCommands(cmd, {'in.json': json}, function(err, result) {
        assert.deepEqual(JSON.parse(result['out.json']), [{foo: 'bar', str: true}]);
        done();
      });
    })

    it('-require accepts multiple targets', async function () {
      var a = [{foo: 'a'}], b = [{foo: 'b'}];
      var cmd = '-i a.json -i b.json -target * -require underscore alias=_ -merge-layers -each "str = _.isString(foo)" -o out.json';
      var out = await api.applyCommands(cmd, {'a.json': a, 'b.json': b});
      assert.deepEqual(JSON.parse(out['out.json']), [{foo: 'a', str: true}, {foo: 'b', str: true}]);
    })

    describe('packages in the current directory', function () {
      var cwd = process.cwd();
      var tmp;

      function addPackage(name, content, pkg) {
        var dir = path.join(tmp, 'node_modules', name);
        fs.mkdirSync(dir, {recursive: true});
        fs.writeFileSync(path.join(dir, 'index.js'), content);
        fs.writeFileSync(path.join(dir, 'package.json'),
          JSON.stringify(Object.assign({name, version: '1.0.0', main: 'index.js'}, pkg)));
      }

      before(function() {
        tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mapshaper-require-'));
        addPackage('test-helpers', `module.exports = {
          // like the functions in issue #646: works with both -run and -each
          addField: function(val) {
            if (this.$) return val;
            return '-each "' + this.target.layer_name + ' = addField(' + val + ')"';
          },
          max: function() { return 'package max'; },
          size: function() { return 'package size'; },
          isNaN: function() { return 'package isNaN'; },
          values: function() { return 'package values'; }
        };`);
        addPackage('@test/scoped', 'module.exports = {twice: function(n) { return n * 2; }};');
        addPackage('testesm', 'export function thrice(n) { return n * 3; }', {type: 'module'});
        addPackage('import-only', 'export var a = 1;',
          {type: 'module', main: undefined, exports: {import: './index.js'}});
        process.chdir(tmp);
      });

      after(function() {
        process.chdir(cwd);
        fs.rmSync(tmp, {recursive: true, force: true});
      });

      async function run(cmd, data) {
        var input = {'data.json': data || [{foo: 1}, {foo: 5}]};
        var captured = await captureLogCallsAsync(() =>
          api.applyCommands('-i data.json ' + cmd + ' -o out.json', input));
        return {data: JSON.parse(captured.result['out.json']), log: captured.log.join('\n')};
      }

      it('functions can be called by name and receive the expression context', async function() {
        var expected = [{foo: 1, data: 7}, {foo: 5, data: 7}];
        assert.deepEqual((await run('-require test-helpers -run "addField(7)"')).data, expected);
        assert.deepEqual((await run('-require test-helpers -run "{addField(7)}"')).data, expected);
        assert.deepEqual((await run('-require test-helpers -each "data = addField(7)"')).data, expected);
      })

      it('scoped packages and ES modules', async function() {
        var out = await run('-require @test/scoped -require testesm -each "a = twice(foo), b = thrice(foo), c = testesm.thrice(1)"');
        assert.deepEqual(out.data, [{foo: 1, a: 2, b: 3, c: 3}, {foo: 5, a: 10, b: 15, c: 3}]);
      })

      it('names used by mapshaper and JavaScript are not replaced', async function() {
        var out = await run('-require test-helpers -calc "M = max(foo)" -each "a = global.M, b = isNaN(NaN)" ' +
          '-if "size == 2" -each "c = global[\'test-helpers\'].max()" -endif');
        assert.deepEqual(out.data[0], {foo: 1, a: 5, b: true, c: 'package max'});
        assert.match(out.log, /"test-helpers" are already in use: max, size, isNaN\. Use global\["test-helpers"\]\.max/);
      })

      it('user-defined variables are not replaced', async function() {
        var out = await run('-define "values = 3" -require test-helpers -each "a = values"');
        assert.equal(out.data[0].a, 3);
      })

      it('loading a package twice does not report new conflicts', async function() {
        var out = await run('-require @test/scoped -require @test/scoped -each "a = twice(foo)"');
        assert.equal(out.data[0].a, 2);
        assert.doesNotMatch(out.log, /already in use/);
      })

      it('alias= only adds the alias', async function() {
        var out = await run('-require test-helpers alias=p -each "a = typeof addField, b = p.max()"');
        assert.deepEqual(out.data[0], {foo: 1, a: 'undefined', b: 'package max'});
        assert.doesNotMatch(out.log, /already in use/);
      })

      it('a field with the same name as an imported function only causes a warning if it is used', async function() {
        var out = await run('-require test-helpers -each "a = d.values"', [{values: 1}]);
        assert.doesNotMatch(out.log, /shadows/);
        out = await run('-require test-helpers -each "a = values"', [{values: 1}]);
        assert.match(out.log, /"values"[^]*shadows/);
        assert.equal(out.data[0].a, 1);
      })

      it('errors: missing package, package without a usable entry point', async function() {
        await assert.rejects(run('-require missing-package'), /Cannot find package/);
        await assert.rejects(run('-require import-only'), /Try using the path/);
      })
    })

    it('all of the names in expression contexts are reserved', async function() {
      // names with undefined values are JS globals that mapshaper hides
      var exp = 'global.names = Object.getOwnPropertyNames(_).filter(k => _[k] !== undefined).join()';
      var point = {type: 'Point', coordinates: [0, 0]};
      for (var cmd of ['-each', '-calc']) {
        var out = await api.applyCommands(`-i a.json ${cmd} "${exp}" -each "names = global.names" -o`, {'a.json': point});
        var names = JSON.parse(out['a.json']).features[0].properties.names.split(',');
        assert(names.length > 10);
        // "names" is assigned by the test
        assert.deepEqual(names.filter(s => !isReservedName(s) && s != 'names'), []);
      }
    })

    // init was removed; use -run instead
    // it('-require a module file and initialize it', function(done) {
    //   var json = [{foo: 'bar'}];
    //   var cmd = '-i in.json name=info -require test/data/features/require/test_module.js \
    //     init="setName(target.layer.name)" -each "layer_name = getName()" -o out.json';
    //   api.applyCommands(cmd, {'in.json': json}, function(err, result) {
    //     assert.deepEqual(JSON.parse(result['out.json']), [{foo: 'bar', layer_name: 'info'}]);
    //     done();
    //   });
    // });
  })
})
