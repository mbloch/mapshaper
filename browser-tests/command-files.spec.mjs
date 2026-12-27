import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { expect, test } from '@playwright/test';

var POINT_FIXTURE = 'test/data/geojson/three_points.geojson';

test('GUI can load a command file before any data', async function({page}) {
  await page.goto('/?undo=on&undo-test=on');
  await page.waitForFunction(function() {
    return window.mapshaper && window.mapshaper.undoTest;
  });
  await page.locator('input[type="file"]').last().setInputFiles({
    name: 'create.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('mapshaper\n-rectangle bbox=0,0,1,1')
  });
  await page.waitForFunction(function() {
    return window.mapshaper.undoTest.getMessages().some(function(msg) {
      return msg && msg.title == 'Command file loaded';
    });
  });

  await runCommand(page, '-run create.txt');
  var state = await getState(page);
  expect(state.model.datasetCount).toBe(1);
  expect((await getHistory(page)).commands).toEqual(['-run create.txt']);
});

test('GUI runs an imported command file as one history and undo entry', async function({page}) {
  await loadFixture(page);
  await importTextFile(page, 'commands.txt', [
    'mapshaper',
    '-i ' + POINT_FIXTURE,
    '-rename-layers imported_copy',
    '-each \'from_command = true\''
  ].join('\n'));

  var before = await getState(page);
  var historyBefore = await getHistory(page);
  await runCommand(page, '-run commands.txt');

  var changed = await getState(page);
  var historyAfter = await getHistory(page);
  expect(changed.model.datasetCount).toBe(2);
  expect(changed.model.activeLayer).toBe('imported_copy');
  expect(changed.model.datasets[0].layers[0].fields).not.toContain('from_command');
  expect(changed.model.datasets[1].layers[0].fields).toContain('from_command');
  expect(historyAfter.commands.slice(historyBefore.commands.length)).toEqual([
    '-run commands.txt'
  ]);
  expect(changed.undo.canUndo).toBe(true);

  await page.evaluate(function() {
    return window.mapshaper.undoTest.undo();
  });
  await expect.poll(async function() {
    return (await getState(page)).model.checksum;
  }).toBe(before.model.checksum);
  expect((await getHistory(page)).commands).toEqual(historyBefore.commands);

  await page.evaluate(function() {
    return window.mapshaper.undoTest.redo();
  });
  await expect.poll(async function() {
    return (await getState(page)).model.checksum;
  }).toBe(changed.model.checksum);
  expect((await getHistory(page)).commands.slice(historyBefore.commands.length)).toEqual([
    '-run commands.txt'
  ]);
});

test('GUI command files reject browser-incompatible nested commands', async function({page}) {
  await loadFixture(page);
  await importTextFile(page, 'blocked.txt', [
    'mapshaper',
    '-include helpers.js'
  ].join('\n'));

  var historyBefore = await getHistory(page);
  var message = await runCommandForError(page, '-run blocked.txt');
  expect(message).toContain(
    'The include command cannot be run from a command file in the web console.'
  );
  expect((await getHistory(page)).commands).toEqual(historyBefore.commands);
});

test('GUI command files require imported data sources', async function({page}) {
  await loadFixture(page);
  await importTextFile(page, 'missing-source.txt', [
    'mapshaper',
    '-i missing.geojson'
  ].join('\n'));

  var historyBefore = await getHistory(page);
  var message = await runCommandForError(page, '-run missing-source.txt');
  expect(message).toContain('Missing data layer [missing.geojson]');
  expect((await getHistory(page)).commands).toEqual(historyBefore.commands);
});

test('GUI continues importing ordinary txt files as data', async function({page}) {
  await page.goto('/?undo=on&undo-test=on');
  await page.waitForFunction(function() {
    return window.mapshaper && window.mapshaper.undoTest;
  });
  await page.locator('input[type="file"]').last().setInputFiles({
    name: 'table.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('name,value\nalpha,1\nbeta,2')
  });
  await expect.poll(async function() {
    return (await getState(page)).model.datasetCount;
  }).toBe(1);
  expect((await getHistory(page)).commands).toContain('-i table.txt');
});

test('command file in the URL is run if the user agrees', async function({page}) {
  await openLinkWithCommands(page, '&q');
  var prompt = page.locator('.command-file-prompt');
  await expect(prompt).toContainText('https://example.com/commands.txt');
  await expect(prompt).toContainText('-rename-layers renamed');
  expect((await getState(page)).model.activeLayer).toBe('three_points');

  await prompt.locator('.alert-btn', {hasText: 'Run'}).click();
  await expect.poll(async function() {
    return (await getState(page)).model.activeLayer;
  }).toBe('renamed');
  expect((await getHistory(page)).commands.pop()).toBe('-run commands.txt');
});

test('command file in the URL is not run if the user declines', async function({page}) {
  await openLinkWithCommands(page, '&q');
  await page.locator('.command-file-prompt .alert-btn', {hasText: 'Not now'}).click();
  await expect(page.locator('.command-file-prompt')).toHaveCount(0);
  expect((await getState(page)).model.activeLayer).toBe('three_points');
  // the file is still available
  await runCommand(page, '-run commands.txt');
  expect((await getState(page)).model.activeLayer).toBe('renamed');
});

