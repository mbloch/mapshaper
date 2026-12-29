(function () {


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

  function serveMessagePort(port, handler) {
    var p = wrapMessagePort(port);
    p.listen(function(msg) {
      var result;
      try {
        result = handler(msg.request);
        p.post({id: msg.id, result: result}, getTransferList(result));
      } catch (e) {
        p.post({id: msg.id, error: e && e.message || String(e)});
      }
    });
  }

  function getMessagePortClient(port) {
    var p = wrapMessagePort(port), pending = {}, nextId = 0;
    p.listen(function(msg) {
      var o = pending[msg.id];
      delete pending[msg.id];
      if (!o) return;
      if ('error' in msg) o.reject(new Error(msg.error));
      else o.resolve(msg.result);
    });
    return {
      request: function(request) {
        var id = nextId++;
        return new Promise(function(resolve, reject) {
          pending[id] = {resolve: resolve, reject: reject};
          p.post({id: id, request: request});
        });
      },
      close: function() { port.close(); }
    };
  }

  function wrapMessagePort(port) {
    return {
      post: function(msg, transfer) { port.postMessage(msg, transfer || []); },
      listen: function(fn) {
        if (typeof port.on == 'function') port.on('message', fn);
        else port.onmessage = function(e) { fn(e.data); };
      }
    };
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



  var FIT_TILES = 240;
  var MIN_FIT_TILE = 16;
  var MIN_TILE_CELLS = 50;
  var FLAT_TILE_SLOPE = 5;
  var FLAT_TILE_SHADOWS = 0.02;
  var FLAT_TILE_SHARE = 0.5;
  var FLAT_TILE_QUANTILE = 0.9;
  var MIN_ALTITUDE = 10;
  var MAX_ALTITUDE = 88;
  var MIN_SUN_FIT = 0.3;
  var CONFIRM_RADIUS = 50;
  var CONFIRM_CONTRAST = -0.7;
  var CONFIRM_MARGIN = 0.4;
  var MIN_CONFIRM_AREA = 2000;
  var MIN_CONFIRM_LIT = 0.05;
  var DECLINATION_STEP = 2;
  var PATH_SEARCH_STEP = 3.75;
  var FIT_CELLS = 120000;
  var MAX_FIT_CELL = 60;
  var COARSE_FIT_CELLS = 25000;
  var MAX_COARSE_FIT_CELL = 120;
  var CANDIDATE_BLOCKS = [2, 4];
  var CANDIDATE_STRIPS = [2, 3, 4, 6];
  var MIN_CANDIDATE_TILES = 60;
  var CANDIDATE_SPACING = 10;
  var CANDIDATE_Z = 2;
  var MAX_CANDIDATES = 6;
  var REGION_Z = 5;
  var MIN_PAIRED_TILES = 4;
  var LABEL_MARGIN = 0.03;
  var MIN_REGION_TILES = 9;
  var SAME_SUN = 5;
  var MAX_REFITS = 3;
  var REFIT_PRECISION = 1;
  var SETTLED_LABELS = 0.05;
  var MIN_EDGE_OBSERVATIONS = 10;
  var CONFLICT_Z = 2;
  var REGION_SEARCH_STEP = 5;
  var REFIT_SEARCH_STEP = 2;
  var REGION_MARGIN = 2000;
  var C_TILE = 300;
  var MIN_C_TILE = 32;
  var MAX_C_TILES = 400;
  var MIN_C_FIT = 0.5;
  var MIN_C_SPREAD = 0.05;
  var MIN_C_PIXELS = 64;
  var SHADOW_MARGIN = 1.5;
  var MIN_GROUP_PIXELS = 50;
  var FLAT_RANGE = 0.1;
  var SHADOW_REFERENCE = 3;
  var MIN_SHADOW_CONTRAST = 0.3;

  var MAJORITY_RADIUS = 1.2;
  var REGION_RADIUS = 4.8;
  var REGION_SHARE = 0.7;
  var SMALL_AREA = 1100;
  var MIN_BAND = 24;
  var BAND_DEM_PIXELS = 2.4;
  var DARK_TILE = 1000;
  var MAX_DARK_TILES = 400;
  var DARK_BINS = 64;
  var DARK_PRIOR = 100;
  var DARK_ROUNDS = 20;
  var MIN_DARK_SHARE = 0.01;
  var MAX_MASK_RATIO = 1.5;
  var MAX_DARK_LIT = 0.8;
  var DEM_EDGE_AGREEMENT = 0.95;
  var MIN_DEM_AGREEMENT = 0.5;
  var MIN_DEM_EDGE_PIXELS = 100;
  var MIN_OVERLAP = 0.2;
  var MIN_SMALL_OVERLAP = 0.5;
  var NIR_FACTOR = 1.6;
  var MAX_NIR_SHARE = 0.25;
  var EDGE_BLUR_RADIUS = 1.2;
  var MIN_SLOPE_FIT_SHARE = 0.5;
  var TYPICAL_DIFFUSE = [0.1, 0.17, 0.31];
  var MAX_RESPONSE = 4;
  var RESPONSE_TOLERANCE = 0.02;
  var RESPONSE_PAIR_SHARE = 0.5;
  var PAIR_COLOR_STEP = 0.0005;
  var MAX_PAIR_COLOR_DIFF = 0.5;
  var GUIDE_RADIUS = 6;
  var GUIDE_EPSILON = 0.001;
  var GROUND_CLASSES = 6;
  var CLASS_PRIOR = 20;
  var CLASS_RADIUS = 2.4;
  var CLASS_LUMA_WEIGHT = 0.5;
  var CLASS_PRIOR_PIXELS = 1000;
  var CLASS_ROUNDS = 3;
  var SHADOW_CLASSES = 8;
  var LUMA_WEIGHTS = [0.2126, 0.7152, 0.0722];
  var EDGE_FACING = 0.3;
  var COARSE_EDGE_CELLS = 4e6;
  var MAX_COARSE_EDGE_CELL = 2.5;
  var EDGE_PAIR_STEP = 2;
  var EDGE_PAIR_REDUNDANCY = 16;
  var EDGE_SCORE_Z = 2;
  var FACING_SPAN = 6;
  var GRID_STARTS = 3;
  var GRID_START_SPACING = 20;
  var COARSE_SEARCH_STEP = 1.25;
  var LOG_EPSILON = 0.005;
  var FIT_DIFFUSE = 0.3;
  var LIT_CAP_QUANTILE = 0.98;
  var LIT_FLOOR = 0.25;
  var EDGE_LIGHTING = 40;
  var BOOSTED_GAIN = 1.15;
  var LIT_SHARE = 0.5;
  var COLOR_TILE = 1500;
  var MAX_COLOR_TILES = 1000;
  var COLOR_LUMA_STEP = Math.LN2 / 2;
  var COLOR_LUMA_BINS = 20;
  var COLOR_RANGE = 1.5;
  var COLOR_BINS = 12;
  var COLOR_COVERAGE = 0.95;
  var MIN_COLOR_SAMPLES = 100;
  var EDGE_RADIUS = 1.8;
  var SMALL_SHADOW_REF = 6;
  var SMALL_SHADOW_CELLS = 48;
  var SMALL_SHADOW_NEIGHBORS = 4;
  var SPECKLE_QUANTILE = 0.1;
  var SPECKLE_DEPTH_QUANTILE = 0.75;
  var MIN_SPECKLE_REF = 200;
  var SPECKLE_SLOPE = 15;
  var LARGE_SPECKLE_SLOPE = 35;
  var SPECKLE_GREEN = 1.03;
  var RAKING_LIGHT = 0.8;
  var SHADOW_COLOR_DIFF = 0.1;
  var MIN_LIGHT_INNER = 0.25;
  var NEAR_SHADOW_ALTITUDE = 6;
  var BLOCK_SIZE = 18;
  var CHROMA_RADIUS = 1.8;
  var CHROMA_NOISE = 3;
  var CHROMA_NOISE_RADIUS = 20;
  var CONTRAST_RADIUS = 3.6;
  var CONTRAST_BRIGHT = 0.35;
  var CONTRAST_DARK = 0.85;
  var CLASS_CAP_PAIRS = 50;
  var CLASS_TILE = 500;
  var TILE_PRIOR = 30;
  var VEG_RATIO = 1.15;
  var VEG_SHARE_FULL = 0.1;
  var VEG_CELL = 100;
  var BARE_TILE_PRIOR = 10;
  var RANK_BINS = 8;
  var MIN_RANK_SAMPLES = 10;
  var RANK_PRIOR = 200;
  var RANK_MAX_RADIUS = 3;
  var RANK_PAIR_DIFF = 0.15;
  var RANK_PAIR_PRIOR = 20;
  var RESPONSE_RADIUS = 100;
  var RESPONSE_SMOOTHING = 20;
  var NORMAL_SMOOTHING = 1;
  var MIN_NORMAL_SMOOTHING = 10;
  var MAX_GAIN = 25;
  var PLAUSIBLE_AZIMUTH = 30;
  var PLAUSIBLE_DROP = 15;
  var PLAUSIBLE_STEP = 10;
  var SIGNATURE_LLR = Math.log(8);
  var ADJACENT_DISTANCE = 80;
  var ADJACENT_DEM_PIXELS = 4;
  var ADJACENT_PIXELS = 4;
  var ADJACENT_OVERRUN = 0.02;
  var ADJACENT_REACH = 1.1;
  var AREA_SUN_MATCH = 0.6;
  var STRONG_SIGNATURE_LLR = Math.log(1000);
  var MIN_SUNLIT_SHARE = 0.25;
  var MIN_SIGNATURE_PIXELS = 1000;
  var SIGNATURE_SAMPLES = 50000;
  var SHADOW_COMPONENTS = 6;
  var LIT_COMPONENTS = 12;
  var KMEANS_ROUNDS = 20;
  var MIXTURE_VARIANCE = 0.01;
  var SIGNATURE_EPSILON = 1e-3;
  var SHIFT_LUMA = [0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3];
  var SHIFT_COLOR = [0.5, 0.75, 1, 1.25, 1.5];
  var EDGE_GAP = 2;
  var EDGE_WINDOW = 4;
  var EDGE_COMPONENTS = 3;
  var MIN_EDGE_SAMPLES = 200;
  var EDGE_LIT_SHARE = 0.8;
  var MIN_RED_BLUE_GAIN = 1.0;
  var DISPLAY_GAMMA = 2.2;

  function castTerrainShadow(Z, w, h, cellW, cellH, sun, region) {
    var r = region || {x0: 0, y0: 0, x1: w, y1: h};
    var out = new Uint8Array(w * h);
    var sx = Math.sin(sun.azimuth) / cellW, sy = -Math.cos(sun.azimuth) / cellH;
    var byRow = Math.abs(sy) >= Math.abs(sx);
    var lines = byRow ? h : w, n = byRow ? w : h;
    var step = 1 / Math.max(Math.abs(sx), Math.abs(sy));
    var lineStep = (byRow ? sy : sx) > 0 ? 1 : -1;
    var shift = (byRow ? sx : sy) * step;
    var rise = step * Math.tan(sun.altitude);
    var prev = new Float32Array(n).fill(-Infinity), curr = new Float32Array(n);
    var di = byRow ? 1 : w, k0 = byRow ? r.x0 : r.y0, k1 = byRow ? r.x1 : r.y1;
    var tmp, line, k, a, b, j0, f, s, z, i, inRegion;
    for (var m = 0; m < lines; m++) {
      line = lineStep > 0 ? lines - 1 - m : m;
      inRegion = byRow ? line >= r.y0 && line < r.y1 : line >= r.x0 && line < r.x1;
      for (k = 0, i = byRow ? line * w : line; k < n; k++, i += di) {
        f = k + shift;
        j0 = Math.floor(f);
        f -= j0;
        a = j0 >= 0 && j0 < n ? prev[j0] : -Infinity;
        b = j0 + 1 < n ? prev[j0 + 1] : -Infinity;
        s = f === 0 || b == -Infinity ? a : a == -Infinity ? b : a + (b - a) * f;
        s -= rise;
        z = Z[i];
        if (z > -Infinity) {
          if (s > z + 0.2 && inRegion && k >= k0 && k < k1) out[i] = 1;
          curr[k] = s > z ? s : z;
        } else {
          curr[k] = s;
        }
      }
      tmp = prev;
      prev = curr;
      curr = tmp;
    }
    return out;
  }

  function getSunPosition(latitude, declination, hour) {
    var deg = Math.PI / 180;
    var lat = latitude * deg, dec = declination * deg, H = hour * deg;
    var sinAlt = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H);
    var az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat)) + Math.PI;
    return {azimuth: az / deg, altitude: Math.asin(Math.max(-1, Math.min(1, sinAlt))) / deg};
  }

  var MAX_DECLINATION = 23.44 + 1;

  function isPossibleSun(latitude, azimuth, altitude) {
    var lat = latitude * Math.PI / 180;
    var sinDec = Math.sin(lat) * Math.sin(altitude) + Math.cos(lat) * Math.cos(altitude) * Math.cos(azimuth);
    return Math.abs(Math.asin(Math.max(-1, Math.min(1, sinDec)))) <= MAX_DECLINATION * Math.PI / 180;
  }

  function getFitLevels(Z, B, w, h, cellW, cellH, region, free, demPixelSize) {
    var fit = getFitLevel(Z, B, w, h, cellW, cellH, region, FIT_CELLS, MAX_FIT_CELL);
    var edges = getFitLevel(Z, B, w, h, cellW, cellH, region, Infinity, Infinity);
    var coarseEdges = getFitLevel(Z, B, w, h, cellW, cellH, region, COARSE_EDGE_CELLS, MAX_COARSE_EDGE_CELL);
    var coarse = free ? getFitLevel(fit.Z, fit.B, fit.w, fit.h, fit.cellW, fit.cellH, fit.region, COARSE_FIT_CELLS,
      MAX_COARSE_FIT_CELL) : null;
    [edges, coarseEdges].forEach(function(lev) {
      var cell = Math.sqrt(lev.cellW * lev.cellH);
      lev.pairStep = Math.max(EDGE_PAIR_STEP, Math.round((demPixelSize || 0) / cell));
      lev.slopeStep = Math.max(lev.pairStep, Math.round(FACING_SPAN / cell / 2));
    });
    var slopes = getCellSlopes(getLevelNormals(fit));
    fit.scoredTiles = getScoredTiles(fit, slopes);
    if (coarse) coarse.scoredTiles = getScoredTiles(coarse, coarse.factor > 1 ?
      downsampleMeans(slopes, fit.w, fit.h, coarse.factor) : slopes);
    return {
      fit: fit,
      coarse: coarse,
      edges: edges,
      coarseEdges: coarseEdges
    };
  }

  function getCellSlopes(normals) {
    var NZ = normals.z, out = new Float32Array(NZ.length), i;
    for (i = 0; i < NZ.length; i++) out[i] = Math.acos(Math.min(1, NZ[i])) * 180 / Math.PI;
    return out;
  }

  function getScoredTiles(level, S) {
    var r = level.region, T = level.tile, B = level.B;
    var tw = Math.ceil((r.x1 - r.x0) / T), th = Math.ceil((r.y1 - r.y0) / T);
    var sum = new Float64Array(tw * th), count = new Uint32Array(tw * th), x, y, i, t;
    for (y = r.y0; y < r.y1; y++) {
      for (x = r.x0; x < r.x1; x++) {
        i = y * level.w + x;
        if (S[i] !== S[i] || B[i] !== B[i]) continue;
        t = ((y - r.y0) / T | 0) * tw + ((x - r.x0) / T | 0);
        sum[t] += S[i];
        count[t]++;
      }
    }
    for (t = 0; t < sum.length; t++) sum[t] = count[t] > 0 ? sum[t] / count[t] : NaN;
    return getSteepTiles(sum);
  }

  function getSteepTiles(slopes) {
    var known = Float64Array.from(slopes.filter(function(s) { return s === s; })).sort();
    var out = new Uint8Array(slopes.length), min, t;
    if (known.length === 0) return out;
    min = Math.min(FLAT_TILE_SLOPE,
      FLAT_TILE_SHARE * known[Math.min(known.length - 1, Math.floor(known.length * FLAT_TILE_QUANTILE))]);
    for (t = 0; t < slopes.length; t++) out[t] = slopes[t] >= min ? 1 : 0;
    return out;
  }

  function setLevelsContext(levels, work, latitude) {
    Object.keys(levels).forEach(function(k) {
      if (!levels[k]) return;
      levels[k].work = work;
      levels[k].latitude = latitude;
    });
  }

  function scorePosition(levels, azimuth, altitude, fine) {
    var r = scoreSun(!fine && levels.coarse || levels.fit, azimuth, altitude);
    var edges = fine ? levels.edges : levels.coarseEdges || levels.edges;
    var e = r > -1 && edges ? scoreShadowEdges(edges, azimuth, altitude) : 0;
    return {total: r > -1 ? r + e : -1, score: r, shadowScore: e};
  }

  function* fitImageSun(levels, grid) {
    var positions = [], starts = [], scored, az, alt;
    for (az = 0; az < 360; az += 10) {
      for (alt = MIN_ALTITUDE; alt <= 80; alt += 10) positions.push({azimuth: az, altitude: alt});
    }
    scored = (yield {type: 'score', items: positions, common: {tiles: !!grid}}).map(function(sc, i) {
      var p = Object.assign({}, positions[i], sc);
      if (grid) grid.push(p);
      return p;
    });
    scored.sort(function(a, b) { return b.total - a.total; });
    if (scored[0].total <= -1) return {azimuth: 0, altitude: 0, score: -1, shadowScore: 0};
    scored.forEach(function(p) {
      if (starts.length < GRID_STARTS && p.total > -1 && starts.every(function(q) {
        return getSunAngle(p, q) >= GRID_START_SPACING;
      })) starts.push(p);
    });
    return searchFineSun(levels, (yield {type: 'search', items: starts}).reduce(function(a, b) {
      return b.total > a.total ? b : a;
    }), COARSE_SEARCH_STEP);
  }

  function searchFineSun(levels, best, from) {
    var deg = Math.PI / 180;
    best = Object.assign({}, best, scorePosition(levels, best.azimuth * deg, best.altitude * deg, true));
    best = searchSun(levels, best, true, from, 0.5);
    return {azimuth: best.azimuth * deg, altitude: best.altitude * deg, score: best.score,
      shadowScore: best.shadowScore};
  }

  function searchSun(levels, best, fine, from, to) {
    var deg = Math.PI / 180, s, moved, cand, i, az, alt, sc;
    for (s = from; s >= to; ) {
      moved = false;
      cand = [[s, 0], [-s, 0], [0, s], [0, -s]];
      for (i = 0; i < 4; i++) {
        az = best.azimuth + cand[i][0];
        alt = Math.max(MIN_ALTITUDE, Math.min(MAX_ALTITUDE, best.altitude + cand[i][1]));
        sc = scorePosition(levels, az * deg, alt * deg, fine);
        if (sc.total > best.total) {
          best = Object.assign({azimuth: (az + 360) % 360, altitude: alt}, sc);
          moved = true;
        }
      }
      if (!moved) s /= 2;
    }
    return best;
  }

  function getSunAngle(a, b) {
    var deg = Math.PI / 180, u = getSunVector(a.azimuth * deg, a.altitude * deg);
    var v = getSunVector(b.azimuth * deg, b.altitude * deg);
    return Math.acos(Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2])) / deg;
  }

  function getLevelLogBrightness(level) {
    if (!level.LB) {
      level.LB = new Float32Array(level.B.length);
      for (var i = 0; i < level.B.length; i++) level.LB[i] = Math.log(level.B[i] + LOG_EPSILON);
    }
    return level.LB;
  }

  function* fitPathSun(levels, path, grid) {
    var range = getPathRange(path), positions = [], best = null;
    var hour, j, dec, pos;
    for (hour = -90; hour <= 90; hour += 7.5) {
      for (j = 0; j <= range.steps; j++) {
        dec = range.steps > 0 ? range.lo + (range.hi - range.lo) * j / range.steps : range.lo;
        pos = getSunPosition(path.latitude, dec, hour);
        if (pos.altitude >= MIN_ALTITUDE) positions.push({azimuth: pos.azimuth, altitude: pos.altitude, hour: hour,
          declination: dec});
      }
    }
    (yield {type: 'score', items: positions, common: {tiles: !!grid}}).forEach(function(sc, i) {
      var p = Object.assign({}, positions[i], sc);
      if (grid) grid.push(p);
      if (!best || sc.total > best.total) best = p;
    });
    if (!best || best.total <= -1) return {azimuth: 0, altitude: 0, score: -1, shadowScore: 0};
    best = searchPathSun(levels, path, best, true, PATH_SEARCH_STEP);
    delete best.total;
    return best;
  }

  function getPathRange(path) {
    var lo = path.declinations ? path.declinations[0] : path.declination;
    var hi = path.declinations ? path.declinations[1] : path.declination;
    return {lo: lo, hi: hi, steps: Math.ceil((hi - lo) / DECLINATION_STEP)};
  }

  function searchPathSun(levels, path, start, fine, from, to) {
    var deg = Math.PI / 180, range = getPathRange(path), best, s, ds, moved;
    to = to || 0.25;
    function candidate(hour, dec) {
      var pos = getSunPosition(path.latitude, dec, hour);
      if (hour < -90 || hour > 90 || dec < range.lo || dec > range.hi || pos.altitude < MIN_ALTITUDE) return null;
      return Object.assign({azimuth: pos.azimuth * deg, altitude: pos.altitude * deg, hour: hour, declination: dec},
        scorePosition(levels, pos.azimuth * deg, pos.altitude * deg, fine));
    }
    best = candidate(start.hour, start.declination);
    if (!best) return null;
    ds = range.steps > 0 ? (range.hi - range.lo) / range.steps / 2 * from / PATH_SEARCH_STEP : 0;
    for (s = from; s >= to; ) {
      moved = false;
      [[-s, 0], [s, 0], [0, -ds], [0, ds]].forEach(function(d) {
        var c = d[0] || d[1] ? candidate(best.hour + d[0], best.declination + d[1]) : null;
        if (c && c.total > best.total) {
          best = c;
          moved = true;
        }
      });
      if (!moved) {
        s /= 2;
        ds /= 2;
      }
    }
    return best;
  }

  function scoreShadowEdges(level, azimuth, altitude) {
    return getEdgeScore(countShadowEdges(level, azimuth, altitude));
  }

  function countShadowEdges(level, azimuth, altitude, other, tiles) {
    var w = level.w, h = level.h, r = level.region, B = level.B, step = level.pairStep;
    var P = castTerrainShadow(level.Z, w, h, level.cellW, level.cellH, {azimuth: azimuth, altitude: altitude}, r);
    var Q = other ? castTerrainShadow(level.Z, w, h, level.cellW, level.cellH, other, r) : null;
    var sun = getSunVector(azimuth, altitude), pairs = 0, darker = 0, n = 0, d = 0;
    var tilePairs = tiles ? new Float32Array(tiles.tw * tiles.th) : null;
    var tileDarker = tiles ? new Float32Array(tiles.tw * tiles.th) : null;
    var x, y, i, j, k, u, v, t;
    if (level.work) level.work.fit(getRegionCells(r));
    for (y = r.y0; y < r.y1; y++) {
      for (x = r.x0; x < r.x1; x++) {
        i = y * w + x;
        if (!P[i] || Q && Q[i] || B[i] !== B[i] || !facesSun(level, x, y, sun)) continue;
        for (k = 0, n = 0, d = 0; k < 8; k++) {
          u = x + PAIR_DIRECTIONS[k][0] * step;
          v = y + PAIR_DIRECTIONS[k][1] * step;
          if (u < r.x0 || v < r.y0 || u >= r.x1 || v >= r.y1) continue;
          j = v * w + u;
          if (P[j] || Q && Q[j] || B[j] !== B[j] || !facesSun(level, u, v, sun)) continue;
          n++;
          d += B[i] < B[j] ? 1 : B[i] == B[j] ? 0.5 : 0;
        }
        pairs += n;
        darker += d;
        if (tiles && n > 0 && tiles.x[x] >= 0 && tiles.y[y] >= 0) {
          t = tiles.y[y] * tiles.tw + tiles.x[x];
          tilePairs[t] += n;
          tileDarker[t] += d;
        }
      }
    }
    return {pairs: pairs, darker: darker, tilePairs: tilePairs, tileDarker: tileDarker};
  }

  function getEdgeTiles(edges, fit) {
    var r = fit.region, T = fit.tile, f = edges.factor / fit.factor;
    var tw = Math.ceil((r.x1 - r.x0) / T), th = Math.ceil((r.y1 - r.y0) / T);
    function index(n, lo, hi, count) {
      var out = new Int32Array(n), c, k;
      for (k = 0; k < n; k++) {
        c = Math.floor((k + 0.5) * f);
        out[k] = c >= lo && c < hi ? Math.min(count - 1, (c - lo) / T | 0) : -1;
      }
      return out;
    }
    if (!edges.tiles) {
      edges.tiles = {x: index(edges.w, r.x0, r.x1, tw), y: index(edges.h, r.y0, r.y1, th), tw: tw, th: th};
    }
    return edges.tiles;
  }

  function scoreTiles(levels, azimuth, altitude) {
    var fit = levels.fit, edges = levels.coarseEdges, tiles = getEdgeTiles(edges, fit);
    var tileR = new Float32Array(tiles.tw * tiles.th), r = scoreSun(fit, azimuth, altitude, tileR), c, e;
    if (r <= -1) {
      return {total: -1, score: r, shadowScore: 0, tileR: tileR, pairs: new Float32Array(tileR.length),
        darker: new Float32Array(tileR.length)};
    }
    c = countShadowEdges(edges, azimuth, altitude, null, tiles);
    e = getEdgeScore(c);
    return {total: r + e, score: r, shadowScore: e, tileR: tileR, pairs: c.tilePairs, darker: c.tileDarker};
  }

  function sumTileScores(sc, tiles) {
    var sum = 0, n = 0, pairs = 0, darker = 0, t;
    for (t of tiles) {
      if (sc.tileR[t] === sc.tileR[t]) {
        sum += sc.tileR[t];
        n++;
      }
      pairs += sc.pairs[t];
      darker += sc.darker[t];
    }
    return {r: n > 0 ? sum / n : -1, pairs: pairs, darker: darker};
  }

  function getSummedTotal(o) {
    return o.r + getEdgeScore(o);
  }

  function getEdgeZ(a, b) {
    var sa = getEdgeShare(a), sb = getEdgeShare(b);
    var v = sa.v + sb.v;
    return v > 0 ? (sa.f - sb.f) / Math.sqrt(v) : 0;
  }

  function hasEdgeObservations(counts) {
    return counts.pairs / EDGE_PAIR_REDUNDANCY >= MIN_EDGE_OBSERVATIONS;
  }

  function getEdgeShare(counts) {
    var n = counts.pairs / EDGE_PAIR_REDUNDANCY, f, p;
    if (!hasEdgeObservations(counts)) return {f: 0.5, v: 0};
    f = counts.darker / counts.pairs;
    p = Math.min(0.95, Math.max(0.05, f));
    return {f: f, v: p * (1 - p) / n};
  }

  function getEdgeScore(counts) {
    var n = counts.pairs / EDGE_PAIR_REDUNDANCY, z = EDGE_SCORE_Z, z2 = z * z, f, mid, half;
    if (!(n > 0)) return 0;
    f = counts.darker / counts.pairs;
    mid = (f + z2 / (2 * n)) / (1 + z2 / n);
    half = z * Math.sqrt(f * (1 - f) / n + z2 / (4 * n * n)) / (1 + z2 / n);
    return Math.max(0, 2 * (mid - half) - 1);
  }

  var PAIR_DIRECTIONS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

  function getSunVector(azimuth, altitude) {
    return [Math.sin(azimuth) * Math.cos(altitude), Math.cos(azimuth) * Math.cos(altitude), Math.sin(altitude)];
  }

  function facesSun(level, x, y, sun) {
    var w = level.w, Z = level.Z, k = level.slopeStep;
    var xa = Math.max(0, x - k), xb = Math.min(w - 1, x + k), ya = Math.max(0, y - k), yb = Math.min(level.h - 1, y + k);
    var dx = (Z[y * w + xb] - Z[y * w + xa]) / ((xb - xa) * level.cellW);
    var dy = (Z[ya * w + x] - Z[yb * w + x]) / ((yb - ya) * level.cellH);
    return (sun[2] - dx * sun[0] - dy * sun[1]) / Math.sqrt(dx * dx + dy * dy + 1) > EDGE_FACING;
  }

  function shadowsConfirmSun(level, sun) {
    var c = getCastShadowContrast(level, sun.azimuth, sun.altitude);
    if (!(c.cells * level.cellW * level.cellH >= MIN_CONFIRM_AREA && c.contrast <= CONFIRM_CONTRAST)) return false;
    return [-Math.PI / 2, Math.PI / 2, Math.PI].every(function(d) {
      var o = getCastShadowContrast(level, sun.azimuth + d, sun.altitude);
      return o.cells === 0 || o.contrast >= c.contrast + CONFIRM_MARGIN;
    });
  }

  function getCastShadowContrast(level, azimuth, altitude) {
    var w = level.w, h = level.h, N = w * h, region = level.region, B = level.B;
    var P = castTerrainShadow(level.Z, w, h, level.cellW, level.cellH, {azimuth: azimuth, altitude: altitude},
      region);
    var sun = getSunVector(azimuth, altitude), lit = new Float32Array(N), litB = new Float32Array(N);
    var diffs = [], r, x, y, i;
    for (y = region.y0; y < region.y1; y++) {
      for (x = region.x0; x < region.x1; x++) {
        i = y * w + x;
        if (B[i] !== B[i] || !facesSun(level, x, y, sun)) continue;
        if (P[i]) {
          P[i] = 2;
        } else {
          lit[i] = 1;
          litB[i] = Math.log(B[i] + LOG_EPSILON);
        }
      }
    }
    r = Math.max(1, Math.round(CONFIRM_RADIUS / Math.sqrt(level.cellW * level.cellH)));
    boxMean(lit, w, h, r, lit);
    boxMean(litB, w, h, r, litB);
    for (i = 0; i < N; i++) {
      if (P[i] == 2 && lit[i] >= MIN_CONFIRM_LIT) diffs.push(Math.log(B[i] + LOG_EPSILON) - litB[i] / lit[i]);
    }
    return {contrast: diffs.length > 0 ? getMedian(diffs) : 0, cells: diffs.length};
  }

  function scoreSun(level, azimuth, altitude, tileR) {
    if (level.latitude != null && !isPossibleSun(level.latitude, azimuth, altitude)) {
      if (tileR) tileR.fill(NaN);
      return -1;
    }
    var r = level.region, w = level.w, T = level.tile, scored = level.scoredTiles;
    var tw = Math.ceil((r.x1 - r.x0) / T), th = Math.ceil((r.y1 - r.y0) / T);
    var nrm = getLevelNormals(level), NX = nrm.x, NY = nrm.y, NZ = nrm.z;
    var P = castTerrainShadow(level.Z, w, level.h, level.cellW, level.cellH,
      {azimuth: azimuth, altitude: altitude}, r);
    var sun = getSunVector(azimuth, altitude), sx = sun[0], sy = sun[1], sz = sun[2];
    var acc = new Float64Array(tw * 7), total = 0, wsum = 0;
    var tx, ty, x, y, y1, i, k, a, b, n, cov, va, vb, rr, B;
    if (level.work) level.work.fit(getRegionCells(r));
    B = getLevelLogBrightness(level);
    for (ty = 0; ty < th; ty++) {
      acc.fill(0);
      y1 = Math.min(r.y1, r.y0 + (ty + 1) * T);
      for (y = r.y0 + ty * T; y < y1; y++) {
        for (x = r.x0; x < r.x1; x++) {
          i = y * w + x;
          b = B[i];
          if (b !== b || NZ[i] !== NZ[i]) continue;
          a = P[i] ? 0 : NX[i] * sx + NY[i] * sy + NZ[i] * sz;
          a = Math.log((a > 0 ? a : 0) + FIT_DIFFUSE);
          k = ((x - r.x0) / T | 0) * 7;
          acc[k]++;
          acc[k + 1] += a;
          acc[k + 2] += b;
          acc[k + 3] += a * a;
          acc[k + 4] += b * b;
          acc[k + 5] += a * b;
          acc[k + 6] += P[i];
        }
      }
      for (tx = 0; tx < tw; tx++) {
        k = tx * 7;
        n = acc[k];
        rr = NaN;
        if (n >= MIN_TILE_CELLS && (!scored || scored[ty * tw + tx] || acc[k + 6] >= FLAT_TILE_SHADOWS * n)) {
          cov = acc[k + 5] / n - acc[k + 1] / n * acc[k + 2] / n;
          va = acc[k + 3] / n - (acc[k + 1] / n) * (acc[k + 1] / n);
          vb = acc[k + 4] / n - (acc[k + 2] / n) * (acc[k + 2] / n);
          if (va > 1e-9 && vb > 0) {
            rr = cov / Math.sqrt(va * vb);
            total += n * rr;
            wsum += n;
          }
        }
        if (tileR) tileR[ty * tw + tx] = rr;
      }
    }
    return wsum > 0 ? total / wsum : -1;
  }

  function getFitLevel(Z, B, w, h, cellW, cellH, region, maxCells, maxCell) {
    var cells = (region.x1 - region.x0) * (region.y1 - region.y0);
    var f = Math.min(Math.ceil(Math.sqrt(cells / maxCells)),
      Math.floor(maxCell / Math.max(cellW, cellH)));
    f = Math.max(1, f);
    var tile = Math.max(MIN_FIT_TILE, Math.round(Math.sqrt(cells / (f * f) / FIT_TILES)));
    if (f == 1) return {Z: Z, B: B, w: w, h: h, cellW: cellW, cellH: cellH, region: region, factor: 1, tile: tile};
    return {
      Z: downsampleMeans(Z, w, h, f),
      B: downsampleMeans(B, w, h, f),
      w: Math.ceil(w / f),
      h: Math.ceil(h / f),
      cellW: cellW * f,
      cellH: cellH * f,
      region: {x0: Math.floor(region.x0 / f), y0: Math.floor(region.y0 / f),
        x1: Math.ceil(region.x1 / f), y1: Math.ceil(region.y1 / f)},
      factor: f,
      tile: tile
    };
  }

  function cropLevel(level, region, margin) {
    var x0 = Math.max(0, region.x0 - margin), y0 = Math.max(0, region.y0 - margin);
    var x1 = Math.min(level.w, region.x1 + margin), y1 = Math.min(level.h, region.y1 + margin);
    var w = x1 - x0, h = y1 - y0, Z = new Float32Array(w * h), B = new Float32Array(w * h), y;
    for (y = 0; y < h; y++) {
      Z.set(level.Z.subarray((y + y0) * level.w + x0, (y + y0) * level.w + x1), y * w);
      B.set(level.B.subarray((y + y0) * level.w + x0, (y + y0) * level.w + x1), y * w);
    }
    return {Z: Z, B: B, w: w, h: h, cellW: level.cellW, cellH: level.cellH, factor: level.factor,
      tile: level.tile, region: {x0: region.x0 - x0, y0: region.y0 - y0, x1: region.x1 - x0, y1: region.y1 - y0},
      work: level.work, latitude: level.latitude, x0: x0, y0: y0};
  }

  function getLevelNormals(level) {
    if (!level.normals) level.normals = getNormals(level.Z, level.w, level.h, level.cellW, level.cellH);
    return level.normals;
  }

  function downsampleMeans(src, w, h, f) {
    var cw = Math.ceil(w / f), ch = Math.ceil(h / f);
    var sum = new Float64Array(cw * ch), count = new Uint32Array(cw * ch);
    var out = new Float32Array(cw * ch);
    var x, y, i, v;
    for (y = 0; y < h; y++) {
      for (x = 0; x < w; x++) {
        v = src[y * w + x];
        if (v !== v) continue;
        i = Math.floor(y / f) * cw + Math.floor(x / f);
        sum[i] += v;
        count[i]++;
      }
    }
    for (i = 0; i < out.length; i++) out[i] = count[i] > 0 ? sum[i] / count[i] : NaN;
    return out;
  }

  function getNormals(Z, w, h, cellW, cellH) {
    var NX = new Float32Array(w * h), NY = new Float32Array(w * h);
    var NZ = new Float32Array(w * h).fill(NaN);
    var x, y, i, xa, xb, ya, yb, dx, dy, m;
    for (y = 0; y < h; y++) {
      ya = y > 0 ? y - 1 : y;
      yb = y < h - 1 ? y + 1 : y;
      for (x = 0; x < w; x++) {
        xa = x > 0 ? x - 1 : x;
        xb = x < w - 1 ? x + 1 : x;
        if (xa == xb || ya == yb) continue;
        i = y * w + x;
        dx = (Z[y * w + xb] - Z[y * w + xa]) / ((xb - xa) * cellW);
        dy = (Z[ya * w + x] - Z[yb * w + x]) / ((yb - ya) * cellH);
        if (dx !== dx || dy !== dy) continue;
        m = Math.sqrt(dx * dx + dy * dy + 1);
        NX[i] = -dx / m;
        NY[i] = -dy / m;
        NZ[i] = 1 / m;
      }
    }
    return {x: NX, y: NY, z: NZ};
  }

  function* fitRegionSuns(levels, sun, path, grid) {
    var level = levels.fit, r = level.region, T = level.tile;
    var tw = Math.ceil((r.x1 - r.x0) / T), th = Math.ceil((r.y1 - r.y0) / T);
    var single = {suns: [sun], labels: null, tw: tw, th: th};
    var work = level.work, w = path ? FIT_WORK.path : FIT_WORK.free, cells = getRegionFitCells(levels);
    var refit = {tw: tw, th: th, path: path}, cache = new Map(), base, cands, suns, out, iter, prev;
    base = (yield* scoreSuns([sun], cache))[0];
    cands = getRegionCandidates(grid, base, sun, tw, th);
    if (work) work.expect(cands.length > 0 ? (w.refits + w.areas) * cells : 0);
    if (cands.length === 0) return single;
    suns = yield {type: 'refit', common: Object.assign({from: REGION_SEARCH_STEP}, refit), items: cands};
    out = yield* labelRegionSuns(getDistinctSuns([sun].concat(suns)), cache, tw, th, LABEL_MARGIN);
    for (iter = 0; iter < MAX_REFITS && out.labels; iter++) {
      suns = yield {type: 'refit', common: Object.assign({from: REFIT_SEARCH_STEP, to: REFIT_PRECISION}, refit),
        items: out.suns.map(function(s, k) { return {labels: out.labels, k: k, sun: s}; })};
      prev = out.labels;
      out = yield* labelRegionSuns(getDistinctSuns(suns), cache, tw, th, 0);
      if (out.labels && out.suns.length == suns.length && out.labels.filter(function(l, t) {
        return l != prev[t];
      }).length <= SETTLED_LABELS * prev.length) break;
    }
    if (work) work.expect(out.labels ? w.areas * cells : 0);
    if (out.labels) out = yield* fitAreaSuns(out, refit);
    if (out.labels) out = yield* mergeUnsupportedAreas(out, cache, sun, base, refit);
    return out.labels ? out : single;
  }

  function hasRegions(level) {
    var r = level.region, T = level.tile;
    return Math.ceil((r.x1 - r.x0) / T) * Math.ceil((r.y1 - r.y0) / T) >= MIN_CANDIDATE_TILES;
  }

  function getRegionCandidates(grid, base, sun, tw, th) {
    var deg = Math.PI / 180, own = {azimuth: sun.azimuth / deg, altitude: sun.altitude / deg};
    var found = new Map();
    getCandidateRegions(tw, th).forEach(function(tiles) {
      var top = -1, topTotal = -Infinity, z, i, total;
      for (i = 0; i < grid.length; i++) {
        if (grid[i].total <= -1) continue;
        total = getSummedTotal(sumTileScores(grid[i], tiles));
        if (total > topTotal) {
          top = i;
          topTotal = total;
        }
      }
      if (top < 0 || getSunAngle(grid[top], own) < CANDIDATE_SPACING) return;
      z = Math.max(getPairedZ(grid[top].tileR, base.tileR, tiles),
        getEdgeZ(sumTileScores(grid[top], tiles), sumTileScores(base, tiles)));
      if (z >= CANDIDATE_Z && !(found.has(top) && found.get(top).z >= z)) found.set(top, {z: z, tiles: tiles});
    });
    return Array.from(found.entries()).sort(function(a, b) {
      return b[1].z - a[1].z || a[0] - b[0];
    }).slice(0, MAX_CANDIDATES).map(function(e) {
      var p = grid[e[0]], labels = new Int8Array(tw * th), s = {azimuth: p.azimuth * deg, altitude: p.altitude * deg};
      e[1].tiles.forEach(function(t) { labels[t] = 1; });
      if (p.hour !== undefined) {
        s.hour = p.hour;
        s.declination = p.declination;
      }
      return {labels: labels, k: 1, sun: s};
    });
  }

  function getCandidateRegions(tw, th) {
    var out = [];
    function add(x0, x1, y0, y1) {
      var tiles = [], x, y;
      for (y = y0; y < y1; y++) {
        for (x = x0; x < x1; x++) tiles.push(y * tw + x);
      }
      if (tiles.length >= MIN_REGION_TILES && tiles.length < tw * th) out.push(tiles);
    }
    function at(size, i, n) {
      return Math.round(size * i / n);
    }
    CANDIDATE_BLOCKS.forEach(function(n) {
      for (var by = 0; by < n; by++) {
        for (var bx = 0; bx < n; bx++) add(at(tw, bx, n), at(tw, bx + 1, n), at(th, by, n), at(th, by + 1, n));
      }
    });
    CANDIDATE_STRIPS.forEach(function(n) {
      for (var i = 0; i < n; i++) {
        add(at(tw, i, n), at(tw, i + 1, n), 0, th);
        add(0, tw, at(th, i, n), at(th, i + 1, n));
      }
    });
    return out;
  }

  function getDistinctSuns(suns) {
    return suns.filter(function(s, k) {
      return !suns.slice(0, k).some(function(s2) { return isSameSun(s, s2); });
    });
  }

  function* scoreSuns(suns, cache) {
    var missing = suns.filter(function(s, k) {
      return !cache.has(getSunKey(s)) && suns.findIndex(function(s2) { return getSunKey(s2) == getSunKey(s); }) == k;
    });
    if (missing.length > 0) {
      (yield {type: 'tiles', items: missing}).forEach(function(sc, k) {
        cache.set(getSunKey(missing[k]), sc);
      });
    }
    return suns.map(function(s) { return cache.get(getSunKey(s)); });
  }

  function getSunKey(sun) {
    return sun.azimuth + ',' + sun.altitude;
  }

  function* labelRegionSuns(suns, cache, tw, th, margin) {
    var scores = yield* scoreSuns(suns, cache);
    var labels = labelTiles(scores.map(function(sc) { return getTileTotals(sc, tw, th); }), tw, th, margin);
    return compactSuns(suns, labels, tw, th, true);
  }

  function getTileTotals(sc, tw, th) {
    var out = new Float32Array(tw * th), x, y, dx, dy, u, v, t, pairs, darker;
    for (y = 0; y < th; y++) {
      for (x = 0; x < tw; x++) {
        t = y * tw + x;
        pairs = 0;
        darker = 0;
        for (dy = -1; dy <= 1; dy++) {
          for (dx = -1; dx <= 1; dx++) {
            u = x + dx;
            v = y + dy;
            if (u < 0 || v < 0 || u >= tw || v >= th) continue;
            pairs += sc.pairs[v * tw + u];
            darker += sc.darker[v * tw + u];
          }
        }
        out[t] = sc.tileR[t] + getEdgeScore({pairs: pairs, darker: darker});
      }
    }
    return out;
  }

  function* mergeUnsupportedAreas(regions, cache, sun, base, refit) {
    var tw = regions.tw, th = regions.th, suns = regions.suns.concat(), labels = regions.labels;
    var all = sumTileScores(base, base.tileR.map(function(v, t) { return t; }));
    var ref = all.pairs > 0 ? all.darker / all.pairs : NaN, edgeBased = sun.shadowScore > 0;
    var own = edgeBased ? suns.findIndex(function(s) { return isSameSun(s, sun); }) : -2;
    var disputes = new Map(), scores, areas, areaLabels, tasks, weakest, target;
    if (own == -1) {
      own = suns.length;
      suns.push(sun);
    }
    scores = yield* scoreSuns(suns, cache);
    function rivals(area) {
      var out = getNeighborLabels(labels, tw, area);
      if (own >= 0 && labels[area[0]] != own && !out.includes(own)) out.push(own);
      return out;
    }
    function key(area, k, j) {
      return area.join(',') + ':' + Math.min(k, j) + ':' + Math.max(k, j);
    }
    function support(area, k, j) {
      var d = disputes.get(key(area, k, j)), zr = getPairedZ(scores[k].tileR, scores[j].tileR, area);
      var ea = sumTileScores(scores[k], area), eb = sumTileScores(scores[j], area);
      var ze = hasEdgeObservations(ea) && hasEdgeObservations(eb) ? getEdgeZ(ea, eb) : NaN;
      return k < j ? getAreaSupport(zr, ze, d.a, d.b, ref, edgeBased) : getAreaSupport(zr, ze, d.b, d.a, ref, edgeBased);
    }
    for (;;) {
      areas = getLabelAreas(labels, tw).sort(function(a, b) { return a.length - b.length || a[0] - b[0]; });
      areaLabels = new Int32Array(tw * th);
      tasks = [];
      areas.forEach(function(area, a) {
        var k = labels[area[0]];
        area.forEach(function(t) { areaLabels[t] = a; });
        rivals(area).forEach(function(j) {
          if (!disputes.has(key(area, k, j))) tasks.push({area: area, k: Math.min(k, j), j: Math.max(k, j), a: a});
        });
      });
      if (tasks.length > 0) {
        (yield {type: 'dispute', common: refit, items: tasks.map(function(o) {
          return {labels: areaLabels, k: o.a, sun: suns[o.k], other: suns[o.j]};
        })}).forEach(function(d, n) {
          disputes.set(key(tasks[n].area, tasks[n].k, tasks[n].j), d);
        });
      }
      weakest = null;
      areas.forEach(function(area) {
        var k = labels[area[0]];
        rivals(area).forEach(function(j) {
          var v = support(area, k, j);
          if (v < REGION_Z && (!weakest || v < weakest.v)) weakest = {area: area, v: v};
        });
      });
      if (!weakest) break;
      target = null;
      rivals(weakest.area).forEach(function(j) {
        var v = support(weakest.area, j, labels[weakest.area[0]]), m = getMeanScore(scores[j].tileR, weakest.area);
        if (!target || v > target.v || v == target.v && m > target.m) target = {j: j, v: v, m: m};
      });
      weakest.area.forEach(function(t) { labels[t] = target.j; });
    }
    return compactSuns(suns, labels, tw, th);
  }

  function getAreaSupport(zr, ze, a, b, ref, edgeBased) {
    var ea = getEdgeEvidence(a, ref), eb = getEdgeEvidence(b, ref), strength = -Infinity;
    if (zr <= -CONFLICT_Z || ze <= -CONFLICT_Z || eb.real && !ea.real || ea.refuted && !eb.refuted && !eb.real) {
      return -Infinity;
    }
    if (ea.real && !eb.real) strength = ea.z;
    if (eb.refuted && !ea.refuted) strength = Math.max(strength, -eb.z);
    if (edgeBased && strength == -Infinity) return -Infinity;
    return Math.max(zr, strength);
  }

  function getEdgeEvidence(counts, ref) {
    var s = getEdgeShare(counts), z = s.v > 0 ? (s.f - (0.5 + ref) / 2) / Math.sqrt(s.v) : NaN;
    return {real: z >= CONFLICT_Z, refuted: z <= -CONFLICT_Z, z: z};
  }

  function getPairedZ(ra, rb, tiles) {
    var count = tiles ? tiles.length : ra.length, n = 0, sum = 0, sum2 = 0, j, t, d, mean, sd;
    for (j = 0; j < count; j++) {
      t = tiles ? tiles[j] : j;
      d = ra[t] - rb[t];
      if (d !== d) continue;
      n++;
      sum += d;
      sum2 += d * d;
    }
    if (n < MIN_PAIRED_TILES) return -Infinity;
    mean = sum / n;
    sd = Math.sqrt(Math.max(1e-12, (sum2 - n * mean * mean) / (n - 1)));
    return mean / (sd / Math.sqrt(n));
  }

  function getNeighborLabels(labels, tw, area) {
    var own = labels[area[0]], out = [], t, u;
    for (t of area) {
      for (u of [t % tw > 0 ? t - 1 : -1, t % tw < tw - 1 ? t + 1 : -1, t - tw, t + tw]) {
        if (u >= 0 && u < labels.length && labels[u] != own && !out.includes(labels[u])) out.push(labels[u]);
      }
    }
    return out;
  }

  function getMeanScore(arr, tiles) {
    var sum = 0, n = 0, t;
    for (t of tiles) {
      if (arr[t] !== arr[t]) continue;
      sum += arr[t];
      n++;
    }
    return n > 0 ? sum / n : -Infinity;
  }

  function* fitAreaSuns(regions, refit) {
    var tw = regions.tw, th = regions.th, areas = getLabelAreas(regions.labels, tw);
    var areaLabels = new Int32Array(tw * th), suns = [], labels = new Int8Array(tw * th), fits;
    areas.forEach(function(area, a) {
      area.forEach(function(t) { areaLabels[t] = a; });
    });
    fits = yield {type: 'refit', common: Object.assign({from: REFIT_SEARCH_STEP}, refit), items: areas.map(function(area, a) {
      return {labels: areaLabels, k: a, sun: regions.suns[regions.labels[area[0]]]};
    })};
    areas.forEach(function(area, a) {
      var sun = fits[a];
      var k = suns.findIndex(function(s) { return isSameSun(s, sun); });
      if (k < 0) {
        k = suns.length;
        suns.push(sun);
      }
      area.forEach(function(t) { labels[t] = k; });
    });
    return {suns: suns, labels: suns.length > 1 ? labels : null, tw: tw, th: th};
  }

  function refitSun(levels, labels, k, tw, th, sun, path, from, to) {
    var deg = Math.PI / 180, sub = getAreaLevels(levels, labels, k, tw, th), best;
    if (!sub) return sun;
    to = to || 0.5;
    if (path) {
      best = searchPathSun(sub, path, sun, false, from, to / 2);
    } else {
      best = Object.assign({azimuth: sun.azimuth / deg, altitude: sun.altitude / deg},
        scorePosition(sub, sun.azimuth, sun.altitude, false));
      best = searchSun(sub, best, false, from, to);
      best = {azimuth: best.azimuth * deg, altitude: best.altitude * deg, score: best.score,
        shadowScore: best.shadowScore};
    }
    if (!best || !(best.score > -1)) return sun;
    delete best.total;
    return best;
  }

  function getAreaLevels(levels, labels, k, tw, th) {
    var fit = levels.fit, ce = levels.coarseEdges, r = fit.region, T = fit.tile, f = fit.factor / ce.factor;
    var tiles = getEdgeTiles(ce, fit), tx0 = tw, ty0 = th, tx1 = -1, ty1 = -1;
    var t, tx, ty, x, y, sub, region, crop;
    for (t = 0; t < labels.length; t++) {
      if (labels[t] != k) continue;
      tx = t % tw;
      ty = t / tw | 0;
      tx0 = Math.min(tx0, tx); tx1 = Math.max(tx1, tx);
      ty0 = Math.min(ty0, ty); ty1 = Math.max(ty1, ty);
    }
    if (tx1 < 0) return null;
    region = {x0: r.x0 + tx0 * T, y0: r.y0 + ty0 * T,
      x1: Math.min(r.x1, r.x0 + (tx1 + 1) * T), y1: Math.min(r.y1, r.y0 + (ty1 + 1) * T)};
    sub = cropLevel(fit, region, Math.ceil(REGION_MARGIN / Math.max(fit.cellW, fit.cellH)));
    for (y = sub.region.y0; y < sub.region.y1; y++) {
      for (x = sub.region.x0; x < sub.region.x1; x++) {
        tx = tx0 + ((x - sub.region.x0) / T | 0);
        ty = ty0 + ((y - sub.region.y0) / T | 0);
        if (labels[ty * tw + tx] != k) sub.B[y * sub.w + x] = NaN;
      }
    }
    if (fit.scoredTiles) {
      t = tx1 - tx0 + 1;
      sub.scoredTiles = new Uint8Array(t * (ty1 - ty0 + 1));
      for (ty = ty0; ty <= ty1; ty++) {
        for (tx = tx0; tx <= tx1; tx++) sub.scoredTiles[(ty - ty0) * t + tx - tx0] = fit.scoredTiles[ty * tw + tx];
      }
    }
    crop = cropLevel(ce, {x0: Math.floor(region.x0 * f), y0: Math.floor(region.y0 * f),
      x1: Math.min(ce.w, Math.ceil(region.x1 * f)), y1: Math.min(ce.h, Math.ceil(region.y1 * f))},
    Math.ceil(REGION_MARGIN / Math.max(ce.cellW, ce.cellH)));
    crop.pairStep = ce.pairStep;
    crop.slopeStep = ce.slopeStep;
    for (y = crop.region.y0; y < crop.region.y1; y++) {
      for (x = crop.region.x0; x < crop.region.x1; x++) {
        tx = tiles.x[x + crop.x0];
        ty = tiles.y[y + crop.y0];
        if (tx < 0 || ty < 0 || labels[ty * tw + tx] != k) crop.B[y * crop.w + x] = NaN;
      }
    }
    return {fit: sub, coarseEdges: crop, edges: crop};
  }

  function isSameSun(a, b) {
    var deg = Math.PI / 180;
    var daz = Math.abs(a.azimuth - b.azimuth) / deg;
    return Math.min(daz, 360 - daz) < SAME_SUN && Math.abs(a.altitude - b.altitude) / deg < SAME_SUN;
  }

  function labelTiles(tileR, tw, th, margin) {
    var nt = tw * th, labels = new Int8Array(nt).fill(-1), t, k, best, base;
    var mean = tileR.map(function(arr) { return getNeighborMeans(arr, tw, th); });
    if (margin === undefined) margin = LABEL_MARGIN;
    for (t = 0; t < nt; t++) {
      base = mean[0][t];
      if (base !== base) continue;
      best = 0;
      for (k = 1; k < mean.length; k++) {
        if (mean[k][t] > base + margin && (best === 0 || mean[k][t] > mean[best][t])) best = k;
      }
      labels[t] = best;
    }
    labels = modeFilter(labels, tw, th, tileR.length);
    for (t = 0; t < nt; t++) if (labels[t] < 0) labels[t] = 0;
    mergeSmallAreas(labels, tw, th, tileR.length, MIN_REGION_TILES);
    return labels;
  }

  function getNeighborMeans(arr, tw, th) {
    var out = new Float32Array(arr.length), x, y, dx, dy, u, v, s, n, a;
    for (y = 0; y < th; y++) {
      for (x = 0; x < tw; x++) {
        s = 0;
        n = 0;
        for (dy = -1; dy <= 1; dy++) {
          for (dx = -1; dx <= 1; dx++) {
            u = x + dx;
            v = y + dy;
            if (u < 0 || v < 0 || u >= tw || v >= th) continue;
            a = arr[v * tw + u];
            if (a !== a) continue;
            s += a;
            n++;
          }
        }
        out[y * tw + x] = arr[y * tw + x] === arr[y * tw + x] ? s / n : NaN;
      }
    }
    return out;
  }

  function mergeSmallAreas(labels, tw, th, K, minSize) {
    var areas = getLabelAreas(labels, tw), counts = new Uint32Array(K), i, a, k, best, t, u;
    areas.sort(function(a, b) { return a.length - b.length; });
    for (i = 0; i < areas.length; i++) {
      a = areas[i];
      if (a.length >= minSize) break;
      counts.fill(0);
      for (k = 0; k < a.length; k++) {
        t = a[k];
        for (u of [t % tw > 0 ? t - 1 : -1, t % tw < tw - 1 ? t + 1 : -1, t - tw, t + tw]) {
          if (u >= 0 && u < labels.length && labels[u] != labels[t]) counts[labels[u]]++;
        }
      }
      best = -1;
      for (k = 0; k < K; k++) if (counts[k] > 0 && (best < 0 || counts[k] > counts[best])) best = k;
      if (best < 0) continue;
      for (k = 0; k < a.length; k++) labels[a[k]] = best;
    }
  }

  function getLabelAreas(labels, tw) {
    var seen = new Uint8Array(labels.length), areas = [], stack, area, t, u, s;
    for (s = 0; s < labels.length; s++) {
      if (seen[s]) continue;
      area = [];
      stack = [s];
      seen[s] = 1;
      while (stack.length > 0) {
        t = stack.pop();
        area.push(t);
        for (u of [t % tw > 0 ? t - 1 : -1, t % tw < tw - 1 ? t + 1 : -1, t - tw, t + tw]) {
          if (u >= 0 && u < labels.length && !seen[u] && labels[u] == labels[s]) {
            seen[u] = 1;
            stack.push(u);
          }
        }
      }
      areas.push(area);
    }
    return areas;
  }

  function modeFilter(labels, tw, th, K) {
    var out = new Int8Array(labels.length), counts = new Uint8Array(K);
    var x, y, dx, dy, u, v, k, best, l;
    for (y = 0; y < th; y++) {
      for (x = 0; x < tw; x++) {
        counts.fill(0);
        for (dy = -1; dy <= 1; dy++) {
          for (dx = -1; dx <= 1; dx++) {
            u = x + dx;
            v = y + dy;
            if (u < 0 || v < 0 || u >= tw || v >= th) continue;
            l = labels[v * tw + u];
            if (l >= 0) counts[l]++;
          }
        }
        l = labels[y * tw + x];
        best = l;
        for (k = 0; k < K; k++) {
          if (counts[k] > (best >= 0 ? counts[best] : 0)) best = k;
        }
        out[y * tw + x] = best;
      }
    }
    return out;
  }

  function compactSuns(suns, labels, tw, th, keepFirst) {
    var used = suns.map(function(s, k) { return keepFirst && k === 0 || labels.includes(k); });
    var index = [], kept = [], t;
    suns.forEach(function(s, k) {
      index[k] = used[k] ? kept.length : 0;
      if (used[k]) kept.push(s);
    });
    for (t = 0; t < labels.length; t++) labels[t] = index[labels[t]];
    return {suns: kept, labels: kept.length > 1 ? labels : null, tw: tw, th: th};
  }

  function getCellLighting(terrain, region, demPixelSize, regions, level) {
    var w = terrain.width, h = terrain.height, suns = regions.suns;
    var cell = Math.sqrt(terrain.cellWidth * terrain.cellHeight);
    var rs = Math.round(Math.max(NORMAL_SMOOTHING * demPixelSize, MIN_NORMAL_SMOOTHING) / cell);
    var nrm = getNormals(rs > 0 ? boxMeanValid(boxMeanValid(terrain.Z, w, h, rs), w, h, rs) : terrain.Z, w, h,
      terrain.cellWidth, terrain.cellHeight);
    var shadows = suns.map(function(sun) {
      return castTerrainShadow(terrain.Z, w, h, terrain.cellWidth, terrain.cellHeight, sun, region);
    });
    var lowered = suns.map(function(sun) {
      var alt = Math.max(MIN_ALTITUDE * Math.PI / 180, sun.altitude - NEAR_SHADOW_ALTITUDE * Math.PI / 180);
      return castTerrainShadow(terrain.Z, w, h, terrain.cellWidth, terrain.cellHeight,
        {azimuth: sun.azimuth, altitude: alt}, region);
    });
    var near = new Uint8Array(w * h), inNear;
    var vecs = suns.map(function(sun) { return getSunVector(sun.azimuth, sun.altitude); });
    var I = new Float32Array(w * h).fill(NaN), flat = new Float32Array(w * h).fill(NaN);
    var direct = new Float32Array(w * h).fill(NaN);
    var weights = new Float64Array(suns.length);
    var f = level.factor, lr = level.region, T = level.tile, labels = regions.labels;
    var tw = regions.tw, th = regions.th;
    var x, y, i, k, v, s, sum, fsum, dsum, u, t, u0, t0, u1, t1, fu, ft;
    for (y = region.y0; y < region.y1; y++) {
      for (x = region.x0; x < region.x1; x++) {
        i = y * w + x;
        if (nrm.z[i] !== nrm.z[i]) continue;
        if (labels) {
          weights.fill(0);
          u = ((x + 0.5) / f - lr.x0) / T - 0.5;
          t = ((y + 0.5) / f - lr.y0) / T - 0.5;
          u0 = Math.max(0, Math.min(tw - 1, Math.floor(u)));
          t0 = Math.max(0, Math.min(th - 1, Math.floor(t)));
          u1 = Math.min(tw - 1, u0 + 1);
          t1 = Math.min(th - 1, t0 + 1);
          fu = Math.max(0, Math.min(1, u - u0));
          ft = Math.max(0, Math.min(1, t - t0));
          weights[labels[t0 * tw + u0]] += (1 - fu) * (1 - ft);
          weights[labels[t0 * tw + u1]] += fu * (1 - ft);
          weights[labels[t1 * tw + u0]] += (1 - fu) * ft;
          weights[labels[t1 * tw + u1]] += fu * ft;
        } else {
          weights[0] = 1;
        }
        sum = 0;
        fsum = 0;
        dsum = 0;
        inNear = 1;
        for (k = 0; k < suns.length; k++) {
          if (weights[k] === 0) continue;
          v = vecs[k];
          s = nrm.x[i] * v[0] + nrm.y[i] * v[1] + nrm.z[i] * v[2];
          if (s < 0) s = 0;
          dsum += weights[k] * s;
          sum += shadows[k][i] ? 0 : weights[k] * s;
          fsum += weights[k] * v[2];
          inNear &= lowered[k][i];
        }
        I[i] = sum;
        direct[i] = dsum;
        flat[i] = fsum;
        near[i] = inNear;
      }
    }
    return {I: I, direct: direct, flat: flat, near: near};
  }

  function getPixelLighting(lin, valid, I, W, H, band) {
    var N = W * H, isShadow = new Float32Array(N), logY = new Float32Array(N), out = I.slice();
    var lit = new Float32Array(N), shade = new Float32Array(N), litI = new Float32Array(N);
    var near, r, mLit, wLit, mShade, wShade, mI, i, a, b, s;
    for (i = 0; i < N; i++) {
      isShadow[i] = I[i] === 0 ? 1 : 0;
      logY[i] = Math.log(getLinearLuma(lin, i) + 1e-4);
    }
    near = boxMean(isShadow, W, H, band, isShadow);
    for (i = 0; i < N; i++) {
      if (!valid[i] || out[i] !== out[i]) continue;
      if (near[i] > 0.999) {
        shade[i] = 1;
      } else if (near[i] < 0.001) {
        lit[i] = 1;
        litI[i] = out[i];
      }
    }
    r = Math.round(band * SHADOW_REFERENCE);
    wLit = boxMean(lit, W, H, r);
    wShade = boxMean(shade, W, H, r);
    mI = boxMean(litI, W, H, r, litI);
    for (i = 0; i < N; i++) {
      lit[i] *= logY[i];
      shade[i] *= logY[i];
    }
    mLit = boxMean(lit, W, H, r, lit);
    mShade = boxMean(shade, W, H, r, shade);
    for (i = 0; i < N; i++) {
      if (!(near[i] > 0.001 && near[i] < 0.999 && wLit[i] > 0.01 && wShade[i] > 0.01)) continue;
      a = mLit[i] / wLit[i];
      b = mShade[i] / wShade[i];
      if (a - b < MIN_SHADOW_CONTRAST) continue;
      s = Math.max(0, Math.min(1, (a - logY[i]) / (a - b)));
      out[i] = (1 - s) * mI[i] / wLit[i];
    }
    return out;
  }

  function deshadowImage(image, terrain, nir, pixelSize, demPixelSize, path, progress, options) {
    return runFitSteps(deshadowSteps(image, terrain, nir, pixelSize, demPixelSize, path, progress, options));
  }

  function deshadowImageWithHelpers(image, terrain, nir, pixelSize, demPixelSize, path, progress, options,
      helpers) {
    return runFitStepsWithHelpers(deshadowSteps(image, terrain, nir, pixelSize, demPixelSize, path, progress, options),
      helpers.map(getMessagePortClient));
  }

  function* deshadowSteps(image, terrain, nir, pixelSize, demPixelSize, path, progress, options) {
    var W = image.width, H = image.height, N = W * H;
    var work = getWorkTracker(progress || function() {}, N);
    var valid = getValidPixels(image);
    var lin = getLinearImage(image);
    var region = getTerrainRegion(terrain, W, H);
    demPixelSize = Math.max(demPixelSize, Math.sqrt(terrain.cellWidth * terrain.cellHeight));
    var cells = getPixelCells(terrain, W, H);
    var result = {samples: null, sun: null, suns: null, diffuse: null, shadowGains: null,
      shadowShare: 0, failure: null};
    if (valid.indexOf(1) == -1) {
      result.failure = 'empty';
      return result;
    }
    var brightness = getCellMeans(getLinearLumas(lin, N), cells, terrain, valid);
    var levels = getFitLevels(terrain.Z, brightness, terrain.width, terrain.height, terrain.cellWidth,
      terrain.cellHeight, region, !path, demPixelSize);
    var level = levels.fit;
    setLevelsContext(levels, work, terrain.latitude);
    work.expect(getFitWork(levels, path));
    work.rest(PROGRESS.setup);
    yield {type: 'load', levels: levels, work: work};
    var grid = hasRegions(level) ? [] : null;
    var sun = path ? yield* fitPathSun(levels, path, grid) : yield* fitImageSun(levels, grid);
    var regions, light, tile, margin, all, classes, ratios, litRatios, pixelI, gains, inShadow, nValid, i;
    var byShadows = true;
    var flat, direct, hardI, predicted, shadows, refined;
    result.sun = sun;
    if (sun.score > 0 && sun.score < MIN_SUN_FIT && shadowsConfirmSun(levels.coarseEdges, sun)) {
      sun.confirmed = true;
    }
    regions = grid && sun.score > -1 ? yield* fitRegionSuns(levels, sun, path, grid) :
      {suns: [sun], labels: null};
    work.expect(0);
    if (!isSunFitted(sun) && regions.labels && regionSunsAreFitted(levels, regions)) {
      sun = result.sun = getLargestRegionSun(regions);
    }
    if (!isSunFitted(sun)) {
      result.failure = 'fit';
      return result;
    }
    if (sun.altitude * 180 / Math.PI < MIN_ALTITUDE + 0.5) {
      result.failure = 'altitude';
      return result;
    }
    light = getCellLighting(terrain, region, demPixelSize, regions, level);
    result.suns = getSunShares(regions, level, light, cells, terrain.width, valid, N);
    work.rest(PROGRESS.lighting);
    tile = Math.max(MIN_C_TILE, Math.round(C_TILE / pixelSize), Math.ceil(Math.sqrt(N / MAX_C_TILES)));
    margin = Math.max(1, Math.round(SHADOW_MARGIN * Math.max(demPixelSize, pixelSize) / pixelSize));
    flat = getPixelValues(light.flat, cells, Float32Array);
    direct = getPixelValues(light.direct, cells, Float32Array);
    hardI = getPixelValues(light.I, cells, Float32Array);
    for (i = 0, predicted = new Uint8Array(N); i < N; i++) predicted[i] = hardI[i] === 0 ? 1 : 0;
    shadows = getPixelShadows(image, nir, valid, predicted, getPixelValues(light.near, cells, Uint8Array),
      cells, terrain, region, regions,
      W, H, pixelSize, demPixelSize, work.rest, !!(options && options.balancedThreshold),
      options && options.imageShadows, !!(options && options.despeckle),
      Math.max(demPixelSize, options && options.demSpacing || 0), {direct: direct, flat: flat});
    work.rest(PROGRESS.shadows);
    result.masked = shadows.masked;
    result.maskRatio = shadows.ratio;
    result.despeckleSkipped = !!(shadows.mask && shadows.mask.despeckled === false);
    if (shadows.masked) {
      for (i = 0; i < N; i++) hardI[i] = (1 - shadows.shadow[i]) * direct[i];
    }
    all = fitShadowRatios(image, valid, hardI, flat, W, H, tile, margin);
    if (!all.c.every(function(c) { return c > 0; })) {
      all = fitDiffuseRatios(lin, valid, hardI, W, H, null, 1, tile)[0];
      byShadows = false;
      if (slopeFitIsConfounded(all)) {
        all = {c: TYPICAL_DIFFUSE.concat(), tiles: [0, 0, 0]};
        result.typicalDiffuse = true;
      }
    }
    work.rest(PROGRESS.ratios);
    result.diffuse = all.c;
    if (!all.c.every(function(c) { return c > 0; })) {
      result.failure = 'diffuse';
      return result;
    }
    result.shadowGains = all.c.map(function(c) {
      return Math.pow(Math.min(MAX_GAIN, (Math.sin(sun.altitude) + c) / c), 1 / DISPLAY_GAMMA);
    });
    if (result.shadowGains[0] < result.shadowGains[2] * MIN_RED_BLUE_GAIN) {
      result.failure = 'color';
      return result;
    }
    if (byShadows) {
      classes = fitGroundClasses(lin, valid, hardI, flat, all.c, W, H, margin);
      ratios = classes.ratios;
      litRatios = fitSlopeRatios(lin, valid, hardI, W, H, classes.labels, ratios.length, tile, margin)
        .map(function(o) { return blendDiffuseRatios(o, {c: getNeutralRatios(all.c)}); });
    } else {
      classes = {labels: new Uint8Array(N)};
      ratios = [all.c];
      litRatios = ratios;
      if (!shadows.masked) {
        result.response = fitShadingResponse(lin, valid, hardI, flat, all.c, W, H);
      }
    }
    work.rest(PROGRESS.classes);
    if (shadows.masked) {
      var relit = relightMaskedImage(image, lin, valid, classes.labels, ratios, litRatios, flat, direct, hardI,
        shadows, W, H, pixelSize, margin, work);
      if (relit && relit.samples) {
        result.samples = relit.samples;
        result.shadowGains = relit.gains;
        result.shadowShare = shadows.count / N;
        work.rest(1);
        return result;
      }
      if (relit) {
        result.shadowGains = relit.gains;
        result.failure = 'color';
        return result;
      }
    }
    pixelI = shadows.masked ? softenShadows(shadows.shadow, direct, W, H, toPixels(EDGE_BLUR_RADIUS, pixelSize)) :
      getPixelLighting(lin, valid, hardI, W, H, margin);
    if (result.response) {
      refined = refineLighting(lin, valid, pixelI, flat, all.c, result.response, W, H);
      gains = getPixelGains(lin, classes.labels, ratios, litRatios, flat, refined, refined, valid, W, H,
        pixelSize);
    } else {
      gains = getPixelGains(lin, classes.labels, ratios, litRatios, flat, direct, pixelI, valid, W, H,
        pixelSize);
    }
    work.rest(PROGRESS.sunlit);
    limitBrightness(lin, gains, valid, getLitCap(lin, valid, pixelI, flat, null));
    rectifyColors(lin, gains, valid, hardI, pixelI, flat, W, H, pixelSize, margin);
    for (i = 0, inShadow = 0, nValid = 0; i < N; i++) {
      if (!valid[i]) continue;
      nValid++;
      if (pixelI[i] < flat[i] * 0.5) inShadow++;
    }
    result.shadowShare = inShadow / Math.max(1, nValid);
    result.samples = writeCorrectedSamples(image, lin, gains, valid);
    work.rest(1);
    return result;
  }

  function isSunFitted(sun) {
    return sun.score >= MIN_SUN_FIT || !!sun.confirmed;
  }

  function regionSunsAreFitted(levels, regions) {
    return regions.suns.every(function(s, k) {
      var sub;
      if (s.score >= MIN_SUN_FIT) return true;
      if (!(s.score > 0)) return false;
      sub = getAreaLevels(levels, regions.labels, k, regions.tw, regions.th);
      s.confirmed = !!sub && shadowsConfirmSun(sub.coarseEdges, s);
      return s.confirmed;
    });
  }

  function getLargestRegionSun(regions) {
    var counts = regions.suns.map(function() { return 0; }), t;
    for (t = 0; t < regions.labels.length; t++) counts[regions.labels[t]]++;
    return regions.suns[counts.indexOf(Math.max.apply(null, counts))];
  }

  function runFitTask(levels, type, item, common) {
    var deg = Math.PI / 180, sub;
    if (type == 'score') {
      return common && common.tiles ? scoreTiles(levels, item.azimuth * deg, item.altitude * deg) :
        scorePosition(levels, item.azimuth * deg, item.altitude * deg, false);
    }
    if (type == 'search') return searchSun(levels, item, false, 5, COARSE_SEARCH_STEP);
    if (type == 'tiles') return scoreTiles(levels, item.azimuth, item.altitude);
    if (type == 'refit') {
      return refitSun(levels, item.labels, item.k, common.tw, common.th, item.sun, common.path, common.from,
        common.to);
    }
    if (type == 'dispute') {
      sub = getAreaLevels(levels, item.labels, item.k, common.tw, common.th).coarseEdges;
      return {a: getEdgeCounts(sub, item.sun, item.other), b: getEdgeCounts(sub, item.other, item.sun)};
    }
    throw new Error('Unknown task: ' + type);
  }

  function getEdgeCounts(level, sun, other) {
    var c = countShadowEdges(level, sun.azimuth, sun.altitude, other);
    return {pairs: c.pairs, darker: c.darker};
  }

  function runFitSteps(gen, levels) {
    var step = gen.next(), req;
    function run(item) {
      return runFitTask(levels, req.type, item, req.common);
    }
    while (!step.done) {
      req = step.value;
      if (req.type == 'load') levels = req.levels;
      step = gen.next(req.type == 'load' ? null : req.items.map(run));
    }
    return step.value;
  }

  async function runFitStepsWithHelpers(gen, clients) {
    var step = gen.next(), work = null, req, out;
    try {
      while (!step.done) {
        req = step.value;
        if (req.type == 'load') {
          work = req.work;
          out = getHelperLevels(req.levels);
          await Promise.all(clients.map(function(c) { return c.request({type: 'load', levels: out}); }));
          out = null;
        } else {
          out = await runFitTasksWithHelpers(clients, req, work);
        }
        step = gen.next(out);
      }
    } finally {
      clients.forEach(function(c) { c.close(); });
    }
    return step.value;
  }

  function runFitTasksWithHelpers(clients, req, work) {
    var results = new Array(req.items.length), next = 0;
    function take(client) {
      var i = next++;
      if (i >= req.items.length) return null;
      return client.request({type: req.type, item: req.items[i], common: req.common}).then(function(o) {
        results[i] = o.result;
        if (work) work.fit(o.work);
        return take(client);
      });
    }
    return Promise.all(clients.map(take)).then(function() { return results; });
  }

  function getHelperLevels(levels) {
    var out = {};
    ['fit', 'coarse', 'coarseEdges'].forEach(function(k) {
      var lev = levels[k];
      out[k] = lev ? {Z: toSharedArray(lev.Z), B: toSharedArray(lev.B), w: lev.w, h: lev.h, cellW: lev.cellW,
        cellH: lev.cellH, factor: lev.factor, tile: lev.tile, region: lev.region, latitude: lev.latitude,
        pairStep: lev.pairStep, slopeStep: lev.slopeStep, scoredTiles: lev.scoredTiles} : null;
    });
    return out;
  }

  function toSharedArray(arr) {
    var out;
    if (typeof SharedArrayBuffer != 'function' || globalThis.crossOriginIsolated === false) return arr;
    out = new arr.constructor(new SharedArrayBuffer(arr.byteLength));
    out.set(arr);
    return out;
  }

  function serveDeshadowHelper(port) {
    var levels = null, done = 0;
    var work = {fit: function(cells) { done += cells; }};
    serveMessagePort(port, function(req) {
      var result;
      if (req.type == 'load') {
        levels = req.levels;
        Object.keys(levels).forEach(function(k) {
          if (levels[k]) levels[k].work = work;
        });
        return true;
      }
      done = 0;
      result = runFitTask(levels, req.type, req.item, req.common);
      return {result: result, work: done};
    });
  }

  var REST_WORK = 170;
  var PROGRESS = {setup: 0.01, lighting: 0.05, mask: 0.12, casts: 0.17, shadows: 0.35, ratios: 0.36,
    classes: 0.58, sunlit: 0.74, relit: 0.91};
  var FIT_WORK = {
    path: {fit: 30, refits: 120, areas: 55},
    free: {fit: 110, refits: 90, areas: 35}
  };
  var FREE_SEARCH_FITS = 36 * 8 + GRID_STARTS * 30;
  var PATH_SEARCH_FITS = 25;
  var EDGE_REFINE_FITS = {path: 25, free: 50};
  var PROGRESS_STEP = 0.005;

  function getWorkTracker(progress, N) {
    var rest = N * REST_WORK, fit = 0, fitLeft = 0, restShare = 0, reported = 0;
    function report() {
      var share = (fit + restShare * rest) / (fit + fitLeft + rest);
      if (share >= reported + PROGRESS_STEP || share == 1 && reported < 1) {
        reported = share;
        progress(share);
      }
    }
    return {
      fit: function(cells) {
        fit += cells;
        fitLeft = Math.max(0, fitLeft - cells);
        report();
      },
      expect: function(cells) {
        fitLeft = cells;
        report();
      },
      rest: function(share) {
        restShare = share;
        report();
      }
    };
  }

  function getFitWork(levels, path) {
    var level = levels.fit, w = path ? FIT_WORK.path : FIT_WORK.free, cells = getRegionCells(level.region);
    var work = w.fit * cells + (levels.coarse ? FREE_SEARCH_FITS * getRegionCells(levels.coarse.region) : 0);
    work += (path ? PATH_SEARCH_FITS : FREE_SEARCH_FITS) * getRegionCells(levels.coarseEdges.region) +
      EDGE_REFINE_FITS[path ? 'path' : 'free'] * getRegionCells(levels.edges.region);
    if (hasRegions(level)) work += (w.refits + w.areas) * getRegionFitCells(levels);
    return work;
  }

  function getRegionFitCells(levels) {
    return getRegionCells(levels.fit.region) + getRegionCells(levels.coarseEdges.region);
  }

  function getRegionCells(r) {
    return (r.x1 - r.x0) * (r.y1 - r.y0);
  }

  function relightMaskedImage(image, lin, valid, labels, ratios, litRatios, flat, direct, I, shadows, W, H,
      pixelSize, margin, work) {
    var N = W * H, lit, relit;
    lit = Object.assign({}, image, {samples: correctSunlitPixels(image, lin, valid, labels, ratios, litRatios,
      flat, direct, shadows.mask.hard, W, H, pixelSize, Math.max(toPixels(EDGE_LIGHTING, pixelSize), margin * 2))});
    work.rest(PROGRESS.sunlit);
    relit = relightShadows(lit, getLuma(lit.samples, lit.bands, N), valid, shadows.mask, pixelSize, shadows.sun);
    work.rest(PROGRESS.relit);
    if (relit && relit.samples) {
      relit.samples = rectifySamples(image, lin, relit.samples, valid, I, flat, pixelSize, margin);
    }
    return relit;
  }

  function correctSunlitPixels(image, lin, valid, labels, ratios, litRatios, flat, direct, hard, W, H, pixelSize,
      edge) {
    var N = W * H, litI = new Float32Array(N), i, b, gains;
    for (i = 0; i < N; i++) litI[i] = Math.max(direct[i], LIT_FLOOR * flat[i]);
    raiseEdgeLighting(lin, valid, hard, litI, W, H, edge);
    gains = getPixelGains(lin, labels, ratios, litRatios, flat, litI, litI, valid, W, H, pixelSize);
    for (i = 0; i < N; i++) {
      if (hard[i]) for (b = 0; b < 3; b++) gains[b][i] = NaN;
    }
    limitBrightness(lin, gains, valid, getLitCap(lin, valid, direct, flat, hard));
    return writeCorrectedSamples(image, lin, gains, valid);
  }

  function raiseEdgeLighting(lin, valid, hard, litI, W, H, r) {
    var N = W * H, near = maskMean(hard, W, H, r), core = maskMean(hard, W, H, 1);
    var wLit = new Float32Array(N), yLit = new Float32Array(N), iLit = new Float32Array(N);
    var wShade = new Float32Array(N), yShade = new Float32Array(N);
    var i, y, yl, ys, s;
    for (i = 0; i < N; i++) {
      if (!valid[i]) continue;
      y = getLinearLuma(lin, i);
      if (near[i] < 0.001 && litI[i] === litI[i]) {
        wLit[i] = 1;
        yLit[i] = y;
        iLit[i] = litI[i];
      } else if (core[i] > 0.999) {
        wShade[i] = 1;
        yShade[i] = y;
      }
    }
    [wLit, yLit, iLit, wShade, yShade].forEach(function(arr) {
      boxMean(arr, W, H, r * SHADOW_REFERENCE, arr);
    });
    for (i = 0; i < N; i++) {
      if (!valid[i] || hard[i] || !(near[i] >= 0.001) || litI[i] !== litI[i] ||
          !(wLit[i] > 0.01 && wShade[i] > 0.01)) continue;
      yl = yLit[i] / wLit[i];
      ys = yShade[i] / wShade[i];
      if (!(Math.log(yl / ys) >= MIN_SHADOW_CONTRAST)) continue;
      s = Math.max(0, Math.min(1, (yl - getLinearLuma(lin, i)) / (yl - ys)));
      litI[i] = Math.max(litI[i], (1 - s) * iLit[i] / wLit[i]);
    }
  }

  function rectifySamples(image, lin, samples, valid, I, flat, pixelSize, margin) {
    var W = image.width, H = image.height, N = W * H, bands = image.bands, src = image.samples;
    var decode = getDecodeTable(), encode = getEncodeTable(), scale = encode.length - 1;
    var gains = [0, 1, 2].map(function() { return new Float32Array(N); });
    var i, b, v, changed;
    function getSampleGain(j) {
      var o = decode[src[j]];
      return samples[j] != src[j] && o > 0 ? Math.fround(decode[samples[j]] / o) : 1;
    }
    for (i = 0; i < N; i++) {
      for (b = 0; b < 3; b++) gains[b][i] = getSampleGain(i * bands + b);
    }
    rectifyColors(lin, gains, valid, I, I, flat, W, H, pixelSize, margin);
    for (i = 0; i < N; i++) {
      for (b = 0, changed = false; b < 3; b++) {
        if (gains[b][i] !== getSampleGain(i * bands + b)) changed = true;
      }
      if (!changed) continue;
      for (b = 0; b < 3; b++) {
        v = decode[src[i * bands + b]] * gains[b][i];
        samples[i * bands + b] = v >= 1 ? 255 : encode[Math.round(Math.sqrt(v) * scale)];
      }
    }
    return samples;
  }

  function getLitCap(lin, valid, I, flat, shadow) {
    var hist = new Float64Array(1024), n = 0, t = 0, i, y, v;
    for (i = 0; i < I.length; i++) {
      if (!valid[i] || (shadow && shadow[i]) || !(Math.abs(I[i] - flat[i]) < FLAT_RANGE)) continue;
      y = getLinearLuma(lin, i);
      hist[Math.min(1023, Math.floor(y * 1024))]++;
      n++;
    }
    if (n === 0) return 1;
    for (v = 0; v < 1024; v++) {
      t += hist[v];
      if (t >= n * LIT_CAP_QUANTILE) return (v + 1) / 1024;
    }
    return 1;
  }

  function limitBrightness(lin, gains, valid, cap) {
    var N = gains[0].length, src = lin.samples, bands = lin.bands, decode = lin.decode;
    var i, j, b, y, yg, t, g;
    for (i = 0; i < N; i++) {
      if (!valid[i] || !(gains[0][i] > 1 || gains[1][i] > 1 || gains[2][i] > 1)) continue;
      y = getLinearLuma(lin, i);
      j = i * bands;
      yg = 0.2126 * applyGain(decode[src[j]], gains[0][i]) + 0.7152 * applyGain(decode[src[j + 1]], gains[1][i]) +
        0.0722 * applyGain(decode[src[j + 2]], gains[2][i]);
      if (!(yg > cap && yg > y && y > 0)) continue;
      t = Math.log(Math.max(cap, y) / y) / Math.log(yg / y);
      for (b = 0; b < 3; b++) {
        g = gains[b][i];
        if (g === g) gains[b][i] = Math.pow(g, t);
      }
    }
  }

  function rectifyColors(lin, gains, valid, hardI, pixelI, flat, W, H, pixelSize, margin) {
    var N = W * H, nc = COLOR_BINS * 2, cells = nc * nc;
    var size = COLOR_LUMA_BINS * cells, step = COLOR_RANGE / COLOR_BINS, LB = COLOR_LUMA_BINS;
    var T = Math.max(toPixels(COLOR_TILE, pixelSize), Math.ceil(Math.sqrt(N / MAX_COLOR_TILES)));
    var tw = Math.ceil(W / T), th = Math.ceil(H / T);
    var hist = new Uint32Array(tw * th * size), sum = new Float64Array(size);
    var local = makeEnvelope(), whole = makeEnvelope();
    var counts = new Float64Array(cells), shadow = new Float32Array(N), near, out = [0, 0, 0], f = [0, 0, 0];
    var src = lin.samples, bands = lin.bands, decode = lin.decode;
    var i, j, b, x, y, tx, ty, l, k, o, y0, y1, cr, cb, u, v, sc, env, x0, x1, gMax;

    function makeEnvelope() {
      return {hist: new Float64Array(size), total: new Float64Array(LB), min: new Float64Array(LB),
        nearest: new Int16Array(size)};
    }

    function setEnvelope(env, add) {
      var l, o, b, t;
      env.hist.fill(0);
      env.min.fill(-1);
      env.nearest.fill(-1);
      for (l = 0; l < LB; l++) {
        for (o = Math.max(0, l - 1); o <= Math.min(LB - 1, l + 1); o++) {
          for (b = 0; b < cells; b++) env.hist[l * cells + b] += add[o * cells + b];
        }
        for (b = 0, t = 0; b < cells; b++) t += env.hist[l * cells + b];
        env.total[l] = t;
      }
    }

    function measure(i) {
      for (b = 0; b < 3; b++) out[b] = applyGain(decode[src[i * bands + b]], gains[b][i]);
      y1 = LUMA_WEIGHTS[0] * out[0] + LUMA_WEIGHTS[1] * out[1] + LUMA_WEIGHTS[2] * out[2];
      l = Math.max(0, Math.min(LB - 1, Math.floor(-Math.log(y1 + 1e-6) / COLOR_LUMA_STEP)));
      cr = Math.log((out[0] + 1e-3) / (out[1] + 1e-3));
      cb = Math.log((out[2] + 1e-3) / (out[1] + 1e-3));
      u = Math.max(0, Math.min(nc - 1, Math.floor((cr + COLOR_RANGE) / step)));
      v = Math.max(0, Math.min(nc - 1, Math.floor((cb + COLOR_RANGE) / step)));
      k = l * cells + v * nc + u;
    }

    function getMinCount(hist, o, total) {
      var t = 0, j;
      for (j = 0; j < cells; j++) counts[j] = hist[o + j];
      counts.sort();
      for (j = cells - 1; j > 0; j--) {
        t += counts[j];
        if (t >= COLOR_COVERAGE * total) break;
      }
      return Math.max(1, counts[j]);
    }

    function findNearest(hist, o, min, k) {
      var u0 = k % nc, v0 = Math.floor(k / nc), best = -1, d = Infinity, j, du, dv;
      for (j = 0; j < cells; j++) {
        if (hist[o + j] < min) continue;
        du = j % nc - u0;
        dv = Math.floor(j / nc) - v0;
        if (du * du + dv * dv < d) {
          d = du * du + dv * dv;
          best = j;
        }
      }
      return best;
    }

    for (i = 0; i < N; i++) shadow[i] = hardI[i] === 0 ? 1 : 0;
    near = boxMean(shadow, W, H, margin, shadow);
    for (i = 0; i < N; i++) {
      if (!valid[i] || !(hardI[i] > 0) || near[i] > 0.001 || !(pixelI[i] >= LIT_SHARE * flat[i])) continue;
      y0 = getLinearLuma(lin, i);
      measure(i);
      if (!(y1 < y0 * BOOSTED_GAIN)) continue;
      hist[(Math.floor(i / W / T) * tw + Math.floor(i % W / T)) * size + k]++;
    }
    for (i = 0; i < tw * th * size; i++) sum[i % size] += hist[i];
    setEnvelope(whole, sum);
    for (ty = 0; ty < th; ty++) {
      for (tx = 0; tx < tw; tx++) {
        sum.fill(0);
        for (y = Math.max(0, ty - 1); y <= Math.min(th - 1, ty + 1); y++) {
          for (x = Math.max(0, tx - 1); x <= Math.min(tw - 1, tx + 1); x++) {
            o = (y * tw + x) * size;
            for (j = 0; j < size; j++) sum[j] += hist[o + j];
          }
        }
        setEnvelope(local, sum);
        x0 = tx * T;
        x1 = Math.min(W, x0 + T);
        for (y = ty * T; y < Math.min(H, ty * T + T); y++) {
          for (x = x0; x < x1; x++) {
            i = y * W + x;
            if (!valid[i] || !(gains[0][i] === gains[0][i])) continue;
            y0 = getLinearLuma(lin, i);
            measure(i);
            if (!(y1 >= y0 * BOOSTED_GAIN)) continue;
            env = local.total[l] >= MIN_COLOR_SAMPLES ? local : whole;
            if (env.total[l] < MIN_COLOR_SAMPLES) continue;
            o = l * cells;
            if (env.min[l] < 0) env.min[l] = getMinCount(env.hist, o, env.total[l]);
            j = k % cells;
            if (env.hist[o + j] >= env.min[l]) continue;
            if (env.nearest[o + j] == -1) env.nearest[o + j] = findNearest(env.hist, o, env.min[l], j);
            j = env.nearest[o + j];
            if (j < 0) continue;
            u = j % nc * step - COLOR_RANGE;
            v = Math.floor(j / nc) * step - COLOR_RANGE;
            f[0] = Math.exp(Math.max(u, Math.min(u + step, cr)));
            f[1] = 1;
            f[2] = Math.exp(Math.max(v, Math.min(v + step, cb)));
            sc = y1 / (LUMA_WEIGHTS[0] * f[0] + LUMA_WEIGHTS[1] + LUMA_WEIGHTS[2] * f[2]);
            for (b = 0, gMax = MAX_GAIN; b < 3; b++) {
              if (gains[b][i] > gMax) gMax = gains[b][i];
              o = decode[src[i * bands + b]];
              f[b] = o > 0 ? f[b] * sc / o : 0;
            }
            limitGainsInProportion(f, gMax);
            for (b = 0; b < 3; b++) {
              if (f[b] > 0) gains[b][i] = f[b];
            }
          }
        }
      }
    }
  }

  function limitGainsInProportion(gains, max) {
    var m = Math.max(gains[0], gains[1], gains[2]);
    if (m > max) {
      for (var b = 0; b < 3; b++) gains[b] *= max / m;
    }
    return gains;
  }

  function getSunShares(regions, level, light, cells, w, valid, N) {
    var suns = regions.suns;
    if (suns.length == 1) return [Object.assign({share: 1}, suns[0])];
    var counts = new Float64Array(suns.length), total = 0;
    var f = level.factor, lr = level.region, T = level.tile, tw = regions.tw, th = regions.th;
    var i, c, u, t;
    for (i = 0; i < N; i += 3) {
      c = cells[i];
      if (!valid[i] || light.flat[c] !== light.flat[c]) continue;
      u = Math.max(0, Math.min(tw - 1, Math.floor(((c % w + 0.5) / f - lr.x0) / T)));
      t = Math.max(0, Math.min(th - 1, Math.floor(((Math.floor(c / w) + 0.5) / f - lr.y0) / T)));
      counts[regions.labels[t * tw + u]]++;
      total++;
    }
    return suns.map(function(s, k) { return Object.assign({share: total > 0 ? counts[k] / total : 0}, s); });
  }

  function fitShadowRatios(image, valid, I, flat, W, H, tile, margin) {
    var tiles = getTileMedians(image, valid, I, flat, W, H, tile, margin);
    var ratios = [[], [], []], t, b, m, med;
    for (t = 0; t < tiles.length; t++) {
      m = tiles[t];
      if (!m) continue;
      for (b = 0; b < 3; b++) {
        med = m.shadow[b] > 0 ? m.lit[b] / m.shadow[b] : 0;
        if (med > 1) ratios[b].push(m.I / (med - 1));
      }
    }
    return {
      c: ratios.map(function(arr) { return arr.length > 0 ? getMedian(arr) : NaN; }),
      tiles: ratios.map(function(arr) { return arr.length; })
    };
  }

  function getTileMedians(image, valid, I, flat, W, H, tile, margin) {
    var N = W * H, src = image.samples, bands = image.bands, decode = getDecodeTable();
    var tw = Math.ceil(W / tile), th = Math.ceil(H / tile), nt = tw * th;
    var inShadow = new Float32Array(N), near, hist, isum, x, y, i, g, o, b, k, n, nl, a, out = [];
    for (i = 0; i < N; i++) inShadow[i] = I[i] === 0 ? 1 : 0;
    near = boxMean(inShadow, W, H, margin, inShadow);
    hist = new Uint32Array(nt * 2 * 3 * 256);
    isum = new Float64Array(nt);
    for (y = 0; y < H; y++) {
      for (x = 0; x < W; x++) {
        i = y * W + x;
        a = I[i];
        if (!valid[i] || a !== a) continue;
        if (a === 0 && near[i] > 0.999) {
          g = 0;
        } else if (a > 0 && near[i] < 0.001 && Math.abs(a - flat[i]) < FLAT_RANGE) {
          g = 1;
        } else {
          continue;
        }
        k = Math.floor(y / tile) * tw + Math.floor(x / tile);
        if (g == 1) isum[k] += a;
        o = k * 6 + g * 3;
        for (b = 0; b < 3; b++) hist[(o + b) * 256 + src[i * bands + b]]++;
      }
    }
    for (k = 0; k < nt; k++) {
      o = k * 6;
      n = countHistogram(hist, o * 256);
      nl = countHistogram(hist, (o + 3) * 256);
      if (n < MIN_GROUP_PIXELS || nl < MIN_GROUP_PIXELS) {
        out.push(null);
        continue;
      }
      out.push({
        shadow: [0, 1, 2].map(function(b) { return decode[getHistogramMedian(hist, (o + b) * 256, n)]; }),
        lit: [0, 1, 2].map(function(b) { return decode[getHistogramMedian(hist, (o + 3 + b) * 256, nl)]; }),
        I: isum[k] / nl
      });
    }
    return out;
  }

  function countHistogram(hist, o) {
    for (var v = 0, n = 0; v < 256; v++) n += hist[o + v];
    return n;
  }

  function getHistogramMedian(hist, o, n) {
    for (var v = 0, sum = 0; v < 256; v++) {
      sum += hist[o + v];
      if (sum * 2 >= n) return v;
    }
    return 255;
  }

  function refineLighting(lin, valid, I, flat, c, K, W, H) {
    var N = W * H, r = GUIDE_RADIUS, cy = LUMA_WEIGHTS[0] * c[0] + LUMA_WEIGHTS[1] * c[1] + LUMA_WEIGHTS[2] * c[2];
    var ok = new Float32Array(N), G = new Float32Array(N), P = new Float32Array(N), tmp = new Float32Array(N);
    var out = I.slice(), count, mG, mP, A, B, i, v, a;
    for (i = 0; i < N; i++) {
      if (!(valid[i] && I[i] === I[i] && flat[i] > 0)) continue;
      ok[i] = 1;
      G[i] = Math.log(getLinearLuma(lin, i) + LOG_EPSILON);
      P[i] = Math.log((getResponseLighting(I[i], flat[i], K) + cy) / (flat[i] + cy));
    }
    count = boxMean(ok, W, H, r);
    function mean(src, dest) {
      dest = boxMean(src, W, H, r, dest);
      for (var j = 0; j < N; j++) dest[j] = count[j] > 0 ? dest[j] / count[j] : 0;
      return dest;
    }
    mG = mean(G);
    mP = mean(P);
    for (i = 0; i < N; i++) tmp[i] = G[i] * G[i];
    A = mean(tmp);
    for (i = 0; i < N; i++) tmp[i] = G[i] * P[i];
    B = mean(tmp, tmp);
    for (i = 0; i < N; i++) {
      v = A[i] - mG[i] * mG[i];
      a = ok[i] ? Math.max(0, (B[i] - mG[i] * mP[i]) / (v + GUIDE_EPSILON)) : 0;
      A[i] = a;
      B[i] = ok[i] ? mP[i] - a * mG[i] : 0;
    }
    mean(A, A);
    mean(B, B);
    for (i = 0; i < N; i++) {
      if (ok[i]) out[i] = Math.max(0, (flat[i] + cy) * Math.exp(A[i] * G[i] + B[i]) - cy);
    }
    return out;
  }

  function getResponseLighting(I, flat, K) {
    return K == 1 || !(I > 0) || I >= flat ? I : flat * Math.pow(I / flat, K);
  }

  function fitShadingResponse(lin, valid, I, flat, c, W, H) {
    var N = W * H, L = new Float32Array(N), E = new Float32Array(N), ok = new Uint8Array(N), pairs;
    var cy = LUMA_WEIGHTS[0] * c[0] + LUMA_WEIGHTS[1] * c[1] + LUMA_WEIGHTS[2] * c[2];
    var phi = (Math.sqrt(5) - 1) / 2, a = 1, b = MAX_RESPONSE, i, x1, x2, f1, f2;
    for (i = 0; i < N; i++) {
      if (!(valid[i] && I[i] === I[i] && flat[i] > 0)) continue;
      ok[i] = 1;
      L[i] = Math.log(getLinearLuma(lin, i) + LOG_EPSILON);
    }
    pairs = getSimilarColorPairs(lin, ok, W, H);
    function variation(K) {
      var sum = 0, n = 0, i, p;
      for (i = 0; i < N; i++) {
        if (ok[i]) E[i] = L[i] - Math.log((getResponseLighting(I[i], flat[i], K) + cy) / (flat[i] + cy));
      }
      for (i = 0; i < N; i++) {
        p = pairs[i];
        if (p & 1) {
          sum += Math.abs(E[i + 1] - E[i]);
          n++;
        }
        if (p & 2) {
          sum += Math.abs(E[i + W] - E[i]);
          n++;
        }
      }
      return n > 0 ? sum / n : 0;
    }
    x1 = b - phi * (b - a);
    x2 = a + phi * (b - a);
    f1 = variation(x1);
    f2 = variation(x2);
    while (b - a > RESPONSE_TOLERANCE) {
      if (f1 <= f2) {
        b = x2;
        x2 = x1;
        f2 = f1;
        x1 = b - phi * (b - a);
        f1 = variation(x1);
      } else {
        a = x1;
        x1 = x2;
        f1 = f2;
        x2 = a + phi * (b - a);
        f2 = variation(x2);
      }
    }
    return b - 1 > RESPONSE_TOLERANCE * 2 ? (a + b) / 2 : 1;
  }

  function getSimilarColorPairs(lin, ok, W, H) {
    var N = W * H, R = new Float32Array(N), B = new Float32Array(N), pairs = new Uint8Array(N);
    var src = lin.samples, bands = lin.bands, decode = lin.decode;
    var bins = Math.round(MAX_PAIR_COLOR_DIFF / PAIR_COLOR_STEP), hist = new Float64Array(bins + 1);
    var n = 0, sum = 0, x, y, i, j, g, k, max;
    for (i = 0; i < N; i++) {
      if (!ok[i]) continue;
      j = i * bands;
      g = decode[src[j + 1]] + LOG_EPSILON;
      R[i] = Math.log((decode[src[j]] + LOG_EPSILON) / g);
      B[i] = Math.log((decode[src[j + 2]] + LOG_EPSILON) / g);
    }
    function diff(i, j) {
      return Math.max(Math.abs(R[i] - R[j]), Math.abs(B[i] - B[j]));
    }
    function bin(d) {
      return Math.min(bins, Math.floor(d / PAIR_COLOR_STEP));
    }
    for (y = 0; y < H; y++) {
      for (x = 0; x < W; x++) {
        i = y * W + x;
        if (!ok[i]) continue;
        if (x + 1 < W && ok[i + 1]) {
          hist[bin(diff(i, i + 1))]++;
          n++;
        }
        if (y + 1 < H && ok[i + W]) {
          hist[bin(diff(i, i + W))]++;
          n++;
        }
      }
    }
    for (k = 0; k < bins; k++) {
      sum += hist[k];
      if (sum >= n * RESPONSE_PAIR_SHARE) break;
    }
    max = (k + 1) * PAIR_COLOR_STEP;
    for (y = 0; y < H; y++) {
      for (x = 0; x < W; x++) {
        i = y * W + x;
        if (!ok[i]) continue;
        if (x + 1 < W && ok[i + 1] && diff(i, i + 1) < max) pairs[i] |= 1;
        if (y + 1 < H && ok[i + W] && diff(i, i + W) < max) pairs[i] |= 2;
      }
    }
    return pairs;
  }

  function slopeFitIsConfounded(fit) {
    return fit.correlated.some(function(n) { return n > 0; }) &&
      fit.correlated.some(function(n, b) { return !(fit.tiles[b] >= n * MIN_SLOPE_FIT_SHARE && fit.tiles[b] > 0); });
  }

  function fitDiffuseRatios(lin, valid, I, W, H, labels, K, tile) {
    var tw = Math.ceil(W / tile), th = Math.ceil(H / tile), nt = tw * th, S = 12;
    var acc = new Float64Array(K * nt * S), src = lin.samples, bands = lin.bands, decode = lin.decode;
    var x, y, i, a, o, b, v, k, t, n, mx, va, my, vy, cov, slope, icpt, ratios, correlated, out = [];
    for (y = 0; y < H; y++) {
      for (x = 0; x < W; x++) {
        i = y * W + x;
        if (!valid[i]) continue;
        a = I[i];
        if (a !== a) continue;
        o = ((labels ? labels[i] : 0) * nt + Math.floor(y / tile) * tw + Math.floor(x / tile)) * S;
        acc[o]++;
        acc[o + 1] += a;
        acc[o + 2] += a * a;
        for (b = 0; b < 3; b++) {
          v = decode[src[i * bands + b]];
          acc[o + 3 + b] += v;
          acc[o + 6 + b] += v * v;
          acc[o + 9 + b] += a * v;
        }
      }
    }
    for (k = 0; k < K; k++) {
      ratios = [[], [], []];
      correlated = [0, 0, 0];
      for (t = 0; t < nt; t++) {
        o = (k * nt + t) * S;
        n = acc[o];
        if (n < MIN_C_PIXELS) continue;
        mx = acc[o + 1] / n;
        va = acc[o + 2] / n - mx * mx;
        if (!(va > MIN_C_SPREAD * MIN_C_SPREAD)) continue;
        for (b = 0; b < 3; b++) {
          my = acc[o + 3 + b] / n;
          vy = acc[o + 6 + b] / n - my * my;
          cov = acc[o + 9 + b] / n - mx * my;
          if (!(vy > 0)) continue;
          var rr = cov / Math.sqrt(va * vy);
          if (rr < MIN_C_FIT) continue;
          correlated[b]++;
          slope = cov / va;
          icpt = my - slope * mx;
          if (icpt > 0) ratios[b].push(icpt / slope);
        }
      }
      out.push({
        c: ratios.map(function(arr) { return arr.length > 0 ? getMedian(arr) : NaN; }),
        tiles: ratios.map(function(arr) { return arr.length; }),
        correlated: correlated
      });
    }
    return out;
  }

  function fitSlopeRatios(lin, valid, I, W, H, labels, K, tile, margin) {
    var N = W * H, inShadow = new Float32Array(N), lit = new Float32Array(N).fill(NaN), near, i;
    for (i = 0; i < N; i++) inShadow[i] = I[i] === 0 ? 1 : 0;
    near = boxMean(inShadow, W, H, margin, inShadow);
    for (i = 0; i < N; i++) {
      if (I[i] > 0 && near[i] < 0.001) lit[i] = I[i];
    }
    return fitDiffuseRatios(lin, valid, lit, W, H, labels, K, tile);
  }

  function getNeutralRatios(c) {
    var cy = LUMA_WEIGHTS[0] * c[0] + LUMA_WEIGHTS[1] * c[1] + LUMA_WEIGHTS[2] * c[2];
    return [cy, cy, cy];
  }

  function blendDiffuseRatios(cls, all) {
    return all.c.map(function(c, b) {
      var n = cls.c[b] > 0 ? cls.tiles[b] : 0;
      return n > 0 ? Math.exp((n * Math.log(cls.c[b]) + CLASS_PRIOR * Math.log(c)) / (n + CLASS_PRIOR)) : c;
    });
  }

  function fitGroundClasses(lin, valid, I, flat, all, W, H, margin) {
    var N = W * H, src = lin.samples, bands = lin.bands, decode = lin.decode;
    var group = getRatioGroups(valid, I, flat, W, H, margin);
    var labels = new Uint8Array(N), step = Math.max(1, Math.floor(N / 20000));
    var samples = [], f = new Float64Array(3), centers, K, m, ratios, round, i, k, b, hist, counts;
    var logTable = new Float64Array(256);
    for (i = 0; i < 256; i++) logTable[i] = Math.log(Math.max(0, decode[i]) + 1e-4);
    function logColor(i, out) {
      for (var b = 0; b < 3; b++) out[b] = logTable[src[i * bands + b]];
      return out;
    }
    for (i = 0; i < N; i += step) {
      if (group[i] != 1) continue;
      logColor(i, f);
      samples.push([f[0] - f[1], f[2] - f[1], CLASS_LUMA_WEIGHT * (f[0] + f[1] + f[2]) / 3]);
    }
    centers = kMeans(samples, GROUND_CLASSES);
    K = centers.length;
    if (K < 2) return {labels: labels, ratios: [all]};
    m = centers.map(function() { return [0, 0, 0, 0]; });
    for (i = 0; i < N; i++) {
      if (group[i] != 1) continue;
      logColor(i, f);
      k = nearestCenter(centers, [f[0] - f[1], f[2] - f[1], CLASS_LUMA_WEIGHT * (f[0] + f[1] + f[2]) / 3]);
      for (b = 0; b < 3; b++) m[k][b] += f[b];
      m[k][3]++;
    }
    m = m.map(function(s) { return s[3] > 0 ? [s[0] / s[3], s[1] / s[3], s[2] / s[3]] : null; });
    ratios = m.map(function() { return all.slice(); });
    for (round = 0; round < CLASS_ROUNDS; round++) {
      hist = new Uint32Array(K * 6 * 256);
      counts = new Float64Array(K);
      for (i = 0; i < N; i++) {
        if (group[i] < 0) continue;
        k = nearestLitClass(m, ratios, logColor(i, f), I[i], flat[i]);
        for (b = 0; b < 3; b++) hist[((k * 2 + group[i]) * 3 + b) * 256 + src[i * bands + b]]++;
        if (group[i] == 1) counts[k] += I[i];
      }
      ratios = ratios.map(function(r, k) {
        var n = countHistogram(hist, k * 6 * 256), nl = countHistogram(hist, (k * 6 + 3) * 256);
        if (n < MIN_GROUP_PIXELS || nl < MIN_GROUP_PIXELS) return all.slice();
        var logK = 0;
        all.forEach(function(c, b) {
          var sh = decode[getHistogramMedian(hist, (k * 6 + b) * 256, n)];
          var ratio = sh > 0 ? decode[getHistogramMedian(hist, (k * 6 + 3 + b) * 256, nl)] / sh : 0;
          var ck = ratio > 1 ? counts[k] / nl / (ratio - 1) : c;
          logK += LUMA_WEIGHTS[b] * Math.log(ck / c);
        });
        logK = n * logK / (n + CLASS_PRIOR_PIXELS);
        return all.map(function(c) { return c * Math.exp(logK); });
      });
    }
    for (i = 0; i < N; i++) {
      if (valid[i] && I[i] === I[i]) labels[i] = nearestLitClass(m, ratios, logColor(i, f), I[i], flat[i]);
    }
    return {labels: labels, ratios: ratios};
  }

  function groupValues(group, n, getValue) {
    var g = groupIndexes(group, n);
    return {values: Float32Array.from(g.values, function(i) { return getValue(i); }), start: g.start};
  }

  function groupMedian(groups, c) {
    return sortedQuantile(groups.values.subarray(groups.start[c], groups.start[c + 1]), 0.5);
  }

  function sortedQuantile(arr, q) {
    arr.sort();
    return arr[Math.min(arr.length - 1, Math.floor(arr.length * q))];
  }

  function relightShadows(image, L, valid, mask, pixelSize, sun) {
    var W = image.width, H = image.height, N = W * H, bands = image.bands;
    var src = image.samples, hard = mask.hard;
    var samples = getMaskSamples(L, valid, mask, W, H, pixelSize);
    var edge = samples.edge, inner = samples.inner, gap = samples.gap, litT = samples.litT;
    var gains = measureGains(src, bands, L, valid, gap, litT, W, H, pixelSize);
    if (!gains) return null;
    if (gains[0] < gains[2] * MIN_RED_BLUE_GAIN) return {samples: null, gains: gains};
    var imageCap = getBrightnessCap(L, valid, edge, mask);
    var maxDist = Math.max(8, toPixels(BLOCK_SIZE, pixelSize));
    var near = maskMean(hard, W, H, maxDist);
    var pairs = findEdgePairs(valid, hard, inner, gap, near, W, H, maxDist, sun);
    var classes = measureClassGains(src, bands, L, valid, hard, edge, inner, pairs, W, H, gains, pixelSize);
    var bare = getBareShare(src, bands, valid, hard, gap, near, W, H, pixelSize);
    var bareGains = measureBareGains(src, bands, pairs, classes.cls, classes.lo.length, W, H, gains, pixelSize);
    var bareLo = getBareShadowLightness(L, valid, inner, hard, classes, bare);
    var rg = measureRankGains(src, bands, L, valid, hard, inner, gap, near, litT, W, H, pixelSize);
    weighRankGains(rg, pairs, L, W);
    gap = near = null;
    var cls = classes.cls, alpha = new Float32Array(N), wt = new Float32Array(N);
    var logG = [0, 1, 2].map(function() { return new Float32Array(N); });
    var relit, i, k, s, b, x, y, la, a, g, cap, f;
    for (i = 0; i < N; i++) {
      s = cls[i];
      if (s < 0) continue;
      x = i % W;
      y = Math.floor(i / W);
      b = bare[i];
      for (k = 0, g = 0; k < 3; k++) {
        logG[k][i] = getTileLogGain(classes, s, x, y, k);
        if (b > 0) logG[k][i] = (1 - b) * logG[k][i] + b * getTileLogGain(bareGains, s, x, y, k);
        g += [0.299, 0.587, 0.114][k] * logG[k][i];
      }
      g = Math.exp(g);
      la = getLightnessAlpha(L[i], classes.lo[s], Math.max(classes.lo[s] + 1, classes.lo[s] * g));
      if (b > 0) la = (1 - b) * la + b * getLightnessAlpha(L[i], bareLo[s], Math.max(bareLo[s] + 1, bareLo[s] * g));
      if (mask.dem && mask.dem[i]) alpha[i] = 1;
      else if (edge[i] > 0 && edge[i] < 1) alpha[i] = la;
      else if (hard[i]) alpha[i] = Math.min(1, la * 1.5);
      if (!hard[i] && mask.posterior && mask.posterior[i] < alpha[i]) alpha[i] = mask.posterior[i];
      wt[i] = 1;
    }
    var r = toPixels(CHROMA_RADIUS, pixelSize), mw = boxMean(wt, W, H, r, wt);
    logG.forEach(function(arr) { boxMean(arr, W, H, r, arr); });
    applyRankGains(logG, mw, rg, L, cls, bare, W);
    if (mask.small) applySmallShadowGains(logG, mw, alpha, mask.small);
    relit = logG;
    for (i = 0; i < N; i++) {
      a = alpha[i];
      for (k = 0; k < 3; k++) {
        g = src[i * bands + k];
        relit[k][i] = a < 0.01 ? g : Math.min(255, g / (1 - a + a / Math.exp(relit[k][i] / mw[i])));
      }
      if (a < 0.01) continue;
      cap = Math.min(imageCap, classes.cap[cls[i]]);
      if (bare[i] > 0) cap = (1 - bare[i]) * cap + bare[i] * imageCap;
      if (mask.small && mask.small.pixels[i]) cap = imageCap;
      y = 0.299 * relit[0][i] + 0.587 * relit[1][i] + 0.114 * relit[2][i];
      if (y > cap && y > L[i]) {
        f = Math.max(L[i], cap) / y;
        for (k = 0; k < 3; k++) relit[k][i] *= f;
      }
    }
    compressContrast(relit, alpha, W, H, toPixels(CONTRAST_RADIUS, pixelSize));
    return {
      samples: writeRelitSamples(src, bands, relit, alpha, edge, valid, W, H, pixelSize),
      gains: gains
    };
  }

  function applySmallShadowGains(logG, mw, alpha, small) {
    for (var i = 0, j = 0, k; i < alpha.length; i++) {
      if (!small.pixels[i]) continue;
      if (mw[i] > 0) {
        alpha[i] = 1;
        for (k = 0; k < 3; k++) logG[k][i] = Math.log(small.gains[j + k]) * mw[i];
      }
      j += 3;
    }
  }

  function getMaskSamples(L, valid, mask, W, H, pixelSize) {
    var edgeR = toPixels(EDGE_RADIUS, pixelSize), edge = maskMean(mask.hard, W, H, edgeR);
    var hard = mask.light ? getOtherShadows(mask.hard, mask.light) : mask.hard;
    var inner = mask.light ? maskMean(hard, W, H, edgeR) : edge;
    var gap = edgeR >= 2 ? inner : maskMean(hard, W, H, 2);
    if (mask.uncertain) gap = excludeUncertain(gap, mask.uncertain);
    if (mask.light) gap = excludeUncertain(gap, edge.map(function(v, i) { return v > inner[i] ? 1 : 0; }));
    var litT = Math.max(mask.threshold, getLitThreshold(L, valid, gap, mask.near));
    return {edge: edge, inner: inner, gap: gap, litT: litT};
  }

  function getOtherShadows(hard, light) {
    var out = new Uint8Array(hard.length);
    for (var i = 0; i < hard.length; i++) out[i] = hard[i] && !light[i] ? 1 : 0;
    return out;
  }

  function addSmallShadows(mask, image, valid, nearShadows, W, H, pixelSize, demPixelSize, despeckle,
      steepness, demSpacing, lighting) {
    var N = W * H, src = image.samples, bands = image.bands, hard = mask.hard;
    var L = getLuma(src, bands, N), samples = getMaskSamples(L, valid, mask, W, H, pixelSize);
    var gains = measureGains(src, bands, L, valid, samples.gap, samples.litT, W, H, pixelSize);
    if (!gains) return 0;
    var g = Math.exp(0.299 * Math.log(gains[0]) + 0.587 * Math.log(gains[1]) + 0.114 * Math.log(gains[2]));
    if (!(g > 1)) return 0;
    var w = new Float32Array(N), ref = [0, 1, 2].map(function() { return new Float32Array(N); });
    var cell = Math.max(demPixelSize, pixelSize) / pixelSize;
    var dataCell = Math.max(demSpacing || 0, demPixelSize, pixelSize) / pixelSize;
    var ratio = new Float32Array(N), r = Math.max(1, Math.round(SMALL_SHADOW_REF * dataCell)), i, k, n, lr;
    for (i = 0; i < N; i++) {
      if (!valid[i] || hard[i] || !(L[i] > samples.litT)) continue;
      w[i] = 1;
      for (k = 0; k < 3; k++) ref[k][i] = src[i * bands + k];
    }
    boxMean(w, W, H, r, w);
    ref.forEach(function(arr) { boxMean(arr, W, H, r, arr); });
    for (i = 0; i < N; i++) {
      if (!valid[i] || hard[i] || !(despeckle || nearShadows[i]) || !(w[i] > 0.25)) continue;
      lr = (0.299 * ref[0][i] + 0.587 * ref[1][i] + 0.114 * ref[2][i]) / w[i];
      if ((1 - L[i] / lr) / (1 - 1 / g) >= 0.5) ratio[i] = lr / Math.max(1, L[i]);
    }
    var maxSize = SMALL_SHADOW_CELLS * dataCell * dataCell, fillSize = SMALL_SHADOW_CELLS * cell * cell;
    var sizes = getAreaSizes(ratio, W, H), nearSizes = sizes;
    var all = new Uint8Array(N), small = new Uint8Array(N), large = new Uint8Array(N);
    if (despeckle) {
      for (i = 0; i < N; i++) all[i] = ratio[i] > 0 && nearShadows[i] ? 1 : 0;
      nearSizes = getAreaSizes(all, W, H);
    }
    for (i = 0; i < N; i++) {
      if (sizes[i] > maxSize && !(nearShadows[i] && nearSizes[i] > 0 && nearSizes[i] <= maxSize)) ratio[i] = 0;
    }
    if (despeckle) {
      mask.despeckled = !!mask.signature &&
        filterSpeckles(ratio, nearShadows, mask.signature, steepness, sizes, fillSize, image, ref, w, W, H,
          lighting, getMaskColor(image, valid, hard, N));
      if (!mask.despeckled) {
        for (i = 0; i < N; i++) if (!nearShadows[i]) ratio[i] = 0;
      }
    }
    for (i = 0, n = 0; i < N; i++) {
      if (ratio[i] > 0) n++;
      all[i] = hard[i] || ratio[i] > 0 ? 1 : 0;
    }
    sizes = getAreaSizes(all, W, H);
    var areas = maxSize > fillSize ?
      getAreaGains(all, ratio, sizes, src, bands, L, ref, w, fillSize, maxSize, W, H) : null;
    var pixels = new Uint8Array(N), m = 0, near, edge, edgeR = toPixels(EDGE_RADIUS, pixelSize), j;
    for (i = 0; i < N; i++) {
      if (!all[i]) continue;
      hard[i] = 1;
      lr = (0.299 * ref[0][i] + 0.587 * ref[1][i] + 0.114 * ref[2][i]) / w[i];
      if (areas && areas.index[i] >= 0 || sizes[i] <= fillSize && w[i] > 0.25 && lr > L[i]) {
        small[i] = pixels[i] = 1;
        m++;
      } else {
        large[i] = 1;
      }
    }
    mask.count += n;
    if (m === 0) return n;
    near = maskMean(small, W, H, edgeR);
    edge = maskMean(large, W, H, edgeR);
    for (i = 0; i < N; i++) {
      if (all[i] || !(near[i] > 0) || edge[i] > 0 || !valid[i] || !(w[i] > 0.25)) continue;
      pixels[i] = 2;
      m++;
    }
    var lit = new Uint8Array(N), color = [0, 0, 0], lc, s, a;
    for (i = 0; i < N; i++) lit[i] = valid[i] && !all[i] && pixels[i] != 2 && L[i] > samples.litT ? 1 : 0;
    gains = new Float32Array(m * 3).fill(1);
    for (i = 0, j = 0; i < N; i++) {
      if (!pixels[i]) continue;
      lr = (0.299 * ref[0][i] + 0.587 * ref[1][i] + 0.114 * ref[2][i]) / w[i];
      if (areas && areas.index[i] >= 0) {
        s = areas.index[i];
        a = getLightnessAlpha(L[i], areas.lo[s], Math.max(areas.lo[s] + 1, areas.hi[s]));
        for (k = 0; k < 3; k++) gains[j + k] = 1 / (1 - a + a / areas.gains[s * 3 + k]);
      } else if (pixels[i] == 1 || lr > L[i]) {
        if (getNearbyColor(src, bands, lit, W, H, i, r, color) > 0) {
          lc = 0.299 * color[0] + 0.587 * color[1] + 0.114 * color[2];
        } else {
          for (k = 0; k < 3; k++) color[k] = ref[k][i] / w[i];
          lc = lr;
        }
        for (k = 0; k < 3; k++) gains[j + k] = Math.max(1, color[k] * lr / Math.max(1, lc)) / Math.max(1, src[i * bands + k]);
      }
      j += 3;
    }
    mask.small = {pixels: pixels, gains: gains};
    return n;
  }

  function getAreaGains(all, ratio, sizes, src, bands, L, ref, w, fillSize, maxSize, W, H) {
    var N = W * H, cand = new Uint8Array(N), index = new Int32Array(N).fill(-1), gains = [], lo = [], hi = [], i;
    for (i = 0; i < N; i++) cand[i] = all[i] && sizes[i] > fillSize && sizes[i] <= maxSize ? 1 : 0;
    getCandidateAreas(cand, ratio, W, H, -Infinity).forEach(function(a) {
      var dark = [0, 0, 0], lit = [0, 0, 0], n = 0, nd = 0, added = 0, p, k, j, t;
      for (j = 0; j < a.pixels.length; j++) if (ratio[a.pixels[j]] > 0) added++;
      if (added < a.pixels.length / 2) return;
      t = Float32Array.from(a.pixels, function(p) { return L[p]; }).sort()[Math.floor((a.pixels.length - 1) / 2)];
      for (j = 0; j < a.pixels.length; j++) {
        p = a.pixels[j];
        if (L[p] <= t) {
          for (k = 0; k < 3; k++) dark[k] += src[p * bands + k];
          nd++;
        }
        if (!(w[p] > 0.25)) continue;
        for (k = 0; k < 3; k++) lit[k] += ref[k][p] / w[p];
        n++;
      }
      if (n === 0) return;
      for (j = 0; j < a.pixels.length; j++) index[a.pixels[j]] = lo.length;
      for (k = 0; k < 3; k++) {
        dark[k] /= nd;
        lit[k] /= n;
        gains.push(Math.max(1, lit[k] / Math.max(1, dark[k])));
      }
      lo.push(0.299 * dark[0] + 0.587 * dark[1] + 0.114 * dark[2]);
      hi.push(0.299 * lit[0] + 0.587 * lit[1] + 0.114 * lit[2]);
    });
    return {index: index, gains: gains, lo: lo, hi: hi};
  }

  function filterSpeckles(ratio, nearShadows, signature, steepness, sizes, fillSize, image, ref, w, W, H,
      lighting, shadowColor) {
    var N = W * H, near = new Uint8Array(N), far = new Uint8Array(N), n = 0, i, t, d;
    for (i = 0; i < N; i++) {
      if (!(ratio[i] > 0)) continue;
      if (nearShadows[i]) {
        near[i] = 1;
        n++;
      } else far[i] = 1;
    }
    if (n < MIN_SPECKLE_REF) return false;
    var refSignature = new Float32Array(n), refDepth = new Float32Array(n), j = 0;
    getCandidateAreas(near, signature, W, H, -Infinity).forEach(function(a) {
      var depth = getMeanLogValue(ratio, a.pixels);
      for (var k = 0; k < a.pixels.length; k++, j++) {
        refSignature[j] = a.mean;
        refDepth[j] = depth;
      }
    });
    t = sortedQuantile(refSignature, SPECKLE_QUANTILE);
    d = sortedQuantile(refDepth, SPECKLE_DEPTH_QUANTILE);
    getCandidateAreas(far, signature, W, H, -Infinity).forEach(function(a) {
      var large = getMaxValue(sizes, a.pixels) > fillSize;
      if (getMeanValue(steepness, a.pixels) >= (large ? LARGE_SPECKLE_SLOPE : SPECKLE_SLOPE) &&
          !looksLikeTrees(image, a.pixels, lighting, shadowColor) && !isGreenGround(ref, w, a.pixels) &&
          (a.mean >= t || getMeanLogValue(ratio, a.pixels) >= d)) return;
      for (var k = 0; k < a.pixels.length; k++) ratio[a.pixels[k]] = 0;
    });
    return true;
  }

  function looksLikeTrees(image, pixels, lighting, shadowColor) {
    return isGreenArea(image, pixels) &&
      !(isRaking(lighting, pixels) && hasShadowColor(image, pixels, shadowColor));
  }

  function getMaskColor(image, valid, hard, N) {
    var src = image.samples, bands = image.bands, sum = [0, 0, 0], n = 0, i, b;
    for (i = 0; i < N; i++) {
      if (!hard[i] || !valid[i]) continue;
      for (b = 0; b < 3; b++) sum[b] += src[i * bands + b];
      n++;
    }
    return n > 0 && sum[0] > 0 && sum[1] > 0 && sum[2] > 0 ? sum : null;
  }

  function getColorSums(image, pixels) {
    var src = image.samples, bands = image.bands, sum = [0, 0, 0], k, b;
    for (k = 0; k < pixels.length; k++) {
      for (b = 0; b < 3; b++) sum[b] += src[pixels[k] * bands + b];
    }
    return sum;
  }

  function hasShadowColor(image, pixels, shadowColor) {
    if (!shadowColor) return false;
    var c = getColorSums(image, pixels);
    return Math.abs(Math.log(c[1] / c[0] * shadowColor[0] / shadowColor[1])) < SHADOW_COLOR_DIFF &&
      Math.abs(Math.log(c[1] / c[2] * shadowColor[2] / shadowColor[1])) < SHADOW_COLOR_DIFF;
  }

  function isRaking(lighting, pixels) {
    if (!lighting) return false;
    var d = 0, f = 0, k, p;
    for (k = 0; k < pixels.length; k++) {
      p = pixels[k];
      if (lighting.flat[p] > 0) {
        d += lighting.direct[p];
        f += lighting.flat[p];
      }
    }
    return f > 0 && d < f * RAKING_LIGHT;
  }

  function getMeanValue(arr, pixels) {
    for (var k = 0, sum = 0; k < pixels.length; k++) sum += arr[pixels[k]];
    return sum / pixels.length;
  }

  function isGreenArea(image, pixels) {
    var sum = getColorSums(image, pixels);
    return sum[1] > sum[0] && sum[1] > sum[2];
  }

  function isGreenGround(ref, w, pixels) {
    var sum = [0, 0, 0], k, b, p;
    for (k = 0; k < pixels.length; k++) {
      p = pixels[k];
      if (!(w[p] > 0.25)) continue;
      for (b = 0; b < 3; b++) sum[b] += ref[b][p] / w[p];
    }
    return sum[1] > sum[0] * SPECKLE_GREEN && sum[1] > sum[2];
  }

  function getMaxValue(arr, pixels) {
    for (var k = 0, max = -Infinity; k < pixels.length; k++) max = Math.max(max, arr[pixels[k]]);
    return max;
  }

  function getMeanLogValue(arr, pixels) {
    for (var k = 0, sum = 0; k < pixels.length; k++) sum += Math.log(arr[pixels[k]]);
    return sum / pixels.length;
  }

  function getNearbyColor(src, bands, lit, W, H, i, maxR, out) {
    var x0 = i % W, y0 = Math.floor(i / W), r, x, y, j, n, k;
    for (r = 2; ; r = Math.min(maxR, r * 2)) {
      out[0] = out[1] = out[2] = 0;
      n = 0;
      for (y = Math.max(0, y0 - r); y <= Math.min(H - 1, y0 + r); y++) {
        for (x = Math.max(0, x0 - r); x <= Math.min(W - 1, x0 + r); x++) {
          j = y * W + x;
          if (!lit[j]) continue;
          for (k = 0; k < 3; k++) out[k] += src[j * bands + k];
          n++;
        }
      }
      if (n >= SMALL_SHADOW_NEIGHBORS || r >= maxR) break;
    }
    if (n < SMALL_SHADOW_NEIGHBORS) return 0;
    for (k = 0; k < 3; k++) out[k] /= n;
    return n;
  }

  function getAreaSizes(mask, W, H) {
    var N = W * H, seen = new Uint8Array(N), queue = new Int32Array(N), sizes = new Int32Array(N);
    var i, j, x, head, tail, k;
    for (i = 0; i < N; i++) {
      if (!mask[i] || seen[i]) continue;
      head = tail = 0;
      seen[i] = 1;
      queue[tail++] = i;
      while (head < tail) {
        j = queue[head++];
        x = j % W;
        if (x > 0 && mask[j - 1] && !seen[j - 1]) { seen[j - 1] = 1; queue[tail++] = j - 1; }
        if (x < W - 1 && mask[j + 1] && !seen[j + 1]) { seen[j + 1] = 1; queue[tail++] = j + 1; }
        if (j >= W && mask[j - W] && !seen[j - W]) { seen[j - W] = 1; queue[tail++] = j - W; }
        if (j < N - W && mask[j + W] && !seen[j + W]) { seen[j + W] = 1; queue[tail++] = j + W; }
      }
      for (k = 0; k < tail; k++) sizes[queue[k]] = tail;
    }
    return sizes;
  }

  function excludeUncertain(gap, uncertain) {
    var out = gap.slice();
    for (var i = 0; i < out.length; i++) {
      if (uncertain[i] && (out[i] === 0 || out[i] > 0.999)) out[i] = 0.5;
    }
    return out;
  }

  function findEdgePairs(valid, hard, edge, gap, near, W, H, maxDist, sun) {
    var dx = Math.sin(sun.azimuth), dy = -Math.cos(sun.azimuth);
    var lit = [], shadow = [], i, j, d, x, y, px, py;
    for (i = 0; i < W * H; i++) {
      if (!valid[i] || hard[i] || gap[i] > 0 || near[i] === 0) continue;
      x = i % W;
      y = Math.floor(i / W);
      for (d = 1; d <= maxDist; d++) {
        px = Math.round(x + dx * d);
        py = Math.round(y + dy * d);
        if (px < 0 || py < 0 || px >= W || py >= H) break;
        j = py * W + px;
        if (hard[j] && edge[j] > 0.999 && valid[j]) {
          lit.push(i);
          shadow.push(j);
          break;
        }
      }
    }
    return {lit: Int32Array.from(lit), shadow: Int32Array.from(shadow)};
  }

  function measureClassGains(src, bands, L, valid, hard, edge, inner, pairs, W, H, gains, pixelSize) {
    var N = W * H, feat = new Float64Array(3), samples = [], ncore = 0;
    var i, j, k, s, p, n, w, g, lv, sv, stride;
    for (i = 0; i < N; i++) if (valid[i] && hard[i] && inner[i] > 0.999) ncore++;
    stride = Math.max(1, Math.floor(ncore / 20000));
    for (i = 0, j = 0; i < N; i++) {
      if (!(valid[i] && hard[i] && inner[i] > 0.999)) continue;
      if (j++ % stride === 0) samples.push(Array.from(getColorFeatures(src, bands, L, i, feat)));
    }
    var centers = kMeans(samples, Math.min(SHADOW_CLASSES, samples.length));
    var K = centers.length, cls = new Int8Array(N).fill(-1);
    for (i = 0; i < N; i++) {
      if (valid[i] && (hard[i] || edge[i] > 0)) cls[i] = nearestCenter(centers, getColorFeatures(src, bands, L, i, feat));
    }
    var np = pairs.lit.length, classOf = new Int32Array(np), classGains = new Float32Array(K * 3);
    for (p = 0; p < np; p++) classOf[p] = cls[pairs.shadow[p]];
    for (k = 0; k < 3; k++) {
      lv = groupValues(classOf, K, function(p) { return src[pairs.lit[p] * bands + k]; });
      sv = groupValues(classOf, K, function(p) { return src[pairs.shadow[p] * bands + k]; });
      for (s = 0; s < K; s++) {
        n = lv.start[s + 1] - lv.start[s];
        w = n / (n + CLASS_PRIOR);
        g = n > 0 ? Math.max(1, groupMedian(lv, s) / Math.max(1, groupMedian(sv, s))) : gains[k];
        classGains[s * 3 + k] = Math.exp(w * Math.log(g) + (1 - w) * Math.log(gains[k]));
      }
    }
    var out = {cls: cls, lo: new Float32Array(K), cap: new Float32Array(K)};
    var litL = groupValues(classOf, K, function(p) { return L[pairs.lit[p]]; });
    var shL = groupValues(classOf, K, function(p) { return L[pairs.shadow[p]]; });
    for (s = 0; s < K; s++) {
      n = litL.start[s + 1] - litL.start[s];
      out.lo[s] = n > 0 ? groupMedian(shL, s) : Math.exp(centers[s][2] / CLASS_LUMA_WEIGHT) - 1;
      out.cap[s] = n >= CLASS_CAP_PAIRS ? sortedQuantile(litL.values.subarray(litL.start[s], litL.start[s + 1]), 0.9) : 255;
    }
    var tileSize = Math.max(8, Math.round(CLASS_TILE / pixelSize));
    var tw = Math.ceil(W / tileSize), th = Math.ceil(H / tileSize);
    var classLog = new Float64Array(K * 3);
    for (k = 0; k < K * 3; k++) classLog[k] = Math.log(classGains[k]);
    return Object.assign(out, {tileLog: getLocalGains(src, bands, pairs, classOf, K, W, tileSize, tw, th, classLog,
      TILE_PRIOR), tileSize: tileSize, tw: tw, th: th});
  }

  function getLocalGains(src, bands, pairs, classOf, K, W, tileSize, tw, th, classLog, tilePrior) {
    var nt = tw * th, np = pairs.lit.length, keys = new Int32Array(np);
    var out = new Float32Array(K * nt * 3), p, k, s, t, tx, ty, sx, sy, u, j, m, mn, g, gn, w, nb, base;
    for (p = 0; p < np; p++) {
      keys[p] = classOf[p] < 0 ? -1 : classOf[p] * nt + getTileIndex(pairs.shadow[p], W, tileSize, tw);
    }
    var groups = groupIndexes(keys, K * nt), lit = [], sh = [];
    for (k = 0; k < 3; k++) {
      for (s = 0; s < K; s++) {
        for (t = 0; t < nt; t++) {
          tx = t % tw;
          ty = Math.floor(t / tw);
          lit.length = sh.length = 0;
          for (sy = Math.max(0, ty - 1); sy <= Math.min(th - 1, ty + 1); sy++) {
            for (sx = Math.max(0, tx - 1); sx <= Math.min(tw - 1, tx + 1); sx++) {
              u = s * nt + sy * tw + sx;
              for (j = groups.start[u]; j < groups.start[u + 1]; j++) {
                lit.push(src[pairs.lit[groups.values[j]] * bands + k]);
                sh.push(src[pairs.shadow[groups.values[j]] * bands + k]);
              }
            }
          }
          mn = lit.length;
          gn = mn > 0 ? Math.log(Math.max(1, getMedian(lit) / Math.max(1, getMedian(sh)))) : 0;
          w = mn / (mn + TILE_PRIOR);
          nb = w * gn + (1 - w) * classLog[s * 3 + k];
          base = s * nt + t;
          m = groups.start[base + 1] - groups.start[base];
          if (m > 0) {
            lit.length = sh.length = 0;
            for (j = groups.start[base]; j < groups.start[base + 1]; j++) {
              lit.push(src[pairs.lit[groups.values[j]] * bands + k]);
              sh.push(src[pairs.shadow[groups.values[j]] * bands + k]);
            }
            g = Math.log(Math.max(1, getMedian(lit) / Math.max(1, getMedian(sh))));
          } else {
            g = 0;
          }
          w = m / (m + tilePrior);
          out[base * 3 + k] = w * g + (1 - w) * nb;
        }
      }
    }
    return out;
  }

  function getTileIndex(i, W, tileSize, tw) {
    return Math.floor(Math.floor(i / W) / tileSize) * tw + Math.floor((i % W) / tileSize);
  }

  function getTileLogGain(classes, s, x, y, k) {
    var tw = classes.tw, th = classes.th;
    return interpolateCells(classes.tileLog, tw, th, classes.tileSize, x, y, 3, s * tw * th * 3 + k);
  }

  function interpolateCells(grid, gw, gh, T, x, y, stride, offset) {
    var fx = Math.max(0, Math.min(gw - 1, x / T - 0.5)), fy = Math.max(0, Math.min(gh - 1, y / T - 0.5));
    var x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(gw - 1, x0 + 1), y1 = Math.min(gh - 1, y0 + 1);
    var ax = fx - x0, ay = fy - y0;
    return (grid[(y0 * gw + x0) * stride + offset] * (1 - ax) + grid[(y0 * gw + x1) * stride + offset] * ax) *
      (1 - ay) + (grid[(y1 * gw + x0) * stride + offset] * (1 - ax) + grid[(y1 * gw + x1) * stride + offset] * ax) * ay;
  }

  function getColorFeatures(src, bands, L, i, out) {
    var r = src[i * bands] + 1, g = src[i * bands + 1] + 1, b = src[i * bands + 2] + 1;
    out[0] = Math.log(r / g);
    out[1] = Math.log(b / g);
    out[2] = CLASS_LUMA_WEIGHT * Math.log(L[i] + 1);
    return out;
  }

  function getLitThreshold(L, valid, edge, near) {
    var core = [], out = [], i;
    for (i = 0; i < L.length; i += 3) {
      if (!valid[i]) continue;
      if (edge[i] > 0.999) core.push(L[i]);
      else if (edge[i] === 0 && near[i]) out.push(L[i]);
    }
    if (core.length === 0 || out.length === 0) return 0;
    return (getMedian(core) + getMedian(out)) / 2;
  }

  function measureGains(src, bands, L, valid, edge, T, W, H, pixelSize) {
    var bs = Math.max(8, toPixels(BLOCK_SIZE, pixelSize));
    var minCount = Math.max(10, Math.round(bs * bs / 9));
    var gains = null;
    for (var scale = 1; scale <= 4 && !gains; scale *= 2) {
      gains = measureBlockGains(src, bands, L, valid, edge, T, W, H, bs * scale, minCount);
    }
    return gains;
  }

  function measureBlockGains(src, bands, L, valid, edge, T, W, H, bs, minCount) {
    var ratios = [[], [], []];
    var bx, by, x, y, j, k, ns, nl, sh, lt;
    for (by = 0; by + bs <= H; by += bs) {
      for (bx = 0; bx + bs <= W; bx += bs) {
        sh = [0, 0, 0];
        lt = [0, 0, 0];
        ns = nl = 0;
        for (y = by; y < by + bs; y++) {
          for (x = bx; x < bx + bs; x++) {
            j = y * W + x;
            if (!valid[j]) continue;
            if (edge[j] > 0.999) {
              ns++;
              for (k = 0; k < 3; k++) sh[k] += src[j * bands + k];
            } else if (edge[j] === 0 && L[j] > T) {
              nl++;
              for (k = 0; k < 3; k++) lt[k] += src[j * bands + k];
            }
          }
        }
        if (ns < minCount || nl < minCount) continue;
        for (k = 0; k < 3; k++) {
          if (sh[k] > 0) ratios[k].push((lt[k] / nl) / (sh[k] / ns));
        }
      }
    }
    if (ratios[0].length === 0 || ratios[1].length === 0 || ratios[2].length === 0) return null;
    return ratios.map(function(arr) { return Math.max(1, getMedian(arr)); });
  }

  function getBareShadowLightness(L, valid, edge, hard, classes, bare) {
    var K = classes.lo.length, cls = classes.cls, out = new Float32Array(K), i, s, groups;
    var key = new Int32Array(L.length).fill(-1);
    for (i = 0; i < L.length; i++) {
      if (valid[i] && hard[i] && edge[i] > 0.999 && bare[i] >= 0.5) key[i] = cls[i];
    }
    groups = groupValues(key, K, function(i) { return L[i]; });
    for (s = 0; s < K; s++) {
      out[s] = groups.start[s + 1] - groups.start[s] >= MIN_COLOR_SAMPLES ? groupMedian(groups, s) : classes.lo[s];
    }
    return out;
  }

  function getLightnessAlpha(l, lo, hi) {
    return Math.max(0, Math.min(1, (hi - l) / (hi - lo)));
  }

  function getBareShare(src, bands, valid, hard, gap, near, W, H, pixelSize) {
    var N = W * H, cell = Math.max(8, Math.round(VEG_CELL / pixelSize));
    var gw = Math.ceil(W / cell), gh = Math.ceil(H / cell);
    var veg = new Float64Array(gw * gh), tot = new Float64Array(gw * gh), i, c, gx, gy, sx, sy, a, t;
    for (i = 0; i < N; i++) {
      if (!valid[i] || hard[i] || gap[i] > 0 || near[i] === 0) continue;
      c = getTileIndex(i, W, cell, gw);
      tot[c]++;
      if (isVegetation(src, bands, i)) veg[c]++;
    }
    var share = new Float32Array(gw * gh);
    for (gy = 0; gy < gh; gy++) {
      for (gx = 0; gx < gw; gx++) {
        a = 0;
        t = 0;
        for (sy = Math.max(0, gy - 1); sy <= Math.min(gh - 1, gy + 1); sy++) {
          for (sx = Math.max(0, gx - 1); sx <= Math.min(gw - 1, gx + 1); sx++) {
            a += veg[sy * gw + sx];
            t += tot[sy * gw + sx];
          }
        }
        share[gy * gw + gx] = t > 0 ? Math.max(0, 1 - a / t / VEG_SHARE_FULL) : NaN;
      }
    }
    fillEmptyCells(share, gw, gh, 0);
    var out = new Float32Array(N);
    for (i = 0; i < N; i++) out[i] = interpolateCells(share, gw, gh, cell, i % W, Math.floor(i / W), 1, 0);
    return out;
  }

  function fillEmptyCells(grid, gw, gh, fallback) {
    var empty = 0, next, i, x, y, sx, sy, s, n, v;
    for (i = 0; i < grid.length; i++) if (grid[i] !== grid[i]) empty++;
    if (empty == grid.length) grid.fill(fallback);
    while (empty > 0 && empty < grid.length) {
      next = grid.slice();
      for (y = 0; y < gh; y++) {
        for (x = 0; x < gw; x++) {
          if (grid[y * gw + x] === grid[y * gw + x]) continue;
          s = n = 0;
          for (sy = Math.max(0, y - 1); sy <= Math.min(gh - 1, y + 1); sy++) {
            for (sx = Math.max(0, x - 1); sx <= Math.min(gw - 1, x + 1); sx++) {
              v = grid[sy * gw + sx];
              if (v === v) {
                s += v;
                n++;
              }
            }
          }
          if (n > 0) {
            next[y * gw + x] = s / n;
            empty--;
          }
        }
      }
      grid.set(next);
    }
  }

  function isVegetation(src, bands, i) {
    var g = src[i * bands + 1] + 1;
    return g > (src[i * bands] + 1) * VEG_RATIO && g > src[i * bands + 2] + 1;
  }

  function measureRankGains(src, bands, L, valid, hard, edge, gap, ring, litT, W, H, pixelSize) {
    var tileSize = Math.max(8, Math.round(CLASS_TILE / pixelSize));
    var tw = Math.ceil(W / tileSize), th = Math.ceil(H / tileSize), nt = tw * th, N = W * H, B = RANK_BINS;
    var group = new Int32Array(N).fill(-1), sh, lit, i;
    for (i = 0; i < N; i++) {
      if (valid[i] && hard[i] && edge[i] > 0.999) group[i] = getTileIndex(i, W, tileSize, tw);
    }
    sh = groupIndexes(group, nt);
    group.fill(-1);
    for (i = 0; i < N; i++) {
      if (valid[i] && !hard[i] && gap[i] === 0 && ring[i] > 0 && L[i] > litT) group[i] = getTileIndex(i, W, tileSize, tw);
    }
    lit = groupIndexes(group, nt);
    group = null;
    var out = {centers: new Float32Array(nt * B), logs: new Float32Array(nt * B * 3),
      weights: new Float32Array(nt), litMedians: new Float32Array(nt), tileSize: tileSize, tw: tw, th: th};
    var t, b, k, ns, nl, s, l, m, r, tx, ty;
    var count = function(g, x0, y0, r) {
      for (var y = Math.max(0, y0 - r), n = 0, x; y <= Math.min(th - 1, y0 + r); y++) {
        for (x = Math.max(0, x0 - r); x <= Math.min(tw - 1, x0 + r); x++) n += g.start[y * tw + x + 1] - g.start[y * tw + x];
      }
      return n;
    };
    var gather = function(g, x0, y0, r) {
      var ids = [], y, x, j, u;
      for (y = Math.max(0, y0 - r); y <= Math.min(th - 1, y0 + r); y++) {
        for (x = Math.max(0, x0 - r); x <= Math.min(tw - 1, x0 + r); x++) {
          u = y * tw + x;
          for (j = g.start[u]; j < g.start[u + 1]; j++) ids.push(g.values[j]);
        }
      }
      return sortByValue(ids, L);
    };
    for (t = 0; t < nt; t++) {
      if (sh.start[t + 1] == sh.start[t]) continue;
      tx = t % tw;
      ty = Math.floor(t / tw);
      for (r = 0; r < RANK_MAX_RADIUS && Math.min(count(sh, tx, ty, r), count(lit, tx, ty, r)) < RANK_PRIOR; r++);
      ns = count(sh, tx, ty, r);
      nl = count(lit, tx, ty, r);
      m = Math.min(ns, nl);
      if (m < B * MIN_RANK_SAMPLES) continue;
      s = gather(sh, tx, ty, r);
      l = gather(lit, tx, ty, r);
      out.weights[t] = m / (m + RANK_PRIOR);
      out.litMedians[t] = L[l[Math.floor(nl / 2)]];
      for (b = 0; b < B; b++) {
        out.centers[t * B + b] = L[s[Math.floor((b + 0.5) * ns / B)]];
        for (k = 0; k < 3; k++) {
          out.logs[(t * B + b) * 3 + k] = Math.log(Math.max(1,
            getSliceMean(src, bands, l, Math.floor(b * nl / B), Math.floor((b + 1) * nl / B), k) /
            Math.max(1, getSliceMean(src, bands, s, Math.floor(b * ns / B), Math.floor((b + 1) * ns / B), k))));
        }
      }
    }
    return out;
  }

  function weighRankGains(rg, pairs, L, W) {
    var T = rg.tileSize, tw = rg.tw, th = rg.th, nt = tw * th;
    var lit = [], p, i, t, x, y, tx, ty, n, d;
    for (t = 0; t < nt; t++) lit.push([]);
    for (p = 0; p < pairs.lit.length; p++) {
      i = pairs.shadow[p];
      x = Math.floor((i % W) / T);
      y = Math.floor(Math.floor(i / W) / T);
      for (ty = Math.max(0, y - 1); ty <= Math.min(th - 1, y + 1); ty++) {
        for (tx = Math.max(0, x - 1); tx <= Math.min(tw - 1, x + 1); tx++) {
          if (rg.weights[ty * tw + tx] > 0) lit[ty * tw + tx].push(L[pairs.lit[p]]);
        }
      }
    }
    for (t = 0; t < nt; t++) {
      n = lit[t].length;
      if (n === 0) continue;
      d = Math.max(0, Math.log((rg.litMedians[t] + 1) / (getMedian(lit[t]) + 1))) / RANK_PAIR_DIFF;
      rg.weights[t] *= (n * Math.exp(-d * d) + RANK_PAIR_PRIOR) / (n + RANK_PAIR_PRIOR);
    }
  }

  function groupIndexes(group, n) {
    var start = new Uint32Array(n + 1), next, values, i, c;
    for (i = 0; i < group.length; i++) if (group[i] >= 0) start[group[i] + 1]++;
    for (c = 0; c < n; c++) start[c + 1] += start[c];
    next = start.slice();
    values = new Int32Array(start[n]);
    for (i = 0; i < group.length; i++) if (group[i] >= 0) values[next[group[i]]++] = i;
    return {values: values, start: start};
  }

  function sortByValue(ids, values) {
    var n = ids.length, P = 4194304, keys, bits, out, i;
    if (n >= P || !(values instanceof Float32Array)) return ids.sort(function(a, b) { return values[a] - values[b]; });
    bits = new Uint32Array(values.buffer, values.byteOffset, values.length);
    keys = new Float64Array(n);
    for (i = 0; i < n; i++) keys[i] = bits[ids[i]] * P + i;
    keys.sort();
    out = new Int32Array(n);
    for (i = 0; i < n; i++) out[i] = ids[keys[i] % P];
    return out;
  }

  function getSliceMean(src, bands, ids, a, b, k) {
    for (var j = a, sum = 0; j < b; j++) sum += src[ids[j] * bands + k];
    return b > a ? sum / (b - a) : 0;
  }

  function applyRankGains(logG, mw, rg, L, cls, bare, W) {
    var T = rg.tileSize, tw = rg.tw, th = rg.th, B = RANK_BINS, q = [0, 0, 0];
    var i, k, x, y, fx, fy, x0, y0, ax, ay, corners, c, t, wt, w, j, u, base, sum;
    for (i = 0; i < L.length; i++) {
      if (cls[i] < 0) continue;
      x = i % W;
      y = Math.floor(i / W);
      fx = Math.max(0, Math.min(tw - 1, x / T - 0.5));
      fy = Math.max(0, Math.min(th - 1, y / T - 0.5));
      x0 = Math.floor(fx);
      y0 = Math.floor(fy);
      ax = fx - x0;
      ay = fy - y0;
      corners = [[x0, y0, (1 - ax) * (1 - ay)], [Math.min(tw - 1, x0 + 1), y0, ax * (1 - ay)],
        [x0, Math.min(th - 1, y0 + 1), (1 - ax) * ay], [Math.min(tw - 1, x0 + 1), Math.min(th - 1, y0 + 1), ax * ay]];
      sum = [0, 0, 0];
      for (c = 0; c < 4; c++) {
        t = corners[c][1] * tw + corners[c][0];
        wt = corners[c][2];
        w = rg.weights[t] * bare[i];
        base = t * B;
        if (w > 0) {
          for (j = 0; j < B - 1 && L[i] > rg.centers[base + j + 1]; j++);
          u = j == B - 1 || L[i] <= rg.centers[base + j] ? 0 :
            (L[i] - rg.centers[base + j]) / Math.max(1e-6, rg.centers[base + j + 1] - rg.centers[base + j]);
          for (k = 0; k < 3; k++) {
            q[k] = rg.logs[(base + j) * 3 + k] * (1 - u) + (u > 0 ? rg.logs[(base + j + 1) * 3 + k] * u : 0);
          }
        }
        for (k = 0; k < 3; k++) sum[k] += wt * (w * q[k] + (1 - w) * logG[k][i] / mw[i]);
      }
      for (k = 0; k < 3; k++) logG[k][i] = sum[k] * mw[i];
    }
  }

  function measureBareGains(src, bands, pairs, cls, K, W, H, gains, pixelSize) {
    var tileSize = Math.max(8, Math.round(CLASS_TILE / pixelSize));
    var tw = Math.ceil(W / tileSize), th = Math.ceil(H / tileSize);
    var np = pairs.lit.length, classOf = new Int32Array(np), classLog = new Float64Array(K * 3);
    var p, k, s, m, g, w, lv, sv;
    for (p = 0; p < np; p++) {
      classOf[p] = isVegetation(src, bands, pairs.lit[p]) ? -1 : cls[pairs.shadow[p]];
    }
    for (k = 0; k < 3; k++) {
      lv = groupValues(classOf, K, function(p) { return src[pairs.lit[p] * bands + k]; });
      sv = groupValues(classOf, K, function(p) { return src[pairs.shadow[p] * bands + k]; });
      for (s = 0; s < K; s++) {
        m = lv.start[s + 1] - lv.start[s];
        g = m > 0 ? Math.max(1, groupMedian(lv, s) / Math.max(1, groupMedian(sv, s))) : gains[k];
        w = m / (m + CLASS_PRIOR);
        classLog[s * 3 + k] = w * Math.log(g) + (1 - w) * Math.log(gains[k]);
      }
    }
    return {tileLog: getLocalGains(src, bands, pairs, classOf, K, W, tileSize, tw, th, classLog, BARE_TILE_PRIOR),
      tileSize: tileSize, tw: tw, th: th};
  }

  function getBrightnessCap(L, valid, edge, mask) {
    var hist = new Float64Array(256), n = 0, t = 0, i, v;
    for (i = 0; i < L.length; i++) {
      if (valid[i] && mask.near[i] && edge[i] === 0 && L[i] > mask.threshold) {
        hist[Math.min(255, Math.round(L[i]))]++;
        n++;
      }
    }
    for (v = 0; v < 256; v++) {
      t += hist[v];
      if (t >= n * 0.9) return v;
    }
    return 255;
  }

  function compressContrast(relit, alpha, W, H, r) {
    var N = W * H, Y = new Float32Array(N), wY = new Float32Array(N), i, k, a, m, y, y2, s;
    for (i = 0; i < N; i++) {
      Y[i] = 0.299 * relit[0][i] + 0.587 * relit[1][i] + 0.114 * relit[2][i];
      wY[i] = alpha[i] * Y[i];
    }
    var mY = boxMean(wY, W, H, r, wY), mA = boxMean(alpha, W, H, r);
    for (i = 0; i < N; i++) {
      a = alpha[i];
      if (a < 0.01 || mA[i] < 0.01) continue;
      m = mY[i] / mA[i];
      y = Y[i];
      y2 = y > m ? m + CONTRAST_BRIGHT * (y - m) : m + CONTRAST_DARK * (y - m);
      s = (y + a * (y2 - y)) / Math.max(1, y);
      for (k = 0; k < 3; k++) relit[k][i] *= s;
    }
  }

  function writeRelitSamples(src, bands, relit, alpha, edge, valid, W, H, pixelSize) {
    var N = W * H, r = toPixels(CHROMA_RADIUS, pixelSize), out = src.slice();
    var Y = new Float32Array(N), wsum = boxMean(alpha, W, H, r), wide = boxMean(alpha, W, H, CHROMA_NOISE_RADIUS);
    var t = new Float32Array(N), around = new Float32Array(N), keep = new Float32Array(N);
    var L = getLuma(src, bands, N), blurred = new Float32Array(N), i, k, a, c, v, d, noise;
    for (i = 0; i < N; i++) Y[i] = 0.299 * relit[0][i] + 0.587 * relit[1][i] + 0.114 * relit[2][i];
    for (k = 0; k < 3; k++) {
      getChromaRatios(relit[k], Y, alpha, wsum, wide, W, H, r, t, around);
      for (i = 0; i < N; i++) {
        d = (t[i] - around[i]) * (L[i] + 1);
        keep[i] += d * d;
      }
    }
    for (i = 0; i < N; i++) {
      noise = 3 * CHROMA_NOISE * CHROMA_NOISE * Math.max(0, Math.min(1, (Y[i] + 1) / (L[i] + 1) - 1));
      keep[i] = keep[i] > noise ? 1 - noise / keep[i] : 0;
    }
    for (k = 0; k < 3; k++) {
      getChromaRatios(relit[k], Y, alpha, wsum, wide, W, H, r, t, around);
      for (i = 0; i < N; i++) {
        a = alpha[i];
        c = Math.min(255, (Y[i] + 1) * (around[i] + keep[i] * (t[i] - around[i])));
        t[i] = relit[k][i] * (1 - a) + c * a;
      }
      boxMean(t, W, H, toPixels(EDGE_BLUR_RADIUS, pixelSize), blurred);
      for (i = 0; i < N; i++) {
        if (!valid[i]) continue;
        v = edge[i] > 0 && edge[i] < 1 ? blurred[i] : t[i];
        if (alpha[i] > 0 || v != src[i * bands + k]) out[i * bands + k] = Math.round(v);
      }
    }
    return out;
  }

  function getChromaRatios(band, Y, alpha, wsum, wide, W, H, r, near, around) {
    var N = W * H, i;
    for (i = 0; i < N; i++) near[i] = alpha[i] * band[i] / (Y[i] + 1);
    boxMean(near, W, H, CHROMA_NOISE_RADIUS, around);
    boxMean(near, W, H, r, near);
    for (i = 0; i < N; i++) {
      near[i] = wsum[i] > 0.01 ? near[i] / wsum[i] : band[i] / (Y[i] + 1);
      around[i] = wide[i] > 0.01 ? around[i] / wide[i] : near[i];
    }
  }

  function maskMean(mask, W, H, r) {
    var out = Float32Array.from(mask);
    return boxMean(out, W, H, r, out);
  }

  function getRatioGroups(valid, I, flat, W, H, margin) {
    var N = W * H, inShadow = new Float32Array(N), group = new Int8Array(N).fill(-1), near, i, a;
    for (i = 0; i < N; i++) inShadow[i] = I[i] === 0 ? 1 : 0;
    near = boxMean(inShadow, W, H, margin, inShadow);
    for (i = 0; i < N; i++) {
      a = I[i];
      if (!valid[i] || a !== a) continue;
      if (a === 0 && near[i] > 0.999) group[i] = 0;
      else if (a > 0 && near[i] < 0.001 && Math.abs(a - flat[i]) < FLAT_RANGE) group[i] = 1;
    }
    return group;
  }

  function nearestLitClass(m, ratios, f, I, flat) {
    var best = 0, bestD = Infinity, k, b, d, e, mean, p = [0, 0, 0];
    for (k = 0; k < m.length; k++) {
      if (!m[k]) continue;
      mean = 0;
      for (b = 0; b < 3; b++) {
        p[b] = f[b] - m[k][b] - Math.log((I + ratios[k][b]) / (flat + ratios[k][b]));
        mean += p[b] / 3;
      }
      d = CLASS_LUMA_WEIGHT * CLASS_LUMA_WEIGHT * mean * mean;
      for (b = 0; b < 3; b++) {
        e = p[b] - mean;
        d += e * e;
      }
      if (d < bestD) {
        bestD = d;
        best = k;
      }
    }
    return best;
  }

  function getPixelGains(lin, labels, ratios, litRatios, flat, direct, pixelI, valid, W, H, pixelSize) {
    var N = W * H, r = toPixels(CLASS_RADIUS, pixelSize), litI = new Float32Array(N), share = new Float32Array(N);
    var logL = getClassLogRatios(litRatios, labels, W, H, r), logC, i, d, p, k;
    for (i = 0; i < N; i++) {
      p = pixelI[i];
      d = Math.max(p, direct[i] > 0 ? direct[i] : LIT_FLOOR * flat[i]);
      litI[i] = d;
      share[i] = d > 0 ? 1 - p / d : 1;
    }
    k = getLightingResponse(lin, valid, litI, share, flat, logL, W, H, pixelSize);
    logC = litRatios == ratios ? logL : getClassLogRatios(ratios, labels, W, H, r);
    return [0, 1, 2].map(function(b) {
      var out = logC[b], c, cl, s, g, R;
      for (i = 0; i < N; i++) {
        p = pixelI[i];
        if (!valid[i] || p !== p) {
          out[i] = NaN;
          continue;
        }
        c = Math.exp(logC[b][i]);
        cl = Math.exp(logL[b][i]);
        s = share[i];
        R = Math.pow((litI[i] + cl) / (flat[i] + cl), k[i]);
        g = 1 / ((1 - s) * R + s * c / (flat[i] + c));
        out[i] = g < MAX_GAIN ? g : MAX_GAIN;
      }
      return out;
    });
  }

  function getClassLogRatios(ratios, labels, W, H, r) {
    return [0, 1, 2].map(function(b) {
      var out = new Float32Array(W * H);
      for (var i = 0; i < out.length; i++) out[i] = Math.log(ratios[labels[i]][b]);
      return boxMean(out, W, H, r, out);
    });
  }

  function getLightingResponse(lin, valid, I, share, flat, logL, W, H, pixelSize) {
    var N = W * H, r = toPixels(RESPONSE_RADIUS, pixelSize), rs = toPixels(RESPONSE_SMOOTHING, pixelSize);
    var w = new Float32Array(N), x = new Float32Array(N), y = new Float32Array(N), xx, xy, sw, sx, sy;
    var n = (2 * r + 1) * (2 * r + 1) / ((2 * rs + 1) * (2 * rs + 1));
    var cy = new Float32Array(N), flatY = [], sigma2, lambda, i, b, m, mw, mx, my, cov, vx, k;
    for (i = 0; i < N; i++) {
      for (b = 0, cy[i] = 0; b < 3; b++) cy[i] += LUMA_WEIGHTS[b] * Math.exp(logL[b][i]);
    }
    for (i = 0; i < N; i++) {
      if (!valid[i] || !(share[i] < 0.01) || !(I[i] > 0)) continue;
      w[i] = 1;
      x[i] = Math.log((I[i] + cy[i]) / (flat[i] + cy[i]));
      y[i] = Math.log(getLinearLuma(lin, i) + 1e-4);
    }
    cy = null;
    sw = boxMean(w, W, H, rs);
    sx = boxMean(x, W, H, rs, x);
    sy = boxMean(y, W, H, rs, y);
    for (i = 0; i < N; i++) {
      w[i] = w[i] && sw[i] > 0.5 ? 1 : 0;
      x[i] = w[i] ? sx[i] / sw[i] : 0;
      y[i] = w[i] ? sy[i] / sw[i] : 0;
      if (w[i] && Math.abs(x[i]) < 0.05 && i % 7 === 0) flatY.push(y[i]);
    }
    sw = sx = sy = null;
    if (flatY.length < 100) return w.fill(1);
    m = getMedian(flatY);
    sigma2 = Math.pow(1.4826 * getMedian(flatY.map(function(v) { return Math.abs(v - m); })), 2);
    xx = new Float32Array(N);
    xy = new Float32Array(N);
    for (i = 0; i < N; i++) {
      xx[i] = x[i] * x[i];
      xy[i] = x[i] * y[i];
    }
    mw = boxMean(w, W, H, r, w);
    mx = boxMean(x, W, H, r, x);
    my = boxMean(y, W, H, r, y);
    xx = boxMean(xx, W, H, r, xx);
    xy = boxMean(xy, W, H, r, xy);
    k = xx;
    for (i = 0; i < N; i++) {
      if (!(mw[i] > 0)) {
        k[i] = 1;
        continue;
      }
      vx = xx[i] / mw[i] - Math.pow(mx[i] / mw[i], 2);
      cov = xy[i] / mw[i] - mx[i] / mw[i] * my[i] / mw[i];
      lambda = sigma2 / (mw[i] * n);
      k[i] = Math.max(0, Math.min(1, (cov + lambda) / (vx + lambda)));
    }
    return k;
  }

  function writeCorrectedSamples(image, lin, gains, valid) {
    var src = image.samples, bands = image.bands, N = image.width * image.height;
    var out = new Uint8Array(src.length), encode = getEncodeTable();
    var scale = encode.length - 1, i, b, g, v, same;
    out.set(src);
    for (i = 0; i < N; i++) {
      if (!valid[i]) continue;
      same = true;
      for (b = 0; b < 3; b++) {
        g = gains[b][i];
        if (g === g && Math.abs(g - 1) > 1e-4) same = false;
      }
      if (same) continue;
      for (b = 0; b < 3; b++) {
        g = gains[b][i];
        v = applyGain(lin.decode[src[i * bands + b]], g);
        out[i * bands + b] = v >= 1 ? 255 : encode[Math.round(Math.sqrt(v) * scale)];
      }
    }
    return out;
  }

  function applyGain(v, g) {
    return g === g ? v * g : v;
  }

  var decodeTable = null, encodeTable = null;

  function getDecodeTable() {
    if (!decodeTable) {
      decodeTable = new Float32Array(256);
      for (var i = 0; i < 256; i++) decodeTable[i] = sRGBToLinear(i / 255);
    }
    return decodeTable;
  }

  function getEncodeTable() {
    if (!encodeTable) {
      encodeTable = new Uint8Array(8192);
      for (var i = 0; i < encodeTable.length; i++) {
        encodeTable[i] = Math.round(linearToSRGB(Math.pow(i / (encodeTable.length - 1), 2)) * 255);
      }
    }
    return encodeTable;
  }

  function sRGBToLinear(v) {
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  }

  function linearToSRGB(v) {
    return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
  }

  function getLinearImage(image) {
    return {samples: image.samples, bands: image.bands, decode: getDecodeTable()};
  }

  function getLinearLuma(lin, i) {
    var s = lin.samples, d = lin.decode, j = i * lin.bands;
    return 0.2126 * d[s[j]] + 0.7152 * d[s[j + 1]] + 0.0722 * d[s[j + 2]];
  }

  function getLinearLumas(lin, N) {
    var Y = new Float32Array(N);
    for (var i = 0; i < N; i++) Y[i] = getLinearLuma(lin, i);
    return Y;
  }

  function getValidPixels(image) {
    var n = image.width * image.height, valid = new Uint8Array(n), s = image.samples, nb = image.bands;
    var nodata = image.nodata == null ? 0 : image.nodata, i, j;
    for (i = 0, j = 0; i < n; i++, j += nb) {
      if (nb == 4 && s[j + 3] === 0) continue;
      if (s[j] === s[j + 1] && s[j] === s[j + 2] && (s[j] === 0 || s[j] === nodata)) continue;
      valid[i] = 1;
    }
    return valid;
  }

  function getTerrainRegion(terrain, W, H) {
    return {x0: terrain.x0, y0: terrain.y0,
      x1: terrain.x0 + Math.ceil(W / terrain.factor),
      y1: terrain.y0 + Math.ceil(H / terrain.factor)};
  }

  function getPixelCells(terrain, W, H) {
    var out = new Uint32Array(W * H), tw = terrain.width, f = terrain.factor, x, y, row;
    for (y = 0; y < H; y++) {
      row = (terrain.y0 + Math.floor(y / f)) * tw + terrain.x0;
      for (x = 0; x < W; x++) out[y * W + x] = row + Math.floor(x / f);
    }
    return out;
  }

  function getCellMeans(values, cells, terrain, valid) {
    var sum = new Float64Array(terrain.width * terrain.height), count = new Uint32Array(sum.length);
    var out = new Float32Array(sum.length).fill(NaN), i, j;
    for (i = 0; i < cells.length; i++) {
      if (!valid[i]) continue;
      sum[cells[i]] += values[i];
      count[cells[i]]++;
    }
    for (j = 0; j < out.length; j++) if (count[j] > 0) out[j] = sum[j] / count[j];
    return out;
  }

  function toPixels(meters, pixelSize) {
    return Math.max(1, Math.round(meters / pixelSize));
  }

  function softenShadows(shadow, direct, W, H, r) {
    var soft = boxMean(shadow, W, H, r);
    for (var i = 0; i < soft.length; i++) soft[i] = (1 - soft[i]) * direct[i];
    return soft;
  }

  function getPixelShadows(image, nir, valid, predicted, nearShadows, cells, terrain, region, regions,
      W, H, pixelSize, demPixelSize, progress, balanced, imageShadows, despeckle, demSpacing, lighting) {
    var N = W * H, L = getLuma(image.samples, image.bands, N);
    var band = Math.max(MIN_BAND, demPixelSize * BAND_DEM_PIXELS);
    var stretch = 1, mask, n, i, maskSun, dark, lowered;
    for (i = 0, n = 0; i < N; i++) if (predicted[i] && valid[i]) n++;
    if (imageShadows == 'off') {
      progress(PROGRESS.mask);
      return {masked: false, ratio: 0};
    }
    if (regions.suns.length == 1 && n > 0) {
      dark = thresholdPixels(L, valid, getShadowMidpoint(L, valid, predicted));
      maskSun = lowerSunAltitude(terrain.Z, getCellMeans(dark, cells, terrain, valid),
        terrain.width, terrain.height, terrain.cellWidth, terrain.cellHeight, region, regions.suns[0]);
      lowered = getPixelValues(castTerrainShadow(terrain.Z, terrain.width, terrain.height,
        terrain.cellWidth, terrain.cellHeight, maskSun, region), cells, Uint8Array);
      stretch = Math.tan(regions.suns[0].altitude) / Math.tan(maskSun.altitude);
    }
    mask = n > 0 ? getShadowMask(L, nir, valid, lowered || predicted, W, H, pixelSize, band, predicted,
      balanced) : null;
    progress(PROGRESS.mask);
    if (mask && mask.count > 0 && (imageShadows == 'on' || mask.count <= n * MAX_MASK_RATIO * stretch)) {
      addDemShadows(mask, predicted, valid, W, H);
      addSignatureShadows(mask, image, valid, predicted, cells, terrain, region, regions.suns, W, H,
        band / pixelSize, getAdjacentPixels(pixelSize, demPixelSize), progress);
      addSmallShadows(mask, image, valid, nearShadows, W, H, pixelSize, demPixelSize, despeckle,
        despeckle ? getSteepness(terrain, cells, demPixelSize) : null, demSpacing, lighting);
      mask.signature = null;
      return {shadow: Float32Array.from(mask.hard), masked: true, count: mask.count, ratio: mask.count / n,
        mask: mask, sun: maskSun || regions.suns[0]};
    }
    return {masked: false, ratio: mask ? mask.count / n : 0};
  }

  function getSteepness(terrain, cells, demPixelSize) {
    var w = terrain.width, h = terrain.height, cell = Math.sqrt(terrain.cellWidth * terrain.cellHeight);
    var nz = getNormals(terrain.Z, w, h, terrain.cellWidth, terrain.cellHeight).z;
    var slope = new Float32Array(w * h), r = Math.max(1, Math.round(SMALL_SHADOW_REF * demPixelSize / cell));
    for (var i = 0; i < slope.length; i++) slope[i] = Math.acos(Math.min(1, nz[i])) * 180 / Math.PI;
    return getPixelValues(boxMeanValid(slope, w, h, r), cells, Float32Array);
  }

  function addSignatureShadows(mask, image, valid, predicted, cells, terrain, region, suns, W, H, bandPx,
      adjacentPx, progress) {
    var N = W * H, hard = mask.hard, d = 3, shadows = getShadowCache(terrain, region);
    var plausible = getPixelValues(getPlausibleShadows(terrain, region, suns, shadows), cells, Uint8Array);
    if (progress) progress(PROGRESS.casts);
    var agreed = new Float32Array(N);
    var shadowIdx = [], litIdx = [], nValid = 0, added = 0, core, near, nearMask, features, F, S, L, llr, cand;
    var areas, i;
    for (i = 0; i < N; i++) agreed[i] = hard[i] && predicted[i] && !(mask.dem && mask.dem[i]) ? 1 : 0;
    core = boxMean(agreed, W, H, 1, agreed);
    near = maskMean(predicted, W, H, Math.max(1, Math.round(bandPx)));
    nearMask = maskMean(hard, W, H, 2);
    for (i = 0; i < N; i++) {
      if (!valid[i]) continue;
      nValid++;
      if (core[i] > 0.999) shadowIdx.push(i);
      else if (near[i] === 0 && nearMask[i] === 0 && !plausible[i]) litIdx.push(i);
    }
    core = near = nearMask = null;
    if (shadowIdx.length < MIN_SIGNATURE_PIXELS || litIdx.length < MIN_SIGNATURE_PIXELS ||
        litIdx.length < nValid * MIN_SUNLIT_SHARE) return 0;
    features = getSignatureFeatures(image, [shadowIdx, litIdx]);
    S = fitSignature(features, shadowIdx, SHADOW_COMPONENTS);
    L = fitSignature(features, litIdx, LIT_COMPONENTS);
    if (S.length === 0 || L.length === 0) return 0;
    S = getMixtureScorer(S, d);
    L = getMixtureScorer(L, d);
    var shifted = getShiftedScorer(L, getShadowShift(features, shadowIdx, litIdx));
    var wide = new Float32Array(N), lit = new Uint8Array(N), edges, score;
    llr = mask.signature = new Float32Array(N);
    cand = new Uint8Array(N);
    var src = image.samples, bands = image.bands, byColor = new Map(), key, v, w;
    F = new Float32Array(d);
    for (i = 0; i < N; i++) {
      if (!valid[i] || hard[i]) continue;
      key = src[i * bands] << 16 | src[i * bands + 1] << 8 | src[i * bands + 2];
      v = byColor.get(key);
      if (v === undefined) {
        features(i, F, 0);
        w = L(F, 0);
        v = [S(F, 0) - w, Math.max(S(F, 0), shifted(F, 0)) - w];
        byColor.set(key, v);
      }
      llr[i] = v[0];
      wide[i] = v[1];
    }
    byColor = null;
    for (i = 0; i < litIdx.length; i++) lit[litIdx[i]] = 1;
    for (i = 0; i < N; i++) agreed[i] = hard[i] && predicted[i] && !(mask.dem && mask.dem[i]) ? 1 : 0;
    edges = getEdgeTest(image, agreed, hard, valid, lit, wide, W, H);
    for (i = 0; i < N; i++) cand[i] = llr[i] > 0 && plausible[i] && !hard[i] ? 1 : 0;
    areas = getCandidateAreas(cand, llr, W, H);
    matchAreaSuns(areas, hard, cells, terrain, suns, W, H,
      Math.max(1, Math.round(bandPx * SHADOW_REFERENCE)), shadows);
    areas = areas.filter(function(a) { return a.explained; });
    if (edges) areas = edges.filter(areas, cand, hard, llr, -1);
    added += addAreas(hard, areas);
    if (edges) {
      for (i = 0; i < N; i++) {
        cand[i] = predicted[i] && plausible[i] && valid[i] && !hard[i] && wide[i] > 0 ? 1 : 0;
      }
      areas = getCandidateAreas(cand, wide, W, H);
      matchAreaSuns(areas, hard, cells, terrain, suns, W, H,
        Math.max(1, Math.round(bandPx * SHADOW_REFERENCE)), shadows);
      var neighbors = boxMean(Float32Array.from(cand), W, H, 1);
      areas = areas.filter(function(a) {
        for (var k = 0, n = 0; k < a.pixels.length; k++) n += neighbors[a.pixels[k]] > 0.999 ? 1 : 0;
        return a.explained && n >= a.pixels.length * MIN_LIGHT_INNER;
      });
      neighbors = null;
      if (areas.length > 0) {
        mask.light = new Uint8Array(N);
        addAreas(mask.light, areas);
      }
      added += addAreas(hard, areas);
    }
    score = edges ? wide : llr;
    if (adjacentPx > 0) added += addAdjacentShadows(hard, score, valid, W, H, adjacentPx, edges, llr);
    return added;
  }

  function getShadowShift(features, shadowIdx, litIdx) {
    var f = new Float32Array(3);
    function medians(idx) {
      var ids = getMixtureSample(idx), cols = [0, 1, 2].map(function() { return new Float32Array(ids.length); });
      for (var j = 0; j < ids.length; j++) {
        features(ids[j], f, 0);
        for (var k = 0; k < 3; k++) cols[k][j] = f[k];
      }
      return cols.map(function(c) { return c.sort()[c.length >> 1]; });
    }
    var s = medians(shadowIdx), l = medians(litIdx);
    return [s[0] - l[0], s[1] - l[1], s[2] - l[2]];
  }

  function getShiftedScorer(lit, shift) {
    var G = new Float32Array(3);
    return function(X, i) {
      var best = -Infinity, a, b, v;
      for (a = 0; a < SHIFT_LUMA.length; a++) {
        G[0] = X[i * 3] - SHIFT_LUMA[a] * shift[0];
        for (b = 0; b < SHIFT_COLOR.length; b++) {
          G[1] = X[i * 3 + 1] - SHIFT_COLOR[b] * shift[1];
          G[2] = X[i * 3 + 2] - SHIFT_COLOR[b] * shift[2];
          v = lit(G, 0);
          if (v > best) best = v;
        }
      }
      return best;
    };
  }

  function getEdgeTest(image, agreed, mask, valid, lit, llr, W, H) {
    var N = W * H, cand = new Uint8Array(N), blocked = new Uint8Array(N), ref = new Uint8Array(N), shadowPx = [], i;
    for (i = 0; i < N; i++) {
      cand[i] = valid[i] && !mask[i] && llr[i] > 0 ? 1 : 0;
      blocked[i] = mask[i] || cand[i] ? 1 : 0;
    }
    var dist = chamferDistance(agreed, W, H);
    for (i = 0; i < N; i++) {
      ref[i] = agreed[i] || cand[i] && dist[i] <= EDGE_GAP * 3 + 3 ? 1 : 0;
      if (ref[i]) shadowPx.push(i);
    }
    dist = null;
    var shadow = getEdgeRatios(image, ref, blocked, [shadowPx], W, H)[0];
    var dark = getCandidateAreas(cand, llr, W, H).filter(function(a) {
      for (var k = 0, n = 0; k < a.pixels.length; k++) n += lit[a.pixels[k]];
      return n >= a.pixels.length * EDGE_LIT_SHARE;
    });
    dark = concatRows(getEdgeRatios(image, cand, mask, dark.map(function(a) { return a.pixels; }), W, H));
    if (shadow.length < MIN_EDGE_SAMPLES * 3 || dark.length < MIN_EDGE_SAMPLES * 3) return null;
    var S = getMixtureScorer(fitGaussianMixture(shadow, 3, getRowIds(shadow), EDGE_COMPONENTS), 3);
    var D = getMixtureScorer(fitGaussianMixture(dark, 3, getRowIds(dark), EDGE_COMPONENTS), 3);
    return {filter: function(areas, cand, mask, llr, min) {
      var ratios = getEdgeRatios(image, cand, mask, areas.map(function(a) { return a.pixels; }), W, H);
      return areas.filter(function(a, j) {
        var r = ratios[j], n = r.length / 3, sum = 0, k;
        if (n === 0) {
          for (k = 0; k < a.pixels.length; k++) sum += llr[a.pixels[k]];
          return sum / a.pixels.length >= SIGNATURE_LLR;
        }
        for (k = 0; k < n; k++) sum += S(r, k) - D(r, k);
        return sum / n > min;
      });
    }};
  }

  function getRowIds(X) {
    var ids = new Int32Array(X.length / 3);
    for (var j = 0; j < ids.length; j++) ids[j] = j;
    return ids;
  }

  function concatRows(list) {
    var n = 0, out, o = 0;
    list.forEach(function(r) { n += r.length; });
    out = new Float32Array(n);
    list.forEach(function(r) { out.set(r, o); o += r.length; });
    return out;
  }

  function getEdgeRatios(image, set, blocked, areas, W, H) {
    var N = W * H, src = image.samples, bands = image.bands, decode = getDecodeTable();
    var outside = new Uint8Array(N), ring = new Uint8Array(N), inside, around, i;
    for (i = 0; i < N; i++) outside[i] = set[i] ? 0 : 1;
    inside = chamferDistance(outside, W, H);
    around = chamferDistance(set, W, H);
    for (i = 0; i < N; i++) {
      ring[i] = outside[i] && !blocked[i] && around[i] >= EDGE_GAP * 3 && around[i] <= EDGE_GAP * 3 + 3 ? 1 : 0;
    }
    around = outside = null;
    function lin(j, k) { return decode[src[j * bands + k]] + SIGNATURE_EPSILON; }
    return areas.map(function(pixels) {
      var deepest = 0, out = [], k, j, x, y, X, Y, dx, dy, n, r, g, b, depth;
      for (k = 0; k < pixels.length; k++) deepest = Math.max(deepest, inside[pixels[k]]);
      depth = Math.min(EDGE_GAP * 3, deepest);
      for (k = 0; k < pixels.length; k++) {
        i = pixels[k];
        if (inside[i] < depth || inside[i] > depth + 2) continue;
        x = i % W;
        y = (i - x) / W;
        for (n = 0, r = 0, g = 0, b = 0, dy = -EDGE_WINDOW; dy <= EDGE_WINDOW; dy++) {
          Y = y + dy;
          if (Y < 0 || Y >= H) continue;
          for (dx = -EDGE_WINDOW; dx <= EDGE_WINDOW; dx++) {
            X = x + dx;
            j = Y * W + X;
            if (X < 0 || X >= W || !ring[j]) continue;
            r += lin(j, 0);
            g += lin(j, 1);
            b += lin(j, 2);
            n++;
          }
        }
        if (n < 3) continue;
        out.push(Math.log((0.2126 * lin(i, 0) + 0.7152 * lin(i, 1) + 0.0722 * lin(i, 2)) * n /
          (0.2126 * r + 0.7152 * g + 0.0722 * b)));
        r = Math.log(lin(i, 0) * n / r);
        out.push(Math.log(lin(i, 2) * n / b) - r, Math.log(lin(i, 1) * n / g) - r);
      }
      return Float32Array.from(out);
    });
  }

  function getAdjacentPixels(pixelSize, demPixelSize) {
    return Math.max(toPixels(ADJACENT_DISTANCE, pixelSize), ADJACENT_PIXELS,
      Math.round(ADJACENT_DEM_PIXELS * demPixelSize / pixelSize));
  }

  function addAdjacentShadows(hard, llr, valid, W, H, maxPx, edges, signature) {
    var N = W * H, cand = new Uint8Array(N), added = 0, i, areas;
    for (i = 0; i < N; i++) cand[i] = valid[i] && !hard[i] && llr[i] > 0 ? 1 : 0;
    areas = getAdjacentAreas(hard, cand, llr, W, H, maxPx);
    added += addAreas(hard, edges ? edges.filter(areas.near, cand, hard, signature, 0) : areas.near);
    if (!edges || llr == signature) return added;
    cand.fill(0);
    areas.far.forEach(function(a) {
      for (var k = 0; k < a.pixels.length; k++) cand[a.pixels[k]] = signature[a.pixels[k]] > 0 ? 1 : 0;
    });
    areas = getAdjacentAreas(hard, cand, signature, W, H, maxPx);
    return added + addAreas(hard, edges.filter(areas.near, cand, hard, signature, 0));
  }

  function getAdjacentAreas(hard, cand, llr, W, H, maxPx) {
    var dist = chamferDistance(hard, W, H), near = [], far = [];
    getCandidateAreas(cand, llr, W, H).forEach(function(a) {
      var maxOver = a.pixels.length * ADJACENT_OVERRUN, over = 0, touches = false, k, d;
      for (k = 0; k < a.pixels.length; k++) {
        d = dist[a.pixels[k]];
        if (d <= 4) touches = true;
        if (d > maxPx * 3 && (d > maxPx * 3 * ADJACENT_REACH || ++over > maxOver)) break;
      }
      if (k < a.pixels.length) far.push(a);
      else if (touches) near.push(a);
    });
    return {near: near, far: far};
  }

  function addAreas(hard, areas) {
    var added = 0;
    areas.forEach(function(a) {
      for (var k = 0; k < a.pixels.length; k++) hard[a.pixels[k]] = 1;
      added += a.pixels.length;
    });
    return added;
  }

  function getCandidateAreas(cand, llr, W, H, min) {
    if (min === undefined) min = SIGNATURE_LLR;
    var N = W * H, seen = new Uint8Array(N), queue = new Int32Array(N), areas = [];
    var i, j, k, n, x, y, dx, dy, X, Y, sum, x0, y0, x1, y1;
    for (i = 0; i < N; i++) {
      if (!cand[i] || seen[i]) continue;
      seen[i] = 1;
      queue[0] = i;
      x0 = y0 = Infinity;
      x1 = y1 = -1;
      for (n = 1, k = 0, sum = 0; k < n; k++) {
        j = queue[k];
        sum += llr[j];
        x = j % W;
        y = (j - x) / W;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x);
        y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        for (dy = -1; dy <= 1; dy++) {
          for (dx = -1; dx <= 1; dx++) {
            X = x + dx;
            Y = y + dy;
            if (X < 0 || Y < 0 || X >= W || Y >= H || !cand[Y * W + X] || seen[Y * W + X]) continue;
            seen[Y * W + X] = 1;
            queue[n++] = Y * W + X;
          }
        }
      }
      if (sum / n >= min) {
        areas.push({pixels: queue.slice(0, n), x0: x0, y0: y0, x1: x1 + 1, y1: y1 + 1, mean: sum / n});
      }
    }
    return areas;
  }

  function matchAreaSuns(areas, mask, cells, terrain, suns, W, H, margin, shadows) {
    var w = terrain.width, h = terrain.height, deg = Math.PI / 180;
    var shade = new Uint8Array(w * h), areaId = new Int32Array(W * H).fill(-1);
    var left = areas.length, boxSize = 0, seen, queue, stamp = 0;
    areas.forEach(function(a, id) {
      a.explained = false;
      for (var k = 0; k < a.pixels.length; k++) areaId[a.pixels[k]] = id;
      if (a.mean >= STRONG_SIGNATURE_LLR) {
        boxSize = Math.max(boxSize, (Math.min(W, a.x1 + margin) - Math.max(0, a.x0 - margin)) *
          (Math.min(H, a.y1 + margin) - Math.max(0, a.y0 - margin)));
      }
    });
    if (areas.length === 0) return;
    if (boxSize > 0) {
      seen = new Uint32Array(boxSize);
      queue = new Int32Array(boxSize);
    }
    var used = new Uint8Array(w * h), list = [];
    areas.forEach(function(a) {
      var x, y, c;
      for (y = Math.max(0, a.y0 - margin); y < Math.min(H, a.y1 + margin); y++) {
        for (x = Math.max(0, a.x0 - margin); x < Math.min(W, a.x1 + margin); x++) {
          c = cells[y * W + x];
          if (!used[c]) list.push(c);
          used[c] = 1;
        }
      }
    });
    used = Int32Array.from(list);
    list = null;
    function countBoxShadow(a, id) {
      var n = 0, dark = 0, x, y, i;
      for (y = Math.max(0, a.y0 - margin); y < Math.min(H, a.y1 + margin); y++) {
        for (x = Math.max(0, a.x0 - margin); x < Math.min(W, a.x1 + margin); x++) {
          i = y * W + x;
          if (!shade[cells[i]]) continue;
          n++;
          if (mask[i] || areaId[i] === id) dark++;
        }
      }
      return [n, dark];
    }
    function countConnectedShadow(a, id) {
      var x0 = Math.max(0, a.x0 - margin), y0 = Math.max(0, a.y0 - margin);
      var x1 = Math.min(W, a.x1 + margin), y1 = Math.min(H, a.y1 + margin), bw = x1 - x0;
      var n = 0, dark = 0, q = 0, k, i, j, r, x, y, X, Y, dx, dy;
      stamp++;
      for (k = 0; k < a.pixels.length; k++) {
        i = a.pixels[k];
        x = i % W;
        seen[((i - x) / W - y0) * bw + x - x0] = stamp;
        queue[q++] = i;
      }
      for (k = 0; k < q; k++) {
        i = queue[k];
        x = i % W;
        y = (i - x) / W;
        if (shade[cells[i]]) {
          n++;
          if (mask[i] || areaId[i] === id) dark++;
        }
        for (dy = -1; dy <= 1; dy++) {
          for (dx = -1; dx <= 1; dx++) {
            X = x + dx;
            Y = y + dy;
            if (X < x0 || Y < y0 || X >= x1 || Y >= y1) continue;
            j = Y * W + X;
            r = (Y - y0) * bw + X - x0;
            if (seen[r] === stamp || !shade[cells[j]] && areaId[j] !== id) continue;
            seen[r] = stamp;
            queue[q++] = j;
          }
        }
      }
      return [n, dark];
    }
    suns.forEach(function(s) {
      var da, drop, az, alt, S, j, c;
      for (da = -PLAUSIBLE_AZIMUTH; da <= PLAUSIBLE_AZIMUTH; da += PLAUSIBLE_STEP) {
        for (drop = 0; drop <= PLAUSIBLE_DROP && left > 0; drop += PLAUSIBLE_STEP / 2) {
          az = s.azimuth + da * deg;
          alt = Math.max(MIN_ALTITUDE * deg, s.altitude - drop * deg);
          S = shadows.get(az, alt, used);
          for (j = 0; j < used.length; j++) {
            c = used[j];
            shade[c] = S[c];
          }
          areas.forEach(function(a, id) {
            var inside = 0, counts, k;
            if (a.explained) return;
            for (k = 0; k < a.pixels.length; k++) inside += shade[cells[a.pixels[k]]];
            if (inside / a.pixels.length < AREA_SUN_MATCH) return;
            counts = a.mean >= STRONG_SIGNATURE_LLR ? countConnectedShadow(a, id) : countBoxShadow(a, id);
            if (counts[0] > 0 && counts[1] / counts[0] >= AREA_SUN_MATCH) {
              a.explained = true;
              left--;
            }
          });
        }
      }
    });
  }

  function getShadowCache(terrain, region) {
    var w = terrain.width, h = terrain.height, nrm = getNormals(terrain.Z, w, h, terrain.cellWidth, terrain.cellHeight);
    var kept = {};
    return {get: function(az, alt, cells) {
      var key = az + ',' + alt, out = kept[key], P, vx, vy, vz, j, c, n;
      if (out) return out;
      P = castTerrainShadow(terrain.Z, w, h, terrain.cellWidth, terrain.cellHeight, {azimuth: az, altitude: alt}, region);
      vx = Math.sin(az) * Math.cos(alt);
      vy = Math.cos(az) * Math.cos(alt);
      vz = Math.sin(alt);
      n = cells ? cells.length : P.length;
      for (j = 0; j < n; j++) {
        c = cells ? cells[j] : j;
        P[c] = P[c] || nrm.x[c] * vx + nrm.y[c] * vy + nrm.z[c] * vz <= 0 ? 1 : 0;
      }
      if (!cells) kept[key] = P;
      return P;
    }};
  }

  function getPlausibleShadows(terrain, region, suns, shadows) {
    var deg = Math.PI / 180, out = new Uint8Array(terrain.width * terrain.height);
    shadows = shadows || getShadowCache(terrain, region);
    suns.forEach(function(s) {
      var alt = Math.max(MIN_ALTITUDE * deg, s.altitude - PLAUSIBLE_DROP * deg), da, P, i;
      for (da = -PLAUSIBLE_AZIMUTH; da <= PLAUSIBLE_AZIMUTH; da += PLAUSIBLE_STEP) {
        P = shadows.get(s.azimuth + da * deg, alt);
        for (i = 0; i < out.length; i++) if (P[i]) out[i] = 1;
      }
    });
    return out;
  }

  function getSignatureFeatures(image, sets) {
    var src = image.samples, bands = image.bands, decode = getDecodeTable();
    var mean = [0, 0, 0], sq = [0, 0, 0], sd = [0, 0, 0], f = new Float32Array(3), n = 0, k, v;
    function write(i, out, o) {
      var j = i * bands, r = decode[src[j]] + SIGNATURE_EPSILON;
      var g = decode[src[j + 1]] + SIGNATURE_EPSILON, b = decode[src[j + 2]] + SIGNATURE_EPSILON;
      out[o] = Math.log(0.2126 * r + 0.7152 * g + 0.0722 * b);
      out[o + 1] = Math.log(b / r);
      out[o + 2] = Math.log(g / r);
    }
    sets.forEach(function(idx) {
      for (var i = 0; i < idx.length; i++) {
        write(idx[i], f, 0);
        for (k = 0; k < 3; k++) {
          v = f[k];
          mean[k] += v;
          sq[k] += v * v;
        }
      }
      n += idx.length;
    });
    for (k = 0; k < 3; k++) {
      mean[k] /= n;
      sd[k] = Math.sqrt(Math.max(1e-12, sq[k] / n - mean[k] * mean[k]));
    }
    return function(i, out, row) {
      var o = row * 3;
      write(i, out, o);
      for (var k = 0; k < 3; k++) out[o + k] = (out[o + k] - mean[k]) / sd[k];
    };
  }

  function fitSignature(features, idx, K) {
    var ids = getMixtureSample(idx), X = new Float32Array(ids.length * 3);
    for (var j = 0; j < ids.length; j++) features(ids[j], X, j);
    return fitGaussianMixture(X, 3, getRowIds(X), K);
  }

  function getMixtureSample(idx) {
    var n = Math.min(idx.length, SIGNATURE_SAMPLES), step = idx.length / n, out = new Int32Array(n);
    for (var j = 0; j < n; j++) out[j] = idx[Math.floor(j * step)];
    return out;
  }

  function fitGaussianMixture(X, d, idx, K) {
    var S = getMixtureSample(idx), n = S.length, seed = 1;
    var centers = [], asg = new Int32Array(n), dist = new Float64Array(n);
    var j, c, k, a, b, i, best, bestD, v, total, r, sums, counts, out = [];
    function rand() {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    }
    function dist2(i, m) {
      for (var k = 0, s = 0, t; k < d; k++) {
        t = X[i * d + k] - m[k];
        s += t * t;
      }
      return s;
    }
    centers.push(Array.from(X.subarray(S[0] * d, S[0] * d + d)));
    dist.fill(Infinity);
    while (centers.length < Math.min(K, n)) {
      for (j = 0, total = 0; j < n; j++) {
        dist[j] = Math.min(dist[j], dist2(S[j], centers[centers.length - 1]));
        total += dist[j];
      }
      for (j = 0, r = rand() * total; j < n - 1 && r > dist[j]; j++) r -= dist[j];
      centers.push(Array.from(X.subarray(S[j] * d, S[j] * d + d)));
    }
    K = centers.length;
    for (i = 0; i < KMEANS_ROUNDS; i++) {
      sums = new Float64Array(K * d);
      counts = new Float64Array(K);
      for (j = 0; j < n; j++) {
        for (c = 0, best = 0, bestD = Infinity; c < K; c++) {
          v = dist2(S[j], centers[c]);
          if (v < bestD) {
            bestD = v;
            best = c;
          }
        }
        asg[j] = best;
        counts[best]++;
        for (k = 0; k < d; k++) sums[best * d + k] += X[S[j] * d + k];
      }
      for (c = 0; c < K; c++) {
        if (counts[c] > 0) for (k = 0; k < d; k++) centers[c][k] = sums[c * d + k] / counts[c];
      }
    }
    for (c = 0; c < K; c++) {
      var cov = new Float64Array(d * d), m = centers[c], L, logdet, cnt = 0, s;
      for (j = 0; j < n; j++) {
        if (asg[j] != c) continue;
        cnt++;
        for (a = 0; a < d; a++) {
          for (b = 0; b <= a; b++) cov[a * d + b] += (X[S[j] * d + a] - m[a]) * (X[S[j] * d + b] - m[b]);
        }
      }
      if (cnt < 2 * d + 2) continue;
      L = new Float64Array(d * d);
      for (a = 0, logdet = 0; a < d; a++) {
        for (b = 0; b <= a; b++) {
          s = cov[a * d + b] / cnt + (a == b ? MIXTURE_VARIANCE : 0);
          for (k = 0; k < b; k++) s -= L[a * d + k] * L[b * d + k];
          L[a * d + b] = a == b ? Math.sqrt(s) : s / L[b * d + b];
        }
        logdet += 2 * Math.log(L[a * d + a]);
      }
      out.push({mean: m, chol: L, c: Math.log(cnt / n) - 0.5 * (d * Math.log(2 * Math.PI) + logdet)});
    }
    return out;
  }

  function getMixtureScorer(mixture, d) {
    var lp = new Float64Array(mixture.length), z = new Float64Array(d);
    return function(X, i) {
      var max = -Infinity, sum = 0, g, a, k, s, q, m;
      for (m = 0; m < mixture.length; m++) {
        g = mixture[m];
        for (a = 0, q = 0; a < d; a++) {
          s = X[i * d + a] - g.mean[a];
          for (k = 0; k < a; k++) s -= g.chol[a * d + k] * z[k];
          z[a] = s / g.chol[a * d + a];
          q += z[a] * z[a];
        }
        lp[m] = g.c - 0.5 * q;
        if (lp[m] > max) max = lp[m];
      }
      for (m = 0; m < mixture.length; m++) sum += Math.exp(lp[m] - max);
      return max + Math.log(sum);
    };
  }

  function addDemShadows(mask, predicted, valid, W, H) {
    var N = W * H, outside = new Uint8Array(N), maxD = 64, i, d, depth, n, m;
    for (i = 0; i < N; i++) outside[i] = predicted[i] ? 0 : 1;
    depth = chamferDistance(outside, W, H);
    n = new Float64Array(maxD + 2);
    m = new Float64Array(maxD + 2);
    for (i = 0; i < N; i++) {
      if (!predicted[i] || !valid[i]) continue;
      d = Math.min(maxD, Math.floor(depth[i] / 3));
      n[d]++;
      if (mask.hard[i]) m[d]++;
    }
    for (d = maxD - 1; d >= 0; d--) {
      n[d] += n[d + 1];
      m[d] += m[d + 1];
    }
    for (d = 1; d < maxD && n[d + 1] >= MIN_DEM_EDGE_PIXELS; d++) {
      if ((m[d] - m[d + 1]) / Math.max(1, n[d] - n[d + 1]) >= DEM_EDGE_AGREEMENT * m[d] / n[d]) break;
    }
    if (!(n[d + 1] >= MIN_DEM_EDGE_PIXELS) || m[d] < n[d] * MIN_DEM_AGREEMENT) return;
    mask.dem = new Uint8Array(N);
    mask.uncertain = new Uint8Array(N);
    for (i = 0; i < N; i++) {
      if (!predicted[i] || !valid[i] || mask.hard[i]) continue;
      if (depth[i] >= d * 3) {
        mask.dem[i] = 1;
        mask.hard[i] = 1;
      } else {
        mask.uncertain[i] = 1;
      }
    }
  }

  function getPixelValues(cellValues, cells, ArrayType) {
    var out = new ArrayType(cells.length);
    for (var i = 0; i < cells.length; i++) out[i] = cellValues[cells[i]];
    return out;
  }

  function getShadowMidpoint(L, valid, predicted) {
    var inside = [], outside = [], i;
    for (i = 0; i < L.length; i += 3) {
      if (!valid[i]) continue;
      if (predicted[i]) inside.push(L[i]); else outside.push(L[i]);
    }
    if (inside.length === 0 || outside.length === 0) return 0;
    return (getMedian(inside) + getMedian(outside)) / 2;
  }

  function thresholdPixels(L, valid, T) {
    var out = new Float32Array(L.length);
    for (var i = 0; i < L.length; i++) out[i] = valid[i] && L[i] < T ? 1 : 0;
    return out;
  }

  function lowerSunAltitude(Z, darkness, w, h, cellW, cellH, region, sun) {
    var level = getFitLevel(Z, darkness, w, h, cellW, cellH, region, FIT_CELLS, MAX_FIT_CELL);
    var deg = Math.PI / 180, D = level.B;
    var best = sun.altitude / deg, prev = null, alt, P, i, n, sum;
    for (alt = best; alt >= MIN_ALTITUDE; alt -= 1) {
      P = castTerrainShadow(level.Z, level.w, level.h, level.cellW, level.cellH,
        {azimuth: sun.azimuth, altitude: alt * deg}, level.region);
      if (prev) {
        for (i = 0, n = 0, sum = 0; i < P.length; i++) {
          if (P[i] && !prev[i] && D[i] === D[i]) {
            n++;
            sum += D[i];
          }
        }
        if (n > 0 && sum / n < 0.5) break;
        best = alt;
      }
      prev = P;
    }
    return {azimuth: sun.azimuth, altitude: best * deg};
  }

  function getLuma(samples, bands, n) {
    var L = new Float32Array(n), i, j;
    for (i = 0, j = 0; i < n; i++, j += bands) {
      L[i] = 0.299 * samples[j] + 0.587 * samples[j + 1] + 0.114 * samples[j + 2];
    }
    return L;
  }

  function getShadowMask(L, nir, valid, predicted, W, H, pixelSize, band, fitted, balanced) {
    var N = W * H, i;
    var px = getDarkPixels(L, nir, valid, predicted, fitted || predicted, W, H, pixelSize, band, balanced);
    var inc = px.near, T = px.threshold, dark = px.dark, darkBoth = px.darkBoth;
    var r = Math.round(MAJORITY_RADIUS / pixelSize);
    var maj = r > 0 ? boxMean(dark, W, H, r) : dark;
    var majBoth = darkBoth == dark ? maj : r > 0 ? boxMean(darkBoth, W, H, r) : darkBoth;
    var hard = new Uint8Array(N);
    var regionR = toPixels(REGION_RADIUS, pixelSize);
    var regionShare = REGION_SHARE * Math.min(1, (2 * REGION_RADIUS / pixelSize + 1) / (2 * regionR + 1));
    var share, region, dist, grow, count = 0, inDem = fitted || predicted;
    region = new Uint8Array(N);
    for (i = 0; i < N; i++) majBoth[i] = majBoth[i] > 0.5 ? 1 : 0;
    share = boxMean(majBoth, W, H, regionR);
    for (i = 0; i < N; i++) region[i] = share[i] > regionShare ? 1 : 0;
    share = darkBoth = null;
    dist = chamferDistance(region, W, H);
    grow = Math.max(0, Math.ceil(regionR * (2 * regionShare - 1))) + 1;
    for (i = 0; i < N; i++) hard[i] = maj[i] > 0.5 && (dist[i] <= grow * 3 || inDem[i] && majBoth[i]) ? 1 : 0;
    dist = maj = majBoth = null;
    removeUnmatchedAreas(hard, predicted, W, H, SMALL_AREA / (pixelSize * pixelSize));
    for (i = 0; i < N; i++) count += hard[i];
    return {hard: hard, near: inc, threshold: T, count: count, posterior: px.posterior};
  }

  function getDarkPixels(L, nir, valid, predicted, fitted, W, H, pixelSize, band, balanced) {
    var N = W * H, bandPx = toPixels(band, pixelSize), i;
    var near = maskMean(predicted, W, H, bandPx);
    var inc = new Uint8Array(N), zone = new Int8Array(N).fill(-1);
    for (i = 0; i < N; i++) {
      inc[i] = valid[i] && near[i] > 0.01 ? 1 : 0;
      if (inc[i]) zone[i] = fitted[i] ? 0 : predicted[i] ? 1 : 2;
    }
    var llr = getDarkLikelihoods(L, valid, fitted, near, W, H, pixelSize, bandPx);
    near = null;
    var share = [0.5, 0.5, 0.5], odds = [], sum, z, k, j, f, post, dark = new Float32Array(N);
    for (z = 0; z < 3; z++) odds.push([]);
    for (i = 0; i < N; i++) if (zone[i] >= 0) odds[zone[i]].push(Math.exp(-llr[i]));
    odds = odds.map(function(arr) { return Float64Array.from(arr); });
    for (k = 0; k < DARK_ROUNDS; k++) {
      for (z = 0; z < 3; z++) {
        f = (1 - share[z]) / share[z];
        for (j = 0, sum = 0; j < odds[z].length; j++) sum += 1 / (1 + odds[z][j] * f);
        share[z] = odds[z].length > 0 ? Math.max(MIN_DARK_SHARE, Math.min(1 - MIN_DARK_SHARE, sum / odds[z].length)) : 0.5;
      }
    }
    var T = getAgreementThreshold(L, predicted, inc, balanced);
    var posterior = new Float32Array(N).fill(NaN);
    for (i = 0; i < N; i++) {
      z = zone[i];
      if (z < 0) continue;
      post = llr[i] + logit(share[z]);
      dark[i] = post > 0 && L[i] < T ? 1 : 0;
      posterior[i] = 1 / (1 + Math.exp(-post));
    }
    return {near: inc, threshold: T, dark: dark, posterior: posterior,
      darkBoth: nir ? getNirDark(dark, nir, predicted) : dark};
  }

  function logit(p) {
    return Math.log(p / (1 - p));
  }

  function getDarkLikelihoods(L, valid, fitted, near, W, H, pixelSize, bandPx) {
    var N = W * H, B = DARK_BINS, scale = B / Math.log(256);
    var T = Math.max(toPixels(DARK_TILE, pixelSize), Math.ceil(Math.sqrt(N / MAX_DARK_TILES)));
    var tw = Math.ceil(W / T), th = Math.ceil(H / T), nt = tw * th;
    var core = maskMean(fitted, W, H, 1);
    var wide = boxMean(near, W, H, bandPx);
    var hist = [new Float64Array(nt * B), new Float64Array(nt * B)];
    var all = [new Float64Array(B), new Float64Array(B)];
    var table = new Float32Array(nt * B), bin = new Uint8Array(N);
    var out = new Float32Array(N), i, g, t, b, tx, ty, k, sx, sy, n, p, q;
    for (i = 0; i < N; i++) {
      bin[i] = Math.min(B - 1, Math.floor(Math.log(L[i] + 1) * scale));
      if (!valid[i]) continue;
      if (core[i] > 0.999) g = 0;
      else if (near[i] <= 0.01 && wide[i] > 0.01) g = 1;
      else continue;
      t = Math.floor(Math.floor(i / W) / T) * tw + Math.floor((i % W) / T);
      hist[g][t * B + bin[i]]++;
      all[g][bin[i]]++;
    }
    core = wide = null;
    var dens = [new Float64Array(B), new Float64Array(B)], pooled = new Float64Array(B), tot;
    for (g = 0; g < 2; g++) {
      for (b = 0, tot = 0; b < B; b++) tot += all[g][b];
      for (b = 0; b < B; b++) all[g][b] = tot > 0 ? all[g][b] / tot : 1 / B;
    }
    for (ty = 0; ty < th; ty++) {
      for (tx = 0; tx < tw; tx++) {
        for (g = 0; g < 2; g++) {
          pooled.fill(0);
          for (sy = Math.max(0, ty - 1); sy <= Math.min(th - 1, ty + 1); sy++) {
            for (sx = Math.max(0, tx - 1); sx <= Math.min(tw - 1, tx + 1); sx++) {
              for (b = 0; b < B; b++) pooled[b] += hist[g][(sy * tw + sx) * B + b];
            }
          }
          for (b = 0, n = 0; b < B; b++) n += pooled[b];
          for (b = 0; b < B; b++) {
            for (k = -2, p = 0, q = 0; k <= 2; k++) {
              if (b + k < 0 || b + k >= B) continue;
              p += (3 - Math.abs(k)) * (pooled[b + k] + DARK_PRIOR * all[g][b + k]);
              q += 3 - Math.abs(k);
            }
            dens[g][b] = p / q / (n + DARK_PRIOR) + 1e-9;
          }
        }
        for (b = 0; b < B; b++) table[(ty * tw + tx) * B + b] = Math.log(dens[0][b] / dens[1][b]);
      }
    }
    for (i = 0; i < N; i++) {
      if (!(near[i] > 0.01) || !valid[i]) continue;
      out[i] = interpolateCells(table, tw, th, T, i % W, Math.floor(i / W), B, bin[i]);
    }
    return out;
  }

  function getNirDark(dark, nir, predicted) {
    var sample = [], all = [], out = new Float32Array(dark.length), T, i;
    for (i = 0; i < dark.length; i += 7) {
      if (nir[i] !== nir[i]) continue;
      all.push(nir[i]);
      if (dark[i] && predicted[i]) sample.push(nir[i]);
    }
    if (sample.length === 0) return dark;
    T = Math.min(getMedian(sample) * NIR_FACTOR, getMedian(all) * MAX_NIR_SHARE);
    for (i = 0; i < dark.length; i++) out[i] = dark[i] && nir[i] < T ? 1 : 0;
    return out;
  }

  function getAgreementThreshold(L, predicted, include, balanced) {
    var hIn = new Float64Array(256), hOut = new Float64Array(256), nIn = 0, nOut = 0;
    var counted, i, v;
    for (i = 0; i < L.length; i++) {
      if (!include[i]) continue;
      v = Math.min(255, Math.round(L[i]));
      if (predicted[i]) {
        hIn[v]++;
        nIn++;
      } else {
        hOut[v]++;
        nOut++;
      }
    }
    function threshold(wIn, wOut) {
      var best = Infinity, t = 0, missIn = nIn, falseOut = 0, dark = 0, err;
      for (v = 0; v < 256; v++) {
        missIn -= hIn[v];
        falseOut += hOut[v];
        err = missIn * wIn + falseOut * wOut;
        if (err < best) {
          best = err;
          t = v;
          dark = falseOut;
        }
      }
      return {t: t + 0.5, darkLit: nOut > 0 ? dark / nOut : 0};
    }
    counted = balanced ? null : threshold(1, 1);
    if (counted && counted.darkLit <= MAX_DARK_LIT) return counted.t;
    return threshold(1 / Math.max(1, nIn), 1 / Math.max(1, nOut)).t;
  }

  function removeUnmatchedAreas(mask, predicted, W, H, smallSize) {
    var N = W * H, seen = new Uint8Array(N), queue = new Int32Array(N);
    var i, j, x, head, tail, overlap, k;
    for (i = 0; i < N; i++) {
      if (!mask[i] || seen[i]) continue;
      head = tail = overlap = 0;
      seen[i] = 1;
      queue[tail++] = i;
      while (head < tail) {
        j = queue[head++];
        x = j % W;
        if (predicted[j]) overlap++;
        if (x > 0 && mask[j - 1] && !seen[j - 1]) { seen[j - 1] = 1; queue[tail++] = j - 1; }
        if (x < W - 1 && mask[j + 1] && !seen[j + 1]) { seen[j + 1] = 1; queue[tail++] = j + 1; }
        if (j >= W && mask[j - W] && !seen[j - W]) { seen[j - W] = 1; queue[tail++] = j - W; }
        if (j < N - W && mask[j + W] && !seen[j + W]) { seen[j + W] = 1; queue[tail++] = j + W; }
      }
      if (overlap / tail < (tail < smallSize ? MIN_SMALL_OVERLAP : MIN_OVERLAP)) {
        for (k = 0; k < tail; k++) mask[queue[k]] = 0;
      }
    }
  }

  function chamferDistance(target, w, h) {
    var d = new Int32Array(w * h), INF = 1e9, x, y, i, v;
    for (i = 0; i < d.length; i++) d[i] = target[i] ? 0 : INF;
    for (y = 0; y < h; y++) {
      for (x = 0; x < w; x++) {
        i = y * w + x;
        v = d[i];
        if (x > 0) v = Math.min(v, d[i - 1] + 3);
        if (y > 0) {
          v = Math.min(v, d[i - w] + 3);
          if (x > 0) v = Math.min(v, d[i - w - 1] + 4);
          if (x < w - 1) v = Math.min(v, d[i - w + 1] + 4);
        }
        d[i] = v;
      }
    }
    for (y = h - 1; y >= 0; y--) {
      for (x = w - 1; x >= 0; x--) {
        i = y * w + x;
        v = d[i];
        if (x < w - 1) v = Math.min(v, d[i + 1] + 3);
        if (y < h - 1) {
          v = Math.min(v, d[i + w] + 3);
          if (x < w - 1) v = Math.min(v, d[i + w + 1] + 4);
          if (x > 0) v = Math.min(v, d[i + w - 1] + 4);
        }
        d[i] = v;
      }
    }
    return d;
  }

  function kMeans(samples, K) {
    if (samples.length === 0) return [];
    var dims = samples[0].length;
    var sorted = samples.slice().sort(function(a, b) { return a[2] - b[2]; });
    var centers = [sorted[sorted.length >> 1].slice()], sums, counts, iter, i, c, k;
    var dist = new Float64Array(samples.length).fill(Infinity), far, d;
    while (centers.length < K) {
      far = 0;
      for (i = 0; i < samples.length; i++) {
        d = sqDist(samples[i], centers[centers.length - 1]);
        if (d < dist[i]) dist[i] = d;
        if (dist[i] > dist[far]) far = i;
      }
      if (dist[far] === 0) break;
      centers.push(samples[far].slice());
    }
    K = centers.length;
    for (iter = 0; iter < 15; iter++) {
      sums = centers.map(function() { return new Float64Array(dims); });
      counts = new Uint32Array(K);
      for (i = 0; i < samples.length; i++) {
        c = nearestCenter(centers, samples[i]);
        counts[c]++;
        for (k = 0; k < dims; k++) sums[c][k] += samples[i][k];
      }
      for (c = 0; c < K; c++) {
        if (counts[c] === 0) continue;
        for (k = 0; k < dims; k++) centers[c][k] = sums[c][k] / counts[c];
      }
    }
    return centers;
  }

  function sqDist(a, b) {
    for (var k = 0, d = 0, e; k < a.length; k++) {
      e = a[k] - b[k];
      d += e * e;
    }
    return d;
  }

  function nearestCenter(centers, f) {
    var best = 0, bestD = Infinity, c, d;
    for (c = 0; c < centers.length; c++) {
      d = sqDist(f, centers[c]);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }

  function boxMean(src, w, h, r, out) {
    var row = new Float32Array(w), x, y, s, o;
    out = out || new Float32Array(w * h);
    for (y = 0; y < h; y++) {
      o = y * w;
      s = 0;
      for (x = 0; x <= r && x < w; x++) s += src[o + x];
      for (x = 0; x < w; x++) {
        row[x] = s / (Math.min(x + r, w - 1) - Math.max(x - r, 0) + 1);
        if (x + r + 1 < w) s += src[o + x + r + 1];
        if (x - r >= 0) s -= src[o + x - r];
      }
      out.set(row, o);
    }
    var col = new Float64Array(w), rows = Math.min(r + 1, h), ring = new Float32Array(rows * w);
    var n, a, b, v;
    for (y = 0; y <= r && y < h; y++) {
      for (x = 0, o = y * w; x < w; x++) col[x] += out[o + x];
    }
    for (y = 0; y < h; y++) {
      n = Math.min(y + r, h - 1) - Math.max(y - r, 0) + 1;
      o = y * w;
      a = y + r + 1 < h ? (y + r + 1) * w : -1;
      b = y - r >= 0 ? (y - r) % rows * w : -1;
      ring.set(out.subarray(o, o + w), y % rows * w);
      for (x = 0; x < w; x++) {
        v = col[x] / n;
        if (a >= 0) col[x] += out[a + x];
        if (b >= 0) col[x] -= ring[b + x];
        out[o + x] = v;
      }
    }
    return out;
  }

  function boxMeanValid(src, w, h, r) {
    var vals = new Float32Array(src.length), wts = new Float32Array(src.length), out, wsum, i;
    for (i = 0; i < src.length; i++) {
      if (src[i] === src[i]) {
        vals[i] = src[i];
        wts[i] = 1;
      }
    }
    out = boxMean(vals, w, h, r, vals);
    wsum = boxMean(wts, w, h, r, wts);
    for (i = 0; i < src.length; i++) out[i] = src[i] === src[i] ? out[i] / wsum[i] : NaN;
    return out;
  }

  function getMedian(arr) {
    var sorted = Float64Array.from(arr).sort();
    return sorted[Math.floor(sorted.length / 2)];
  }


  serveWorkerTasks(function(task, report) {
    if (task.helper) {
      serveDeshadowHelper(task.port);
      return true;
    }
    if (task.helpers && task.helpers.length > 0) {
      return deshadowImageWithHelpers(task.image, task.terrain, task.nir, task.pixelSize, task.demPixelSize,
        task.path, report, task.options, task.helpers);
    }
    return deshadowImage(task.image, task.terrain, task.nir, task.pixelSize, task.demPixelSize, task.path, report,
      task.options);
  });

})();
