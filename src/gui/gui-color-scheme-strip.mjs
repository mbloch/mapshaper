import { El } from './gui-el';
import { getSchemeStripBackground } from './gui-color-scheme-panel';

// A color colored by a data field has no one value to show, so in a style
// panel, the scheme's colors take the place of the swatch and hex value of
// @control (see makeColorRow()). The opacity field stays.
//
// opts.onOpen()    the colors were clicked
// opts.onRemove()  the × was clicked
export function makeColorSchemeStrip(control, opts) {
  var box = control.input.parent();
  var strip = El('div').addClass('layer-scheme-strip').attr('role', 'button')
    .attr('aria-label', 'Edit color scheme').on('click', opts.onOpen);
  var colors = El('div').addClass('layer-scheme-colors').appendTo(strip);
  box.node().insertBefore(strip.node(), control.input.node());
  El('div').addClass('layer-scheme-remove').attr('role', 'button')
    .attr('aria-label', 'Remove color scheme')
    .text('×').appendTo(strip)
    .on('click', function(e) {
      e.stopPropagation();
      opts.onRemove();
    });

  return {
    // scheme: the scheme that the color has, or null
    update: function(scheme) {
      box.classed('has-scheme', !!scheme);
      if (!scheme) return;
      colors.css('background-image', getSchemeStripBackground(scheme));
      strip.attr('aria-label', scheme.method == 'non-adjacent' ?
        'Neighbors colored differently' : 'Colored by ' + scheme.field);
      control.picker.hide();
    }
  };
}
