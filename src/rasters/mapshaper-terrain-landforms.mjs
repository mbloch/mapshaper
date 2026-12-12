import { blurFloatChannel, getBlurReach } from './mapshaper-box-blur';

// Experimental reconstruction on top of the wider 7R control. Decide which
// elongated landforms to keep on a 4-pixel lattice; reconstruct elevations
// on the native grid. Selection uses no lighting, elevation or slope cutoff.
var STEP = 4;
// In lattice cells: guides, cross-section half-width, search either side of
// the coarse axis, and distances for testing continuity along it.
var FINE = 1.25, GUIDE = 2, BACKGROUND = 5, FLANK = 4, SHIFT = 1;
var NEAR = 3, FAR = 7, FOOTPRINT = 2.5;
// Native pixels: modest cross-section blur; half-length of along-axis filter.
var CROSS = 5.5, ALONG = 24;
var FOOTPRINT_MIN = 0.06, FOOTPRINT_FULL = 0.46;

export function getLandformReach(baseReach) {
  // Only the coarse evidence depends on the expensive wide DEM. The local
  // relief estimate and reconstructed profile come directly from the input.
  var spread = FAR + SHIFT + 1 + getBlurReach(FOOTPRINT) + 2; // probes, bilinear lookup and block averaging
  var coarse = getBlurReach(GUIDE) + FLANK + 1;
  var fine = getBlurReach(FINE) + Math.max(FLANK + SHIFT + 1, 2 * getBlurReach(BACKGROUND));
  return Math.max(baseReach + STEP * (coarse + spread), STEP * (fine + spread), ALONG + 1 + getBlurReach(CROSS));
}

// Both inputs are filled DEMs (no nodata holes). @base is also the output.
export function restoreSelectedLandforms(raw, base, w, h) {
  var cw = Math.ceil(w / STEP), ch = Math.ceil(h / STEP), n = cw * ch;
  var coarse = guide(base, w, h, cw, ch, GUIDE);
  var fine = guide(raw, w, h, cw, ch, FINE);
  // Local relief after removing the regional trend. A modest spur on a
  // smooth wall can therefore qualify as well as a crag in rough terrain.
  var relief = blurFloatChannel(fine.slice(), null, cw, ch, BACKGROUND);
  var i, x, y;
  for (i = 0; i < n; i++) relief[i] = Math.abs(fine[i] - relief[i]);
  blurFloatChannel(relief, null, cw, ch, BACKGROUND);

  var score = new Float32Array(n), nx = new Float32Array(n), ny = new Float32Array(n);
  for (y = 0, i = 0; y < ch; y++) {
    for (x = 0; x < cw; x++, i++) {
      var l = Math.max(0, x-1), r = Math.min(cw-1, x+1);
      var t = Math.max(0, y-1)*cw, b = Math.min(ch-1, y+1)*cw;
      var xx = coarse[y*cw+l] + coarse[y*cw+r] - 2*coarse[i];
      var yy = coarse[t+x] + coarse[b+x] - 2*coarse[i];
      var xy = (coarse[b+r] - coarse[b+l] - coarse[t+r] + coarse[t+l]) / 4;
      var tr = xx + yy, gap = Math.hypot(xx-yy, 2*xy);
      var sign = tr < 0 ? 1 : -1; // positive score = convex rib, negative = hollow
      var across = (Math.abs(tr) + gap) / 2, along = Math.abs(Math.abs(tr) - gap) / 2;
      if (across <= 0 || along >= 0.8 * across) continue; // not a distinct axis
      var angle = 0.5 * Math.atan2(2*xy, xx-yy) + (sign > 0 ? Math.PI/2 : 0);
      var u = Math.cos(angle), v = Math.sin(angle);
      nx[i] = u;
      ny[i] = v;
      var pc = sign * prominence(coarse, cw, ch, x, y, u, v);
      var local = Math.max(0.01, relief[i]); // centimetre noise floor, not a terrain threshold
      if (pc <= 0.2 * local) continue;
      // A fine ridge can migrate a little as it broadens. Require the same
      // sign at both scales; a small rib erased on the wide DEM gets no vote.
      var pf = 0;
      for (var s = -SHIFT; s <= SHIFT; s++) {
        pf = Math.max(pf, sign * prominence(fine, cw, ch, x+s*u, y+s*v, u, v));
      }
      if (pf <= 0.6 * local) continue;
      score[i] = sign * ramp(1-along/across, 0.2, 0.75) * ramp(pc/local, 0.2, 0.85) *
        ramp(pf/local, 0.6, 1.8) * ramp(pc/pf, 0.10, 0.34);
    }
  }

  // Test length *before* spreading support onto the flanks. An isolated
  // bump must not qualify just because its immediate neighborhood agrees.
  var weight = new Float32Array(n), axisX = new Float32Array(n), axisY = new Float32Array(n), any = false;
  for (y = 0, i = 0; y < ch; y++) {
    for (x = 0; x < cw; x++, i++) {
      if (!score[i]) continue;
      var ux = nx[i], uy = ny[i], polarity = Math.sign(score[i]);
      var near = 0, far = 0;
      for (var side = -1; side <= 1; side += 2) {
        near += support(score, cw, ch, x-side*NEAR*uy, y+side*NEAR*ux, ux, uy, polarity);
        far += support(score, cw, ch, x-side*FAR*uy, y+side*FAR*ux, ux, uy, polarity);
      }
      var wt = Math.abs(score[i]) * ramp(near, 0.45, 1.35) * ramp(far, 0.35, 1.15);
      if (!wt) continue;
      any = true;
      weight[i] = wt;
      // Doubled angles average axes without cancellation when the sign flips.
      axisX[i] = wt * (ux*ux - uy*uy);
      axisY[i] = wt * 2*ux*uy;
    }
  }
  if (!any) return;
  for (var field of [weight, axisX, axisY]) blurFloatChannel(field, null, cw, ch, FOOTPRINT);
  var profile = blurFloatChannel(raw.slice(), null, w, h, CROSS);
  var taps = [1], norm = 1;
  for (var k = 1; k <= ALONG/4; k++) {
    taps[k] = Math.exp(-0.5 * (4*k / (ALONG/2)) ** 2);
    norm += 2*taps[k];
  }
  for (y = 0, i = 0; y < h; y++) {
    for (x = 0; x < w; x++, i++) {
      var cx = (x+0.5)/STEP-0.5, cy = (y+0.5)/STEP-0.5;
      var mass = sample(weight, cw, ch, cx, cy);
      if (mass <= FOOTPRINT_MIN) continue; // outside selected features: exactly the control
      var a = sample(axisX, cw, ch, cx, cy), b2 = sample(axisY, cw, ch, cx, cy);
      var mix = ramp(mass, FOOTPRINT_MIN, FOOTPRINT_FULL) * ramp(Math.hypot(a,b2)/mass, 0.35, 0.85);
      if (!mix) continue;
      var theta = Math.atan2(b2,a)/2, dx = -4*Math.sin(theta), dy = 4*Math.cos(theta);
      var sum = profile[i];
      for (k = 1; k < taps.length; k++) {
        sum += taps[k] * (sample(profile,w,h,x+k*dx,y+k*dy) + sample(profile,w,h,x-k*dx,y-k*dy));
      }
      // A convex blend with a smoothed input cross-section, not a sharpen or
      // a drawn line. Faces of selected ribs AND gullies acquire definition.
      base[i] += mix * (sum/norm - base[i]);
    }
  }
}

