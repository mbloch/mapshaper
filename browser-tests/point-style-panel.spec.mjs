import { expect, test } from '@playwright/test';

var FIXTURE = 'test/data/features/join/ex3_pointB.json';
var LAYER = 'ex3_pointB';

test('a circle is sized from its radius and stroke width fields', async function({page}) {
  var errors = collectPageErrors(page);
  await loadFixture(page, FIXTURE);
  await runCommand(page, '-style r=3 fill=#000000 stroke-width=0');
  await expect(page.locator('.point-style-panel .label-style-panel-title')).toContainText('Circle styles');
  expect(await getStyleValue(page, 'r')).toBe(3);
  var radius = sizeField(page, 'Radius');
  var strokeWidth = sizeField(page, 'Width');

  await setField(radius, '8');
  expect(await getStyleValue(page, 'r')).toBe(8);

  await setField(strokeWidth, '0.75'); // kept to the quarter
  expect(await getStyleValue(page, 'stroke-width')).toBe(0.75);

  // the ladder of widths, walked from the keyboard
  await strokeWidth.press('ArrowUp');
  await page.waitForTimeout(250);
  expect(await getStyleValue(page, 'stroke-width')).toBe(1);
  expect(errors).toEqual([]);
});

test('circles are sized by a data field, in one undo step', async function({page}) {
  var errors = collectPageErrors(page);
  await loadFixture(page, FIXTURE);
  await runCommand(page, '-each \'pop = [100, 1600, 400][this.id]\'');
  var before = await getRecords(page);
  var panel = page.locator('.size-scale-panel');

  await clickButton(page, 'Size by data');
  await expect(panel).toBeVisible();
  await expect(page.locator('.point-style-panel')).toBeHidden();
  await setField(panel.locator('.size-field-input'), '40');
  // larger circles first, so that smaller ones are drawn over them
  expect(await getSizes(page)).toEqual([[1600, 40], [400, 20], [100, 10]]);
  await panel.locator('.label-style-close').click();
  await expect(page.locator('.point-style-panel .size-scale-strip')).toHaveText(/pop/);

  // the history has the last command only, and it does the whole edit
  var history = await getSessionHistory(page);
  expect(history.match(/Math\.sqrt/g).length).toBe(1);
  expect(history).toContain('* 40, 2)');
  expect(history).toContain('fill-opacity=0.6');
  expect(history).toContain('-sort');

  // other styles leave the sizes alone
  await setField(sizeField(page, 'Width'), '2');
  expect(await getSizes(page)).toEqual([[1600, 40], [400, 20], [100, 10]]);

  await page.evaluate(function() { return window.mapshaper.undoTest.undo(); });
  await page.evaluate(function() { return window.mapshaper.undoTest.undo(); });
  await expect.poll(function() { return getRecords(page); }).toEqual(before);
  expect(errors).toEqual([]);
});

