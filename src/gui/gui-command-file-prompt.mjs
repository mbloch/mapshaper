import { El } from './gui-el';
import { internal } from './gui-core';
import { showPopupAlert } from './gui-alert';

// Ask before running command files that came from a link. Expressions in commands
// can run any JavaScript, so a link must not be able to run commands by itself.
//
// files: array of {name, source, commandFileContent}
// Returns a promise that resolves to true if the user chose to run the commands
export function promptToRunCommandFiles(files) {
  var popup = showPopupAlert('', files.length == 1 ? 'Run these commands?' :
    'Run commands from these files?', {classname: 'command-file-prompt'});
  var content = popup.container();
  files.forEach(function(file) {
    // (names and commands are untrusted: only add them as text)
    El('div').addClass('command-file-source').text(file.source || file.name).appendTo(content);
    El('pre').addClass('command-file-content').text(file.commandFileContent.trim()).appendTo(content);
  });
  El('p').text('This page was opened with a link that includes commands. Only run commands from sources you trust.')
    .appendTo(content);
  return new Promise(function(resolve) {
    popup.onCancel(function() { resolve(false); });
    popup.button('Run', function() { resolve(true); });
    popup.button('Not now', function() { resolve(false); });
  });
}

// Returns a console command for running one or more command files
export function getRunCommand(files) {
  return files.map(function(file) {
    return '-run ' + internal.formatOptionValue(file.name);
  }).join(' ');
}
