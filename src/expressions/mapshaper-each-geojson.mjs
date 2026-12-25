
import { exportLayerAsGeoJSON, getFeatureCursor } from '../geojson/geojson-export';
import { importGeoJSON } from '../geojson/geojson-import';
import { copyLayer } from '../dataset/mapshaper-layer-utils';
import utils from '../utils/mapshaper-utils';
import GeoJSON from '../geojson/geojson-common';

export function expressionUsesGeoJSON(exp) {
  return exp.includes('this.geojson') || exp.includes('this.geometry') || exp.includes('this.feature');
}

// Supports getting and setting this.geojson and this.geometry in -each expressions
//
// Assigning to this.geometry only replaces a feature's geometry. Assigning to
// this.geojson replaces the entire feature: with several features, if a
// FeatureCollection or GeometryCollection is assigned, or with nothing, if null
// is assigned. Features that are not assigned to (e.g. because they are excluded
// by the where= option) are retained.
//
export function getFeatureEditor(lyr, dataset) {
  var api = {};
  // need to copy attribute to avoid circular references if geojson is assigned
  // to a data property.
  var copy = copyLayer(lyr);
  var features = exportLayerAsGeoJSON(copy, dataset, {rfc7946: true}, true);
  var edits = {}; // edits, indexed by feature id
  var edited = false;

  api.get = function(i) {
    if (i > 0) features[i-1] = null; // garbage-collect old features
    return features[i];
  };

  api.getGeometry = function(i) {
    if (i > 0) features[i-1] = null; // garbage-collect old features
    return features[i] ? features[i].geometry : null;
  };

  api.setGeometry = function(geom, i) {
    if (utils.isString(geom)) {
      geom = JSON.parse(geom);
    }
    // TODO: validate? validate geometry in feature setter?
    edits[i] = {geometry: geom || null};
    edited = true;
  };

  api.set = function(feat, i) {
    var arr;

    if (utils.isString(feat)) {
      feat = JSON.parse(feat);
    }

    if (!feat) {
      arr = [];
    } else if (feat.type == 'GeometryCollection') {
      arr = feat.geometries.map(geom => GeoJSON.toFeature(geom));
    } else if (feat.type == 'FeatureCollection') {
      arr = feat.features;
    } else {
      feat = GeoJSON.toFeature(feat);
    }

    edits[i] = {features: arr || [feat]};
    edited = true;
  };

  api.done = function() {
    // no replacement is needed if the expression was read-only
    if (!edited) return;
    return importGeoJSON({
      type: 'FeatureCollection',
      features: getEditedFeatures()
    });
  };

  function getEditedFeatures() {
    // Attributes are read after the expression has been applied to every feature,
    // so that any changes made by the same expression are included.
    var records = lyr.data ? lyr.data.getRecords() : [];
    var original = getFeatureCursor(lyr, dataset, {rfc7946: true}, false);
    var output = [];
    for (var i=0; i<original.length; i++) {
      var edit = edits[i];
      if (edit && edit.features) {
        edit.features.forEach(feat => output.push(feat));
      } else {
        output.push({
          type: 'Feature',
          properties: records[i] ? Object.assign({}, records[i]) : null,
          geometry: edit ? edit.geometry : original.getFeature(i)
        });
      }
    }
    return output;
  }

  return api;
}
