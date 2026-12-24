import assert from 'assert';
import { createRequire } from 'module';

describe('gui-undo.js', function() {
  it('accepts app-wide undo history entries', async function() {
    var Undo = await importUndo();
    var gui = makeGui();
    var undo = new Undo(gui);
    var val = 'initial';

    gui.undo = undo;
    undo.addHistoryState(function() {
      val = 'undone';
    }, function() {
      val = 'redone';
    });

    assert.equal(undo.canUndo(), true);
    assert.equal(undo.canRedo(), false);

    await undo.undo();

    assert.equal(val, 'undone');
    assert.equal(undo.canUndo(), false);
    assert.equal(undo.canRedo(), true);

    await undo.redo();

    assert.equal(val, 'redone');
    assert.equal(undo.canUndo(), true);
    assert.equal(undo.canRedo(), false);
  });

  it('cleans invalidated redo entries', async function() {
    var Undo = await importUndo();
    var gui = makeGui();
    var undo = new Undo(gui);
    var cleaned = false;

    undo.addHistoryState(function() {}, function() {}, function() {
      cleaned = true;
    });
    await undo.undo();
    undo.addHistoryState(function() {}, function() {});

    assert.equal(cleaned, true);
  });

  // History is bounded by the size of the stored restore data, not by a number
  // of entries, so adding states never discards an older one on its own.
  it('keeps entries as the history grows', async function() {
    var Undo = await importUndo();
    var gui = makeGui();
    var undo = new Undo(gui);
    var cleaned = [];
    var undone = [];
    var i;

    for (i = 0; i < 50; i++) {
      addNumberedState(undo, i, undone, cleaned);
    }
    assert.deepEqual(cleaned, []);

    for (i = 0; i < 50; i++) {
      await undo.undo();
    }
    assert.equal(undone.length, 50);
    assert.equal(undone[0], 49); // undone in reverse order, back to the first
    assert.equal(undone[49], 0);
    assert.equal(undo.canUndo(), false);
  });

  it('evicts the oldest entry on request', async function() {
    var Undo = await importUndo();
    var gui = makeGui();
    var undo = new Undo(gui);
    var cleaned = [];
    var undone = [];

    addNumberedState(undo, 0, undone, cleaned);
    addNumberedState(undo, 1, undone, cleaned);
    assert.equal(await undo.evictOldestHistoryState(), true);
    assert.deepEqual(cleaned, [0]);

    await undo.undo();
    assert.deepEqual(undone, [1]);
    assert.equal(undo.canUndo(), false);
  });

  it('restores undo offset after an async undo failure', async function() {
    var Undo = await importUndo();
    var gui = makeGui();
    var undo = new Undo(gui);
    var error = console.error;
    var err;

    undo.addHistoryState(async function() {
      throw new Error('undo failed');
    }, function() {});

    try {
      console.error = function() {};
      await undo.undo();
    } catch(e) {
      err = e;
    } finally {
      console.error = error;
    }

    assert.ok(err);
    assert.equal(undo.canUndo(), true);
    assert.equal(undo.canRedo(), false);
  });

  it('ignores rejected async cleanup handlers', async function() {
    var Undo = await importUndo();
    var gui = makeGui();
    var undo = new Undo(gui);

    undo.addHistoryState(function() {}, function() {}, function() {
      return Promise.reject(new Error('cleanup failed'));
    });

    assert.doesNotThrow(function() {
      undo.clear();
    });
  });

  it('undoes and redoes dragging an existing vertex', async function() {
    var o = await getVertexEditor();
    var moved = [[0, 0], [1, 5], [2, 0]];
    o.internal.snapVerticesToPoint([1], [1, 5], o.arcs);
    o.gui.dispatchEvent('vertex_dragend', {target: o.target, type: 'vertex', ids: [1], point: [1, 0]});
    await o.undo.undo();
    assert.deepEqual(o.arcs.toArray(), [[[0, 0], [1, 0], [2, 0]]]);
    await o.undo.redo();
    assert.deepEqual(o.arcs.toArray(), [moved]);
  });

  it('redo of a vertex inserted by dragging adds the vertex back', async function() {
    var o = await getVertexEditor();
    var inserted = [[0, 0], [0.5, 5], [1, 0], [2, 0]];
    o.internal.insertVertex(o.arcs, 1, [0.5, 5]);
    o.gui.dispatchEvent('vertex_dragend', {target: o.target, type: 'interpolated', ids: [1], point: [0.5, 0]});
    for (var i = 0; i < 2; i++) {
      await o.undo.undo();
      assert.deepEqual(o.arcs.toArray(), [[[0, 0], [1, 0], [2, 0]]]);
      await o.undo.redo();
      assert.deepEqual(o.arcs.toArray(), [inserted]);
    }
  });
});

// An undo history that receives the reshape tool's events, and a layer to edit
async function getVertexEditor() {
  var Undo = await importUndo();
  var {EventDispatcher} = await import('../src/gui/gui-events');
  var internal = window.mapshaper.internal;
  var gui = Object.assign(new EventDispatcher(), {keyboard: {on: function() {}}});
  var arcs = new internal.ArcCollection([[[0, 0], [1, 0], [2, 0]]]);
  var target = {
    geometry_type: 'polyline',
    shapes: [[[0]]],
    gui: {displayArcs: arcs, source: {dataset: {arcs: arcs}}}
  };
  return {gui, arcs, target, internal, undo: new Undo(gui)};
}

var importedUndo;

async function importUndo() {
  if (!importedUndo) {
    installGuiGlobals();
    importedUndo = import('../src/gui/gui-undo').then(function(mod) {
      return mod.Undo;
    });
  }
  return importedUndo;
}

function installGuiGlobals() {
  var require = createRequire(import.meta.url);
  Object.defineProperty(global, 'window', {
    value: {mapshaper: require('../mapshaper.js')},
    configurable: true
  });
  Object.defineProperty(global, 'document', {
    configurable: true,
    value: {
    createElement: function() {
      return {style: {cssText: ''}};
    }
    }
  });
}

function addNumberedState(undo, num, undone, cleaned) {
  undo.addHistoryState(function() {
    undone.push(num);
  }, function() {}, function() {
    cleaned.push(num);
  });
}

function makeGui() {
  return {
    keyboard: {
      on: function() {}
    },
    on: function() {},
    dispatchEvent: function() {}
  };
}
