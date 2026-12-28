// Replaces ../mapshaper-env.mjs in the browser library

// true in a web worker too, where there is no window object
export function runningInBrowser() {
  return true;
}

export function runningInGUI() {
  return false;
}
