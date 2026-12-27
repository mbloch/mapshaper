import { HeldImports } from './gui-held-imports';
import { setLoggingForGUI } from './gui-proxy';
import { internal, utils, message, UserError } from './gui-core';
import { El } from './gui-el';
import { setDisplayProjection } from './gui-dynamic-crs';
import { GUI } from './gui-lib';
import { saveBlobToLocalFile2 } from './gui-save';
import { stringifyRuntimeStateContext } from './gui-runtime-context';
import { getArcRevisions, arcRevisionsHaveChanged } from './gui-arc-revisions';
import {
  appUndoIsEnabled,
  getStoredUndoHistory,
  getUndoQueryValue
} from './gui-app-undo';

export function Console(gui) {
  var model = gui.model;
  var CURSOR = '> ';
  var PROMPT = 'Enter commands or type "tips" for help.';
  var el = gui.container.findChild('.console').hide();
  var content = el.findChild('.console-buffer');
  var log = El('div').appendTo(content);
  var line = El('div').addClass('command-line').appendTo(content);
  var cursor = El('span').appendTo(line).text(CURSOR);
  var input = El('span').appendTo(line)
    .addClass('input-field')
    .attr('spellcheck', false)
    .attr('autocorrect', false)
    .attr('contentEditable', true)
    .on('focus', receiveFocus)
    .on('paste', onPaste);
  var history = [];
  var historyId = 0;
  var _isOpen = false;
  var _isRunning = false; // a typed command is running (the command line is hidden)
  var progressLine = null; // log line receiving progress glyphs
  var globals = {}; // share user-defined globals (job.defs) between runs
  var sharedVars = {}; // share -vars / -defaults templating scope between runs

  var activeSession = null; // see createCommandSession()
  var runningCommands = null; // see runMapshaperCommands()
  var interruptibleJob = null; // the job of a running command that can be stopped
  var stopTimer = null;
  var stopLine = El('div').addClass('console-stop').appendTo(content).hide();
  var stopLink = El('span').addClass('console-stop-link').appendTo(stopLine).text('Stop');
  var stopStatus = El('span').appendTo(stopLine);

  // expose this function, so other components can run commands (e.g. box tool)
  this.runMapshaperCommands = runMapshaperCommands;
  this.createCommandSession = createCommandSession;

  // Open the console (if closed) and run a command, as if the user had
  // typed it. Used by UI controls that surface console functionality, e.g.
  // the "view command history" link in the snapshot menu.
  this.runCommand = function(str) {
    str = str.trim();
    if (!str) return;
    if (!gui.consoleIsOpen()) {
      gui.toggleSidebarPanel('console');
    }
    submit(str);
  };

  this.runInitialCommands = this.runCommand;

  // Run command files that were loaded together with data files
  // imports: information about the data files (see gui-held-imports.mjs)
  // rerunnable: reloading the page runs the same commands again, so the changes they
  //   make don't count as unsaved
  this.runLoadedCommandFiles = function(str, imports, rerunnable) {
    if (!gui.consoleIsOpen()) {
      gui.toggleSidebarPanel('console');
    }
    submit(str, {imports: imports, onSuccess: function() {
      if (rerunnable) gui.session.markSaved();
    }});
  };

  consoleMessage(PROMPT);
  gui.keyboard.on('keydown', onKeyDown);
  window.addEventListener('beforeunload', saveHistory); // save history if console is open on refresh

  GUI.onClick(stopLink, interruptCommand);

  GUI.onClick(el, function(e) {
    var targ = El(e.target);
    if (targ.hasClass('console-window') || targ.hasClass('command-line')) {
      input.node().focus(); // focus if user clicks blank part of console
    }
  });

  gui.on('sidebar', function(e) {
    if (e.panels.includes('console')) {
      turnOn();
    } else if (e.prev.includes('console')) {
      turnOff();
    }
  });

  function getHistory() {
    return GUI.getSavedValue('console_history') || [];
  }

  function saveHistory() {
    history = history.filter(Boolean); // TODO: fix condition that leaves a blank line on the history
    if (history.length > 0) {
      GUI.setSavedValue('console_history', history.slice(-100));
    }
  }

  function toLog(str, cname) {
    var msg = El('div').text(str).appendTo(log);
    progressLine = null;
    if (cname) {
      msg.addClass(cname);
    }
    scrollDown();
  }

  function toLogNode(node, cname) {
    var msg = El('div').appendTo(log);
    progressLine = null;
    if (cname) {
      msg.addClass(cname);
    }
    msg.node().appendChild(node);
    scrollDown();
  }

  function getStructuredConsoleMessage(args) {
    var arr = utils.toArray(args);
    var msg;
    // print() sends its arguments as one array argument.
    if (arr.length == 1 && Array.isArray(arr[0])) {
      arr = arr[0];
    }
    msg = arr[arr.length - 1];
    return msg && msg.type && /^mapshaper-console-/.test(msg.type) ? msg : null;
  }

  function turnOn() {
    // if (!_isOpen && !model.isEmpty()) {
    if (!_isOpen) {
      _isOpen = true;
      // Route logging output to the in-app console while it's open, so a
      // user typing CLI commands here sees the results inline -- the same
      // way a CLI user sees output in their terminal. warn() goes to a
      // distinct consoleWarn() rather than to the Messages inbox: warnings
      // emitted by command pipelines should land where the user typed,
      // not in a separate UI surface they might not notice.
      // TODO: find a solution for logging problem when switching between multiple
      // gui instances with the console open. E.g. console could close
      // when an instance loses focus.
      internal.setLoggingFunctions(consoleMessage, consoleError, consoleStop, consoleWarn);
      el.addClass('open');
      el.show();
      input.node().focus();
      history = getHistory();
    }
  }

  function turnOff() {
    if (_isOpen) {
      _isOpen = false;
      if (GUI.isActiveInstance(gui)) {
        setLoggingForGUI(gui); // reset stop, message and error functions
      }
      el.removeClass('open');
      el.hide();
      input.node().blur();
      saveHistory();
    }
  }

  function onPaste(e) {
    // paste plain text (remove any copied HTML tags)
    e.preventDefault();
    e.stopPropagation(); // don't try to import pasted text as data (see gui-import-control.js)
    var str = (e.originalEvent || e).clipboardData.getData('text/plain');
    // escape the text, so an expression like a<b is not parsed as an HTML tag
    document.execCommand("insertHTML", false, utils.htmlEscape(str));
  }

  function receiveFocus() {
    placeCursor();
  }

  function placeCursor() {
    var el = input.node();
    var range, selection;
    if (readCommandLine().length > 0) {
      // move cursor to end of text
      range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false); //collapse the range to the end point.
      selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    }
  }

  function scrollDown() {
    var el = content.parent().node();
    el.scrollTop = el.scrollHeight;
  }

  function metaKey(e) {
    return e.metaKey || e.ctrlKey || e.altKey;
  }

  function isTextInput(el) {
    return el && el.type != 'radio' && el.type != 'checkbox';
  }

  function onKeyDown(evt) {
    var e = evt.originalEvent,
        kc = e.keyCode,
        inputEl = GUI.getInputElement(),
        typing = isTextInput(inputEl),
        typingInConsole = inputEl && inputEl == input.node(),
        inputText = readCommandLine(),
        capture = false;

    // Ctrl-C stops a running command, like in a terminal, unless it would
    // copy selected text (Windows, Linux)
    if (kc == 67 && e.ctrlKey && !e.metaKey && !e.altKey && interruptibleJob &&
        !String(window.getSelection() || '')) {
      interruptCommand();
      e.preventDefault();
      return;
    }

    // esc key
    if (kc == 27) {
      if (typing) {
        inputEl.blur();
      }
      if (gui.getMode()) {
        gui.clearMode(); // esc closes any open panels
      } else {
        gui.setSidebarPanels([]);
      }
      capture = true;

    // l/r arrow keys while not typing in a text field
    } else if ((kc == 37 || kc == 39) && (!typing || typingInConsole && !inputText)) {
      if (kc == 37) {
        model.selectPrevLayer();
      } else {
        model.selectNextLayer();
      }

    // shift key -- don't do anything (need to interoperate with shift-drag box tools)
    } else if (kc == 16) {

    // delete key while not inputting text
    } else if (kc == 8 && !typing) {
      capture = true; // prevent delete from leaving page

    // any key while console is open and not typing in a non-console field
    // TODO: prevent console from blocking <enter> for menus
    } else if (_isOpen && (typingInConsole || !typing)) {
      capture = true;
      // clearMode() causes some of the arrow-button modes to be cancelled,
      // which is irksome...
      // // gui.clearMode(); // close any panels that  might be open
      //
      if (_isRunning && (kc == 13 || kc == 9 || kc == 38 || kc == 40)) {
        // the command line is hidden until the running command finishes
      } else if (kc == 13) { // enter
        onEnter();
      } else if (kc == 9) { // tab
        tabComplete();
      } else if (kc == 38) {
        back();
      } else if (kc == 40) {
        forward();
      } else if (kc == 32 && (!typing || (inputText === '' && typingInConsole))) {
        // space bar toggles the console tab if nothing has been typed
        gui.toggleSidebarPanel('console');
      } else if (!typing && e.target != input.node() && !metaKey(e)) {
        // typing returns focus, unless a meta key is down (to allow Cmd-C copy)
        // or user is typing in a different input area somewhere
        input.node().focus();
        capture = false;
      } else if (/\n\n$/.test(inputText) && e.key && e.key.length == 1) {
        // Convert double newline to single on first typing after \ continuation
        // (for compatibility with Firefox; see onEnter() function)
        // Assumes that cursor is at end of text (TODO: remove this assumption)
        toCommandLine(inputText.substr(0, inputText.length - 1) + e.key);
      } else {
        capture = false; // normal typing
      }

    // various shortcuts (while not typing in an input field or editable el)
    } else if (!typing) {
       if (kc == 32) { // space bar toggles the console tab
        capture = true;
        gui.toggleSidebarPanel('console');
      // } else if (kc == 73) { // letter i opens inspector
      //   gui.dispatchEvent('interaction_toggle');
      } else if (kc == 72) { // letter h resets map extent
        gui.dispatchEvent('map_reset');
      } else if (kc == 13) {
        gui.dispatchEvent('enter_key', evt); // signal for default buttons on any open menus
      }
    }

    if (capture) {
      e.preventDefault();
    }
  }

  function tabComplete() {
    var line = readCommandLine(),
        match = /\w+$/.exec(line),
        stub = match ? match[0] : '',
        names, name;
    if (!stub) return;
    names = getCompletionWords();
    names = names.filter(function(name) {
      return name.indexOf(stub) === 0;
    });
    if (names.length > 0) {
      name = internal.getCommonFileBase(names);
      if (name.length > stub.length) {
        toCommandLine(line.substring(0, match.index) + name);
      }
    }
  }

  // get active layer field names and other layer names
  function getCompletionWords() {
    var active = model.getActiveLayer();
    var lyr = active && active.layer;
    var fieldNames = lyr && lyr.data ? lyr.data.getFields() : [];
    var lyrNames = lyr ? findOtherLayerNames(lyr) : [];
    return fieldNames.concat(lyrNames, gui.commandFiles.getNames());
  }

  function findOtherLayerNames(lyr) {
    return model.getLayers().reduce(function(memo, o) {
      var name = o.layer.name;
      if (name && name != lyr.name) {
        memo.push(name);
      }
      return memo;
    }, []);
  }

  function readCommandLine() {
    // return input.node().textContent.trim();
    return input.node().textContent;
  }

  function toCommandLine(str) {
    input.node().textContent = str;
    placeCursor();
  }

  function peekHistory(i) {
    var idx = history.length - 1 - (i || 0);
    return idx >= 0 ? history[idx] : null;
  }

  function toHistory(str) {
    if (historyId > 0) { // if we're back in the history stack
      if (peekHistory() === '') {
        // remove empty string (which may have been appended when user started going back)
        history.pop();
      }
      historyId = 0; // move back to the top of the stack
    }
    if (str && str != peekHistory()) {
      history.push(str);
    }
  }

  function fromHistory() {
    toCommandLine(peekHistory(historyId));
  }

  function back() {
    if (history.length === 0) return;
    if (historyId === 0) {
      history.push(readCommandLine());
    }
    historyId = Math.min(history.length - 1, historyId + 1);
    fromHistory();
  }

  function forward() {
    if (historyId <= 0) return;
    historyId--;
    fromHistory();
    if (historyId === 0) {
      history.pop();
    }
  }

  function clear() {
    log.empty();
    scrollDown();
  }

  function getCommandFlags(commands) {
    return commands.reduce(function(memo, cmd) {
      memo[cmd.name] = true;
      return memo;
    }, {});
  }

  function onEnter() {
    var str = readCommandLine();
    var wrap = /\\\n?$/.test(str); // \n? is to workaround odd Chrome behavior (newline appears after eol backslash)
    if (wrap) {
      toCommandLine(str.trim() + '\n\n'); // two newlines needed in all tested browsers
    } else {
      submit(str);
    }
  }

  // display char codes in string (for debugging console input)
  function strCodes(str) {
    return str.split('').map(function(c) {return c.charCodeAt(0);}).join(',');
  }

  function submit(str, runOpts) {
    // remove newlines
    // TODO: remove other whitespace at beginning + end of lines
    // var cmd = str.replace(/\\?\n/g, ' ').trim();
    var cmd = str.trim();
    toLog(CURSOR + str);
    toCommandLine('');
    if (cmd) {
      if (cmd == 'clear') {
        clear();
      } else if (cmd == 'tips') {
        printExamples();
      } else if (cmd == 'context') {
        toLog(stringifyRuntimeStateContext(gui));
      } else if (cmd == 'context download') {
        saveRuntimeContext();
      } else if (cmd == 'history') {
        toLog(gui.session.toCommandLineString());
      } else if (cmd == 'layers') {
        message("Available layers:",
          internal.getFormattedLayerList(model));
      } else if (cmd == 'close' || cmd == 'exit' || cmd == 'quit') {
        turnOff();
      } else if (/^projd/.test(cmd)) {
        // set the display CRS (for testing)
        setDisplayProjection(gui, cmd);
      } else {
        line.hide(); // hide cursor while command is being run
        _isRunning = true;
        // quit certain edit modes
        if (!gui.interaction.modeWorksWithConsole(gui.interaction.getMode())) {
          gui.interaction.turnOff();
        }
        runMapshaperCommands(cmd, function(err, flags) {
          _isRunning = false;
          if (flags) {
            gui.clearMode();
          }
          if (err) {
            onError(err);
          } else if (runOpts?.onSuccess) {
            runOpts.onSuccess();
          }
          line.show();
          input.node().focus();
        }, Object.assign({typed: true}, runOpts));
      }
      toHistory(str);
    }
  }

  // A command session is for a panel that applies its edits as they are made
  // (a live preview) but should leave one undo state and one history command
  // for the whole set: the commands run with session.run() share one undo
  // transaction, which keeps the state from before the first of them; each
  // one replaces the session's previous command in the session history; and
  // finish() adds the transaction to the undo history as one state.
  //
  // Nothing else may add an undo state while a session's is still to come, or
  // undoing that state would also take back the session's edits without
  // saying so. So another command finishes the session before it runs, and
  // Undo and Redo finish it before they act (Undo#addPendingCommit()). The
  // panel finishes it when it closes. A finished session can be run again,
  // which starts a new set.
  //
  // opts.label     the undo state's label
  // opts.onCommit  called as the state is added; may return {onUndo, onRedo},
  //                called after the state is undone or redone, for GUI state
  //                that goes with the edits
  function createCommandSession(optsArg) {
    var opts = optsArg || {};
    var busy = Promise.resolve();
    var queued = null;
    var unregisterCommit = null;
    var session = {
      tx: null,
      historyIds: [],
      flags: {},
      // Runs a command string. A command submitted while an earlier one is
      // still running waits for it, and replaces any other that is waiting,
      // so that a burst of edits runs the first and the last of them.
      run: function(cmd, done) {
        if (queued) {
          queued.cmd = cmd;
          queued.callbacks.push(done);
          return;
        }
        queued = {cmd: cmd, callbacks: [done]};
        // busy must settle and never reject: finish() waits on it, and every
        // other command waits on finish() while this session is active
        busy = busy.then(function() {
          var job = queued;
          queued = null;
          return new Promise(function(resolve) {
            runMapshaperCommands(job.cmd, function(err, flags) {
              job.callbacks.forEach(function(cb) {
                callSafely(cb, err, flags);
              });
              resolve();
            }, {session: session});
          });
        }).catch(reportUnexpectedError);
      },
      finish: function() {
        return busy.then(commit);
      },
      isPending: function() {
        return activeSession == session;
      },
      // for runMapshaperCommands()
      activate: activate
    };
    return session;

    function commit() {
      var tx = session.tx,
          historyIds = session.historyIds,
          flags = session.flags,
          callbacks;
      session.tx = null;
      session.historyIds = [];
      session.flags = {};
      if (activeSession == session) activeSession = null;
      if (unregisterCommit) unregisterCommit();
      unregisterCommit = null;
      if (!tx || !isCommandUndoEnabled()) return;
      callbacks = opts.onCommit ? opts.onCommit() || {} : {};
      return getStoredUndoHistory(gui).addTransaction(tx, {
        flags: flags,
        entryPrefix: 'command-session',
        changesEditTarget: true,
        onUndo: function() {
          gui.session.setCommandsActive(historyIds, false);
          if (callbacks.onUndo) callbacks.onUndo();
        },
        onRedo: function() {
          gui.session.setCommandsActive(historyIds, true);
          if (callbacks.onRedo) callbacks.onRedo();
        }
      }).catch(function(e) {
        console.error(e);
        consoleWarn('Undo state was not saved:', e.message || e);
      });
    }

    function activate() {
      if (activeSession == session) return;
      activeSession = session;
      session.tx = createCommandUndoTransaction(opts.label || '');
      if (gui.undo && gui.undo.addPendingCommit) {
        unregisterCommit = gui.undo.addPendingCommit(session.finish);
      }
    }

  }

  // runOpts.session  see createCommandSession()
  // runOpts.typed    the commands were typed into the console. Commands that
  //                  the GUI runs for a panel or tool are run as if with -quiet,
  //                  so their messages don't fill the console (errors still
  //                  reach the caller).
  //
  // Some commands take a while (e.g. -fetch, or -deshadow in a worker), and
  // the GUI stays responsive while they run. Commands run one at a time, in
  // the order they were submitted, so a command submitted meanwhile waits:
  // otherwise it could finish first, and the session history would list it
  // first, and the two would share the active undo transaction. Undo and Redo
  // wait as well (Undo#addPendingCommit()), or they would take back the state
  // before the running command while the command still uses it.
  function runMapshaperCommands(str, done, runOpts) {
    var session = runOpts && runOpts.session || null;
    var quiet = !(runOpts && runOpts.typed);
    // A command session is a panel's edits to the active layer, so it is
    // taken to change the layer being edited, like a command that says so.
    var changesEditTarget = !!(runOpts && runOpts.changesEditTarget) || !!session;
    var commands, checkpoint, release, unregisterRun;
    if (runningCommands) {
      runAfter(runningCommands);
      return;
    }
    if (activeSession && activeSession != session) {
      // the session's commit clears activeSession before anything in it can
      // fail, so running again after a failure does not loop
      runAfter(activeSession.finish());
      return;
    }
    checkpoint = gui.undo && gui.undo.checkpointEditSession ?
      gui.undo.checkpointEditSession(changesEditTarget) : null;
    if (checkpoint) {
      runAfter(checkpoint);
      return;
    }
    startRun();
    try {
      if (session) session.activate();
      commands = internal.parseConsoleCommands(str);
      // don't add info commands to console history
      // (for one thing, they interfere with target resetting)
      commands = internal.runAndRemoveInfoCommands(commands);
      prepareRunCommands(commands);
    } catch (e) {
      return finish(e, {});
    }
    if (commands.length === 0) return finish();
    try {
      applyParsedCommands(commands, str, session, quiet, changesEditTarget, runOpts?.imports, function(err, flags) {
        if (flags) {
          callSafely(function() { model.updated(flags); }); // info commands do not return flags
        }
        finish(err, flags);
      });
    } catch (e) {
      finish(e, {});
    }

    function runAfter(promise) {
      promise.catch(reportUnexpectedError).then(function() {
        runMapshaperCommands(str, done, runOpts);
      });
    }

    function startRun() {
      var promise = new Promise(function(resolve) { release = resolve; });
      runningCommands = promise;
      unregisterRun = gui.undo && gui.undo.addPendingCommit ?
        gui.undo.addPendingCommit(function() { return promise; }) : null;
    }

    function finish(err, flags) {
      runningCommands = null;
      if (unregisterRun) unregisterRun();
      if (release) release();
      if (gui.undo && gui.undo.restartEditSession) {
        callSafely(function() { gui.undo.restartEditSession(); });
      }
      callSafely(done, err, flags);
    }
  }

  // An exception thrown by a command's callback, or by the map update after the
  // command, would otherwise be lost in a promise, and a session's queue (see
  // createCommandSession()) would never be released
  function callSafely(fn) {
    var args = Array.prototype.slice.call(arguments, 1);
    if (!fn) return;
    try {
      fn.apply(null, args);
    } catch (e) {
      reportUnexpectedError(e);
    }
  }

  function reportUnexpectedError(e) {
    console.error(e);
    if (gui.alert) gui.alert(e.message || String(e), 'Error');
  }

  function prepareRunCommands(commands) {
    var cache = gui.commandFiles.getInputCache();
    commands.forEach(function(cmd) {
      if (cmd.name != 'run') return;
      cmd.options.input = cache;
      cmd.options.validate_commands = validateBrowserRunCommands;
    });
  }

  // Receives the parsed commands of each command file, before they are run
  function validateBrowserRunCommands(commands) {
    commands.forEach(function(cmd) {
      if (['include', 'require', 'external'].includes(cmd.name)) {
        internal.stop('The ' + cmd.name +
          ' command cannot be run from a command file in the web console.');
      }
    });
    if (gui.heldImports) gui.heldImports.prepareCommands(commands);
  }

  function applyParsedCommands(commands, commandString, session, quiet, changesEditTarget, imports, done) {
    var active = model.getActiveLayer(),
        prevArcs = active?.dataset.arcs,
        prevTable = active?.layer.data,
        prevTableSize = prevTable ? prevTable.size() : 0,
        prevArcCount = prevArcs ? prevArcs.size() : 0,
        arcRevisions = getArcRevisions(model.getDatasets()),
        undoTransaction = session ? session.tx : createCommandUndoTransaction(commandString),
        job = new internal.Job(model),
        commandStart = Date.now();

    job.defs = globals; // share globals between runs
    job.vars = sharedVars; // share templating scope between runs
    if (undoTransaction) {
      setActiveUndoTransaction(undoTransaction);
    }
    // Notify listeners (e.g. comparison overlay) before the model is mutated,
    // so they can snapshot the pre-command state of the active layer.
    gui.dispatchEvent('command_start', {commands: commands});
    if (commands.some(function(cmd) { return internal.commandCanBeInterrupted(cmd.name); })) {
      startInterruptible(job);
    }
    if (imports) {
      gui.heldImports = new HeldImports(model, imports);
    }
    try {
      // -quiet is a setting, read and removed by runParsedCommands()
      internal.runParsedCommands(quiet ? [{name: 'quiet', options: {}}].concat(commands) : commands,
        job, onCommandsDone);
    } catch(e) {
      endInterruptible();
      releaseHeldImports();
      if (undoTransaction) {
        clearActiveUndoTransaction(undoTransaction);
      }
      throw e;
    }

    // (this can change the data, so it needs to run before the undo transaction ends)
    function releaseHeldImports() {
      var ids = gui.heldImports ? gui.heldImports.release() : null;
      gui.heldImports = null;
      return ids;
    }

    function onCommandsDone(err) {
      endInterruptible();
      var replacedIds = releaseHeldImports();
      var flags = getCommandFlags(commands),
          historyIds = [],
          active2 = model.getActiveLayer(),
          postArcs = active2?.dataset.arcs,
          postArcCount = postArcs ? postArcs.size() : 0,
          postTable = active2?.layer.data,
          postTableSize = postTable ? postTable.size() : 0,
          sameTable = prevTable == postTable && prevTableSize == postTableSize,
          sameArcs = prevArcs == postArcs && postArcCount == prevArcCount;

      if (undoTransaction) {
        clearActiveUndoTransaction(undoTransaction);
      }
      // kludge to signal map that filtered arcs need refreshing
      // TODO: find a better solution, outside the console
      if (!sameArcs || arcRevisionsHaveChanged(arcRevisions)) {
        flags.arc_count = true;
      }
      if (sameTable) {
        flags.same_table = true;
      }
      // A -run command can contain any number of nested commands. The outer
      // command name does not describe which display caches or controls the
      // nested commands changed, so refresh conservatively.
      if (flags.run) {
        flags.arc_count = true;
        flags.select = true;
        flags.same_table = false;
      }
      if (active && active?.layer == active2?.layer) {
        // this can get set after some commands that don't set a new target
        // (e.g. -dissolve)
        flags.select = true;
      }
      // signal the map to update even if an error has occured, because the
      // commands may have partially succeeded and changes may have occured to
      // the data.
      if (!err) {
        commandString = internal.standardizeConsoleCommands(commandString);
        if (session) {
          // the session's previous command is at the end of the history, and
          // an inactive tail is discarded by the next command added
          gui.session.setCommandsActive(session.historyIds, false);
        }
        historyIds.push(gui.session.consoleCommands(commandString, replacedIds));
        // kludge to terminate unclosed -if blocks
        if (commandString.includes('-if') && !commandString.includes('-endif')) {
          historyIds.push(gui.session.consoleCommands('-endif'));
        }
      }
      if (session) {
        if (!err) session.historyIds = historyIds;
        Object.assign(session.flags, flags);
        if (!undoTransaction) discardHistoryAfterUnrecordedCommand();
        logCommandTiming(commandString, commands, err, Date.now() - commandStart, null);
        done(err, flags);
        return;
      }
      addCommandUndoHistory(undoTransaction, err, flags, historyIds, changesEditTarget).then(function(undoTiming) {
        logCommandTiming(commandString, commands, err, Date.now() - commandStart, undoTiming);
        done(err, flags);
      }).catch(function(e) {
        console.error(e);
        consoleWarn('Undo state was not saved:', e.message || e);
        logCommandTiming(commandString, commands, err || e, Date.now() - commandStart, {
          error: e.message || String(e)
        });
        done(err, flags);
      });
    }
  }

  // The Stop link shows only if the command looks like it has a while to go,
  // so that it doesn't flash on just before a command finishes. Each step is
  // [ms since the start, share of the work done (from the progress meter)
  // below which the link shows]
  var STOP_LINK_STEPS = [[2000, 0.25], [8000, 0.75], [12000, Infinity]];

  function startInterruptible(job) {
    var t0 = Date.now();
    interruptibleJob = job;
    stopLink.show();
    stopStatus.text(' (Ctrl-C)');
    internal.resetProgressShare();
    scheduleStep(0);

    function scheduleStep(i) {
      var step = STOP_LINK_STEPS[i];
      stopTimer = setTimeout(function() {
        if (internal.getProgressShare() < step[1]) {
          stopLine.show();
          scrollDown();
        } else {
          scheduleStep(i + 1);
        }
      }, Math.max(0, step[0] - (Date.now() - t0)));
    }
  }

  function endInterruptible() {
    interruptibleJob = null;
    clearTimeout(stopTimer);
    stopLine.hide();
  }

  function interruptCommand() {
    if (!interruptibleJob) return;
    interruptibleJob.interrupt();
    stopLink.hide();
    stopStatus.text('Stopping...');
  }

  function createCommandUndoTransaction(commandString) {
    var Transaction;
    if (!isCommandUndoEnabled()) return null;
    getStoredUndoHistory(gui).getPayloadStore();
    Transaction = internal.UndoTransaction.UndoTransaction || internal.UndoTransaction;
    return new Transaction(commandString);
  }

  function setActiveUndoTransaction(tx) {
    var tracking = internal.UndoTracking;
    if (tracking && tracking.setActiveUndoTransaction) {
      tracking.setActiveUndoTransaction(tx);
    } else {
      internal.setActiveUndoTransaction(tx);
    }
  }

  function clearActiveUndoTransaction(tx) {
    var tracking = internal.UndoTracking;
    if (tracking && tracking.clearActiveUndoTransaction) {
      tracking.clearActiveUndoTransaction(tx);
    } else {
      internal.clearActiveUndoTransaction(tx);
    }
  }

  // The command's changes are on the map, and in the session history, before
  // its undo state is stored, so an Undo pressed in between waits for the
  // state rather than taking back the command before it.
  async function addCommandUndoHistory(tx, err, flags, historyIds, changesEditTarget) {
    var promise, unregister;
    if (!isCommandUndoEnabled()) {
      discardHistoryAfterUnrecordedCommand();
      return {skipped: true};
    }
    promise = storeCommandUndoState(tx, err, flags, historyIds, changesEditTarget);
    unregister = gui.undo && gui.undo.addPendingCommit ?
      gui.undo.addPendingCommit(function() { return promise; }) : null;
    try {
      return await promise;
    } finally {
      if (unregister) unregister();
    }
  }

  function storeCommandUndoState(tx, err, flags, historyIds, changesEditTarget) {
    return getStoredUndoHistory(gui).addTransaction(tx, {
      error: err,
      flags: flags,
      entryPrefix: 'command',
      changesEditTarget: changesEditTarget,
      onUndo: function() {
        gui.session.setCommandsActive(historyIds, false);
      },
      onRedo: function() {
        gui.session.setCommandsActive(historyIds, true);
      }
    });
  }

  function isCommandUndoEnabled() {
    if (!gui.undo || typeof gui.undo.addHistoryState != 'function') return false;
    return appUndoIsEnabled(gui);
  }

  // A command that was not recorded makes every state already in the history
  // unsafe to apply: undoing one would restore the data as it stood before this
  // command as well, without saying so.
  //
  // This is not hypothetical while undo is switched off. Interaction undo --
  // vertex, point and rectangle drags, and attribute edits -- records itself
  // whether or not the setting is on, so without this a drag, a command and
  // another drag would leave a history that quietly spans the command.
  //
  // Any unrecorded command clears it, including one that changed nothing:
  // knowing what a command touched is exactly what the transaction that was not
  // captured would have told us.
  function discardHistoryAfterUnrecordedCommand() {
    if (!gui.undo || !gui.undo.canUndo() && !gui.undo.canRedo()) return;
    gui.undo.clear();
  }

  function logCommandTiming(commandString, commands, err, totalMillis, undoTiming) {
    var enabled = getQueryFlag('command-timing') == 'on' ||
      getQueryFlag('undo-timing') == 'on';
    var undoMillis = undoTiming && undoTiming.undoMillis || 0;
    if (!enabled || typeof console == 'undefined' || !console.log) return;
    console.log('[mapshaper command timing]', {
      command: commandString,
      commandNames: commands.map(function(cmd) { return cmd.name; }),
      failed: !!err,
      commandMillis: totalMillis - undoMillis,
      undoMillis: undoMillis,
      redoCaptureMillis: undoTiming && undoTiming.redoCaptureMillis || 0,
      storeMillis: undoTiming && undoTiming.storeMillis || 0,
      totalMillis: totalMillis,
      undo: undoTiming || null
    });
  }

  function getQueryFlag(key) {
    var rxp, match;
    if (typeof window == 'undefined' || !window.location) return null;
    rxp = new RegExp('[?&]' + key + '=([^&]+)');
    match = rxp.exec(window.location.search);
    return match ? decodeURIComponent(match[1]) : null;
  }

  function onError(err) {
    if (utils.isString(err)) {
      consoleStop(err);
    } else if (err.name == 'UserError' ) {
      // stop() has already been called, don't need to log
      console.error(err.stack);
    } else if (err.name) {
      console.error(err.stack);
      // log to console window
      consoleWarning(err.message);
    }
  }

  function consoleStop() {
    var msg = GUI.formatMessageArgs(arguments);
    consoleWarning(msg);
    throw new UserError(msg);
  }

  function consoleWarning() {
    var msg = GUI.formatMessageArgs(arguments);
    toLog(msg, 'console-error');
  }

  // Routed from internal.warn() while the console is open. Distinct from
  // consoleWarning() (which is used for hard-stop errors) so the styling
  // can differ -- warnings shouldn't read as red "something went wrong",
  // they're just heads-ups about how the input was interpreted.
  function consoleWarn() {
    if (internal.getStashedVar('QUIET')) return;
    toLog(GUI.formatMessageArgs(arguments), 'console-warn');
  }

  // Like the CLI, -quiet (which the GUI's own commands run with, see
  // runMapshaperCommands()) silences messages and warnings, not errors
  function consoleMessage() {
    var structured = getStructuredConsoleMessage(arguments);
    var msg;
    if (internal.getStashedVar('QUIET')) return;
    if (internal.loggingEnabled()) {
      if (structured && structured.type == 'mapshaper-console-progress') {
        showProgress(structured);
      } else if (structured) {
        toLogNode(renderStructuredConsoleMessage(structured), 'console-message');
      } else {
        msg = GUI.formatMessageArgs(arguments);
        toLog(msg, 'console-message');
      }
    }
  }

  function consoleError() {
    var msg = GUI.formatMessageArgs(arguments);
    throw new Error(msg);
  }

  // Glyphs from internal.progress() accumulate on one line, which ends at the
  // next message or at internal.endProgress()
  function showProgress(msg) {
    if (msg.done) {
      progressLine = null;
      return;
    }
    if (!progressLine) {
      progressLine = El('div').addClass('console-message').appendTo(log);
    }
    appendProgressGlyphs(progressLine.node(), msg.glyph);
    scrollDown();
  }

  // The line can wrap after any dot, but not within a percentage (e.g. 50%)
  function appendProgressGlyphs(node, str) {
    str.split(/(\d+%)/).forEach(function(part, i) {
      var span, pieces;
      if (i % 2 == 1) {
        span = document.createElement('span');
        span.className = 'console-progress-mark';
        span.textContent = part;
        node.appendChild(span);
        return;
      }
      pieces = part.split('.');
      pieces.forEach(function(text, j) {
        if (text) node.appendChild(document.createTextNode(text));
        if (j < pieces.length - 1) {
          node.appendChild(document.createTextNode('.'));
          node.appendChild(document.createElement('wbr'));
        }
      });
    });
  }

  function printExample(comment, command) {
    toLog(comment, 'console-message');
    toLog(command, 'console-example');
  }

  function printExamples() {
    printExample("See a list of all console commands", CURSOR + "help");
    printExample("Get help using a single command", CURSOR + "help innerlines");
    printExample("Get information about imported datasets", CURSOR + "info");
    printExample("Print bot/debug runtime context as JSON", CURSOR + "context");
    printExample("Display browser session as shell commands", CURSOR + "history");
    printExample("Delete one state from a national dataset", CURSOR + "filter 'STATE != \"Alaska\"'");
    printExample("Aggregate counties to states by dissolving shared edges" , CURSOR + "dissolve 'STATE'");
    printExample("Clear the console", CURSOR + "clear");
  }

  function renderStructuredConsoleMessage(msg) {
    if (msg.type == 'mapshaper-console-help') {
      return renderHelpMessage(msg.lines);
    }
    if (msg.type == 'mapshaper-console-info') {
      return renderInfoMessage(msg.layers);
    }
    return document.createTextNode('');
  }

  function renderHelpMessage(lines) {
    var container = document.createElement('div');
    var rows = [];
    container.className = 'console-help';
    (lines || []).forEach(function(line) {
      if (Array.isArray(line)) {
        rows.push(line);
      } else {
        flushRows();
        appendHelpLine(container, line);
      }
    });
    flushRows();
    return container;

    function flushRows() {
      if (rows.length > 0) {
        container.appendChild(renderKeyValueTable(rows, 'console-help-table'));
        rows = [];
      }
    }
  }

  function appendHelpLine(container, line) {
    var div = document.createElement('div');
    div.className = line ? 'console-help-line' : 'console-help-spacer';
    div.textContent = line || '';
    container.appendChild(div);
  }

  function renderInfoMessage(layers) {
    var container = document.createElement('div');
    container.className = 'console-info';
    (layers || []).forEach(function(info) {
      var section = document.createElement('div');
      var title = document.createElement('div');
      section.className = 'console-info-layer';
      title.className = 'console-info-title';
      title.textContent = 'Layer: ' + (info.layer_name || '[unnamed layer]');
      section.appendChild(title);
      section.appendChild(renderKeyValueTable(internal.getLayerInfoRows(info), 'console-info-table'));
      if (!info.raster_type) {
        section.appendChild(renderAttributeInfoTable(info.attribute_data));
      }
      container.appendChild(section);
    });
    return container;
  }

  function renderAttributeInfoTable(fields) {
    var wrapper = document.createElement('div');
    var title = document.createElement('div');
    wrapper.className = 'console-attribute-info';
    title.className = 'console-info-subtitle';
    title.textContent = 'Attribute data';
    wrapper.appendChild(title);
    if (!fields) {
      var none = document.createElement('div');
      none.className = 'console-info-empty';
      none.textContent = '[none]';
      wrapper.appendChild(none);
      return wrapper;
    }
    wrapper.appendChild(renderDataTable(
      [['Field', 'First value']].concat(fields.map(function(o) {
        var valKey = 'first_value' in o ? 'first_value' : 'value';
        return [o.field, formatInfoValue(o[valKey])];
      })),
      'console-attribute-table'
    ));
    return wrapper;
  }

  function renderKeyValueTable(rows, className) {
    return renderDataTable(rows, className + ' console-key-value-table');
  }

  function renderDataTable(rows, className) {
    var table = document.createElement('table');
    var tbody = document.createElement('tbody');
    table.className = className;
    rows.forEach(function(row, i) {
      var tr = document.createElement('tr');
      row.forEach(function(val) {
        var cell = document.createElement(i === 0 && rows.length > 1 && className == 'console-attribute-table' ? 'th' : 'td');
        cell.textContent = val == null ? '' : String(val);
        tr.appendChild(cell);
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    return table;
  }

  function formatInfoValue(val) {
    if (val === null || val === undefined) return '';
    if (utils.isString(val)) {
      return "'" + val.replace(/[\r\t\n]/g, function(c) {
        return c == '\n' ? '\\n' : c == '\r' ? '\\r' : '\\t';
      }) + "'";
    }
    if (utils.isNumber(val) || val === true || val === false) {
      return String(val);
    }
    return JSON.stringify(val);
  }

  function saveRuntimeContext() {
    var json = stringifyRuntimeStateContext(gui);
    saveBlobToLocalFile2('mapshaper-runtime-context.json', new Blob([json], {type: 'application/json'}));
    toLog('Saved runtime context to mapshaper-runtime-context.json', 'console-message');
  }

}
