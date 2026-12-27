import { promptToRunCommandFiles, getRunCommand } from './gui-command-file-prompt';
import { CatalogControl } from './gui-catalog-control';
import { utils, internal, stop } from './gui-core';
import { El } from './gui-el';
import { SimpleButton } from './gui-elements';
import { GUI } from './gui-lib';
import { importSessionData } from './gui-session-snapshot-control';
import { considerReprojecting, loadGeopackageLib, getGeoPackageFeatureTables, loadGeoParquetLib, loadGeoTIFFLib } from './gui-import-utils';
import { persistRasterSourceForDataset } from './gui-raster-source-store';
import {
  addUndoTransactionToHistory,
  createUndoTransaction
} from './gui-app-undo';

// @cb function(<FileList>)
function DropControl(gui, el, cb) {
  var area = El(el);
  // blocking drag events enables drop event
  area.on('dragleave', block)
      .on('dragover', block)
      .on('drop', ondrop)
      .on('paste', onpaste);
  area.node().addEventListener('paste', onpaste);
  // TODO: use same function for drop and paste
  function ondrop(e) {
    var files = e.dataTransfer.files;
    var types = e.dataTransfer.types;
    block(e);
    if (files.length) {
      cb(files);
    } else if (types.includes('text/uri-list')) {
      cb(e.dataTransfer.getData('text/uri-list').split(','));
    } else if (types.includes('text/html')) {
      // drag-dropping a highlighted link may pull in a chunk of html
      var urls = pastedHtmlToUrls(e.dataTransfer.getData('text/html'));
      if (urls.length) {
        cb(urls);
      }
    }
  }
  function onpaste(e) {
    var types = Array.from(e.clipboardData.types || []).join(',');
    var items = Array.from(e.clipboardData.items || []);
    var files, str, urls;
    if (GUI.textIsSelected()) {
      // user is probably pasting text into an editable text field
      return;
    }
    block(e);
    // Browser compatibility (tested on MacOS only):
    // Chrome and Safari: full support
    // FF: supports pasting JSON and CSV from the clipboard but not files.
    //     Single files of all types are pasted as a string and an image/png
    //     Multiple files are pasted as a string containing a list of file names

    // import text from the clipboard (could be csv, json, a url, etc)
    // formatted text can be available as both text/plain and text/html (e.g.
    //   a JSON data object copied from a GitHub issue).
    //

    // if html is present, it could be data (e.g. from Google Sheets) or a pasted link.
    // first we check for a link
    if (types.includes('text/html')) {
      urls = pastedHtmlToUrls(e.clipboardData.getData('text/html'));
      if (urls.length) {
        return cb(urls);
      }
    }
    if (types.includes('text/plain')) {
      // text from clipboard (supported by Chrome, FF, Safari)
      // TODO: handle FF case of string containing multiple file names.
      str = e.clipboardData.getData('text/plain');
      urls = pastedTextToUrls(str);
      if (urls.length) {
        return cb(urls);
      }
      files = [pastedTextToFile(str)];
    } else {
      files = items.map(function(item) {
        return item.kind == 'file' && !item.type.includes('image') ?
          item.getAsFile() : null;
      });
    }
    files = files.filter(Boolean);
    if (files.length) {
      cb(files);
    } else {
      gui.alert('Pasted content could not be imported.');
    }
  }
  function block(e) {
    e.preventDefault();
    e.stopPropagation();
  }
}

function pastedHtmlToUrls(html) {
  var hrefRegex = /href\s*=\s*["']([^"']+)["']/gi;
  var matches = html.matchAll(hrefRegex);
  var urls = Array.from(matches, match => match[1]);
  return urls;
}

function pastedTextToUrls(str) {
  if (!looksLikeUrl(str)) return [];
  var regex = /https?:\/\/[^\s]+?(?=[\s,]|$)/g;
  var matches = str.matchAll(regex);
  var urls = Array.from(matches, match => match[0]);
  return urls;
}

