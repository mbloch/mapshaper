import { lngLatToXYZ, xyzToLngLat } from '../geom/mapshaper-basic-geom';

// Find the smallest circle that contains a set of points.
//
// Uses the randomized incremental algorithm (Welzl / de Berg et al.), which runs
// in linear time on average. The same algorithm works on the plane and on the
// sphere (where it finds the smallest spherical cap), as long as the points fit
// inside a hemisphere.

// points: array of [x, y] coordinates
// Returns {center: [x, y], radius} or null if there are no points
export function getEnclosingCircle(points) {
  var center;
  if (points.length === 0) return null;
  center = findCenter(points, planarSpace);
  return {
    center: center,
    radius: getMaxDistance(points, center, planarSpace.distance)
  };
}

// points: array of [lng, lat] coordinates
// getDistance: (optional) function for calculating the radius from lng, lat, lng, lat
//   (the default is the angle in degrees)
// Returns {center: [lng, lat], radius}, or null if there are no points or if the
// points do not fit inside a hemisphere
export function getSphericalEnclosingCircle(points, getDistance) {
  var xyz = points.map(toXYZ);
  var c, maxChord, center, radius;
  if (points.length === 0) return null;
  c = findCenter(xyz, sphericalSpace);
  if (!c) return null;
  maxChord = getMaxDistance(xyz, c, sphericalSpace.distance);
  if (maxChord >= sphericalSpace.maxRadius) return null;
  if (maxChord < 1e-14) {
    // a single location (avoids a tiny radius caused by rounding)
    return {center: points[0].slice(0, 2), radius: 0};
  }
  center = [];
  xyzToLngLat(c[0], c[1], c[2], center);
  if (!getDistance) {
    radius = 2 * Math.asin(maxChord / 2) * 180 / Math.PI;
  } else {
    // Ellipsoidal distances are slow to calculate and differ from spherical
    // distances by less than 1%, so only the outermost points are checked.
    radius = points.reduce(function(memo, p, i) {
      return sphericalSpace.distance(xyz[i], c) < maxChord * 0.98 ? memo :
        Math.max(memo, getDistance(center[0], center[1], p[0], p[1]));
    }, 0);
  }
  return {center: center, radius: radius};
}

function toXYZ(p) {
  var xyz = [];
  lngLatToXYZ(p[0], p[1], xyz);
  return normalize(xyz);
}

function getMaxDistance(points, center, distance) {
  var max = 0, d;
  for (var i=0; i<points.length; i++) {
    d = distance(points[i], center);
    if (d > max) max = d;
  }
  return max;
}

// Returns null if the points don't fit inside the largest allowed circle
function findCenter(pointsArg, space) {
  var points = shuffle(pointsArg);
  var c = points[0], r = 0;
  var i, j, k, prevRadius;

  function isOutside(p) {
    return space.distance(p, c) > r * (1 + 1e-12) + space.tolerance;
  }

  function update(center, p) {
    if (!center) return; // degenerate (e.g. collinear) points
    c = center;
    r = space.distance(p, c);
  }

  for (i=1; i<points.length; i++) {
    if (!isOutside(points[i])) continue;
    prevRadius = r;
    update(points[i], points[i]);
    for (j=0; j<i; j++) {
      if (!isOutside(points[j])) continue;
      update(space.midpoint(points[i], points[j]), points[i]);
      for (k=0; k<j; k++) {
        if (!isOutside(points[k])) continue;
        update(space.circumcenter(points[i], points[j], points[k]), points[i]);
      }
    }
    // The circle grows each time a point is added, unless the points don't fit
    // inside a hemisphere
    if (r >= space.maxRadius || space.maxRadius < Infinity && r < prevRadius * (1 - 1e-9)) {
      return null;
    }
  }
  return c;
}

// Randomize the order of the points (output is the same every time)
function shuffle(arr) {
  var arr2 = arr.slice();
  var seed = 1;
  var tmp, j;
  for (var i=arr2.length - 1; i>0; i--) {
    seed = seed * 48271 % 2147483647;
    j = seed % (i + 1);
    tmp = arr2[i];
    arr2[i] = arr2[j];
    arr2[j] = tmp;
  }
  return arr2;
}

var planarSpace = {
  maxRadius: Infinity,
  tolerance: 0,
  distance: function(a, b) {
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  },
  midpoint: function(a, b) {
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  },
  circumcenter: function(a, b, c) {
    var bx = b[0] - a[0], by = b[1] - a[1],
        cx = c[0] - a[0], cy = c[1] - a[1],
        d = 2 * (bx * cy - by * cx),
        b2 = bx * bx + by * by,
        c2 = cx * cx + cy * cy;
    if (d === 0) return null;
    return [a[0] + (cy * b2 - by * c2) / d, a[1] + (bx * c2 - cx * b2) / d];
  }
};

// Points are unit vectors; distances are chord lengths
var sphericalSpace = {
  maxRadius: Math.SQRT2 - 1e-9, // 90 degrees
  tolerance: 1e-15,
  distance: function(a, b) {
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  },
  midpoint: function(a, b) {
    return normalize([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
  },
  circumcenter: function(a, b, c) {
    var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2],
        vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2],
        n = normalize([uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]);
    if (!n) return null;
    // use the center of the smaller of the two caps
    return n[0] * a[0] + n[1] * a[1] + n[2] * a[2] < 0 ? [-n[0], -n[1], -n[2]] : n;
  }
};

function normalize(p) {
  var len = Math.hypot(p[0], p[1], p[2]);
  return len > 0 ? [p[0] / len, p[1] / len, p[2] / len] : null;
}
