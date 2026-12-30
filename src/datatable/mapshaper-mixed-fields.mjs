import { getValueType } from '../datatable/mapshaper-data-utils';
import { message } from '../utils/mapshaper-logging';

// Mapshaper assumes that all the values in a data field have the same type, but
// this isn't enforced: fields with mixed types can come from JSON files or -each
// expressions. File formats that have one type per field export these as text.

// Returns the types of the values in a field, in order of first appearance (see
// getValueType()). NaN is treated as a missing value, and so are empty strings,
// unless the field contains nothing else.
export function getFieldTypes(name, records) {
  var types = [];
  var hasEmptyString = false;
  var val, type;
  for (var i=0, n=records.length; i<n; i++) {
    val = records[i] ? records[i][name] : null;
    if (val === '') {
      hasEmptyString = true;
      continue;
    }
    if (val !== val) continue; // NaN
    type = getValueType(val);
    if (type !== null && types.indexOf(type) == -1) {
      types.push(type);
    }
  }
  return types.length === 0 && hasEmptyString ? ['string'] : types;
}

// Displays a message if a field that is being exported as text has mixed types
export function reportMixedTextField(name, records) {
  var types = getFieldTypes(name, records);
  if (types.length > 1) {
    message(getMixedFieldMessage(name, types));
  }
}

export function getMixedFieldMessage(name, types) {
  var names = types.map(function(type) { return type + 's'; });
  var last = names.pop();
  return '[' + name + '] Field contains ' + names.join(', ') + ' and ' + last +
    '; exporting as text';
}
