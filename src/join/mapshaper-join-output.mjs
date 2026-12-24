import { stop, message } from '../utils/mapshaper-logging';
import utils from '../utils/mapshaper-utils';
import { DataTable } from '../datatable/mapshaper-data-table';
import { copyRecord } from '../datatable/mapshaper-data-utils';
import { cloneShape } from '../paths/mapshaper-shape-utils';
import { buildTopology } from '../topology/mapshaper-topology';
import { filterLayerInPlace } from '../commands/mapshaper-filter';
import { getFeatureCount, layerHasPaths, layerHasRaster } from '../dataset/mapshaper-layer-utils';
import { replaceLayers } from '../dataset/mapshaper-dataset-utils';
import {
  markDatasetChanged,
  noteDatasetWillChange
} from '../undo/mapshaper-undo-tracking';

// Values of the -join output= option, a list of the layers to output:
//   all        every target feature (same as omitting output=)
//   matched    target features that received data
//   unmatched  target features that did not receive data
//   unjoined   source features that were not joined to any target feature
// "all" and "matched" are the target layer itself; the others are new layers.
// The target layer is removed if neither one is listed.
var OUTPUT_TYPES = ['all', 'matched', 'unmatched', 'unjoined'];

export function validateJoinOutput(src, opts) {
  var output = opts.output;
  if (!output) return;
  output.forEach(function(name) {
    if (!OUTPUT_TYPES.includes(name)) {
      stop(`Unknown output= value: "${name}". Available values:`, OUTPUT_TYPES.join(', '));
    }
  });
  if (output.includes('all') && output.includes('matched')) {
    stop('output= accepts either "all" or "matched", not both');
  }
  ['unmatched', 'unjoined'].forEach(function(name) {
    if (opts[name] && output.includes(name)) {
      stop(`The ${name} flag can't be combined with output=${name}`);
    }
  });
  if (output.includes('unjoined') && layerHasRaster(src.layer)) {
    stop('output=unjoined is not supported when joining a raster');
  }
}

// Apply output= to one target layer, after its data has been joined.
// joined: return value of a join function
//   unmatched_ids: ids of target features that did not receive data
//   unmatched_records: copies of their data records, without the empty values
//     that the target layer gets in joined fields
//   source_counts: number of times each source record was joined
//   merged_source: (optional) source layer, if its paths have been merged into
//     the target dataset
// Returns an array of new layers, as [{layer, dataset}]. A layer that belongs
// to an existing dataset has been added to it, so its arc ids are kept up to
// date if other target layers are joined.
export function applyJoinOutput(targetLyr, targetDataset, src, joined, opts) {
  var added = [];
  var unmatched;
  if (opts.output.includes('unmatched')) {
    added.push({
      layer: getUnmatchedLayer(targetLyr, joined),
      dataset: targetDataset
    });
  }
  if (opts.output.includes('unjoined')) {
    added.push(getUnjoinedOutput(targetDataset, src, joined));
  }
  if (opts.output.includes('matched')) {
    unmatched = new Set(joined.unmatched_ids);
    filterLayerInPlace(targetLyr, function(i) { return !unmatched.has(i); });
  }
  added.forEach(function(o) {
    if (o.dataset.layers.includes(o.layer)) return; // in a new dataset
    noteDatasetWillChange(o.dataset, {operation: 'join', unit: 'layers'});
    o.dataset.layers = o.dataset.layers.concat(o.layer);
    markDatasetChanged(o.dataset, {operation: 'join', unit: 'layers'});
  });
  return added;
}

// Update the catalog after all the target layers have been joined
// added: new layers from applyJoinOutput()
export function integrateJoinOutput(catalog, targetLayers, targetDataset, added, opts) {
  var keepTargets = opts.output.includes('all') || opts.output.includes('matched');
  var newLayers = utils.pluck(added, 'layer');
  var replacements;
  added.forEach(function(o) {
    if (!catalog.getDatasets().includes(o.dataset)) {
      catalog.insertDatasetAfter(o.dataset, targetDataset);
    }
  });
  if (!keepTargets) {
    replacements = targetDataset.layers.filter(function(lyr) { return newLayers.includes(lyr); });
    if (replacements.length > 0) {
      noteDatasetWillChange(targetDataset, {operation: 'join', unit: 'layers'});
      targetDataset.layers = targetDataset.layers.filter(function(lyr) {
        return !replacements.includes(lyr);
      });
      replaceLayers(targetDataset, targetLayers, replacements);
    } else {
      targetLayers.concat().forEach(function(lyr) {
        catalog.deleteLayer(lyr, targetDataset);
      });
    }
    catalog.setDefaultTargets(groupByDataset(added));
  }
  message('Output:', (keepTargets ? targetLayers : []).concat(newLayers).map(formatLayer).join(', '));
}

function getUnmatchedLayer(targetLyr, joined) {
  var lyr = {
    name: 'unmatched',
    data: new DataTable(joined.unmatched_records)
  };
  copyGeometry(lyr, targetLyr, joined.unmatched_ids);
  return lyr;
}

function getUnjoinedOutput(targetDataset, src, joined) {
  var srcLyr = joined.merged_source || src.layer;
  var records = srcLyr.data.getRecords();
  var ids = utils.range(records.length).filter(function(i) {
    return joined.source_counts[i] === 0;
  });
  var lyr = {
    name: 'unjoined',
    data: new DataTable(ids.map(function(i) { return copyRecord(records[i]); }))
  };
  copyGeometry(lyr, srcLyr, ids);
  return {layer: lyr, dataset: getUnjoinedDataset(lyr, targetDataset, src, joined)};
}

// The arcs of the source layer are not in the target dataset (unless they were
// merged during the join), and in a join by key, the source may have a
// different CRS. So a layer with geometry is added to the source's own dataset.
// A file source isn't in the catalog, so its layer gets a new dataset.
function getUnjoinedDataset(lyr, targetDataset, src, joined) {
  var dataset;
  if (!lyr.geometry_type || joined.merged_source) return targetDataset;
  if (!src.disposable) return src.dataset;
  dataset = {
    info: Object.assign({}, src.dataset.info),
    layers: [lyr]
  };
  if (layerHasPaths(lyr)) {
    // use a copy, because the source may be joined to other target layers
    dataset.arcs = src.dataset.arcs.getCopy();
    buildTopology(dataset); // source files are imported without topology
  }
  return dataset;
}

function copyGeometry(dest, src, ids) {
  if (!src.geometry_type || !src.shapes) return;
  dest.geometry_type = src.geometry_type;
  dest.shapes = ids.map(function(i) {
    return cloneShape(src.shapes[i]);
  });
}

function groupByDataset(arr) {
  return utils.uniq(utils.pluck(arr, 'dataset')).map(function(dataset) {
    return {
      dataset: dataset,
      layers: arr.filter(function(o) { return o.dataset == dataset; })
        .map(function(o) { return o.layer; })
    };
  });
}

function formatLayer(lyr) {
  var n = getFeatureCount(lyr);
  return utils.format("%s (%'d %s%s)", lyr.name || '[unnamed layer]', n,
    lyr.geometry_type ? 'feature' : 'record', utils.pluralSuffix(n));
}
