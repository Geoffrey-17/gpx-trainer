/* ==========================================================================
   geo.js — GPX : lecture, simplification, distances, pente, interpolation
   ========================================================================== */
(function () {
  'use strict';
  var App = window.App;

  var R = 6371008.8;

  function haversine(a, b) {
    var φ1 = a.lat * Math.PI / 180, φ2 = b.lat * Math.PI / 180;
    var dφ = φ2 - φ1, dλ = (b.lon - a.lon) * Math.PI / 180;
    var s = Math.sin(dφ / 2) * Math.sin(dφ / 2) +
      Math.cos(φ1) * Math.cos(φ2) * Math.sin(dλ / 2) * Math.sin(dλ / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
  }

  function bearing(a, b) {
    var φ1 = a.lat * Math.PI / 180, φ2 = b.lat * Math.PI / 180;
    var dλ = (b.lon - a.lon) * Math.PI / 180;
    var y = Math.sin(dλ) * Math.cos(φ2);
    var x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(dλ);
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }

  /* RDP adapté : tient compte du dénivelé pour ne pas écraser les montées */
  function simplify(pts, tol) {
    var n = pts.length;
    if (n < 3) return pts.slice();
    var lat0 = pts[0].lat * Math.PI / 180;
    var kx = Math.cos(lat0) * 111320, ky = 110540;
    var xs = new Float64Array(n), ys = new Float64Array(n);
    for (var i = 0; i < n; i++) { xs[i] = pts[i].lon * kx; ys[i] = pts[i].lat * ky; }
    var keep = new Uint8Array(n); keep[0] = 1; keep[n - 1] = 1;
    var stack = [[0, n - 1]];
    var tol2 = tol * tol;
    while (stack.length) {
      var seg = stack.pop(), a = seg[0], b = seg[1];
      if (b - a < 2) continue;
      var ax = xs[a], ay = ys[a], bx = xs[b], by = ys[b];
      var dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
      var ea = pts[a].ele, eb = pts[b].ele;
      var hasE = ea !== null && eb !== null;
      var best = -1, bi = -1;
      for (var j = a + 1; j < b; j++) {
        var px = xs[j], py = ys[j], d2;
        if (len2 === 0) {
          var ex = px - ax, ey = py - ay; d2 = ex * ex + ey * ey;
        } else {
          var t = ((px - ax) * dx + (py - ay) * dy) / len2;
          if (t < 0) t = 0; else if (t > 1) t = 1;
          var qx = px - (ax + t * dx), qy = py - (ay + t * dy);
          d2 = qx * qx + qy * qy;
        }
        if (hasE && pts[j].ele !== null) {
          var et = (ea + (eb - ea) * (len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2));
          var de = (pts[j].ele - et) * 3.2;
          if (de * de > d2) d2 = de * de;
        }
        if (d2 > best) { best = d2; bi = j; }
      }
      if (best > tol2 && bi > 0) {
        keep[bi] = 1;
        stack.push([a, bi], [bi, b]);
      }
    }
    var out = [];
    for (var k = 0; k < n; k++) if (keep[k]) out.push(pts[k]);
    return out;
  }

  function smoothEle(pts) {
    var n = pts.length;
    if (n < 3) return;
    var src = pts.map(function (p) { return p.ele; });
    for (var i = 0; i < n; i++) {
      if (src[i] === null) continue;
      var sum = 0, cnt = 0;
      for (var j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) {
        if (src[j] !== null) { sum += src[j]; cnt++; }
      }
      pts[i].ele = Math.round((sum / cnt) * 10) / 10;
    }
  }

  function computeCum(pts) {
    var cum = new Float64Array(pts.length);
    cum[0] = 0;
    for (var i = 1; i < pts.length; i++) cum[i] = cum[i - 1] + haversine(pts[i - 1], pts[i]);
    return cum;
  }

  function computeGrade(route) {
    var pts = route.pts, cum = route.cum, n = pts.length;
    var g = new Float32Array(n);
    if (!route.hasEle) { route.grade = g; return; }
    var win = 40;
    for (var i = 0; i < n; i++) {
      var a = i, b = i;
      while (a > 0 && cum[i] - cum[a] < win) a--;
      while (b < n - 1 && cum[b] - cum[i] < win) b++;
      var dd = cum[b] - cum[a];
      var ea = pts[a].ele, eb = pts[b].ele;
      g[i] = (dd >= 8 && ea !== null && eb !== null)
        ? Math.max(-30, Math.min(30, ((eb - ea) / dd) * 100)) : 0;
    }
    route.grade = g;
  }

  function finalize(pts, name) {
    var hasEle = 0, minE = Infinity, maxE = -Infinity;
    for (var i = 0; i < pts.length; i++) {
      if (pts[i].ele !== null && isFinite(pts[i].ele)) { hasEle++; if (pts[i].ele < minE) minE = pts[i].ele; if (pts[i].ele > maxE) maxE = pts[i].ele; }
    }
    var frac = pts.length ? hasEle / pts.length : 0;
    var route = {
      name: name || 'Trace',
      pts: pts,
      hasEle: frac > 0.5 && (maxE - minE) > 2,
      minEle: frac > 0.5 ? minE : null,
      maxEle: frac > 0.5 ? maxE : null,
      cum: null, total: 0, gain: 0, loss: 0, grade: null
    };
    if (route.hasEle) smoothEle(pts);
    route.cum = computeCum(pts);
    route.total = route.cum[pts.length - 1] || 0;
    var gain = 0, loss = 0;
    if (route.hasEle) {
      for (var j = 1; j < pts.length; j++) {
        var d = pts[j].ele - pts[j - 1].ele;
        if (d > 0.4) gain += d; else if (d < -0.4) loss -= d;
      }
    }
    route.gain = Math.round(gain);
    route.loss = Math.round(loss);
    computeGrade(route);
    return route;
  }

  function collect(doc, tag) {
    var out = [];
    try { out = Array.prototype.slice.call(doc.getElementsByTagNameNS('*', tag)); } catch (e) { out = []; }
    if (!out.length) out = Array.prototype.slice.call(doc.getElementsByTagName(tag));
    return out;
  }
  function childByLocal(el, tag) {
    if (!el) return null;
    try {
      var a = el.getElementsByTagNameNS('*', tag);
      if (a && a.length) return a[0];
    } catch (e) { }
    var b = el.getElementsByTagName(tag);
    return b && b.length ? b[0] : null;
  }

  function parseGPX(xml, fallbackName) {
    var doc;
    try { doc = new DOMParser().parseFromString(xml, 'application/xml'); }
    catch (e) { throw new Error('Fichier GPX illisible'); }
    if (!doc || doc.getElementsByTagName('parsererror').length) throw new Error('Fichier GPX invalide (XML)');

    var nodes = collect(doc, 'trkpt');
    if (!nodes.length) nodes = collect(doc, 'rtept');
    if (!nodes.length) throw new Error('Aucun point de trace dans ce fichier');

    var nameEl = childByLocal(collect(doc, 'trk')[0], 'name') ||
      childByLocal(collect(doc, 'metadata')[0], 'name') ||
      childByLocal(collect(doc, 'rte')[0], 'name');
    var name = (nameEl && nameEl.textContent || '').trim() || fallbackName || 'Trace importée';

    var pts = [], prev = null;
    for (var i = 0; i < nodes.length; i++) {
      var nd = nodes[i];
      var lat = parseFloat(nd.getAttribute('lat'));
      var lon = parseFloat(nd.getAttribute('lon'));
      if (!isFinite(lat) || !isFinite(lon)) continue;
      var ele = null;
      var eEl = childByLocal(nd, 'ele');
      if (eEl) {
        var v = parseFloat(eEl.textContent);
        if (isFinite(v) && v > -500 && v < 9000) ele = v;
      }
      var p = { lat: lat, lon: lon, ele: ele };
      if (prev && haversine(prev, p) < 1.2) { prev.ele = ele !== null ? ele : prev.ele; continue; }
      pts.push(p); prev = p;
    }
    if (pts.length < 2) throw new Error('Trace trop courte (moins de 2 points)');

    var simplified = simplify(pts, 2.0);
    if (simplified.length > 20000) simplified = simplify(pts, 6);
    if (simplified.length > 20000) simplified = simplify(pts, 12);

    var route = finalize(simplified, name);
    route.sourcePoints = nodes.length;
    return route;
  }

  /* --- point à une distance donnée --- */
  function pointAt(route, d) {
    var cum = route.cum, pts = route.pts, n = pts.length;
    if (!n) return null;
    if (d <= 0) d = 0;
    if (d >= route.total) d = route.total;
    var lo = 0, hi = n - 1;
    while (lo < hi - 1) {
      var mid = (lo + hi) >> 1;
      if (cum[mid] <= d) lo = mid; else hi = mid;
    }
    var seg = cum[hi] - cum[lo];
    var t = seg > 0 ? (d - cum[lo]) / seg : 0;
    var A = pts[lo], B = pts[hi];
    var ele = (A.ele === null || B.ele === null) ? null : A.ele + (B.ele - A.ele) * t;
    var grade = route.grade ? route.grade[lo] + (route.grade[hi] - route.grade[lo]) * t : 0;
    return {
      lat: A.lat + (B.lat - A.lat) * t,
      lon: A.lon + (B.lon - A.lon) * t,
      ele: ele,
      grade: grade || 0,
      bearing: bearing(A, B),
      index: lo
    };
  }

  /* --- profil échantillonné uniformément en distance --- */
  function sampleProfile(route, count) {
    count = count || 220;
    var out = [], n = route.pts.length;
    if (!route.hasEle) {
      for (var i = 0; i < count; i++) out.push({ d: route.total * i / (count - 1), ele: 0 });
      return out;
    }
    for (var k = 0; k < count; k++) {
      var d = route.total * k / (count - 1);
      var p = pointAt(route, d);
      out.push({ d: d, ele: p ? p.ele : 0, grade: p ? p.grade : 0 });
    }
    return out;
  }

  /* Petit profil stocké pour les vignettes (0..1 en distance) */
  function thumbnailProfile(route, count) {
    count = count || 96;
    var arr = [];
    if (!route.hasEle) return null;
    var min = route.minEle, max = route.maxEle;
    var span = Math.max(1, max - min);
    for (var i = 0; i < count; i++) {
      var p = pointAt(route, route.total * i / (count - 1));
      arr.push(Math.round(((p.ele - min) / span) * 1000) / 1000);
    }
    return arr;
  }

  function toTrackJSON(route) {
    return JSON.stringify(route.pts.map(function (p) {
      return [Math.round(p.lat * 1e5) / 1e5, Math.round(p.lon * 1e5) / 1e5, p.ele === null ? null : Math.round(p.ele * 10) / 10];
    }));
  }

  function fromTrackJSON(json, meta) {
    var arr = JSON.parse(json);
    var pts = arr.map(function (a) { return { lat: a[0], lon: a[1], ele: (a[2] === null || a[2] === undefined) ? null : a[2] }; });
    var r = finalize(pts, meta && meta.name);
    r.id = meta && meta.id;
    r.hasEle = meta && typeof meta.has_elevation === 'boolean' ? meta.has_elevation : r.hasEle;
    if (meta) {
      r.distance_m = meta.distance_m; r.elev_gain = meta.elev_gain; r.elev_loss = meta.elev_loss;
      r.minEle = meta.min_ele; r.maxEle = meta.max_ele;
    }
    return r;
  }

  /* --- trace de démonstration (générée localement, rien en base tant que non importée) --- */
  function demoGPX() {
    var N = 1100, lat0 = 45.0560, lon0 = 6.0310;
    var ctrl = [[0, 612], [0.07, 640], [0.18, 742], [0.30, 951], [0.40, 1078], [0.47, 1052], [0.56, 848], [0.66, 642], [0.78, 668], [0.90, 640], [1, 612]];
    function eleAt(t) {
      for (var i = 1; i < ctrl.length; i++) {
        if (t <= ctrl[i][0]) {
          var a = ctrl[i - 1], b = ctrl[i];
          var f = (t - a[0]) / (b[0] - a[0]);
          var s = f * f * (3 - 2 * f);
          return a[1] + (b[1] - a[1]) * s;
        }
      }
      return 612;
    }
    var out = ['<?xml version="1.0" encoding="UTF-8"?>',
      '<gpx version="1.1" creator="GPX Trainer" xmlns="http://www.topografix.com/GPX/1/1">',
      '<trk><name>Démo · Col de la Croix</name><type>cycling</type><trkseg>'];
    for (var i = 0; i < N; i++) {
      var t = i / (N - 1), ang = t * Math.PI * 2;
      var lat = lat0 + Math.sin(ang) * 0.037 + Math.sin(ang * 3.1) * 0.0035;
      var lon = lon0 + Math.cos(ang) * 0.052 + Math.cos(ang * 2.3) * 0.0042;
      var ele = eleAt(t) + Math.sin(t * 47) * 2.2;
      out.push('<trkpt lat="' + lat.toFixed(6) + '" lon="' + lon.toFixed(6) + '"><ele>' + ele.toFixed(1) + '</ele></trkpt>');
    }
    out.push('</trkseg></trk></gpx>');
    return out.join('');
  }

  App.geo = {
    haversine: haversine,
    bearing: bearing,
    parseGPX: parseGPX,
    pointAt: pointAt,
    sampleProfile: sampleProfile,
    thumbnailProfile: thumbnailProfile,
    toTrackJSON: toTrackJSON,
    fromTrackJSON: fromTrackJSON,
    demoGPX: demoGPX,
    finalize: finalize,
    simplify: simplify,
    computeGrade: computeGrade
  };
})();
