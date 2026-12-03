import { blurFloatChannel, getBlurReach } from './mapshaper-box-blur';

// Shaded relief from an elevation grid, and the terrain generalization that
// goes with it. Everything here works on plain typed arrays, one value per
// pixel, so it can be tested directly and run in workers (see
// mapshaper-hillshade-stages.mjs).
//
// @valid  optional Uint8Array, 0 for pixels without an elevation; null when
//   every pixel is valid

export var DEFAULT_AZIMUTH = 315;
export var DEFAULT_ALTITUDE = 45;
export var DEFAULT_MAX_OPACITY = 0.55;
export var DEFAULT_GAMMA = 1;
export var DEFAULT_LOW_RELIEF = 0.5;
export var DEFAULT_HIGHLIGHT_RATIO = 1;
// Where the shadow style's tone curve puts flat ground, as a share of the
// lightness from full shadow to the brightest highlight (see getToneCurves()).
// Fixed, so that highlights= and max-opacity= scale the tones without
// changing the curve's shape.
var SHADOW_STYLE_BASE_POSITION = 2 / 3;

export var DEFAULT_LIGHTING = 'balanced';

// The lights of each lighting= scheme, as [azimuth relative to the main
// light, weight, optional altitude as a share of the main light's]
var LIGHTING_SCHEMES = {
  // side lights balanced around the main light, so that slopes turned the
  // same amount either way from it get the same light. Their blend comes from
  // higher up than the main light, so steep walls facing the light get a
  // little less light than flat ground; with the sky's share of the light (see
  // combineAmbientLight()), this no longer draws a strong dark line around the
  // tops of mesas.
  balanced: [[-90, 0.1], [-45, 0.2], [0, 0.3], [45, 0.2], [90, 0.1]],
  hard: [[0, 1]],
  // balanced's side lights, without its main light: their blend comes from
  // the main light's azimuth, but from higher up still, so steep slopes facing
  // the light get more tone, slopes facing away get more light, and canyons
  // look deeper
  soft: [[-90, 0.1], [-45, 0.2], [45, 0.2], [90, 0.1]]
};

// Light falls off over this many degrees as a surface turns away from it,
// like light from a source of some width; light that stopped at once would
// crease the shading, which shows as seams on smooth slopes
var LIGHT_FADE = 5;

export function getLightingSchemeNames() {
  return Object.keys(LIGHTING_SCHEMES);
}

// @lighting name of a scheme, or a list of lights for experimenting with:
//   comma-separated azimuth:weight[:altitude] entries, with azimuths relative
//   to the main light and altitude defaulting to @altitude
//   (e.g. -45:0.3,0:0.4,45:0.3)
// Returns null if @lighting is invalid
export function getHillshadeLights(azimuth, altitude, lighting) {
  var az = azimuth == null ? DEFAULT_AZIMUTH : azimuth;
  var alt = altitude == null ? DEFAULT_ALTITUDE : altitude;
  var name = lighting || DEFAULT_LIGHTING;
  var scheme = Object.prototype.hasOwnProperty.call(LIGHTING_SCHEMES, name) ?
    LIGHTING_SCHEMES[name] : null;
  var lights = scheme || parseLighting(name);
  return lights ? lights.map(function(o) {
    var lightAlt = o.length < 3 ? alt : scheme ? Math.min(90, alt * o[2]) : o[2];
    return {azimuth: az + o[0], altitude: lightAlt, weight: o[1]};
  }) : null;
}

function parseLighting(str) {
  var lights;
  lights = String(str).split(',').map(function(entry) {
    var parts = entry.split(':');
    var nums = parts.map(function(s) { return s.trim() === '' ? NaN : Number(s); });
    var ok = (parts.length == 2 || parts.length == 3) && nums.every(isFinite) &&
      nums[1] > 0 && (parts.length == 2 || nums[2] >= 0 && nums[2] <= 90);
    return ok ? nums : null;
  });
  return lights.every(Boolean) ? lights : null;
}

