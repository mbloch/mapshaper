// Entry point of the browser library (browser/mapshaper.mjs): an ES module for
// running mapshaper commands in web apps, notebooks and web workers. The web
// UI doesn't use it.
//
// Rollup replaces several of mapshaper's modules with versions from this
// directory (see BROWSER_MODULES in rollup.config.mjs)
import { applyCommands } from '../cli/mapshaper-run-commands';
import { setProjectionLoader } from '../crs/mapshaper-projections';
import { enableLogging } from '../utils/mapshaper-logging';
import { loadProjectionFiles } from './mapshaper-browser-projections';

setProjectionLoader(loadProjectionFiles);

export { applyCommands, enableLogging };
export default { applyCommands, enableLogging };
