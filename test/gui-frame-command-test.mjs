import assert from 'assert';
import api from '../mapshaper.js';
import { getBboxFrameCommand } from '../src/gui/gui-frame-command';
import { parseCommands } from '../src/cli/mapshaper-parse-commands';

describe('gui-frame-command.mjs', function() {
  it('omits target= when there are no layers', function() {
    var cmd = getBboxFrameCommand([0, 0, 10, 5], '800px', 'Frame 1', []);
    assert.equal(cmd, "-frame bbox='0,0,10,5' width='800px' name='Frame 1'");
  });

  it('lists target layers, quoting names', function() {
    var cmd = getBboxFrameCommand([0, 0, 10, 5], '5in', "Bob's frame", ['a', 'b c']);
    var parsed = parseCommands(cmd)[0];
    assert.equal(parsed.options.name, "Bob's frame");
    assert.equal(parsed.options.width, '5in');
    assert.equal(parsed.options.target, 'a,b c');
  });

  it('creates a frame in an empty project', async function() {
    var cmd = getBboxFrameCommand([0, 0, 10, 5], '800px', 'Frame 1', []);
    var out = await api.applyCommands(cmd + ' -o format=geojson');
    var name = Object.keys(out)[0];
    assert.equal(name, 'Frame 1.json');
  });
});
