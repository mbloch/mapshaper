import Delaunator from 'delaunator';
import { orient2D, orient2D_robust } from '../geom/mapshaper-segment-geom';

// Constrained Delaunay triangulation of the interior of a ring.
// coords: flat array of x, y coordinates, one pair per distinct vertex
// ring: vertex ids in ring order, not repeating the first one at the end. A ring
//   that touches itself at a vertex contains that vertex's id more than once.
// Returns null if the ring can't be triangulated (e.g. it crosses itself), or
//   triangles: vertex ids, three per triangle
//   halfedges: for each triangle edge, the index of the same edge in the
//     adjacent triangle, or -1. (Edge e runs from triangles[e] to
//     triangles[nextEdge(e)], as in Delaunator)
//   inside: flags the triangles that are inside the ring
export function triangulateRing(coords, ring) {
  var del = new Delaunator(coords);
  if (del.triangles.length === 0) return null;
  var mesh = {
    coords: coords,
    triangles: del.triangles,
    halfedges: del.halfedges,
    // one edge leading out of each vertex
    vertexEdges: new Int32Array(coords.length / 2).fill(-1)
  };
  for (var e = 0; e < mesh.triangles.length; e++) {
    mesh.vertexEdges[mesh.triangles[e]] = e;
  }
  // all of Delaunator's triangles wind the same way
  mesh.sign = Math.sign(orientVertices(mesh, mesh.triangles[0], mesh.triangles[1],
    mesh.triangles[2]));
  for (var i = 0; i < ring.length; i++) {
    if (!insertConstraint(mesh, ring[i], ring[(i + 1) % ring.length])) return null;
  }
  var inside = findInsideTriangles(mesh, ring);
  return inside ? {
    triangles: mesh.triangles,
    halfedges: mesh.halfedges,
    inside: inside
  } : null;
}

export function nextEdge(e) {
  return e % 3 === 2 ? e - 2 : e + 1;
}

function prevEdge(e) {
  return e % 3 === 0 ? e + 2 : e - 1;
}

function orientVertices(mesh, a, b, c) {
  var xy = mesh.coords;
  var ax = xy[a * 2], ay = xy[a * 2 + 1];
  var bx = xy[b * 2], by = xy[b * 2 + 1];
  var cx = xy[c * 2], cy = xy[c * 2 + 1];
  var det = orient2D(ax, ay, bx, by, cx, cy);
  // Shewchuk's bound on the rounding error of the fast determinant
  var err = 3.4e-16 *
    (Math.abs((ax - cx) * (by - cy)) + Math.abs((ay - cy) * (bx - cx)));
  return Math.abs(det) > err ? det : orient2D_robust(ax, ay, bx, by, cx, cy);
}

// Edges leading out of a vertex
function getVertexEdges(mesh, v) {
  var first = mesh.vertexEdges[v];
  var edges = [];
  var e = first;
  if (first === -1) return edges; // Delaunator skipped this vertex
  do {
    edges.push(e);
    e = mesh.halfedges[prevEdge(e)];
  } while (e !== -1 && e !== first);
  if (e === -1) { // v is on the hull: also go around the other way
    e = mesh.halfedges[first];
    while (e !== -1) {
      e = nextEdge(e);
      edges.push(e);
      e = mesh.halfedges[e];
    }
  }
  return edges;
}

// Make ab an edge of the triangulation, by removing the triangles that it passes
// through and triangulating the areas on either side of it (Anglada 1997).
// Returns false if ab passes through another vertex.
function insertConstraint(mesh, a, b) {
  var tri = mesh.triangles;
  var edges = getVertexEdges(mesh, a);
  var crossed = -1;
  for (var i = 0; i < edges.length; i++) {
    var p = tri[nextEdge(edges[i])];
    var q = tri[prevEdge(edges[i])];
    if (p === b || q === b) return true;
    if (orientVertices(mesh, a, p, b) * mesh.sign > 0 &&
        orientVertices(mesh, a, b, q) * mesh.sign > 0) {
      crossed = nextEdge(edges[i]);
    }
  }
  if (crossed === -1) return false;

  var removed = [Math.floor(crossed / 3)];
  var sideP = [tri[crossed]];
  var sideQ = [tri[nextEdge(crossed)]];
  while (true) {
    var twin = mesh.halfedges[crossed];
    if (twin === -1) return false;
    removed.push(Math.floor(twin / 3));
    var v = tri[prevEdge(twin)];
    if (v === b) break;
    var side = orientVertices(mesh, a, b, v) * mesh.sign;
    if (side === 0) return false;
    if (side < 0) {
      sideP.push(v);
      crossed = prevEdge(twin);
    } else {
      sideQ.push(v);
      crossed = nextEdge(twin);
    }
  }
  replaceTriangles(mesh, removed,
    triangulateSide(mesh, sideQ, a, b).concat(
      triangulateSide(mesh, sideP.reverse(), b, a)));
  return true;
}

