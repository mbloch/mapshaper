// Quotes a value for use in a mapshaper command string.
//
// Single quotes with backslash escaping is what the command parser expects;
// this round-trips text containing apostrophes, double quotes, spaces and the
// empty string. Extracted here because three style tools had defined it
// privately and the label tool needed a fourth copy.
export function quoteCommandValue(str) {
  return "'" + String(str).replace(/'/g, "\\'") + "'";
}

// Get a command for setting the value of a data field in one or more features
export function getDataEditCommand(ids, field, value) {
  var valueStr = JSON.stringify(value);
  if (value instanceof Date) {
    valueStr = 'new Date(' + valueStr + ')';
  }
  return `-each 'd[${JSON.stringify(field)}] = ${valueStr}' ids=${ids.join(',')}`;
}
