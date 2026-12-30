import { isInvalidFieldName, deleteFields } from '../datatable/mapshaper-data-utils';
import { openDelimReader, readDelimRows, findLineOffset } from '../text/mapshaper-delim-reader';
import { detectTableLayout } from '../text/mapshaper-delim-layout';
import { readFixedWidthRecordsFromString } from '../text/mapshaper-fixed-width';
import { bufferToString, encodeString } from '../text/mapshaper-encodings';
import utils from '../utils/mapshaper-utils';
import { error, message, stop, warn } from '../utils/mapshaper-logging';
import { DataTable } from '../datatable/mapshaper-data-table';
import { FileReader, BufferReader } from '../io/mapshaper-file-reader';
import { Buffer } from '../utils/mapshaper-node-buffer';

// Number of bytes to read for detecting the layout of a file
var SAMPLE_SIZE = 0x10000;

// Convert a string containing delimited text data into a dataset object
export function importDelim(str, opts) {
  return importDelim2({content: str}, opts);
}

// Convert a string, buffer or file containing delimited text into a dataset obj.
export function importDelim2(data, opts) {
  // TODO: remove duplication with importJSON()
  var readFromFile = !data.content && data.content !== '',
      content = data.content,
      encoding = opts && opts.encoding,
      reader, input, records, delimiter, table, headerOffset, sample, layout;
  opts = opts || {};

  if (readFromFile) {
    reader = new FileReader(data.filename);
  } else if (content instanceof ArrayBuffer || content instanceof Buffer || content instanceof Uint8Array) {
    // Web API may import as ArrayBuffer, to support larger files
    reader = new BufferReader(content);
    // BufferReader keeps its own reference; release the caller's so we
    // don't hold both the source bytes and the parsed records in memory
    // for the duration of the parse.
    data.content = null;
  } else if (utils.isString(content)) {
    reader = new BufferReader(encodeString(content, 'utf8'));
    encoding = 'utf8';
  } else {
    error("Unexpected object type");
  }

  input = openDelimReader(reader, encoding, opts);
  headerOffset = findLineOffset(input, opts.csv_skip_lines);
  sample = input.reader.readSync(0, headerOffset + SAMPLE_SIZE).subarray(headerOffset);
  layout = getTableLayout(sample, input.encoding, opts);
  delimiter = guessDelimiter(bufferToString(sample.subarray(0, 2000)));
  if (delimiter == ' ') {
    records = readFixedWidthRecordsFromString(readTextFrom(input, headerOffset));
    adjustRecordTypes(records, opts);
  } else {
    records = readTypedDelimRecords(input, delimiter, opts, layout);
  }
  warnAboutLayout(layout, opts);
  if (records.length === 0) {
    message("Unable to read any data records");
  }
  table = new DataTable(records);
  deleteFields(table, isInvalidFieldName);
  return {
    layers: [{data: table}],
    info: {input_delimiter: delimiter}
  };
}

// Returns null if the user has provided field names
function getTableLayout(sample, encoding, opts) {
  if (opts.csv_field_names) return null;
  return detectTableLayout(bufferToString(sample, encoding), {
    truncated: sample.length >= SAMPLE_SIZE,
    parseNumber: getNumberParser(opts)
  });
}

function warnAboutLayout(layout, opts) {
  if (layout && layout.extraLines > 0) {
    warn(getExtraLinesMessage(layout, opts));
  } else if (layout && layout.headerIsData) {
    warn('The first line looks like data, not field names. If there is no header, use csv-field-names= to name the fields');
  }
}

function getExtraLinesMessage(layout, opts) {
  var n = (opts.csv_skip_lines || 0) + layout.extraLines;
  return (n == 1 ? "The first line doesn't look like part of the table. To skip it" :
    "The first " + n + " lines don't look like part of the table. To skip them") +
    ", use csv-skip-lines=" + n;
}

function getNumberParser(opts) {
  return opts.decimal_comma ? utils.parseIntlNumber : utils.parseNumber;
}

function readTextFrom(input, offset) {
  return bufferToString(input.reader.readSync(0, Infinity).subarray(offset), input.encoding);
}

