import { requireDataFields } from '../dataset/mapshaper-layer-utils';
import { message, stop } from '../utils/mapshaper-logging';
import cmd from '../mapshaper-cmd';
import utils from '../utils/mapshaper-utils';

cmd.filterFields = function(lyr, names, opts) {
  var table = lyr.data;
  names = names || [];
  if (opts?.allow_missing) {
    names = removeMissingFields(names, lyr);
  } else {
    requireDataFields(table, names);
  }
  if (!table) return;
  // old method: does not set field order e.g. in CSV output files
  // utils.difference(table.getFields(), names).forEach(table.deleteField, table);
  // the below method sets field order of CSV output, and is generally faster
  var map = mapFieldNames(names);
  if (opts?.invert) {
    map = invertFieldMap(map, table.getFields());
  }
  replaceTableFields(table, map, {operation: 'filter-fields'});
};

cmd.renameFields = function(lyr, names, opts) {
  var map = mapFieldNames(names);
  if (opts?.allow_missing) {
    map = removeMissingFields(Object.keys(map), lyr).reduce(function(memo, name) {
      memo[name] = map[name];
      return memo;
    }, Object.create(null));
    if (!lyr.data) return;
  } else {
    requireDataFields(lyr.data, Object.keys(map));
  }
  var replaced = getReplacedFields(map, lyr.data.getFields());
  if (replaced.length > 0) {
    message(`Replaced existing field${utils.pluralSuffix(replaced.length)}: ${replaced.join(', ')}`);
  }
  utils.defaults(map, mapFieldNames(utils.difference(lyr.data.getFields(), replaced)));
  replaceTableFields(lyr.data, map, {operation: 'rename-fields'});
};

// Returns the names of fields that are overwritten by renamed fields
function getReplacedFields(map, fields) {
  var newNames = Object.values(map);
  return fields.filter(function(name) {
    return newNames.includes(name) && !Object.hasOwn(map, name);
  });
}

// Returns the names of fields that exist in a layer; prints the names of any others
function removeMissingFields(names, lyr) {
  var fields = lyr.data ? lyr.data.getFields() : [];
  var missing = utils.difference(names, fields);
  if (missing.length > 0) {
    message(`Skipped missing field${utils.pluralSuffix(missing.length)}` +
      `${lyr.name ? ' in layer "' + lyr.name + '"' : ''}: ${missing.join(', ')}`);
  }
  return names.filter(function(name) { return !missing.includes(name); });
}

function replaceTableFields(table, map, detail) {
  var fields = table.getFields();
  var records = table.getRecords();
  var mapper = getRecordMapper(map);
  var columnDetail = Object.assign({schema_transform: true}, detail);
  table.captureSchemaBefore(detail);
  table.captureFieldsBefore(fields, columnDetail);
  for (var i=0, n=records.length; i<n; i++) {
    records[i] = mapper(records[i], i);
  }
  table.markFieldsChanged(fields, columnDetail);
  table.markSchemaChanged(detail);
}

function invertFieldMap(map, fields) {
  return fields.reduce(function(memo, name) {
    if (!(name in map)) {
      memo[name] = name;
    }
    return memo;
  }, Object.create(null));
}

// Returns an object without a prototype, so that a field named "constructor" is
// not mistaken for one that is already in the map.
function mapFieldNames(names) {
  return (names || []).reduce(function(memo, str) {
    var parts = str.split('='),
        dest = utils.trimQuotes(parts[0]),
        src = parts.length > 1 ? utils.trimQuotes(parts[1]) : dest;
    if (!src || !dest) stop("Invalid name assignment:", str);
    memo[src] = dest;
    return memo;
  }, Object.create(null));
}

function getRecordMapper(map) {
  var fields = Object.keys(map);
  return function(src) {
    var dest = {}, key;
    for (var i=0, n=fields.length; i<n; i++) {
      key = fields[i];
      dest[map[key]] = src[key];
    }
    return dest;
  };
}

// internal.getRecordMapper = function(map) {
//   var fields = Object.keys(map);
//   return new Function("rec", "return {" + fields.map(function(name, i) {
//     var key = JSON.stringify(name);
//     return key + ": rec[" + key + "]";
//   }).join(",") + "}");
// };
