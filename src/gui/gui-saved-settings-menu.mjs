import { El } from './gui-el';
import { isTextInput } from './gui-panel-focus';
import {
  SAVED_SETTINGS_KINDS, findSavedSettings, getNextSavedName, isSavedNameAvailable, readSavedName
} from './gui-saved-settings';
import {
  deleteSavedSettings, getSavedSettingsList, getUnappliedSettings, renameSavedSettings, saveSettings,
  saveUnappliedSettings
} from './gui-saved-settings-store';

// A button in a panel's title bar that opens a menu of saved settings (see
// gui-saved-settings.mjs): Save current settings, then the settings the
// panel was last closed with unapplied, if any, then the saved ones, newest
// first. Choosing one applies it. The menu stays open after a save, with the
// new item's name in a text field, selected, so that typing names it and
// anything else keeps the numbered name. A pencil that shows under the
// pointer opens the same field on an older item, or on the last unapplied
// settings, which naming saves (see renderUnapplied()). Enter, or a click
// elsewhere, keeps the typed name; Escape keeps the old one. A name another
// item has is outlined in red, which Enter leaves to be fixed, and a click
// elsewhere drops. Rows delete, without asking, with an × that shows under the
// pointer.
// @o.kind a key of SAVED_SETTINGS_KINDS, or a function that gives one (the
//   layer style panel's depends on the layer)
// @o.label what an item is, e.g. 'style'
// @o.title the button's accessible name, e.g. 'Saved styles'
// @o.getSettings function() the current settings, or null if they can't be saved
// @o.applySettings function(settings)
// @o.onOpen optional function(), called when the menu opens
// @o.disabled optional function(), whether there is nothing to save or
//   apply settings to (see update())

var BOOKMARK_ICON = '<svg width="12" height="14" viewBox="0 0 12 14" aria-hidden="true">' +
  '<path d="M2.5 1.5h7v11l-3.5-2.6-3.5 2.6z" fill="none" stroke="currentColor" stroke-width="1.25" ' +
  'stroke-linejoin="round"/></svg>';

var PENCIL_ICON = '<svg width="11" height="11" viewBox="0 0 11 11" aria-hidden="true">' +
  '<path d="M1.5 9.5l.5-2.5 5.5-5.5 2 2-5.5 5.5z M6.5 2.5l2 2" fill="none" stroke="currentColor" ' +
  'stroke-width="1.2" stroke-linejoin="round"/></svg>';

// the open menu's close function, if any
var openMenu = null;

// render()'s @edit for the last unapplied settings
var UNAPPLIED = {};

document.addEventListener('mousedown', function(e) {
  if (!openMenu || e.target.closest?.('.saved-settings')) return;
  openMenu();
}, true);

// Escape closes the menu and stops there, rather than also reaching the map.
// In a name field it is the field's (see editName()).
document.addEventListener('keydown', function(e) {
  if (!openMenu || e.keyCode != 27) return;
  if (isTextInput(e.target) && e.target.closest('.saved-settings')) return;
  e.stopPropagation();
  openMenu();
}, true);

