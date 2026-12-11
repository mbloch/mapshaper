(function () {

  // Several dependencies are loaded via require()
  var f;
  if (typeof require == 'function') {
    // Node.js context: native require() function
    f = require;
  } else if (typeof window == 'object' && window.modules) {
    // running in web GUI
    f = function(name) {
      return window.modules[name];
    };
  } else {
    // stub to avoid runtime error in a handful of tests
    f = function() {};
  }
  var require$1 = f;

  // Fall back to browserify's Buffer polyfill, which a browser worker doesn't
  // have (worker scripts that import this module don't use Buffer)
  typeof Buffer != 'undefined' ? Buffer : (require$1('buffer') || {}).Buffer;

  var ENCODE_SIZE = 65536; // linear-to-sRGB table entries; fine enough to round-trip dark values exactly
  var GAMUT_STEPS = 12; // bisection steps when reducing chroma to fit the gamut
  // blendShadingPixels() depthChroma: hues of colors below DEPTH_FULL_CHROMA
  // are less reliable, and get less of it, none below DEPTH_MIN_CHROMA
  var DEPTH_MIN_CHROMA = 0.005;
  var DEPTH_FULL_CHROMA = 0.02;
  // depthChroma fades in until a shadow has removed this share of a color's
  // lightness, so that faint shadows match unshaded ground
  var DEFAULT_DEPTH_FADE = 0.4;
  var DEFAULT_EVENNESS_LIGHTNESS = 0.9;

  var decodeTable = null; // sRGB byte -> linear
  var encodeTable = null; // linear (scaled to ENCODE_SIZE - 1) -> sRGB byte

  function initTables() {
    var i, c;
    if (decodeTable) return;
    decodeTable = new Float64Array(256);
    for (i = 0; i < 256; i++) {
      c = i / 255;
      decodeTable[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    }
    encodeTable = new Uint8Array(ENCODE_SIZE);
    for (i = 0; i < ENCODE_SIZE; i++) {
      c = i / (ENCODE_SIZE - 1);
      encodeTable[i] = Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055));
    }
  }

  function encodeChannel(c) {
    return encodeTable[c <= 0 ? 0 : c >= 1 ? ENCODE_SIZE - 1 : Math.round(c * (ENCODE_SIZE - 1))];
  }

  // Applies shading to an RGB or RGBA image (see docs/development/raster-blend.md)
  // @amounts one signed amount per pixel: below 0, the opacity of opts.shadow
  //   stacked on the pixel; above 0, the opacity of opts.highlight
  // The result has the lightness of the stacked pixel. Its OKLab a and b move
  // from the stacked pixel's toward the image's by opts.shadowChroma or
  // opts.highlightChroma: 0 is plain stacking, 1 keeps the image's color.
  // Above 1, they move on past the image's, away from the image stacked with a
  // gray of the shading color's lightness, so that a colored shadow or
  // highlight makes the image's own color more vivid rather than pushing it
  // toward the opposite hue.
  // opts:
  //   shadow, highlight  {r, g, b} bytes
  //   shadowChroma, highlightChroma  0 or more
  //   clip  keep the image's alpha (see below)
  //   depthChroma, depthFade, evenness, evennessLightness  off unless
  //     depthChroma or evenness is given (-blend gives them; see
  //     docs/development/raster-blend.md):
  //     shadowChroma times depthChroma of OKLCH chroma is added to a shadow in
  //     the image's hue per unit of lightness the shadow takes away (less on
  //     near-grays, and less until the shadow has taken away the share
  //     depthFade (default 0.4) of the image's lightness);
  //     evenness (0-1) moves the lightness change of shadows and highlights
  //     from stacking's toward the change stacking makes on a color of
  //     lightness evennessLightness (default 0.9), so that lighter colors get
  //     fainter shadows and stronger highlights, and darker colors the
  //     opposite (see getEvenLightness())
  // Where the image is partly or fully transparent, the shading is stacked on
  // nothing, so the output alpha can exceed the image's; with opts.clip, the
  // shading is clipped to the image instead: the output has the color of the
  // shaded pixel made opaque, and the image's alpha.
  // @out optional array of @samples' layout to write to (e.g. a canvas's pixels)
  // Returns @out, or a new Uint8Array
  function blendShadingPixels(samples, bands, amounts, opts, out) {
    var shadow = opts.shadow, highlight = opts.highlight;
    var depth = opts.depthChroma || 0;
    var depthFade = opts.depthFade >= 0 ? opts.depthFade : DEFAULT_DEPTH_FADE;
    var evenness = opts.evenness || 0;
    // away from 0 and 1, where shadows or highlights would vanish
    var evenL = opts.evennessLightness > 0 ?
      Math.max(0.05, Math.min(0.95, opts.evennessLightness)) : DEFAULT_EVENNESS_LIGHTNESS;
    var rgb = [0, 0, 0];
    var lab = [0, 0, 0];
    var i, k, a, ta, oa, K, G, q, r, g, b, sr, sg, sb, A, B, w;
    var shade, even, deep, L, Li, Ai, Bi, C, f;
    out = out || new Uint8Array(samples.length);
    initTables();
    // the grays for chroma above 1, or null for a shading color that is gray
    var shadowGray = getChromaGray(shadow, lab, rgb);
    var highlightGray = getChromaGray(highlight, lab, rgb);
    for (i = 0, k = 0; i < samples.length; i += bands, k++) {
      a = amounts[k];
      r = samples[i];
      g = samples[i + 1];
      b = samples[i + 2];
      ta = samples[i + 3] / 255 ;
      if (a === 0 || a !== a) {
        out[i] = r;
        out[i + 1] = g;
        out[i + 2] = b;
        out[i + 3] = samples[i + 3];
        continue;
      }
      shade = a < 0;
      K = shade ? shadow : highlight;
      G = shade ? shadowGray : highlightGray;
      q = shade ? opts.shadowChroma : opts.highlightChroma;
      a = shade ? (a < -1 ? 1 : -a) : (a > 1 ? 1 : a);
      even = evenness > 0;
      deep = shade && depth > 0 && q > 0;
      sr = r + (K.r - r) * a;
      sg = g + (K.g - g) * a;
      sb = b + (K.b - b) * a;
      if ((q !== 0 || even || deep) && ta > 0) {
        srgbToOklab(r, g, b, lab);
        Li = lab[0];
        Ai = lab[1];
        Bi = lab[2];
        if (q > 1 && G) {
          srgbToOklab(Math.round(r + (G - r) * a), Math.round(g + (G - g) * a), Math.round(b + (G - b) * a), lab);
          A = Ai + (Ai - lab[1]) * (q - 1);
          B = Bi + (Bi - lab[2]) * (q - 1);
        }
        srgbToOklab(Math.round(sr), Math.round(sg), Math.round(sb), lab);
        L = lab[0];
        if (!(q > 1 && G)) {
          A = lab[1] + (Ai - lab[1]) * q;
          B = lab[2] + (Bi - lab[2]) * q;
        }
        if (even) {
          L = shade ? getEvenLightness(Li, L, evenness, evenL) :
            1 - getEvenLightness(1 - Li, 1 - L, evenness, 1 - evenL);
        }
        if (deep) {
          C = Math.sqrt(Ai * Ai + Bi * Bi);
          f = (C - DEPTH_MIN_CHROMA) / (DEPTH_FULL_CHROMA - DEPTH_MIN_CHROMA);
          f = f < 0 ? 0 : f > 1 ? 1 : f;
          if (f > 0 && Li > L) {
            f *= q * depth * (Li - L) * getDepthFade((Li - L) / Li, depthFade) / C;
            A += Ai * f;
            B += Bi * f;
          }
        }
        if (!oklabToLinear(L, A, B, rgb)) {
          fitChroma(L, A, B, rgb);
        }
        sr = encodeChannel(rgb[0]);
        sg = encodeChannel(rgb[1]);
        sb = encodeChannel(rgb[2]);
      }
      if (ta == 1 || opts.clip) {
        out[i] = Math.round(sr);
        out[i + 1] = Math.round(sg);
        out[i + 2] = Math.round(sb);
        out[i + 3] = samples[i + 3];
        continue;
      }
      // the blended image over the shading alone (with chroma 0, the same as
      // the shading stacked on the partly transparent image)
      oa = ta + (1 - ta) * a;
      w = ta / oa;
      sr = sr * w + K.r * (1 - w);
      sg = sg * w + K.g * (1 - w);
      sb = sb * w + K.b * (1 - w);
      out[i] = Math.round(sr);
      out[i + 1] = Math.round(sg);
      out[i + 2] = Math.round(sb);
      out[i + 3] = Math.round(oa * 255);
    }
    return out;
  }

  // A shadow's lightness with evenness @t (0-1). Stacking multiplies the
  // image's lightness @L by m (@Ls / @L); at 1, the image's lightness is
  // multiplied by m raised to the power @Lref / @L, which for faint shadows
  // takes away about what stacking takes from lightness @Lref, and never goes
  // below 0. Highlights use it on the distance from white (1 - lightness),
  // which stacking white multiplies in roughly the same way.
  function getEvenLightness(L, Ls, t, Lref) {
    if (!(L > 0) || !(Ls < L)) return Ls;
    return L * Math.pow(Ls / L, Math.pow(Lref / L, t));
  }

  // Rises quickly from 0 and levels off toward 1 as @share (of lightness
  // removed) grows, reaching 0.95 at @fade; the added chroma, which is this
  // times the lightness removed, still starts flat
  function getDepthFade(share, fade) {
    return fade > 0 ? 1 - Math.exp(-3 * share / fade) : 1;
  }

  // The sRGB channel value of the gray with the OKLab lightness of @color
  // {r, g, b}, or null if @color is gray already
  // @lab, @rgb scratch arrays
  function getChromaGray(color, lab, rgb) {
    if (color.r == color.g && color.g == color.b) return null;
    srgbToOklab(color.r, color.g, color.b, lab);
    oklabToLinear(lab[0], 0, 0, rgb);
    return encodeChannel(rgb[0]);
  }

  // The shading as an RGBA overlay that, stacked on the image (in sRGB, as
  // browsers and resvg composite), gives the image blended with the shading
  // @samples RGBA image
  // @blended blendShadingPixels() output for @samples with opts.clip, which
  //   gives each pixel the blended color it would have if it were opaque
  // @amounts, opts  as given to blendShadingPixels()
  // Makes the removed share of each pixel transparent (see
  // resampleRemovedPixels()). Pixels without alpha (gray or RGB) gain it.
  // Returns {samples, bands}: RGBA pixels
  function removeBlendedPixels(samples, bands, removed) {
    var n = removed.length;
    var out = samples ;
    var i;
    for (i = 0; i < n; i++) {
      if (removed[i] > 0) out[i * 4 + 3] = Math.round(out[i * 4 + 3] * (1 - Math.min(1, removed[i])));
    }
    return {samples: out, bands: 4};
  }

  // The pixel work of a -blend preview in the GUI, on RGBA @pixels, in the
  // main thread or in www/blend-worker.js
  // @task {pixels, amounts, removed, opts, overlay, out, blended}: amounts are
  //   scaled by strength=; removed is optional (see removeBlendedPixels());
  //   overlay recolors the shading to stack on the pixels (see
  //   getShadingOverlayPixels()), and keeps what removed would remove; out and
  //   blended (a working array for an overlay) are optional
  // Returns the blended RGBA pixels
  function runBlendPixelTask(task) {
    var pixels = task.pixels, amounts = task.amounts, opts = task.opts;
    var out = task.out || new Uint8Array(pixels.length);
    var blended;
    if (task.overlay) {
      blended = blendShadingPixels(pixels, 4, amounts, Object.assign({}, opts, {clip: true}), task.blended);
      getShadingOverlayPixels(pixels, blended, amounts, opts, out);
    } else {
      blendShadingPixels(pixels, 4, amounts, opts, out);
      if (task.removed) removeBlendedPixels(out, 4, task.removed);
    }
    return out;
  }

  // On an opaque image pixel the overlay has the least alpha that gives the
  // blended color exactly. A partly transparent pixel (such as one on the
  // edge of a polygon, or on the seam between two) gets that overlay over the
  // part the image covers; over the rest, what is under it is unknown, so it
  // gets the shading color at the amount's opacity, as in plain stacking --
  // or nothing with opts.clip, so that the shading is clipped to the image.
  // @out optional array of @samples' length to write to
  // Returns @out, or a new Uint8Array of RGBA pixels
  function getShadingOverlayPixels(samples, blended, amounts, opts, out) {
    var color = [0, 0, 0];
    var i, k, a, K, c, t, r, need, alpha, a8, ta, au, oa;
    if (out) {
      out.fill(0);
    } else {
      out = new Uint8Array(samples.length);
    }
    for (i = 0, k = 0; i < samples.length; i += 4, k++) {
      a = amounts[k];
      if (a === 0 || a !== a) continue;
      ta = samples[i + 3] / 255;
      alpha = 0;
      for (c = 0; c < 3 && ta > 0; c++) {
        t = samples[i + c];
        r = blended[i + c];
        need = r > t ? (r - t) / (255 - t) : r < t ? (t - r) / t : 0;
        if (need > alpha) alpha = need;
      }
      if (alpha > 0) {
        a8 = Math.ceil(alpha * 255 - 1e-9);
        alpha = a8 / 255;
        for (c = 0; c < 3; c++) {
          t = samples[i + c];
          color[c] = Math.max(0, Math.min(255, Math.round(t + (blended[i + c] - t) / alpha)));
        }
      }
      if (ta == 1) {
        if (alpha === 0) continue;
        out[i] = color[0];
        out[i + 1] = color[1];
        out[i + 2] = color[2];
        out[i + 3] = a8;
        continue;
      }
      K = a < 0 ? opts.shadow : opts.highlight;
      au = opts.clip ? 0 : Math.min(1, Math.abs(a));
      oa = ta * alpha + (1 - ta) * au;
      if (oa === 0) continue;
      out[i] = Math.round((ta * alpha * color[0] + (1 - ta) * au * K.r) / oa);
      out[i + 1] = Math.round((ta * alpha * color[1] + (1 - ta) * au * K.g) / oa);
      out[i + 2] = Math.round((ta * alpha * color[2] + (1 - ta) * au * K.b) / oa);
      out[i + 3] = Math.round(oa * 255);
    }
    return out;
  }

  // Writes the OKLab L, a, b of an sRGB color (bytes) to @out
  function srgbToOklab(r, g, b, out) {
    var l, m, s;
    initTables();
    r = decodeTable[r];
    g = decodeTable[g];
    b = decodeTable[b];
    l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    out[0] = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
    out[1] = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
    out[2] = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  }

  // Writes linear RGB to @rgb; returns false if the color is outside the gamut
  function oklabToLinear(L, A, B, rgb) {
    var l = L + 0.3963377774 * A + 0.2158037573 * B;
    var m = L - 0.1055613458 * A - 0.0638541728 * B;
    var s = L - 0.0894841775 * A - 1.2914855480 * B;
    var r, g, b;
    l = l * l * l;
    m = m * m * m;
    s = s * s * s;
    r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    b = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
    rgb[0] = r;
    rgb[1] = g;
    rgb[2] = b;
    return r >= -1e-6 && r <= 1 + 1e-6 && g >= -1e-6 && g <= 1 + 1e-6 && b >= -1e-6 && b <= 1 + 1e-6;
  }

  // Finds the largest fraction of the chroma (A, B) that is in gamut at
  // lightness L, and writes that color to @rgb
  function fitChroma(L, A, B, rgb) {
    var lo = 0, hi = 1, mid;
    for (var i = 0; i < GAMUT_STEPS; i++) {
      mid = (lo + hi) / 2;
      if (oklabToLinear(L, A * mid, B * mid, rgb)) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    oklabToLinear(L, A * lo, B * lo, rgb);
  }

  // Messaging shared by worker scripts and startWorkerPool(). No imports, so
  // that worker bundles stay small.
  //
  // A worker posts {ready: true} once it has loaded, then answers each task
  // with {result} or {error}, after any number of {progress} messages.

  // Connects a worker script to its parent, in a browser worker or a Node
  // worker thread. @handler receives each task and a function for reporting
  // its progress (any value that can be posted), and returns its result (or a
  // promise of it).
  function serveWorkerTasks(handler) {
    var port = getParentPort();
    function report(value) {
      port.post({progress: value});
    }
    function fail(e) {
      port.post({error: e && e.message || String(e)});
    }
    port.listen(function(task) {
      var result;
      try {
        result = handler(task, report);
      } catch (e) {
        fail(e);
        return;
      }
      Promise.resolve(result).then(function(result) {
        // a result that can't be posted would leave the task pending forever
        try {
          port.post({result: result}, getTransferList(result));
        } catch (e) {
          fail(e);
        }
      }, fail);
    });
    port.post({ready: true});
  }

  // Buffers of the typed arrays in @obj and its plain objects and arrays, for
  // transferring rather than copying them, and the MessagePorts in them, which
  // can only be transferred
  function getTransferList(obj) {
    var buffers = [];
    collectBuffers(obj, buffers);
    return buffers;
  }

  function collectBuffers(obj, buffers) {
    if (!obj || typeof obj != 'object') return;
    if (typeof MessagePort != 'undefined' && obj instanceof MessagePort) {
      buffers.push(obj);
      return;
    }
    if (ArrayBuffer.isView(obj)) {
      if (obj.buffer instanceof ArrayBuffer && buffers.indexOf(obj.buffer) == -1) {
        buffers.push(obj.buffer);
      }
      return;
    }
    Object.keys(obj).forEach(function(key) {
      collectBuffers(obj[key], buffers);
    });
  }

  function getParentPort() {
    var port;
    if (typeof importScripts == 'function') {
      return {
        post: function(msg, transfer) { self.postMessage(msg, transfer || []); },
        listen: function(fn) { self.onmessage = function(e) { fn(e.data); }; }
      };
    }
    port = require('worker_threads').parentPort;
    return {
      post: function(msg, transfer) { port.postMessage(msg, transfer || []); },
      listen: function(fn) { port.on('message', fn); }
    };
  }

  // Entry point of www/blend-worker.js, which blends rows of a -blend preview
  // off the main thread, for the GUI (see gui-raster-blend-preview.mjs).
  // Import only pure modules here.

  serveWorkerTasks(function(task) {
    return {pixels: runBlendPixelTask(task)};
  });

})();