function guide(z, w, h, cw, ch, sigma) {
  var a = new Float32Array(cw*ch);
  for (var y = 0, i = 0; y < h; y += STEP) {
    for (var x = 0; x < w; x += STEP, i++) {
      var endX = Math.min(w,x+STEP), endY = Math.min(h,y+STEP), sum = 0;
      for (var yy = y; yy < endY; yy++) {
        for (var xx = x; xx < endX; xx++) sum += z[yy*w+xx];
      }
      a[i] = sum / ((endY-y)*(endX-x));
    }
  }
  return blurFloatChannel(a, null, cw, ch, sigma);
}

// Relief above the chord between two shoulders (below for a hollow).
// Unlike elevation or slope this is unchanged by adding a planar trend.
function prominence(z,w,h,x,y,u,v) {
  return sample(z,w,h,x,y) - 0.5*(sample(z,w,h,x-FLANK*u,y-FLANK*v) + sample(z,w,h,x+FLANK*u,y+FLANK*v));
}

function support(score,w,h,x,y,u,v,sign) {
  var best = 0;
  for (var s = -SHIFT; s <= SHIFT; s++) best = Math.max(best,sign*sample(score,w,h,x+s*u,y+s*v));
  return best;
}

function sample(z,w,h,x,y) {
  x = Math.max(0,Math.min(w-1,x));
  y = Math.max(0,Math.min(h-1,y));
  var l = Math.floor(x), t = Math.floor(y), dx = x-l, dy = y-t;
  var r = Math.min(l+1,w-1), b = Math.min(t+1,h-1);
  return (1-dy)*((1-dx)*z[t*w+l]+dx*z[t*w+r]) + dy*((1-dx)*z[b*w+l]+dx*z[b*w+r]);
}

function ramp(x,lo,hi) {
  var t = Math.max(0,Math.min(1,(x-lo)/(hi-lo)));
  return t*t*(3-2*t);
}