// Triangulate the area between the edge ab and a chain of vertices leading from
// a to b.
function triangulateSide(mesh, chain, a, b) {
  var triangles = [];
  var stack = [[0, chain.length, a, b]];
  while (stack.length > 0) {
    var o = stack.pop();
    var start = o[0], end = o[1];
    if (start >= end) continue;
    var apex = start;
    for (var i = start + 1; i < end; i++) {
      if (inCircle(mesh, o[2], o[3], chain[apex], chain[i])) apex = i;
    }
    triangles.push([o[2], o[3], chain[apex]]);
    stack.push([start, apex, o[2], chain[apex]], [apex + 1, end, chain[apex], o[3]]);
  }
  return triangles;
}

// Is d inside the circle through a, b and c?
function inCircle(mesh, a, b, c, d) {
  var xy = mesh.coords;
  var dx = xy[d * 2], dy = xy[d * 2 + 1];
  var ax = xy[a * 2] - dx, ay = xy[a * 2 + 1] - dy;
  var bx = xy[b * 2] - dx, by = xy[b * 2 + 1] - dy;
  var cx = xy[c * 2] - dx, cy = xy[c * 2 + 1] - dy;
  var a2 = ax * ax + ay * ay;
  var b2 = bx * bx + by * by;
  var c2 = cx * cx + cy * cy;
  var det = ax * (by * c2 - b2 * cy) - ay * (bx * c2 - b2 * cx) +
    a2 * (bx * cy - by * cx);
  return det * mesh.sign > 0;
}

// The new triangles fill the same area as the removed ones, and there are just as
// many of them, so they can take over the same positions.
function replaceTriangles(mesh, removed, added) {
  var tri = mesh.triangles, half = mesh.halfedges;
  var twins = new Map(); // neighbors of the area being replaced
  var links = new Map();
  removed.forEach(function(t) {
    for (var e = t * 3; e < t * 3 + 3; e++) {
      if (!removed.includes(Math.floor(half[e] / 3))) {
        twins.set(tri[e] + ',' + tri[nextEdge(e)], half[e]);
      }
    }
  });
  added.forEach(function(ids, i) {
    for (var j = 0; j < 3; j++) {
      var e = removed[i] * 3 + j;
      tri[e] = ids[j];
      mesh.vertexEdges[ids[j]] = e;
      links.set(ids[j] + ',' + ids[(j + 1) % 3], e);
    }
  });
  links.forEach(function(e, key) {
    var twin = twins.has(key) ? twins.get(key) :
      links.get(tri[nextEdge(e)] + ',' + tri[e]);
    half[e] = twin;
    if (twin !== -1) half[twin] = e;
  });
}

function findInsideTriangles(mesh, ring) {
  var tri = mesh.triangles, xy = mesh.coords;
  var inside = new Uint8Array(tri.length / 3);
  var walls = new Set();
  var stack = [];
  var ringArea = 0, area = 0;
  ring.forEach(function(a, i) {
    var b = ring[(i + 1) % ring.length];
    ringArea += xy[a * 2] * xy[b * 2 + 1] - xy[b * 2] * xy[a * 2 + 1];
  });
  var forward = Math.sign(ringArea) === mesh.sign;
  ring.forEach(function(v, i) {
    var w = ring[(i + 1) % ring.length];
    var a = forward ? v : w;
    var b = forward ? w : v;
    getVertexEdges(mesh, a).forEach(function(e) {
      if (tri[nextEdge(e)] !== b) return;
      walls.add(e);
      stack.push(Math.floor(e / 3));
    });
  });
  while (stack.length > 0) {
    var t = stack.pop();
    if (inside[t]) continue;
    inside[t] = 1;
    var a = tri[t * 3], b = tri[t * 3 + 1], c = tri[t * 3 + 2];
    area += (xy[b * 2] - xy[a * 2]) * (xy[c * 2 + 1] - xy[a * 2 + 1]) -
      (xy[c * 2] - xy[a * 2]) * (xy[b * 2 + 1] - xy[a * 2 + 1]);
    for (var e = t * 3; e < t * 3 + 3; e++) {
      if (!walls.has(e) && mesh.halfedges[e] !== -1) {
        stack.push(Math.floor(mesh.halfedges[e] / 3));
      }
    }
  }
  // A ring that crosses itself doesn't enclose the area that was filled
  return Math.abs(Math.abs(area) - Math.abs(ringArea)) <= Math.abs(ringArea) * 1e-6 ?
    inside : null;
}
