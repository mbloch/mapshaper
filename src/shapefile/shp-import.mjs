import { isSupportedShapefileType } from '../shapefile/shp-common';
import { translateShapefileType } from '../shapefile/shp-common';
import { stop } from '../utils/mapshaper-logging';
import { ShpReader } from '../shapefile/shp-reader';
import { PathImporter, warnPathZM } from '../paths/mapshaper-path-import';
import utils from '../utils/mapshaper-utils';

// Read Shapefile data from a file, ArrayBuffer or Buffer
// @shp, @shx: filename or buffer
// @deletedRows: (optional) Set of (0-based) positions of records to skip
export function importShp(shp, shx, opts, deletedRows) {
  var reader = new ShpReader(shp, shx),
      shpType = reader.type(),
      type = translateShapefileType(shpType),
      importOpts = utils.defaults({
        type: type,
        reserved_points: Math.round(reader.header().byteLength / 16)
      }, opts),
      importer = new PathImporter(importOpts),
      foundZM = false,
      recordIdx = 0;

  if (!isSupportedShapefileType(shpType)) {
    stop("Unsupported Shapefile type:", shpType);
  }

  // TODO: test cases: null shape; non-null shape with no valid parts
  reader.forEachShape(function(shp) {
    if (deletedRows && deletedRows.has(recordIdx++)) return;
    importer.startShape();
    if (shp.isNull) {
      // skip
    } else if (type == 'point') {
      importer.importPoints(shp.readPoints());
    } else {
      shp.stream(importer);
      foundZM = foundZM || shp.hasNonzeroZM();
      // shp.stream2(importer);
    }
  });

  if (foundZM) warnPathZM();
  return importer.done();
}
