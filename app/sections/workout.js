/* ==========================================================================
   workout.js — modèle de séance, import ZWO/ERG, graphique par blocs
   ========================================================================== */
(function () {
  'use strict';
  var App = window.App;
  var W = {};

  W.ZONE_NAMES = ['Récupération', 'Endurance', 'Tempo', 'Seuil', 'VO2 max', 'Anaérobie', 'Neuromusculaire'];
  W.ZONE_COLORS = ['#3d7eff', '#35d6a4', '#f2d13c', '#ff9f2e', '#ff5b3c', '#c46bff', '#ff3d9a'];

  W.norm = function (b) {
    if (!b || typeof b !== 'object') return null;
    var d = Math.round(+b.d || 0);
    if (d <= 0) return null;
    if (b.type === 'ramp') {
      var p0 = +b.p0, p1 = +b.p1;
      if (!isFinite(p0) || !isFinite(p1)) return null;
      return { type: 'ramp', d: d, p0: Math.max(0.2, Math.min(2.2, p0)), p1: Math.max(0.2, Math.min(2.2, p1)), label: b.label || null };
    }
    var p = +b.p;
    if (!isFinite(p)) return null;
    return { type: 'steady', d: d, p: Math.max(0.2, Math.min(2.2, p)), label: b.label || null };
  };

  W.clean = function (blocks) {
    if (!Array.isArray(blocks)) return [];
    return blocks.map(W.norm).filter(Boolean);
  };

  W.total = function (blocks) {
    var t = 0;
    for (var i = 0; i < blocks.length; i++) t += blocks[i].d;
    return t;
  };

  W.avgP = function (blocks) {
    var t = W.total(blocks);
    if (!t) return 0;
    var s = 0;
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      var p = b.type === 'ramp' ? (b.p0 + b.p1) / 2 : b.p;
      s += p * b.d;
    }
    return s / t;
  };

  W.IF = function (blocks) {
    var t = W.total(blocks);
    if (!t) return 0;
    var s = 0;
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      var p = b.type === 'ramp' ? (b.p0 + b.p1) / 2 : b.p;
      s += p * p * b.d;
    }
    return Math.sqrt(s / t);
  };

  W.TSS = function (blocks) {
    var s = 0;
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      var p = b.type === 'ramp' ? (b.p0 + b.p1) / 2 : b.p;
      s += p * p * b.d;
    }
    return s / 36;
  };

  W.peakP = function (blocks) {
    var m = 0;
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      var p = b.type === 'ramp' ? Math.max(b.p0, b.p1) : b.p;
      if (p > m) m = p;
    }
    return m;
  };

  W.pAt = function (b, f) {
    return b.type === 'ramp' ? b.p0 + (b.p1 - b.p0) * f : b.p;
  };

  W.targetAt = function (blocks, t) {
    if (!blocks.length) return null;
    var acc = 0;
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (t < acc + b.d || i === blocks.length - 1) {
        var local = Math.max(0, Math.min(b.d, t - acc));
        var f = b.d > 0 ? local / b.d : 1;
        return {
          i: i, block: b, p: W.pAt(b, f), elapsedInBlock: local,
          remaining: Math.max(0, b.d - local), blockStart: acc,
          next: blocks[i + 1] || null, nextIndex: i + 1
        };
      }
      acc += b.d;
    }
    return null;
  };

  W.zone = function (p) {
    var pc = p * 100;
    if (pc <= 55) return 1; if (pc <= 75) return 2; if (pc <= 90) return 3;
    if (pc <= 105) return 4; if (pc <= 120) return 5; if (pc <= 150) return 6;
    return 7;
  };
  W.zoneColor = function (p) { return W.ZONE_COLORS[W.zone(p) - 1]; };

  W.blockLabel = function (b) {
    if (b.label) return b.label;
    if (b.type === 'ramp') return 'Rampe ' + Math.round(b.p0 * 100) + '→' + Math.round(b.p1 * 100) + '%';
    return Math.round(b.p * 100) + '% FTP';
  };

  /* ------------------------------------------------------------- graphique */
  /**
   * @param blocks blocs
   * @param opts {height, progress (secondes), showGrid}
   */
  W.chart = function (blocks, opts) {
    opts = opts || {};
    var Wd = 1000, H = opts.height || 120;
    var total = W.total(blocks) || 1;
    var maxP = Math.max(1.12, W.peakP(blocks) * 1.1);
    var padT = H * 0.08, padB = 2;
    function y(p) { return H - padB - (Math.max(0, p) / maxP) * (H - padT - padB); }
    var parts = [];

    if (opts.showGrid) {
      var marks = [0.5, 0.75, 1, 1.25, 1.5];
      for (var m = 0; m < marks.length; m++) {
        if (marks[m] > maxP) continue;
        var gy = y(marks[m]);
        parts.push('<line x1="0" y1="' + gy.toFixed(1) + '" x2="' + Wd + '" y2="' + gy.toFixed(1) +
          '" stroke="rgba(255,255,255,' + (marks[m] === 1 ? '.16' : '.06') + ')" stroke-width="1" stroke-dasharray="' + (marks[m] === 1 ? '0' : '4 6') + '"/>');
      }
    }

    var acc = 0;
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      var x = (acc / total) * Wd;
      var w = (b.d / total) * Wd;
      var col = W.zoneColor(b.type === 'ramp' ? (b.p0 + b.p1) / 2 : b.p);
      var x2 = x + Math.max(w - 0.8, 0.8);
      if (b.type === 'ramp') {
        parts.push('<polygon points="' + x.toFixed(1) + ',' + y(b.p0).toFixed(1) + ' ' + x2.toFixed(1) + ',' + y(b.p1).toFixed(1) +
          ' ' + x2.toFixed(1) + ',' + (H - padB) + ' ' + x.toFixed(1) + ',' + (H - padB) +
          '" fill="' + col + '" opacity="0.92"/>');
        parts.push('<polyline points="' + x.toFixed(1) + ',' + y(b.p0).toFixed(1) + ' ' + x2.toFixed(1) + ',' + y(b.p1).toFixed(1) +
          '" fill="none" stroke="' + col + '" stroke-width="2" vector-effect="non-scaling-stroke"/>');
      } else {
        var h = H - padB - y(b.p);
        parts.push('<rect x="' + x.toFixed(1) + '" y="' + y(b.p).toFixed(1) + '" width="' + Math.max(w - 0.8, 0.8).toFixed(1) +
          '" height="' + h.toFixed(1) + '" fill="' + col + '" opacity="0.92"/>');
      }
      acc += b.d;
    }

    var prog = '';
    if (typeof opts.progress === 'number') {
      var px = (Math.max(0, Math.min(total, opts.progress)) / total) * Wd;
      prog = '<g class="wf-prog">' +
        '<rect class="wf-prog-rect" x="' + px.toFixed(1) + '" y="0" width="' + Math.max(0, Wd - px).toFixed(1) + '" height="' + H + '" fill="rgba(6,8,11,.55)"/>' +
        '<line class="wf-cursor" x1="' + px.toFixed(1) + '" y1="0" x2="' + px.toFixed(1) + '" y2="' + H + '" stroke="#fff" stroke-width="2" vector-effect="non-scaling-stroke" opacity=".9"/>' +
        '</g>';
    }

    return '<svg class="chart-svg" viewBox="0 0 ' + Wd + ' ' + H + '" preserveAspectRatio="none" ' +
      'style="height:' + H + 'px;width:100%" aria-hidden="true">' +
      '<g class="wf-bars">' + parts.join('') + '</g>' + prog + '</svg>';
  };

  /* Met à jour la progression d'un graphique déjà rendu */
  W.setProgress = function (container, blocks, seconds) {
    if (!container) return;
    var svg = container.querySelector('svg');
    if (!svg) return;
    var total = W.total(blocks) || 1;
    var px = (Math.max(0, Math.min(total, seconds)) / total) * 1000;
    var r = svg.querySelector('.wf-prog-rect');
    var l = svg.querySelector('.wf-cursor');
    if (r) { r.setAttribute('x', px.toFixed(1)); r.setAttribute('width', Math.max(0, 1000 - px).toFixed(1)); }
    if (l) { l.setAttribute('x1', px.toFixed(1)); l.setAttribute('x2', px.toFixed(1)); }
  };

  /* ------------------------------------------------------------------ ZWO */
  function txt(el) { return el ? (el.textContent || '').trim() : ''; }
  function attr(el, name) {
    var v = el.getAttribute(name);
    if (v === null) v = el.getAttribute(name.toLowerCase());
    var n = parseFloat(v);
    return isFinite(n) ? n : null;
  }
  function pnorm(v) {
    if (v === null || !isFinite(v)) return 0.6;
    if (v > 1.6) v = v / 100; /* certains fichiers expriment en % */
    return Math.max(0.2, Math.min(2.2, v));
  }

  W.parseZWO = function (text) {
    var doc = new DOMParser().parseFromString(text, 'application/xml');
    if (!doc || doc.getElementsByTagName('parsererror').length) throw new Error('Fichier ZWO invalide');
    var wf = doc.getElementsByTagName('workout_file')[0] || doc.documentElement;
    var name = txt(wf.getElementsByTagName('name')[0]) || 'Séance ZWO';
    var desc = txt(wf.getElementsByTagName('description')[0]) || '';
    var nodes = [];
    var workout = wf.getElementsByTagName('workout')[0];
    if (!workout) throw new Error('Aucun bloc <workout> dans le fichier ZWO');
    for (var i = 0; i < workout.children.length; i++) nodes.push(workout.children[i]);

    var blocks = [];
    nodes.forEach(function (el) {
      var tag = el.nodeName.toLowerCase();
      var d, pw;
      if (tag === 'warmup' || tag === 'cooldown') {
        d = attr(el, 'Duration');
        var lo = pnorm(attr(el, 'PowerLow')), hi = pnorm(attr(el, 'PowerHigh'));
        if (d && d > 0) blocks.push({ type: 'ramp', d: Math.round(d), p0: lo, p1: hi, label: tag === 'warmup' ? 'Échauffement' : 'Retour au calme' });
      } else if (tag === 'steadystate') {
        d = attr(el, 'Duration'); pw = pnorm(attr(el, 'Power'));
        if (d && d > 0) blocks.push({ type: 'steady', d: Math.round(d), p: pw });
      } else if (tag === 'ramp') {
        d = attr(el, 'Duration');
        var s = attr(el, 'PowerStart'); if (s === null) s = attr(el, 'PowerLow');
        var e = attr(el, 'PowerEnd'); if (e === null) e = attr(el, 'PowerHigh');
        if (d && d > 0) blocks.push({ type: 'ramp', d: Math.round(d), p0: pnorm(s), p1: pnorm(e) });
      } else if (tag === 'intervalst') {
        var rep = attr(el, 'Repeat') || 1;
        var on = attr(el, 'OnDuration'), off = attr(el, 'OffDuration');
        var op = pnorm(attr(el, 'OnPower')), fp = pnorm(attr(el, 'OffPower'));
        if (on && off && rep > 0 && rep < 100) {
          for (var r = 0; r < Math.round(rep); r++) {
            blocks.push({ type: 'steady', d: Math.round(on), p: op, label: "Effort " + (r + 1) + '/' + Math.round(rep) });
            blocks.push({ type: 'steady', d: Math.round(off), p: fp, label: 'Récup' });
          }
        }
      } else if (tag === 'freeride') {
        d = attr(el, 'Duration');
        if (d && d > 0) blocks.push({ type: 'steady', d: Math.round(d), p: 0.65, label: 'Libre' });
      } else if (tag === 'maxeffort') {
        d = attr(el, 'Duration');
        if (d && d > 0) blocks.push({ type: 'steady', d: Math.round(d), p: 1.5, label: 'Effort max' });
      }
    });

    if (!blocks.length) throw new Error('Aucun bloc reconnu dans ce fichier ZWO');
    return { name: name, description: desc, blocks: blocks };
  };

  /* ------------------------------------------------------------------ ERG */
  W.parseERG = function (text, ftp) {
    ftp = ftp || 250;
    var lines = text.split(/\r?\n/);
    var name = '', desc = '', inData = false, raw = [];
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i].trim();
      if (!l) continue;
      if (/^\[END COURSE HEADER\]/i.test(l) || /^\[END COURSE DATA\]/i.test(l)) { inData = false; continue; }
      if (/^\[COURSE HEADER\]/i.test(l)) { inData = false; continue; }
      if (/^\[COURSE DATA\]/i.test(l)) { inData = true; continue; }
      if (!inData) {
        var m = l.match(/^([A-Za-z][A-Za-z ]*)\s*=\s*(.+)$/);
        if (m) {
          var k = m[1].trim().toUpperCase(), v = m[2].trim();
          if (k === 'FILE NAME' || k === 'NAME' || k === 'TITLE') name = name || v;
          if (k === 'DESCRIPTION' && v) desc = desc || v;
        }
        continue;
      }
      var parts = l.split(/[\s,;]+/).filter(function (s) { return s !== ''; }).map(Number);
      if (parts.length >= 2 && isFinite(parts[0]) && isFinite(parts[1])) raw.push([parts[0], parts[1]]);
    }
    if (raw.length < 2) throw new Error('Aucune donnée de puissance dans ce fichier ERG');

    /* unité de temps : minutes (standard) sauf si la séance dépasse 5 h */
    var last = raw[raw.length - 1][0];
    var mult = last > 300 ? 1 : 60;

    /* Dans un ERG, chaque ligne donne la puissance à partir de son horodatage :
       le segment va de la ligne j à la ligne j+1. La dernière ligne marque la fin
       de la séance (elle ne démarre donc pas de segment). */
    var steps = [];
    for (var j = 0; j < raw.length - 1; j++) {
      var dur = Math.round((raw[j + 1][0] - raw[j][0]) * mult);
      if (dur > 0) steps.push({ d: dur, w: raw[j][1] });
    }
    /* fichier dont la dernière ligne change de puissance : on la garde 60 s */
    var lastRow = raw[raw.length - 1];
    var prevRow = raw[raw.length - 2];
    if (Math.abs(lastRow[1] - prevRow[1]) > 1) steps.push({ d: 60, w: lastRow[1] });

    /* fusion des paliers identiques */
    var merged = [];
    steps.forEach(function (s) {
      var p = Math.max(0.2, Math.min(2.2, s.w / ftp));
      var lastB = merged[merged.length - 1];
      if (lastB && lastB.type === 'steady' && Math.abs(lastB.p - p) < 0.015) lastB.d += s.d;
      else merged.push({ type: 'steady', d: s.d, p: p });
    });

    var blocks = merged.filter(function (b) { return b.d >= 2; });
    if (!blocks.length) throw new Error('Séance ERG vide');
    return { name: name || 'Séance ERG', description: desc, blocks: blocks };
  };

  W.fromJSON = function (str) {
    try { return W.clean(JSON.parse(str)); } catch (e) { return []; }
  };
  W.toJSON = function (blocks) { return JSON.stringify(blocks); };

  App.workout = W;
})();
