import assert from 'assert';
import api from '../mapshaper.js';
import { getDataEditCommand } from '../src/gui/gui-command-utils';

describe('gui-command-utils.mjs', function () {
  describe('getDataEditCommand()', function () {
    it('formats strings, numbers and null values', function () {
      assert.equal(getDataEditCommand([0], 'a b', 'foo'), `-each 'd["a b"] = "foo"' ids=0`);
      assert.equal(getDataEditCommand([0, 2], 'n', 3), `-each 'd["n"] = 3' ids=0,2`);
      assert.equal(getDataEditCommand([1], 'o', null), `-each 'd["o"] = null' ids=1`);
    })

    it('edited dates are Dates when the command is run', async function () {
      var cmd = getDataEditCommand([1], 'date', new Date('2024-02-29'));
      var out = await api.applyCommands('-i a.csv ' + cmd + ' -each "isDate = date instanceof Date" -o',
        {'a.csv': 'date\nfoo\nbar'});
      assert.equal(String(out['a.csv']), 'date,isDate\nfoo,false\n2024-02-29,true');
    })
  })
})