// Relief flattens out as pixels grow, so small-scale maps need more vertical
// exaggeration to read: none at 50 m per pixel, about 4.5 at 1 km.
// The shade of the brightest slope, usually the one facing the blend of
// @lights (flat ground is 1): 1 / sin(altitude) for a single light. A blend
// lights no slope as fully as one light can, so at 45 degrees the default
// lights top out at about 1.21, rather than 1.41. When lights oppose each
// other, a slope turned from the blend can be brighter, because the lights it
// turns away from give no negative light, so the brightest slope is also
// searched for.
export function getHillshadeMaxShade(lights) {
  return Math.max(getBlendedMaxShade(lights), getSearchedMaxShade(lights));
}

// For the shadow style, whose flat ground is clear at any altitude: the share
// of the full highlight that the brightest slope gets. The slopes brighter
// than flat ground are those within about 90 - altitude degrees of the light,
// so a light higher than DEFAULT_ALTITUDE would put the full highlight on a
// small, sharp spot. Scaling it down by that angle keeps the highlights'
// falloff as gradual as at DEFAULT_ALTITUDE.
// @maxShade getHillshadeMaxShade() of the lights
// @refMaxShade the same, with the lights at DEFAULT_ALTITUDE
export function getHillshadeHighlightScale(maxShade, refMaxShade) {
  var angle = Math.acos(1 / Math.max(1, maxShade));
  var ref = Math.acos(1 / Math.max(1, refMaxShade));
  return ref > 0 && angle < ref ? angle / ref : 1;
}

// For the opaque style: the factor that makes a slope's tone a function of
// its angle to the light alone, the same function at every altitude, so that
// the highlights cover the same range of slopes. computeHillshade() divides
// by the light on flat ground; this rescales it to the light on flat ground
// at DEFAULT_ALTITUDE, relative to the brightest slope. So flat ground gets
// the base color at DEFAULT_ALTITUDE, and moves along the ramp from the
// shadow color to the highlight color as the light rises: a high light
// lights flat ground nearly as well as the slope facing it.
// Use with the tone curve of @refMaxShade.
// @maxShade getHillshadeMaxShade() of the lights
// @refMaxShade the same, with the lights at DEFAULT_ALTITUDE
export function getOpaqueShadeScale(maxShade, refMaxShade) {
  return maxShade > 0 ? refMaxShade / maxShade : 1;
}

// Searches slopes and aspects in 1 degree steps, then 0.05 degree steps
// around the brightest
function getSearchedMaxShade(lights) {
  var shade = getPlaneShadeFunction(lights);
  if (!shade) return 1;
  var best = {max: 1, slope: 0, aspect: 0};
  var search = function(slope0, slope1, aspect0, aspect1, step) {
    var slope, aspect, v;
    for (slope = Math.max(0, slope0); slope <= Math.min(90, slope1); slope += step) {
      for (aspect = aspect0; aspect <= aspect1; aspect += step) {
        v = shade(slope, aspect);
        if (v > best.max) best = {max: v, slope: slope, aspect: aspect};
      }
    }
  };
  search(0, 90, 0, 359, 1);
  search(best.slope - 1, best.slope + 1, best.aspect - 1, best.aspect + 1, 0.05);
  return best.max;
}

// The shade computeHillshade() gives a plane, as a function of its slope and
// the compass direction it faces, in degrees; null if @lights don't light
// flat ground
function getPlaneShadeFunction(lights) {
  var D = Math.PI / 180;
  var flat = 0;
  var prepared = lights.map(function(light) {
    var fade = getLightFade(light.weight);
    flat += fadeLight(light.weight * Math.sin(light.altitude * D), fade);
    return {
      azimuth: light.azimuth,
      sinAlt: Math.sin(light.altitude * D) * light.weight,
      cosAlt: Math.cos(light.altitude * D) * light.weight,
      fade: fade
    };
  });
  if (!(flat > 0)) return null;
  return function(slope, aspect) {
    var cs = Math.cos(slope * D), ss = Math.sin(slope * D);
    var sum = 0, v;
    for (var j = 0; j < prepared.length; j++) {
      v = prepared[j].sinAlt * cs + prepared[j].cosAlt * ss * Math.cos((prepared[j].azimuth - aspect) * D);
      sum += fadeLight(v, prepared[j].fade);
    }
    return sum / flat;
  };
}

