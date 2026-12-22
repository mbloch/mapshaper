
// Index of the areas around newly inserted cut points. After the first pass of
// snapping and cutting, new intersections can only occur next to these points,
// so later passes can skip the rest of the dataset.
//
// This is a conservative test: some unaffected vertices and segments may be
// included, which is harmless.
//
// @points: array of {x, y} cut points
// @snapDist: vertices this close to a cut point are also included
//
export function CutRegionIndex(points, arcs, snapDist) {
  // Use small cells for finding the vertices at cut points, and cells the size
  // of a typical segment for finding nearby segments.
  var cutCells = new HashedGrid(snapDist * 16, arcs.getPointCount());

  points.forEach(function(p) {
    cutCells.addSegment(p.x, p.y, p.x, p.y, snapDist);
  });

  // Returns ids of vertices that might snap to a cut point
  this.getVertexIds = function() {
    var data = arcs.getVertexData();
    var ids = [];
    for (var i=0, n=data.xx.length; i<n; i++) {
      if (cutCells.hasPoint(data.xx[i], data.yy[i])) ids.push(i);
    }
    return ids;
  };

  // Returns the vertex ids [a0, a1, b0, b1, ...] of segments that might intersect
  // one of the segments that connect to a cut point (including the connected segments)
  // Assumes that arcs are not simplified
  // @vertexIds: ids of vertices near cut points, after snapping
  this.getSegments = function(vertexIds) {
    var data = arcs.getVertexData(), xx = data.xx, yy = data.yy;
    var segCells = new HashedGrid(Math.max(getTypicalSegmentSize(arcs), snapDist * 16), arcs.getPointCount());
    var segments = [];
    var arcStarts = new Uint8Array(xx.length + 1);
    var i, n;
    for (i=0, n=data.nn.length; i<n; i++) {
      arcStarts[data.ii[i]] = 1;
    }
    arcStarts[xx.length] = 1;
    vertexIds.forEach(function(i) {
      if (!arcStarts[i]) segCells.addSegment(xx[i-1], yy[i-1], xx[i], yy[i], snapDist);
      if (!arcStarts[i+1]) segCells.addSegment(xx[i], yy[i], xx[i+1], yy[i+1], snapDist);
    });
    for (i=1, n=xx.length; i<n; i++) {
      if (!arcStarts[i] && segCells.testSegment(xx[i-1], yy[i-1], xx[i], yy[i])) {
        segments.push(i-1, i);
      }
    }
    return segments;
  };
}

// Estimate average segment size from a sample
function getTypicalSegmentSize(arcs) {
  var data = arcs.getVertexData();
  var arcCount = data.nn.length;
  var step = Math.ceil(arcCount / 5000);
  var sum = 0, count = 0;
  for (var i=0; i<arcCount; i+=step) {
    for (var j=data.ii[i], end=j + Math.min(data.nn[i], 20) - 1; j<end; j++) {
      sum += Math.abs(data.xx[j+1] - data.xx[j]) + Math.abs(data.yy[j+1] - data.yy[j]);
      count++;
    }
  }
  return count > 0 ? sum / count : 0;
}

// Grid cells are stored in a Bloom filter (a bit array with two hashes per cell)
function HashedGrid(cellSize, itemCount) {
  var bitCount = Math.min(Math.max(Math.ceil(Math.log2(itemCount * 16)), 10), 26);
  var mask = (1 << bitCount) - 1;
  var bits = new Uint32Array((mask + 1) >>> 5);

  this.hasPoint = function(x, y) {
    return hasCell(Math.floor(x / cellSize), Math.floor(y / cellSize));
  };

  // Add the cells that are within @pad distance of a segment
  this.addSegment = function(x1, y1, x2, y2, pad) {
    visitCells(x1, y1, x2, y2, pad, addCell);
  };

  // Returns true if any part of a segment might be in one of the added cells
  this.testSegment = function(x1, y1, x2, y2) {
    var c = Math.floor(x1 / cellSize), r = Math.floor(y1 / cellSize);
    if (hasCell(c, r)) return true;
    if (c === Math.floor(x2 / cellSize) && r === Math.floor(y2 / cellSize)) return false;
    var size = (Math.abs(x2 - x1) + Math.abs(y2 - y1)) / cellSize;
    if (size > 100) return true; // not worth testing
    return visitCells(x1, y1, x2, y2, 0, hasCell);
  };

  function addCell(c, r) {
    var h1 = hash(c, r, 73856093, 19349663);
    var h2 = hash(c, r, 83492791, 49979687);
    bits[h1 >>> 5] |= 1 << (h1 & 31);
    bits[h2 >>> 5] |= 1 << (h2 & 31);
    return false;
  }

  function hasCell(c, r) {
    var h = hash(c, r, 73856093, 19349663);
    if ((bits[h >>> 5] >>> (h & 31) & 1) === 0) return false;
    h = hash(c, r, 83492791, 49979687);
    return (bits[h >>> 5] >>> (h & 31) & 1) === 1;
  }

  // Visit the cells along a segment, one row at a time
  // Stops and returns true if the callback returns true
  function visitCells(x1, y1, x2, y2, pad, cb) {
    if (y1 > y2) return visitCells(x2, y2, x1, y1, pad, cb);
    var r1 = Math.floor((y1 - pad) / cellSize);
    var r2 = Math.floor((y2 + pad) / cellSize);
    var xmin = Math.min(x1, x2), xmax = Math.max(x1, x2);
    var k = r2 - r1 > 1 ? (x2 - x1) / (y2 - y1) : 0;
    // extra padding is for rounding errors
    var pad2 = pad + (r2 - r1 > 1 ? cellSize * 0.01 : 0);
    var a = xmin, b = xmax, xa, xb, c, c2;
    for (var r=r1; r<=r2; r++) {
      if (r2 - r1 > 1) {
        // x-range of the segment within this row
        xa = x1 + (r * cellSize - pad - y1) * k;
        xb = x1 + ((r + 1) * cellSize + pad - y1) * k;
        a = Math.max(xmin, Math.min(xa, xb));
        b = Math.min(xmax, Math.max(xa, xb));
      }
      c2 = Math.floor((b + pad2) / cellSize);
      for (c = Math.floor((a - pad2) / cellSize); c <= c2; c++) {
        if (cb(c, r)) return true;
      }
    }
    return false;
  }

  function hash(c, r, k1, k2) {
    var h = Math.imul(c | 0, k1) ^ Math.imul(r | 0, k2);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    return (h ^ (h >>> 13)) & mask;
  }
}