export function SavedSettingsMenu(parent, o) {
  var wrap = El('div').addClass('saved-settings').appendTo(parent);
  var btn = El('div').addClass('saved-settings-btn').attr('role', 'button')
    .attr('aria-label', o.title).html(BOOKMARK_ICON).appendTo(wrap);
  var list = El('div').addClass('label-saved-style-list saved-settings-list').appendTo(wrap).hide();
  // the name being edited: {name, input}
  var editing = null;
  // the kind the open menu shows, which closes if the panel's changes
  var openKind = null;

  // A click in the menu leaves the focus in a name field, since a field that
  // lost it would render the rows again under the pointer, and the click
  // would be lost. What the click does finishes the edit first.
  list.on('mousedown', function(e) {
    if (!isTextInput(e.target)) e.preventDefault();
  });

  btn.on('click', function() {
    if (list.visible()) {
      close();
    } else if (!isDisabled()) {
      open();
    }
  });

  function getKind() {
    return typeof o.kind == 'function' ? o.kind() : o.kind;
  }

  function isDisabled() {
    return !!o.disabled && o.disabled();
  }

  // For a panel whose settings can be disabled, when its controls are updated
  // (not when the menu is made, which may be before the panel can say)
  function update() {
    var disabled = isDisabled();
    btn.classed('disabled', disabled).attr('aria-disabled', disabled ? 'true' : 'false');
    if (disabled || getKind() != openKind) close();
  }

  function open() {
    if (openMenu) openMenu();
    if (o.onOpen) o.onOpen();
    openKind = getKind();
    render(null);
    list.show();
    btn.addClass('open');
    openMenu = close;
  }

  function close() {
    finishEdit(true);
    list.hide();
    btn.removeClass('open');
    if (openMenu == close) openMenu = null;
  }

  // @highlight the name of an item just saved or renamed
  // @edit the name of an item to open for editing
  function render(highlight, edit) {
    var items = getSavedSettingsList(getKind());
    var unapplied = getUnappliedSettings(getKind());
    list.empty();
    addRow('Save current settings', function() {
      var settings, name;
      finishEdit(true);
      settings = o.getSettings();
      if (!settings) return;
      name = saveSettings(getKind(), settings).name;
      render(name, name);
    }).addClass('saved-settings-action');
    El('div').addClass('saved-settings-divider').appendTo(list);
    if (unapplied) {
      renderUnapplied(unapplied, items, edit == UNAPPLIED);
    }
    items.forEach(function(item) {
      var row = addRow(item.name, function() {
        close();
        o.applySettings(item.settings);
      });
      addPencil(row, 'Rename ' + item.name, item.name);
      El('div').addClass('label-saved-style-delete').attr('role', 'button')
        .attr('aria-label', 'Delete ' + item.name).appendTo(row).html('&times;')
        .on('click', function(e) {
          e.stopPropagation();
          finishEdit(true);
          deleteSavedSettings(getKind(), item.name);
          render(null);
        });
      if (item.name == highlight) row.addClass('saved-settings-new');
      if (item.name == edit) {
        editName(row, item.name, item.name, function(value) {
          return value != item.name && renameSavedSettings(getKind(), item.name, value) ?
            readSavedName(value) : item.name;
        });
      }
    });
    if (!unapplied && items.length === 0) {
      El('div').addClass('label-saved-style-empty').appendTo(list).text('No saved ' + o.label + 's');
    }
  }

  // Naming the last unapplied settings saves them in their place. The field
  // starts with the next numbered name, or the name of an item with the same
  // settings, which saving them renames. Leaving that name as it is saves
  // them only on Enter, since the pencil may have been clicked by mistake.
  function renderUnapplied(unapplied, items, edit) {
    var row = addRow('Last unapplied settings', function() {
      close();
      o.applySettings(unapplied.settings);
    });
    var same = findSavedSettings(items, unapplied.settings);
    var initial = same ? same.name : getNextSavedName(items, SAVED_SETTINGS_KINDS[getKind()].prefix);
    addPencil(row, 'Name last unapplied settings', UNAPPLIED);
    // where the other rows' × is, so that the pencils line up
    El('div').addClass('label-saved-style-delete saved-settings-no-delete').attr('aria-hidden', 'true')
      .appendTo(row).html('&times;');
    if (!edit) return;
    editName(row, initial, same ? same.name : null, function(value, enter) {
      var item = enter || value != initial ? saveUnappliedSettings(getKind(), value) : null;
      return item ? item.name : null;
    });
  }

  function addRow(label, action) {
    var row = El('div').addClass('label-saved-style-item').appendTo(list);
    El('span').addClass('label-saved-style-name').appendTo(row).text(label).on('click', action);
    return row;
  }

  // @edit what render() opens for editing
  function addPencil(row, label, edit) {
    El('div').addClass('saved-settings-rename').attr('role', 'button')
      .attr('aria-label', label).appendTo(row).html(PENCIL_ICON)
      .on('click', function(e) {
        e.stopPropagation();
        finishEdit(true);
        render(null, edit);
      });
  }

  // A field in place of a row's name. Its keys stay in it, so that typing
  // doesn't reach the map.
  // @current the name of the item being named, which the field may keep
  // @commit function(value, enter) uses the name, and returns the name of the
  //   item to highlight, if any
  function editName(row, initial, current, commit) {
    // Not just "Name": LastPass reads a field called that, in a panel with an
    // Opacity field (it finds "city" in it), as an address form, and puts its
    // icon in the field. data-lpignore doesn't stop it.
    var label = o.label.charAt(0).toUpperCase() + o.label.slice(1) + ' name';
    var input = El('input').attr('type', 'text').attr('aria-label', label)
      .attr('spellcheck', 'false').addClass('saved-settings-name-input');
    row.node().insertBefore(input.node(), row.node().firstChild);
    row.addClass('editing');
    input.node().value = initial;
    editing = {input: input, commit: commit};
    input.on('input', function() {
      input.classed('invalid', !isSavedNameAvailable(getSavedSettingsList(getKind()), input.node().value, current));
    });
    input.on('keydown', function(e) {
      e.stopPropagation();
      if (e.key != 'Enter' && e.key != 'Escape') return;
      e.preventDefault();
      if (e.key == 'Enter' && input.hasClass('invalid')) return;
      finishEdit(e.key == 'Enter', e.key == 'Enter');
    });
    // removing the field when the list is rendered again can also blur it
    input.on('blur', function() {
      if (editing && editing.input == input) finishEdit(true);
    });
    input.node().focus();
    input.node().select();
  }

  // @keep whether to use the typed name; an unusable one is dropped
  // @enter whether Enter was pressed
  function finishEdit(keep, enter) {
    if (!editing) return;
    var e = editing;
    editing = null;
    var highlight = keep ? e.commit(e.input.node().value, !!enter) : null;
    if (list.visible()) render(highlight);
  }
  return {
    close: close,
    update: update,
    // for a panel that saves settings for some layers only
    show: function(show) {
      if (show) {
        wrap.show();
      } else {
        close();
        wrap.hide();
      }
    }
  };
}
