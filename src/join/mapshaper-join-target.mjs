
// Returns a context for a join expression, in which "target" refers to the data
// record of the current target feature, and a function for updating the record.
export function getTargetContext() {
  var targetRec = null;
  var context = {};
  // 'target' is an accessor, so the object it references can be updated
  Object.defineProperty(context, 'target', {
    get: function() { return targetRec; },
    enumerable: true // so it can be mixed in to the expression context
  });
  return {
    context: context,
    setTarget: function(rec) { targetRec = rec; }
  };
}