function getBlendedMaxShade(lights) {
  var vec = [0, 0, 0], flat = 0, len, sum = 0;
  var dirs = lights.map(function(light) {
    var alt = light.altitude * Math.PI / 180;
    var az = (360 - light.azimuth + 90) * Math.PI / 180;
    var dir = [Math.cos(alt) * Math.cos(az), Math.cos(alt) * Math.sin(az), Math.sin(alt)];
    vec[0] += dir[0] * light.weight;
    vec[1] += dir[1] * light.weight;
    vec[2] += dir[2] * light.weight;
    flat += fadeLight(Math.sin(alt) * light.weight, getLightFade(light.weight));
    return dir;
  });
  len = Math.sqrt(vec[0] * vec[0] + vec[1] * vec[1] + vec[2] * vec[2]);
  if (!(flat > 0) || !(len > 0)) return 1;
  // a surface does not take negative light from a light behind it
  dirs.forEach(function(dir, i) {
    var w = lights[i].weight;
    sum += fadeLight((dir[0] * vec[0] + dir[1] * vec[1] + dir[2] * vec[2]) / len * w, getLightFade(w));
  });
  return Math.max(1, sum / flat);
}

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

// Rounded to a multiple of 0.25, so that the printed value is easy to read
// and to adjust
export function getAutoExaggeration(metersPerPixel) {
  if (!(metersPerPixel > 0)) return 1;
  return Math.round(Math.max(1, Math.min(10, Math.sqrt(metersPerPixel / 50))) * 4) / 4;
}

// Slope of the median pixel of a DEM fitted with getFittedVerticalScale()
export var FITTED_MEDIAN_SLOPE = 20;
var FIT_SAMPLES = 1e6;

// For a DEM whose values are in no known relation to its pixel size (e.g. one
// saved from an image editor, its values stretched to fill the pixel type's
// range): the factor to multiply its values by so that its median slope is
// FITTED_MEDIAN_SLOPE degrees, or 1 if the DEM is flat. A rougher DEM keeps
// steeper slopes than a smoother one, so the relief still looks like its own.
// @cellWidths, @cellHeights per-row size of a pixel, in any unit
export function getFittedVerticalScale(elev, valid, width, height, cellWidths, cellHeights) {
  var grads = getSampledGradients(elev, valid, width, height, cellWidths, cellHeights);
  var g;
  if (grads.length === 0) return 1;
  // the median of a DEM with large flat areas is 0; a higher percentile still
  // describes its slopes
  g = grads[Math.floor(grads.length / 2)] || grads[Math.floor(grads.length * 0.9)];
  return g > 0 ? Math.tan(FITTED_MEDIAN_SLOPE * Math.PI / 180) / g : 1;
}

