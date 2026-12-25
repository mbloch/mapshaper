import { compileFeatureExpression } from '../expressions/mapshaper-feature-expressions';
import { getFeatureCount } from '../dataset/mapshaper-layer-utils';
import { DataTable } from '../datatable/mapshaper-data-table';
import { expressionUsesGeoJSON, getFeatureEditor } from '../expressions/mapshaper-each-geojson';
import { dissolveArcs } from '../paths/mapshaper-arc-dissolve';
import { replaceLayerContents } from '../dataset/mapshaper-dataset-utils';
import { getIdFilter, combineFilters } from './mapshaper-filter';

import { stop } from '../utils/mapshaper-logging';
import cmd from '../mapshaper-cmd';

cmd.evaluateEachFeature = function(lyr, dataset, expArg, opts) {
  var n = getFeatureCount(lyr),
      arcs = dataset.arcs,
      exp = expArg || '',
      compiled, filter;

  var exprOpts = {
    no_return: true,
    geojson_editor: expressionUsesGeoJSON(exp) ? getFeatureEditor(lyr, dataset) : null
  };

  // TODO: consider not creating a data table -- not needed if expression only references geometry
  if (n > 0 && !lyr.data) {
    lyr.data = new DataTable(n);
  }
  if (opts && opts.where) {
    filter = compileFeatureExpression(opts.where, lyr, arcs);
  }
  if (opts && opts.ids) {
    filter = combineFilters(filter, getIdFilter(opts.ids));
  }
  compiled = compileFeatureExpression(exp, lyr, arcs, exprOpts);
  if (lyr.data) {
    lyr.data.captureTableBefore({operation: 'each'});
  }
  // call compiled expression with id of each record
  for (var i=0; i<n; i++) {
    if (!filter || filter(i)) {
      compiled(i);
    }
  }
  if (lyr.data) {
    lyr.data.markChanged({operation: 'each'});
  }

  var replacement = exprOpts.geojson_editor ? exprOpts.geojson_editor.done() : null;
  if (replacement) {
    if (replacement.layers.length > 1) {
      stop('Expression created several types of geometry:',
        replacement.layers.map(o => o.geometry_type || 'null').join(', ') + '.',
        'A layer can only contain one type.');
    }
    replaceLayerContents(lyr, dataset, replacement);
  }
};
