import { DataTable } from '../datatable/mapshaper-data-table';
import { fixInconsistentFields } from '../datatable/mapshaper-data-utils';
import { uniqifyNames } from '../utils/mapshaper-utils';

// Group the output of applyMapLibreStyle(), after label placement and removal
// of empty layers. Never move a feature past an intervening group.
export function compactBasemapLayers(layers, styleLayers) {
  var styles = new Map(styleLayers.map(function(s) { return [s.id, s]; }));
  var groups = [];
  var group;
  layers.forEach(function(lyr) {
    var category = getCategory(styles.get(lyr.name), lyr.geometry_type);
    if (!group || group.name != category || group.geometry_type != lyr.geometry_type) {
      group = {name: category, geometry_type: lyr.geometry_type, layers: []};
      groups.push(group);
    }
    group.layers.push(lyr);
  });
  var names = uniqifyNames(groups.map(getGroupName), function(name, i) {
    return name + '_' + i;
  });
  return groups.map(function(g, i) {
    var shapes = [], records = [];
    g.layers.forEach(function(lyr) {
      lyr.data.getRecords().forEach(function(rec, j) {
        rec.style_layer = lyr.name;
        records.push(rec);
        shapes.push(lyr.shapes[j]);
      });
    });
    // Source attributes and optional style fields (e.g. dashes) may first
    // appear well after the first record, which defines the table schema.
    fixInconsistentFields(records);
    var out = {name: names[i], geometry_type: g.geometry_type, shapes: shapes, data: new DataTable(records)};
    // The canvas must finish each style layer before drawing the next.
    if (g.layers.length > 1 && g.geometry_type != 'point') out.batch_field = 'style_layer';
    return out;
  });
}

function getGroupName(group) {
  // Some styles draw tunnels below buildings and bridges above boundaries.
  // Qualify the name only when the entire run is a separate pass.
  if (group.name == 'transportation') {
    if (group.layers.every(function(lyr) { return /tunnel/i.test(lyr.name); })) return 'transportation_tunnels';
    if (group.layers.every(function(lyr) { return /bridge/i.test(lyr.name); })) return 'transportation_bridges';
  }
  return group.name;
}

// Use the native source layer, not the style's choice of layer ID. A source
// can supply several kinds of geometry as well as labels and icons.
function getCategory(style, geom) {
  var source = style['source-layer'];
  if (style.type == 'background') return 'land';
  if (style.type == 'circle') return 'symbols';
  if (style.type == 'symbol') {
    if (source == 'place' || source == 'places') return 'places';
    if (source == 'poi' || source == 'pois') return 'pois';
    return 'labels';
  }
  switch (source) {
    case 'earth': case 'landcover': case 'landuse': case 'park':
      return 'land';
    case 'water': case 'waterway':
      return geom == 'polyline' ? 'waterways' : 'water';
    case 'building': case 'buildings':
      return 'buildings';
    case 'roads': case 'transportation': case 'aeroway':
      return 'transportation';
    case 'boundary': case 'boundaries':
      return 'boundaries';
    default:
      return source;
  }
}
