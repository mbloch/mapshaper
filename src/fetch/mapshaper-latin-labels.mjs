// latin-labels: labels with only the Latin-script name of a feature, instead
// of the bilingual labels (a Latin name above the local name) of the
// Protomaps and OpenMapTiles styles. A feature without a Latin name keeps
// its local name.

// Protomaps basemap layers, from @protomaps/basemaps. Their bilingual labels
// come from get_multiline_name(), which reads name2 and name3 for places with
// several local names.
// @lang the language of labels; must be written in Latin script
export function getLatinProtomapsLayers(layers, lang) {
  return layers.map(function(lyr) {
    var field = lyr.layout && lyr.layout['text-field'];
    if (!field || !JSON.stringify(field).includes('"name2"')) return lyr;
    return Object.assign({}, lyr, {layout: Object.assign({}, lyr.layout, {
      'text-field': getProtomapsLatinName(lang)
    })});
  });
}

// The name in @lang; a local name in Latin script (Protomaps tiles have a
// script field only for names in other scripts); the English name; the
// local name
function getProtomapsLatinName(lang) {
  return ['coalesce',
    ['get', 'name:' + lang],
    ['case', ['has', 'script'], ['get', 'name:en'], ['get', 'name']],
    ['get', 'name']];
}

// Styles for the OpenMapTiles schema (e.g. OpenFreeMap's) write bilingual
// labels as ["case", ["has", "name:nonlatin"], <latin and nonlatin names>,
// <name>], or in older styles, as "{name:latin}\n{name:nonlatin}"
// Returns {layers, changed}: changed is the number of layers with new labels
export function getLatinStyleLayers(layers) {
  var changed = 0;
  layers = layers.map(function(lyr) {
    var field = lyr.layout && lyr.layout['text-field'];
    var field2 = field ? removeNonLatinName(field) : field;
    if (JSON.stringify(field2) == JSON.stringify(field)) return lyr;
    changed++;
    return Object.assign({}, lyr, {layout: Object.assign({}, lyr.layout, {'text-field': field2})});
  });
  return {layers: layers, changed: changed};
}

function removeNonLatinName(expr) {
  if (typeof expr == 'string') {
    return expr.replace(/\s*\{name:nonlatin\}/g, '');
  }
  if (!Array.isArray(expr)) return expr;
  if (expr[0] == 'case' && expr.length == 4 && JSON.stringify(expr[1]) == '["has","name:nonlatin"]') {
    return ['coalesce', ['get', 'name:latin'], removeNonLatinName(expr[3])];
  }
  return expr.map(removeNonLatinName);
}