// Read records from delimited text, converting numeric fields to numbers.
// Field types are detected as rows are read, which is much faster than a
// separate pass over the records when there are many fields.
function readTypedDelimRecords(input, delim, opts, layout) {
  var rows = [],
      types = null,
      unnamed = null;
  readDelimRows(input, delim, opts, {
    header: function(fields) {
      types = new DelimFieldTypes(fields, opts);
      unnamed = layout ? new UnnamedColumns(fields, opts, layout) : null;
    },
    row: function(row) {
      types.testRow(row);
      if (unnamed) unnamed.testRow(row);
      rows.push(row);
    }
  });
  return types ? types.convertRows(rows) : [];
}

// Unnamed columns are not imported. This is an error if a column contains data,
// except in the first column, where some software puts unnamed row numbers.
function UnnamedColumns(fields, opts, layout) {
  var columns = utils.range(fields.length).filter(function(col) {
    return isInvalidFieldName(fields[col]);
  });

  this.testRow = function(row) {
    for (var i=0; i<columns.length; i++) {
      if (row[columns[i]].trim() !== '') {
        handleData(columns[i]);
        i--; // the current column was removed
      }
    }
  };

  function handleData(col) {
    if (col > 0) {
      stop('Column ' + (col + 1) + ' contains data but has no name. ' + getAdvice());
    }
    if (layout.extraLines === 0) {
      message('The first column was not imported, because it has no name');
    }
    columns.shift();
  }

  function getAdvice() {
    var skip = (opts.csv_skip_lines || 0) + (layout.headerIsData ? 0 : 1);
    if (layout.extraLines > 0) return getExtraLinesMessage(layout, opts);
    return 'To name the columns, use ' + (skip > 0 ? 'csv-skip-lines=' + skip + ' ' : '') +
      'csv-field-names=';
  }
}

// Detects the type of each field, one row at a time (using the same rules as
// adjustRecordTypes()), then converts rows of values to records.
function DelimFieldTypes(fields, opts) {
  var typeIndex = getFieldTypeHints(opts),
      singleType = typeIndex['*'],
      parseNumber = getNumberParser(opts),
      columns = getNamedColumns(fields),
      numeric = [],    // true for columns that are converted to numbers
      candidates = [], // columns that may contain numbers
      hasNumber = [];  // true for candidate columns that contain a number

  columns.forEach(function(col) {
    var typeHint = typeIndex[fields[col]];
    if (typeHint == 'number' || singleType == 'number') {
      numeric[col] = true;
    } else if (typeHint != 'string' && singleType != 'string') {
      candidates.push(col);
    }
  });

  this.testRow = function(row) {
    var dropped = false, col, raw;
    for (var i=0; i<candidates.length; i++) {
      col = candidates[i];
      raw = row[col];
      if (raw === '') continue;
      if (parseNumber(raw) !== null) {
        hasNumber[col] = true;
      } else if (!isMissingValue(raw)) {
        candidates[i] = -1;
        dropped = true;
      }
    }
    if (dropped) {
      candidates = candidates.filter(function(col) { return col > -1; });
    }
  };

  this.convertRows = function(rows) {
    var detected = candidates.filter(function(col) { return hasNumber[col]; });
    detected.forEach(function(col) { numeric[col] = true; });
    if (detected.length > 0) {
      message(utils.format("Auto-detected number field%s: %s",
        detected.length == 1 ? '' : 's',
        detected.map(function(col) { return fields[col]; }).join(', ')));
    }
    // Use object-literal syntax (faster than alternative)
    var convert = new Function('row', 'parseNumber', 'return {' + columns.map(function(col) {
      var val = numeric[col] ? 'parseNumber(row[' + col + '])' : 'row[' + col + ']';
      return JSON.stringify(fields[col]) + ': ' + val;
    }).join(', ') + '}');
    for (var i=0; i<rows.length; i++) {
      rows[i] = convert(rows[i], parseNumber);
    }
    return rows;
  };
}

// Returns the indexes of columns that have a name
function getNamedColumns(fields) {
  return utils.range(fields.length).filter(function(col) {
    return !isInvalidFieldName(fields[col]);
  });
}

// Empty values and NA values (e.g. from R) are allowed in numeric fields
function isMissingValue(raw) {
  var str = raw ? raw.trim() : '';
  return str.length === 0 || str == 'NA' || str == 'NaN';
}

var supportedDelimiters = ['|', '\t', ',', ';', ' '];

export function isSupportedDelimiter(d) {
  return utils.contains(supportedDelimiters, d);
}