test('-i in a command file from the URL does not duplicate loaded data', async function({page}) {
  await openLinkWithCommands(page, '&q', '-i three_points.geojson name=renamed\n-each "a = 1"');
  await page.locator('.command-file-prompt .alert-btn', {hasText: 'Run'}).click();
  await expect.poll(async function() {
    return (await getState(page)).model.activeLayer;
  }).toBe('renamed');
  var state = await getState(page);
  expect(state.model.datasetCount).toBe(1);
  expect(state.model.datasets[0].layers[0].fields).toContain('a');
  expect((await getHistory(page)).commands).toEqual(['-run commands.txt']);

  await page.evaluate(function() { return window.mapshaper.undoTest.undo(); });
  await expect.poll(async function() {
    return (await getState(page)).model.activeLayer;
  }).toBe('three_points');
  expect((await getState(page)).model.datasetCount).toBe(1);
  expect((await getHistory(page)).commands).toEqual(['-i three_points.geojson']);
});

test('loaded data is kept if a command file fails before importing it', async function({page}) {
  await openLinkWithCommands(page, '&q', '-rectangle bbox=0,0,1,1\n-each "a = missing.b"\n-i three_points.geojson');
  await page.locator('.command-file-prompt .alert-btn', {hasText: 'Run'}).click();
  await expect(page.locator('.console-buffer')).toContainText('missing is not defined');
  var layers = (await getState(page)).model.datasets.map(function(o) { return o.layers[0].name; });
  expect(layers).toContain('three_points');
  expect((await getHistory(page)).commands).toEqual(['-i three_points.geojson']);
});

test('file names in the URL are not interpreted as HTML', async function({page}) {
  var name = '<img src=x onerror=window.injected=true>.json';
  await page.goto('/?files=' + encodeURIComponent(name));
  await expect(page.locator('.alert-message')).toContainText(name);
  expect(await page.evaluate(function() { return window.injected; })).toBe(undefined);
});

test('mapshaper-gui runs command files without asking', async function({page}) {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mapshaper-'));
  var file = path.join(dir, 'commands.txt');
  var port = 5591;
  fs.writeFileSync(file, 'mapshaper\n-i points.json name=renamed\n-each "year = {{YEAR}}"');
  fs.copyFileSync(POINT_FIXTURE, path.join(dir, 'points.json'));
  // -c commands are run first, so they can set variables
  var server = spawn(process.execPath, [path.resolve('bin/mapshaper-gui'), '-p', port,
    '-c', '-vars YEAR=2024', 'points.json', 'commands.txt'],
    {cwd: dir, env: Object.assign({}, process.env, {MAPSHAPER_GUI_NO_OPEN: '1'})});
  var url = 'http://localhost:' + port;
  try {
    await expect.poll(async function() {
      return fetch(url).then(function(res) { return res.status; }, function() { return 0; });
    }).toBe(200);
    await page.goto(url + '/?undo=on&undo-test=on');
    await expect.poll(async function() {
      return page.evaluate(function() {
        var layer = window.mapshaper.undoTest?.getState().model.datasets[0]?.layers[0];
        return layer && layer.name + ':' + layer.fields.includes('year');
      });
    }).toBe('renamed:true');
    await expect(page.locator('.command-file-prompt')).toHaveCount(0);

    expect((await getState(page)).model.datasetCount).toBe(1);

    // reloading runs the commands again, so there is nothing to lose
    var dialogs = [];
    page.on('dialog', function(dialog) {
      dialogs.push(dialog.type());
      return dialog.accept();
    });
    await page.reload();
    expect(dialogs).toEqual([]);

    // files from the query string are not trusted, including local files
    await page.goto(url + '/?undo=on&undo-test=on&files=' + encodeURIComponent('./commands.txt'));
    await expect(page.locator('.command-file-prompt')).toBeVisible();
  } finally {
    server.kill();
    fs.rmSync(dir, {recursive: true});
  }
});

async function openLinkWithCommands(page, params, commands) {
  var headers = {'access-control-allow-origin': '*'};
  await page.route('https://example.com/three_points.geojson', function(route) {
    return route.fulfill({headers: headers, path: POINT_FIXTURE});
  });
  await page.route('https://example.com/commands.txt', function(route) {
    return route.fulfill({headers: headers, body: 'mapshaper\n' + (commands || '-rename-layers renamed')});
  });
  await page.goto('/?undo=on&undo-test=on' + params + '&files=' + encodeURIComponent(
    'https://example.com/three_points.geojson,https://example.com/commands.txt'));
}

async function loadFixture(page) {
  await page.goto('/?undo=on&undo-test=on&files=' + encodeURIComponent(POINT_FIXTURE));
  await page.waitForFunction(function() {
    return window.mapshaper && window.mapshaper.undoTest &&
      window.mapshaper.undoTest.getState().model.datasetCount > 0;
  });
  await page.evaluate(function() {
    window.mapshaper.undoTest.clearUndoHistory();
  });
}

async function importTextFile(page, name, content) {
  await page.locator('input[type="file"]').last().setInputFiles({
    name: name,
    mimeType: 'text/plain',
    buffer: Buffer.from(content)
  });
  var submit = page.locator('#import-options .submit-btn');
  await expect(submit).toBeVisible();
  await submit.click();
  await expect(submit).not.toBeVisible();
}

async function runCommand(page, command) {
  await page.evaluate(function(str) {
    return window.mapshaper.undoTest.runCommand(str);
  }, command);
}

async function runCommandForError(page, command) {
  return page.evaluate(async function(str) {
    try {
      await window.mapshaper.undoTest.runCommand(str);
      return '';
    } catch (e) {
      return e && e.message || String(e);
    }
  }, command);
}

async function getState(page) {
  return page.evaluate(function() {
    return window.mapshaper.undoTest.getState();
  });
}

async function getHistory(page) {
  return page.evaluate(function() {
    return window.mapshaper.undoTest.getSessionHistory();
  });
}
