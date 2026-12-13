(function () {

  // Gaussian-like blurs of Float32 channels, as repeated box blurs, plus an exact
  // Gaussian for small blurs. This module has no imports, so that the hillshade
  // worker bundle stays small.

  var BOX_BLUR_PASSES = 3;

  // Box widths are odd integers, so at small sigmas the box passes miss the
  // requested sigma by 5-10% (or don't blur at all, below 0.75) and give a
  // box-shaped falloff.
  var MAX_KERNEL_SIGMA = 3;

  // Gaussian blur of a single Float32 channel, in place: a discrete Gaussian
  // kernel up to MAX_KERNEL_SIGMA, box passes above it
  // @tmp Float32Array the size of the channel
  // @weights optional per-pixel weights (0 for invalid pixels), or null
  function blurChannelGaussian(channel, tmp, weights, width, height, sigma) {
    if (!(sigma > 0)) return channel;
    if (sigma <= MAX_KERNEL_SIGMA) {
      kernelBlur(channel, tmp, weights, width, height, getDiscreteGaussianKernel(sigma));
    } else {
      blurChannel(channel, tmp, weights, width, height, getGaussianBoxWidths(sigma, BOX_BLUR_PASSES));
    }
    return channel;
  }

  // Weights of a symmetric kernel, from the center outwards. Uses the discrete
  // Gaussian (e^-t * I_n(t), with t = sigma^2), whose variance is exactly sigma^2
  // at any sigma; a sampled Gaussian comes out too narrow below about sigma 0.8.
  // Truncated one pixel past 4 sigma; at small sigmas the tails of the discrete
  // Gaussian are relatively heavy.
  function getDiscreteGaussianKernel(sigma) {
    var t = sigma * sigma;
    var reach = Math.ceil(sigma * 4) + 1;
    var kernel = new Float64Array(reach + 1);
    var sum = 0;
    for (var n = 0; n <= reach; n++) {
      kernel[n] = Math.exp(-t) * besselI(n, t);
      sum += n === 0 ? kernel[n] : kernel[n] * 2;
    }
    for (n = 0; n <= reach; n++) {
      kernel[n] /= sum;
    }
    return kernel;
  }

  // Modified Bessel function of the first kind, from its power series, which
  // converges quickly for the arguments used here (x <= MAX_KERNEL_SIGMA^2)
  function besselI(n, x) {
    var half = x / 2;
    var term = 1;
    var sum, k;
    for (k = 1; k <= n; k++) term *= half / k;
    sum = term;
    for (k = 1; k < 200 && term > sum * 1e-15; k++) {
      term *= half * half / (k * (k + n));
      sum += term;
    }
    return sum;
  }

  // Gaussian-like blur of a single Float32 channel, in place.
  // @weights optional per-pixel weights (0 for invalid pixels), or null
  // @sigma standard deviation in pixels
  // @tmp optional reusable Float32Array the size of the channel
  function blurFloatChannel(channel, weights, width, height, sigma, tmp) {
    if (!(sigma > 0)) return channel;
    if (!tmp) tmp = new Float32Array(width * height);
    blurChannel(channel, tmp, weights, width, height, getGaussianBoxWidths(sigma, BOX_BLUR_PASSES));
    return channel;
  }

  // How far, in pixels, values travel in blurFloatChannel(): the sum of the
  // radii of its box passes
  function getBlurReach(sigma) {
    if (!(sigma > 0)) return 0;
    return getGaussianBoxWidths(sigma, BOX_BLUR_PASSES).reduce(function(memo, widthPx) {
      return memo + Math.max(0, Math.floor((widthPx - 1) / 2));
    }, 0);
  }

  // Convert a Gaussian sigma to box widths using the method described by
  // Ivan Kutskir / Peter Kovesi. Three box passes are a close, fast approximation.
  function getGaussianBoxWidths(sigma, n) {
    var ideal = Math.sqrt((12 * sigma * sigma / n) + 1);
    var wl = Math.floor(ideal);
    if (wl % 2 === 0) wl--;
    var wu = wl + 2;
    var m = Math.round((12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4));
    var boxes = [];
    for (var i = 0; i < n; i++) {
      boxes.push(i < m ? wl : wu);
    }
    return boxes;
  }

  function blurChannel(channel, tmp, weights, width, height, boxes) {
    boxes.forEach(function(widthPx) {
      var radius = Math.floor((widthPx - 1) / 2);
      if (radius < 1) return;
      if (weights) {
        boxBlurWeighted(channel, tmp, weights, width, height, radius);
      } else {
        boxBlur(channel, tmp, width, height, radius);
      }
    });
  }

  // Separable convolution, in place. Like the box passes, it repeats edge pixels
  // past the edges and, with weights, gives each pixel the weighted mean of its
  // valid neighbors.
  function kernelBlur(channel, tmp, weights, width, height, kernel) {
    if (weights) {
      kernelBlurHorizontalWeighted(channel, tmp, weights, width, height, kernel);
      kernelBlurVerticalWeighted(tmp, channel, weights, width, height, kernel);
    } else {
      kernelBlurHorizontal(channel, tmp, width, height, kernel);
      kernelBlurVertical(tmp, channel, width, height, kernel);
    }
  }

  function kernelBlurHorizontal(src, dest, width, height, kernel) {
    var reach = kernel.length - 1;
    var padded = new Float64Array(width + reach * 2);
    var x, y, k, i, row, c, sum;
    for (y = 0; y < height; y++) {
      row = y * width;
      for (i = 0; i < padded.length; i++) {
        padded[i] = src[row + clampIndex(i - reach, width)];
      }
      for (x = 0; x < width; x++) {
        c = x + reach;
        sum = padded[c] * kernel[0];
        for (k = 1; k <= reach; k++) {
          sum += (padded[c - k] + padded[c + k]) * kernel[k];
        }
        dest[row + x] = sum;
      }
    }
  }

  function kernelBlurVertical(src, dest, width, height, kernel) {
    var reach = kernel.length - 1;
    var sums = new Float64Array(width);
    var x, y, k, row, above, below, w;
    for (y = 0; y < height; y++) {
      row = y * width;
      w = kernel[0];
      for (x = 0; x < width; x++) sums[x] = src[row + x] * w;
      for (k = 1; k <= reach; k++) {
        above = clampIndex(y - k, height) * width;
        below = clampIndex(y + k, height) * width;
        w = kernel[k];
        for (x = 0; x < width; x++) sums[x] += (src[above + x] + src[below + x]) * w;
      }
      for (x = 0; x < width; x++) dest[row + x] = sums[x];
    }
  }

  function kernelBlurHorizontalWeighted(src, dest, weights, width, height, kernel) {
    var reach = kernel.length - 1;
    var values = new Float64Array(width + reach * 2);
    var wts = new Float64Array(width + reach * 2);
    var x, y, k, i, id, row, c, sum, weightSum;
    for (y = 0; y < height; y++) {
      row = y * width;
      for (i = 0; i < values.length; i++) {
        id = row + clampIndex(i - reach, width);
        wts[i] = weights[id];
        values[i] = getWeightedValue(src, weights, id);
      }
      for (x = 0; x < width; x++) {
        c = x + reach;
        sum = values[c] * kernel[0];
        weightSum = wts[c] * kernel[0];
        for (k = 1; k <= reach; k++) {
          sum += (values[c - k] + values[c + k]) * kernel[k];
          weightSum += (wts[c - k] + wts[c + k]) * kernel[k];
        }
        dest[row + x] = weightSum > 0 ? sum / weightSum : src[row + x];
      }
    }
  }

  function kernelBlurVerticalWeighted(src, dest, weights, width, height, kernel) {
    var reach = kernel.length - 1;
    var sums = new Float64Array(width);
    var weightSums = new Float64Array(width);
    var x, y, k, id, row, above, below, w;
    for (y = 0; y < height; y++) {
      row = y * width;
      w = kernel[0];
      for (x = 0; x < width; x++) {
        id = row + x;
        sums[x] = getWeightedValue(src, weights, id) * w;
        weightSums[x] = weights[id] * w;
      }
      for (k = 1; k <= reach; k++) {
        above = clampIndex(y - k, height) * width;
        below = clampIndex(y + k, height) * width;
        w = kernel[k];
        for (x = 0; x < width; x++) {
          sums[x] += (getWeightedValue(src, weights, above + x) + getWeightedValue(src, weights, below + x)) * w;
          weightSums[x] += (weights[above + x] + weights[below + x]) * w;
        }
      }
      for (x = 0; x < width; x++) {
        id = row + x;
        dest[id] = weightSums[x] > 0 ? sums[x] / weightSums[x] : src[id];
      }
    }
  }

  // Invalid pixels may hold NaN, which a weight of 0 doesn't cancel
  function getWeightedValue(src, weights, id) {
    return weights[id] > 0 ? src[id] * weights[id] : 0;
  }

  function clampIndex(i, n) {
    return i < 0 ? 0 : i >= n ? n - 1 : i;
  }

  function boxBlur(src, tmp, width, height, radius) {
    boxBlurHorizontal(src, tmp, width, height, radius);
    boxBlurVertical(tmp, src, width, height, radius);
  }

  function boxBlurHorizontal(src, dest, width, height, radius) {
    var size = radius * 2 + 1;
    var x, y, row, sum;
    for (y = 0; y < height; y++) {
      row = y * width;
      sum = src[row] * (radius + 1);
      for (x = 1; x <= radius; x++) sum += src[row + Math.min(width - 1, x)];
      for (x = 0; x < width; x++) {
        dest[row + x] = sum / size;
        sum += src[row + Math.min(width - 1, x + radius + 1)] - src[row + Math.max(0, x - radius)];
      }
    }
  }

  // Row by row, with a running sum for each column, which reads memory in order
  function boxBlurVertical(src, dest, width, height, radius) {
    var size = radius * 2 + 1;
    var sums = new Float64Array(width);
    var x, y, row, add, sub;
    for (x = 0; x < width; x++) sums[x] = src[x] * (radius + 1);
    for (y = 1; y <= radius; y++) {
      row = Math.min(height - 1, y) * width;
      for (x = 0; x < width; x++) sums[x] += src[row + x];
    }
    for (y = 0; y < height; y++) {
      row = y * width;
      add = Math.min(height - 1, y + radius + 1) * width;
      sub = Math.max(0, y - radius) * width;
      for (x = 0; x < width; x++) {
        dest[row + x] = sums[x] / size;
        sums[x] += src[add + x] - src[sub + x];
      }
    }
  }

  function boxBlurWeighted(src, tmp, weights, width, height, radius) {
    boxBlurHorizontalWeighted(src, tmp, weights, width, height, radius);
    boxBlurVerticalWeighted(tmp, src, weights, width, height, radius);
  }

  function boxBlurHorizontalWeighted(src, dest, weights, width, height, radius) {
    var x, y, row, id, addId, subId, sum, weightSum;
    for (y = 0; y < height; y++) {
      row = y * width;
      sum = src[row] * weights[row] * (radius + 1);
      weightSum = weights[row] * (radius + 1);
      for (x = 1; x <= radius; x++) {
        id = row + Math.min(width - 1, x);
        sum += src[id] * weights[id];
        weightSum += weights[id];
      }
      for (x = 0; x < width; x++) {
        id = row + x;
        dest[id] = weightSum > 0 ? sum / weightSum : src[id];
        addId = row + Math.min(width - 1, x + radius + 1);
        subId = row + Math.max(0, x - radius);
        sum += src[addId] * weights[addId] - src[subId] * weights[subId];
        weightSum += weights[addId] - weights[subId];
      }
    }
  }

  function boxBlurVerticalWeighted(src, dest, weights, width, height, radius) {
    var sums = new Float64Array(width), weightSums = new Float64Array(width);
    var x, y, id, row, add, sub, addId, subId;
    for (x = 0; x < width; x++) {
      sums[x] = src[x] * weights[x] * (radius + 1);
      weightSums[x] = weights[x] * (radius + 1);
    }
    for (y = 1; y <= radius; y++) {
      row = Math.min(height - 1, y) * width;
      for (x = 0; x < width; x++) {
        id = row + x;
        sums[x] += src[id] * weights[id];
        weightSums[x] += weights[id];
      }
    }
    for (y = 0; y < height; y++) {
      row = y * width;
      add = Math.min(height - 1, y + radius + 1) * width;
      sub = Math.max(0, y - radius) * width;
      for (x = 0; x < width; x++) {
        id = row + x;
        dest[id] = weightSums[x] > 0 ? sums[x] / weightSums[x] : src[id];
        addId = add + x;
        subId = sub + x;
        sums[x] += src[addId] * weights[addId] - src[subId] * weights[subId];
        weightSums[x] += weights[addId] - weights[subId];
      }
    }
  }

  var DEFAULT_MAX_OPACITY = 0.55;
  var DEFAULT_LOW_RELIEF = 0.5;
  var DEFAULT_HIGHLIGHT_RATIO = 1;

  // Light falls off over this many degrees as a surface turns away from it,
  // like light from a source of some width; light that stopped at once would
  // crease the shading, which shows as seams on smooth slopes
  var LIGHT_FADE = 5;

  // The range of a light's contribution (see computeHillshade()) over which
  // it fades out, around 0
  function getLightFade(weight) {
    return weight * Math.sin(LIGHT_FADE * Math.PI / 180);
  }

  // A light's contribution @v, faded in over -@fade to @fade (see LIGHT_FADE)
  // along a curve that meets 0 and @v with matching slopes. Inlined in
  // computeHillshade().
  function fadeLight(v, fade) {
    if (v >= fade) return v;
    return v > -fade ? (v + fade) * (v + fade) / (4 * fade) : 0;
  }

  // Returns brightness values, scaled so that flat ground is 1, lit slopes are
  // brighter and shaded slopes darker (0 is fully shaded).
  // @elev Float32Array of elevations
  // @cellWidths, @cellHeights per-row ground size of a pixel, in elevation units
  // @lights from getHillshadeLights()
  // @azimuthOffsets optional Float32Array, per-pixel rotation of every light, in
  //   radians clockwise (see computeLightAdjustment())
  // @lowRelief optional low-relief= setting, 0-1: above 0.5 steepens gentle
  //   slopes, below 0.5 flattens them (see getLowReliefSlope())
  function computeHillshade(elev, valid, width, height, cellWidths, cellHeights, lights, exaggeration, azimuthOffsets, lowRelief) {
    var out = new Float32Array(width * height);
    var zf = exaggeration > 0 ? exaggeration : 1;
    var gain = lowRelief >= 0 && lowRelief != DEFAULT_LOW_RELIEF ? lowRelief / DEFAULT_LOW_RELIEF - 1 : 0;
    var reliefSlope2 = gain ? Math.pow(getLowReliefSlope(gain), 2) : 0;
    var flat = 0;
    var prepared = lights.map(function(light) {
      var zenith = (90 - light.altitude) * Math.PI / 180;
      // mathematical angle of the direction the light comes from
      var az = (360 - light.azimuth + 90) * Math.PI / 180;
      var fade = getLightFade(light.weight);
      flat += fadeLight(light.weight * Math.cos(zenith), fade);
      return {
        cosZ: Math.cos(zenith) * light.weight,
        sinZ: Math.sin(zenith) * light.weight,
        cosAz: Math.cos(az),
        sinAz: Math.sin(az),
        fade: fade
      };
    });
    var n = prepared.length;
    var y, x, i, ym, yp, xm, xp, c, a, b, cc, d, f, g, h, k;
    var dzdx, dzdy, slope2, cosSlope, sinSlope, aspectCos, aspectSin, mag, sum, p, j;
    var cd, sd, rc, gf;
    for (y = 0; y < height; y++) {
      ym = (y > 0 ? y - 1 : 0) * width;
      yp = (y < height - 1 ? y + 1 : y) * width;
      var row = y * width;
      var sx = 8 * cellWidths[y] / zf;
      var sy = 8 * cellHeights[y] / zf;
      for (x = 0; x < width; x++) {
        i = row + x;
        if (valid && !valid[i]) continue;
        xm = x > 0 ? x - 1 : 0;
        xp = x < width - 1 ? x + 1 : x;
        c = elev[i];
        a = neighbor(ym + xm);
        b = neighbor(ym + x);
        cc = neighbor(ym + xp);
        d = neighbor(row + xm);
        f = neighbor(row + xp);
        g = neighbor(yp + xm);
        h = neighbor(yp + x);
        k = neighbor(yp + xp);
        // Horn's method; y increases downward (south) in the grid
        dzdx = ((cc + 2 * f + k) - (a + 2 * d + g)) / sx;
        dzdy = ((g + 2 * h + k) - (a + 2 * b + cc)) / sy;
        slope2 = dzdx * dzdx + dzdy * dzdy;
        if (gain) {
          gf = 1 + gain / (1 + slope2 / reliefSlope2);
          dzdx *= gf;
          dzdy *= gf;
          slope2 *= gf * gf;
        }
        cosSlope = 1 / Math.sqrt(1 + slope2);
        sinSlope = Math.sqrt(slope2) * cosSlope;
        mag = Math.sqrt(slope2);
        // aspect = atan2(dzdy, -dzdx), used through its cosine and sine
        aspectCos = mag > 0 ? -dzdx / mag : 0;
        aspectSin = mag > 0 ? dzdy / mag : 0;
        sum = 0;
        if (azimuthOffsets) {
          // a clockwise rotation lowers the mathematical angle of each light
          cd = Math.cos(azimuthOffsets[i]);
          sd = Math.sin(azimuthOffsets[i]);
          rc = aspectCos * cd - aspectSin * sd;
          aspectSin = aspectSin * cd + aspectCos * sd;
          aspectCos = rc;
        }
        for (j = 0; j < n; j++) {
          p = prepared[j];
          // cos(az - aspect) = cos(az)cos(aspect) + sin(az)sin(aspect)
          var v = p.cosZ * cosSlope + p.sinZ * sinSlope * (p.cosAz * aspectCos + p.sinAz * aspectSin);
          // fadeLight()
          if (v >= p.fade) sum += v;
          else if (v > -p.fade) sum += (v + p.fade) * (v + p.fade) / (4 * p.fade);
        }
        out[i] = flat > 0 ? sum / flat : 0;
      }
    }
    return out;

    function neighbor(id) {
      return valid && !valid[id] ? c : elev[id];
    }
  }

  // low-relief= scales the gradient of computeHillshade() by 1 + @gain /
  // (1 + g^2 / s^2), where @gain is low-relief / DEFAULT_LOW_RELIEF - 1, g the
  // gradient at the exaggeration of shading and s this, so gentle slopes are
  // scaled by about 1 + @gain (0 to 2) and steep ones keep their shading.
  // Low-relief terrain is mostly gentle and mountains mostly steep, so it sets
  // how much lowland detail shows beside mountains. A curve of the tones
  // instead (scaling faint tones) lifted the sunny side of smooth forms into a
  // bright, flat disk, since faint tones are also those of steep slopes facing
  // across the light. Steepening, a wider transition than 10 degrees steepened
  // mountains too; flattening, a narrower one barely weakened low relief, which
  // has little shading to take away.
  function getLowReliefSlope(gain) {
    return Math.tan((gain > 0 ? 10 : 30) * Math.PI / 180);
  }

  function getDefaultMaxOpacity(style) {
    return style == 'opaque' ? 1 : DEFAULT_MAX_OPACITY;
  }

  function getDefaultHighlightRatio() {
    return DEFAULT_HIGHLIGHT_RATIO;
  }

  // Opacity of the darkest shadows, as getHillshadeTones() uses it
  function getToneMaxOpacity(style, opts) {
    var o = opts || {};
    if (style == 'opaque') return 1;
    return o.maxOpacity >= 0 ? Math.min(1, o.maxOpacity) : getDefaultMaxOpacity(style);
  }

  // Opacity of the brightest highlights, as getHillshadeTones() uses it
  function getToneMaxHighlight(style, opts) {
    var o = opts || {};
    var ratio = style == 'opaque' ? 1 : o.highlightRatio >= 0 ? o.highlightRatio : getDefaultHighlightRatio();
    return Math.min(1, getToneMaxOpacity(style, o) * ratio) * (o.highlightScale >= 0 ? o.highlightScale : 1);
  }

  // After smoothing: resets pixels that were at @min before smoothing (smoothing
  // spreads land into them, which would shade a flat sea). Other pixels may
  // sink at most halfway to @min, so the coastline stays put: FPS can carry a
  // coastal slope down past sea level, and clamping those pixels to @min made
  // the sea spread over low-lying land.
  // @before elevations before smoothing, after raiseLowElevations()
  function restoreLowElevations(elev, before, valid, min) {
    var b;
    for (var i = 0; i < elev.length; i++) {
      if (valid && !valid[i]) continue;
      b = before[i];
      elev[i] = b <= min ? min : Math.max(elev[i], min + (b - min) / 2);
    }
  }

  // Local adjustment of the light direction, after the Swiss manual technique:
  // the light turns toward the perpendicular of the dominant landform
  // orientation, so that ridges and valleys of any orientation get one lit
  // and one shaded side. A fixed light leaves features parallel to it flat.
  //
  // The dominant orientation is the main axis of the structure tensor (the
  // averaged outer product of the gradient), which treats the opposite-facing
  // flanks of a ridge as the same axis. Adjustment is scaled by the tensor's
  // coherence, so it fades out where there is no consistent orientation.
  //
  // @azimuth main light azimuth, in degrees
  // @maxAdjust largest rotation, in degrees (up to 60)
  // @sigma scale of the landforms that set the orientation, in pixels
  // Returns a Float32Array of clockwise rotations, in radians
  function computeLightAdjustment(elev, valid, width, height, azimuth, maxAdjust, sigma) {
    var n = width * height;
    var weights = valid ? toWeights(valid) : null;
    var jxx = new Float32Array(n), jxy = new Float32Array(n), jyy = new Float32Array(n);
    var out = new Float32Array(n);
    var max = Math.min(60, Math.max(0, maxAdjust));
    var x, y, i, gx, gy, a, b, c, axis, delta, mag, coherence, f;
    for (y = 0; y < height; y++) {
      for (x = 0; x < width; x++) {
        i = y * width + x;
        if (valid && !valid[i]) continue;
        // central differences, in pixel units (only the direction matters);
        // gy points north
        gx = elevAt(elev, valid, width, height, x + 1, y, elev[i]) - elevAt(elev, valid, width, height, x - 1, y, elev[i]);
        gy = elevAt(elev, valid, width, height, x, y - 1, elev[i]) - elevAt(elev, valid, width, height, x, y + 1, elev[i]);
        jxx[i] = gx * gx;
        jxy[i] = gx * gy;
        jyy[i] = gy * gy;
      }
    }
    blurFloatChannel(jxx, weights, width, height, sigma);
    blurFloatChannel(jxy, weights, width, height, sigma);
    blurFloatChannel(jyy, weights, width, height, sigma);
    for (i = 0; i < n; i++) {
      if (valid && !valid[i]) continue;
      a = jxx[i];
      b = jxy[i];
      c = jyy[i];
      if (!(a + c > 0)) continue;
      mag = Math.sqrt((a - c) * (a - c) + 4 * b * b);
      coherence = mag / (a + c);
      // compass azimuth of the dominant gradient axis
      axis = 90 - 0.5 * Math.atan2(2 * b, a - c) * 180 / Math.PI;
      delta = ((axis - azimuth) % 180 + 270) % 180 - 90; // -90 to 90
      // Full adjustment up to @max, falling to 0 at 90 degrees, where the two
      // possible directions of rotation meet (otherwise the light would flip
      // between them)
      f = Math.min(Math.abs(delta), max * (90 - Math.abs(delta)) / (90 - max));
      out[i] = (delta < 0 ? -f : f) * coherence * Math.PI / 180;
    }
    return out;
  }

  function elevAt(elev, valid, width, height, x, y, fallback) {
    var i;
    if (x < 0 || y < 0 || x >= width || y >= height) return fallback;
    i = y * width + x;
    return valid && !valid[i] ? fallback : elev[i];
  }

  // Distances computeSkyView() samples along each direction, out to @radius
  // pixels: every pixel nearby, then increasingly sparse
  function getHorizonSteps(radius) {
    var steps = [];
    var k = 1;
    while (k <= radius) {
      steps.push(k);
      k = k < 4 ? k + 1 : Math.ceil(k * 1.4);
    }
    return steps;
  }

  // The share of the light from the sky (flat open ground gets 1 - SKY_SHARE
  // from the lights, SKY_SHARE from the sky)
  var SKY_SHARE = 0.45;
  var SKY_DIRECTIONS = 16;
  // The sky is brighter toward the light: 1 + SKY_TILT at its azimuth, 1 -
  // SKY_TILT opposite
  var SKY_TILT = 0.6;
  // The light of combineAmbientLight() that gets the full highlight
  // (AMBIENT_TOP_L): about that of the brightest open slope under the former
  // default lights at DEFAULT_ALTITUDE. It is fixed, so that the tone curve is
  // the same under any lighting= and altitude=, and the sun's light follows
  // the altitude with shadeScale (see combineAmbientLight()). (Fitted to the brightest slope, it was
  // gentle and gray where one is lit much better than flat ground, as under a
  // low light or lighting=hard, and harsh where none is, as under a high light.)
  var AMBIENT_MAX_LIGHT = 1.25;
  // Shading's lightness, as OKLab lightness of sRGB grays: from no light,
  // through flat ground, to AMBIENT_MAX_LIGHT, which gets the full highlight, as
  // in getHillshadeTones(); and the lightness of the darkest and lightest tones
  // of getHillshadeTones()' opaque ramp, which the tones are measured against
  var AMBIENT_DARK_L = getGrayLightness(74);
  var AMBIENT_FLAT_L = getGrayLightness(215);
  var TONE_DARK_L = getGrayLightness(104);
  var TONE_LIGHT_L = 1;
  var AMBIENT_TOP_L = TONE_LIGHT_L;

  // Light from the sky: the cosine-weighted share of the sky a pixel sees above
  // the horizon, in SKY_DIRECTIONS directions out to @radius pixels. Sky below
  // the horizontal counts, down to the pixel's own plane: flat ground and open
  // planar slopes are 1 under an even sky, and valleys and hollows less.
  // @cellWidths, @cellHeights per-row ground size of a pixel, in elevation units
  // Returns {sky, skyEast, skyNorth}: the light of an even sky, and the light
  //   added per unit of tilt of the sky's brightness toward the east and the
  //   north (see SKY_TILT), which are 0 on flat open ground. They don't depend
  //   on the light, which combineAmbientLight() applies.
  // The horizons are searched one direction and distance at a time, over a band
  // of rows: reading the grid at a fixed offset, rather than in 16 directions
  // from each pixel, took about two thirds of the time.
  function computeSkyView(elev, valid, width, height, cellWidths, cellHeights, exaggeration, radius) {
    var sky = new Float32Array(width * height);
    var skyEast = new Float32Array(width * height);
    var skyNorth = new Float32Array(width * height);
    var zf = exaggeration > 0 ? exaggeration : 1;
    var steps = getHorizonSteps(radius);
    var dirs = getSkyDirections();
    var samples = getSkySamples(dirs, steps);
    var bandRows = Math.min(height, SKY_BAND_ROWS);
    var size = bandRows * width;
    var nx = new Float64Array(size), ny = new Float64Array(size), nz = new Float64Array(size);
    var maxTan = new Float64Array(size);
    var sum = new Float64Array(size), east = new Float64Array(size), north = new Float64Array(size);
    // pixels whose horizon search hasn't reached an invalid pixel
    var open = valid && hasInvalidPixel(valid) ? new Uint8Array(size) : null;
    var y0, y1, n, d, s, j, dir, dn, slice, i0;
    for (y0 = 0; y0 < height; y0 += bandRows) {
      y1 = Math.min(height, y0 + bandRows);
      n = (y1 - y0) * width;
      i0 = y0 * width;
      getSkyNormals(elev, valid, width, height, cellWidths, cellHeights, zf, y0, y1, nx, ny, nz);
      sum.fill(0);
      east.fill(0);
      north.fill(0);
      for (d = 0; d < dirs.length; d++) {
        dir = dirs[d];
        for (j = 0; j < n; j++) {
          // the plane of the pixel, until the horizon rises above it
          maxTan[j] = -(nx[j] * dir.x + ny[j] * dir.y) / nz[j];
          if (open) open[j] = valid[i0 + j];
        }
        for (s = 0; s < steps.length; s++) {
          if (open) {
            searchValidHorizonStep(elev, valid, width, height, cellWidths, cellHeights, zf,
              samples[d][s], dir, y0, y1, maxTan, open);
          } else {
            searchHorizonStep(elev, width, height, cellWidths, cellHeights, zf,
              samples[d][s], dir, y0, y1, maxTan);
          }
        }
        for (j = 0; j < n; j++) {
          if (valid && !valid[i0 + j]) continue;
          dn = nx[j] * dir.x + ny[j] * dir.y;
          slice = getSkySliceAtTangent(dn, nz[j], maxTan[j]);
          sum[j] += slice;
          east[j] += dir.x * slice;
          north[j] += dir.y * slice;
        }
      }
      for (j = 0; j < n; j++) {
        if (valid && !valid[i0 + j]) continue;
        sky[i0 + j] = sum[j] * 2 / dirs.length;
        skyEast[i0 + j] = east[j] * 2 / dirs.length;
        skyNorth[i0 + j] = north[j] * 2 / dirs.length;
      }
    }
    return {sky: sky, skyEast: skyEast, skyNorth: skyNorth};
  }

  // Raises @maxTan (indexed from row @y0) to the elevation angle of horizon
  // sample @p of each pixel of rows @y0 to @y1. Samples move outward, so a pixel
  // whose sample is outside the grid has no more samples inside it.
  function searchHorizonStep(elev, width, height, cellWidths, cellHeights, zf, p, dir, y0, y1, maxTan) {
    var fx = p.fx, fy = p.fy, dx = p.dx, dyw = p.dy * width, offset = p.y0 * width + p.x0;
    var xa = Math.max(0, -p.x0), xb = Math.min(width, width - p.x0 - p.dx);
    var y, x, i, j, a, b, z, t, unit;
    for (y = y0; y < y1; y++) {
      if (y + p.y0 < 0 || y + p.y0 + p.dy >= height) continue;
      unit = getHorizonSampleDistance(p, dir, cellWidths[y], cellHeights[y], zf);
      for (x = xa, i = y * width + xa, j = i - y0 * width; x < xb; x++, i++, j++) {
        a = i + offset;
        b = a + dyw;
        z = (elev[a] * (1 - fx) + elev[a + dx] * fx) * (1 - fy) +
          (elev[b] * (1 - fx) + elev[b + dx] * fx) * fy;
        t = (z - elev[i]) / unit;
        if (t > maxTan[j]) maxTan[j] = t;
      }
    }
  }

  // searchHorizonStep() on a grid with invalid pixels, where a pixel's search
  // ends at the first sample that reads one. In one function with
  // searchHorizonStep(), the checks took a third of its time without them.
  // @open pixels whose search hasn't ended
  function searchValidHorizonStep(elev, valid, width, height, cellWidths, cellHeights, zf, p, dir, y0, y1, maxTan, open) {
    var fx = p.fx, fy = p.fy, dx = p.dx, dyw = p.dy * width, offset = p.y0 * width + p.x0;
    var xa = Math.max(0, -p.x0), xb = Math.min(width, width - p.x0 - p.dx);
    var y, x, i, j, a, b, z, t, unit;
    for (y = y0; y < y1; y++) {
      if (y + p.y0 < 0 || y + p.y0 + p.dy >= height) continue;
      unit = getHorizonSampleDistance(p, dir, cellWidths[y], cellHeights[y], zf);
      for (x = xa, i = y * width + xa, j = i - y0 * width; x < xb; x++, i++, j++) {
        if (!open[j]) continue;
        a = i + offset;
        b = a + dyw;
        if (!(valid[a] && valid[a + dx] && valid[b] && valid[b + dx])) {
          open[j] = 0;
          continue;
        }
        z = (elev[a] * (1 - fx) + elev[a + dx] * fx) * (1 - fy) +
          (elev[b] * (1 - fx) + elev[b + dx] * fx) * fy;
        t = (z - elev[i]) / unit;
        if (t > maxTan[j]) maxTan[j] = t;
      }
    }
  }

  // The ground distance of a horizon sample, over the exaggeration
  function getHorizonSampleDistance(p, dir, cw, ch, zf) {
    return p.k * (Math.sqrt(dir.x * dir.x * cw * cw + dir.y * dir.y * ch * ch) / zf);
  }

  function hasInvalidPixel(valid) {
    for (var i = 0; i < valid.length; i++) {
      if (!valid[i]) return true;
    }
    return false;
  }

  // Rows per band of computeSkyView(); larger bands were no faster
  var SKY_BAND_ROWS = 32;

  // Unit normals of rows @y0 to @y1 (x east, y north, z up), as in
  // computeHillshade(), written to @nx, @ny, @nz from index 0
  function getSkyNormals(elev, valid, width, height, cellWidths, cellHeights, zf, y0, y1, nx, ny, nz) {
    var x, y, i, j, ym, yp, xm, xp, row, sx, sy, z0, dzdx, dzdy, len;
    for (y = y0, j = 0; y < y1; y++) {
      ym = (y > 0 ? y - 1 : 0) * width;
      yp = (y < height - 1 ? y + 1 : y) * width;
      row = y * width;
      sx = 8 * cellWidths[y] / zf;
      sy = 8 * cellHeights[y] / zf;
      for (x = 0; x < width; x++, j++) {
        i = row + x;
        if (valid && !valid[i]) continue;
        xm = x > 0 ? x - 1 : 0;
        xp = x < width - 1 ? x + 1 : x;
        z0 = elev[i];
        dzdx = ((neighbor(ym + xp) + 2 * neighbor(row + xp) + neighbor(yp + xp)) -
          (neighbor(ym + xm) + 2 * neighbor(row + xm) + neighbor(yp + xm))) / sx;
        dzdy = ((neighbor(yp + xm) + 2 * neighbor(yp + x) + neighbor(yp + xp)) -
          (neighbor(ym + xm) + 2 * neighbor(ym + x) + neighbor(ym + xp))) / sy;
        len = Math.sqrt(dzdx * dzdx + dzdy * dzdy + 1);
        nx[j] = -dzdx / len;
        ny[j] = dzdy / len;
        nz[j] = 1 / len;
      }
    }

    function neighbor(id) {
      return valid && !valid[id] ? z0 : elev[id];
    }
  }

  // Compass directions of computeSkyView(), as unit vectors (x east, y north)
  function getSkyDirections() {
    var dirs = [], a;
    for (var d = 0; d < SKY_DIRECTIONS; d++) {
      a = 360 * d / SKY_DIRECTIONS;
      dirs.push({
        x: Math.sin(a * Math.PI / 180),
        y: Math.cos(a * Math.PI / 180)
      });
    }
    return dirs;
  }

  // The light a surface gets from a slice of the sky above the elevation angle
  // whose tangent is @tan, in one direction: the integral of the cosine of the
  // angle to the normal over the slice. @dn is the normal's component in that
  // direction, @nz its vertical component. Flat ground under an open sky gets
  // 1/2.
  function getSkySliceAtTangent(dn, nz, tan) {
    var c2 = 1 / (1 + tan * tan); // cos^2
    return dn * ((Math.PI / 2 - Math.atan(tan)) / 2 - tan * c2 / 2) + nz * c2 / 2;
  }

  // The samples of computeSkyView()'s horizon search, for each direction and
  // distance: the pixel offset of the upper left of the four pixels the
  // elevation is interpolated from (x0, y0; y down), the offsets of the other
  // column and row (dx, dy: 0 where the sample falls on a pixel), the bilinear
  // weights (fx, fy) and the distance in steps (k). Whole-pixel offsets of a
  // pixel are the same for every pixel.
  function getSkySamples(dirs, steps) {
    return dirs.map(function(dir) {
      return steps.map(function(k) {
        var x = dir.x * k, y = -dir.y * k;
        var x0 = Math.floor(x + 1e-9), y0 = Math.floor(y + 1e-9);
        var fx = Math.max(0, x - x0), fy = Math.max(0, y - y0);
        if (fx < 1e-9) fx = 0;
        if (fy < 1e-9) fy = 0;
        return {x0: x0, y0: y0, dx: fx > 0 ? 1 : 0, dy: fy > 0 ? 1 : 0, fx: fx, fy: fy, k: k};
      });
    });
  }

  // The light of shading, as a share of the light on flat open ground, from the
  // shade of computeHillshade() and the sky of computeSkyView(), both at the
  // exaggeration of shading. The light of an even sky is the share of it a
  // pixel sees raised to the power of twice the high-relief= setting @ambient:
  // none is lost at 0, the share seen at 0.5, and its square at 1. Only pixels
  // that don't see the whole sky change, so canyons and valleys darken and open
  // terrain keeps its light (a larger sky share at higher settings darkened
  // canyons too, but dimmed the highlights of open slopes as much). Scaling the
  // sky that isn't seen by twice the setting instead took all of the sky's
  // light from deep valleys at 1, which left only the light of the sun there.
  // Cast shadows (@shadow) block @strength of the sun's light and of the sky's
  // tilt toward it, since the terrain that casts them hides the sky near the
  // sun too. Slopes facing away from the sun have little of either to lose, and
  // terrain in shadow keeps the light of the sky, which @ambient lowers in
  // valleys. Blocking only the sun's light left the terrain in shadow lit from
  // the side of the sun, so it didn't read as shadow. Only a positive tilt is
  // blocked: the negative tilt of a slope facing away from the sun is light it
  // doesn't get, and scaling it down made those slopes lighter in shadow.
  // Pixels outside @mask see the whole sky, as flat open ground does, and so do
  // all pixels if @sky is null; in shadow they lose @strength of the sun's
  // light. Written to @shade.
  // @sky {sky, skyEast, skyNorth} from computeSkyView(), or null
  // @azimuth the direction the sky is brightest toward
  // @shadow optional, from computeCastShadows()
  // @sunScale optional factor of the sun's light alone (see
  //   getOpaqueShadeScale()): the sky is as bright under any altitude=. Scaling
  //   the sky's light too dimmed everything under a low light, the slopes
  //   facing it included (the brightest highlight on the Tetons, 3DEP 1 m, was
  //   #dadada at 20 degrees, against #f8f8f8 at 45).
  function combineAmbientLight(shade, sky, mask, ambient, azimuth, shadow, strength, sunScale) {
    var power = 2 * (ambient > 0 ? Math.min(1, ambient) : 0);
    var tiltEast = SKY_TILT * Math.sin(azimuth * Math.PI / 180);
    var tiltNorth = SKY_TILT * Math.cos(azimuth * Math.PI / 180);
    var sun = (1 - SKY_SHARE) * (sunScale > 0 ? sunScale : 1);
    var open, east, north, lit, tilt;
    if (sky) {
      open = sky.sky;
      east = sky.skyEast;
      north = sky.skyNorth;
    }
    for (var i = 0; i < shade.length; i++) {
      lit = shadow && shadow[i] > 0 ? 1 - strength * shadow[i] : 1;
      if (mask && !mask[i] || !sky) {
        shade[i] = sun * shade[i] * lit + SKY_SHARE;
        continue;
      }
      tilt = tiltEast * east[i] + tiltNorth * north[i];
      if (tilt > 0) tilt *= lit;
      shade[i] = sun * shade[i] * lit + SKY_SHARE * Math.max(0, Math.pow(Math.min(1, open[i]), power) + tilt);
    }
    return shade;
  }

  // Where highlights start to roll off, as a share of the full highlight. 0.7
  // and 0.5 were also tried: lower dulls sunny slopes more.
  var AMBIENT_HIGHLIGHT_KNEE = 0.6;
  // Where shadows start to roll off, as a share of full shadow
  var AMBIENT_SHADOW_KNEE = 0.6;

  // Signed tones of shading (see getHillshadeTones()): lightness is a power of
  // the light of combineAmbientLight(), from AMBIENT_DARK_L with no light through
  // AMBIENT_FLAT_L on flat ground to AMBIENT_TOP_L at AMBIENT_MAX_LIGHT.
  // Unlike the tone curve of getHillshadeTones(), which follows a slope's angle
  // to the light, this keeps darkening as light is lost, so shaded slopes that
  // see the sky stay lighter than the valleys below them. Highlights above
  // AMBIENT_HIGHLIGHT_KNEE approach the full highlight exponentially rather than
  // being clipped, which flattened bright sunny slopes into white patches (42%
  // of the lit pixels of Mount Hood). Shadows below AMBIENT_SHADOW_KNEE approach
  // full shadow the same way, short of it at no light: clipped, deep valleys
  // and terrain in cast shadows became flat patches of the shadow color.
  // low-relief= acts on the slopes instead (see getLowReliefSlope()).
  // @opts.maxOpacity, @opts.highlightRatio, @opts.highlightScale as in
  //   getHillshadeTones(); @opts.shadeScale is applied to the sun's light by
  //   combineAmbientLight()
  function getAmbientTones(light, valid, style, opts) {
    var o = opts || {};
    var tones = new Float32Array(light.length);
    var maxOpacity = getToneMaxOpacity(style, o);
    var maxHighlight = getToneMaxHighlight(style, o);
    var knee = maxHighlight * AMBIENT_HIGHLIGHT_KNEE;
    var span = maxHighlight - knee;
    var darkSpan = 1 - AMBIENT_SHADOW_KNEE;
    var power = Math.log((AMBIENT_TOP_L - AMBIENT_DARK_L) / (AMBIENT_FLAT_L - AMBIENT_DARK_L)) /
      Math.log(AMBIENT_MAX_LIGHT);
    var i, l, t;
    for (i = 0; i < light.length; i++) {
      if (valid && !valid[i]) continue;
      l = AMBIENT_DARK_L + (AMBIENT_FLAT_L - AMBIENT_DARK_L) * Math.pow(Math.max(0, light[i]), power);
      if (l < AMBIENT_FLAT_L) {
        t = (AMBIENT_FLAT_L - l) / (AMBIENT_FLAT_L - TONE_DARK_L);
        if (t > AMBIENT_SHADOW_KNEE) {
          t = AMBIENT_SHADOW_KNEE + darkSpan * (1 - Math.exp((AMBIENT_SHADOW_KNEE - t) / darkSpan));
        }
        t = -t * maxOpacity;
      } else {
        t = (l - AMBIENT_FLAT_L) / (TONE_LIGHT_L - AMBIENT_FLAT_L) * maxHighlight;
        if (t > knee) t = span > 0 ? knee + span * (1 - Math.exp((knee - t) / span)) : knee;
      }
      tones[i] = t;
    }
    return tones;
  }

  // OKLab lightness of an sRGB gray (0-255)
  function getGrayLightness(gray) {
    var c = gray / 255;
    return Math.cbrt(c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  }

  // Aerial perspective, as in Swiss manual relief shading: contrast falls with
  // elevation, so lowland texture recedes and mountains stand out.
  // @strength 0-1; at 1 the lowest terrain gets no shading at all
  // Elevations are normalized between the 2nd and 98th percentiles.
  // @range optional [low, high] elevations from getAerialRange(), for applying
  //   this to part of a grid
  function applyAerialPerspective(shade, elev, valid, strength, range) {
    range = range || getAerialRange(elev, valid);
    var span = range[1] - range[0];
    var i, t;
    if (!(span > 0)) return shade;
    for (i = 0; i < shade.length; i++) {
      if (valid && !valid[i]) continue;
      t = Math.max(0, Math.min(1, (elev[i] - range[0]) / span));
      shade[i] = 1 + (shade[i] - 1) * (1 - strength * (1 - t));
    }
    return shade;
  }

  // The elevations that applyAerialPerspective() normalizes between
  function getAerialRange(elev, valid) {
    return getElevationPercentiles(elev, valid, 0.02, 0.98);
  }

  // Texture shading (Leland Brown 2010): a fractional Laplacian of the
  // elevations, positive on ridges and negative in drainages at every scale.
  // Brown filters in the frequency domain (spectrum times |k|^alpha); this
  // approximates it as a sum of differences of Gaussians, using
  // |k|^a = C * integral (1 - exp(-t k^2)) t^(-1-a/2) dt, sampled at
  // half-octave scales up to @maxSigma pixels (see getTextureMaxScale()).
  // Brown's unbounded scales make plains ringed by mountains read as giant
  // drainages.
  // Elevation differences are divided by the pixel size, like a slope, so the
  // result does not depend on the extent or (with automatic exaggeration) the
  // zoom level.
  // The wider blurs are made on copies of the grid reduced by a power of two
  // (see getTextureScaleGroups()), whose blocks are aligned with the whole grid,
  // so that a tile of it gets the same result. That took a third less time,
  // and changed the field by under 2% of its 98th percentile.
  // @cellSizes ground size of a pixel in each row
  // @origin optional {x, y}: the position of this grid in the whole grid, if
  //   it is a tile
  function computeTextureShading(elev, valid, width, height, cellSizes, exaggeration, alpha, maxSigma, origin) {
    var out = new Float32Array(width * height);
    // with no invalid pixels, the weighted blur took twice as long, for the same
    // result
    var weights = valid && hasInvalidPixel(valid) ? toWeights(valid) : null;
    var grid = {elev: elev, weights: weights, width: width, height: height, cellSizes: cellSizes,
      x0: origin ? origin.x : 0, y0: origin ? origin.y : 0};
    getTextureScaleGroups(maxSigma).forEach(function(group) {
      var scales = group.sigmas.map(function(sigma) {
        return {sigma: sigma, weight: Math.pow(sigma, -alpha) * TEXTURE_SCALE * exaggeration};
      });
      if (group.factor == 1) {
        addTextureScales(out, grid, scales);
      } else {
        addReducedTextureScales(out, grid, scales, group.factor);
      }
    });
    return out;
  }

  // Adds the differences of Gaussians at @scales [{sigma, weight}] to @out
  function addTextureScales(out, grid, scales) {
    var elev = grid.elev, width = grid.width, height = grid.height;
    var blurred = new Float32Array(width * height);
    var x, y, i, k;
    scales.forEach(function(scale) {
      blurred.set(elev);
      blurFloatChannel(blurred, grid.weights, width, height, scale.sigma);
      for (y = 0, i = 0; y < height; y++) {
        k = scale.weight / grid.cellSizes[y];
        for (x = 0; x < width; x++, i++) {
          out[i] += (elev[i] - blurred[i]) * k;
        }
      }
    });
  }

  // addTextureScales(), with the blurs made on a copy of the grid reduced by
  // @factor, and summed there, then interpolated to the full grid
  function addReducedTextureScales(out, grid, scales, factor) {
    var reduced = reduceTextureGrid(grid, factor);
    var n = reduced.width * reduced.height;
    var sum = new Float32Array(n), blurred = new Float32Array(n);
    var total = 0;
    scales.forEach(function(scale) {
      blurred.set(reduced.elev);
      blurFloatChannel(blurred, reduced.weights, reduced.width, reduced.height,
        getReducedTextureSigma(scale.sigma, factor));
      for (var j = 0; j < n; j++) sum[j] += blurred[j] * scale.weight;
      total += scale.weight;
    });
    addInterpolatedTexture(out, grid, sum, total, reduced);
  }

  // Averages blocks of @factor x @factor pixels, aligned with the whole grid
  // Returns {elev, weights, width, height, bx0, by0}: weights is the share of
  //   each block's pixels that are valid (null if all are); bx0, by0 the
  //   index of the first block in the whole grid
  function reduceTextureGrid(grid, factor) {
    var bx0 = Math.floor(grid.x0 / factor), by0 = Math.floor(grid.y0 / factor);
    var rw = Math.floor((grid.x0 + grid.width - 1) / factor) - bx0 + 1;
    var rh = Math.floor((grid.y0 + grid.height - 1) / factor) - by0 + 1;
    var sums = new Float64Array(rw * rh), counts = new Float64Array(rw * rh);
    var valids = grid.weights ? new Float64Array(rw * rh) : null;
    var elev = new Float32Array(rw * rh);
    var weights = valids ? new Float32Array(rw * rh) : null;
    var x, y, i, j, row, w;
    for (y = 0, i = 0; y < grid.height; y++) {
      row = (Math.floor((y + grid.y0) / factor) - by0) * rw - bx0;
      for (x = 0; x < grid.width; x++, i++) {
        j = row + Math.floor((x + grid.x0) / factor);
        w = valids ? grid.weights[i] : 1;
        sums[j] += grid.elev[i] * w;
        if (valids) valids[j] += w;
        counts[j]++;
      }
    }
    for (j = 0; j < elev.length; j++) {
      w = valids ? valids[j] : counts[j];
      elev[j] = w > 0 ? sums[j] / w : 0;
      if (weights) weights[j] = valids[j] / counts[j];
    }
    return {elev: elev, weights: weights, width: rw, height: rh, bx0: bx0, by0: by0, factor: factor};
  }

  // Adds (@total * elevation - @sum) / pixel size to @out, with @sum
  // interpolated bilinearly from the centers of the blocks of @reduced
  function addInterpolatedTexture(out, grid, sum, total, reduced) {
    var f = reduced.factor, rw = reduced.width, rh = reduced.height;
    var offset = (f - 1) / 2;
    var x, y, i, k, fx, fy, xa, xb, ya, yb, tx, ty, v;
    for (y = 0, i = 0; y < grid.height; y++) {
      fy = (y + grid.y0 - offset) / f - reduced.by0;
      ya = Math.floor(fy);
      ty = fy - ya;
      yb = Math.min(rh - 1, Math.max(0, ya + 1)) * rw;
      ya = Math.min(rh - 1, Math.max(0, ya)) * rw;
      k = 1 / grid.cellSizes[y];
      for (x = 0; x < grid.width; x++, i++) {
        fx = (x + grid.x0 - offset) / f - reduced.bx0;
        xa = Math.floor(fx);
        tx = fx - xa;
        xb = Math.min(rw - 1, Math.max(0, xa + 1));
        xa = Math.min(rw - 1, Math.max(0, xa));
        v = (sum[ya + xa] * (1 - tx) + sum[ya + xb] * tx) * (1 - ty) +
          (sum[yb + xa] * (1 - tx) + sum[yb + xb] * tx) * ty;
        out[i] += (total * grid.elev[i] - v) * k;
      }
    }
  }

  // The blur on a grid reduced by @factor that, after the averaging of its
  // blocks, comes to a blur of @sigma pixels of the full grid
  function getReducedTextureSigma(sigma, factor) {
    return Math.sqrt(sigma * sigma - (factor * factor - 1) / 12) / factor;
  }

  // The scales of computeTextureShading(), grouped by the reduction of the grid
  // they are blurred on: the largest power of two that leaves a blur of at
  // least TEXTURE_MIN_REDUCED_SIGMA pixels
  // Returns [{factor, sigmas}]
  function getTextureScaleGroups(maxSigma) {
    var groups = [], group = null, factor;
    for (var sigma = TEXTURE_MIN_SCALE; sigma <= maxSigma; sigma *= Math.SQRT2) {
      factor = 1;
      while (sigma / (factor * 2) >= TEXTURE_MIN_REDUCED_SIGMA) factor *= 2;
      if (!group || group.factor != factor) {
        groups.push(group = {factor: factor, sigmas: []});
      }
      group.sigmas.push(sigma);
    }
    return groups;
  }

  // Smaller reduced blurs strayed further from the full blurs (up to 5% of the
  // 98th percentile of the field at 2, 1.6% at 4)
  var TEXTURE_MIN_REDUCED_SIGMA = 4;

  var TEXTURE_MIN_SCALE = 0.7;
  // brings typical relief (France at zoom 7) to about 1 at the 98th percentile
  var TEXTURE_SCALE = 0.125;

  // Multiplies texture shading, in place, where the terrain is gentler than
  // mountains, which otherwise gets little texture at any texture= (4% median
  // opacity on a rolling plain at texture=1, against 40-50% in mountains).
  // Mountains get 1. The multiplier comes from the average gradient around each
  // pixel: one multiplier for the whole DEM, from its median gradient, made the
  // drainages of the mountains of a mixed DEM uniformly dark.
  // @valid pixels whose gradients count (a flattened sea doesn't)
  // @gainSlope from getTextureGainSlope()
  // @maxSigma the largest scale of computeTextureShading()
  function applyTextureGain(texture, elev, valid, width, height, cellWidths, cellHeights, gainSlope, maxSigma) {
    var slopes = getAverageGradients(elev, valid, width, height, cellWidths, cellHeights,
      maxSigma * TEXTURE_GAIN_RADIUS);
    var g;
    for (var i = 0; i < texture.length; i++) {
      g = slopes[i] > 0 ? gainSlope / slopes[i] : TEXTURE_MAX_GAIN;
      texture[i] *= Math.max(1, Math.min(TEXTURE_MAX_GAIN, g));
    }
    return texture;
  }

  // Gradients (rise over run), averaged in a blur of @sigma pixels
  // @valid pixels whose gradients count
  function getAverageGradients(elev, valid, width, height, cellWidths, cellHeights, sigma) {
    var slopes = new Float32Array(width * height);
    var weights = valid && hasInvalidPixel(valid) ? toWeights(valid) : null;
    var x, y, i, xa, xb, ya, yb, dx, dy;
    for (y = 0, i = 0; y < height; y++) {
      for (x = 0; x < width; x++, i++) {
        if (valid && !valid[i]) continue;
        xa = x > 0 && (!valid || valid[i - 1]) ? i - 1 : i;
        xb = x < width - 1 && (!valid || valid[i + 1]) ? i + 1 : i;
        ya = y > 0 && (!valid || valid[i - width]) ? i - width : i;
        yb = y < height - 1 && (!valid || valid[i + width]) ? i + width : i;
        dx = xb > xa ? (elev[xb] - elev[xa]) / ((xb - xa) * cellWidths[y]) : 0;
        dy = yb > ya ? (elev[yb] - elev[ya]) / ((yb - ya) / width * cellHeights[y]) : 0;
        slopes[i] = Math.sqrt(dx * dx + dy * dy);
      }
    }
    return blurFloatChannel(slopes, weights, width, height, sigma);
  }
  var TEXTURE_MAX_GAIN = 8;
  // the radius of the average gradient, as a share of the largest scale of the
  // texture: wide enough that the gain varies smoothly across a valley
  var TEXTURE_GAIN_RADIUS = 0.5;

  // Removes bright lines one pixel wide from signed tones, in place: a
  // morphological opening with a 2x2 square (each pixel gets the brightest of
  // the darkest values of the four 2x2 squares that contain it). Crest pixels
  // otherwise come out brighter than both faces of a ridge, which reads as a
  // knife edge: the 3x3 gradient of computeHillshade() blends the faces into a
  // slope closer to the brightest one, and the sky's light lightens the
  // crest and darkens the pixels below it. Features two or more pixels wide and edges
  // between light and dark areas are unchanged, and no pixel gets brighter.
  // Invalid pixels and pixels outside the grid are ignored.
  function removeThinHighlights(tones, valid, width, height) {
    var n = width * height;
    var lows = new Float32Array(n);
    var x, y, i, v, m;
    for (y = 0; y < height; y++) {
      for (x = 0; x < width; x++) {
        i = y * width + x;
        m = Infinity;
        if (!valid || valid[i]) m = tones[i];
        if (x + 1 < width && (!valid || valid[i + 1]) && tones[i + 1] < m) m = tones[i + 1];
        if (y + 1 < height) {
          if ((!valid || valid[i + width]) && tones[i + width] < m) m = tones[i + width];
          if (x + 1 < width && (!valid || valid[i + width + 1]) && tones[i + width + 1] < m) m = tones[i + width + 1];
        }
        lows[i] = m;
      }
    }
    for (y = 0; y < height; y++) {
      for (x = 0; x < width; x++) {
        i = y * width + x;
        if (valid && !valid[i]) continue;
        m = lows[i];
        if (x > 0 && (v = lows[i - 1]) > m) m = v;
        if (y > 0) {
          if ((v = lows[i - width]) > m) m = v;
          if (x > 0 && (v = lows[i - width - 1]) > m) m = v;
        }
        tones[i] = m;
      }
    }
    return tones;
  }

  // Drainage shading lowers tones by TEXTURE_DEPTH * log(1 + TEXTURE_DRAINAGE_GAIN
  // * -texture) at full strength. It keeps growing with the depth of a
  // drainage: a curve that levels off (tanh) turned the lower parts of deep
  // valleys into bands of one dark tone. Compositing it as a shadow layer
  // flattened canyons to the shadow color.
  var TEXTURE_DEPTH = 0.75;
  // drainage shading that a curve leaves unchanged
  var TEXTURE_CURVE_REF = 0.3;

  // Darkens drainages and lightens ridges. Drainage shading of up to @strength
  // lowers each tone by the same amount, so the hillshade's form shows through
  // it, and can take tones below -1, past full shadow (see
  // writeHillshadeRgba()). Ridges get a highlight layer of up to
  // @highlightOpacity over the tones: over a highlight this is exact
  // compositing; over a shadow it cancels the shadow first.
  // @curve optional power applied to the drainage shading, relative to
  //   TEXTURE_CURVE_REF: below 1 eases the darkest drainages, such as the foot
  //   of valley walls, and strengthens faint ones
  // @scale optional multiplier of @texture (the exaggeration, for a field
  //   computed at exaggeration 1)
  function applyTextureTones(tones, texture, valid, strength, highlightOpacity, curve, scale) {
    var a, t, i, d, v;
    var eased = curve > 0 && curve != 1;
    var k = scale > 0 ? scale : 1;
    for (i = 0; i < tones.length; i++) {
      if (valid && !valid[i] || texture[i] === 0) continue;
      t = tones[i];
      v = texture[i] * k;
      if (v < 0) {
        d = Math.log1p(-2 * v);
        if (eased) d = TEXTURE_CURVE_REF * Math.pow(d / TEXTURE_CURVE_REF, curve);
        tones[i] = t - strength * TEXTURE_DEPTH * d;
      } else if (highlightOpacity > 0) {
        a = highlightOpacity * Math.tanh(v);
        tones[i] = t + a * (1 - Math.max(t, 0));
      }
    }
    return tones;
  }

  // Cast shadows of the light at @azimuth: the share of the sun's disc that the
  // terrain upwind hides from each pixel, 0-1. Shadows reach @lengthRatio times
  // the height of the terrain that casts them (at @exaggeration; Infinity for a
  // sun on the horizon), however far that is, so this needs the whole grid (it
  // can't run in tiles).
  // One sweep along the light's direction, a column (or row) at a time, carries
  // the surfaces of the shadows of the lowest and highest edges of the disc,
  // and the distance to the terrain that casts each: a surface falls with the
  // distance, and rises to the terrain wherever the terrain is higher. A pixel
  // below the lowest edge's surface is in the penumbra, and in full shadow at
  // the depth the highest edge would reach, so penumbras widen with the
  // distance from the terrain that casts them. The two surfaces can come from
  // different terrain, and each gives the shadow of its own: the darker is
  // kept. With the lowest edge's alone, terrain whose top just reached the
  // shadow of distant terrain lost its own shadow to the distant terrain's
  // wide penumbra, which left light streaks behind it. Rows (or columns) are
  // interpolated where the light crosses them between pixels. Shadows are then
  // spread sideways (see spreadShadowsAcross()).
  // @cellWidths, @cellHeights per-row ground size of a pixel, in elevation units
  // @discWidth optional, the half-width of the sun's disc across the light, in
  //   degrees, if wider than it is high (see getShadowDiscWidth())
  function computeCastShadows(elev, valid, width, height, cellWidths, cellHeights, azimuth, lengthRatio, exaggeration, discWidth) {
    var n = width * height;
    var out = new Float32Array(n);
    // the distance to the terrain casting the shadow that was kept
    var dist = new Float32Array(n);
    var a = azimuth * Math.PI / 180;
    // the direction the light travels, in pixels, y down
    var tx = -Math.sin(a), ty = Math.cos(a);
    var tanMid = 1 / lengthRatio;
    var mid = Math.atan(tanMid), disc = SHADOW_DISC_RADIUS * Math.PI / 180;
    var across = Math.max(disc, (discWidth || 0) * Math.PI / 180);
    var tanLow = Math.max(tanMid * SHADOW_MIN_LOW, Math.tan(mid - disc));
    // short of vertical, for a sun near the zenith
    var maxTan = Math.tan(Math.PI / 2 * 0.999);
    var tanHigh = Math.tan(Math.min(mid + disc, Math.PI / 2 * 0.999));
    var zf = exaggeration > 0 ? exaggeration : 1;
    var t = Math.min(Math.tan(across), MAX_SHADOW_SPREAD);
    // under a disc wider than it is high, shadows fade evenly with the distance
    // to the terrain that casts them, as they spread across the light; faded
    // by the tangent of its height, a fade that starts near the terrain was
    // almost all light
    var byDistance = across > disc;
    if (byDistance) {
      // the height of a disc wider than it is high: at their ends, shadows
      // fade along the light over as much as they spread across it there, from
      // (1 + t) * (1 - 2t) to (1 + t) times their length (from the terrain
      // that casts them if t >= 0.5), at least as much as with the round disc
      tanLow = Math.min(tanLow, tanMid / (1 + t));
      tanHigh = Math.max(tanHigh, t < 0.5 ? Math.min(maxTan, tanMid / ((1 + t) * (1 - 2 * t))) : maxTan);
    }
    var cotLow = 1 / tanLow, cotSpan = cotLow - 1 / tanHigh;
    var byColumns = Math.abs(tx) >= Math.abs(ty);
    var lines = byColumns ? width : height;
    var len = byColumns ? height : width;
    // the shift along the previous line of the pixel the light comes from
    var shift = byColumns ? ty / Math.abs(tx) : tx / Math.abs(ty);
    var dir = byColumns ? (tx > 0 ? 1 : -1) : (ty > 0 ? 1 : -1);
    var span = tanHigh - tanLow;
    // the surfaces (s) and distances (d) of the lowest (L) and highest (H)
    // edges, along the previous line (p) and this one (c)
    var pSL = new Float64Array(len), pDL = new Float64Array(len), pSH = new Float64Array(len), pDH = new Float64Array(len);
    var cSL = new Float64Array(len), cDL = new Float64Array(len), cSH = new Float64Array(len), cDH = new Float64Array(len);
    var k, line, j, x, y, i, z, hL, dL, hH, dH, src, j0, f, step, up, lo, hi, tmp;
    for (k = 0; k < lines; k++) {
      line = dir > 0 ? k : lines - 1 - k;
      for (j = 0; j < len; j++) {
        x = byColumns ? line : j;
        y = byColumns ? j : line;
        i = y * width + x;
        if (valid && !valid[i]) {
          // casts no shadow, and stops the shadows of terrain upwind
          cSL[j] = cSH[j] = NO_SHADOW_SURFACE;
          cDL[j] = cDH[j] = 0;
          continue;
        }
        z = elev[i] * zf;
        hL = hH = z;
        dL = dH = 0;
        src = j - shift;
        j0 = Math.floor(src);
        if (k > 0 && j0 >= 0 && j0 + 1 < len) {
          f = src - j0;
          step = byColumns ? Math.sqrt(cellWidths[y] * cellWidths[y] + shift * shift * cellHeights[y] * cellHeights[y]) :
            Math.sqrt(cellHeights[y] * cellHeights[y] + shift * shift * cellWidths[y] * cellWidths[y]);
          up = pSL[j0] * (1 - f) + pSL[j0 + 1] * f - tanLow * step;
          if (up > hL) {
            hL = up;
            dL = pDL[j0] * (1 - f) + pDL[j0 + 1] * f + step;
          }
          up = pSH[j0] * (1 - f) + pSH[j0 + 1] * f - tanHigh * step;
          if (up > hH) {
            hH = up;
            dH = pDH[j0] * (1 - f) + pDH[j0 + 1] * f + step;
          }
        }
        cSL[j] = hL;
        cDL[j] = dL;
        cSH[j] = hH;
        cDH[j] = dH;
        if (byDistance) {
          lo = dL > 0 ? (cotLow - dL / (hL - z + tanLow * dL)) / cotSpan : 0;
          hi = dH > 0 ? (cotLow - dH / (hH - z + tanHigh * dH)) / cotSpan : 0;
        } else {
          lo = dL > 0 ? (hL - z) / (dL * span) : 0;
          hi = dH > 0 ? 1 + (hH - z) / (dH * span) : 0;
        }
        if (hi > lo) {
          out[i] = Math.min(1, hi);
          dist[i] = dH;
        } else {
          out[i] = Math.min(1, lo);
          dist[i] = dL;
        }
      }
      tmp = pSL; pSL = cSL; cSL = tmp;
      tmp = pDL; pDL = cDL; cDL = tmp;
      tmp = pSH; pSH = cSH; cSH = tmp;
      tmp = pDH; pDH = cDH; cDH = tmp;
    }
    return spreadShadowsAcross(out, dist, valid, width, height, cellWidths, cellHeights, tx, ty, t);
  }

  // Spreads shadows sideways, as the sun's disc does. Each shadowed pixel
  // spreads its shadow along its line, straight across the light: a staircase
  // of pixels, one per column (or row), so that values are not resampled.
  // Spread down columns (or rows), as the sweep runs, shadows under a light
  // from a diagonal were spread at an angle to it, and lines spread very
  // differently from their neighbors left streaks along the columns. Each
  // pixel's tent has a half-width of @spread times the distance to the
  // terrain that casts it. The total amount of shadow is kept, apart from what
  // would fall on invalid pixels and what goes past full shadow. A pixel whose
  // shadow comes from far away spreads it widely, but its neighbors may be in
  // full shadow from nearby terrain and spread nothing back, which left light
  // streaks through full shadow, so each pixel is also given the average of
  // its neighbors under a tent, if that is darker. The tent's half-width is
  // the average of those of the tents spread over the pixel, weighted as they
  // are spread: with each pixel's own tent, neighbors whose shadows came from
  // terrain at very different distances got very different averages, which
  // left streaks along the light under a wide disc (see getShadowDiscWidth()).
  // A tent's weights are linear on each side of its center, so a line's tents
  // are added up as differences of their coefficients (out = c + l * j), and
  // gathered from running sums, which keeps the time per pixel the same
  // however wide the tents are.
  // @tx, @ty the direction the light travels, in pixels, y down
  function spreadShadowsAcross(shadow, dist, valid, width, height, cellWidths, cellHeights, tx, ty, spread) {
    var out = new Float32Array(shadow.length);
    // the direction across the light, in pixels, for the cell shape of the
    // middle row
    var cw0 = cellWidths[height >> 1], ch0 = cellHeights[height >> 1];
    var ax = -ty * ch0 / cw0, ay = tx * cw0 / ch0;
    // lines advance one column (or row) per step, and shift by the rounded
    // multiple of the slope across them
    var byRows = Math.abs(ax) >= Math.abs(ay);
    var steps = byRows ? width : height, across = byRows ? height : width;
    var slope = byRows ? ay / ax : ax / ay;
    var offsets = new Int32Array(steps);
    var minOffset = 0, maxOffset = 0;
    var len = steps;
    var lineIndex = new Int32Array(len), lineRow = new Int32Array(len);
    // differences of the coefficients of the tents, and of their number, which
    // keeps the rounding of the sums from leaving shadow outside every tent
    var dc = new Float64Array(len + 1), dl = new Float64Array(len + 1), dn = new Int32Array(len + 1);
    // running sums along the line of the shadow, the shadow times the position,
    // valid pixels, and their positions
    var ps = new Float64Array(len + 1), psj = new Float64Array(len + 1);
    var pv = new Float64Array(len + 1), pvj = new Float64Array(len + 1);
    // the same for the tents' weights (wc, wl), unscaled, and their weights
    // times their half-widths (rc, rl)
    var dwc = new Float64Array(len + 1), dwl = new Float64Array(len + 1);
    var drc = new Float64Array(len + 1), drl = new Float64Array(len + 1);
    // the line's shadows, the half-widths of their tents, and valid pixels
    var lineShadow = new Float64Array(len), lineRadius = new Float64Array(len), lineValid = new Uint8Array(len);
    // per row, the tents' half-widths in pixels along the line per unit of
    // distance to the terrain casting the shadow (one over the length of an
    // average step along the line)
    var rowScale = new Float64Array(height);
    var line, j, i, k, y, cw, ch, r, q, lo, hi, sum, v, ok, cc, ll, nn, wc, wl, rc, rl, val, shaded;
    for (y = 0; y < height; y++) {
      cw = cellWidths[y];
      ch = cellHeights[y];
      rowScale[y] = spread / (byRows ? Math.sqrt(cw * cw + slope * slope * ch * ch) :
        Math.sqrt(ch * ch + slope * slope * cw * cw));
    }
    for (k = 0; k < steps; k++) {
      offsets[k] = Math.round(k * slope);
      if (offsets[k] < minOffset) minOffset = offsets[k];
      if (offsets[k] > maxOffset) maxOffset = offsets[k];
    }
    for (line = -maxOffset; line < across - minOffset; line++) {
      shaded = false;
      // the line's pixels, in order
      len = 0;
      for (k = 0; k < steps; k++) {
        j = line + offsets[k];
        if (j < 0 || j >= across) continue;
        lineIndex[len] = byRows ? j * width + k : k * width + j;
        lineRow[len++] = byRows ? j : k;
      }
      for (j = 0; j < len; j++) {
        i = lineIndex[j];
        ok = !valid || valid[i] ? 1 : 0;
        v = ok ? shadow[i] : 0;
        if (v > 0) shaded = true;
        lineValid[j] = ok;
        lineShadow[j] = v;
        lineRadius[j] = v > 0 ? dist[i] * rowScale[lineRow[j]] : 0;
        ps[j + 1] = ps[j] + v;
        psj[j + 1] = psj[j] + v * j;
        pv[j + 1] = pv[j] + ok;
        pvj[j + 1] = pvj[j] + ok * j;
      }
      if (!shaded) continue;
      for (j = 0; j < len; j++) {
        v = lineShadow[j];
        if (!(v > 0)) continue;
        r = lineRadius[j];
        if (r < 0.5) {
          dc[j] += v;
          dc[j + 1] -= v;
          dn[j]++;
          dn[j + 1]--;
          dwc[j] += 1;
          dwc[j + 1] -= 1;
          continue;
        }
        // weights 1 - |m - j| * q, from lo to hi
        q = 1 / (r + 1);
        lo = j - Math.min(j, Math.floor(r));
        hi = j + Math.min(len - 1 - j, Math.floor(r));
        sum = hi - lo + 1 - q * (triangle(j - lo) + triangle(hi - j));
        addTent(dc, dl, v / sum, q, lo, j, hi);
        addTent(dwc, dwl, 1, q, lo, j, hi);
        addTent(drc, drl, r, q, lo, j, hi);
        dn[lo]++;
        dn[hi + 1]--;
      }
      // the differences are cleared as they are read, for the next line
      cc = ll = nn = wc = wl = rc = rl = 0;
      for (j = 0; j < len; j++) {
        cc += dc[j];
        ll += dl[j];
        nn += dn[j];
        wc += dwc[j];
        wl += dwl[j];
        rc += drc[j];
        rl += drl[j];
        dc[j] = dl[j] = dn[j] = dwc[j] = dwl[j] = drc[j] = drl[j] = 0;
        if (nn === 0) {
          cc = ll = wc = wl = rc = rl = 0;
          continue;
        }
        if (!lineValid[j]) continue;
        val = cc + ll * j;
        r = (rc + rl * j) / (wc + wl * j);
        if (r >= 0.5) val = Math.max(val, gatherUnderTent(ps, psj, pv, pvj, j, r, len));
        out[lineIndex[j]] = val > 1 ? 1 : val > 0 ? val : 0;
      }
      dc[len] = dl[len] = dn[len] = dwc[len] = dwl[len] = drc[len] = drl[len] = 0;
    }
    return out;
  }

  function triangle(k) {
    return k * (k + 1) / 2;
  }

  // Adds a tent of @c * (1 - |m - j| * @q), from @lo to @hi, to the differences
  // of the coefficients of a line's tents, @dc and @dl (value = c + l * m)
  function addTent(dc, dl, c, q, lo, j, hi) {
    var a = c * (1 - q * j), b = c * (1 + q * j);
    dc[lo] += a;
    dc[j + 1] += b - a;
    dc[hi + 1] -= b;
    dl[lo] += c * q;
    dl[j + 1] -= 2 * c * q;
    dl[hi + 1] += c * q;
  }

  // The average shadow of the valid pixels under a tent of half-width @r
  // centered on @j (see spreadShadowsAcross())
  function gatherUnderTent(ps, psj, pv, pvj, j, r, len) {
    var q = 1 / (r + 1);
    var lo = j - Math.min(j, Math.floor(r));
    var hi = j + Math.min(len - 1 - j, Math.floor(r));
    return tentSum(ps, psj, lo, j, hi, q) / tentSum(pv, pvj, lo, j, hi, q);
  }

  // The sum of values from @lo to @hi, weighted by a tent centered on @j
  // (1 - |m - j| * @q), from running sums of the values (@p) and of the values
  // times their positions (@pj)
  function tentSum(p, pj, lo, j, hi, q) {
    var left = j * (p[j + 1] - p[lo]) - (pj[j + 1] - pj[lo]);
    var right = (pj[hi + 1] - pj[j + 1]) - j * (p[hi + 1] - p[j + 1]);
    return p[hi + 1] - p[lo] - q * (left + right);
  }

  // The radius of the sun's disc, in degrees: about four times the real sun's,
  // which gave hard-edged shadows. Penumbras widen with the distance from the
  // terrain that casts them, so shadows are crisp near it. A disc in
  // proportion to the slope of the light (±25%) made each penumbra half as
  // long as its shadow, which blurred shadows near the terrain that casts them
  // on detailed DEMs (the Tetons, 3DEP 1 m at 4.9 m pixels), and widening the
  // sideways spread to four times that to hide thin streaks blurred them more.
  var SHADOW_DISC_RADIUS = 1;
  // the most a shadow spreads across the light (and fades along it), as a share
  // of the distance to the terrain casting it
  var MAX_SHADOW_SPREAD = 0.75;
  // the slope of the lowest edge of the disc, at least this share of the
  // light's, so that a large disc under a low light can't cast endless shadows
  var SHADOW_MIN_LOW = 0.25;
  // below any terrain, so that an invalid pixel casts no shadow
  var NO_SHADOW_SURFACE = -1e30;

  function getElevationPercentiles(elev, valid, lo, hi) {
    var stride = Math.max(1, Math.floor(elev.length / 100000));
    var values = [];
    for (var i = 0; i < elev.length; i += stride) {
      if (valid && !valid[i]) continue;
      values.push(elev[i]);
    }
    if (values.length === 0) return [0, 0];
    values.sort(function(a, b) { return a - b; });
    return [values[Math.floor(lo * (values.length - 1))], values[Math.floor(hi * (values.length - 1))]];
  }

  function toWeights(valid) {
    var weights = new Float32Array(valid.length);
    for (var i = 0; i < valid.length; i++) weights[i] = valid[i] ? 1 : 0;
    return weights;
  }

  // Feature-preserving smoothing of elevation grids (Lindsay, Francioni &
  // Cockburn 2019, after the mesh denoising method of Sun et al. 2007).
  //
  // Each round smooths the field of surface normals, averaging only normals
  // that point in similar directions, then refits elevations to the smoothed
  // normals. Slopes become cleaner planes, while abrupt changes of slope such
  // as ridgelines and valley floors stay sharp, because normals on either side
  // differ too much to be averaged together. A Gaussian blur, in contrast,
  // rounds them off.
  //
  // Normals are measured on the exaggerated surface, so the angle threshold
  // matches the slopes that the shading shows.
  //
  // @valid optional Uint8Array, 0 for pixels without an elevation


  var DEFAULT_ROUNDS = 3;
  var DEFAULT_RADIUS = 4;
  var DEFAULT_THRESHOLD = 20; // degrees
  var DEFAULT_ITERATIONS = 5;
  var DX = [-1, 0, 1, -1, 1, -1, 0, 1];
  var DY = [-1, -1, -1, 0, 0, 1, 1, 1];

  // The reach functions give how far, in pixels, values travel in each kind of
  // smoothing: a result depends on input pixels up to this distance away. Tiles
  // of a grid that overlap by this much can be smoothed separately, with the
  // same result as smoothing the whole grid. Update them along with the
  // algorithms.

  // Each round: normals reach 1 pixel, smoothing them @radius more, the refit's
  // weights 1 more (neighboring normals), and its iterations 1 each, of which
  // the last needs weights only at the pixel itself.
  function getFpsReach(opts) {
    var o = opts || {};
    var rounds = o.rounds >= 0 ? o.rounds : DEFAULT_ROUNDS;
    var radius = o.radius > 0 ? Math.round(o.radius) : DEFAULT_RADIUS;
    var iterations = o.iterations > 0 ? o.iterations : DEFAULT_ITERATIONS;
    return rounds * (radius + iterations + 1);
  }

  // @cellWidths, @cellHeights per-row ground size of a pixel, in elevation units
  // @opts.rounds number of rounds (default 3)
  // @opts.radius half-width of the normal-smoothing window, in pixels (default 4)
  // @opts.threshold neighbors whose normals differ by more than this many
  //   degrees are not averaged (default 20)
  // @opts.thresholds optional Float32Array of per-pixel thresholds, in degrees,
  //   used instead of @opts.threshold (see getSlopeThresholds())
  // @opts.maxChange optional limit on how far any elevation can move from its
  //   original value, in elevation units (not exaggerated)
  // Returns a new Float32Array of elevations
  function featurePreservingSmooth(elev, valid, width, height, cellWidths, cellHeights, exaggeration, opts) {
    var o = opts || {};
    var rounds = o.rounds >= 0 ? o.rounds : DEFAULT_ROUNDS;
    var radius = o.radius > 0 ? Math.round(o.radius) : DEFAULT_RADIUS;
    var cosT = o.thresholds ? toCosines(o.thresholds) :
      Math.cos((o.threshold > 0 ? o.threshold : DEFAULT_THRESHOLD) * Math.PI / 180);
    var iterations = o.iterations > 0 ? o.iterations : DEFAULT_ITERATIONS;
    var zf = exaggeration > 0 ? exaggeration : 1;
    var z = new Float32Array(elev.length);
    // The eight weights per pixel are the largest FPS buffer. Refill it
    // each round; only the neighbors in that round's mask are read.
    var weights = rounds > 0 ? new Float32Array(z.length * 8) : null;
    var i, r, normals;
    for (i = 0; i < z.length; i++) z[i] = elev[i] * zf;
    for (r = 0; r < rounds; r++) {
      normals = computeNormals(z, valid, width, height, cellWidths, cellHeights);
      normals = smoothNormals(normals, valid, width, height, radius, cosT);
      z = refitElevations(z, valid, width, height, cellWidths, cellHeights, normals, cosT, iterations, weights);
      if (o.maxChange > 0) limitChange(z, elev, o.maxChange * zf, zf);
    }
    for (i = 0; i < z.length; i++) {
      z[i] = valid && !valid[i] ? elev[i] : z[i] / zf;
    }
    return z;
  }

  // Per-pixel FPS thresholds for dynamic smoothing: low in gentle terrain, where
  // a shallow drainage's sides differ by only a few degrees, rising with the
  // mean local slope to @o.max in steep terrain.
  //   threshold = min(o.max, o.min + o.slopeFactor * mean slope)
  // Slope is in degrees on the exaggerated surface, which is what the threshold
  // is compared with, averaged by a Gaussian blur of @o.slopeRadius pixels.
  // Averaging slope magnitudes, not elevations, keeps a mountain's opposing
  // slopes from canceling out.
  // Returns a Float32Array of thresholds in degrees
  function getSlopeThresholds(elev, valid, width, height, cellWidths, cellHeights, exaggeration, o) {
    var slope = getMeanSlope(elev, valid, width, height, cellWidths, cellHeights, exaggeration, o.slopeRadius);
    for (var i = 0; i < slope.length; i++) {
      slope[i] = Math.min(o.max, o.min + o.slopeFactor * slope[i]);
    }
    return slope;
  }

  // Per-pixel FPS thresholds from how much the surface normals vary nearby:
  //   threshold = clamp(o.factor * spread, o.min, o.max)
  // where spread is the angle whose cosine is the length of the mean unit
  // normal, in a Gaussian window of @o.spreadRadius pixels. Two flat faces
  // meeting at a crease of angle A have a spread of A/2, so a factor below 2
  // keeps them from being averaged together, while each face gets the whole
  // window. On a surface that curves evenly, the same threshold covers only
  // part of the window's range of normals, which narrows the window
  // that FPS averages over, so rounded landforms are blurred less.
  // Returns a Float32Array of thresholds in degrees
  function getSpreadThresholds(elev, valid, width, height, cellWidths, cellHeights, exaggeration, o) {
    var n = width * height;
    var zf = exaggeration > 0 ? exaggeration : 1;
    var z = new Float32Array(n);
    var out = new Float32Array(n);
    var weights = valid ? Float32Array.from(valid) : null;
    var toDegrees = 180 / Math.PI;
    var i, normals, len, nx, ny, nz;
    for (i = 0; i < n; i++) z[i] = elev[i] * zf;
    normals = computeNormals(z, valid, width, height, cellWidths, cellHeights);
    nx = blurFloatChannel(normals.nx, weights, width, height, o.spreadRadius);
    ny = blurFloatChannel(normals.ny, weights, width, height, o.spreadRadius);
    nz = blurFloatChannel(normals.nz, weights, width, height, o.spreadRadius);
    for (i = 0; i < n; i++) {
      len = Math.sqrt(nx[i] * nx[i] + ny[i] * ny[i] + nz[i] * nz[i]);
      out[i] = Math.min(o.max, Math.max(o.min, o.factor * Math.acos(Math.min(1, len)) * toDegrees));
    }
    return out;
  }

  function getMeanSlope(elev, valid, width, height, cellWidths, cellHeights, exaggeration, sigma) {
    var n = width * height;
    var slope = new Float32Array(n);
    var weights = valid ? new Float32Array(n) : null;
    var toDegrees = 180 / Math.PI;
    var x, y, i, dx, dy, xm, xp, ym, yp, row;
    for (y = 0; y < height; y++) {
      ym = y > 0 ? y - 1 : y;
      yp = y < height - 1 ? y + 1 : y;
      row = y * width;
      for (x = 0; x < width; x++) {
        i = row + x;
        if (valid && !valid[i]) continue;
        xm = x > 0 ? x - 1 : x;
        xp = x < width - 1 ? x + 1 : x;
        dx = (sample(elev, valid, row + xp, elev[i]) - sample(elev, valid, row + xm, elev[i])) /
          ((xp - xm || 1) * cellWidths[y]);
        dy = (sample(elev, valid, yp * width + x, elev[i]) - sample(elev, valid, ym * width + x, elev[i])) /
          ((yp - ym || 1) * cellHeights[y]);
        slope[i] = Math.atan(exaggeration * Math.sqrt(dx * dx + dy * dy)) * toDegrees;
        if (weights) weights[i] = 1;
      }
    }
    if (sigma > 0) blurFloatChannel(slope, weights, width, height, sigma);
    return slope;
  }

  // Stronger generalization: FPS on a copy of the grid averaged down 2x, which
  // removes landforms smaller than about two pixels and doubles the ground reach
  // of the window. The result is upsampled (Catmull-Rom), then given a
  // full-resolution FPS pass, which re-sharpens crests that upsampling leaves
  // jagged. Costs about as much as two full-resolution rounds.
  // @coarseOpts, @fineOpts options for featurePreservingSmooth(); maxChange (from
  //   either) is applied to the final result. Per-pixel coarseOpts.thresholds
  //   are averaged down for the coarse pass and capped at fineOpts.threshold for
  //   the full-resolution pass.
  // @coarseOpts.blendRange optional [lo, hi]: where the per-pixel threshold is
  //   below lo, use single-level FPS instead; above hi, the two-level result
  // Returns a new Float32Array of elevations
  function twoLevelSmooth(elev, valid, width, height, cellWidths, cellHeights, exaggeration, coarseOpts, fineOpts) {
    var maxChange = coarseOpts.maxChange || fineOpts.maxChange;
    var c = downsampleElevations(elev, valid, width, height, cellWidths, cellHeights);
    var thresholds = coarseOpts.thresholds || null;
    var z = featurePreservingSmooth(c.elev, c.valid, c.width, c.height, c.cellWidths, c.cellHeights,
      exaggeration, Object.assign({}, coarseOpts, {maxChange: null,
        thresholds: thresholds ? downsampleElevations(thresholds, valid, width, height, cellWidths, cellHeights).elev : null}));
    z = upsampleElevations(z, c, elev, valid, width, height);
    z = featurePreservingSmooth(z, valid, width, height, cellWidths, cellHeights, exaggeration,
      Object.assign({}, fineOpts, {maxChange: null,
        thresholds: thresholds ? capThresholds(thresholds, fineOpts.threshold) : null}));
    if (thresholds && coarseOpts.blendRange) {
      blendWithSingleLevel(z, elev, valid, width, height, cellWidths, cellHeights, exaggeration,
        coarseOpts, thresholds);
    }
    if (maxChange > 0) limitChange(z, elev, maxChange, 1);
    return z;
  }

  // Averages 2x2 blocks of valid pixels. Blocks past the last row or column of
  // an odd-sized grid are completed by linear extrapolation, so that each average
  // stays centered on its block.
  function downsampleElevations(elev, valid, width, height, cellWidths, cellHeights) {
    var w = Math.ceil(width / 2), h = Math.ceil(height / 2);
    var out = new Float32Array(w * h);
    var outValid = new Uint8Array(w * h);
    var widths = new Float64Array(h), heights = new Float64Array(h);
    var x, y, xx, yy, y0, v, sum, n;
    for (y = 0; y < h; y++) {
      y0 = y * 2;
      widths[y] = 2 * cellWidths[y0];
      heights[y] = 2 * cellHeights[y0];
      for (x = 0; x < w; x++) {
        sum = 0;
        n = 0;
        for (yy = y0; yy <= y0 + 1; yy++) {
          for (xx = x * 2; xx <= x * 2 + 1; xx++) {
            v = getBlockSample(elev, valid, width, height, xx, yy);
            if (v !== v) continue;
            sum += v;
            n++;
          }
        }
        if (n > 0) {
          out[y * w + x] = sum / n;
          outValid[y * w + x] = 1;
        }
      }
    }
    return {elev: out, valid: outValid, width: w, height: h, cellWidths: widths, cellHeights: heights};
  }

  // Returns NaN for pixels without data
  function getBlockSample(elev, valid, width, height, x, y) {
    if (y == height) {
      return height > 1 ? extrapolate(getBlockSample(elev, valid, width, height, x, y - 1),
        getBlockSample(elev, valid, width, height, x, y - 2), 1) : NaN;
    }
    if (x == width) {
      return width > 1 ? extrapolate(getBlockSample(elev, valid, width, height, x - 1, y),
        getBlockSample(elev, valid, width, height, x - 2, y), 1) : NaN;
    }
    return valid && !valid[y * width + x] ? NaN : elev[y * width + x];
  }

  // Catmull-Rom interpolation of a 2x downsampled grid, aligned on pixel
  // centers. Beyond the grid edges, values are extrapolated linearly, so tilted
  // planes stay planar. Where the 4x4 neighborhood includes pixels without data,
  // the value of the enclosing coarse pixel is used.
  function upsampleElevations(z, coarse, elev, valid, width, height) {
    var cw = coarse.width, ch = coarse.height;
    var out = new Float32Array(width * height);
    var cols = new Int32Array(width), tx = new Float32Array(width);
    var r0, r1, r2, r3, x, y, i, u, v, iy, ty;
    for (x = 0; x < width; x++) {
      u = (x + 0.5) / 2 - 0.5;
      cols[x] = Math.floor(u);
      tx[x] = u - cols[x];
    }
    for (y = 0; y < height; y++) {
      v = (y + 0.5) / 2 - 0.5;
      iy = Math.floor(v);
      ty = v - iy;
      for (x = 0; x < width; x++) {
        i = y * width + x;
        if (valid && !valid[i]) {
          out[i] = elev[i];
          continue;
        }
        r0 = interpolateRow(z, coarse.valid, cw, ch, cols[x], iy - 1, tx[x]);
        r1 = interpolateRow(z, coarse.valid, cw, ch, cols[x], iy, tx[x]);
        r2 = interpolateRow(z, coarse.valid, cw, ch, cols[x], iy + 1, tx[x]);
        r3 = interpolateRow(z, coarse.valid, cw, ch, cols[x], iy + 2, tx[x]);
        out[i] = r0 === r0 && r1 === r1 && r2 === r2 && r3 === r3 ?
          catmullRom(r0, r1, r2, r3, ty) : z[(y >> 1) * cw + (x >> 1)];
      }
    }
    return out;
  }

  // Returns NaN if a pixel has no data
  function interpolateRow(z, valid, w, h, x, y, t) {
    var a, b;
    if (h > 1 && (y < 0 || y >= h)) {
      a = y < 0 ? 0 : h - 1;
      b = y < 0 ? 1 : h - 2;
      return extrapolate(interpolateRow(z, valid, w, h, x, a, t),
        interpolateRow(z, valid, w, h, x, b, t), y < 0 ? -y : y - h + 1);
    }
    y = y < 0 ? 0 : y >= h ? h - 1 : y;
    return catmullRom(sampleRow(z, valid, w, y, x - 1), sampleRow(z, valid, w, y, x),
      sampleRow(z, valid, w, y, x + 1), sampleRow(z, valid, w, y, x + 2), t);
  }

  function sampleRow(z, valid, w, y, x) {
    var row = y * w, a, b;
    if (w > 1 && (x < 0 || x >= w)) {
      a = x < 0 ? 0 : w - 1;
      b = x < 0 ? 1 : w - 2;
      if (!valid[row + a] || !valid[row + b]) return NaN;
      return extrapolate(z[row + a], z[row + b], x < 0 ? -x : x - w + 1);
    }
    x = x < 0 ? 0 : x >= w ? w - 1 : x;
    return valid[row + x] ? z[row + x] : NaN;
  }

  // @edge value at the grid edge, @inner value one pixel inside it
  function extrapolate(edge, inner, dist) {
    return edge + (edge - inner) * dist;
  }

  function catmullRom(p0, p1, p2, p3, t) {
    return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 +
      t * (3 * (p1 - p2) + p3 - p0)));
  }

  // Two-level smoothing averages away landforms a few pixels wide before any
  // threshold can protect them, so gentle terrain, where thresholds are low,
  // takes single-level FPS instead. The weight changes smoothly with the
  // threshold, so the two results blend without seams.
  function blendWithSingleLevel(z, elev, valid, width, height, cellWidths, cellHeights, exaggeration, opts, thresholds) {
    var lo = opts.blendRange[0], hi = opts.blendRange[1];
    var single = featurePreservingSmooth(elev, valid, width, height, cellWidths, cellHeights,
      exaggeration, Object.assign({}, opts, {maxChange: null}));
    var t;
    for (var i = 0; i < z.length; i++) {
      t = hi > lo ? (thresholds[i] - lo) / (hi - lo) : thresholds[i] >= hi ? 1 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      t = t * t * (3 - 2 * t);
      z[i] = single[i] + t * (z[i] - single[i]);
    }
  }

  function capThresholds(thresholds, max) {
    var out = new Float32Array(thresholds.length);
    for (var i = 0; i < out.length; i++) out[i] = Math.min(thresholds[i], max);
    return out;
  }

  function toCosines(degrees) {
    var out = new Float32Array(degrees.length);
    for (var i = 0; i < degrees.length; i++) out[i] = Math.cos(degrees[i] * Math.PI / 180);
    return out;
  }

  function limitChange(z, elev, maxChange, zf) {
    var i, orig;
    for (i = 0; i < z.length; i++) {
      orig = elev[i] * zf;
      if (z[i] > orig + maxChange) z[i] = orig + maxChange;
      else if (z[i] < orig - maxChange) z[i] = orig - maxChange;
    }
  }

  // Unit normals from Horn's gradient, in a frame with x east and y south
  function computeNormals(z, valid, width, height, cellWidths, cellHeights) {
    var n = width * height;
    var nx = new Float32Array(n), ny = new Float32Array(n), nz = new Float32Array(n);
    var x, y, i, ym, yp, xm, xp, row, c, sx, sy, dzdx, dzdy, len;
    for (y = 0; y < height; y++) {
      ym = (y > 0 ? y - 1 : 0) * width;
      yp = (y < height - 1 ? y + 1 : y) * width;
      row = y * width;
      // edge pixels use one-sided differences, over a span of one pixel
      sy = 4 * cellHeights[y] * ((yp - ym) / width || 1);
      for (x = 0; x < width; x++) {
        i = row + x;
        xm = x > 0 ? x - 1 : 0;
        xp = x < width - 1 ? x + 1 : x;
        sx = 4 * cellWidths[y] * (xp - xm || 1);
        c = z[i];
        dzdx = (sample(z, valid, ym + xp, c) + 2 * sample(z, valid, row + xp, c) + sample(z, valid, yp + xp, c) -
          sample(z, valid, ym + xm, c) - 2 * sample(z, valid, row + xm, c) - sample(z, valid, yp + xm, c)) / sx;
        dzdy = (sample(z, valid, yp + xm, c) + 2 * sample(z, valid, yp + x, c) + sample(z, valid, yp + xp, c) -
          sample(z, valid, ym + xm, c) - 2 * sample(z, valid, ym + x, c) - sample(z, valid, ym + xp, c)) / sy;
        len = Math.sqrt(dzdx * dzdx + dzdy * dzdy + 1);
        nx[i] = -dzdx / len;
        ny[i] = -dzdy / len;
        nz[i] = 1 / len;
      }
    }
    return {nx: nx, ny: ny, nz: nz};
  }

  function sample(z, valid, i, fallback) {
    return valid && !valid[i] ? fallback : z[i];
  }

  // Averages each normal with similar normals in a square window, weighting by
  // similarity. Windows that are entirely flat (e.g. a sea flattened with
  // min-elevation=) are skipped, since the result is known.
  function smoothNormals(normals, valid, width, height, radius, cosT) {
    var n = width * height;
    var nx = normals.nx, ny = normals.ny, nz = normals.nz;
    var ox = new Float32Array(n), oy = new Float32Array(n), oz = new Float32Array(n);
    var counts = getNonFlatCounts(nz, width, height);
    var sw = width + 1;
    var x, y, i, j, xx, yy, x0, x1, y0, y1, ax, ay, az, tx, ty, tz, dot, wt, len, c;
    var cosArr = typeof cosT == 'number' ? null : cosT;
    c = cosT;
    for (y = 0; y < height; y++) {
      y0 = Math.max(0, y - radius);
      y1 = Math.min(height - 1, y + radius);
      for (x = 0; x < width; x++) {
        i = y * width + x;
        if (valid && !valid[i]) continue;
        x0 = Math.max(0, x - radius);
        x1 = Math.min(width - 1, x + radius);
        if (counts[(y1 + 1) * sw + x1 + 1] - counts[y0 * sw + x1 + 1] -
            counts[(y1 + 1) * sw + x0] + counts[y0 * sw + x0] === 0) {
          oz[i] = 1;
          continue;
        }
        ax = nx[i];
        ay = ny[i];
        az = nz[i];
        if (cosArr) c = cosArr[i];
        tx = ty = tz = 0;
        for (yy = y0; yy <= y1; yy++) {
          for (xx = x0, j = yy * width + x0; xx <= x1; xx++, j++) {
            if (valid && !valid[j]) continue;
            dot = ax * nx[j] + ay * ny[j] + az * nz[j];
            if (dot <= c) continue;
            wt = (dot - c) * (dot - c);
            tx += wt * nx[j];
            ty += wt * ny[j];
            tz += wt * nz[j];
          }
        }
        len = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
        ox[i] = tx / len;
        oy[i] = ty / len;
        oz[i] = tz / len;
      }
    }
    return {nx: ox, ny: oy, nz: oz};
  }

  // Summed-area table of pixels whose normal is not vertical
  function getNonFlatCounts(nz, width, height) {
    var sw = width + 1;
    var sat = new Int32Array(sw * (height + 1));
    var x, y;
    for (y = 0; y < height; y++) {
      for (x = 0; x < width; x++) {
        sat[(y + 1) * sw + x + 1] = (nz[y * width + x] < 1 ? 1 : 0) +
          sat[y * sw + x + 1] + sat[(y + 1) * sw + x] - sat[y * sw + x];
      }
    }
    return sat;
  }

  // At the foot or rim of a cliff, a pixel's normal straddles the cliff and the
  // terrain beside it, and so do its neighbors'. Extending such a plane past the
  // crease sets a pixel below or above the terrain beside it: specks in the
  // shading, which move along the crease with the smoothing settings.
  // Returns how sharply the grade (rise over run) changes at each pixel, from
  // 0 for a change of 1 or less between its two sides along x or y to 255 for
  // a change of 2, or null if no pixel reaches 1. Most pixels of a rough
  // cliff wall reach 1 too, so limitRise() must still let a wall smooth.
  function getCliffBreaks(z, valid, width, height, cellWidths, cellHeights) {
    var breaks = null;
    var x, y, i, sx, sy, gx, gy, t;
    for (y = 0; y < height; y++) {
      sx = 1 / cellWidths[y];
      sy = 1 / cellHeights[y];
      for (x = 0, i = y * width; x < width; x++, i++) {
        if (valid && !valid[i]) continue;
        // a missing neighbor is not evidence of a cliff
        gx = x > 0 && x < width - 1 && (!valid || valid[i - 1] && valid[i + 1]) ?
          Math.abs((z[i + 1] - z[i]) - (z[i] - z[i - 1])) * sx : 0;
        gy = y > 0 && y < height - 1 && (!valid || valid[i - width] && valid[i + width]) ?
          Math.abs((z[i + width] - z[i]) - (z[i] - z[i - width])) * sy : 0;
        t = Math.max(gx, gy) - 1;
        if (t <= 0) continue;
        if (!breaks) breaks = new Uint8Array(z.length);
        if (t > 1) t = 1;
        breaks[i] = Math.round(255 * t * t * (3 - 2 * t));
      }
    }
    return breaks;
  }

  // Strongest break at each pixel and its 8 neighbors
  function getNearbyBreaks(breaks, width, height) {
    var rows = new Uint8Array(breaks.length);
    var near = new Uint8Array(breaks.length);
    var x, y, i, v;
    for (y = 0; y < height; y++) {
      for (x = 0, i = y * width; x < width; x++, i++) {
        v = breaks[i];
        if (x > 0 && breaks[i - 1] > v) v = breaks[i - 1];
        if (x < width - 1 && breaks[i + 1] > v) v = breaks[i + 1];
        rows[i] = v;
      }
    }
    for (y = 0; y < height; y++) {
      for (x = 0, i = y * width; x < width; x++, i++) {
        v = rows[i];
        if (y > 0 && rows[i - width] > v) v = rows[i - width];
        if (y < height - 1 && rows[i + width] > v) v = rows[i + width];
        near[i] = v;
      }
    }
    return near;
  }

  // A neighbor's plane may move a pixel at a cliff break toward the neighbor's
  // height, but not farther from it than the @rise (this pixel minus the
  // neighbor) at the start of the round; @t is the break's strength (0-1).
  // Freezing the rise instead would leave cliff walls unsmoothed.
  function limitRise(planeRise, rise, t) {
    var lim = planeRise * rise <= 0 ? 0 :
      Math.abs(planeRise) < Math.abs(rise) ? planeRise : rise;
    return planeRise + t * (lim - planeRise);
  }

  // Moves each elevation toward the heights predicted for it by the planes of
  // its neighbors (through each neighbor, perpendicular to its smoothed
  // normal), weighted by how similar the two normals are. The normals are
  // fixed for the round, so the weights and plane offsets are computed once.
  // @z is private to FPS and can be overwritten once the planes are fitted.
  function refitElevations(z, valid, width, height, cellWidths, cellHeights, normals, cosT, iterations, weights) {
    var n = width * height;
    var nx = normals.nx, ny = normals.ny, nz = normals.nz;
    var steps = DX.map(function(dx, k) { return DY[k] * width + dx; });
    var neighbors = new Uint8Array(n);
    var offsets = new Float32Array(n);
    var cur = z;
    var next = new Float32Array(n);
    var breaks = getCliffBreaks(z, valid, width, height, cellWidths, cellHeights);
    var near = breaks ? getNearbyBreaks(breaks, width, height) : null;
    var x, y, i, j, k, b, mask, xx, yy, dot, wt, wsum, osum, ex, ey, s, it, tmp, rise, brk, nearby, deficit;
    var cosArr = typeof cosT == 'number' ? null : cosT;
    var c = cosT;
    for (y = 0; y < height; y++) {
      for (x = 0; x < width; x++) {
        i = y * width + x;
        if (valid && !valid[i]) continue;
        if (cosArr) c = cosArr[i];
        b = i * 8;
        mask = 0;
        wsum = 0;
        osum = 0;
        // a cliff wall beside this pixel that fails the angle test still
        // leaves it with few planes to fit
        nearby = near ? near[i] : 0;
        for (k = 0; k < 8; k++) {
          xx = x + DX[k];
          yy = y + DY[k];
          if (xx < 0 || xx >= width || yy < 0 || yy >= height) continue;
          j = yy * width + xx;
          if (valid && !valid[j]) continue;
          dot = nx[i] * nx[j] + ny[i] * ny[j] + nz[i] * nz[j];
          if (dot <= c) continue;
          wt = (dot - c) * (dot - c);
          // offset from the neighbor to this pixel (x east, y south)
          ex = -DX[k] * cellWidths[y];
          ey = -DY[k] * cellHeights[y];
          mask |= 1 << k;
          weights[b + k] = wt;
          wsum += wt;
          rise = -(nx[j] * ex + ny[j] * ey) / nz[j];
          if (nearby) {
            brk = breaks[i] > breaks[j] ? breaks[i] : breaks[j];
            if (brk) rise = limitRise(rise, z[i] - z[j], brk / 255);
          }
          osum += wt * rise;
        }
        if (nearby && wsum > 0) {
          // Below half the support of eight neighbors with identical normals,
          // make up the difference with the pixel's height at the start of the
          // round, in proportion to the break's strength
          deficit = 4 * (1 - c) * (1 - c) - wsum;
          if (deficit > 0) {
            deficit *= nearby / 255;
            osum += deficit * z[i];
            wsum += deficit;
          }
        }
        if (wsum > 0) {
          for (k = 0; k < 8; k++) {
            if (mask & (1 << k)) weights[b + k] /= wsum;
          }
          offsets[i] = osum / wsum;
          neighbors[i] = mask;
        }
      }
    }
    for (it = 0; it < iterations; it++) {
      for (i = 0; i < n; i++) {
        mask = neighbors[i];
        if (!mask) {
          next[i] = cur[i];
          continue;
        }
        b = i * 8;
        s = offsets[i];
        for (k = 0; k < 8; k++) {
          if (mask & (1 << k)) s += weights[b + k] * cur[i + steps[k]];
        }
        next[i] = s;
      }
      tmp = cur;
      cur = next;
      next = tmp;
    }
    return cur;
  }

  // "Combing": the generalization of smoothing levels 3-7 (with texture and the
  // sieve, see mapshaper-terrain-generalize.mjs), which keeps the ribs and
  // gullies running down mountain slopes, as manual relief shading does, while
  // removing the roughness between them.
  //
  // A smooth structure surface S keeps the large forms (FPS on a coarser grid,
  // so it removes much more than the FPS levels). It isn't blurred or mixed
  // with a blur of z, which would round crests, or clamped to the local range
  // of z, which leaves divots on smooth slopes and lips along cliff rims
  // without that blur. The detail it removes, z - S,
  // is blurred to the width of a rib and then averaged along the fall lines of S
  // with a straight oriented kernel. That keeps detail that varies across the
  // fall lines (ribs, gullies) and averages away detail that varies along them
  // (bumps, benches). The kernel is the same in both directions along its axis,
  // so the result has no seams at crests and valley axes, where the fall lines
  // reverse. The combed detail is added back to S, strengthened on steep slopes.
  //
  // Combing alone would remove cliffs and benches, which vary along the fall
  // lines too, and misbehaves at peaks and saddles, where the fall lines have no
  // clear direction. So it is blended with a direction-neutral blur of the
  // detail, which is used where the fall lines have no clear direction, or where
  // the detail varies more along them than across them (cliffs, benches,
  // crests).
  //
  // Distances are in pixels, multiplied by a scale (1 for the gentle terrain of
  // level 7), and were tuned on 5 m to 500 m DEMs at native resolution.

  // structure surface
  // The coarse grid's factor is rounded after scaling, but is at least 2 (FPS on
  // the full grid is slow), and the FPS radius is scaled to make up for the
  // rounding.
  var COARSE_FACTOR = 4;
  var COARSE_FPS = {rounds: 3, threshold: 60, radius: 6}; // in coarse pixels
  // comb
  var RIB_SIGMA = 6;
  var COMB_LENGTH = 40; // half-length of the kernel
  // The detail is blurred to RIB_SIGMA before it is combed, so samples along
  // the kernel can be this fraction of RIB_SIGMA apart (at least a pixel)
  var COMB_SPACING = 1 / 3;
  var AXIS_SIGMA = 8; // smoothing of the structure tensor of S
  var POST_SIGMA = 1.5;
  // The gain strengthens the combed detail at the scale of ribs; detail broader
  // than BROAD_SIGMA (the residual hump of a summit or crest) is added unchanged.
  var BROAD_SIGMA = 12;
  var GAIN = 2.2; // on steep slopes ...
  var GENTLE_GAIN = 0.4; // ... times this on gentle ones
  var GAIN_SLOPES = [6, 20]; // degrees
  // The gain has to vary more gradually than summits and crests: a dip in the
  // gain at a flat summit or crest of S, under its positive detail, shades as
  // a pit or a doubled crest line.
  var GAIN_SLOPE_SIGMA = 25;
  // The neutral blur is a blur of z, with no gain: like any sharpening, the
  // gain (and z - S, which sharpens S) overshoot steps, raising a lip along
  // cliff rims.
  var NEUTRAL_SIGMA = 4;
  var COHERENCE_RANGE = [0.2, 0.5];
  // the fraction of the detail's gradient energy that runs across the fall lines
  var ACROSS_RANGE = [0.3, 0.6];
  var ACROSS_SIGMA = 12;
  var WEIGHT_SIGMA = 8;
  // Below this mean squared gradient (m^2, for a rise of 1 mm per pixel), the
  // fall lines have no direction
  var FLAT_TRACE = 1e-6;

  // The filled elevations, row cell sizes and structure surface of
  // combTerrain() at @scale (for mapshaper-terrain-generalize.mjs)
  function getCombStructure(grid, scale) {
    var st = getCombBasis(grid);
    st.S = getStructureSurface(st.z, grid.width, grid.height, st.cells, scale);
    return st;
  }

  // The filled elevations (read-only) and row cell sizes of combTerrain()
  function getCombBasis(grid) {
    var z = grid.filled || getFilledElevations(grid) || grid.elev;
    return {z: z, cells: getRowCellSizes(grid)};
  }

  // combTerrain()'s combing of @z around a structure surface @S from
  // getCombStructure()
  function combAroundStructure(z, S, w, h, cells, scale) {
    return comb(z, S, w, h, cells, scale);
  }

  // The elevations that combTerrain() works on, with invalid pixels filled in,
  // or null if there are none
  function getFilledElevations(grid) {
    return grid.valid ? fillInvalidPixels(grid.elev, grid.valid, grid.width, grid.height) : null;
  }

  // Reach of the structure surface of getCombStructure()
  function getStructureReach(scale) {
    var p = getCombParams(scale);
    // the B-spline reaches 2 coarse pixels, a coarse pixel spans one more, and
    // a tile's last block can be partial
    return p.factor * (getFpsReach(p.fps) + 4);
  }

  // Reach of combAroundStructure(), given the structure surface
  function getCombAroundReach(scale) {
    return getDetailReach(scale, 0);
  }

  function getDetailReach(scale, structure) {
    var s = scale;
    var detail = structure + getBlurReach(RIB_SIGMA * s);
    var axis = structure + 1 + getBlurReach(AXIS_SIGMA * s);
    var weights = Math.max(detail + 1 + getBlurReach(ACROSS_SIGMA * s), axis) + getBlurReach(WEIGHT_SIGMA * s);
    var spacing = getCombSpacing(s);
    var kernel = Math.ceil(Math.ceil(COMB_LENGTH * s / spacing) * spacing);
    var combed = Math.max(detail + kernel + 1, axis, weights,
      getBlurReach(NEUTRAL_SIGMA * s), structure) + getBlurReach(POST_SIGMA * s);
    return Math.max(combed + getBlurReach(BROAD_SIGMA * s), weights,
      structure + 1 + getBlurReach(GAIN_SLOPE_SIGMA * s));
  }

  function getCombSpacing(scale) {
    return Math.max(1, COMB_SPACING * RIB_SIGMA * scale);
  }

  // Tiles of combTerrain() must start on the coarse grid
  function getCombAlignment(scale) {
    return getCombParams(scale).factor;
  }

  function getCombParams(scale) {
    var factor = Math.max(2, Math.round(COARSE_FACTOR * scale));
    return {
      factor: factor,
      fps: Object.assign({}, COARSE_FPS, {radius: Math.round(COARSE_FPS.radius * COARSE_FACTOR * scale / factor)})
    };
  }

  // S plus the strengthened, combed detail of z - S, blended with a
  // direction-neutral blur
  function comb(z, S, w, h, cells, scale) {
    var n = z.length;
    var detail = new Float32Array(n);
    var tmp = new Float32Array(n);
    var axis, combed, weights, smooth, slope, i, gain;
    // The blurs share one scratch grid. Once the weights are computed the
    // detail buffer can hold the neutral blur, then the broad component.
    var neutral = detail, broad = detail;
    for (i = 0; i < n; i++) detail[i] = z[i] - S[i];
    blurFloatChannel(detail, null, w, h, RIB_SIGMA * scale, tmp);
    axis = getGradientAxis(S, w, h, AXIS_SIGMA * scale, tmp);
    combed = filterAlongAxis(detail, axis, w, h, COMB_LENGTH * scale, getCombSpacing(scale));
    weights = getCombWeights(detail, axis, w, h, scale, tmp);
    neutral.set(z);
    blurFloatChannel(neutral, null, w, h, NEUTRAL_SIGMA * scale, tmp);
    for (i = 0; i < n; i++) {
      neutral[i] -= S[i];
      combed[i] = neutral[i] + weights[i] * (combed[i] - neutral[i]);
    }
    blurFloatChannel(combed, null, w, h, POST_SIGMA * scale, tmp);
    broad.set(combed);
    blurFloatChannel(broad, null, w, h, BROAD_SIGMA * scale, tmp);
    // The coherence buffer is no longer needed. Keep S itself unchanged.
    smooth = axis.coherence;
    smooth.set(S);
    blurFloatChannel(smooth, null, w, h, GAIN_SLOPE_SIGMA * scale, tmp);
    slope = getSlopeDegrees(smooth, w, h, cells, tmp);
    for (i = 0; i < n; i++) {
      gain = GAIN * (GENTLE_GAIN + (1 - GENTLE_GAIN) * smoothstep$1(slope[i], GAIN_SLOPES[0], GAIN_SLOPES[1]));
      gain = 1 + weights[i] * (gain - 1);
      combed[i] = S[i] + broad[i] + gain * (combed[i] - broad[i]);
    }
    return combed;
  }

  // Weights of combing (0-1): high where the fall lines have a clear direction
  // and @detail varies mostly across them (ribs and gullies)
  // Consumes @axis: the gradient energies replace the axis components at
  // each pixel after their last use, then the weights replace @across.
  function getCombWeights(detail, axis, w, h, scale, tmp) {
    var n = detail.length;
    var across = axis.ux, total = axis.uy, weights = across;
    var x, y, i, gx, gy, a, share;
    for (y = 0; y < h; y++) {
      for (x = 0; x < w; x++) {
        i = y * w + x;
        gx = (detail[y * w + Math.min(w - 1, x + 1)] - detail[y * w + Math.max(0, x - 1)]) * 0.5;
        gy = (detail[Math.min(h - 1, y + 1) * w + x] - detail[Math.max(0, y - 1) * w + x]) * 0.5;
        a = gy * axis.ux[i] - gx * axis.uy[i];
        across[i] = a * a;
        total[i] = gx * gx + gy * gy;
      }
    }
    blurFloatChannel(across, null, w, h, ACROSS_SIGMA * scale, tmp);
    blurFloatChannel(total, null, w, h, ACROSS_SIGMA * scale, tmp);
    for (i = 0; i < n; i++) {
      share = total[i] > 0 ? across[i] / total[i] : 0;
      weights[i] = smoothstep$1(share, ACROSS_RANGE[0], ACROSS_RANGE[1]) *
        smoothstep$1(axis.coherence[i], COHERENCE_RANGE[0], COHERENCE_RANGE[1]);
    }
    return blurFloatChannel(weights, null, w, h, WEIGHT_SIGMA * scale, tmp);
  }

  // Coarse FPS on filled elevations, upsampled to the input grid.
  function getStructureSurface(z, w, h, cells, scale) {
    var p = getCombParams(scale);
    var f = p.factor;
    var coarse = downsample(z, w, h, cells, f);
    var smoothed = featurePreservingSmooth(coarse.elev, null, coarse.width, coarse.height,
      coarse.cells, coarse.cells, 1, p.fps);
    return upsample(smoothed, coarse.width, coarse.height, w, h, f);
  }

  // Averages @src along the axis of @axis at each pixel, with a straight
  // Gaussian kernel of half-length @len (shortened where the axis is
  // ambiguous)
  // @spacing of the samples, in pixels (at least 1)
  function filterAlongAxis(src, axis, w, h, len, spacing) {
    var out = new Float32Array(src.length);
    var x, y, i, n, vx, vy, sum, wsum, k, wt, a, a2, step, reach;
    for (y = 0; y < h; y++) {
      for (x = 0; x < w; x++) {
        i = y * w + x;
        reach = len * axis.coherence[i];
        n = Math.ceil(reach / spacing);
        if (!(n >= 1 && reach <= Math.ceil(len))) {
          out[i] = src[i];
          continue;
        }
        vx = axis.ux[i] * spacing;
        vy = axis.uy[i] * spacing;
        sum = src[i];
        wsum = 1;
        // weights exp(-d^2 / s2) at d = k * spacing, with s2 = reach^2 / 2,
        // without exp() in the loop: wt(k) = wt(k - 1) * a^(2k - 1),
        // a = exp(-spacing^2 / s2)
        a = Math.exp(-2 * spacing * spacing / (reach * reach));
        a2 = a * a;
        wt = 1;
        step = a;
        for (k = 1; k <= n; k++) {
          wt *= step;
          step *= a2;
          sum += wt * (bilinear(src, w, h, x + k * vx, y + k * vy) + bilinear(src, w, h, x - k * vx, y - k * vy));
          wsum += 2 * wt;
        }
        out[i] = sum / wsum;
      }
    }
    return out;
  }

  // The dominant gradient axis of @s, from its structure tensor blurred by
  // @sigma: {ux, uy} unit vectors (with either sign) and coherence (0-1)
  function getGradientAxis(s, w, h, sigma, tmp) {
    var n = s.length;
    var j11 = new Float32Array(n), j12 = new Float32Array(n), j22 = new Float32Array(n);
    // Replace the tensor with the axis and coherence, one pixel at a time.
    var ux = j11, uy = j12, coherence = j22;
    var x, y, i, gx, gy, theta;
    for (y = 0; y < h; y++) {
      for (x = 0; x < w; x++) {
        i = y * w + x;
        gx = (s[y * w + Math.min(w - 1, x + 1)] - s[y * w + Math.max(0, x - 1)]) * 0.5;
        gy = (s[Math.min(h - 1, y + 1) * w + x] - s[Math.max(0, y - 1) * w + x]) * 0.5;
        j11[i] = gx * gx;
        j12[i] = gx * gy;
        j22[i] = gy * gy;
      }
    }
    blurFloatChannel(j11, null, w, h, sigma, tmp);
    blurFloatChannel(j12, null, w, h, sigma, tmp);
    blurFloatChannel(j22, null, w, h, sigma, tmp);
    for (i = 0; i < n; i++) {
      theta = 0.5 * Math.atan2(2 * j12[i], j11[i] - j22[i]);
      coherence[i] = getCoherence(j11[i], j12[i], j22[i]);
      ux[i] = Math.cos(theta);
      uy[i] = Math.sin(theta);
    }
    return {ux: ux, uy: uy, coherence: coherence};
  }

  // Coherence (0-1) of a blurred structure tensor [j11 j12; j12 j22]
  // The blurs leave rounding residues on flat ground (e.g. flat water), which
  // can be negative, so the plain ratio can be far above 1 there, and the
  // length of the kernel of filterAlongAxis() with it.
  function getCoherence(j11, j12, j22) {
    var a11 = j11 > 0 ? j11 : 0, a22 = j22 > 0 ? j22 : 0;
    var tr = a11 + a22;
    return tr > FLAT_TRACE ? Math.min(1, Math.hypot(a11 - a22, 2 * j12) / tr) : 0;
  }

  function bilinear(a, w, h, x, y) {
    var x0, y0, fx, fy, i;
    if (x < 0) x = 0; else if (x > w - 1.001) x = w - 1.001;
    if (y < 0) y = 0; else if (y > h - 1.001) y = h - 1.001;
    if (w < 2 || h < 2) return a[Math.round(y) * w + Math.round(x)];
    x0 = x | 0;
    y0 = y | 0;
    fx = x - x0;
    fy = y - y0;
    i = y0 * w + x0;
    return (a[i] * (1 - fx) + a[i + 1] * fx) * (1 - fy) + (a[i + w] * (1 - fx) + a[i + w + 1] * fx) * fy;
  }

  // Box average over blocks of @f x @f pixels
  function downsample(z, w, h, cells, f) {
    var cw = Math.ceil(w / f), ch = Math.ceil(h / f);
    var elev = new Float32Array(cw * ch);
    var coarseCells = new Float64Array(ch);
    var x, y, dx, dy, sum, count, xx, yy, rows;
    for (y = 0; y < ch; y++) {
      sum = 0;
      rows = 0;
      for (dy = 0; dy < f && y * f + dy < h; dy++) {
        sum += cells[y * f + dy];
        rows++;
      }
      coarseCells[y] = sum / rows * f;
      for (x = 0; x < cw; x++) {
        sum = 0;
        count = 0;
        for (dy = 0; dy < f; dy++) {
          yy = y * f + dy;
          if (yy >= h) break;
          for (dx = 0; dx < f; dx++) {
            xx = x * f + dx;
            if (xx >= w) break;
            sum += z[yy * w + xx];
            count++;
          }
        }
        elev[y * cw + x] = sum / count;
      }
    }
    return {elev: elev, width: cw, height: ch, cells: coarseCells};
  }

  // Cubic B-spline (smoothing, not interpolating) upsampling by @f
  // The weights depend only on a pixel's position within its coarse pixel, so a
  // tile that starts on the coarse grid gets the same weights (computing them
  // from the position in the tile would round differently when 1/@f is inexact)
  function upsample(c, cw, ch, w, h, f) {
    var out = new Float32Array(w * h);
    var phases = getSplinePhases(f);
    var x, y, px, py, x0, y0, i, j, s, row, wx, wy;
    for (y = 0; y < h; y++) {
      py = phases[y % f];
      y0 = Math.floor(y / f) + py.offset;
      wy = py.weights;
      for (x = 0; x < w; x++) {
        px = phases[x % f];
        x0 = Math.floor(x / f) + px.offset;
        wx = px.weights;
        s = 0;
        for (j = 0; j < 4; j++) {
          row = Math.min(ch - 1, Math.max(0, y0 - 1 + j)) * cw;
          for (i = 0; i < 4; i++) {
            s += wy[j] * wx[i] * c[row + Math.min(cw - 1, Math.max(0, x0 - 1 + i))];
          }
        }
        out[y * w + x] = s;
      }
    }
    return out;
  }

  // For each position of a pixel within a coarse pixel: {offset} of the coarse
  // pixel it starts from, and its spline weights
  function getSplinePhases(f) {
    var phases = [], t, offset;
    for (var r = 0; r < f; r++) {
      t = (r + 0.5) / f - 0.5;
      offset = t < 0 ? -1 : 0;
      phases.push({offset: offset, weights: getSplineWeights(t - offset)});
    }
    return phases;
  }

  function getSplineWeights(t) {
    var t2 = t * t, t3 = t2 * t;
    return Float64Array.of((1 - t) * (1 - t) * (1 - t) / 6, (3 * t3 - 6 * t2 + 4) / 6,
      (-3 * t3 + 3 * t2 + 3 * t + 1) / 6, t3 / 6);
  }

  function getSlopeTangents(z, w, h, cells, out = new Float32Array(z.length)) {
    var x, y, gx, gy, c;
    for (y = 0; y < h; y++) {
      c = cells[y];
      for (x = 0; x < w; x++) {
        gx = (z[y * w + Math.min(w - 1, x + 1)] - z[y * w + Math.max(0, x - 1)]) * 0.5 / c;
        gy = (z[Math.min(h - 1, y + 1) * w + x] - z[Math.max(0, y - 1) * w + x]) * 0.5 / c;
        out[y * w + x] = Math.hypot(gx, gy);
      }
    }
    return out;
  }

  function getSlopeDegrees(z, w, h, cells, out) {
    getSlopeTangents(z, w, h, cells, out);
    for (var i = 0; i < out.length; i++) out[i] = Math.atan(out[i]) * 180 / Math.PI;
    return out;
  }

  function getRowCellSizes(grid) {
    var sizes = new Float64Array(grid.height);
    for (var y = 0; y < sizes.length; y++) {
      sizes[y] = Math.sqrt(grid.cellWidths[y] * grid.cellHeights[y]);
    }
    return sizes;
  }

  // A copy of @elev with each invalid pixel given the mean of the valid pixels
  // near it, so that the blurs don't spread nodata values
  function fillInvalidPixels(elev, valid, w, h) {
    var z = Float32Array.from(elev);
    var known, sum, weight, todo, sigma, i;
    if (!valid) return z;
    known = new Uint8Array(z.length);
    todo = 0;
    for (i = 0; i < z.length; i++) {
      if (valid[i]) known[i] = 1;
      else todo++;
    }
    // normalized convolution at growing scales, until every pixel has a value
    for (sigma = 2; todo > 0 && sigma < Math.max(w, h) * 4; sigma *= 2) {
      sum = new Float32Array(z.length);
      weight = new Float32Array(z.length);
      for (i = 0; i < z.length; i++) {
        if (known[i]) {
          sum[i] = z[i];
          weight[i] = 1;
        }
      }
      blurFloatChannel(sum, null, w, h, sigma);
      blurFloatChannel(weight, null, w, h, sigma);
      for (i = 0; i < z.length; i++) {
        if (!known[i] && weight[i] > 1e-6) {
          z[i] = sum[i] / weight[i];
          known[i] = 2;
          todo--;
        }
      }
    }
    return z;
  }

  function smoothstep$1(v, lo, hi) {
    var t = hi > lo ? (v - lo) / (hi - lo) : v >= hi ? 1 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return t * t * (3 - 2 * t);
  }

  // Splitting a grid into overlapping tiles that can be processed separately
  // (e.g. in workers), with the same result as processing the whole grid. A
  // tile's core, columns x0 to x1 and rows y0 to y1 (exclusive), is the part of
  // the grid it is responsible for. Its full extent, xa to xb and ya to yb, adds
  // a margin of the processing's reach on each side where the grid continues.


  // Copies the full extent of @tile from @src, a grid of @width columns
  // (any typed array, one value per pixel)
  function copyTile(src, width, tile) {
    var w = tile.xb - tile.xa;
    var h = tile.yb - tile.ya;
    var out = new src.constructor(w * h);
    var y, i;
    for (y = 0; y < h; y++) {
      i = (tile.ya + y) * width + tile.xa;
      out.set(src.subarray(i, i + w), y * w);
    }
    return out;
  }

  // Copies the core of @src, the result of processing @tile, into @dest, a grid
  // of @width columns
  function pasteTileCore(dest, width, tile, src) {
    var w = tile.xb - tile.xa;
    var coreWidth = tile.x1 - tile.x0;
    var y, i;
    for (y = tile.y0; y < tile.y1; y++) {
      i = (y - tile.ya) * w + tile.x0 - tile.xa;
      dest.set(src.subarray(i, i + coreWidth), y * width + tile.x0);
    }
  }

  // The generalizations of smoothing levels 3-7 (see
  // mapshaper-terrain-smoothing-options.mjs), which build on combing (see
  // mapshaper-terrain-combing.mjs). Both can run on tiles.
  //
  // texture (level 3): an FPS level's result, with some of the detail it
  //   removed combed and added back.
  // sieve (levels 4-7): removes the peaks and pits of the detail (the terrain
  //   minus the structure surface) whose volume is below a threshold, with
  //   volume openings and closings, which leave larger landforms with their
  //   edges; then combs the result. Used on steep terrain, blended with plain
  //   combing on gentle terrain.

  // @opts.method 'sieve' or 'texture'; @opts.scale; other options of each method
  // Returns Float32Array of elevations; invalid pixels keep their values
  function generalizeTerrain(grid, opts) {
    var out = opts.method == 'sieve' ? sieveTerrain(grid, opts) :
      opts.method == 'texture' ? textureTerrain(grid, opts) : null;
    if (!out) throw new Error('Unknown generalization: ' + opts.method);
    return keepInvalidPixels(out, grid);
  }

  function keepInvalidPixels(out, grid) {
    if (grid.valid) {
      for (var i = 0; i < out.length; i++) {
        if (!grid.valid[i]) out[i] = grid.elev[i];
      }
    }
    return out;
  }

  // ---- texture ----

  // @opts.base an FPS level's result, which keeps crests sharp but leaves
  // slopes planar (facets); detail: the share of the detail it removed (z -
  // base), combed at @opts.scale, that is added back, which restores the ribs
  // and gullies of the slopes
  // The base keeps the input's values at invalid pixels (e.g. nodata), so they
  // take the filled elevations, with no detail.
  function textureTerrain(grid, opts) {
    var st = getCombBasis(grid);
    var base = opts.base;
    var combed, i;
    if (grid.valid) {
      base = Float32Array.from(base);
      for (i = 0; i < base.length; i++) {
        if (!grid.valid[i]) base[i] = st.z[i];
      }
    }
    combed = combAroundStructure(st.z, base, grid.width, grid.height, st.cells, opts.scale);
    for (i = 0; i < base.length; i++) combed[i] = base[i] + opts.detail * (combed[i] - base[i]);
    return combed;
  }

  // ---- sieve ----

  // @opts.volume: of the peaks and pits that are removed, in pixels times
  // pixels times the elevation of a pixel's width (scaled by the cube of
  // @opts.scale). The sieve works on elevations rounded to this step.
  var SIEVE_QUANTUM = 0.01;
  // @opts.blend (a comb scale): the sieved terrain is used on steep slopes, and
  // plain combing at that scale on gentle ones, where the sieve removes low
  // landforms that stand out from their surroundings. Slopes in degrees: the
  // mean steepness of the exaggerated structure surface within about
  // slopeSigma pixels, which tells mountains from lowlands (unlike the slope of
  // a blurred surface, it doesn't vanish on crests and valley floors).
  var SIEVE_BLEND = {slopes: [8, 20], slopeSigma: 40};

  // The sieve works on fixed blocks of the whole grid, each with a margin
  // (times @opts.scale), and keeps the result in the block; so its result
  // doesn't depend on tiling. A landform that reaches past the margin can be cut
  // short, and removed; at this margin, the result differs from sieving the
  // whole grid by more than 1 cm at under 0.2% of pixels (and at most about
  // 1 m), on 5-30 m DEMs.
  var SIEVE_BLOCK = 768, SIEVE_MARGIN = 180;

  // The sieve in four stages, which can run on tiles: the structure surface,
  // the steepness of the blend (getSieveStructure() computes both), the sieved terrain
  // (sieveAroundStructure()), and the combed, and blended, result
  // (combSieved()). A tile's grid needs .filled (see getCombInput() in
  // mapshaper-hillshade-stages.mjs), .origin and .core. The sieve and the
  // combing of the sieved terrain are skipped where all the terrain within
  // their reach is gentle, and the plain combing where it is all steep.
  // The landforms that the sieve keeps keep their fine texture and their
  // ragged edges (contours of the rough detail), which shade as welts.
  // Combing removes both, and the sieve has removed the small landforms that
  // combing alone would keep.
  function sieveTerrain(grid, opts) {
    var st = getSieveStructure(grid, opts);
    var sieved = sieveAroundStructure(grid, st.S, st.steepness, opts);
    return combSieved(grid, st.S, st.steepness, sieved, opts);
  }

  // Returns {S, steepness}: steepness is the weight of the sieved terrain in
  // the blend, from 0 (gentle) to 1 (steep)
  function getSieveStructure(grid, opts) {
    var st = getCombStructure(grid, opts.scale);
    return {S: st.S, steepness: getSteepness(st.S, grid.width, grid.height, st.cells, opts.exaggeration)};
  }

  // @S, @steepness from getSieveStructure()
  // Returns the sieved terrain, within the blocks that meet the core of the
  // tile and are not skipped (the rest is @S)
  function sieveAroundStructure(grid, S, steepness, opts) {
    var w = grid.width, h = grid.height, s = opts.scale;
    var st = getCombBasis(grid);
    var out = Float32Array.from(S), work;
    var origin = grid.origin || {x: 0, y: 0};
    var core = grid.core || {x0: 0, y0: 0, x1: w, y1: h};
    var B = SIEVE_BLOCK, M = getSieveMargin(s), R = getCombAroundReach(s);
    var bx, by, x0, y0, x1, y1, cell, volume, win, x, y, i;
    for (by = Math.floor((origin.y + core.y0) / B) * B - origin.y; by < core.y1; by += B) {
      for (bx = Math.floor((origin.x + core.x0) / B) * B - origin.x; bx < core.x1; bx += B) {
        x0 = Math.max(0, bx);
        y0 = Math.max(0, by);
        x1 = Math.min(w, bx + B);
        y1 = Math.min(h, by + B);
        if (!anyAbove(steepness, w, Math.max(0, x0 - R), Math.max(0, y0 - R),
          Math.min(w, x1 + R), Math.min(h, y1 + R), 0)) continue;
        cell = st.cells[(y0 + y1 - 1) >> 1];
        volume = opts.volume * s * s * s * cell / SIEVE_QUANTUM;
        if (!work) work = getSieveWorkspace(Math.min(w, B + 2 * M), Math.min(h, B + 2 * M));
        win = sieveWindow(st.z, S, w, Math.max(0, x0 - M), Math.max(0, y0 - M),
          Math.min(w, x1 + M), Math.min(h, y1 + M), volume, work);
        for (y = y0; y < y1; y++) {
          for (x = x0; x < x1; x++) {
            i = y * w + x;
            out[i] = S[i] + win.q[(y - win.ya) * win.w + x - win.xa] * SIEVE_QUANTUM;
          }
        }
      }
    }
    return out;
  }

  // @S, @steepness, @sieved from getSieveStructure() and sieveAroundStructure()
  // Only the core of a tile is used. Each comb needs its own margin around
  // the pixels that use it. No steepness grid means entirely gentle terrain.
  function combSieved(grid, S, steepness, sieved, opts, margin = 0) {
    var w = grid.width, h = grid.height;
    var core = grid.core || {x0: 0, y0: 0, x1: w, y1: h};
    var a = steepness && getCombBounds(steepness, w, core, true);
    var b = steepness ? getCombBounds(steepness, w, core, false) : core;
    var cells = getRowCellSizes(grid);
    var steep, gentle, out, x, y, i, j, t;
    if (a) {
      a = padWindow(a, w, h, getCombAroundReach(opts.scale) + margin, 1);
      steep = combAroundStructure(crop(sieved, w, a), crop(S, w, a), a.xb - a.xa, a.yb - a.ya,
        cells.subarray(a.ya, a.yb), opts.scale);
    }
    if (b) {
      b = padWindow(b, w, h, getCombAroundReach(opts.blend) + margin, 1);
      gentle = combGentleWindow(grid, b, cells, opts.blend);
    }
    if (!gentle && steep.length == w * h) return keepInvalidPixels(steep, grid);
    // Start with the gentle result, then replace or blend in steep pixels.
    out = gentle && gentle.length == w * h ? gentle : new Float32Array(w * h);
    if (gentle && gentle !== out) pasteTileCore(out, w, b, gentle);
    if (steep) {
      for (y = a.y0; y < a.y1; y++) {
        j = (y - a.ya) * (a.xb - a.xa) + a.x0 - a.xa;
        for (x = a.x0, i = y * w + x; x < a.x1; x++, i++, j++) {
          t = steepness[i];
          if (t >= 1) out[i] = steep[j];
          else if (t > 0) out[i] += t * (steep[j] - out[i]);
        }
      }
    }
    return keepInvalidPixels(out, grid);
  }

  // Only the coarse FPS needs the outer, aligned margin. Comb the detail
  // on the smaller window, just as we do for the sieved surface.
  function combGentleWindow(grid, b, cells, scale) {
    var w = grid.width;
    var outer = padWindow({x0: b.xa, x1: b.xb, y0: b.ya, y1: b.yb},
      w, grid.height, getStructureReach(scale), getCombAlignment(scale));
    var z = grid.filled || getFilledElevations(grid) || grid.elev;
    var S = getStructureSurface(crop(z, w, outer), outer.xb - outer.xa, outer.yb - outer.ya,
      cells.subarray(outer.ya, outer.yb), scale);
    var inner = {xa: b.xa - outer.xa, xb: b.xb - outer.xa, ya: b.ya - outer.ya, yb: b.yb - outer.ya};
    return combAroundStructure(crop(z, w, b), crop(S, outer.xb - outer.xa, inner),
      b.xb - b.xa, b.yb - b.ya, cells.subarray(b.ya, b.yb), scale);
  }

  function crop(src, width, tile) {
    return (tile.xb - tile.xa) * (tile.yb - tile.ya) == src.length ? src : copyTile(src, width, tile);
  }

  // Bounding box of the core pixels that use this comb.
  function getCombBounds(weights, w, core, steep) {
    var x0 = core.x1, x1 = core.x0, y0 = core.y1, y1 = core.y0;
    for (var y = core.y0; y < core.y1; y++) {
      for (var x = core.x0, i = y * w + x; x < core.x1; x++, i++) {
        if (steep ? weights[i] > 0 : !(weights[i] >= 1)) {
          if (x < x0) x0 = x;
          if (x >= x1) x1 = x + 1;
          if (y < y0) y0 = y;
          y1 = y + 1;
        }
      }
    }
    return x0 < x1 ? {x0, x1, y0, y1} : null;
  }

  // The enclosing tile already starts on the plain comb's coarse grid.
  function padWindow(bounds, w, h, reach, align) {
    var {x0, x1, y0, y1} = bounds;
    return {
      x0, x1, y0, y1,
      xa: Math.max(0, Math.floor((x0 - reach) / align) * align), xb: Math.min(w, x1 + reach),
      ya: Math.max(0, Math.floor((y0 - reach) / align) * align), yb: Math.min(h, y1 + reach)
    };
  }

  function getSieveMargin(scale) {
    return Math.ceil(SIEVE_MARGIN * scale);
  }

  // Shared by both passes of every window of one tile. Even at level 7 a
  // window is at most 1022 x 1022, so integer pixel counts fit in Uint32.
  function getSieveWorkspace(w, h) {
    var n = (w + 2) * (h + 2);
    return {
      q: new Int32Array(n), order: new Int32Array(w * h),
      parent: new Int32Array(n), full: new Uint8Array(n),
      area: new Uint32Array(n), sum: new Float64Array(n)
    };
  }

  // Volume opening and closing of the quantized detail in xa-xb, ya-yb
  // Returns {q, w, xa, ya}: the window, with the border of volumeOpening(), of
  // width w, starting at xa, ya
  function sieveWindow(z, S, w, xa, ya, xb, yb, volume, work) {
    var ww = xb - xa + 2, hh = yb - ya + 2, win = work.q, y, i, j, end;
    for (y = ya; y < yb; y++) {
      j = (y - ya + 1) * ww + 1;
      end = y * w + xb;
      for (i = y * w + xa; i < end; i++) win[j++] = Math.round((z[i] - S[i]) / SIEVE_QUANTUM);
    }
    // Each opening negates its result: the second is a closing.
    volumeOpening(win, ww, hh, volume, work);
    volumeOpening(win, ww, hh, volume, work);
    return {q: win, w: ww, xa: xa - 1, ya: ya - 1};
  }

  // The weight of the sieved terrain in the blend: 0 where the slope of @S is
  // gentle, 1 where it is steep
  function getSteepness(S, w, h, cells, exaggeration) {
    var zf = exaggeration > 0 ? exaggeration : 1, p = SIEVE_BLEND;
    var t = blurFloatChannel(getSlopeTangents(S, w, h, cells), null, w, h, p.slopeSigma);
    for (var i = 0; i < t.length; i++) {
      t[i] = smoothstep(Math.atan(t[i] * zf) * 180 / Math.PI, p.slopes[0], p.slopes[1]);
    }
    return t;
  }

  // whether any value of @a in the rectangle xa-xb, ya-yb is above @v
  function anyAbove(a, w, xa, ya, xb, yb, v) {
    for (var y = ya; y < yb; y++) {
      for (var i = y * w + xa, end = y * w + xb; i < end; i++) {
        if (a[i] > v) return true;
      }
    }
    return false;
  }

  var DX8 = [1, 1, 0, -1, -1, -1, 0, 1];
  var DY8 = [0, 1, 1, 1, 0, -1, -1, -1];

  // Lowers each peak of @q whose volume above its level is below @volume to the
  // highest level at which its connected region (8-neighbors) has at least that
  // volume (union-find, after Meijster and Wilkinson)
  // @q has an unused one-pixel border (so neighbors need no bounds checks).
  // Replaces its interior with the negative of the opened surface.
  function volumeOpening(q, w, h, volume, work) {
    var n = w * h;
    var order = sortInterior(q, w, h, work.order);
    var parent = work.parent.fill(-1, 0, n);
    var area = work.area, sum = work.sum;
    var full = work.full.fill(0, 0, n);
    var offsets = Int32Array.from(DX8, function(dx, d) { return DY8[d] * w + dx; });
    var k, pix, d, nb, r, level;
    for (k = order.length - 1; k >= 0; k--) {
      pix = order[k];
      level = q[pix];
      parent[pix] = pix;
      area[pix] = 1;
      sum[pix] = level;
      for (d = 0; d < 8; d++) {
        nb = pix + offsets[d];
        if (parent[nb] < 0) continue;
        r = findRoot(parent, nb);
        if (r == pix) continue;
        if (q[r] == level || !full[r] && sum[r] - area[r] * level < volume) {
          parent[r] = pix;
          area[pix] += area[r];
          sum[pix] += sum[r];
          if (full[r]) full[pix] = 1;
        } else {
          full[pix] = 1;
        }
      }
    }
    // In reverse visitation order parents have already been reconstructed.
    for (k = 0; k < order.length; k++) {
      pix = order[k];
      q[pix] = parent[pix] == pix ? -q[pix] : q[parent[pix]];
    }
  }

  function findRoot(parent, i) {
    var root = i, next;
    while (parent[root] != root) root = parent[root];
    while (parent[i] != root) {
      next = parent[i];
      parent[i] = root;
      i = next;
    }
    return root;
  }

  // Indices of @q, without its border of a pixel, in ascending order of value
  // (and of index, among equal values)
  function sortInterior(q, w, h, indices) {
    var min = Infinity, max = -Infinity, x, y, i, k;
    for (y = 1; y < h - 1; y++) {
      for (x = 1, i = y * w + 1; x < w - 1; x++, i++) {
        if (q[i] < min) min = q[i];
        if (q[i] > max) max = q[i];
      }
    }
    var counts = new Int32Array(max - min + 2);
    var order = indices.subarray(0, (w - 2) * (h - 2));
    for (y = 1; y < h - 1; y++) {
      for (x = 1, i = y * w + 1; x < w - 1; x++, i++) counts[q[i] - min + 1]++;
    }
    for (k = 1; k < counts.length; k++) counts[k] += counts[k - 1];
    for (y = 1; y < h - 1; y++) {
      for (x = 1, i = y * w + 1; x < w - 1; x++, i++) order[counts[q[i] - min]++] = i;
    }
    return order;
  }

  function smoothstep(v, lo, hi) {
    var t = (v - lo) / (hi - lo) ;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return t * t * (3 - 2 * t);
  }

  // The two stages of -hillshade that take nearly all of its time: smoothing
  // the terrain, and shading it. Their inputs are plain objects and typed
  // arrays, so they can run in workers (see mapshaper-hillshade-worker.mjs), on
  // overlapping tiles of the grid.
  //
  // A grid, or a tile of one, is {elev, valid, sea, width, height, cellWidths,
  // cellHeights, origin}: Float32Array elevations, an optional Uint8Array of
  // valid pixels, an optional Uint8Array of flattened sea pixels (see
  // flattenSeaElevations()), the ground size of a pixel in each row (in
  // elevation units), and for a tile, its position {x, y} in the whole grid.
  // This module imports only pure raster modules, to keep the worker small.

  // Experimental lighting parameters, in raster pixels
  var LIGHT_ADJUSTMENT_SIGMA = 10;
  // At 24, the floors of canyons wider than about 50 pixels saw most of the sky
  var SKY_RADIUS = 48;
  // Terrain is shaded at this multiple of the exaggeration: the tones of
  // getAmbientTones() have less contrast than those of the tone curve
  var AMBIENT_EXAGGERATION = 2;
  // for settings without textureMaxScale (see getTextureMaxScale())
  var DEFAULT_TEXTURE_MAX_SCALE = 24;
  // Overlap of tiles beyond the computed reach of a stage
  var REACH_MARGIN = 2;

  function runHillshadeStage(task) {
    if (task.stage == 'smooth') return smoothTerrain(task.grid, task.settings);
    if (task.stage == 'comb') return {elev: combSmoothedTerrain(task.grid, task.settings)};
    if (task.stage == 'structure') return {elev: getCombStructure(task.grid, task.settings.comb.scale).S};
    if (task.stage == 'steepness') {
      var grid = task.grid;
      return {steepness: getSteepness(grid.structure, grid.width, grid.height, getRowCellSizes(grid), task.settings.exaggeration)};
    }
    if (task.stage == 'sieve') {
      return {elev: sieveAroundStructure(task.grid, task.grid.structure, task.grid.steepness, getCombOptions(task.settings))};
    }
    if (task.stage == 'shade') return {tones: shadeTerrain(task.grid, task.settings)};
    if (task.stage == 'fields') return computeShadingFields(task.grid, task.settings);
    if (task.stage == 'texture') return {texture: computeTextureField(task.grid, task.settings)};
    if (task.stage == 'shadow') return {shadow: computeShadowField(task.grid, task.settings)};
    throw new Error('Unknown hillshade stage: ' + task.stage);
  }

  // @s.fps FPS options (featurePreservingSmooth() and getSlopeThresholds()), and
  //   preBlur: radius in pixels of a blur before FPS, as in -blur (0 for none)
  // @s.refinement options of the full-resolution pass of two-level smoothing
  // @s.exaggeration
  // @s.minElevation optional; elevations were raised to it before smoothing
  // Returns {elev, thresholds}: thresholds are the per-pixel FPS thresholds of
  //   dynamic smoothing, or null
  function smoothTerrain(grid, s) {
    var valid = grid.valid, w = grid.width, h = grid.height;
    var thresholds = null, fps = s.fps, out;
    var elev = fps.preBlur > 0 ? blurElevations(grid.elev, valid, w, h, fps.preBlur) : grid.elev;
    if (fps.spread > 0) {
      thresholds = getSpreadThresholds(elev, valid, w, h, grid.cellWidths, grid.cellHeights,
        s.exaggeration, {
          min: fps.minThreshold,
          max: fps.threshold,
          factor: fps.spread,
          spreadRadius: fps.spreadRadius
        });
      fps = Object.assign({}, fps, {thresholds: thresholds});
    } else if (fps.minThreshold > 0) {
      thresholds = getSlopeThresholds(elev, valid, w, h, grid.cellWidths, grid.cellHeights,
        s.exaggeration, {
          min: fps.minThreshold,
          max: fps.threshold,
          slopeFactor: fps.slopeFactor,
          slopeRadius: fps.slopeRadius
        });
      fps = Object.assign({}, fps, {thresholds: thresholds});
    }
    out = fps.levels == 2 ?
      twoLevelSmooth(elev, valid, w, h, grid.cellWidths, grid.cellHeights, s.exaggeration, fps, s.refinement) :
      featurePreservingSmooth(elev, valid, w, h, grid.cellWidths, grid.cellHeights, s.exaggeration, fps);
    if (grid.sea) {
      restoreSeaElevations(out, grid.elev, grid.sea);
    } else if (s.minElevation != null) {
      restoreLowElevations(out, grid.elev, valid, s.minElevation);
    }
    return {elev: out, thresholds: s.keepThresholds === false ? null : thresholds};
  }

  // Invalid pixels keep their values
  function blurElevations(elev, valid, w, h, radius) {
    var out = Float32Array.from(elev);
    blurChannelGaussian(out, new Float32Array(out.length), valid ? Float32Array.from(valid) : null, w, h, radius / 2);
    if (valid) {
      for (var i = 0; i < out.length; i++) {
        if (!valid[i]) out[i] = elev[i];
      }
    }
    return out;
  }

  // The last stage of smoothing levels 3-7 (see getCombStages())
  // @grid.filled for a tile, see getCombInput()
  // @grid.base (level 3), or @grid.structure, @grid.steepness and @grid.sieved
  //   (levels 4-7): the results of the earlier stages. The latter three
  //   are omitted when the entire grid is gentle.
  // @s settings of smoothTerrain(), with comb: {method, scale, ...}
  function combSmoothedTerrain(grid, s) {
    var opts = getCombOptions(s), out;
    if (s.comb.method == 'sieve') {
      out = combSieved(grid, grid.structure, grid.steepness, grid.sieved, opts, REACH_MARGIN);
    } else {
      out = generalizeTerrain(grid, Object.assign(opts, {base: grid.base}));
    }
    if (grid.sea) {
      restoreSeaElevations(out, grid.elev, grid.sea);
    } else if (s.minElevation != null) {
      restoreLowElevations(out, grid.elev, grid.valid, s.minElevation);
    }
    return out;
  }

  function getCombOptions(s) {
    return Object.assign({exaggeration: s.exaggeration}, s.comb);
  }

  // Smoothing spreads land into a flattened sea, which would shade it
  function restoreSeaElevations(elev, before, sea) {
    for (var i = 0; i < elev.length; i++) {
      if (sea[i]) elev[i] = before[i];
    }
  }

  // @s.lights, @s.azimuth, @s.exaggeration, @s.lowRelief, @s.ambient
  // @s.lightAdjust, @s.aerial, @s.texture: 0 for off
  // @s.aerialRange from getAerialRange() on the whole grid, if @s.aerial > 0
  // @s.minElevation optional
  // @s.style, @s.toneOpts see getHillshadeTones()
  // @s.textureDetail, @s.textureHighlights, @s.textureCurve, @s.textureMaxScale,
  // @s.textureGainSlope
  // @s.shadows: 0 for off, @s.shadowLength, @s.shadowStrength, @s.shadowDiscWidth
  //   (optional, see getShadowDiscWidth())
  // @grid.texture optional texture field from computeTextureField(), which has a
  //   much longer reach than the rest of shading, so it can be computed on
  //   larger tiles
  // @grid.shadow the shadow field of computeShadowField() on the whole grid,
  //   if @s.shadows > 0 and @grid is a tile
  // Returns signed tones (see getHillshadeTones())
  function shadeTerrain(grid, s) {
    return combineShadingFields(computeShadingFields(grid, s), grid, s);
  }

  // The parts of shading that read neighboring pixels, and so take nearly all
  // of its time. They depend only on these settings, so the hillshade panel
  // computes them once and recombines them as other settings change:
  // The shade field: @s.lights, @s.azimuth, @s.exaggeration, @s.lowRelief,
  // @s.lightAdjust. The sky fields: @s.exaggeration. The texture field (see
  // computeTextureField()): @s.textureDetail, @s.textureMaxScale,
  // @s.textureGainSlope, and whether @s.texture is above 0. The shadow field
  // (see computeShadowField()): @s.azimuth, @s.shadowLength, @s.exaggeration,
  // @s.shadowDiscWidth, and whether @s.shadows is above 0. All but the shadow field:
  // @s.minElevation.
  // @s.skipSky optional: leaves out the sky fields, for the hillshade panel
  // Returns {shade, texture, sky, skyEast, skyNorth, shadow}: texture is null
  //   unless @s.texture > 0 (@grid.texture, if given), shadow unless
  //   @s.shadows > 0 (@grid.shadow, if given); shade and the fields of
  //   computeSkyView() are at the exaggeration of shading
  function computeShadingFields(grid, s) {
    var sky = s.skipSky ? null : computeSkyView(grid.elev, grid.valid, grid.width, grid.height,
      grid.cellWidths, grid.cellHeights, s.exaggeration * AMBIENT_EXAGGERATION, SKY_RADIUS);
    return {
      shade: computeShadeField(grid, s),
      texture: s.texture > 0 ? grid.texture || computeTextureField(grid, s) : null,
      sky: sky ? sky.sky : null,
      skyEast: sky ? sky.skyEast : null,
      skyNorth: sky ? sky.skyNorth : null,
      shadow: s.shadows > 0 ? grid.shadow || computeShadowField(grid, s) : null
    };
  }

  // The cast shadows of shadows= (see computeCastShadows()), which reach any
  // distance, so they are computed on the whole grid, never in tiles. They are
  // cast by the terrain as shaded, at @s.exaggeration. A sea flattened by
  // min-elevation= gets the shadows of the coast, as flat ground does.
  function computeShadowField(grid, s) {
    return computeCastShadows(grid.elev, grid.valid, grid.width, grid.height,
      grid.cellWidths, grid.cellHeights, s.azimuth, s.shadowLength, s.exaggeration, s.shadowDiscWidth);
  }

  // The shade field of computeShadingFields()
  // @offsets optional, from getLightOffsets()
  function computeShadeField(grid, s, offsets) {
    return computeHillshade(grid.elev, grid.valid, grid.width, grid.height, grid.cellWidths,
      grid.cellHeights, s.lights, s.exaggeration * AMBIENT_EXAGGERATION,
      getLightOffsets(grid, s) , s.lowRelief);
  }

  function getLightOffsets(grid, s) {
    return s.lightAdjust > 0 ? computeLightAdjustment(grid.elev, grid.valid, grid.width,
      grid.height, s.azimuth, s.lightAdjust, LIGHT_ADJUSTMENT_SIGMA) : null;
  }

  // The texture field of computeShadingFields(), at exaggeration 1: it is
  // proportional to the exaggeration, which combineShadingFields() applies
  function computeTextureField(grid, s) {
    var land = getLandMask(grid, s);
    var maxScale = getTextureScaleSetting(s);
    var texture = computeTextureShading(grid.elev, land, grid.width, grid.height,
      getRowCellSizes(grid), 1, s.textureDetail, maxScale, grid.origin);
    if (s.textureGainSlope > 0) {
      applyTextureGain(texture, grid.elev, land, grid.width, grid.height, grid.cellWidths,
        grid.cellHeights, s.textureGainSlope, maxScale);
    }
    return texture;
  }

  function getTextureScaleSetting(s) {
    return s.textureMaxScale > 0 ? s.textureMaxScale : DEFAULT_TEXTURE_MAX_SCALE;
  }

  // Combines the fields of computeShadingFields() into signed tones, pixel by
  // pixel, apart from removeThinHighlights(), which reaches one pixel. The
  // fields are not modified. Without the sky fields (a draft of the hillshade
  // panel), the terrain is lit as if open to the sky everywhere.
  // @grid the grid the fields were computed on
  function combineShadingFields(fields, grid, s) {
    var valid = grid.valid;
    var land = getLandMask(grid, s);
    var light = combineAmbientLight(Float32Array.from(fields.shade), fields.sky ? fields : null,
      land, s.ambient, s.azimuth, s.shadows > 0 ? fields.shadow : null, s.shadowStrength, s.toneOpts.shadeScale);
    var tones;
    if (s.aerial > 0) {
      applyAerialPerspective(light, grid.elev, valid, s.aerial, s.aerialRange);
    }
    tones = getAmbientTones(light, valid, s.style, s.toneOpts);
    // after the tone curve, so max-opacity= doesn't affect it
    if (s.texture > 0) {
      applyTextureTones(tones, fields.texture, land,
        s.texture, Math.min(1, s.texture * s.textureHighlights), s.textureCurve, s.exaggeration);
    }
    return removeThinHighlights(tones, valid, grid.width, grid.height);
  }

  // a flattened sea stays flat, rather than shading along the coast
  function getLandMask(grid, s) {
    if (grid.sea) return getLandOfSeaMask(grid.sea, grid.valid);
    return s.minElevation != null ? getAboveMinimumMask(grid.elev, grid.valid, s.minElevation) : grid.valid;
  }

  function getLandOfSeaMask(sea, valid) {
    var mask = new Uint8Array(sea.length);
    for (var i = 0; i < sea.length; i++) {
      mask[i] = (!valid || valid[i]) && !sea[i] ? 1 : 0;
    }
    return mask;
  }

  function getAboveMinimumMask(elev, valid, min) {
    var mask = new Uint8Array(elev.length);
    for (var i = 0; i < elev.length; i++) {
      mask[i] = (!valid || valid[i]) && elev[i] > min ? 1 : 0;
    }
    return mask;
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

  // Entry point of www/hillshade-worker.js, which runs the stages of -hillshade
  // on tiles of a grid, as a browser worker or a Node worker thread (see
  // mapshaper-hillshade-runner.mjs). Import only pure modules here: the bundle
  // should stay a small fraction of mapshaper.js, since every worker loads it.

  serveWorkerTasks(runHillshadeStage);

})();
