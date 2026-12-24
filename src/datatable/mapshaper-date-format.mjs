import utils from '../utils/mapshaper-utils';
import { DataTable } from '../datatable/mapshaper-data-table';

// Functions for writing Date values to text formats. Dates are always written in
// UTC, so output doesn't depend on the time zone of the user's computer.
//
// A Date can't tell us if it came from a source without times, like a DBF date
// field. If every date in a field is at midnight UTC, the field is assumed to
// contain dates without times, and is written like this: 2024-02-29. Otherwise,
// the entire field is written as timestamps, so a field never has both formats.

// Convert the Date values in an array of data records to strings (or to null, if
// a date is invalid). Returns the original array if there are no dates, or an
// array of copied records; source records are not modified.
// fields: names of the fields to convert
export function formatDateFields(records, fields) {
  var formatters = {};
  var dateFields = fields.filter(function(name) {
    var type = getDateFieldType(records, name);
    if (type) formatters[name] = type == 'date' ? formatDateOnly : formatTimestamp;
    return !!type;
  });
  if (dateFields.length === 0) return records;
  return records.map(function(rec) {
    if (!rec) return rec;
    var copy = Object.assign({}, rec);
    dateFields.forEach(function(name) {
      if (utils.isDate(rec[name])) {
        copy[name] = formatters[name](rec[name]);
      }
    });
    return copy;
  });
}

// Returns the original layer if it contains no dates, or a shallow copy with
// dates converted to strings
export function formatLayerDates(lyr) {
  if (!lyr.data) return lyr;
  var records = lyr.data.getRecords();
  var formatted = formatDateFields(records, lyr.data.getFields());
  return formatted == records ? lyr :
    Object.assign({}, lyr, {data: new DataTable(formatted)});
}

// Format a date without reference to the other values in its field
export function formatDateValue(d) {
  return isMidnightUTC(d) ? formatDateOnly(d) : formatTimestamp(d);
}

// Format a date for display and editing in the GUI
export function formatDateForDisplay(d) {
  if (!utils.isDate(d) || isNaN(+d)) return '';
  return isMidnightUTC(d) ? formatDateOnly(d) : utils.formatDateISO(d);
}

// Returns 'date', 'datetime' or null (if the field contains no Date values)
function getDateFieldType(records, name) {
  var type = null, val;
  for (var i=0, n=records.length; i<n; i++) {
    val = records[i] ? records[i][name] : null;
    // (typeof test avoids a slower test on most values)
    if (typeof val != 'object' || !utils.isDate(val)) continue;
    if (!isNaN(+val) && !isMidnightUTC(val)) return 'datetime';
    type = 'date';
  }
  return type;
}

export function isMidnightUTC(d) {
  return +d % 864e5 === 0;
}

function formatDateOnly(d) {
  var str = formatTimestamp(d);
  return str && str.split('T')[0];
}

function formatTimestamp(d) {
  return d.toJSON(); // null if date is invalid
}