function pastedTextToFile(str) {
  var type = internal.guessInputContentType(str);
  var name;
  if (type == 'text') {
    name = 'pasted.txt';
  } else if (type == 'json') {
    name = 'pasted.json';
  } else {
    return null;
  }
  var blob = new Blob([str]);
  return new File([blob], name);
}

function looksLikeUrl(str) {
  return /^https?:\/\//.test(str);
}

// @el DOM element for select button
// @cb function(<FileList>)
function FileChooser(el, cb) {
  var btn = El(el).on('click', function() {
    input.el.click();
  });
  var input = El('form')
    .addClass('file-control').appendTo('body')
    .newChild('input')
    .attr('type', 'file')
    .attr('multiple', 'multiple')
    .on('change', onchange);

  async function onchange(e) {
    var files = e.target.files;
    // files may be undefined (e.g. if user presses 'cancel' after a file has been selected)
    if (files) {
      // disable the button while files are being processed
      btn.addClass('selected');
      input.attr('disabled', true);
      await cb(files);
      btn.removeClass('selected');
      input.attr('disabled', null);
    }
  }
}

export function ImportControl(gui, opts) {
  var model = gui.model;
  var initialImport = true;
  var importCount = 0;
  var importTotal = 0;
  var useQuickView = false;
  var queuedFiles = [];
  var pendingCommandFiles = []; // command files to run after importing
  var latestImports = []; // files from the latest import (see gui-held-imports.mjs)
  var gpkgLayerEntries = [];
  var gpkgSelectAllBtn = null;
  var gpkgListRequestId = 0;
  var gpkgListPending = false;
  var manifestFiles = opts.files || [];
  var catalog;

  if (opts.catalog) {
    catalog = new CatalogControl(gui, opts.catalog, downloadFiles);
  }

  var submitBtn = new SimpleButton('#import-options .submit-btn').on('click', importQueuedFiles);
  new SimpleButton('#import-options .cancel-btn').on('click', gui.clearMode);
  new DropControl(gui, 'body', receiveDroppedItems);
  new FileChooser('#import-options .add-btn', receiveFilesWithOption);
  new FileChooser('#add-file-btn', receiveFiles);
  // initDropArea('#import-quick-drop', true);
  // initDropArea('#import-drop');
  gui.keyboard.onMenuSubmit(El('#import-options'), importQueuedFiles);

  gui.addMode('import', turnOn, turnOff);
  gui.enterMode('import');

  function turnOn() {
    if (manifestFiles.length > 0) {
      downloadFiles(manifestFiles);
      manifestFiles = [];
    } else if (model.isEmpty()) {
      showImportMenu();
    }
  }

  // Draw and select what was imported. Called when import mode ends, and by
  // importQueuedFiles() if something else has already ended it.
  function finishImport() {
    if (importCount > 0) {
      onImportComplete();
      importTotal += importCount;
      importCount = 0;
    }
  }

  function turnOff() {
    var target;
    if (catalog) catalog.reset(); // re-enable clickable catalog
    finishImport();
    gui.clearProgressMessage();
    initialImport = false; // unset 'quick view' mode, if on
    clearQueuedFiles();
    hideImportMenu();
  }

  async function importQueuedFiles() {
    // gui.container.removeClass('queued-files');
    hideImportMenu();
    var files = queuedFiles;
    var undoTransaction = model.isEmpty() ? null : createUndoTransaction(gui, 'import files');
    var imported = false;
    try {
      if (files.length > 0) {
        queuedFiles = [];
        if (undoTransaction) {
          undoTransaction.captureCatalogBefore(model, {operation: 'importFiles'});
        }
        await importFiles(files, readImportOpts());
        imported = importCount > 0;
      }
    } catch(e) {
      console.log(e);
      pendingCommandFiles = []; // some of the data may be missing
      gui.alert(utils.htmlEscape(e.message), 'Import error');
    }
    if (gui.getMode() == 'import') {
      gui.clearMode(); // leaving import mode finishes the import
    } else {
      // A popup shown while files were loading (an alert about one file's
      // metadata, say) takes the app out of import mode, so leaving it is no
      // longer what finishes the import. Without this, the files that did load
      // would sit in the catalog undrawn.
      finishImport();
    }
    if (undoTransaction && imported) {
      addUndoTransactionToHistory(gui, undoTransaction, {
        flags: {select: true, arc_count: true},
        entryPrefix: 'import'
      });
    }
    runPendingCommandFiles();
  }

  // Run command files that were loaded with the page (see getImportOpts() in gui.mjs)
  async function runPendingCommandFiles() {
    var files = pendingCommandFiles;
    var imports = latestImports;
    var prompted = files.filter(function(file) { return file.command_action != 'run'; });
    pendingCommandFiles = [];
    latestImports = [];
    if (prompted.length > 0 && !await promptToRunCommandFiles(prompted)) {
      prompted.forEach(notifyCommandFile);
      files = files.filter(function(file) { return !prompted.includes(file); });
    }
    if (files.length > 0) {
      gui.console.runLoadedCommandFiles(getRunCommand(files), imports, prompted.length === 0);
    }
  }



  function onImportComplete() {
    // display last layer of last imported dataset
    // target = model.getDefaultTargets()[0];
    // model.selectLayer(target.layers[target.layers.length-1], target.dataset);
    if (opts.target && importTotal === 0) {
      var target = model.findCommandTargets(opts.target)[0];
      if (target) {
        model.setDefaultTarget([target.layers[0]], target.dataset);
      }
    }
    model.updated({select: true}); // trigger redraw
  }

  function clearQueuedFiles() {
    queuedFiles = [];
    clearGeoPackageLayerSelectionMenu();
    gui.container.removeClass('queued-files');
    gui.container.findChild('.dropped-file-list').empty();
  }

  function addFilesToQueue(files) {
    var index = {};
    queuedFiles = queuedFiles.concat(files).reduce(function(memo, f) {
      // filter out unreadable types and dupes
      if (internal.looksLikeContentFile(f.name) && f.name in index === false) {
        index[f.name] = true;
        memo.push(f);
      }
      return memo;
    }, []);
  }


  function showQueuedFiles() {
    var list = gui.container.findChild('.dropped-file-list').empty();
    queuedFiles.forEach(function(f) {
      var html = '<span>' + utils.htmlEscape(f.name) + '</span><img class="close-btn" draggable="false" src="images/close.png">';
      var entry = El('<div>').html(html);
      entry.appendTo(list);
      // init delete button
      GUI.onClick(entry.findChild('img.close-btn'), function(e) {
        e.stopPropagation();
        queuedFiles = queuedFiles.filter(function(item) {
          return item != f;
        });
        if (queuedFiles.length > 0) {
          showQueuedFiles();
          updateGeoPackageLayerSelectionMenu();
        } else {
          gui.clearMode();
        }
      });
    });
    updateImportSubmitState();
  }

  function receiveDroppedItems(arr) {
    if (utils.isString(arr[0])) { // assume array of URLs
      downloadFiles(arr);
    } else { // assume array of Files
      receiveFilesWithOption(arr);
    }
  }

  function receiveFilesWithOption(files) {
    var quickView = !El('.advanced-import-options').node().checked;
    receiveFiles(files, quickView);
  }

  async function receiveFiles(files, quickView) {
    var names = getFileNames(files);
    var expanded = [];
    if (files.length === 0) return;
    // quickView is false if the user checked "with advanced options"
    useQuickView = importTotal === 0 && quickView !== false && (opts.quick_view ||
        quickView);
    try {
      expanded = await expandFiles(files);
    } catch(e) {
      console.log(e);
      gui.alert(utils.htmlEscape(e.message), 'Import error');
      return;
    }
    addFilesToQueue(expanded);
    if (queuedFiles.length === 0) {
      var msg = `Unable to import data from: ${names.join(', ')}`;
      gui.alert(utils.htmlEscape(msg), 'Import error');
      return;
    }
    gui.enterMode('import');
    if (useQuickView) {
      await importQueuedFiles();
    } else {
      showImportMenu();
    }
  }

  function showImportMenu() {
    // gui.container.addClass('queued-files');
    El('#import-options').show();
    gui.container.classed('queued-files', queuedFiles.length > 0);
    updateSidebarTabZIndex();
    El('#path-import-options').classed('hidden', !filesMayContainPaths(queuedFiles));
    showQueuedFiles();
    updateGeoPackageLayerSelectionMenu();
  }

  function hideImportMenu() {
    // gui.container.removeClass('queued-files');
    gui.container.removeClass('sidebar-tabs-over-popup');
    El('#import-options').hide();
  }

  function updateSidebarTabZIndex() {
    gui.container.classed('sidebar-tabs-over-popup',
      queuedFiles.length === 0 && !gui.sidebarPanelIsOpen());
  }

  function getFileNames(files) {
    return Array.from(files).map(function(f) {return f.name;});
  }

  async function expandFiles(files) {
    var expanded = [], tmp;
    await wait(35); // pause a beat so status message can display
    for (var f of files) {
      var data = await readFileData(f);
      if (internal.isGzipFile(f.name)) {
        tmp = await readGzipFile(data);
      } else if (internal.isZipFile(f.name)) {
        tmp = await readZipFile(data);
      } else if (internal.isKmzFile(f.name)) {
        tmp = await readKmzFile(data);
      } else {
        tmp = [data];
      }
      tmp.forEach(function(o) {
        o.command_action = f.command_action;
        o.source = f.source;
        o.archive = tmp[0] == data ? null : f.name;
      });
      expanded = expanded.concat(tmp);
    }
    files.length = 0; // clear source array for gc (works?)
    return expanded;
  }

  async function importFiles(fileData, importOpts) {
    var commandFiles = extractCommandFiles(fileData);
    commandFiles.forEach(registerCommandFile);
    fileData = fileData.filter(function(file) {
      return commandFiles.indexOf(file) == -1;
    });
    var groups = groupFilesForImport(fileData, importOpts);
    var archives = fileData.reduce(function(memo, file) {
      memo[file.name] = file.archive;
      return memo;
    }, {});
    var datasets, historyId;
    latestImports = [];
    var optStr = GUI.formatCommandOptions(importOpts);
    fileData = null;
    for (var group of groups) {
      var groupImportOpts = getGroupImportOpts(group, importOpts);
      if (group.size > 4e7) {
        gui.showProgressMessage('Importing');
        await wait(35);
      }
      if (group[internal.PACKAGE_EXT]) {
        var fullRestore = await importSessionData(group[internal.PACKAGE_EXT].content, gui);
        importCount++;
        // Skip recording an -i command if the .msx import was a full project
        // restore: the previous session's history (including the original -i)
        // has already been reinstated, so adding another entry here would be
        // misleading. For the merge case, record the import as a regular -i
        // so the snapshot contributes a CLI-replayable entry to the session.
        if (!fullRestore) {
          gui.session.fileImported(group[internal.PACKAGE_EXT].filename, optStr);
        }
      } else if ((datasets = await importDataset(group, groupImportOpts))) {
        importCount++;
        historyId = gui.session.fileImported(group.filename, optStr);
        latestImports.push({
          filename: group.filename,
          archive: archives[group.filename],
          datasets: datasets,
          historyId: historyId
        });
        notifyMissingShapefileParts(group);
      }
    }
  }

  function extractCommandFiles(files) {
    return files.filter(function(file) {
      if (!internal.isPotentialCommandFile(file.name)) return false;
      file.commandFileContent = decodeCommandFileContent(file.content);
      return internal.stringLooksLikeCommandFile(file.commandFileContent);
    });
  }

  function decodeCommandFileContent(content) {
    if (utils.isString(content)) return content;
    return internal.decodeString(new Uint8Array(content), 'utf8');
  }

  function registerCommandFile(file) {
    file.replaced = gui.commandFiles.add(file.name, file.commandFileContent);
    if (file.command_action) {
      pendingCommandFiles.push(file);
    } else {
      notifyCommandFile(file);
    }
  }

  function notifyCommandFile(file) {
    if (!gui.notify) return;
    gui.notify({
      severity: 'info',
      title: file.replaced ? 'Command file replaced' : 'Command file loaded',
      body: 'Run ' + getRunCommand([file]) + ' in the console.',
      dedupKey: 'command-file:' + file.name
    });
  }

  // Surface a passive warning if a .shp file came in without its .dbf or .prj
  // sibling. Both files are technically optional, but their absence has very
  // different consequences (no attribute data, no projection metadata) and
  // users frequently load just the .shp by accident. Mapshaper generally
  // doesn't need .shx, so we don't warn about that.
  function notifyMissingShapefileParts(group) {
    if (!group.shp || !gui.notify) return;
    var missing = [];
    if (!group.dbf) missing.push({ext: '.dbf', why: 'no attribute data'});
    if (!group.prj) missing.push({ext: '.prj', why: 'no projection metadata'});
    if (!missing.length) return;
    var base = internal.getFileBase(group.shp.filename);
    var parts = missing.map(function(m) { return m.ext; }).join(' and ');
    var consequences = missing.map(function(m) { return m.why; }).join(', ');
    gui.notify({
      severity: 'warn',
      body: base + '.shp was loaded without its ' + parts +
            (missing.length > 1 ? ' files' : ' file') +
            ' (' + consequences + ').',
      dedupKey: 'shp-missing:' + base
    });
  }

  // Returns an array of datasets, or null if nothing was imported
  async function importDataset(group, importOpts) {
    var datasets;
    var imported = [];
    if (group.gpkg) {
      await loadGeopackageLib();
    }
    if (group.parquet) {
      await loadGeoParquetLib();
    }
    if (group.geotiff) {
      await loadGeoTIFFLib();
    }
    datasets = await internal.importDatasetsFromContent(group, importOpts);
    for (var d of datasets) {
      if (datasetIsEmpty(d)) continue;
      if (group.layername) {
        d.layers.forEach(lyr => lyr.name = group.layername);
      }
      await persistRasterSourceForDataset(d, group);
      // TODO: add popup here
      // save import options for use by repair control, etc.
      d.info.import_options = importOpts;
      try {
        await considerReprojecting(gui, d, importOpts);
      } catch(e) {
        gui.alert(e.message, 'Projection error');
        return null;
      }
      model.addDataset(d);
      imported.push(d);
    }
    return imported.length > 0 ? imported : null;
  }



  function filesMayContainPaths(files) {
    return utils.some(files, function(f) {
        var type = internal.guessInputFileType(f.name);
        return type == 'shp' || type == 'json' || type == 'gpkg' || type == 'parquet' ||
            type == 'png' || type == 'jpeg' || internal.isZipFile(f.name);
    });
  }

  function datasetIsEmpty(dataset) {
    return dataset.layers.every(function(lyr) {
      return internal.getFeatureCount(lyr) === 0;
    });
  }

  function isShapefilePart(name) {
    return /\.(shp|shx|dbf|prj|cpg)$/i.test(name);
  }

  function isRasterImagePart(name) {
    return /\.(png|jpg|jpeg|tfw|tifw|tiffw|pgw|pngw|jgw|jpw|jpgw|jpegw|wld|prj)$/i.test(name);
  }

  function readImportOpts() {
    var importOpts;
    if (useQuickView) {
      importOpts = {}; // default opts using quickview
    } else {
      var freeform = El('#import-options .advanced-options').node().value;
      importOpts = GUI.parseFreeformOptions(freeform, 'i');
    }
    return importOpts;
  }

  function getGroupImportOpts(group, importOpts) {
    var layersByFile, filename, selected;
    if (!group.gpkg) return importOpts;
    layersByFile = getSelectedGeoPackageLayersByFile();
    filename = group.gpkg.filename;
    selected = layersByFile[filename];
    if (!selected || selected.length === 0) return importOpts;
    return Object.assign({}, importOpts, {
      gpkg_layers: selected
    });
  }

  function clearGeoPackageLayerSelectionMenu() {
    gpkgLayerEntries = [];
    gpkgSelectAllBtn = null;
    gpkgListPending = false;
    var container = El('#gpkg-import-options');
    if (!container.node()) return;
    container.addClass('hidden');
    container.findChild('.gpkg-layer-list').empty();
  }

  function getQueuedGeoPackageFiles() {
    return queuedFiles.filter(function(file) {
      return internal.guessInputFileType(file.name) == 'gpkg';
    });
  }

  async function updateGeoPackageLayerSelectionMenu() {
    var gpkgFiles = getQueuedGeoPackageFiles();
    var requestId = ++gpkgListRequestId;
    clearGeoPackageLayerSelectionMenu();
    if (useQuickView || gpkgFiles.length === 0) {
      updateImportSubmitState();
      return;
    }
    gpkgListPending = true;
    updateImportSubmitState();
    try {
      var tablesByFile = await Promise.all(gpkgFiles.map(async function(file) {
        return {
          file: file,
          tables: await getGeoPackageFeatureTables(file.content)
        };
      }));
      if (requestId != gpkgListRequestId) return;
      renderGeoPackageLayerSelectionMenu(tablesByFile);
    } catch (e) {
      console.error(e);
      if (requestId == gpkgListRequestId) {
        clearGeoPackageLayerSelectionMenu();
        gui.alert(e.message || 'Unable to read GeoPackage layers', 'Import error');
      }
    } finally {
      if (requestId == gpkgListRequestId) {
        gpkgListPending = false;
        updateImportSubmitState();
      }
    }
  }

  function renderGeoPackageLayerSelectionMenu(tablesByFile) {
    var container = El('#gpkg-import-options');
    var list = container.findChild('.gpkg-layer-list').empty();
    gpkgLayerEntries = [];
    gpkgSelectAllBtn = null;
    tablesByFile.forEach(function(item) {
      var filename = item.file.name;
      var tables = item.tables || [];
      if (tables.length === 0) return;
      tables.forEach(function(tableName) {
        var label = El('label').addClass('gpkg-layer-item');
        var box = El('input')
          .attr('type', 'checkbox')
          .attr('data-gpkg-file', filename)
          .attr('data-gpkg-layer', tableName)
          .node();
        box.checked = true;
        box.addEventListener('click', updateGeoPackageSelectAllToggle);
        label.appendChild(box);
        label.appendChild(El('span').text(' ' + tableName));
        list.appendChild(label);
        var entry = {
          filename: filename,
          layer: tableName,
          checkbox: box
        };
        gpkgLayerEntries.push(entry);
      });
    });
    if (gpkgLayerEntries.length === 0) {
      container.addClass('hidden');
      return;
    }
    if (gpkgLayerEntries.length > 1) {
      list.node().insertBefore(initGeoPackageSelectAllToggle().node(), list.node().firstChild);
    }
    container.removeClass('hidden');
    updateGeoPackageSelectAllToggle();
  }

  function initGeoPackageSelectAllToggle() {
    var toggle = El('label').addClass('gpkg-layer-item');
    var btn = El('input')
      .attr('type', 'checkbox')
      .attr('value', 'toggle')
      .node();
    btn.checked = true;
    btn.addEventListener('click', function() {
      var state = getGeoPackageSelectionState();
      setGeoPackageLayerSelection(state != 'all');
      updateGeoPackageSelectAllToggle();
    });
    toggle.appendChild(btn);
    toggle.appendChild(El('span').text(' Select all'));
    gpkgSelectAllBtn = btn;
    return toggle;
  }

  function setGeoPackageLayerSelection(checked) {
    gpkgLayerEntries.forEach(function(entry) {
      entry.checkbox.checked = !!checked;
    });
  }

  function getGeoPackageSelectionState() {
    var count = getSelectedGeoPackageLayerCount();
    if (gpkgLayerEntries.length > 0 && count == gpkgLayerEntries.length) return 'all';
    if (count === 0) return 'none';
    return 'some';
  }

  function getSelectedGeoPackageLayerCount() {
    return gpkgLayerEntries.reduce(function(memo, entry) {
      return memo + (entry.checkbox.checked ? 1 : 0);
    }, 0);
  }

  function getSelectedGeoPackageLayersByFile() {
    return gpkgLayerEntries.reduce(function(memo, entry) {
      if (!entry.checkbox.checked) return memo;
      if (!memo[entry.filename]) memo[entry.filename] = [];
      memo[entry.filename].push(entry.layer);
      return memo;
    }, {});
  }

  function updateGeoPackageSelectAllToggle() {
    if (gpkgSelectAllBtn) {
      gpkgSelectAllBtn.checked = getGeoPackageSelectionState() == 'all';
    }
    updateImportSubmitState();
  }

  function updateImportSubmitState() {
    var disabled = queuedFiles.length === 0 ||
      gpkgListPending ||
      (gpkgLayerEntries.length > 0 && getSelectedGeoPackageLayerCount() === 0);
    submitBtn.classed('disabled', disabled);
  }

  // @file a File object
  async function readContentFileAsync(file, cb) {
    var reader = new FileReader();
    reader.addEventListener('loadend', function(e) {
      if (!reader.result) {
        cb(new Error());
      } else {
        cb(null, reader.result);
      }
    });
    if (internal.isImportableAsBinary(file.name)) {
      reader.readAsArrayBuffer(file);
    } else {
      reader.readAsText(file, 'UTF-8');
    }
  }

  // files: array of URLs or paths, or {name: <URL or path>, command_action} objects
  function prepFilesForDownload(files) {
    var items = files.map(function(file) {
      var name = utils.isString(file) ? file : file.name;
      var item = {name: name, command_action: file.command_action || null};
      if (looksLikeUrl(name)) {
        item.url = name;
        item.basename = GUI.getUrlFilename(name);

      } else {
        item.basename = name;
        // Assume non-urls are local files loaded via gui-gui
        item.url = '/data/' + name;
        item.url = item.url.replace('/../', '/~/'); // kludge to allow accessing one parent
      }
      // return GUI.isReadableFileType(item.basename) ? item : null;
      return internal.looksLikeImportableFile(item.basename) ? item : null;
    });
    return items.filter(Boolean);
  }

  async function downloadFiles(paths) {
    var items = prepFilesForDownload(paths);
    var files = [];
    for (var item of items) {
      try {
        var resp = await fetch(item.url);
        if (resp.status != 200) {
          // e.g. 404 because a URL listed in the GUI query string does not exist
          throw Error();
        }
        var blob = await resp.blob();
        if (blob) {
          blob.name = item.basename;
          blob.command_action = item.command_action;
          blob.source = item.name;
          files.push(blob);
        }
      } catch (e) {
        gui.alert("Error&nbsp;loading&nbsp;" + utils.htmlEscape(item.name) + ". Possible causes include: wrong URL, no network connection, server not configured for cross-domain sharing (CORS).");
        return;
      }
    }
    if (!files.length) {
      gui.clearMode();
    } else {
      receiveFiles(files);
    }
  }

  function wait(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async function readKmzFile(file) {
    var files = await readZipFile(file);
    var name = files[0] && files[0].name;
    if (name == 'doc.kml') {
      files[0].name = internal.replaceFileExtension(file.name, 'kml');
    }
    return files;
  }

  async function readGzipFile(file) {
    var name = file.name.replace(/\.gz$/, '');
    await wait(35); // pause a beat so status message can display
    return [{
      name: name,
      content: internal.gunzipSync(file.content, name)
    }];
  }

  async function readZipFile(file) {
    // Async is up to twice as fast unzipping large files
    // var index = internal.unzipSync(file.content);
    var index = await utils.promisify(internal.unzipAsync)(file.content);
    return Object.keys(index).reduce(function(memo, filename) {
      if (!/\.txt$/i.test(filename)) {
        memo.push({
          name: filename,
          content: index[filename]
        });
      }
      return memo;
    }, []);
  }

  function fileSize(data) {
    return data.content.byteLength || data.content.length; // ArrayBuffer or string
  }

  function fileType(data) {
    return internal.guessInputType(data.name, data.content);
  }

  function key(basename, type) {
    return basename + '.' + type;
  }

  function fileBase(data) {
    return internal.getFileBase(data.name).toLowerCase();
  }

  function fileKey(data) {
    return key(fileBase(data), fileType(data));
  }

  async function readFileData(file) {
    try {
      var content = await utils.promisify(readContentFileAsync)(file);
      return {
        content: content,
        name: file.name
      };
    } catch (e) {
      console.error(e);
      throw Error(`Browser was unable to load the file ${file.name}`);
    }
  }

  // Group multiple files belonging to the same dataset together
  // (applies to Shapefiles)
  function groupFilesForImport(data, importOpts) {
    var names = importOpts.name ? [importOpts.name] : null;
    if (initialImport && opts.name) { // name from mapshaper-gui --name option
      names = opts.name.split(',');
    }

    function hasShp(basename) {
      var shpKey = key(basename, 'shp');
      return data.some(d => fileKey(d) == shpKey);
    }

    function hasRasterImage(basename) {
      return data.some(d => {
        var type = fileType(d);
        return (type == 'png' || type == 'jpeg') && fileBase(d) == basename;
      });
    }

    function hasGeoTIFF(basename) {
      return data.some(d => fileType(d) == 'geotiff' && fileBase(d) == basename);
    }

    // A .aux.xml sidecar is named after the whole raster file
    // (world.tif.aux.xml), so it joins that file's group rather than one of its
    // own. Returns null if the raster it names was not loaded with it.
    function auxSourceGroup(d) {
      var sourceName = internal.getAuxSourceFilename(d.name).toLowerCase();
      var source = data.find(f => f.name.toLowerCase() == sourceName);
      return source ? key(fileBase(source), fileType(source)) : null;
    }

    data.forEach(d => {
      var basename = fileBase(d);
      var type = fileType(d);
      if (type == 'shp') {
        d.group = key(basename, type);
        d.filename = d.name;
      } else if (hasShp(basename)) {
        d.group = key(basename, 'shp');
      } else if (type == 'dbf') {
        d.filename = d.name;
        d.group = key(basename, 'dbf');
      } else if (type == 'aux' && auxSourceGroup(d)) {
        d.group = auxSourceGroup(d);
      } else if ((type == 'png' || type == 'jpeg') || isRasterImagePart(d.name) && hasRasterImage(basename)) {
        d.group = key(basename, type == 'png' || type == 'jpeg' ? type : getRasterImageGroupType(data, basename));
        if (type == 'png' || type == 'jpeg') d.filename = d.name;
      } else if (type == 'world' && hasGeoTIFF(basename)) {
        d.group = key(basename, 'geotiff');
      } else if (!isShapefilePart(d.name)) {
        d.group = key(basename, type);
        d.filename = d.name;
      } else {
        // shapefile part without a .shp file
        d.group = null;
      }
    });
    var index = {};
    var groups = [];
    data.forEach(d => {
      if (!d.group) return;
      var g = index[d.group];
      if (!g) {
        g = {};
        g.layername = names ? names[groups.length] || names[names.length - 1] : null;
        groups.push(g);
        index[d.group] = g;
      }
      g.size = (g.size || 0) + fileSize(d); // accumulate size
      g[fileType(d)] = {
        filename: d.name,
        content: d.content
      };
      // kludge: stash import name for session history
      if (d.filename) g.filename = d.filename;
    });
    return groups;
  }

  function getRasterImageGroupType(data, basename) {
    var match = data.find(d => {
      var type = fileType(d);
      return (type == 'png' || type == 'jpeg') && fileBase(d) == basename;
    });
    return match ? fileType(match) : null;
  }
}
