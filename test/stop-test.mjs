import api from '../mapshaper.js';
import assert from 'assert';
import { captureLogCallsAsync } from './helpers';

describe('mapshaper-stop.js', function () {
  it ('test bare -stop', function(done) {
    var data = [{name: 'a'}, {name: 'b'}];
    var cmd = `-i data.json -stop -o`;
    api.applyCommands(cmd, {'data.json': data}, function(err, out) {
      assert(!err);
      assert.deepEqual(Object.keys(out), []);
      done();
    });
  });

  it ('test -stop in -if statement', function(done) {
    var data = [{name: 'a'}, {name: 'b'}];
    var cmd = `-i data.json -if 'empty' -stop -endif -o`;
    api.applyCommands(cmd, {'data.json': data}, function(err, out) {
      assert(!err);
      assert.deepEqual(Object.keys(out), ['data.json']);
      done();
    });
  });

  it ('test -stop in -else statement', function(done) {
    var data = [{name: 'a'}, {name: 'b'}];
    var cmd = `-i data.json -if 'empty' -else -stop -endif -o`;
    api.applyCommands(cmd, {'data.json': data}, function(err, out) {
      assert(!err);
      assert.deepEqual(Object.keys(out), []);
      done();
    });
  });

  it ('test -stop before -i', function(done) {
    var data = [{name: 'a'}, {name: 'b'}];
    var cmd = `-if '!file_exists("adgoiuahg.json")' -stop -endif -i data.json -o`;
    api.applyCommands(cmd, {'data.json': data}, function(err, out) {
      assert(!err);
      assert.deepEqual(Object.keys(out), []);
      done();
    });
  });

  describe('missing -endif warning', function () {
    async function getWarnings(cmd) {
      var capture = await captureLogCallsAsync(function() {
        return api.applyCommands(cmd, {'data.json': [{name: 'a'}]});
      });
      return capture.log.filter(str => /missing a matching -endif/.test(str));
    }

    it ('no warning if -stop skips the -endif command', async function() {
      assert.equal((await getWarnings('-i data.json -if true -stop -endif -o')).length, 0);
    })

    it ('warning if -endif is missing', async function() {
      assert.equal((await getWarnings('-i data.json -if true -o')).length, 1);
    })
  })

})
