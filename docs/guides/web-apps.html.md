---
title: Using Mapshaper in web apps and Observable
description: Running Mapshaper commands in the browser with applyCommands(), in web pages, Vite and webpack projects, Observable notebooks and web workers.
---

# Using Mapshaper in web apps and Observable

Mapshaper's npm package includes a browser version, for running commands inside your own web app or notebook. It takes the same commands as the [command-line tool](/docs/essentials/command-line.html.md). Data is processed in the browser and isn't uploaded to a server.

The browser version is new in v0.8.37 and is **experimental**: details may change based on feedback. If you run into a problem, please [open an issue](https://github.com/mbloch/mapshaper/issues).

To use Mapshaper in a Node.js program, see [Using Mapshaper from Node.js](/docs/guides/programmatic.html.md).

## Quick start

This web page simplifies a GeoJSON file. It loads Mapshaper from a CDN, so there is nothing to install.

```html
<script type="module">
  import { applyCommands } from 'https://cdn.jsdelivr.net/npm/mapshaper@0.8.37/browser/mapshaper.mjs';

  const response = await fetch('counties.geojson');
  const input = { 'counties.geojson': await response.text() };
  const output = await applyCommands('-i counties.geojson -simplify 10% -o simplified.geojson', input);
  const simplified = JSON.parse(output['simplified.geojson']);
  console.log(simplified);
</script>
```

## Observable

### Notebooks

In an Observable notebook, load Mapshaper in one cell:

```javascript
mapshaper = import("https://cdn.jsdelivr.net/npm/mapshaper@0.8.37/browser/mapshaper.mjs")
```

Then run commands in another cell. This example converts an attached file, a zipped Shapefile of U.S. states, to projected GeoJSON:

```javascript
states = {
  const input = { "states.zip": await FileAttachment("states.zip").arrayBuffer() };
  const output = await mapshaper.applyCommands(
    "-i states.zip -simplify 10% -proj albersusa -o states.json format=geojson",
    input
  );
  return JSON.parse(output["states.json"]);
}
```

To draw the projected data with Observable Plot, use a `reflect-y` projection, which fits the data to the plot without projecting it again:

```javascript
Plot.geo(states).plot({ projection: { type: "reflect-y", domain: states } })
```

### Observable Framework and Notebook Kit

Use a standard import:

```javascript
import { applyCommands } from "https://cdn.jsdelivr.net/npm/mapshaper@0.8.37/browser/mapshaper.mjs";
```

The rest of the example is the same, using standard JavaScript syntax:

```javascript
const input = { "states.zip": await FileAttachment("states.zip").arrayBuffer() };
const output = await applyCommands(
  "-i states.zip -simplify 10% -proj albersusa -o states.json format=geojson",
  input
);
const states = JSON.parse(output["states.json"]);
```

## Vite, webpack and other bundlers

Install the `mapshaper` package and import it:

```bash
npm install mapshaper
```

```javascript
import { applyCommands } from 'mapshaper';
```

Bundlers find the browser version automatically. Vite and webpack need no configuration. With esbuild, use the `--splitting` and `--format=esm` options, and copy the `.wasm` files from `node_modules/mapshaper/browser/` to your output directory.

Mapshaper is a large library (about 0.9 MB compressed). To keep it from slowing down your app's first load, you can import it when it is first needed:

```javascript
const { applyCommands } = await import('mapshaper');
```

## Input and output

`applyCommands(commands, input)` returns a Promise.

- `commands` &mdash; the same text you would type after `mapshaper` on the command line. See the [command reference](/docs/reference.html.md).
- `input` &mdash; an object containing the contents of each input file, indexed by filename. Use strings for text formats and ArrayBuffers for binary formats. GeoJSON and TopoJSON can also be objects, but Mapshaper [may modify them](/docs/guides/programmatic.html.md#input-objects-are-modified).

The result is an object containing the contents of each output file, indexed by filename. Text formats may be strings or bytes, so use `JSON.parse()` for JSON files and `String()` for other text files. Binary formats are `Uint8Array`s.

If a command fails, the Promise is rejected with an error that contains Mapshaper's message.

This example converts a file selected by the user to a GeoPackage and downloads it:

```javascript
fileInput.addEventListener('change', async () => {
  const input = { 'data.zip': await fileInput.files[0].arrayBuffer() };
  const output = await applyCommands('-i data.zip -o data.gpkg', input);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([output['data.gpkg']]));
  link.download = 'data.gpkg';
  link.click();
});
```

To see messages and warnings from Mapshaper in the browser's console, call `enableLogging()`, which is also exported by the library.

## Web workers

Large files can make a page unresponsive while commands are running. To prevent this, run Mapshaper in a module worker:

```javascript
// worker.js
import { applyCommands } from 'mapshaper';

onmessage = async (e) => {
  const input = { 'in.json': e.data };
  const output = await applyCommands('-i in.json -dissolve -o out.json', input);
  postMessage(JSON.parse(output['out.json']));
};
```

```javascript
// main.js
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
worker.onmessage = (e) => console.log(e.data);
worker.postMessage(geojson);
```

Importing KML and SVG files, and importing or exporting PNG and JPEG images, doesn't work in a worker. For these tasks, the browser version of Mapshaper relies on browser features that aren't available to workers (`DOMParser` and the `<canvas>` element). Run these commands in your page's main script instead.

## Limitations

- Files can only be passed in and out as data. Commands can't read or write files by path or URL.
- The maximum size of a dataset depends on the browser's memory limits. For very large files, use the command-line program [`mapshaper-xl`](/docs/essentials/command-line.html.md#install), which can use more memory.
- Commands that process images and elevation data, like `-hillshade`, are slower than in the Mapshaper web app, because they run in a single thread.
