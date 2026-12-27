
// Find the loaded files that match a filename from an -i command.
// name: filename, path or URL. This can be the name of a .zip, .kmz or .gz file, which
//   can match several files
// files: array of {filename, archive} (archive is null for uncompressed files)
export function findLoadedFiles(name, files) {
  var base = getBasename(name);
  return find(o => o.filename == name, true) ||
    find(o => o.archive == name) ||
    find(o => getBasename(o.filename) == base, true) ||
    find(o => o.archive && getBasename(o.archive) == base) || [];

  function find(test, single) {
    var matches = files.filter(test);
    // don't guess if files in different directories have the same name
    if (single && matches.length > 1) return null;
    return matches.length > 0 ? matches : null;
  }
}

function getBasename(path) {
  return path.replace(/^(https?:\/\/[^?#]*).*/, '$1').split(/[/\\]/).pop();
}

// Get the names of -i options that have no effect on data that has already been loaded
// opts: parsed options
export function getIgnoredImportOptions(opts) {
  var used = ['files', 'name', 'combine_files', 'merge_files', 'batch_mode', 'input', 'output'];
  if (opts.combine_files || opts.files.length > 1) {
    // these are applied when files are combined
    used.push('snap', 'snap_interval', 'precision', 'no_topology');
  }
  return Object.keys(opts).filter(function(key) {
    return !used.includes(key) && opts[key] !== undefined && opts[key] !== null;
  }).map(key => key.replace(/_/g, '-'));
}
