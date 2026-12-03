// Entry point of www/blend-worker.js, which blends rows of a -blend preview
// off the main thread, for the GUI (see gui-raster-blend-preview.mjs).
// Import only pure modules here.
import { runBlendPixelTask } from './rasters/mapshaper-raster-color';
import { serveWorkerTasks } from './utils/mapshaper-worker-messages';

serveWorkerTasks(function(task) {
  return {pixels: runBlendPixelTask(task)};
});