test('circles are colored by a data field, on the fill, the stroke or both', async function({page}) {
  var errors = collectPageErrors(page);
  await loadFixture(page, FIXTURE);
  await runCommand(page, '-each \'pop = [100, 1600, 400][this.id]\' -style r=6 fill=#ff0000');
  var before = await getRecords(page);
  var panel = page.locator('.color-scheme-panel:visible');
  var strips = page.locator('.point-style-panel .label-color-field.has-scheme');

  await clickButton(page, 'Palettes');
  await expect(panel).toBeVisible();
  expect(new Set(await getColumn(page, 'fill')).size).toBe(3);
  await panel.getByLabel('Apply to', {exact: true}).selectOption('both');
  await page.waitForTimeout(250);
  var fills = await getColumn(page, 'fill');
  expect(await getColumn(page, 'stroke')).toEqual(fills);
  await panel.getByLabel('Apply to', {exact: true}).selectOption('stroke');
  await page.waitForTimeout(250);
  // the fill goes back to its color
  expect(await getColumn(page, 'fill')).toEqual(['#ff0000', '#ff0000', '#ff0000']);
  expect(await getColumn(page, 'stroke')).toEqual(fills);
  await panel.getByLabel('Apply to', {exact: true}).selectOption('both');
  await page.waitForTimeout(250);
  await panel.locator('.label-style-close').click();
  await expect(strips).toHaveCount(2);

  // one undo state and one command
  var history = await getSessionHistory(page);
  expect(history.match(/-classify/g).length).toBe(1);
  expect(history).toContain('-style stroke=fill stroke-width=1');

  // the colors stay when the circles are sized, which sorts them
  await clickButton(page, 'By data');
  await page.locator('.size-scale-panel .label-style-close').click();
  await expect(strips).toHaveCount(2);
  await page.evaluate(function() { return window.mapshaper.undoTest.undo(); });
  await page.waitForTimeout(250);

  // taken off the fill, the scheme stays on the stroke
  await page.locator('.point-style-panel .label-style-row').filter({hasText: 'Fill'})
    .locator('.layer-scheme-strip .layer-scheme-remove').click();
  await expect(strips).toHaveCount(1);
  expect(await getColumn(page, 'fill')).toEqual(['#ff0000', '#ff0000', '#ff0000']);
  expect(await getColumn(page, 'stroke')).toEqual(fills);
  await page.evaluate(function() { return window.mapshaper.undoTest.undo(); });
  await expect(strips).toHaveCount(2);

  await page.evaluate(function() { return window.mapshaper.undoTest.undo(); });
  await expect.poll(function() { return getRecords(page); }).toEqual(before);
  await expect(strips).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('icons are sized and colored by data fields, each in one undo step', async function({page}) {
  var errors = collectPageErrors(page);
  await loadFixture(page, FIXTURE);
  await runCommand(page, '-each \'pop = [100, 1600, 400][this.id]\' -style icon=star icon-size=10 icon-fill=#ff0000');
  await page.evaluate(function() { window.mapshaper.undoTest.setInteractionMode('symbols'); });
  var before = await getRecords(page);
  var symbolPanel = page.locator('.symbol-style-panel');
  var sizePanel = page.locator('.size-scale-panel:visible');
  var colorPanel = page.locator('.color-scheme-panel:visible');

  await symbolPanel.getByRole('button', {name: 'Size by data'}).click();
  await expect(symbolPanel).toBeHidden();
  await setField(sizePanel.locator('.size-field-input'), '40');
  expect(await getIconSizes(page)).toEqual([[1600, 40], [400, 20], [100, 10]]);
  await sizePanel.locator('.label-style-close').click();
  await expect(symbolPanel.locator('.size-scale-strip')).toHaveText(/pop/);

  await symbolPanel.locator('.label-panel-action-btn').filter({hasText: 'Palettes'}).click();
  await expect(colorPanel).toBeVisible();
  await colorPanel.locator('.label-style-close').click();
  var fills = await getColumn(page, 'icon-fill');
  expect(new Set(fills).size).toBe(3);
  await expect(symbolPanel.locator('.label-color-field.has-scheme')).toHaveCount(1);

  // another shape keeps the sizes and colors
  await symbolPanel.locator('[data-icon="square"]').click();
  await page.waitForTimeout(250);
  expect(await getColumn(page, 'icon')).toEqual(['square', 'square', 'square']);
  expect(await getColumn(page, 'icon-fill')).toEqual(fills);
  expect(await getIconSizes(page)).toEqual([[1600, 40], [400, 20], [100, 10]]);

  for (var i = 0; i < 3; i++) {
    await page.evaluate(function() { return window.mapshaper.undoTest.undo(); });
  }
  await expect.poll(function() { return getRecords(page); }).toEqual(before);
  expect(errors).toEqual([]);
});

test('Clear style turns circles back into plain points, and can be undone', async function({page}) {
  var errors = collectPageErrors(page);
  await loadFixture(page, FIXTURE);
  var plain = await getRecords(page);
  await runCommand(page, '-style r=6 fill=#ff0000 fill-opacity=0.5');
  var styled = await getRecords(page);
  await clickButton(page, 'Clear style');
  expect(await getRecords(page)).toEqual(plain);
  await expect(page.locator('.point-style-panel .label-style-panel-title')).toContainText('Points');
  await page.evaluate(function() { return window.mapshaper.undoTest.undo(); });
  await expect.poll(function() { return getRecords(page); }).toEqual(styled);
  expect(errors).toEqual([]);
});

test('an expression turns a field into labels, and the label tool takes over', async function({page}) {
  var errors = collectPageErrors(page);
  await loadFixture(page, FIXTURE);
  var btn = page.locator('.point-style-panel .label-panel-action-btn').filter({hasText: 'Create'}).first();

  await page.locator('.point-style-panel .label-create-expression-row input').fill('d.id');
  await btn.click();
  await page.waitForTimeout(400);
  expect(await getStyleValue(page, 'label-text')).toBe('A');
  // the layer is a label layer now, which this panel can only restyle
  expect(await getInteractionMode(page)).toBe('label');
  expect(errors).toEqual([]);
});

test('"as new layer" makes a labeled copy and leaves the points alone', async function({page}) {
  var errors = collectPageErrors(page);
  await loadFixture(page, FIXTURE);
  var btn = page.locator('.point-style-panel .label-panel-action-btn').filter({hasText: 'Create'}).first();

  await page.locator('.point-style-panel .label-create-expression-row input').fill('d.id');
  await page.locator('.point-style-panel .point-create-copy-label input').check();
  await btn.click();
  await page.waitForTimeout(400);
  expect(await getStyleValue(page, 'label-text')).toBeUndefined();
  expect(await page.evaluate(function() {
    var lyr = window.mapshaper.undoTest.getLayerInfo('labels');
    return lyr && lyr.records[0]['label-text'];
  })).toBe('A');
  expect(errors).toEqual([]);
});

test('a layer of plain points has one point mode in the arrow menu', async function({page}) {
  await loadFixture(page, FIXTURE);
  await page.evaluate(function() { window.mapshaper.undoTest.setInteractionMode('off'); });
  await page.locator('.pointer-btn').hover();
  await page.locator('.nav-sub-menu .nav-menu-item').first().waitFor();
  var items = await page.locator('.nav-sub-menu .nav-menu-item').allInnerTexts();
  expect(items.filter(function(s) { return s == 'style/edit points'; }).length).toBe(1);
  expect(items).not.toContain('style/edit symbols');
});

test('Convert to symbols gives every point the default symbol and opens the symbol tool', async function({page}) {
  var errors = collectPageErrors(page);
  await loadFixture(page, FIXTURE);
  await clickButton(page, 'Convert to symbols');
  await expect.poll(function() { return getInteractionMode(page); }).toBe('symbols');
  var records = await getRecords(page);
  expect(records.map(function(rec) { return rec.r; })).toEqual([5, 5, 5]);
  expect(await getSessionHistory(page)).toContain('-symbols type=circle radius=5 fill=#333333');
  expect(errors).toEqual([]);
});

test("the panel's close button hides the panel and leaves the point mode on", async function({page}) {
  var errors = collectPageErrors(page);
  await loadFixture(page, FIXTURE);
  var panel = page.locator('.point-style-panel');
  await panel.locator('.label-style-close').click();
  await expect(panel).toBeHidden();
  expect(await getInteractionMode(page)).toBe('point_style');
  await page.locator('.point-toolbar .floating-toolbar-btn[data-tooltip$="style panel"]').click();
  await expect(panel).toBeVisible();
  await page.locator('.point-toolbar .floating-toolbar-btn', {hasText: 'Done'}).click();
  expect(await getInteractionMode(page)).not.toBe('point_style');
  expect(errors).toEqual([]);
});

test('points with no symbol in a layer of symbols are drawn as markers', async function({page}) {
  var errors = collectPageErrors(page);
  await loadFixture(page, FIXTURE);
  await runCommand(page, '-style icon=star icon-size=10 ids=0');
  await page.evaluate(function() { window.mapshaper.undoTest.setInteractionMode('symbols'); });
  await expect(page.locator('.mapshaper-svg-symbol.unstyled-point-marker')).toHaveCount(2);
  expect(errors).toEqual([]);
});

test('points are added, moved and deleted with commands', async function({page}) {
  var errors = collectPageErrors(page);
  await loadFixture(page, FIXTURE);
  var box = await page.locator('.map-layers').boundingBox();

  expect(await page.evaluate(function() {
    return window.mapshaper.undoTest.getToolMode();
  })).toBe('edit_points');

  // moved by dragging
  var p = (await getPointPixels(page))[1];
  await page.mouse.move(box.x + p[0] - 5, box.y + p[1]);
  await page.mouse.move(box.x + p[0], box.y + p[1]);
  await page.mouse.down();
  await page.mouse.move(box.x + p[0] + 30, box.y + p[1] + 20, {steps: 5});
  await page.mouse.up();
  await expect.poll(function() { return getSessionHistory(page); }).toContain('-update-point ids=1');

  // added by a click on empty map
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.5);
  await expect.poll(async function() { return (await getRecords(page)).length; }).toBe(4);
  expect(await getSessionHistory(page)).toContain('-add-shape coordinates=');

  // a click on a point neither adds one nor selects it
  p = (await getPointPixels(page))[2];
  await page.mouse.move(box.x + p[0] - 5, box.y + p[1]);
  await page.mouse.click(box.x + p[0], box.y + p[1]);
  await page.waitForTimeout(150);
  expect((await getRecords(page)).length).toBe(4);
  expect(await page.evaluate(function() {
    return window.mapshaper.undoTest.getSelectionIds();
  })).toEqual([]);

  // deleted from the context menu
  await page.mouse.click(box.x + p[0], box.y + p[1], {button: 'right'});
  await page.locator('.contextmenu-item').filter({hasText: 'delete point'}).click();
  await expect.poll(async function() { return (await getRecords(page)).length; }).toBe(3);
  expect(await getSessionHistory(page)).toContain('-filter');
  expect(errors).toEqual([]);
});

async function runCommand(page, cmd) {
  await page.evaluate(function(cmd) {
    return window.mapshaper.undoTest.runCommand(cmd);
  }, cmd);
  await page.waitForTimeout(250);
}

async function getRecords(page) {
  return page.evaluate(function(name) {
    return window.mapshaper.undoTest.getLayerInfo(name).records;
  }, LAYER);
}

async function getColumn(page, field) {
  return (await getRecords(page)).map(function(rec) { return rec[field]; });
}

async function getSizes(page) {
  return (await getRecords(page)).map(function(rec) { return [rec.pop, rec.r]; });
}

async function getPointPixels(page) {
  return page.evaluate(function(name) {
    return window.mapshaper.undoTest.getLayerPointPixels(name);
  }, LAYER);
}

async function getSessionHistory(page) {
  return JSON.stringify(await page.evaluate(function() {
    return window.mapshaper.undoTest.getSessionHistory();
  }));
}

async function clickButton(page, label) {
  await page.locator('.point-style-panel .label-panel-action-btn')
    .filter({hasText: label, visible: true}).click();
  await page.waitForTimeout(400);
}

// By its label, so that rearranging the panel does not quietly point a test at
// the wrong field.
function sizeField(page, label) {
  return page.locator('.point-style-panel .label-split-cell')
    .filter({hasText: label}).locator('.size-field-input');
}

async function setField(locator, value) {
  await locator.fill(value);
  await locator.press('Enter');
  await locator.page().waitForTimeout(250);
}

async function getInteractionMode(page) {
  return page.evaluate(function() {
    return window.mapshaper.undoTest.getInteractionMode();
  });
}

async function getStyleValue(page, field) {
  return page.evaluate(function(o) {
    var lyr = window.mapshaper.undoTest.getLayerInfo(o.layer);
    return lyr && lyr.records[0] && lyr.records[0][o.field];
  }, {layer: LAYER, field: field});
}

async function loadFixture(page, fixture) {
  await page.goto('/?undo=on&undo-test=on&files=' + encodeURIComponent(fixture));
  await page.waitForFunction(function() {
    return window.mapshaper && window.mapshaper.undoTest;
  });
  await page.waitForFunction(function() {
    return window.mapshaper.undoTest.getState().model.datasetCount > 0;
  });
  await page.evaluate(function() {
    window.mapshaper.undoTest.clearUndoHistory();
    window.mapshaper.undoTest.setInteractionMode('point_style');
  });
  await page.locator('.point-style-panel').waitFor({state: 'visible'});
}

function collectPageErrors(page) {
  var errors = [];
  page.on('pageerror', function(err) {
    errors.push(String(err.message || err));
  });
  return errors;
}

async function getIconSizes(page) {
  return (await getRecords(page)).map(function(rec) { return [rec.pop, rec['icon-size']]; });
}
