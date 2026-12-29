(function () {


  var BOX_BLUR_PASSES = 3;

  var MAX_KERNEL_SIGMA = 3;

  function blurChannelGaussian(channel, tmp, weights, width, height, sigma) {
    if (!(sigma > 0)) return channel;
    if (sigma <= MAX_KERNEL_SIGMA) {
      kernelBlur(channel, tmp, weights, width, height, getDiscreteGaussianKernel(sigma));
    } else {
      blurChannel(channel, tmp, weights, width, height, getGaussianBoxWidths(sigma, BOX_BLUR_PASSES));
    }
    return channel;
  }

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

  function blurFloatChannel(channel, weights, width, height, sigma, tmp) {
    if (!(sigma > 0)) return channel;
    if (!tmp) tmp = new Float32Array(width * height);
    blurChannel(channel, tmp, weights, width, height, getGaussianBoxWidths(sigma, BOX_BLUR_PASSES));
    return channel;
  }

  function getBlurReach(sigma) {
    if (!(sigma > 0)) return 0;
    return getGaussianBoxWidths(sigma, BOX_BLUR_PASSES).reduce(function(memo, widthPx) {
      return memo + Math.max(0, Math.floor((widthPx - 1) / 2));
    }, 0);
  }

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

  var LIGHT_FADE = 5;

  function getLightFade(weight) {
    return weight * Math.sin(LIGHT_FADE * Math.PI / 180);
  }

  function fadeLight(v, fade) {
    if (v >= fade) return v;
    return v > -fade ? (v + fade) * (v + fade) / (4 * fade) : 0;
  }

  function computeHillshade(elev, valid, width, height, cellWidths, cellHeights, lights, exaggeration, azimuthOffsets, lowRelief) {
    var out = new Float32Array(width * height);
    var zf = exaggeration > 0 ? exaggeration : 1;
    var gain = lowRelief >= 0 && lowRelief != DEFAULT_LOW_RELIEF ? lowRelief / DEFAULT_LOW_RELIEF - 1 : 0;
    var reliefSlope2 = gain ? Math.pow(getLowReliefSlope(gain), 2) : 0;
    var flat = 0;
    var prepared = lights.map(function(light) {
      var zenith = (90 - light.altitude) * Math.PI / 180;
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
        aspectCos = mag > 0 ? -dzdx / mag : 0;
        aspectSin = mag > 0 ? dzdy / mag : 0;
        sum = 0;
        if (azimuthOffsets) {
          cd = Math.cos(azimuthOffsets[i]);
          sd = Math.sin(azimuthOffsets[i]);
          rc = aspectCos * cd - aspectSin * sd;
          aspectSin = aspectSin * cd + aspectCos * sd;
          aspectCos = rc;
        }
        for (j = 0; j < n; j++) {
          p = prepared[j];
          var v = p.cosZ * cosSlope + p.sinZ * sinSlope * (p.cosAz * aspectCos + p.sinAz * aspectSin);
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

  function getLowReliefSlope(gain) {
    return Math.tan((gain > 0 ? 10 : 30) * Math.PI / 180);
  }

  function getDefaultMaxOpacity(style) {
    return style == 'opaque' ? 1 : DEFAULT_MAX_OPACITY;
  }

  function getDefaultHighlightRatio() {
    return DEFAULT_HIGHLIGHT_RATIO;
  }

  function getToneMaxOpacity(style, opts) {
    var o = opts || {};
    if (style == 'opaque') return 1;
    return o.maxOpacity >= 0 ? Math.min(1, o.maxOpacity) : getDefaultMaxOpacity(style);
  }

  function getToneMaxHighlight(style, opts) {
    var o = opts || {};
    var ratio = style == 'opaque' ? 1 : o.highlightRatio >= 0 ? o.highlightRatio : getDefaultHighlightRatio();
    return Math.min(1, getToneMaxOpacity(style, o) * ratio) * (o.highlightScale >= 0 ? o.highlightScale : 1);
  }

  function restoreLowElevations(elev, before, valid, min) {
    var b;
    for (var i = 0; i < elev.length; i++) {
      if (valid && !valid[i]) continue;
      b = before[i];
      elev[i] = b <= min ? min : Math.max(elev[i], min + (b - min) / 2);
    }
  }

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
      axis = 90 - 0.5 * Math.atan2(2 * b, a - c) * 180 / Math.PI;
      delta = ((axis - azimuth) % 180 + 270) % 180 - 90;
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

  function getHorizonSteps(radius) {
    var steps = [];
    var k = 1;
    while (k <= radius) {
      steps.push(k);
      k = k < 4 ? k + 1 : Math.ceil(k * 1.4);
    }
    return steps;
  }

  var SKY_SHARE = 0.45;
  var SKY_DIRECTIONS = 16;
  var SKY_TILT = 0.6;
  var AMBIENT_MAX_LIGHT = 1.25;
  var AMBIENT_DARK_L = getGrayLightness(74);
  var AMBIENT_FLAT_L = getGrayLightness(215);
  var TONE_DARK_L = getGrayLightness(104);
  var TONE_LIGHT_L = 1;
  var AMBIENT_TOP_L = TONE_LIGHT_L;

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

  function getHorizonSampleDistance(p, dir, cw, ch, zf) {
    return p.k * (Math.sqrt(dir.x * dir.x * cw * cw + dir.y * dir.y * ch * ch) / zf);
  }

  function hasInvalidPixel(valid) {
    for (var i = 0; i < valid.length; i++) {
      if (!valid[i]) return true;
    }
    return false;
  }

  var SKY_BAND_ROWS = 32;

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

  function getSkySliceAtTangent(dn, nz, tan) {
    var c2 = 1 / (1 + tan * tan);
    return dn * ((Math.PI / 2 - Math.atan(tan)) / 2 - tan * c2 / 2) + nz * c2 / 2;
  }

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

  var AMBIENT_HIGHLIGHT_KNEE = 0.6;
  var AMBIENT_SHADOW_KNEE = 0.6;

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

  function getGrayLightness(gray) {
    var c = gray / 255;
    return Math.cbrt(c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  }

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

  function getAerialRange(elev, valid) {
    return getElevationPercentiles(elev, valid, 0.02, 0.98);
  }

  function computeTextureShading(elev, valid, width, height, cellSizes, exaggeration, alpha, maxSigma, origin) {
    var out = new Float32Array(width * height);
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

  function getReducedTextureSigma(sigma, factor) {
    return Math.sqrt(sigma * sigma - (factor * factor - 1) / 12) / factor;
  }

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

  var TEXTURE_MIN_REDUCED_SIGMA = 4;

  var TEXTURE_MIN_SCALE = 0.7;
  var TEXTURE_SCALE = 0.125;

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
  var TEXTURE_GAIN_RADIUS = 0.5;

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

  var TEXTURE_DEPTH = 0.75;
  var TEXTURE_CURVE_REF = 0.3;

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

  function computeCastShadows(elev, valid, width, height, cellWidths, cellHeights, azimuth, lengthRatio, exaggeration, discWidth) {
    var n = width * height;
    var out = new Float32Array(n);
    var dist = new Float32Array(n);
    var a = azimuth * Math.PI / 180;
    var tx = -Math.sin(a), ty = Math.cos(a);
    var tanMid = 1 / lengthRatio;
    var mid = Math.atan(tanMid), disc = SHADOW_DISC_RADIUS * Math.PI / 180;
    var across = Math.max(disc, (discWidth || 0) * Math.PI / 180);
    var tanLow = Math.max(tanMid * SHADOW_MIN_LOW, Math.tan(mid - disc));
    var maxTan = Math.tan(Math.PI / 2 * 0.999);
    var tanHigh = Math.tan(Math.min(mid + disc, Math.PI / 2 * 0.999));
    var zf = exaggeration > 0 ? exaggeration : 1;
    var t = Math.min(Math.tan(across), MAX_SHADOW_SPREAD);
    var byDistance = across > disc;
    if (byDistance) {
      tanLow = Math.min(tanLow, tanMid / (1 + t));
      tanHigh = Math.max(tanHigh, t < 0.5 ? Math.min(maxTan, tanMid / ((1 + t) * (1 - 2 * t))) : maxTan);
    }
    var cotLow = 1 / tanLow, cotSpan = cotLow - 1 / tanHigh;
    var byColumns = Math.abs(tx) >= Math.abs(ty);
    var lines = byColumns ? width : height;
    var len = byColumns ? height : width;
    var shift = byColumns ? ty / Math.abs(tx) : tx / Math.abs(ty);
    var dir = byColumns ? (tx > 0 ? 1 : -1) : (ty > 0 ? 1 : -1);
    var span = tanHigh - tanLow;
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

  function spreadShadowsAcross(shadow, dist, valid, width, height, cellWidths, cellHeights, tx, ty, spread) {
    var out = new Float32Array(shadow.length);
    var cw0 = cellWidths[height >> 1], ch0 = cellHeights[height >> 1];
    var ax = -ty * ch0 / cw0, ay = tx * cw0 / ch0;
    var byRows = Math.abs(ax) >= Math.abs(ay);
    var steps = byRows ? width : height, across = byRows ? height : width;
    var slope = byRows ? ay / ax : ax / ay;
    var offsets = new Int32Array(steps);
    var minOffset = 0, maxOffset = 0;
    var len = steps;
    var lineIndex = new Int32Array(len), lineRow = new Int32Array(len);
    var dc = new Float64Array(len + 1), dl = new Float64Array(len + 1), dn = new Int32Array(len + 1);
    var ps = new Float64Array(len + 1), psj = new Float64Array(len + 1);
    var pv = new Float64Array(len + 1), pvj = new Float64Array(len + 1);
    var dwc = new Float64Array(len + 1), dwl = new Float64Array(len + 1);
    var drc = new Float64Array(len + 1), drl = new Float64Array(len + 1);
    var lineShadow = new Float64Array(len), lineRadius = new Float64Array(len), lineValid = new Uint8Array(len);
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

  function addTent(dc, dl, c, q, lo, j, hi) {
    var a = c * (1 - q * j), b = c * (1 + q * j);
    dc[lo] += a;
    dc[j + 1] += b - a;
    dc[hi + 1] -= b;
    dl[lo] += c * q;
    dl[j + 1] -= 2 * c * q;
    dl[hi + 1] += c * q;
  }

  function gatherUnderTent(ps, psj, pv, pvj, j, r, len) {
    var q = 1 / (r + 1);
    var lo = j - Math.min(j, Math.floor(r));
    var hi = j + Math.min(len - 1 - j, Math.floor(r));
    return tentSum(ps, psj, lo, j, hi, q) / tentSum(pv, pvj, lo, j, hi, q);
  }

  function tentSum(p, pj, lo, j, hi, q) {
    var left = j * (p[j + 1] - p[lo]) - (pj[j + 1] - pj[lo]);
    var right = (pj[hi + 1] - pj[j + 1]) - j * (p[hi + 1] - p[j + 1]);
    return p[hi + 1] - p[lo] - q * (left + right);
  }

  var SHADOW_DISC_RADIUS = 1;
  var MAX_SHADOW_SPREAD = 0.75;
  var SHADOW_MIN_LOW = 0.25;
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



  var DEFAULT_ROUNDS = 3;
  var DEFAULT_RADIUS = 4;
  var DEFAULT_THRESHOLD = 20;
  var DEFAULT_ITERATIONS = 5;
  var DX = [-1, 0, 1, -1, 1, -1, 0, 1];
  var DY = [-1, -1, -1, 0, 0, 1, 1, 1];


  function getFpsReach(opts) {
    var o = opts || {};
    var rounds = o.rounds >= 0 ? o.rounds : DEFAULT_ROUNDS;
    var radius = o.radius > 0 ? Math.round(o.radius) : DEFAULT_RADIUS;
    var iterations = o.iterations > 0 ? o.iterations : DEFAULT_ITERATIONS;
    return rounds * (radius + iterations + 1);
  }

  function featurePreservingSmooth(elev, valid, width, height, cellWidths, cellHeights, exaggeration, opts) {
    var o = opts || {};
    var rounds = o.rounds >= 0 ? o.rounds : DEFAULT_ROUNDS;
    var radius = o.radius > 0 ? Math.round(o.radius) : DEFAULT_RADIUS;
    var cosT = o.thresholds ? toCosines(o.thresholds) :
      Math.cos((o.threshold > 0 ? o.threshold : DEFAULT_THRESHOLD) * Math.PI / 180);
    var iterations = o.iterations > 0 ? o.iterations : DEFAULT_ITERATIONS;
    var zf = exaggeration > 0 ? exaggeration : 1;
    var z = new Float32Array(elev.length);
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

  function getSlopeThresholds(elev, valid, width, height, cellWidths, cellHeights, exaggeration, o) {
    var slope = getMeanSlope(elev, valid, width, height, cellWidths, cellHeights, exaggeration, o.slopeRadius);
    for (var i = 0; i < slope.length; i++) {
      slope[i] = Math.min(o.max, o.min + o.slopeFactor * slope[i]);
    }
    return slope;
  }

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

  function extrapolate(edge, inner, dist) {
    return edge + (edge - inner) * dist;
  }

  function catmullRom(p0, p1, p2, p3, t) {
    return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 +
      t * (3 * (p1 - p2) + p3 - p0)));
  }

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

  function computeNormals(z, valid, width, height, cellWidths, cellHeights) {
    var n = width * height;
    var nx = new Float32Array(n), ny = new Float32Array(n), nz = new Float32Array(n);
    var x, y, i, ym, yp, xm, xp, row, c, sx, sy, dzdx, dzdy, len;
    for (y = 0; y < height; y++) {
      ym = (y > 0 ? y - 1 : 0) * width;
      yp = (y < height - 1 ? y + 1 : y) * width;
      row = y * width;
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

  function getCliffBreaks(z, valid, width, height, cellWidths, cellHeights) {
    var breaks = null;
    var x, y, i, sx, sy, gx, gy, t;
    for (y = 0; y < height; y++) {
      sx = 1 / cellWidths[y];
      sy = 1 / cellHeights[y];
      for (x = 0, i = y * width; x < width; x++, i++) {
        if (valid && !valid[i]) continue;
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

  function limitRise(planeRise, rise, t) {
    var lim = planeRise * rise <= 0 ? 0 :
      Math.abs(planeRise) < Math.abs(rise) ? planeRise : rise;
    return planeRise + t * (lim - planeRise);
  }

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


  var COARSE_FACTOR = 4;
  var COARSE_FPS = {rounds: 3, threshold: 60, radius: 6};
  var RIB_SIGMA = 6;
  var COMB_LENGTH = 40;
  var COMB_SPACING = 1 / 3;
  var AXIS_SIGMA = 8;
  var POST_SIGMA = 1.5;
  var BROAD_SIGMA = 12;
  var GAIN = 2.2;
  var GENTLE_GAIN = 0.4;
  var GAIN_SLOPES = [6, 20];
  var GAIN_SLOPE_SIGMA = 25;
  var NEUTRAL_SIGMA = 4;
  var COHERENCE_RANGE = [0.2, 0.5];
  var ACROSS_RANGE = [0.3, 0.6];
  var ACROSS_SIGMA = 12;
  var WEIGHT_SIGMA = 8;
  var FLAT_TRACE = 1e-6;

  function getCombStructure(grid, scale) {
    var st = getCombBasis(grid);
    st.S = getStructureSurface(st.z, grid.width, grid.height, st.cells, scale);
    return st;
  }

  function getCombBasis(grid) {
    var z = grid.filled || getFilledElevations(grid) || grid.elev;
    return {z: z, cells: getRowCellSizes(grid)};
  }

  function combAroundStructure(z, S, w, h, cells, scale) {
    return comb(z, S, w, h, cells, scale);
  }

  function getFilledElevations(grid) {
    return grid.valid ? fillInvalidPixels(grid.elev, grid.valid, grid.width, grid.height) : null;
  }

  function getStructureReach(scale) {
    var p = getCombParams(scale);
    return p.factor * (getFpsReach(p.fps) + 4);
  }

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

  function comb(z, S, w, h, cells, scale) {
    var n = z.length;
    var detail = new Float32Array(n);
    var tmp = new Float32Array(n);
    var axis, combed, weights, smooth, slope, i, gain;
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

  function getStructureSurface(z, w, h, cells, scale) {
    var p = getCombParams(scale);
    var f = p.factor;
    var coarse = downsample(z, w, h, cells, f);
    var smoothed = featurePreservingSmooth(coarse.elev, null, coarse.width, coarse.height,
      coarse.cells, coarse.cells, 1, p.fps);
    return upsample(smoothed, coarse.width, coarse.height, w, h, f);
  }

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

  function getGradientAxis(s, w, h, sigma, tmp) {
    var n = s.length;
    var j11 = new Float32Array(n), j12 = new Float32Array(n), j22 = new Float32Array(n);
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

  function pasteTileCore(dest, width, tile, src) {
    var w = tile.xb - tile.xa;
    var coreWidth = tile.x1 - tile.x0;
    var y, i;
    for (y = tile.y0; y < tile.y1; y++) {
      i = (y - tile.ya) * w + tile.x0 - tile.xa;
      dest.set(src.subarray(i, i + coreWidth), y * width + tile.x0);
    }
  }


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


  var SIEVE_QUANTUM = 0.01;
  var SIEVE_BLEND = {slopes: [8, 20], slopeSigma: 40};

  var SIEVE_BLOCK = 768, SIEVE_MARGIN = 180;

  function sieveTerrain(grid, opts) {
    var st = getSieveStructure(grid, opts);
    var sieved = sieveAroundStructure(grid, st.S, st.steepness, opts);
    return combSieved(grid, st.S, st.steepness, sieved, opts);
  }

  function getSieveStructure(grid, opts) {
    var st = getCombStructure(grid, opts.scale);
    return {S: st.S, steepness: getSteepness(st.S, grid.width, grid.height, st.cells, opts.exaggeration)};
  }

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

  function getSieveWorkspace(w, h) {
    var n = (w + 2) * (h + 2);
    return {
      q: new Int32Array(n), order: new Int32Array(w * h),
      parent: new Int32Array(n), full: new Uint8Array(n),
      area: new Uint32Array(n), sum: new Float64Array(n)
    };
  }

  function sieveWindow(z, S, w, xa, ya, xb, yb, volume, work) {
    var ww = xb - xa + 2, hh = yb - ya + 2, win = work.q, y, i, j, end;
    for (y = ya; y < yb; y++) {
      j = (y - ya + 1) * ww + 1;
      end = y * w + xb;
      for (i = y * w + xa; i < end; i++) win[j++] = Math.round((z[i] - S[i]) / SIEVE_QUANTUM);
    }
    volumeOpening(win, ww, hh, volume, work);
    volumeOpening(win, ww, hh, volume, work);
    return {q: win, w: ww, xa: xa - 1, ya: ya - 1};
  }

  function getSteepness(S, w, h, cells, exaggeration) {
    var zf = exaggeration > 0 ? exaggeration : 1, p = SIEVE_BLEND;
    var t = blurFloatChannel(getSlopeTangents(S, w, h, cells), null, w, h, p.slopeSigma);
    for (var i = 0; i < t.length; i++) {
      t[i] = smoothstep(Math.atan(t[i] * zf) * 180 / Math.PI, p.slopes[0], p.slopes[1]);
    }
    return t;
  }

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


  var LIGHT_ADJUSTMENT_SIGMA = 10;
  var SKY_RADIUS = 48;
  var AMBIENT_EXAGGERATION = 2;
  var DEFAULT_TEXTURE_MAX_SCALE = 24;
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

  function restoreSeaElevations(elev, before, sea) {
    for (var i = 0; i < elev.length; i++) {
      if (sea[i]) elev[i] = before[i];
    }
  }

  function shadeTerrain(grid, s) {
    return combineShadingFields(computeShadingFields(grid, s), grid, s);
  }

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

  function computeShadowField(grid, s) {
    return computeCastShadows(grid.elev, grid.valid, grid.width, grid.height,
      grid.cellWidths, grid.cellHeights, s.azimuth, s.shadowLength, s.exaggeration, s.shadowDiscWidth);
  }

  function computeShadeField(grid, s, offsets) {
    return computeHillshade(grid.elev, grid.valid, grid.width, grid.height, grid.cellWidths,
      grid.cellHeights, s.lights, s.exaggeration * AMBIENT_EXAGGERATION,
      getLightOffsets(grid, s) , s.lowRelief);
  }

  function getLightOffsets(grid, s) {
    return s.lightAdjust > 0 ? computeLightAdjustment(grid.elev, grid.valid, grid.width,
      grid.height, s.azimuth, s.lightAdjust, LIGHT_ADJUSTMENT_SIGMA) : null;
  }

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
    if (s.texture > 0) {
      applyTextureTones(tones, fields.texture, land,
        s.texture, Math.min(1, s.texture * s.textureHighlights), s.textureCurve, s.exaggeration);
    }
    return removeThinHighlights(tones, valid, grid.width, grid.height);
  }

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
        try {
          port.post({result: result}, getTransferList(result));
        } catch (e) {
          fail(e);
        }
      }, fail);
    });
    port.post({ready: true});
  }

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


  serveWorkerTasks(runHillshadeStage);

})();
