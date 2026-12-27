import { findLoadedFiles, getIgnoredImportOptions } from './gui-loaded-files';
import { internal } from './gui-core';

// Lets a command file that is run right after data files have been loaded import the
// same files with -i, like it would on the command line, without creating a second
// copy of the data.
//
// Datasets that a command file imports are removed from the catalog before its commands
// are run, so that the session starts without them. -i then imports copies of
// them (see ImportFileProxy()), so a file can be imported more than once.
//
// imports: array of {filename, archive, datasets, historyId}
export function HeldImports(model, imports) {
  var held = [];
  var used = [];
  var targets = null; // original targets

  this.activeLayer = model.getActiveLayer()?.layer || null; // before running commands

  // Receives the parsed commands of a command file, before they are run
  this.prepareCommands = function(commands) {
    commands.forEach(function(cmd) {
      if (cmd.name != 'i' || !cmd.options.files) return;
      var matches = [];
      cmd.options.files = cmd.options.files.reduce(function(memo, name) {
        var files = findLoadedFiles(name, imports);
        matches = matches.concat(files);
        return memo.concat(files.length > 0 ? files.map(o => o.filename) : name);
      }, []);
      if (matches.length > 0) {
        warnAboutOptions(cmd.options);
        hold(matches);
      }
    });
  };

  // Returns an array of datasets, or null
  this.find = function(filename) {
    var file = held.find(o => o.filename == filename);
    if (!file) return null;
    if (!used.includes(file)) used.push(file);
    return file.datasets;
  };

  // Call this after the commands have been run. Restores data that was not imported
  // (e.g. because of an error).
  // Returns ids of the -i commands that have been replaced
  this.release = function() {
    var unused = held.filter(o => !used.includes(o));
    var wasEmpty = model.isEmpty();
    getDatasets(unused).forEach(function(dataset) {
      model.insertDatasetAfter(dataset, null);
    });
    if (wasEmpty && unused.length > 0) {
      targets = targets.filter(o => model.getDatasets().includes(o.dataset));
      if (targets.length > 0) model.setDefaultTargets(targets);
    }
    held = [];
    return used.map(o => o.historyId);
  };

  function hold(files) {
    var added = files.filter(function(o) {
      // (data could have been deleted by commands that were run earlier)
      return !held.includes(o) && o.datasets.every(d => model.getDatasets().includes(d));
    });
    var datasets = getDatasets(added);
    var remaining, targetIsHeld;
    if (added.length === 0) return;
    targets = targets || model.getDefaultTargets();
    targetIsHeld = model.getDefaultTargets().every(o => datasets.includes(o.dataset));
    held = held.concat(added);
    datasets.forEach(function(dataset) { model.removeDataset(dataset); });
    remaining = model.getDatasets();
    if (targetIsHeld && remaining.length > 0) {
      // target the last file, like -i does
      remaining = remaining[remaining.length - 1];
      model.setDefaultTarget(remaining.layers, remaining);
    }
  }

  function getDatasets(files) {
    return files.reduce((memo, o) => memo.concat(o.datasets), []);
  }
}

function warnAboutOptions(opts) {
  var ignored = getIgnoredImportOptions(opts);
  if (ignored.length > 0) {
    internal.warn('These -i options were ignored, because the data was already loaded:',
      ignored.join(', '));
  }
}
