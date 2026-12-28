import assert from 'assert';
import { stripComments } from '../rollup-strip-comments.mjs';

describe('rollup-strip-comments.mjs', function () {

  function test(input, expected) {
    assert.equal(stripComments(input), expected);
  }

  it('removes entire lines and comments after code', function () {
    test('// a\nvar a = 1; // b\n  // c\n  /* d\n e */\nvar b;\n', 'var a = 1;\nvar b;\n');
  });

  it('leaves comment-like text in strings, templates and regular expressions', function () {
    var code = 'var a = "http://x.com", b = `/* c */ // d`, c = /[/*]\\/\\/*/;\n';
    test(code, code);
  });

  it('keeps the code on either side of a block comment separate', function () {
    test('var/**/a = 1;', 'var a = 1;');
    test('function f() { return /* a\n */ 1; }', 'function f() { return\n 1; }');
    test('a = b /* c\n */ d();', 'a = b\n d();');
  });

  it('keeps license notices and directives', function () {
    var code = '// Copyright (c) A. Person\n// All rights reserved\nvar a = /* @__PURE__ */ f();\n/*! @license MIT */\n';
    test(code + '// b\n', code);
  });
});
