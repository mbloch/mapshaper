import { utils, internal } from './gui-core';
import { EventDispatcher } from './gui-events';
import { arcsMayHaveChanged } from './gui-map-utils';

export function IntersectionControl(gui) {
  var map = gui.map,
      model = gui.model,
      el = gui.container.findChild(".intersection-display"),
      readout = el.findChild(".intersection-count"),
      repairBtn = el.findChild(".repair-btn"),
      optBox = gui.container.findChild('.intersections-opt'),
      _simplifiedXX, // saved simplified intersections, for repair
      _spikes, // spikes in the active layer
      _unsimplifiedXX; // saved unsimplified intersection data, for performance

  gui.on('simplify_drag_start', function() {
    hide();
  });

  gui.on('mode', updateRepairBtn);

  gui.on('display_option_change', function(e) {
    if (e.option == 'intersectionsOn') {
      updateAsync();
    }
  });

  gui.on('simplify_drag_end', function() {
    updateSync('simplify_drag_end');
  });

  repairBtn.on('click', function() {
    var e = model.getActiveLayer();
    if (!_simplifiedXX || !e.dataset.arcs) return;
    noteArcsSimplificationWillChange(e.dataset.arcs, {operation: 'repairIntersections'});
    if (internal.repairSpikes(e.dataset.arcs, e.dataset.layers) > 0) {
      // restoring a vertex could cause an intersection
      _simplifiedXX = findIntersections(e.dataset);
    }
    _simplifiedXX = internal.repairIntersections(e.dataset.arcs, _simplifiedXX,
      internal.getUsedArcTest(e.dataset));
    // Misplaced rings are only looked for here, not when intersections are updated,
    // because they're rare and finding them would slow down the display.
    _simplifiedXX = internal.repairSides(e.dataset, _simplifiedXX).intersections;
    markArcsSimplificationChanged(e.dataset.arcs, {operation: 'repairIntersections'});
    showIntersections(_simplifiedXX, e.layer, e.dataset.arcs);
    repairBtn.hide();
    model.updated({repair: true});
    gui.session.simplificationRepair();
  });

  // check for operations that may change the number of self intersections in the
  // target layer.
  function intersectionsMayHaveChanged(flags) {
    return arcsMayHaveChanged(flags) || flags.select || flags.repair ||
      flags.clean || flags.filter || flags.dissolve || flags.dissolve2 ||
      flags['merge-layers'] || flags.simplify_method || flags.simplify ||
      flags.split;
  }


  model.on('update', function(e) {
    var needRefresh = intersectionsMayHaveChanged(e.flags);
    if (!intersectionsAreOn()) {
      reset();
    } else if (needRefresh) {
      // don't continue to show old intersections when map redraws
      map.setIntersectionLayer(null, null, false);
      // regenerate intersections and redraw map
      updateAsync();
    } else if (e.flags.simplify_amount) {
      // slider is being dragged - hide readout and dots, retain data
      hide();
    } else {
      // keep displaying the current intersections
    }
  }, 10);

  // Problems that were present before simplification can't be repaired
  function updateRepairBtn() {
    var arcs = model.getActiveLayer()?.dataset.arcs;
    if (intersectionsAreOn() && gui.getMode() == 'simplify' && _simplifiedXX) {
      if (internal.intersectionsAreRepairable(arcs, _simplifiedXX) ||
          internal.spikesAreRepairable(arcs, _spikes)) {
        repairBtn.show();
        return;
      }
    }
    repairBtn.hide();
  }

  function findIntersections(dataset) {
    return internal.findSegmentIntersections(dataset.arcs, {
      unique: true,
      tolerance: 0,
      arcFilter: internal.getUsedArcTest(dataset)
    });
  }

  function intersectionsAreOn() {
    var e = model.getActiveLayer();
    return !!(gui.display.getOptions().intersectionsOn &&
      e && e.dataset.arcs && internal.layerHasPaths(e.layer));
  }

  function reset() {
    hide();
    _simplifiedXX = null;
    _spikes = null;
    _unsimplifiedXX = null;
  }

  function hide() {
    map.setIntersectionLayer(null);
    el.hide();
    repairBtn.hide();
    readout.hide();
  }

  // Update intersection display, after a short delay so map can redraw after previous
  // operation (e.g. simplification change)
  function updateAsync() {
    setTimeout(updateSync, 10);
  }

  function updateSync(action) {
    var e = model.getActiveLayer();
    var arcs = e.dataset && e.dataset.arcs;
    if (!intersectionsAreOn() || !arcs || !internal.layerHasPaths(e.layer)) {
      reset();
      return;
    }
    if (arcs.getRetainedInterval() > 0) {
      // simplification
      _simplifiedXX = findIntersections(e.dataset);
    } else {
      // no simplification
      _simplifiedXX = null; // clear any old simplified XX
      if (_unsimplifiedXX && action == 'simplify_drag_end') {
        // re-use previously generated intersection data (optimization)
      } else {
        // console.time('xx');
        _unsimplifiedXX = findIntersections(e.dataset);
        // console.timeEnd('xx');
      }
    }
    showIntersections(_simplifiedXX || _unsimplifiedXX, e.layer, arcs);
  }

  function showIntersections(xx, lyr, arcs) {
    var pointLyr, count = 0, html;
    _spikes = internal.findSpikes([lyr], arcs);
    el.show();
    readout.show();
    if (xx.length + _spikes.length > 0) {
      pointLyr = internal.getIntersectionLayer(xx.concat(_spikes), lyr, arcs);
      count = internal.countPointsInLayer(pointLyr);
    }
    if (count == 0) {
      map.setIntersectionLayer(null);
      html = '<span class="icon black"></span>No self-intersections';
    } else {
      map.setIntersectionLayer(pointLyr, {layers:[pointLyr]});
      html = '<span class="icon"></span>' + formatCounts(count - _spikes.length, _spikes.length);
    }
    readout.html(html);
    updateRepairBtn();
  }
}

utils.inherit(IntersectionControl, EventDispatcher);

function formatCounts(intersections, spikes) {
  return [[intersections, 'line intersection'], [spikes, 'spike']].filter(function(o) {
    return o[0] > 0;
  }).map(function(o) {
    return utils.format('%s %s%s', o[0], o[1], utils.pluralSuffix(o[0]));
  }).join(', ');
}

function noteArcsSimplificationWillChange(arcs, detail) {
  if (internal.UndoTracking && internal.UndoTracking.noteArcsSimplificationWillChange) {
    internal.UndoTracking.noteArcsSimplificationWillChange(arcs, detail);
  }
}

function markArcsSimplificationChanged(arcs, detail) {
  if (internal.UndoTracking && internal.UndoTracking.markArcsSimplificationChanged) {
    internal.UndoTracking.markArcsSimplificationChanged(arcs, detail);
  }
}
