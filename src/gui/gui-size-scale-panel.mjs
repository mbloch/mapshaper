import { El } from './gui-el';
import { claimFieldKeys, isTextInput, opensAMenu, releasePanelFocus } from './gui-panel-focus';
import { selectOnFocus } from './gui-panel-controls';
import { SizeField } from './gui-size-field';
import { runGuiEditCommand } from './gui-edit-command';
import { internal } from './gui-core';
import {
  fieldHasNegativeValues, formatSizeScaleCommand, getDefaultSizeScale, getLayerSizeScale,
  getReferenceValue, getSizeFields, getUndrawnCount, layerNeedsStarterStyle, negativeOptions,
  setLayerSizeScale, setSizeField, setSizeNegative, setSizeRadius, setSizeValue
} from './gui-size-scale-model';

// A popup in place of the circle style panel, for sizing a layer's circles by
// a data field. Like the color scheme panel, it applies edits as they are
// made, in a command session, so that the whole time it is open on a layer is
// one undo state and one entry in the session history.
// See docs/development/circle-style-design.md
//
// opts.title       the panel's title ('Circle sizes' by default)
// opts.diameter    show sizes, which are twice the radius, as the symbol panel
//                  does for icons
// opts.onUpdate()  the scale or the circles changed
// opts.onClose()   the panel was closed
export function SizeScalePanel(gui, opts) {
  var parent = gui.container.findChild('.mshp-main-map');
  var title = opts.title || 'Circle sizes';
  var sizeLabel = opts.diameter ? 'Size' : 'Radius';
  var k = opts.diameter ? 2 : 1;
  var panel = El('div').addClass('label-style-panel size-scale-panel').appendTo(parent).hide();
  var session = null; // made on first use: the console is made after the panel
  var targetLayer = null;
  var scale = null;
  // whether the session's commands style the circles, decided when it begins:
  // by the second edit, they have the style that the first one gave them
  var useStarterStyle = false;
  var fieldSelect, valueInput, radiusField, negativeRow, negativeSelect, note;

  initPanel();

  gui.on('undo_redo_post', function() {
    if (!targetLayer) return;
    scale = getLayerSizeScale(targetLayer);
    if (scale) render();
    else close();
  });

  this.open = function(lyr) {
    if (targetLayer && targetLayer != lyr) close();
    targetLayer = lyr;
    scale = getLayerSizeScale(lyr);
    if (!scale) {
      scale = getDefaultSizeScale(lyr);
      if (scale) apply();
    }
    if (!scale) {
      close();
      return;
    }
    panel.show();
    render();
  };

  this.close = close;

  this.isOpen = function() {
    return !!targetLayer;
  };

  this.getLayer = function() {
    return targetLayer;
  };

  function close() {
    var wasOpen = !!targetLayer;
    releaseFocus();
    panel.hide();
    targetLayer = null;
    scale = null;
    if (session) session.finish();
    if (wasOpen && opts.onClose) opts.onClose();
  }

  function initPanel() {
    claimFieldKeys(panel.node(), {
      revert: render,
      release: releaseFocus
    });
    panel.node().addEventListener('click', function(e) {
      if (isTextInput(document.activeElement) || opensAMenu(e.target)) return;
      releaseFocus();
    });

    var header = El('div').addClass('label-style-panel-title').appendTo(panel);
    El('span').appendTo(header).text(title);
    El('button').addClass('label-style-close').appendTo(header).text('×').on('click', function() {
      close();
      opts.onUpdate();
    });

    var fieldRow = El('div').addClass('label-style-row color-scheme-select-row').appendTo(panel);
    El('span').appendTo(fieldRow).text('Field');
    fieldSelect = El('select').attr('aria-label', 'Data field').appendTo(fieldRow).on('change', function() {
      changeScale(setSizeField(scale, fieldSelect.node().value, targetLayer));
    });

    // read across, as in a key: this value has this radius
    var sizeRow = El('div').addClass('label-style-row label-split-row').appendTo(panel);
    var valueCell = El('div').addClass('label-split-cell').appendTo(sizeRow);
    var radiusCell = El('div').addClass('label-split-cell').appendTo(sizeRow);
    El('span').appendTo(valueCell).text('Data value');
    valueInput = El('input').attr('type', 'text').attr('aria-label', 'Data value').appendTo(valueCell)
      .on('change', function() {
        var str = valueInput.node().value.replace(/,/g, '').trim();
        // an emptied field goes back to the largest value in the data
        if (str === '' || Number(str) > 0) {
          changeScale(setSizeValue(scale, str === '' ? null : Number(str)));
        } else {
          render();
        }
      })
      .on('keydown', function(e) {
        if (e.key == 'Enter') valueInput.node().blur();
      });
    selectOnFocus(valueInput);
    El('span').appendTo(radiusCell).text(sizeLabel);
    radiusField = new SizeField(radiusCell, {
      min: 0.5,
      title: sizeLabel + ' in px of a ' + (opts.diameter ? 'symbol' : 'circle') + ' with the data value',
      onSet: function(radius) {
        changeScale(setSizeRadius(scale, radius / k));
      },
      onStep: function(delta) {
        changeScale(setSizeRadius(scale, Math.max(Math.round(scale.radius * k) + delta, 1) / k));
      },
      onDone: releaseFocus
    });

    El('div').addClass('label-style-row color-scheme-note').appendTo(panel)
      .text(sizeLabel + ' is proportional to the square root of the data value.');

    negativeRow = El('div').addClass('label-style-row color-scheme-select-row').appendTo(panel);
    El('span').appendTo(negativeRow).text('Negative values');
    negativeSelect = El('select').attr('aria-label', 'Negative values').appendTo(negativeRow).on('change', function() {
      changeScale(setSizeNegative(scale, negativeSelect.node().value));
    });
    negativeOptions.forEach(function(item) {
      El('option').attr('value', item.name).text(item.label).appendTo(negativeSelect);
    });

    note = El('div').addClass('label-style-row color-scheme-note').appendTo(panel);
  }

  function changeScale(next) {
    scale = next;
    apply();
    render();
  }

  function render() {
    var refValue;
    if (!targetLayer || !scale) return;
    refValue = getReferenceValue(scale, targetLayer);
    fieldSelect.empty();
    getSizeFields(targetLayer).forEach(function(field) {
      El('option').attr('value', field).text(field).appendTo(fieldSelect);
    });
    fieldSelect.node().value = scale.field;
    if (document.activeElement != valueInput.node()) {
      valueInput.node().value = refValue > 0 ? String(+refValue.toPrecision(12)) : '';
    }
    radiusField.setValue(String(+(scale.radius * k).toFixed(2)));
    negativeRow.classed('hidden', !fieldHasNegativeValues(targetLayer, scale.field));
    negativeSelect.node().value = scale.negative;
    note.text(getNote(refValue)).classed('hidden', !getNote(refValue));
  }

  function getNote(refValue) {
    var n = getUndrawnCount(scale, targetLayer);
    if (!(refValue > 0)) return 'This field has no values to size ' + (opts.diameter ? 'symbols' : 'circles') + ' by.';
    if (n === 0) return '';
    return n + (n == 1 ? ' feature' : ' features') + ' with a value of 0' +
      (scale.negative == 'hide' && fieldHasNegativeValues(targetLayer, scale.field) ? ' or less' : '') +
      ' or no data ' + (n == 1 ? 'is' : 'are') + ' not drawn.';
  }

  function apply() {
    var lyr = targetLayer;
    var applying = scale;
    if (!lyr || !gui.console || !(getReferenceValue(scale, lyr) > 0)) return;
    if (!session) session = gui.console.createCommandSession({label: title});
    if (!session.isPending()) useStarterStyle = layerNeedsStarterStyle(lyr);
    runGuiEditCommand(gui, formatSizeScaleCommand(scale, lyr, {
      target: getTargetOption(lyr),
      starter: useStarterStyle
    }), {
      title: title,
      session: session,
      onDone: function(err) {
        if (!err) setLayerSizeScale(lyr, applying);
        opts.onUpdate();
      }
    });
  }

  function getTargetOption(lyr) {
    var active = gui.model.getActiveLayer();
    if (active && active.layer == lyr) return '';
    return internal.formatOptionValue(internal.getLayerTargetId(gui.model, lyr));
  }

  function releaseFocus() {
    releasePanelFocus(panel.node());
  }
}
