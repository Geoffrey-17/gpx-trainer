/* =====================================================================
   Dossiers de travail (appli de bureau) : GPX / Training / Exports
   Les fichiers déposés dans ces dossiers sont importés automatiquement,
   et chaque sortie enregistrée dépose son .fit dans Exports.
   ===================================================================== */
(function () {
  'use strict';
  var App = window.App;
  var F = {};
  App.files = F;

  var S = { checked: false, ok: false, dirs: null, gpx: [], workouts: [], exports: [] };
  var IG_KEY = 'gpxTrainer.ignoredFiles';
  var DL_KEY = 'gpxTrainer.deletedWorkouts';
  var busy = false;

  function load(key) { try { return JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (e) { return {}; } }
  function save(key, obj) { try { localStorage.setItem(key, JSON.stringify(obj)); } catch (e) { } }

  F.ignoreRoute = function (sourceFile) {
    if (!sourceFile) return;
    var m = load(IG_KEY); m['gpx:' + String(sourceFile).toLowerCase()] = 1; save(IG_KEY, m);
  };
  F.ignoreWorkout = function (name) {
    if (!name) return;
    var m = load(DL_KEY); m[String(name).toLowerCase()] = 1; save(DL_KEY, m);
  };

  function get(url, ms) {
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = setTimeout(function () { if (ctl) ctl.abort(); }, ms || 5000);
    return fetch(url, { signal: ctl ? ctl.signal : undefined }).then(function (r) {
      clearTimeout(t);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  F.check = function (force) {
    if (S.checked && !force) return Promise.resolve(S.ok);
    return get('/api/files/list', 2000).then(function (j) {
      S.checked = true;
      S.ok = !!(j && j.ok);
      if (S.ok) {
        S.dirs = j.dirs || null;
        S.gpx = j.gpx || [];
        S.workouts = j.workouts || [];
        S.exports = j.exports || [];
      }
      return S.ok;
    }).catch(function () { S.checked = true; S.ok = false; return false; });
  };

  F.state = function () { return { ok: S.ok, dirs: S.dirs, gpx: S.gpx.length, workouts: S.workouts.length, exports: S.exports.length }; };

  /* Import des fichiers présents dans les dossiers mais absents de la base */
  F.sync = async function (opts) {
    opts = opts || {};
    if (busy) return null;
    busy = true;
    try {
      if (!(await F.check(true))) return null;
      var res = { gpx: 0, workouts: 0, kept: 0, errors: [] };
      var ig = load(IG_KEY), dl = load(DL_KEY);

      var knownR = {};
      (App.state.routes || []).forEach(function (r) { if (r.source_file) knownR[String(r.source_file).toLowerCase()] = 1; });
      for (var i = 0; i < S.gpx.length; i++) {
        var g = S.gpx[i], key = 'gpx:' + g.name.toLowerCase();
        if (knownR[g.name.toLowerCase()] || ig[key]) { res.kept++; continue; }
        try {
          var jg = await get('/api/files/read?kind=gpx&name=' + encodeURIComponent(g.name));
          var route = App.geo.parseGPX(jg.text, g.name.replace(/\.[^.]+$/, ''));
          await App.saveParsedRoute(route, g.name);
          knownR[g.name.toLowerCase()] = 1;
          res.gpx++;
        } catch (e) {
          res.errors.push(g.name + ' : ' + (e.message || 'illisible'));
        }
      }

      var knownW = {};
      (App.state.workouts || []).forEach(function (w) { knownW[String(w.name || '').toLowerCase()] = 1; });
      for (var k = 0; k < S.workouts.length; k++) {
        var w = S.workouts[k];
        try {
          var jw = await get('/api/files/read?kind=workouts&name=' + encodeURIComponent(w.name));
          var parsed = null;
          if (/\.zwo$|\.xml$/i.test(w.name)) parsed = App.workout.parseZWO(jw.text);
          else if (/\.erg$/i.test(w.name)) parsed = App.workout.parseERG(jw.text, App.state.settings.ftp);
          else {
            try { parsed = App.workout.parseZWO(jw.text); }
            catch (e1) { parsed = App.workout.parseERG(jw.text, App.state.settings.ftp); }
          }
          if (!parsed || !parsed.blocks || !parsed.blocks.length) throw new Error('aucun bloc détecté');
          var name = String(parsed.name || w.name.replace(/\.[^.]+$/, '')).slice(0, 120);
          if (knownW[name.toLowerCase()] || dl[name.toLowerCase()]) { res.kept++; continue; }
          await App.api('insert_workout', {
            name: name,
            description: parsed.description || '',
            source: /\.zwo$|\.xml$/i.test(w.name) ? 'zwo' : 'erg',
            blocks: App.workout.toJSON(parsed.blocks),
            ftp: App.state.settings.ftp || null
          });
          knownW[name.toLowerCase()] = 1;
          res.workouts++;
        } catch (e) {
          res.errors.push(w.name + ' : ' + (e.message || 'illisible'));
        }
      }

      if (res.gpx) { try { await App.refreshRoutes(); } catch (e) { } }
      if (res.workouts) { try { await App.refreshWorkouts(); } catch (e) { } }

      if (!opts.silent) {
        if (res.gpx || res.workouts) App.ui.toast('Dossiers : ' + describe(res), 'ok', 4200);
        else App.ui.toast('Dossiers à jour', 'info', 2200);
        if (res.errors.length) App.ui.toast(res.errors[0], 'danger', 5200);
      }
      return res;
    } finally { busy = false; }
  };

  function describe(r) {
    var p = [];
    if (r.gpx) p.push(r.gpx + ' trace' + (r.gpx > 1 ? 's' : ''));
    if (r.workouts) p.push(r.workouts + ' séance' + (r.workouts > 1 ? 's' : ''));
    return p.join(' et ') + ' importée' + ((r.gpx + r.workouts) > 1 ? 's' : '');
  }

  /* ------------------------------------------------------------ affichage */
  var KINDS = {
    gpx: { icon: 'route', title: 'Dossier GPX', hint: 'Vos fichiers .gpx sont importés automatiquement', n: function () { return S.gpx.length; } },
    workouts: { icon: 'bars', title: 'Dossier Training', hint: 'Fichiers .zwo / .erg importés automatiquement', n: function () { return S.workouts.length; } },
    exports: { icon: 'download', title: 'Dossier Exports', hint: 'Chaque sortie y dépose son fichier .fit', n: function () { return S.exports.length; } }
  };

  F.stripHTML = function (kind) {
    if (!S.ok) return '';
    var k = KINDS[kind];
    if (!k) return '';
    var dir = S.dirs && S.dirs[kind];
    var n = k.n();
    return '<div class="folder-strip" data-fs="' + kind + '">' +
      '<span class="fs-ic">' + App.icon(k.icon, 17) + '</span>' +
      '<div style="flex:1"><b style="font-size:12.5px;color:var(--tx)">' + k.title + '</b>' +
        '<span style="color:var(--tx-3);font-size:11.5px"> · ' + (n ? n + ' fichier' + (n > 1 ? 's' : '') : 'aucun fichier') + ' — ' + k.hint + '</span>' +
        '<div style="margin-top:2px"><code>' + App.esc(dir || '') + '</code></div></div>' +
      '<div class="fs-r">' +
        '<button class="btn btn-sm btn-ghost" data-fs-open="' + kind + '">Ouvrir</button>' +
        (kind === 'exports' ? '' : '<button class="btn btn-sm btn-ghost" data-fs-sync="' + kind + '">' + App.icon('refresh', 13) + '</button>') +
      '</div></div>';
  };

  F.bind = function (view) {
    if (!S.ok) return;
    view.querySelectorAll('[data-fs-open]').forEach(function (b) {
      b.addEventListener('click', function () {
        fetch('/api/files/open', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: b.dataset.fsOpen }) })
          .catch(function () { });
      });
    });
    view.querySelectorAll('[data-fs-sync]').forEach(function (b) {
      b.addEventListener('click', async function () {
        b.disabled = true;
        await F.sync();
        b.disabled = false;
        App.rerender();
      });
    });
  };

  /* ------------------------------------------------------- export .fit auto */
  function b64(bytes) {
    var arr = (bytes instanceof Uint8Array) ? bytes : new Uint8Array(bytes);
    var s = '';
    for (var i = 0; i < arr.length; i += 0x8000) s += String.fromCharCode.apply(null, arr.subarray(i, i + 0x8000));
    return btoa(s);
  }

  F.saveFit = function (bytes, name) {
    if (!S.ok) return Promise.resolve(null);
    return fetch('/api/files/save-fit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: name, data: b64(bytes) })
    }).then(function (r) { return r.json(); }).catch(function () { return null; });
  };

  /* Appelée à la fin d'une séance : dépose le .fit sans rien demander */
  F.autoFit = function (row) {
    if (!S.ok || !row || typeof App.fit === 'undefined') return;
    try {
      var bytes = App.fit.fromRide(row, App.state.settings.ftp);
      var name = App.fit.filename({ start: Math.round(new Date(row.started_at).getTime() / 1000), title: row.title });
      F.saveFit(bytes, name).then(function (r) {
        if (r && r.name) App.ui.toast('Fichier .fit déposé dans Exports', 'info', 3000);
      });
    } catch (e) { console.warn('[files] fit', e); }
  };
})();
