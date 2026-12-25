import { getHighPrecisionSnapInterval, snapCoordsByInterval, snapEndpointsByInterval } from '../paths/mapshaper-snapping';
import { getRepairFunction } from '../paths/mapshaper-segment-intersection-repair';
import { getDatasetCRS } from '../crs/mapshaper-projections';
import { convertIntervalParam } from '../geom/mapshaper-units';
import { setCoordinatePrecision } from '../geom/mapshaper-rounding';
import { buildTopology } from '../topology/mapshaper-topology';
import { deleteUnusedArcs } from '../paths/mapshaper-arc-clean';
import { layerHasGeometry, reportImplicitlySnappedLayers } from '../dataset/mapshaper-layer-utils';
import { stop, message } from '../utils/mapshaper-logging';
import cmd from '../mapshaper-cmd';
import utils from '../utils/mapshaper-utils';

cmd.snap = function(target, opts) {
  var interval = 0;
  var snapCount = 0;
  var dataset = target.dataset;
  var arcs = dataset.arcs;
  var repairArcs;
  var arcBounds = arcs && arcs.getBounds();
  if (!arcBounds || !arcBounds.hasBounds()) {
    stop('Dataset is missing path data');
  }

  arcs.flatten(); // bake in any simplification
  deleteUnusedArcs(dataset); // unused arcs would pull in the vertices near them
  if (opts.fix_geometry) {
    repairArcs = arcs && getRepairFunction(arcs, null, dataset.layers);
  }
  if (opts.precision) {
    setCoordinatePrecision(dataset, opts.precision);
  } else if (opts.interval) {
    interval = convertIntervalParam(opts.interval, getDatasetCRS(dataset));
  } else {
    interval = getHighPrecisionSnapInterval(arcBounds.toArray());
  }
  if (interval > 0 && opts.endpoints) {
    // snaps line endpoints together
    // TODO: also snap endpoints to line segments to remove undershoots and overshoots
    snapCount = snapEndpointsByInterval(arcs, interval);
    message(utils.format("Snapped %s endpoint%s", snapCount, utils.pluralSuffix(snapCount)));
  } else if (interval > 0) {
    snapCount = snapCoordsByInterval(arcs, interval);
    message(utils.format("Snapped %s point%s", snapCount, utils.pluralSuffix(snapCount)));
  }
  if (snapCount > 0 || opts.precision) {
    if (repairArcs) {
      repairArcs(arcs);
    }
    arcs.dedupCoords();
    buildTopology(dataset);
    // (rounding also affects point layers)
    reportImplicitlySnappedLayers(dataset, target.layers, opts.precision ? layerHasGeometry : null);
  }
};
