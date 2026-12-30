import { parseDelimText } from '../text/mapshaper-delim-reader';
import utils from '../utils/mapshaper-utils';

var DELIMITERS = [',', '\t', '|', ';'];
var MAX_LINES = 200;

// Look for signs that the first line of a delimited text file doesn't contain
// field names.
// text: text from the beginning of the file
// opts.truncated: true if the text might end with part of a line
// opts.parseNumber: (optional) function for parsing numbers
// Returns an object:
//   extraLines: number of lines above the table, like titles or comments
//   headerIsData: true if the first line looks like a data record
export function detectTableLayout(text, opts) {
  var parseNumber = opts && opts.parseNumber || utils.parseNumber;
  var layout = {extraLines: 0, headerIsData: false};
  var table = findTable(text, opts && opts.truncated);
  var start, records;
  if (!table) return layout;
  start = table.rows.findIndex(function(row, i) {
    return isTableRow(row, table.width) &&
      !(isComment(row) && isAboveHeader(table.rows.slice(i + 1), parseNumber));
  });
  records = table.rows.slice(start).filter(function(row) {
    return !isBlankRow(row);
  });
  if (start == -1 || records.length < 2) return layout;
  if (start === 0) {
    layout.headerIsData = looksLikeData(records, parseNumber);
  } else if (looksLikeHeader(records, parseNumber) ||
      !hasNumericColumn(records, parseNumber) &&
      table.rows.slice(0, start).every(function(row) {
        return countValues(row) <= table.width / 2;
      })) {
    layout.extraLines = start;
  }
  return layout;
}

// Parse the text using the delimiter that divides the most lines into the same
// number of columns. (A title line may not contain the delimiter.)
// Returns null if fewer than 80% of the lines have the same number of columns,
// not counting any lines above the table.
function findTable(text, truncated) {
  var best = null;
  DELIMITERS.forEach(function(delim) {
    var rows = parseDelimText(text, delim, true);
    var counts, width, matches;
    if (truncated) rows.pop();
    rows = rows.slice(0, MAX_LINES);
    counts = rows.filter(function(row) {
      return !isBlankRow(row) && !isComment(row);
    }).map(function(row) {
      return row.length;
    });
    width = findMode(counts);
    matches = counts.filter(function(n) { return n == width; }).length;
    counts = counts.slice(counts.findIndex(function(n) { return n >= width; }));
    if (matches < counts.length * 0.8) return;
    if (!best || width > 1 && (best.width == 1 || matches > best.matches)) {
      best = {rows: rows, width: width, matches: matches};
    }
  });
  return best;
}

// Returns the most common number (the larger number, if there is a tie)
function findMode(arr) {
  var index = {};
  var mode = 0;
  arr.forEach(function(n) {
    index[n] = (index[n] || 0) + 1;
  });
  Object.keys(index).forEach(function(key) {
    if (!mode || index[key] >= index[mode]) mode = +key;
  });
  return mode;
}

// Titles exported from a spreadsheet may be padded with empty values, so a
// line that is mostly empty is not considered to be part of the table.
// An exception is a two-column table with an unnamed first column.
function isTableRow(row, width) {
  if (row.length < width || isBlankRow(row)) return false;
  if (width == 1) return true;
  return countValues(row) > width / 2 || width == 2 && isBlank(row[0]);
}

function isComment(row) {
  return row[0][0] == '#';
}

// The first line of field names can also start with "#", so a line is only
// treated as a comment if it is followed by another comment or a header.
function isAboveHeader(nextRows, parseNumber) {
  return nextRows.length > 0 && (isComment(nextRows[0]) || looksLikeHeader(nextRows, parseNumber));
}

// records: array of rows; the first row may contain field names
function looksLikeData(records, parseNumber) {
  var names = getNumericColumnNames(records, parseNumber);
  return names.length > 0 && names.every(function(name) {
    return parseNumber(name) !== null;
  }) && !names.every(isYear) && !isNumberSequence(names);
}

function looksLikeHeader(records, parseNumber) {
  return hasNumericColumn(records, parseNumber) && !looksLikeData(records, parseNumber);
}

function hasNumericColumn(records, parseNumber) {
  return getNumericColumnNames(records, parseNumber).length > 0;
}

// Returns the first value of each column that otherwise contains only numbers
function getNumericColumnNames(records, parseNumber) {
  return records[0].filter(function(name, col) {
    var values = records.slice(1).map(function(row) {
      return row[col];
    }).filter(function(val) {
      return !isBlank(val) && val != 'NA' && val != 'NaN';
    });
    return values.length > 0 && values.every(function(val) {
      return parseNumber(val) !== null;
    });
  });
}

function isYear(name) {
  return /^\s*(1[5-9]|20|21)\d\d\s*$/.test(name);
}

// Some software names columns 0, 1, 2... by default
function isNumberSequence(names) {
  return names.length > 1 && names.every(function(name, i) {
    return i === 0 || +name == +names[i - 1] + 1;
  });
}

function countValues(row) {
  return row.filter(function(val) { return !isBlank(val); }).length;
}

function isBlankRow(row) {
  return countValues(row) === 0;
}

function isBlank(val) {
  return !val || val.trim() === '';
}
