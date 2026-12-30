
// Convert data values to whole numbers of dots.
//
// Every polygon first gets the whole dots in its own value. The fractions that
// are left over are combined into more dots: a polygon can make a dot from its own
// fraction and the fractions of polygons within a number of degrees of separation
// (1: polygons that share a border, 2: also the neighbors of those polygons).
// After all the whole dots have been made, the remaining dots go to the places with
// the most left over, until the number of dots matches the sum of the values.
//
// values: array of numbers of dots (may be fractional), one per polygon
// getNeighbors: function that receives a polygon id and returns an array of the ids
//    of adjacent polygons (not used if degrees is 0)
// degrees: 0, 1 or 2 (0 is ordinary rounding)
//
export function getDotCounts(values, getNeighbors, degrees) {
  if (!degrees) {
    return values.map(function(val) {
      return val > 0 ? Math.round(val) : 0;
    });
  }
  var sum = 0;
  var fractions = [];
  var counts = values.map(function(val, i) {
    var n = val > 0 ? Math.floor(val + 1e-9) : 0;
    var frac = val > 0 ? val - n : 0;
    fractions[i] = frac > 1e-9 ? frac : 0;
    sum += n + fractions[i];
    return n;
  });
  var remaining = counts.reduce(function(memo, n) {return memo - n;}, Math.round(sum));
  // make whole dots, from the closest polygons if possible
  for (var i = 1; i <= degrees; i++) {
    addWholeDots(i);
  }
  while (remaining > 0 && addPartialDots(degrees)) {}
  return counts;

  function addWholeDots(degrees) {
    getIds().sort(function(a, b) {
      return fractions[b] - fractions[a] || a - b;
    }).forEach(function(id) {
      if (remaining > 0 && fractions[id] > 0 && getAvailable(id, degrees) > 1 - 1e-9) {
        addDot(id, degrees);
      }
    });
  }

  // Returns false if there is nothing left over
  function addPartialDots(degrees) {
    var items = getIds().map(function(id) {
      return {id: id, available: getAvailable(id, degrees)};
    });
    items.sort(function(a, b) {
      return b.available - a.available || fractions[b.id] - fractions[a.id] || a.id - b.id;
    });
    items.forEach(function(o) {
      // skip places where another dot has used some of the fractions (these are
      // sorted again the next time this function is called)
      if (remaining > 0 && fractions[o.id] > 0 && getAvailable(o.id, degrees) >= o.available - 1e-9) {
        addDot(o.id, degrees);
      }
    });
    return items.length > 0;
  }

  // Polygons that can receive a dot. The fraction of a polygon is set to 0 when it
  // receives a dot, so a polygon can only receive one extra dot.
  function getIds() {
    var ids = [];
    fractions.forEach(function(frac, id) {
      if (frac > 0) ids.push(id);
    });
    return ids;
  }

  function getAvailable(id, degrees) {
    return findNearbyIds(id, getNeighbors, degrees).reduce(function(memo, id) {
      return memo + fractions[id];
    }, fractions[id]);
  }

  function addDot(id, degrees) {
    var needed = 1 - fractions[id];
    fractions[id] = 0;
    // use up the smallest fractions first
    var ids = findNearbyIds(id, getNeighbors, degrees).filter(function(id) {
      return fractions[id] > 0;
    }).sort(function(a, b) {
      return fractions[a] - fractions[b] || a - b;
    });
    for (var i = 0; i < ids.length && needed > 0; i++) {
      var part = Math.min(needed, fractions[ids[i]]);
      fractions[ids[i]] -= part;
      needed -= part;
    }
    counts[id]++;
    remaining--;
  }
}

// Returns ids of polygons within one or two degrees of separation (excluding id)
function findNearbyIds(id, getNeighbors, degrees) {
  var ids = getNeighbors(id);
  if (degrees < 2) return ids;
  var found = new Set(ids);
  ids.forEach(function(id2) {
    getNeighbors(id2).forEach(function(id3) {
      found.add(id3);
    });
  });
  found.delete(id);
  return Array.from(found);
}
