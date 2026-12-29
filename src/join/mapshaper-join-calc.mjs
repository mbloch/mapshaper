import { compileCalcExpression } from '../commands/mapshaper-calc';
import { getTargetContext } from '../join/mapshaper-join-target';

// get function that returns an object containing calculated values
// opts.expose_target: let the expression refer to the destination record as "target"
export function getJoinCalc(src, exp, opts) {
  var target = opts && opts.expose_target ? getTargetContext() : null;
  var calc = compileCalcExpression({data: src}, null, exp, target && target.context);
  function joinCalc(ids, destRec) {
    if (!ids) ids = [];
    if (target) target.setTarget(destRec);
    calc(ids, destRec);
  }
  joinCalc.calls = calc.calls;
  return joinCalc;
}
