import assert from 'assert';
import api from '../mapshaper.js';
import { DataTable } from '../src/datatable/mapshaper-data-table';


describe('mapshaper-uniq.js', function () {

  it ('names of Object.prototype properties are ordinary values', function() {
    var data = new DataTable([{foo: 'constructor'}, {foo: 'b'}, {foo: 'constructor'}, {foo: '__proto__'}]),
        lyr = {data: data};
    api.cmd.uniq(lyr, null, {expression: 'foo'});
    assert.deepEqual(lyr.data.getRecords(), [{foo: 'constructor'}, {foo: 'b'}, {foo: '__proto__'}]);
  })

  it ('remove features with duplicate ids', function() {
    var data = new DataTable([{foo: 'a'}, {foo: 'b'}, {foo: 'a'}, {foo: 'a'}]),
        shapes = [[[1, 2]], [[3, 4]], [[5, 6]], [[7, 8]]],
        lyr = {data: data, shapes: shapes, geometry_type: 'point'};
    api.cmd.uniq(lyr, null, {expression: 'foo'});
    assert.deepEqual(lyr.data.getRecords(), [{foo: 'a'}, {foo: 'b'}]);
    assert.deepEqual(lyr.shapes, [[[1, 2]], [[3, 4]]]);
  })

  it ('-uniq max-count=2', function() {
    var data = new DataTable([{foo: 'a'}, {foo: 'b'}, {foo: 'a'}, {foo: 'a'}]),
        shapes = [[[1, 2]], [[3, 4]], [[5, 6]], [[7, 8]]],
        lyr = {data: data, shapes: shapes, geometry_type: 'point'};
    api.cmd.uniq(lyr, null, {expression: 'foo', max_count: 2});
    assert.deepEqual(lyr.data.getRecords(), [{foo: 'a'}, {foo: 'b'}, {foo: 'a'}]);
    assert.deepEqual(lyr.shapes, [[[1, 2]], [[3, 4]], [[5, 6]]]);
  })

  it ('-uniq index', function() {
    var data = new DataTable([{foo: 'a'}, {foo: 'b'}, {foo: 'a'}, {foo: 'a'}]),
        lyr = {data: data};
    api.cmd.uniq(lyr, null, {expression: 'foo', index: true});
    assert.deepEqual(lyr.data.getRecords(), [{foo: 'a', index: 1}, {foo: 'b', index: 1}, {foo: 'a', index: 2}, {foo: 'a', index: 3}]);
  })

  it ('-uniq invert', function() {
    var data = new DataTable([{foo: 'a', id: 0}, {foo: 'b', id: 1},
      {foo: 'a', id: 2}, {foo: 'a', id: 3}]),
        shapes = [[[1, 2]], [[3, 4]], [[5, 6]], [[7, 8]]],
        lyr = {data: data, shapes: shapes, geometry_type: 'point'};
    api.cmd.uniq(lyr, null, {expression: 'foo', invert: true});
    assert.deepEqual(lyr.data.getRecords(), [{foo: 'a', id: 2}, {foo: 'a', id: 3}]);
    assert.deepEqual(lyr.shapes, [[[5, 6]], [[7, 8]]]);
  })

})
