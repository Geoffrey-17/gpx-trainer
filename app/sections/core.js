/* ==========================================================================
   core.js — état, utilitaires, API de stockage, Bluetooth FTMS
   ========================================================================== */
(function () {
  'use strict';
  var App = window.App = window.App || {};
  App.screens = App.screens || {};

  /* ------------------------------------------------------------------ icons */
  var ICONS = {
    home: '<path d="M3 10.7 12 3l9 7.7"/><path d="M5.5 9.6V21h13V9.6"/>',
    bike: '<circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/>',
    bars: '<path d="M3 3v18h18"/><path d="M7 16v-4M12 16V8M17 16v-6"/>',
    route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    settings: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3"/><path d="M1 14h6M9 8h6M17 16h6"/>',
    bt: '<path d="m7 7 10 10-5 5V2l5 5L7 17"/>',
    play: '<path d="M6 4l14 8-14 8z"/>',
    pause: '<path d="M7 4h3v16H7zM14 4h3v16h-3z"/>',
    stop: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    edit: '<path d="M4 20h4L20 8l-4-4L4 16z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    check: '<path d="M4 12.5 9 17.5 20 6"/>',
    right: '<path d="M9 5l7 7-7 7"/>',
    left: '<path d="M15 5l-7 7 7 7"/>',
    up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    mountain: '<path d="M3 20l6.5-11 4 6 2.5-3.5L21 20z"/>',
    timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 1.5M9 2h6"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
    zap: '<path d="M13 2 4 14h6l-1 8 9-12h-6z"/>',
    volume: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 8a5 5 0 0 1 0 8"/>',
    mute: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9l4 6M21 9l-4 6"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    alert: '<path d="M12 3 2 20h20z"/><path d="M12 9v5M12 17h.01"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>',
    skip: '<path d="M5 4l10 8-10 8z"/><path d="M19 4v16"/>',
    flag: '<path d="M5 21V4M5 4h11l-1.5 4L16 12H5"/>',
    file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 19h16"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2 6"/><path d="M20 5v6h-6"/>',
    power: '<path d="M12 3v8"/><path d="M7 6a8 8 0 1 0 10 0"/>',
    map: '<path d="M9 4 3 6v15l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v15M15 6v15"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/>',
    gauge: '<path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"/><path d="M4 20a9 9 0 1 1 16 0"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 14 9 5 9-5"/>',
    link: '<path d="M10 13.5a4 4 0 0 0 5.6 0l2.4-2.4a4 4 0 0 0-5.6-5.6l-1.2 1.2"/><path d="M14 10.5a4 4 0 0 0-5.6 0L6 12.9a4 4 0 0 0 5.6 5.6l1.2-1.2"/>',
    wifi: '<path d="M2.5 8.5a14 14 0 0 1 19 0"/><path d="M5.8 12.3a9.4 9.4 0 0 1 12.4 0"/><path d="M9 16a5 5 0 0 1 6 0"/><circle cx="12" cy="19.4" r="1.1" fill="currentColor" stroke="none"/>',
    heart: '<path d="M12 20.2S4.8 15.6 4.8 10.4A4.2 4.2 0 0 1 12 7.6a4.2 4.2 0 0 1 7.2 2.8c0 5.2-7.2 9.8-7.2 9.8z"/>',
    expand: '<path d="M4 9V4h5M20 15v5h-5M15 4h5v5M9 20H4v-5"/>'
  };
  App.icon = function (name, size, extra) {
    var p = ICONS[name] || '';
    var s = size || 20;
    var fill = (name === 'play' || name === 'pause' || name === 'stop') ? 'currentColor' : 'none';
    return '<svg class="ic" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="' + fill +
      '" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" ' + (extra || '') + '>' + p + '</svg>';
  };

  /* ------------------------------------------------------------------ utils */
  App.esc = function (s) {
    if (s === null || s === undefined) return '';
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  App.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };

  var fr1 = function (v) { return (Math.round((v || 0) * 10) / 10).toFixed(1).replace('.', ','); };
  var fr0 = function (v) { return Math.round(v || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' '); };

  App.fmt = {
    int: fr0,
    dec1: fr1,
    dec: function (v, d) {
      var n = Math.round((v || 0) * Math.pow(10, d)) / Math.pow(10, d);
      return n.toFixed(d).replace('.', ',');
    },
    /* 1:02:03 / 12:34 */
    clock: function (sec) {
      sec = Math.max(0, Math.round(sec || 0));
      var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
      if (h > 0) return h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
      return m + ':' + String(s).padStart(2, '0');
    },
    /* 2 h 14 / 47 min / 38 s */
    dur: function (sec) {
      sec = Math.max(0, Math.round(sec || 0));
      var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
      if (h > 0) return h + ' h ' + String(m).padStart(2, '0');
      if (m > 0) return m + ' min';
      return sec + ' s';
    },
    km: function (m, d) {
      var kmv = (m || 0) / 1000;
      return d === 0 ? fr0(kmv) : kmv.toFixed(d === undefined ? 1 : d).replace('.', ',');
    },
    /* « aujourd'hui », « hier », « 12 nov. » */
    date: function (iso) {
      if (!iso) return '';
      var d = new Date(iso);
      if (isNaN(d)) return '';
      var now = new Date();
      var day = 86400000;
      var a = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      var b = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      if (a === b) return "aujourd'hui";
      if (a - b === day) return 'hier';
      return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
    },
    dateTime: function (iso) {
      if (!iso) return '';
      var d = new Date(iso);
      if (isNaN(d)) return '';
      return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }) +
        ' · ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    },
    pace: function (m, sec) { /* min/km */
      if (!m || !sec) return '—';
      var p = sec / (m / 1000);
      return Math.floor(p / 60) + "'" + String(Math.round(p % 60)).padStart(2, '0');
    }
  };

  /* ------------------------------------------------------------------ state */
  App.state = {
    settings: { ftp: 250, weight: 75, rider_name: '', hr_max: 190, sound: true },
    routes: [],
    workouts: [],
    rides: [],
    stats: null,
    ready: false
  };

  App.zones = function (ftp) {
    ftp = ftp || App.state.settings.ftp || 250;
    return [
      { z: 1, lo: 0, hi: 55, name: 'Récupération', color: '#3d7eff' },
      { z: 2, lo: 56, hi: 75, name: 'Endurance', color: '#35d6a4' },
      { z: 3, lo: 76, hi: 90, name: 'Tempo', color: '#f2d13c' },
      { z: 4, lo: 91, hi: 105, name: 'Seuil', color: '#ff9f2e' },
      { z: 5, lo: 106, hi: 120, name: 'VO2 max', color: '#ff5b3c' },
      { z: 6, lo: 121, hi: 150, name: 'Anaérobie', color: '#c46bff' },
      { z: 7, lo: 151, hi: 999, name: 'Neuromusculaire', color: '#ff3d9a' }
    ].map(function (z) { z.wlo = Math.round(z.lo / 100 * ftp); z.whi = Math.round(z.hi / 100 * ftp); return z; });
  };
  /* Profil du cycliste : repères dérivés (poids, âge, FTP, FC max) */
  App.profile = function () {
    var s = App.state.settings || {};
    var w = s.weight || 75, ftp = s.ftp || 250, age = s.age || null;
    return {
      name: s.rider_name || '', age: age, weight: w, ftp: ftp,
      hrMax: s.hr_max || 190,
      wkg: Math.round((ftp / w) * 100) / 100,
      hrMaxEst: age ? Math.round(208 - 0.7 * age) : null
    };
  };
  App.wkg = function (watts) {
    var w = (App.state.settings && App.state.settings.weight) || 75;
    return Math.round((watts / w) * 10) / 10;
  };
  /* Zones cardio en bpm, calées sur la FC max du profil (mêmes bornes que hrZones) */
  App.hrZoneTable = function (hrMax) {
    var m = hrMax || (App.state.settings && App.state.settings.hr_max) || 190;
    return [
      { z: 1, name: 'Récupération', lo: 0, hi: 0.60, color: '#3d7eff' },
      { z: 2, name: 'Endurance', lo: 0.60, hi: 0.70, color: '#35d6a4' },
      { z: 3, name: 'Tempo', lo: 0.70, hi: 0.80, color: '#f2d13c' },
      { z: 4, name: 'Seuil', lo: 0.80, hi: 0.90, color: '#ff9f2e' },
      { z: 5, name: 'VO2 max', lo: 0.90, hi: 1.00, color: '#ff5b3c' }
    ].map(function (x) {
      x.bpmLo = Math.round(x.lo * m);
      x.bpmHi = Math.round(x.hi * m);
      if (x.z === 5) x.bpmHi = m;
      return x;
    });
  };

  App.zoneOf = function (pct) {
    var p = pct * 100;
    if (p <= 55) return 1; if (p <= 75) return 2; if (p <= 90) return 3;
    if (p <= 105) return 4; if (p <= 120) return 5; if (p <= 150) return 6;
    return 7;
  };
  App.zoneColor = function (pct) {
    var z = App.zoneOf(pct);
    return ['#3d7eff', '#35d6a4', '#f2d13c', '#ff9f2e', '#ff5b3c', '#c46bff', '#ff3d9a'][z - 1];
  };

  /* --------------------------------------------------------------------- api */
  App.api = async function (name, params) {
    /* Version hébergée : passerelle de la plateforme */
    if (window.agentdb && window.agentdb.executeQuery) {
      try {
        var r = await window.agentdb.executeQuery(name, params || {});
        if (name.indexOf('load') === 0 || name.indexOf('get') === 0 || name === 'dashboard_stats') {
          console.log('[data] ' + name + ' → ' + (r && r.row_count) + ' lignes');
        }
        return r;
      } catch (e) {
        console.error('[error] ' + name, e);
        throw e;
      }
    }
    /* Appli de bureau : base locale du serveur (data/db.json) */
    var res = await fetch('/api/db/' + encodeURIComponent(name), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params || {})
    });
    if (!res.ok) throw new Error('base locale : HTTP ' + res.status);
    return res.json();
  };
  App.rows = function (res) { return (res && res.rows) ? res.rows : []; };
  /* Moyenne / max de FC à partir des échantillons 1 Hz */
  App.hrStats = function (samples) {
    var sum = 0, n = 0, max = 0;
    (samples || []).forEach(function (s) {
      var v = s && s.hr != null ? Number(s.hr) : null;
      if (v && v > 0) { sum += v; n += 1; if (v > max) max = v; }
    });
    return { avg: n ? Math.round(sum / n) : null, max: max || null, n: n };
  };
  /* Répartition du temps par zone cardio (rapportée à la FC max du profil) */
  App.hrZones = function (samples, hrMax) {
    hrMax = hrMax || (App.state.settings && App.state.settings.hr_max) || 190;
    var out = [0, 0, 0, 0, 0];
    (samples || []).forEach(function (s) {
      if (!s || s.hr == null) return;
      var p = s.hr / hrMax;
      var z = p < 0.6 ? 0 : p < 0.7 ? 1 : p < 0.8 ? 2 : p < 0.9 ? 3 : 4;
      out[z] += 1;
    });
    return out;
  };
  App.one = function (res) { var r = App.rows(res); return r.length ? r[0] : null; };

  App.loadAll = async function () {
    var out = await Promise.allSettled([
      App.api('load_settings'),
      App.api('load_routes'),
      App.api('load_workouts'),
      App.api('load_rides'),
      App.api('dashboard_stats')
    ]);
    var names = ['settings', 'routes', 'workouts', 'rides', 'stats'];
    var failed = [];
    out.forEach(function (r, i) {
      if (r.status === 'fulfilled') {
        if (names[i] === 'settings') {
          var s = App.one(r.value);
          if (s) App.state.settings = {
            ftp: s.ftp || 250, weight: s.weight || 75, rider_name: s.rider_name || '',
            hr_max: s.hr_max || 190, sound: s.sound !== false,
            age: s.age != null ? s.age : null
          };
        } else if (names[i] === 'stats') {
          App.state.stats = App.one(r.value);
        } else {
          App.state[names[i]] = App.rows(r.value);
        }
      } else { failed.push(names[i]); }
    });
    App.state.ready = true;
    if (failed.length) console.warn('[error] chargement partiel : ' + failed.join(', '));
    return failed;
  };

  App.saveSettings = async function (patch) {
    var s = Object.assign({}, App.state.settings, patch);
    var r = await App.api('save_settings', {
      ftp: Math.round(s.ftp), weight: s.weight, rider_name: s.rider_name || '',
      hr_max: s.hr_max ? Math.round(s.hr_max) : null, sound: !!s.sound,
      age: s.age ? Math.round(s.age) : null
    });
    var row = App.one(r);
    if (row) App.state.settings = {
      ftp: row.ftp, weight: row.weight, rider_name: row.rider_name || '',
      hr_max: row.hr_max || 190, sound: row.sound !== false,
      age: row.age != null ? row.age : null
    };
    App.ui.syncGlobals();
    return App.state.settings;
  };

  App.refreshRoutes = async function () {
    App.state.routes = App.rows(await App.api('load_routes'));
    return App.state.routes;
  };
  App.refreshWorkouts = async function () {
    App.state.workouts = App.rows(await App.api('load_workouts'));
    return App.state.workouts;
  };
  App.refreshRides = async function () {
    App.state.rides = App.rows(await App.api('load_rides'));
    App.state.stats = App.one(await App.api('dashboard_stats'));
    return App.state.rides;
  };

  /* ---------------------------------------------------------------------- ui */
  App.ui = {};

  App.ui.toast = function (msg, tone, ms) {
    var root = document.getElementById('toast-root');
    if (!root) return;
    var el = document.createElement('div');
    el.className = 'toast' + (tone ? ' ' + tone : '');
    el.innerHTML = App.icon(tone === 'danger' ? 'alert' : tone === 'info' ? 'info' : 'check', 16) +
      '<span>' + App.esc(msg) + '</span>';
    root.appendChild(el);
    setTimeout(function () {
      el.style.transition = 'opacity .25s, transform .25s';
      el.style.opacity = '0'; el.style.transform = 'translateY(6px)';
      setTimeout(function () { el.remove(); }, 260);
    }, ms || 3200);
  };

  App.ui.modal = function (opts) {
    var root = document.getElementById('modal-root');
    var back = document.createElement('div');
    back.className = 'modal-back';
    var actions = (opts.actions || []).map(function (a, i) {
      return '<button class="btn ' + (a.kind === 'primary' ? 'btn-primary' : a.kind === 'danger' ? 'btn-danger' : 'btn-ghost') +
        '" data-a="' + i + '">' + App.esc(a.label) + '</button>';
    }).join('');
    back.innerHTML = '<div class="modal' + (opts.wide ? ' wide' : '') + '" role="dialog" aria-modal="true">' +
      (opts.title ? '<h3>' + App.esc(opts.title) + '</h3>' : '') +
      (opts.body ? '<div class="m-body">' + opts.body + '</div>' : '') +
      '<div class="modal-actions">' + actions + '</div></div>';
    root.appendChild(back);
    function close() { back.remove(); document.removeEventListener('keydown', onKey); }
    function onKey(e) { if (e.key === 'Escape') { close(); if (opts.onClose) opts.onClose(); } }
    document.addEventListener('keydown', onKey);
    back.addEventListener('click', function (e) { if (e.target === back) { close(); if (opts.onClose) opts.onClose(); } });
    back.querySelectorAll('[data-a]').forEach(function (b) {
      b.addEventListener('click', async function () {
        var a = opts.actions[+b.dataset.a];
        if (a.keepOpen) { if (a.onClick) await a.onClick(); return; }
        if (a.onClick) {
          var res = await a.onClick();
          if (res === false) return;
        }
        close();
      });
    });
    return { el: back, close: close };
  };

  App.ui.confirm = function (title, message, okLabel, danger) {
    return new Promise(function (resolve) {
      var done = false;
      App.ui.modal({
        title: title,
        body: '<p>' + App.esc(message) + '</p>',
        actions: [
          { label: 'Annuler', onClick: function () { done = true; resolve(false); } },
          { label: okLabel || 'Confirmer', kind: danger ? 'danger' : 'primary', onClick: function () { done = true; resolve(true); } }
        ],
        onClose: function () { if (!done) resolve(false); }
      });
    });
  };

  /* Garantit un entier et met à jour la barre de progression d'un range */
  App.ui.rangeFill = function (input) {
    var min = parseFloat(input.min || 0), max = parseFloat(input.max || 100);
    var p = ((parseFloat(input.value) - min) / (max - min)) * 100;
    input.style.setProperty('--fill', p + '%');
  };

  App.ui.syncGlobals = function () {
    var s = App.state.settings;
    document.querySelectorAll('[data-ftp]').forEach(function (el) { el.textContent = s.ftp + ' W'; });
    var nm = s.rider_name ? s.rider_name : '';
    var g = document.getElementById('greet-name');
    if (g) g.textContent = nm ? 'Bonjour ' + nm : 'Bonjour';
  };

  App.ui.syncDevice = function () {
    var st = App.bt.state;
    document.querySelectorAll('[data-dev-dot]').forEach(function (el) {
      el.className = 'dot' + (st.connected ? ' live' : st.connecting ? ' wait' : '');
    });
    document.querySelectorAll('[data-dev-name]').forEach(function (el) {
      el.textContent = st.connected ? st.name : st.connecting ? 'Connexion…' : 'Aucun capteur';
    });
    document.querySelectorAll('[data-dev-sub]').forEach(function (el) {
      el.textContent = st.connected ? (st.control ? 'Home trainer · ERG prêt' : 'Capteur connecté') : 'Connecter un capteur';
    });
    document.querySelectorAll('[data-dev-chip]').forEach(function (el) {
      el.classList.toggle('live', st.connected);
    });
    document.querySelectorAll('[data-dev-chip-label]').forEach(function (el) {
      el.textContent = st.connected ? st.name : (st.connecting ? 'Connexion…' : 'Capteur');
    });
  };

  App.ui.setTitle = function (kicker, title) {
    var k = document.getElementById('tb-kicker'), t = document.getElementById('tb-title');
    if (k) k.textContent = kicker;
    if (t) t.textContent = title;
    document.title = title + ' — GPX Trainer';
  };

  /* Aucun capteur : indique pourquoi et comment */
  App.btSupport = function () {
    if (!navigator.bluetooth) return { ok: false, reason: 'navigateur' };
    if (!window.isSecureContext) return { ok: false, reason: 'https' };
    return { ok: true };
  };

  /* ======================================================================
     Web Bluetooth — FTMS (home trainer) + Cycling Power + CSC
     ====================================================================== */
  var U = {
    ftms: '00001826-0000-1000-8000-00805f9b34fb',
    ibd: '00002ad2-0000-1000-8000-00805f9b34fb',
    cp: '00002ad9-0000-1000-8000-00805f9b34fb',
    fms: '00002ada-0000-1000-8000-00805f9b34fb',
    cps: '00001818-0000-1000-8000-00805f9b34fb',
    cpm: '00002a63-0000-1000-8000-00805f9b34fb',
    csc: '00001816-0000-1000-8000-00805f9b34fb',
    cscm: '00002a5b-0000-1000-8000-00805f9b34fb',
    hr: '0000180d-0000-1000-8000-00805f9b34fb',
    hrm: '00002a37-0000-1000-8000-00805f9b34fb',
    fecS: '6e40fec1-b5a3-f393-e0a9-e50e24dcca9e',
    fecRx: '6e40fec3-b5a3-f393-e0a9-e50e24dcca9e',
    fecTx: '6e40fec2-b5a3-f393-e0a9-e50e24dcca9e',
    /* OpenBikeControl : télécommande (boutons), jamais une source de mesure */
    obc: 'd273f680-d548-419d-b9d1-fa0472345229',
    obcBtn: 'd273f681-d548-419d-b9d1-fa0472345229',
    obcHaptic: 'd273f682-d548-419d-b9d1-fa0472345229',
    obcInfo: 'd273f683-d548-419d-b9d1-fa0472345229'
  };

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  /* Résultats du point de contrôle FTMS */
  var CP_RESULT = {
    0x01: 'Commande acceptée',
    0x02: 'Opération non prise en charge par cet appareil',
    0x03: 'Paramètre refusé (valeur hors plage)',
    0x04: 'Échec côté home trainer',
    0x05: 'Contrôle refusé : une autre application tient déjà la main'
  };

  var bt = App.bt = {
    state: {
      connected: false, connecting: false, name: '', control: false, erg: false,
      speed: null, power: null, cadence: null, hr: null, target: null, lastAt: 0,
      services: [], link: null, isBikeControl: false, cpResult: null, cpOp: null,
      simSupported: null, transport: 'ble', hrSource: null, hrAt: 0
    },
    _subs: [],
    _device: null,
    _server: null,
    _cp: null,
    _cpOn: false,
    _crank: null,
    _fecRx: null,
    _fecTx: null,
    _ack: null,
    _warnAt: 0,

    subscribe: function (fn) { this._subs.push(fn); return function () { var i = this._subs.indexOf(fn); if (i >= 0) this._subs.splice(i, 1); }.bind(this); },
    emit: function () {
      for (var i = 0; i < this._subs.length; i++) { try { this._subs[i](this.state); } catch (e) { console.error(e); } }
      App.ui.syncDevice();
    },
    /* Valeur capteur fraîche (< 4 s) ou null */
    fresh: function (key) {
      var st = this.state;
      if (!st.connected || !st.lastAt) return null;
      if (Date.now() - st.lastAt > 4500) return null;
      return st[key] === undefined ? null : st[key];
    },

    _pack: function (key, val) {
      this.state[key] = val;
      this.state.lastAt = Date.now();
      this.emit();
    },

    /**
     * mode : 'auto' (home trainer FTMS / capteurs), 'bikecontrol' (pont
     * BikeControl en priorité), 'all' (tous les appareils à proximité)
     */
    connect: async function (mode) {
      if (mode === true) mode = 'all';
      else if (mode === false || mode == null) mode = 'auto';
      if (!navigator.bluetooth) {
        App.ui.toast('Web Bluetooth indisponible sur ce navigateur', 'danger', 4200);
        return false;
      }
      if (this.state.connecting) return false;
      this.state.connecting = true; this.emit();
      try {
        var optional = [U.ftms, U.cps, U.csc, U.hr, U.fecS, U.obc];
        var opts;
        if (mode === 'bikecontrol') {
          opts = { filters: [{ namePrefix: 'BikeControl' }, { services: [U.ftms] }], optionalServices: optional };
        } else if (mode === 'all') {
          opts = { acceptAllDevices: true, optionalServices: optional };
        } else {
          opts = { filters: [{ services: [U.ftms] }, { services: [U.cps] }, { services: [U.fecS] }], optionalServices: optional };
        }
        var device = await navigator.bluetooth.requestDevice(opts);
        return await this._attach(device);
      } catch (e) {
        console.warn('[bt] ' + e.name + ' ' + e.message);
        this.state.connecting = false; this.emit();
        this.explain(e);
        return false;
      }
    },

    _attach: async function (device) {
      var self = this;
      var server = await device.gatt.connect();
      this._device = device; this._server = server;
      device.addEventListener('gattserverdisconnected', function () {
        self.state.connected = false; self.state.control = false; self.state.erg = false;
        self.state.speed = self.state.power = self.state.cadence = self.state.hr = null;
        self.state.target = null; self.state.link = null;
        self.emit();
        App.ui.toast('Capteur déconnecté', 'warn');
      });

      var names = [];
      var diag = this._diag = { chars: [], packets: 0, lastAt: 0, hex: '' };
      function track(uuid, cb) {
        var rec = { uuid: uuid, count: 0, lastHex: '', at: 0 };
        diag.chars.push(rec);
        return function (e) {
          rec.count++;
          diag.packets++;
          diag.lastAt = Date.now();
          try {
            var dv = e.target.value;
            rec.at = Date.now();
            rec.lastHex = Array.prototype.map.call(new Uint8Array(dv.buffer, dv.byteOffset, Math.min(dv.byteLength, 24)),
              function (b) { return (b < 16 ? '0' : '') + b.toString(16); }).join(' ');
            if (uuid === U.ibd || uuid === U.cps || uuid === U.fecTx) diag.hex = rec.lastHex;
          } catch (err) { }
          cb(e);
        };
      }
      async function svc(uuid) {
        try { return await server.getPrimaryService(uuid); }
        catch (e) { return null; }
      }
      async function notif(service, uuid, cb) {
        if (!service) return false;
        try {
          var ch = await service.getCharacteristic(uuid);
          ch.addEventListener('characteristicvaluechanged', track(uuid, cb));
          await ch.startNotifications();
          return true;
        } catch (e) { console.warn('[bt] notif ' + uuid, e); return false; }
      }

      var ftms = await svc(U.ftms);
      var cps = await svc(U.cps);
      var csc = await svc(U.csc);
      var hr = await svc(U.hr);
      var fec = await svc(U.fecS);

      if (ftms) {
        names.push('FTMS');
        await notif(ftms, U.ibd, function (e) { self._parseIBD(e.target.value); });
        try {
          this._cp = await ftms.getCharacteristic(U.cp);
          this._cp.addEventListener('characteristicvaluechanged', function (e) { self._onCpIndication(e); });
          try { await this._cp.startNotifications(); this._cpOn = true; } catch (e2) { }
          names.push('contrôle ERG');
        } catch (e) { this._cp = null; }
      }
      if (fec) {
        try {
          this._fecRx = await fec.getCharacteristic(U.fecRx);
          this._fecTx = await fec.getCharacteristic(U.fecTx);
          await notif(fec, U.fecTx, function (e) { self._parseFEC(e.target.value); });
          if (!ftms) names.push('FE-C');
        } catch (e) { this._fecRx = this._fecTx = null; }
      }
      if (cps) {
        names.push('Power');
        await notif(cps, U.cpm, function (e) { self._parseCPS(e.target.value); });
      }
      if (csc) {
        await notif(csc, U.cscm, function (e) { self._parseCSC(e.target.value); });
        if (!ftms) names.push('Cadence');
      }
      if (hr) {
        await notif(hr, U.hrm, function (e) { self._parseHR(e.target.value); });
        names.push('FC');
      }

      this.state.transport = 'ble';
      this.state.connected = true;
      this.state.connecting = false;
      this.state.name = device.name || 'Home trainer';
      this.state.services = names;
      this.state.control = false;
      this.state.link = ftms ? 'ftms' : (this._fecRx ? 'fec' : null);
      this.state.isBikeControl = /bike\s*control/i.test(device.name || '');
      this.state.lastAt = Date.now();
      this.emit();

      /* FE-C : le home trainer a besoin de la configuration utilisateur pour le mode simulation */
      if (this.state.link === 'fec') {
        try { await this._fecWrite(App.fec.userConfig((App.state.settings && App.state.settings.weight) || 75, 9, 2.1, 3.0)); } catch (e) { }
      }

      if (!ftms && !cps && !fec) App.ui.toast('Appareil connecté mais aucun service de puissance/vitesse reconnu', 'warn', 4500);
      else if (this.state.isBikeControl) {
        App.ui.toast('BikeControl connecté · pont ' + (this.state.link === 'ftms' ? 'FTMS' : 'FE-C') + ' actif', 'ok', 4200);
      } else {
        App.ui.toast((device.name || 'Capteur') + ' connecté' + (names.length ? ' · ' + names.join(' + ') : ''));
      }

      document.dispatchEvent(new CustomEvent('bt:connected'));
      return true;
    },

    disconnect: function () {
      try { if (this._device && this._device.gatt.connected) this._device.gatt.disconnect(); } catch (e) { }
      if (this._hrDevice) { try { this._hrDevice.gatt.disconnect(); } catch (e) { } this._hrDevice = null; this._hrOnly = false; }
      this._device = null; this._server = null; this._cp = null; this._cpOn = false;
      this._fecRx = null; this._fecTx = null;
      this.state.connected = false; this.state.control = false; this.state.erg = false;
      this.state.speed = this.state.power = this.state.cadence = this.state.hr = null;
      this.state.name = ''; this.state.link = null; this.state.isBikeControl = false;
      this.state.target = null; this.state.transport = 'ble'; this.emit();
    },

    /**
     * Ceinture cardio seule : utile quand le home trainer est en Wi-Fi et ne
     * remonte pas la FC. N'écrase pas la liaison en cours.
     */
    connectHr: async function () {
      if (!navigator.bluetooth) { App.ui.toast('Web Bluetooth indisponible sur ce navigateur', 'danger', 4200); return false; }
      var self = this;
      try {
        var device = await navigator.bluetooth.requestDevice({
          filters: [{ services: [U.hr] }, { namePrefix: 'HR' }, { namePrefix: 'Polar' }, { namePrefix: 'Garmin' }],
          optionalServices: [U.hr]
        });
        var server = await device.gatt.connect();
        var svc = await server.getPrimaryService(U.hr);
        var ch = await svc.getCharacteristic(U.hrm);
        this._hrDevice = device;
        this._hrOnly = true;
        device.addEventListener('gattserverdisconnected', function () {
          self._hrDevice = null;
          self._hrOnly = false;
          self.state.hrSource = null;
          App.ui.toast('Ceinture cardio déconnectée', 'warn');
        });
        ch.addEventListener('characteristicvaluechanged', function (e) { self._parseHR(e.target.value); });
        await ch.startNotifications();
        this.state.hrSource = 'ble-ceinture';
        this.emit();
        App.ui.toast('Ceinture cardio connectée', 'ok');
        return true;
      } catch (e) {
        this._hrOnly = false;
        if (e && e.name !== 'NotFoundError') App.ui.toast('Ceinture cardio : ' + (e.message || e.name), 'danger', 4400);
        return false;
      }
    },

    /* --- contrôle FTMS --- */
    _write: async function (ch, buf) {
      var fn = ch.writeValueWithResponse ? ch.writeValueWithResponse.bind(ch) : ch.writeValue.bind(ch);
      await fn(buf);
    },

    /* Accusé de réception du point de contrôle (0x80, opcode, résultat) */
    _onCpIndication: function (e) {
      try {
        var dv = e.target.value;
        if (dv.byteLength < 3) return;
        if (dv.getUint8(0) !== 0x80) return;
        this._ack = { op: dv.getUint8(1), res: dv.getUint8(2), at: Date.now() };
        this.state.cpOp = this._ack.op;
        this.state.cpResult = this._ack.res;
        this.emit();
      } catch (err) { }
    },

    /* Envoie une commande et attend l'accusé (1,2 s max). null = pas d'accusé. */
    _cpSend: async function (buf, op) {
      if (!this._cp) return null;
      this._ack = null;
      var t0 = Date.now();
      await this._write(this._cp, buf);
      for (var i = 0; i < 30; i++) {
        if (this._ack && this._ack.op === op && this._ack.at >= t0) return this._ack.res;
        await sleep(40);
      }
      return null;
    },

    requestControl: async function () {
      if (this.state.link === 'fec') return true;
      if (!this._cp) return false;
      if (this.state.control) return true;
      if (!this._cpOn) {
        try { await this._cp.startNotifications(); this._cpOn = true; } catch (e) { }
      }
      for (var attempt = 0; attempt < 2; attempt++) {
        var res = await this._cpSend(new Uint8Array([0x00]), 0x00);
        if (res === null || res === 0x01) {
          this.state.control = true;
          this.emit();
          return true;
        }
        if (res === 0x05) break;            /* refus : inutile d'insister */
        await sleep(140);
      }
      this.state.control = false;
      this.emit();
      this._warn(this.describe(this.state.cpResult || 0x05), 0x00);
      return false;
    },

    startMachine: async function () {
      if (this.state.link === 'fec') return false;
      if (!this._cp) return false;
      try { await this._cpSend(new Uint8Array([0x07]), 0x07); return true; } catch (e) { return false; }
    },

    /**
     * Consigne ERG. Passe par le point de contrôle FTMS (donc par le pont
     * BikeControl si c'est lui qui est appairé), ou par la page 49 en FE-C.
     */
    setTargetPower: async function (watts) {
      if (!this.state.connected) return false;
      var w = Math.max(0, Math.min(3000, Math.round(watts)));

      if (this.state.link === 'fec') {
        try {
          await this._fecWrite(App.fec.targetPower(w));
          this.state.target = w; this.state.erg = true; this.emit();
          return true;
        } catch (e) { console.warn('[bt] fec target', e); return false; }
      }
      if (!this._cp) return false;
      var ok = await this.requestControl();
      if (!ok) return false;

      var buf = new Uint8Array(3);
      buf[0] = 0x05;
      new DataView(buf.buffer).setInt16(1, w, true);
      var res = await this._cpSend(buf, 0x05);
      if (res === null || res === 0x01) {
        this.state.target = w; this.state.erg = true; this.emit();
        return true;
      }
      this.state.erg = false; this.emit();
      this._warn(this.describe(res, 'La consigne de puissance'), 0x05);
      return false;
    },

    /* Pente simulée (mode GPX) — FTMS 0x11 ou page 51 FE-C */
    setSimulation: async function (grade, crr, cda) {
      if (!this.state.connected) return false;
      var g = Math.max(-20, Math.min(20, grade || 0));
      crr = crr == null ? 0.004 : crr;
      cda = cda == null ? 0.42 : cda;

      if (this.state.link === 'fec') {
        try { await this._fecWrite(App.fec.trackResistance(g, crr)); return true; }
        catch (e) { return false; }
      }
      if (!this._cp) return false;
      var ok = await this.requestControl();
      if (!ok) return false;

      var buf = new Uint8Array(7);
      var dv = new DataView(buf.buffer);
      buf[0] = 0x11;
      dv.setInt16(1, 0, true);                          /* vent : 0 m/s */
      dv.setInt16(3, Math.round(g * 100), true);        /* pente : 0,01 % */
      buf[5] = Math.round(crr / 0.0001);
      buf[6] = Math.round(cda / 0.01);
      var res = await this._cpSend(buf, 0x11);
      if (res === null || res === 0x01) { this.state.simSupported = true; return true; }
      this.state.simSupported = false;
      if (res === 0x02) this._warn('Cet appareil ne gère pas la pente simulée : la difficulté reste calculée dans l\'application.', 0x11);
      return false;
    },

    /* Fin de séance : on relâche la résistance sans laisser une consigne à 0 W */
    stopControl: async function () {
      if (!this.state.connected) return false;
      try {
        if (this.state.link === 'fec') await this._fecWrite(App.fec.basicResistance(0));
        else if (this._cp) await this._cpSend(new Uint8Array([0x08, 0x01]), 0x08);
        this.state.erg = false; this.state.target = null; this.emit();
        return true;
      } catch (e) { return false; }
    },

    async _fecWrite(bytes) {
      if (!this._fecRx) throw new Error('FE-C indisponible');
      await this._write(this._fecRx, bytes);
      return true;
    },

    _warn: function (msg, op) {
      var now = Date.now();
      if (now - this._warnAt < 8000) return;
      this._warnAt = now;
      App.ui.toast(msg, 'danger', 5600);
    },

    describe: function (res, what) {
      var head = what ? what + ' : ' : '';
      var text = CP_RESULT[res] || ('code ' + res);
      return head + text.charAt(0).toLowerCase() + text.slice(1);
    },

    /* --- parseurs --- */
    _parseIBD: function (dv) {
      try {
        var o = 0, n = dv.byteLength;
        if (n < 2) return;
        var flags = dv.getUint16(o, true); o += 2;
        var out = {};
        function has(bit) { return (flags & (1 << bit)) !== 0; }
        function left(k) { return o + k <= n; }
        if (!has(0) && left(2)) { out.speed = dv.getUint16(o, true) / 100; o += 2; }
        if (has(1) && left(2)) { o += 2; }
        if (has(2) && left(2)) { out.cadence = dv.getUint16(o, true) / 2; o += 2; }
        if (has(3) && left(2)) { o += 2; }
        if (has(4) && left(3)) { o += 3; }
        if (has(5) && left(2)) { o += 2; }
        if (has(6) && left(2)) { out.power = dv.getInt16(o, true); o += 2; }
        if (has(7) && left(2)) { o += 2; }
        if (has(8) && left(4)) { o += 4; }
        if (has(9) && left(1)) { out.hr = dv.getUint8(o); o += 1; }
        var st = this.state;
        if (out.speed !== undefined) st.speed = out.speed;
        if (out.power !== undefined) st.power = out.power;
        if (out.cadence !== undefined) st.cadence = out.cadence;
        if (out.hr !== undefined) st.hr = out.hr;
        st.lastAt = Date.now();
        this.emit();
      } catch (e) { console.warn('[bt] IBD', e); }
    },
    _parseCPS: function (dv) {
      try {
        if (dv.byteLength < 3) return;
        var flags = dv.getUint16(0, true);
        if (flags & 1) {
          var p = dv.getInt16(2, true);
          this.state.power = p;
          this.state.lastAt = Date.now();
          this.emit();
        }
      } catch (e) { }
    },
    _parseCSC: function (dv) {
      try {
        var flags = dv.getUint8(0), o = 1;
        if ((flags & 1) && dv.byteLength >= o + 6) o += 6;
        if (flags & 2 && dv.byteLength >= o + 4) {
          var revs = dv.getUint16(o, true);
          var t = dv.getUint16(o + 2, true); /* 1/1024 s */
          var prev = this._crank;
          this._crank = { revs: revs, t: t };
          if (prev) {
            var dr = (revs - prev.revs) & 0xffff;
            var dt = ((t - prev.t) & 0xffff) / 1024;
            if (dt > 0.2 && dt < 20 && dr < 60) {
              this.state.cadence = Math.round((dr * 60) / dt);
              this.state.lastAt = Date.now();
              this.emit();
            }
          }
        }
      } catch (e) { }
    },
    _parseHR: function (dv) {
      try {
        var flags = dv.getUint8(0), v = 0;
        if (flags & 1) v = dv.getUint16(1, true); else v = dv.getUint8(1);
        this.state.hr = v;
        this.state.hrAt = Date.now();
        this.state.hrSource = this._hrOnly ? 'ble-ceinture' : 'ble';
        this.state.lastAt = Date.now();
        this.emit();
      } catch (e) { }
    },
    /* FE-C : pages 16 (général) et 25 (spécifique home trainer) */
    _parseFEC: function (dv) {
      if (!App.fec) return;
      var bytes = [];
      for (var i = 0; i < dv.byteLength; i++) bytes.push(dv.getUint8(i));
      var msg = App.fec.parse(bytes);
      if (!msg) return;
      var st = this.state, changed = false;
      if (msg.page === 25) {
        if (msg.power != null) { st.power = msg.power; changed = true; }
        if (msg.cadence != null) { st.cadence = msg.cadence; changed = true; }
      } else if (msg.page === 16) {
        if (msg.speed != null) { st.speed = msg.speed; changed = true; }
        if (msg.hr != null) { st.hr = msg.hr; changed = true; }
      }
      if (changed) { st.lastAt = Date.now(); this.emit(); }
    },

    explain: function (e) {
      var msg;
      if (!e) msg = 'Connexion impossible';
      else if (e.name === 'NotFoundError') msg = 'Aucun appareil sélectionné';
      else if (e.name === 'SecurityError') msg = "Bluetooth bloqué par le navigateur ou l'aperçu — ouvrez l'app dans un onglet dédié";
      else if (e.name === 'NotAllowedError') msg = 'Autorisation Bluetooth refusée';
      else if (e.name === 'NetworkError') msg = 'Connexion perdue — rapprochez-vous du home trainer et réessayez';
      else if (/no services|not found/i.test(e.message || '')) msg = "Cet appareil n'expose ni FTMS ni FE-C : utilisez le mode simulé";
      else msg = 'Bluetooth : ' + (e.message || e.name);
      App.ui.toast(msg, 'danger', 5200);
    }
  };
})();

