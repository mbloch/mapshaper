import { message, stop } from '../utils/mapshaper-logging';

// Names for the layers= option of -fetch. The shared names are the layers of
// the Protomaps basemap; they also select the matching data from Overture and
// from tiles in the OpenMapTiles schema (OpenFreeMap). Other names are the
// native names of each source: Overture's feature types, or the layers of
// other vector tiles.

export var SHARED_LAYER_NAMES = ['boundaries', 'buildings', 'earth', 'landcover', 'landuse', 'places',
  'pois', 'roads', 'water'];

// Overture feature types, by theme
export var OVERTURE_TYPES = {
  address: 'addresses',
  bathymetry: 'base',
  infrastructure: 'base',
  land: 'base',
  land_cover: 'base',
  land_use: 'base',
  water: 'base',
  building: 'buildings',
  building_part: 'buildings',
  division: 'divisions',
  division_area: 'divisions',
  division_boundary: 'divisions',
  place: 'places',
  connector: 'transportation',
  segment: 'transportation'
};

// The data that each shared name selects, by schema. Overture's "places"
// theme is points of interest; its populated places are divisions.
var SCHEMAS = {
  overture: {
    boundaries: ['division_boundary'],
    buildings: ['building'],
    earth: ['land'],
    landcover: ['land_cover'],
    landuse: ['land_use'],
    places: ['division'],
    pois: ['place'],
    roads: ['segment'],
    water: ['water']
  },
  openmaptiles: {
    boundaries: ['boundary'],
    buildings: ['building'],
    // OpenMapTiles has no land polygons: maps draw land as the background
    earth: [],
    landcover: ['landcover'],
    landuse: ['landuse', 'park'],
    places: ['place'],
    pois: ['poi'],
    roads: ['transportation', 'transportation_name'],
    water: ['water', 'waterway', 'water_name']
  }
};

// @names value of layers= (array of strings)
// Returns [{name, type, theme}] for each Overture type to fetch; layers are
// named after the requested names
export function resolveOvertureLayers(names) {
  if (!names || names.length === 0) {
    stop('Use layers= to choose the Overture data to fetch.', getOvertureNamesHelp());
  }
  return uniq(names).map(function(name) {
    var type = SCHEMAS.overture[name] ? SCHEMAS.overture[name][0] : name;
    if (!OVERTURE_TYPES[type]) {
      stop('Unknown Overture layer:', name + '.', getOvertureNamesHelp());
    }
    return {name: name, type: type, theme: OVERTURE_TYPES[type]};
  }).filter(function(layer, i, arr) {
    // e.g. layers=roads,segment
    return arr.findIndex(function(o) { return o.type == layer.type; }) == i;
  });
}

function getOvertureNamesHelp() {
  return 'Available layers: ' + SHARED_LAYER_NAMES.join(', ') + ', or Overture types: ' +
    Object.keys(OVERTURE_TYPES).join(', ');
}

// The tile layers to keep, or null to keep them all
// @names value of layers=, or null
// @schema 'protomaps', 'openmaptiles' or null for tiles of an unknown schema,
//   whose layers are only selected by their own names
// Returns {tileLayers, requested}: tileLayers are the names of the tile layers
//   to keep; requested is [{name, tileLayers}] for each name in layers=
export function getTileLayerFilter(names, schema) {
  var filter = {tileLayers: [], requested: []};
  if (!names || names.length === 0) return null;
  uniq(names).forEach(function(name) {
    var mapped = SCHEMAS[schema] && SCHEMAS[schema][name] || [name];
    if (mapped.length === 0) {
      stop('These tiles have no', name, 'layer (the ' + schema + ' schema has no such data)');
    }
    filter.requested.push({name: name, tileLayers: mapped});
    mapped.forEach(function(tileLayer) {
      if (!filter.tileLayers.includes(tileLayer)) filter.tileLayers.push(tileLayer);
    });
  });
  return filter;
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