// Gradients (rise over run) of up to about FIT_SAMPLES pixels spread over the
// grid, sorted
function getSampledGradients(elev, valid, width, height, cellWidths, cellHeights) {
  var step = Math.max(1, Math.ceil(Math.sqrt(width * height / FIT_SAMPLES)));
  var grads = [];
  var x, y, i, dx, dy, g;
  for (y = 1; y < height - 1; y += step) {
    for (x = 1; x < width - 1; x += step) {
      i = y * width + x;
      if (valid && !(valid[i] && valid[i - 1] && valid[i + 1] && valid[i - width] && valid[i + width])) {
        continue;
      }
      dx = (elev[i + 1] - elev[i - 1]) / (2 * cellWidths[y]);
      dy = (elev[i + width] - elev[i - width]) / (2 * cellHeights[y]);
      g = Math.sqrt(dx * dx + dy * dy);
      if (isFinite(g)) grads.push(g);
    }
  }
  return Float64Array.from(grads).sort();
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
export function computeHillshade(elev, valid, width, height, cellWidths, cellHeights, lights, exaggeration, azimuthOffsets, lowRelief) {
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

// Writes shading as RGBA bytes. Invalid pixels are transparent.
// See getHillshadeTones() for @style and @opts, writeHillshadeRgba() for @colors.
export function renderHillshadeRgba(shade, valid, style, opts, colors) {
  return writeHillshadeRgba(getHillshadeTones(shade, valid, style, opts), valid, style, colors);
}

// Transparent shadows stay translucent, so the map shows through; opaque
// shading runs the full length of its color ramp.
// Hillshades made before the opaque flag record style=opaque instead
export function isOpaqueHillshade(derivation) {
  return !!derivation && (derivation.opaque === true || derivation.style == 'opaque');
}

export function getDefaultMaxOpacity(style) {
  return style == 'opaque' ? 1 : DEFAULT_MAX_OPACITY;
}

export function getDefaultHighlightRatio() {
  return DEFAULT_HIGHLIGHT_RATIO;
}

// Opacity of the darkest shadows, as getHillshadeTones() uses it
export function getToneMaxOpacity(style, opts) {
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

// Applies the tone curve to shading (see getToneCurves()). Tones are signed
// opacities: negative for shadows, positive for highlights, 0 on flat ground.
// @style 'shadow' or 'opaque'; opaque tones run from -1 to 1, the ends of the
//   color ramp, and ignore the opacities
// @opts.maxOpacity 0-1, opacity of the darkest shadows
// @opts.highlightRatio opacity of the brightest highlights, as a fraction of
//   maxOpacity; the result is capped at 1
// @opts.gamma steepness of the tone curve at flat ground
// @opts.maxShade shade of the brightest slope, which gets the full highlight
//   (see getHillshadeMaxShade()); without it there are no highlights
// @opts.highlightScale optional share of the full highlight that the
//   brightest slope gets instead (see getHillshadeHighlightScale())
// @opts.highlightMaxShade optional, below @opts.maxShade: highlights are drawn
//   as under a light whose brightest slope has this shade, on the slopes as
//   near the light as they are under that light. A low light, under which
//   most slopes facing it are brighter than flat ground, then highlights the
//   same range of slopes as a higher one, and slopes between those and flat
//   ground are left clear.
// @opts.shadeScale optional factor applied to @shade first (see
//   getOpaqueShadeScale())
// @opts.basePosition for the opaque style: where the base color is on the
//   ramp, as a share of its lightness (see getHillshadeBasePosition())
export function getHillshadeTones(shade, valid, style, opts) {
  var o = opts || {};
  var n = shade.length;
  var tones = new Float32Array(n);
  var opaque = style == 'opaque';
  var maxOpacity = getToneMaxOpacity(style, o);
  var maxHighlight = getToneMaxHighlight(style, o);
  var gamma = o.gamma > 0 ? o.gamma : DEFAULT_GAMMA;
  var litRange = o.maxShade > 1 ? o.maxShade - 1 : 0;
  var curves = getToneCurves(o.maxShade > 1 ? o.maxShade : 1, gamma,
    opaque ? o.basePosition : SHADOW_STYLE_BASE_POSITION);
  var shadowCurve = curves.shadow;
  var highlightCurve = curves.highlight;
  var shadeScale = o.shadeScale > 0 ? o.shadeScale : 1;
  // shade as under the highlights' light, which has the same angles to slopes
  var litScale = 1;
  var i, s;
  if (o.highlightMaxShade > 1 && o.highlightMaxShade < o.maxShade) {
    litScale = o.highlightMaxShade / o.maxShade;
    litRange = o.highlightMaxShade - 1;
    highlightCurve = getToneCurves(o.highlightMaxShade, gamma,
      opaque ? o.basePosition : SHADOW_STYLE_BASE_POSITION).highlight;
  }
  for (i = 0; i < n; i++) {
    if (valid && !valid[i]) continue;
    s = shade[i] * shadeScale;
    if (s < 1) {
      tones[i] = -shadowCurve(1 - s) * maxOpacity;
    } else if (s * litScale > 1 && litRange > 0) {
      tones[i] = highlightCurve((s * litScale - 1) / litRange) * maxHighlight;
    }
  }
  return tones;
}

// The tone curve: lightness is a cubic spline of the angle between a slope and
// the brightest slope, falling from the highlight color at 0 degrees to the
// base color on flat ground to the shadow color at 90 degrees, with flat ends.
// Lightness changes at the same rate on both sides of flat ground, so the edge
// between highlights and shadows is soft, where a curve that starts steeply
// at flat ground concentrates contrast there in a visible ring. That rate is the average rate (the whole lightness range over 90 degrees)
// divided by gamma, so gamma 1 is even, and lower gammas give more contrast to
// gentle slopes. The rate is capped where the spline would stop falling
// steadily.
// @maxShade see getHillshadeMaxShade()
// @basePosition 0-1, lightness of flat ground, as a share of the range from
//   the darkest shadow to the brightest highlight (default 0.8)
// Returns {shadow, highlight}: functions of the inputs of getHillshadeTones()'
//   curves, 1 - shade and (shade - 1) / (maxShade - 1)
function getToneCurves(maxShade, gamma, basePosition) {
  var b = basePosition >= 0 ? Math.min(0.95, Math.max(0.05, basePosition)) : 0.8;
  var flatAngle = Math.acos(1 / maxShade) * 180 / Math.PI;
  var rate = 1 / 90 / gamma;
  if (flatAngle > 0) rate = Math.min(rate, 3 * (1 - b) / flatAngle);
  rate = Math.min(rate, 3 * b / (90 - flatAngle));
  var lightness = function(s) {
    var deg = Math.acos(Math.min(1, s / maxShade)) * 180 / Math.PI;
    if (deg >= 90) return 0;
    return deg < flatAngle ?
      getHermiteValue(deg / flatAngle, 1, 0, b, -rate * flatAngle) :
      getHermiteValue((deg - flatAngle) / (90 - flatAngle), b, -rate * (90 - flatAngle), 0, 0);
  };
  return {
    shadow: getTabulatedCurve(function(d) {
      return Math.max(0, (b - lightness(1 - d)) / b);
    }),
    highlight: getTabulatedCurve(function(t) {
      return Math.max(0, (lightness(1 + t * (maxShade - 1)) - b) / (1 - b));
    })
  };
}

// Cubic Hermite interpolation at @t (0-1) between values @y0 and @y1, with
// slopes @m0 and @m1 per unit of @t
function getHermiteValue(t, y0, m0, y1, m1) {
  var t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * m1;
}

// @tones signed tones, from -1 (full shadow) to 1; texture= can take them
//   lower, to opaque shadow, or past the shadow color toward black
// @style 'shadow': shadows and highlights with alpha; flat ground is clear
//        'opaque': each tone's color in @colors.ramp
// @colors optional {shadow, highlight, ramp}: for the shadow style, shadow
//   and highlight colors as {r, g, b, a} objects from parseColor() (default
//   black and white), whose alpha scales the opacity of their tones; for the
//   opaque style, the colors of getHillshadeColorRamp() (required).
// @removed optional mask of pixels left transparent, as invalid pixels are
//   (the sea, with sea=remove)
export function writeHillshadeRgba(tones, valid, style, colors, removed) {
  var n = tones.length;
  var out = new Uint8Array(n * 4);
  var dark = getToneColor(colors && colors.shadow, 0);
  var light = getToneColor(colors && colors.highlight, 255);
  var ramp = style == 'opaque' ? colors.ramp : null;
  var i, j, t, c, a, k;
  for (i = 0, j = 0; i < n; i++, j += 4) {
    if (valid && !valid[i] || removed && removed[i]) continue;
    t = tones[i];
    if (ramp && t < -1 && ramp.depth > 0) {
      k = Math.round(Math.min(1, (-1 - t) / ramp.depth) * ramp.steps);
      out[j] = ramp.dark.r[k];
      out[j + 1] = ramp.dark.g[k];
      out[j + 2] = ramp.dark.b[k];
      out[j + 3] = 255;
    } else if (ramp) {
      k = Math.round((1 + (t < -1 ? -1 : t > 1 ? 1 : t)) * ramp.steps);
      out[j] = ramp.r[k];
      out[j + 1] = ramp.g[k];
      out[j + 2] = ramp.b[k];
      out[j + 3] = 255;
    } else if (t !== 0) {
      c = t < 0 ? dark : light;
      a = clamp01(t < 0 ? -t : t) * c.a;
      out[j] = c.r;
      out[j + 1] = c.g;
      out[j + 2] = c.b;
      out[j + 3] = Math.round(a * 255);
    }
  }
  return out;
}

function getToneColor(color, defaultValue) {
  if (!color) return {r: defaultValue, g: defaultValue, b: defaultValue, a: 1};
  return {
    r: Math.round(color.r),
    g: Math.round(color.g),
    b: Math.round(color.b),
    a: color.a >= 0 ? color.a : 1
  };
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// Returns a function mapping 0-1 to 0-1. Curves are tabulated because
// computing them for every pixel is slow.
function getTabulatedCurve(f) {
  var steps = 1024;
  var table = new Float32Array(steps + 1);
  for (var i = 0; i <= steps; i++) {
    table[i] = f(i / steps);
  }
  return function(d) {
    var x = (d > 1 ? 1 : d) * steps;
    var i = Math.floor(x);
    return i >= steps ? table[steps] : table[i] + (table[i + 1] - table[i]) * (x - i);
  };
}

// Blurs each row whose pixels are much narrower on the ground than they are
// tall, in place, so that its detail along the row is no finer than the
// spacing of the rows. Otherwise, as near the poles of an equal-area world
// projection, each row resolves relief that its neighbors don't, and shades
// as noise. The blur matches a box as wide as a pixel is tall.
// @cellWidths, @cellHeights per-row ground size of a pixel
export function matchRowResolution(elev, valid, width, height, cellWidths, cellHeights) {
  var row = new Float64Array(width);
  var y, x, i, j, r, sigma, radius, weights, sum, wsum, k, v;
  for (y = 0; y < height; y++) {
    r = cellWidths[y] > 0 ? cellHeights[y] / cellWidths[y] : Infinity;
    if (!(r > MIN_ROW_FILTER_RATIO)) continue;
    r = Math.min(r, MAX_ROW_FILTER_RATIO);
    sigma = Math.sqrt((r * r - 1) / 12);
    radius = Math.ceil(sigma * 3);
    weights = new Float64Array(radius + 1);
    for (k = 0; k <= radius; k++) weights[k] = Math.exp(-k * k / (2 * sigma * sigma));
    i = y * width;
    for (x = 0; x < width; x++) row[x] = elev[i + x];
    for (x = 0; x < width; x++) {
      if (valid && !valid[i + x]) continue;
      sum = 0;
      wsum = 0;
      for (k = -radius; k <= radius; k++) {
        j = x + k;
        if (j < 0 || j >= width || valid && !valid[i + j]) continue;
        v = weights[k < 0 ? -k : k];
        sum += row[j] * v;
        wsum += v;
      }
      elev[i + x] = sum / wsum;
    }
  }
}

// Pixels up to this much taller than wide are left alone
var MIN_ROW_FILTER_RATIO = 1.5;
// Rows beyond the edge of a projection can have pixels of no width
var MAX_ROW_FILTER_RATIO = 64;

// Raises elevations below @min to @min, in place. Returns a mask of the
// raised pixels, or null if none were raised.
export function raiseLowElevations(elev, valid, min) {
  var raised = null;
  for (var i = 0; i < elev.length; i++) {
    if (valid && !valid[i] || elev[i] >= min) continue;
    if (!raised) raised = new Uint8Array(elev.length);
    raised[i] = 1;
    elev[i] = min;
  }
  return raised;
}

// Flattens each sea of @sea (a mask from getRasterSeaMask(), 1 for sea), in
// place: every pixel of a connected sea gets the sea's highest elevation,
// which is its surface (0 for the ocean, about -28 m for the Caspian in a DEM
// without its depths). Raising seas to 0 would leave the Caspian 25 m above
// the dry lowland around it.
export function flattenSeaElevations(elev, sea, width) {
  var n = elev.length;
  var seen = new Uint8Array(n);
  var queue = new Int32Array(n);
  var i, j, head, tail, top, col;
  for (i = 0; i < n; i++) {
    if (!sea[i] || seen[i]) continue;
    head = tail = 0;
    queue[tail++] = i;
    seen[i] = 1;
    top = -Infinity;
    while (head < tail) {
      j = queue[head++];
      if (elev[j] > top) top = elev[j];
      col = j % width;
      if (col > 0) visit(j - 1);
      if (col < width - 1) visit(j + 1);
      if (j >= width) visit(j - width);
      if (j < n - width) visit(j + width);
    }
    for (j = 0; j < tail; j++) elev[queue[j]] = top;
  }

  function visit(k) {
    if (sea[k] && !seen[k]) {
      seen[k] = 1;
      queue[tail++] = k;
    }
  }
}

// After smoothing: resets pixels that were at @min before smoothing (smoothing
// spreads land into them, which would shade a flat sea). Other pixels may
// sink at most halfway to @min, so the coastline stays put: FPS can carry a
// coastal slope down past sea level, and clamping those pixels to @min made
// the sea spread over low-lying land.
// @before elevations before smoothing, after raiseLowElevations()
export function restoreLowElevations(elev, before, valid, min) {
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
export function computeLightAdjustment(elev, valid, width, height, azimuth, maxAdjust, sigma) {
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

// How far, in pixels, values travel in computeLightAdjustment(): the
// gradient's differences, then the blur of the structure tensor (see
// getFpsReach() for how reach is used)
export function getLightAdjustmentReach(sigma) {
  return 1 + getBlurReach(sigma);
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
export function computeSkyView(elev, valid, width, height, cellWidths, cellHeights, exaggeration, radius) {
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

// How far, in pixels, computeSkyView() reads: the horizon search, and the
// pixels its last samples are interpolated from
export function getSkyViewReach(radius) {
  var steps = getHorizonSteps(radius);
  return (steps.length > 0 ? steps[steps.length - 1] : 0) + 1;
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
export function combineAmbientLight(shade, sky, mask, ambient, azimuth, shadow, strength, sunScale) {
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
export function getAmbientTones(light, valid, style, opts) {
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

// The opaque tone of flat open ground, which is 0 at DEFAULT_ALTITUDE and
// follows the sun's light elsewhere (see combineAmbientLight())
// @toneOpts see getHillshadeTones()
export function getFlatGroundTone(toneOpts) {
  var light = combineAmbientLight(new Float32Array([1]), null, null, 0, 0, null, 0, toneOpts.shadeScale);
  var tones = getAmbientTones(light, null, 'opaque', toneOpts);
  return Math.max(-1, Math.min(1, tones[0]));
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
export function applyAerialPerspective(shade, elev, valid, strength, range) {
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
export function getAerialRange(elev, valid) {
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
export function computeTextureShading(elev, valid, width, height, cellSizes, exaggeration, alpha, maxSigma, origin) {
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

// How far, in pixels, values travel in computeTextureShading(): the reach of
// its widest blur. On a reduced grid, that's in blocks, plus one for the
// interpolation, one for a block cut by the edge of a tile, and one for the
// block of the pixel itself.
export function getTextureShadingReach(maxSigma) {
  return getTextureScaleGroups(maxSigma).reduce(function(memo, group) {
    var f = group.factor;
    var sigma = group.sigmas[group.sigmas.length - 1];
    var reach = f == 1 ? getBlurReach(sigma) :
      f * (getBlurReach(getReducedTextureSigma(sigma, f)) + 3);
    return Math.max(memo, reach);
  }, 0);
}

var TEXTURE_MIN_SCALE = 0.7;
// brings typical relief (France at zoom 7) to about 1 at the 98th percentile
var TEXTURE_SCALE = 0.125;

// The largest scale of texture shading, in pixels: a fraction of the size of
// the whole grid (not of a tile of it), so that the texture shows the
// landforms that fill the map at any resolution. At a fixed size, the
// valleys of detailed DEMs were left out: the texture of a 3.9 m lidar DEM of
// a volcano still grew at 24 pixels.
export function getTextureMaxScale(width, height) {
  return Math.max(TEXTURE_MIN_MAX_SCALE, Math.sqrt(width * height) * TEXTURE_MAX_SCALE_FRACTION);
}

var TEXTURE_MIN_MAX_SCALE = 24;
var TEXTURE_MAX_SCALE_FRACTION = 1 / 16;

// Multiplies texture shading, in place, where the terrain is gentler than
// mountains, which otherwise gets little texture at any texture= (4% median
// opacity on a rolling plain at texture=1, against 40-50% in mountains).
// Mountains get 1. The multiplier comes from the average gradient around each
// pixel: one multiplier for the whole DEM, from its median gradient, made the
// drainages of the mountains of a mixed DEM uniformly dark.
// @valid pixels whose gradients count (a flattened sea doesn't)
// @gainSlope from getTextureGainSlope()
// @maxSigma the largest scale of computeTextureShading()
export function applyTextureGain(texture, elev, valid, width, height, cellWidths, cellHeights, gainSlope, maxSigma) {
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

// How far, in pixels, values travel in applyTextureGain()
export function getTextureGainReach(maxSigma) {
  return getBlurReach(maxSigma * TEXTURE_GAIN_RADIUS) + 1;
}

// The gradient below which applyTextureGain() multiplies the texture
// @autoExaggeration getAutoExaggeration() of the DEM; the exaggeration in use
//   isn't included, so that exaggeration= still scales the texture
export function getTextureGainSlope(autoExaggeration) {
  return TEXTURE_GAIN_SLOPE / autoExaggeration;
}

// an exaggerated average gradient below this gets a gain above 1
var TEXTURE_GAIN_SLOPE = 0.25;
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
export function removeThinHighlights(tones, valid, width, height) {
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

// How far, in pixels, values travel in removeThinHighlights()
export var THIN_HIGHLIGHT_REACH = 1;

// Drainage shading lowers tones by TEXTURE_DEPTH * log(1 + TEXTURE_DRAINAGE_GAIN
// * -texture) at full strength. It keeps growing with the depth of a
// drainage: a curve that levels off (tanh) turned the lower parts of deep
// valleys into bands of one dark tone. Compositing it as a shadow layer
// flattened canyons to the shadow color.
var TEXTURE_DEPTH = 0.75;
var TEXTURE_DRAINAGE_GAIN = 2;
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
export function applyTextureTones(tones, texture, valid, strength, highlightOpacity, curve, scale) {
  var a, t, i, d, v;
  var eased = curve > 0 && curve != 1;
  var k = scale > 0 ? scale : 1;
  for (i = 0; i < tones.length; i++) {
    if (valid && !valid[i] || texture[i] === 0) continue;
    t = tones[i];
    v = texture[i] * k;
    if (v < 0) {
      d = Math.log1p(-TEXTURE_DRAINAGE_GAIN * v);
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
export function computeCastShadows(elev, valid, width, height, cellWidths, cellHeights, azimuth, lengthRatio, exaggeration, discWidth) {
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

// Long shadows of isolated peaks are thin rays, with light gaps between them
// across flat ground: a shadow is as wide as the peak at its base and widens
// with the disc, so the longer it is, the more it looks like a spike. The
// disc widens across the light with @lengthFactor, the shadows= setting
// times the exaggeration relative to the automatic one, above 1, to the
// power @softening (0 keeps it round), which widens and fades long shadows.
// Its height is set by computeCastShadows() so that shadows fade along the
// light over as much as they spread across it at their ends: a larger round
// disc lengthened the shadows' faint ends, a disc that only widened left the
// ends sharp and the sides soft, and matching the spread halfway along the
// fade left the sides near the ends softer than the ends.
// Returns the half-width, in degrees
export function getShadowDiscWidth(lengthFactor, softening) {
  return SHADOW_DISC_RADIUS * Math.pow(Math.max(1, lengthFactor), softening > 0 ? softening : 0);
}

export var DEFAULT_SHADOW_SOFTENING = 0.7;
// the most a shadow spreads across the light (and fades along it), as a share
// of the distance to the terrain casting it
var MAX_SHADOW_SPREAD = 0.75;
// the slope of the lowest edge of the disc, at least this share of the
// light's, so that a large disc under a low light can't cast endless shadows
var SHADOW_MIN_LOW = 0.25;
// below any terrain, so that an invalid pixel casts no shadow
var NO_SHADOW_SURFACE = -1e30;

// The length of cast shadows, as a multiple of the height of the terrain that
// casts them: the shadows= setting times the length of the shadows of the sun
// at @altitude (Infinity at 0)
export function getShadowLengthRatio(shadows, altitude) {
  return shadows / Math.tan(altitude * Math.PI / 180);
}

// The highest shadows= setting. 15 times the height of the terrain at any
// altitude (as much as 85 times with a sun 10 degrees high, had it followed
// the altitude) left most mountain terrain in shadow.
export var MAX_SHADOWS = 5;

// The share of the sun's light that full shadow blocks (see
// combineAmbientLight()), by the high-relief= setting (0-1). High relief
// darkens the sky's light in valleys, so shadows need to block more of the
// sun's light to read against it; at one strength (0.8) shadows looked too
// dark at low settings and too light at high ones. 0.55, 0.65 and 0.75 at
// 0, 0.5 and 1 were chosen by eye on the Tetons. Lowering the tones evenly
// instead darkened slopes and valleys that were already dark, past full
// shadow.
export function getShadowStrength(highRelief) {
  return 0.55 + 0.2 * highRelief;
}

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