export function guessDelimiter(content) {
  var separators = new Set(),
      isQuoted = false, // current field is a quoted field
      inQuotes = false,
      c;
  // Match the reader's quote handling, including doubled quotes and line
  // breaks inside a quoted field. Keep the existing delimiter priority.
  for (var i = 0; i < content.length; i++) {
    c = content[i];
    if (c == '"') {
      isQuoted = isQuoted || i === 0 || isSupportedDelimiter(content[i-1]);
      inQuotes = isQuoted && !inQuotes;
    } else if (!inQuotes) {
      if (c == '\r' || c == '\n') break;
      if (isSupportedDelimiter(c)) {
        if (i > 0 || c != ' ') separators.add(c);
        isQuoted = false;
      }
    }
  }
  return utils.find(supportedDelimiters, function(delim) {
    return separators.has(delim);
  }) || ',';
}

export function getFieldTypeHints(opts) {
  var hints = {};
  opts = opts || {};
  if (opts.string_fields) {
    opts.string_fields.forEach(function(f) {
      hints[f] = 'string';
    });
  }
  if (opts.field_types) {
    opts.field_types.forEach(function(raw) {
      var parts, name, type;
      if (raw.indexOf(':') != -1) {
        parts = raw.split(':');
        name = parts[0];
        type = validateFieldType(parts[1]);
      } else if (raw[0] === '+') { // d3-style type hint: unary plus
        name = raw.substr(1);
        type = 'number';
      }
      if (type) {
        hints[name] = type;
      } else {
        message("Invalid type hint (expected :str or :num) [" + raw + "]");
      }
    });
  }
  return hints;
}


// Detect and convert data types of data from csv files.
// TODO: decide how to handle records with inconstent properties. Mapshaper
//    currently assumes tabular data
export function adjustRecordTypes(records, optsArg) {
  var opts = optsArg || {},
      typeIndex = getFieldTypeHints(opts),
      singleType = typeIndex['*'], // support for setting all fields to a single type
      fields = Object.keys(records[0] || []),
      detectedNumFields = [],
      parseNumber = getNumberParser(opts),
      replacements = {};
  fields.forEach(function(key) {
    var typeHint = typeIndex[key];
    var values = null;
    if (typeHint == 'number' || singleType == 'number') {
      values = convertDataField(key, records, parseNumber);
    } else if (typeHint == 'string' || singleType == 'string') {
      // We should be able to assume that imported CSV fields are strings,
      //   so parsing + replacement is not required
      // values = internal.convertDataField(key, records, utils.parseString);
      values = null;
    } else {
      values = tryNumericField(key, records, parseNumber);
      if (values) detectedNumFields.push(key);
    }
    if (values) replacements[key] = values;
  });
  if (Object.keys(replacements).length > 0) {
    updateFieldsInRecords(fields, records, replacements);
  }
  if (detectedNumFields.length > 0) {
    message(utils.format("Auto-detected number field%s: %s",
        detectedNumFields.length == 1 ? '' : 's', detectedNumFields.join(', ')));
  }
}

// Copy original data properties and replacements to a new set of records
// (Better performance in v8 than making in-place replacements)
function updateFieldsInRecords(fields, records, replacements) {
  // Use object-literal syntax (faster than alternative)
  var convertBody = 'return {' + fields.map(function(name) {
      var key = JSON.stringify(name);
      return key + ': ' + (replacements[name] ? 'replacements[' + key + '][i]' : 'rec[' + key + ']');
    }).join(', ') + '}';
  var convert = new Function('rec', 'replacements', 'i', convertBody);
  records.forEach(function(rec, i) {
    records[i] = convert(rec, replacements, i);
  });
}

function tryNumericField(key, records, parseNumber) {
  var arr = [],
      count = 0,
      raw, num;
  for (var i=0, n=records.length; i<n; i++) {
    raw = records[i][key];
    num = parseNumber(raw);
    if (num === null) {
      if (!isMissingValue(raw)) {
        return null; // unparseable value -- fail
      }
    } else {
      count++;
    }
    arr.push(num);
  }
  return count > 0 ? arr : null;
}

function convertDataField(name, records, f) {
  var values = [];
  for (var i=0, n=records.length; i<n; i++) {
    values.push(f(records[i][name]));
  }
  return values;
}

// Accept a type hint from a header like "FIPS:str"
// Return standard type name (number|string) or null if hint is not recognized
function validateFieldType(hint) {
  var str = hint.toLowerCase(),
      type = null;
  if (str[0] == 'n') {
    type = 'number';
  } else if (str[0] == 's') {
    type = 'string';
  }
  return type;
}

