import api from '../mapshaper.js';
import assert from 'assert';
import { evalTemplateExpression, parseTemplate, hasFunctionCall, parseTemplateParts } from '../src/expressions/mapshaper-template-expressions';

describe('mapshaper-template-expressions.js', function () {

  describe('parseTemplateParts()', function() {
    it('test1', function() {
      var arr = parseTemplateParts('{1}{"foo":"bar"} {good({})}');
      assert.deepEqual(arr, [ '', '{1}', '{"foo":"bar"} ', '{good({})}', '' ]);
    })

    it('test2', function() {
      var arr = parseTemplateParts('-proj {getProj()}');
      assert.deepEqual(arr, [ '-proj ', '{getProj()}', '' ]);
    })

    it('object literals are not template expressions (issue #645)', function() {
      ['{a:true, b:false}', '{a: {b: 1}}', '{...opts}', '{[key]: 1}', '{}'].forEach(function(str) {
        assert.deepEqual(parseTemplateParts(`fn(${str})`), [`fn(${str})`]);
      });
    })

    it('expressions that could also be object literals are template expressions', function() {
      ['{name}', '{a, b}'].forEach(function(str) {
        assert.deepEqual(parseTemplateParts(`fn(${str})`), ['fn(', str, ')']);
      });
    })

    it('template expressions can contain object literals', function() {
      assert.deepEqual(parseTemplateParts('-proj {fn({a: 1})}'), ['-proj ', '{fn({a: 1})}', '']);
    })
  })

  it('parseTemplate()', function() {
    var matches = parseTemplate('{"a"}');
    assert.deepEqual(matches, ['"a"']);
  })

  it('hasFunctionCall()', function() {
    assert(hasFunctionCall('doubleMe(1)', {doubleMe: val => 2 * val}))
  })

  describe('evalTemplateExpression()', function() {
    it ('interpolates values from expressions enclosed in {}', async function() {
      var val = await evalTemplateExpression('1 {2} {"3"} {sum(2, 2)} { sum(5, 0) }', null, { sum: (a, b) => a + b });
      assert.equal(val, '1 2 3 4 5');
    })

    it ('runs global functions', async function() {
      var val = await evalTemplateExpression('doubleMe({1 + 2})', null, {doubleMe: val => 2 * val});
      assert.equal(val, 6);
    })

    it ('functions can receive object literals (issue #645)', async function() {
      var ctx = {fn: (str, opts) => str + JSON.stringify(opts), name: 'bar'};
      var expected = 'foo{"a":true,"b":{"c":1}}';
      assert.equal(await evalTemplateExpression("fn('foo',{a:true,b:{c:1}})", null, ctx), expected);
      assert.equal(await evalTemplateExpression("{fn('foo',{a:true,b:{c:1}})}", null, ctx), expected);
      // templates and object literals can be combined
      assert.equal(await evalTemplateExpression("fn('{name}',{a:1})", null, ctx), 'bar{"a":1}');
    })

    it ('interpolated values are not evaluated (issue #645)', async function() {
      var ctx = {
        getCommand: () => '-each this.geojson=getValue()',
        getText: () => 'see getValue() here',
        getValue: () => 'foo'
      };
      assert.equal(await evalTemplateExpression('{getCommand()}', null, ctx), '-each this.geojson=getValue()');
      assert.equal(await evalTemplateExpression('{getText()}', null, ctx), 'see getValue() here');
      assert.equal(await evalTemplateExpression('getCommand()', null, ctx), '-each this.geojson=getValue()');
    })

    it ('function calls inside commands are not evaluated', async function() {
      var ctx = {
        getValue: () => 'foo'
      };
      var cmds = ["-each 'd=getValue()'", "-each 'd=NAME.toString()'", " -each 'd=getValue()'"];
      for (var cmd of cmds) {
        assert.equal(await evalTemplateExpression(cmd, null, ctx), cmd);
      }
      assert.equal(await evalTemplateExpression("{'-each'} 'd=getValue()'", null, ctx), "-each 'd=getValue()'");
    })

  })
})
