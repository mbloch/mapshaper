import { formatColumns, message, stop } from '../utils/mapshaper-logging';

// Overture's own themes and types. Unlike the tile basemaps, Overture
// groups points of interest under places and populated places under divisions.
var OVERTURE_THEMES = {
  addresses: ['address'],
  base: ['bathymetry', 'infrastructure', 'land', 'land_cover', 'land_use', 'water'],
  buildings: ['building', 'building_part'],
  divisions: ['division', 'division_area', 'division_boundary'],
  places: ['place'],
  transportation: ['connector', 'segment']
};

// Tile themes are named after Protomaps source layers. OpenMapTiles
// (OpenFreeMap) splits some of them across several source layers.
var OPENMAPTILES_THEMES = {
  boundaries: ['boundary'],
  buildings: ['building'],
  earth: [], // OpenMapTiles draws land as the background
  landcover: ['landcover'],
  landuse: ['landuse', 'park'],
  places: ['place'],
  pois: ['poi'],
  roads: ['transportation', 'transportation_name'],
  water: ['water', 'waterway', 'water_name']
};

function getOvertureTable() {
  var rows = [['THEME', 'LAYERS']];
  Object.keys(OVERTURE_THEMES).forEach(function(theme) {
    rows.push([theme, OVERTURE_THEMES[theme].join(', ')]);
  });
  return rows;
}

export function getOvertureHelp() {
  return ['Overture Maps', '', ...getOvertureTable(), '',
    'Use themes= for entire themes or layers= for individual layers. The two options can be combined.',
    '', 'Examples:',
    '  -fetch overture themes=buildings',
    '  -fetch overture layers=land,water',
    '  -fetch overture themes=divisions layers=segment'];
}

// layers= selects individual Overture types. Expand themes= first and
// fetch each type once, even when it was also requested by name.
export function resolveOvertureLayers(types, themes) {
  var available = Object.keys(OVERTURE_THEMES);
  var selected = [];
  (themes || []).forEach(function(theme) {
    if (!available.includes(theme)) {
      stop('Unknown Overture theme:', theme + '.\n\n' + formatColumns(getOvertureTable()));
    }
    selected.push(...OVERTURE_THEMES[theme]);
  });
  selected = uniq(selected.concat(types || []));
  return selected.map(function(type) {
    var theme = available.find(function(name) { return OVERTURE_THEMES[name].includes(type); });
    if (!theme) stop('Unknown Overture layer:', type + '.\n\n' + formatColumns(getOvertureTable()));
    return {type: type, theme: theme};
  });
}

export function getTileThemeNames(schema) {
  return Object.keys(OPENMAPTILES_THEMES).filter(function(name) {
    return schema == 'protomaps' || schema == 'openmaptiles' && OPENMAPTILES_THEMES[name].length > 0;
  });
}

// layers= always selects literal source-layer names, even when a theme
// has the same name. Keep each theme grouped for missing-data messages.
export function getTileLayerFilter(layers, themes, schema) {
  var requested = [], tileLayers = [];
  if (!layers && !themes) return null;
  var available = getTileThemeNames(schema);
  uniq(themes || []).forEach(function(name) {
    if (!available.length) {
      stop('This tile source has no known themes. Use layers= to select source layers');
    }
    if (!available.includes(name)) {
      stop('Unknown theme for ' + schema + ':', name + '.', 'Available themes:', available.join(', '));
    }
    var mapped = schema == 'protomaps' ? [name] : OPENMAPTILES_THEMES[name];
    requested.push({name: name, tileLayers: mapped});
    tileLayers.push(...mapped);
  });
  uniq(layers || []).forEach(function(name) {
    if (tileLayers.includes(name)) return;
    requested.push({name: name, tileLayers: [name]});
    tileLayers.push(name);
  });
  return requested.length ? {tileLayers: tileLayers, requested: requested} : null;
}

// Stops if the tiles have none of the requested layers, and reports the
// requested layers that are missing
// @found names of the layers in the fetched tiles
export function checkTileLayers(filter, found) {
  var missing = filter.requested.filter(function(o) {
    return !o.tileLayers.some(function(name) { return found.includes(name); });
  });
  if (missing.length == filter.requested.length) {
    stop('None of the requested layers were found in these tiles.', found.length > 0 ?
      'Layers in the tiles: ' + found.join(', ') : '');
  }
  missing.forEach(function(o) {
    message('No ' + o.name + ' features were found in this area');
  });
}

function uniq(arr) {
  return arr.filter(function(name, i) {
    return arr.indexOf(name) == i;
  });
}
