import assert from 'assert';
import { parseAggregateExpression } from '../src/expressions/mapshaper-aggregate-expressions';

describe('parseAggregateExpression()', function () {
  function test(exp, expression, args) {
    it(exp, function() {
      var parsed = parseAggregateExpression(exp, ['count', 'sum', 'max', 'some', 'collect', 'quantile']);
      assert.equal(parsed.expression, expression);
      assert.deepEqual(parsed.calls.map(o => o.arg), args);
    });
  }

  test('n = count(), pct = sum(a) / n', 'n = $$result(0), pct = $$result(1) / n', ['', 'a']);
  test('sum (a && (b || c)) > 1', '$$result(0) > 1', ['a && (b || c)']);
  test('quantile(a[0, 1], 0.9)', '$$result(0, 0.9)', ['a[0, 1]']);
  test('sum = _.sum(sum), n = _ . count()', 'sum = $$result(0), n = $$result(1)', ['sum', '']);

  // not aggregate functions
  test('Math.max(1, 2) + d?.sum(3)', 'Math.max(1, 2) + d?.sum(3)', []);
  test('Math.max(...collect(a))', 'Math.max(...$$result(0))', ['a']);
  test('collect(a).some(o => o > 1)', '$$result(0).some(o => o > 1)', ['a']);
  test('checksum(a) + max2(b) + $sum(c) + max', 'checksum(a) + max2(b) + $sum(c) + max', []);

  // strings, regular expressions and comments
  test('sum(a == ")" || b == \'\\\')\')', '$$result(0)', ['a == ")" || b == \'\\\')\'']);
  test('"sum(a)" + count()', '"sum(a)" + $$result(0)', ['']);
  test('sum(/[/)]\\)/.test(a)) / 2 / sum(b)', '$$result(0) / 2 / $$result(1)', ['/[/)]\\)/.test(a)', 'b']);
  test('sum(a) /* sum(b) */', '$$result(0) /* sum(b) */', ['a']);
  test('`sum(a): ${sum(a)} \\` ${`${count()}`}`', '`sum(a): ${$$result(0)} \\` ${`${$$result(1)}`}`', ['a', '']);
  test('sum(`${a})`)', '$$result(0)', ['`${a})`']);

  // syntax errors are left for the JS compiler
  test('sum(a', 'sum(a', []);
  test('sum("a)', 'sum("a)', []);
});
