
export function runningInBrowser() {
  return typeof window !== 'undefined' && typeof window.document !== 'undefined';
}

// False in the browser library, which has its own version of this module
// (src/browser/mapshaper-browser-env.mjs)
export function runningInGUI() {
  return runningInBrowser();
}
