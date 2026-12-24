import { exportDatasetAsGeoJSON } from '../geojson/geojson-export';
import { getOutputFileBase } from '../utils/mapshaper-filename-utils';
import { isKmzFile } from '../io/mapshaper-file-types';
import { zipSync } from '../io/mapshaper-zip';
import require from '../mapshaper-require';
import utils from '../utils/mapshaper-utils';

export function exportKML(dataset, opts) {
  var toKML = require("@placemarkio/tokml").toKML;
  var geojsonOpts = Object.assign({combine_layers: true, geojson_type: 'FeatureCollection'}, opts);
  var geojson = exportDatasetAsGeoJSON(dataset, geojsonOpts);
  geojson.features.forEach(function(feat) {
    feat.properties = convertDatesToStrings(feat.properties);
  });
  var kml = toKML(geojson);
  var useKmz = !!(opts.file && isKmzFile(opts.file));
  var ofile = opts.file || getOutputFileBase(dataset) + (useKmz ? '.kmz' : '.kml');
  var content = useKmz
    ? zipSync([{ filename: 'doc.kml', content: kml }])
    : kml;
  return [{
    content: content,
    filename: ofile
  }];
}

// tokml writes values other than strings as JSON, which puts quote marks around
// dates. Returns a copy, because @rec belongs to the source layer.
function convertDatesToStrings(rec) {
  return rec && Object.keys(rec).reduce(function(memo, key) {
    var val = rec[key];
    memo[key] = utils.isDate(val) ? val.toJSON() : val;
    return memo;
  }, {});
}
