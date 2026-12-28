// Replaces ../utils/mapshaper-worker-pool.mjs in the browser library. The
// worker scripts aren't part of the library, so all processing is done in the
// calling thread.

export async function startWorkerPool() {
  return null;
}

export function getProcessorCount() {
  return 1;
}
