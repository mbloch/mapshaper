

// Returns true if a command can read a data file or a text file
export function commandTakesFileInput(name) {
  return ['i', 'blend', 'clip', 'defaults', 'deshadow', 'divide', 'erase', 'fuzzy-join',
    'include', 'inlay', 'join', 'repel', 'run', 'slice', 'vars'].includes(name);
}

// TODO: implement these and other functions
// TODO: move this info into individual command definitions (to make
//   commands more modular and support a future plugin system)

// export function commandMayRemoveArcs(cmd) {

// }

// export function commandMayChangeArcs(cmd) {
//   // return arcsMayHaveChanged({[cmd]: true});
// }

// export function arcsMayNeedCleanup(flags) {
//   return flags.clip || flags.erase || flags.slice || flags.rectangle || flags.buffer ||
//   flags.union || flags.clean || flags.drop || false;
// }

// export function arcsMayBeChanged(flags) {
//   return arcsMayNeedCleanup(flags) || flags.proj || flags.simplify ||
//     flags.simplify_method || flags.arc_count || flags.repair || flags.affine ||
//     flags.mosaic || flags.snap;
// }
