/* ==========================================================================
   ride.js — Mode GPX : carte, profil, position virtuelle, moteur de sortie
   ========================================================================== */
(function () {
  'use strict';
  var App = window.App;
  var OSM = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

  var openToken = 0;

  App.screens.ride = {
    render: function (view, params) {
      if (App.rideSession && App.rideSession.active) return mountSession(view, App.rideSession);
      if (params && params.routeId) { openRoute(+params.routeId, view, params.startAt); return; }
      return renderPicker(view);
    }
  };

  /* ====================================================== choix de la trace */
  function renderPicker(view) {
    var routes = App.state.routes || [];
    view.innerHTML =
      '<div class="page-head">' +
        '<div><h1>Rouler sur mes traces</h1>' +
          '<p class="sub">Importez un GPX, puis avancez sur la trace à la vitesse de votre home trainer — ou à une vitesse manuelle ou simulée.</p></div>' +
        '<div class="head-actions">' +
          '<button class="btn btn-ghost" id="pk-demo">' + App.icon('zap', 16) + ' Trace de démonstration</button>' +
        '</div>' +
      '</div>' +

      '<div class="upload-row">' +
        '<div class="dropzone" id="pk-drop">' +
          '<div class="dz-ic">' + App.icon('upload', 22) + '</div>' +
          '<b>Glissez vos fichiers GPX ici</b>' +
          '<small>ou cliquez pour parcourir · .gpx · plusieurs fichiers acceptés</small>' +
          '<input type="file" id="pk-file" accept=".gpx,.xml,application/gpx+xml" multiple hidden>' +
        '</div>' +
        '<div class="card info-card">' +
          '<h3>Comment ça marche</h3>' +
          '<ul class="info-list">' +
            '<li>' + App.icon('route', 15) + '<span>La trace est stockée dans l\'application : vous la retrouvez à chaque session, sans la réimporter.</span></li>' +
            '<li>' + App.icon('gauge', 15) + '<span>La pente réelle du parcours module l\'effort affiché (pente actuelle, distance restante, arrivée estimée).</span></li>' +
            '<li>' + App.icon('bt', 15) + '<span>Un capteur FTMS pilote la vitesse. Sinon, les modes Manuel et Simulé prennent le relais.</span></li>' +
          '</ul>' +
        '</div>' +
      '</div>' +

      '<div class="section-head"><h2>Mes traces (' + routes.length + ')</h2>' +
        '<span class="link" data-go="routes">Gérer la bibliothèque ' + App.icon('right', 13) + '</span></div>' +
      (routes.length
        ? '<div class="route-grid">' + routes.map(routeCard).join('') + '</div>'
        : '<div class="card"><div class="empty"><div class="ic-wrap">' + App.icon('map', 24) + '</div>' +
            '<h3>Aucune trace pour l\'instant</h3>' +
            '<p>Importez un fichier GPX (sortie Strava, Garmin, Komoot…) ou chargez la trace de démonstration pour essayer le mode GPX tout de suite.</p>' +
            '<div style="display:flex;gap:8px;margin-top:4px">' +
            '<button class="btn btn-sm btn-primary" id="pk-file2">Choisir un fichier</button></div></div></div>');

    var drop = view.querySelector('#pk-drop');
    var input = view.querySelector('#pk-file');
    drop.addEventListener('click', function () { input.click(); });
    input.addEventListener('change', function () {
      if (input.files && input.files.length) doImport(input.files, view, drop);
    });
    ['dragenter', 'dragover'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); });
    });
    drop.addEventListener('drop', function (e) {
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) doImport(e.dataTransfer.files, view, drop);
    });

    var demoBtns = [view.querySelector('#pk-demo')];
    demoBtns.forEach(function (b) {
      if (!b) return;
      b.addEventListener('click', function () { importDemo(view, b); });
    });
    var f2 = view.querySelector('#pk-file2');
    if (f2) f2.addEventListener('click', function () { input.click(); });

    view.querySelectorAll('[data-go]').forEach(function (b) {
      b.addEventListener('click', function () { App.go(b.dataset.go); });
    });
    view.querySelectorAll('[data-start]').forEach(function (b) {
      b.addEventListener('click', function () { App.go('ride', { routeId: +b.dataset.start }); });
    });
    view.querySelectorAll('[data-del]').forEach(function (b) {
      b.addEventListener('click', async function (e) {
        e.stopPropagation();
        var id = +b.dataset.del;
        var ok = await App.ui.confirm('Supprimer cette trace ?', 'Elle disparaîtra de la bibliothèque. Vos sorties passées restent dans l\'historique.', 'Supprimer', true);
        if (!ok) return;
        await App.api('delete_route', { id: id });
        await App.refreshRoutes();
        App.ui.toast('Trace supprimée');
        App.rerender();
      });
    });
  }

  function routeCard(r) {
    var prof = null;
    try { prof = r.profile ? JSON.parse(r.profile) : null; } catch (e) { prof = null; }
    return '<div class="route-card">' +
      '<div class="rc-body">' +
        '<div class="rc-head"><h3>' + App.esc(r.name) + '</h3>' +
          (r.has_elevation ? '<span class="badge orange">D+ ' + App.fmt.int(r.elev_gain) + ' m</span>' : '<span class="badge">Sans altimétrie</span>') +
        '</div>' +
        '<div class="rc-meta">' +
          '<span><b>' + App.fmt.km(r.distance_m) + '</b> km</span>' +
          '<span><b>' + App.fmt.int(r.point_count) + '</b> pts</span>' +
          '<span style="color:var(--tx-3)">' + App.fmt.date(r.created_at) + '</span>' +
        '</div>' +
        '<div class="rc-spark">' + App.ui.sparkline(prof) + '</div>' +
      '</div>' +
      '<div class="rc-actions">' +
        '<button class="btn btn-primary btn-sm" style="flex:1" data-start="' + r.id + '">' + App.icon('play', 14) + ' Rouler</button>' +
        '<button class="btn btn-sm btn-ghost btn-icon" data-del="' + r.id + '" title="Supprimer">' + App.icon('trash', 15) + '</button>' +
      '</div>' +
    '</div>';
  }

  async function doImport(files, view, drop) {
    if (!App.importGPX) return;
    var prev = drop.querySelector('b');
    var old = prev ? prev.textContent : '';
    if (prev) prev.textContent = 'Import en cours…';
    var res = await App.importGPX(files);
    if (prev) prev.textContent = old;
    if (res.added) App.rerender();
  }

  async function importDemo(view, btn) {
    btn.disabled = true;
    var old = btn.innerHTML;
    btn.innerHTML = 'Génération…';
    try {
      var route = App.geo.parseGPX(App.geo.demoGPX(), 'Démo · Col de la Croix');
      await App.saveParsedRoute(route, 'demo-col-de-la-croix.gpx');
      await App.refreshRoutes();
      App.ui.toast('Trace de démonstration importée');
      App.rerender();
    } catch (e) {
      console.error(e);
      App.ui.toast('Impossible de générer la démo', 'danger');
      btn.innerHTML = old; btn.disabled = false;
    }
  }

  /* ============================================================ chargement */
  function openRoute(id, view, startAt) {
    var token = ++openToken;
    view.innerHTML = '<div style="padding:80px 0;text-align:center;color:var(--tx-3)">Chargement de la trace…</div>';
    App.api('get_route', { id: id }).then(function (res) {
      if (token !== openToken) return;
      var row = App.one(res);
      if (!row) { App.ui.toast('Trace introuvable', 'danger'); App.go('ride'); return; }
      var route;
      try { route = App.geo.fromTrackJSON(row.track, row); }
      catch (e) { console.error(e); App.ui.toast('Trace illisible', 'danger'); App.go('ride'); return; }
      if (!route.total || route.pts.length < 2) { App.ui.toast('Trace vide', 'danger'); App.go('ride'); return; }
      startSession(route, row, startAt);
      App.go('ride');
    }).catch(function (e) {
      if (token !== openToken) return;
      console.error(e);
      App.ui.toast('Impossible de charger la trace', 'danger');
      App.go('ride');
    });
  }

  function startSession(route, row, startAt) {
    var connected = App.bt.state.connected;
    var from = Math.max(0, Math.min(route.total, Number(startAt) || 0));
    if (route.total - from < 200) from = 0;
    App.rideSession = {
      active: true, paused: false, finished: false, view: null,
      route: route, meta: row || {},
      startAt: from,
      d: from, elapsed: 0, moving: 0, speed: 0, grade: 0, power: null, cadence: null, hr: null,
      source: connected ? 'sensor' : 'sim',
      baseSpeed: 22, simPower: 170, followGrade: true,
      sumPower: 0, nPower: 0, maxPower: 0, sumCad: 0, nCad: 0,
      gain: 0, loss: 0, lastEle: null,
      startedAt: new Date().toISOString(),
      raf: 0, lastTs: 0, lastUi: 0, lastMap: 0, lastProf: 0,
      map: null, marker: null, markerEl: null, done: null, latlngs: null,
      canvas: null, profile: null, pMin: 0, pMax: 0, unsub: null,
      samples: [], lastSampleAt: -1,
      trainerSim: true, lastSimAt: 0, lastSimGrade: null
    };
  }

  /* ================================================================ session */
  function mountSession(view, s) {
    s.view = view;
    var r = s.route;
    var hasEle = r.hasEle;

    view.innerHTML =
      '<div class="ride">' +
        '<div class="ride-col">' +
          '<div class="card map-card">' +
            '<div id="ride-map"></div>' +
            '<div class="map-mode" role="group" aria-label="Fond de carte">' +
              '<button type="button" data-mapmode="tiles" class="on">Carte</button>' +
              '<button type="button" data-mapmode="plain">Tracé</button>' +
            '</div>' +
            '<div class="map-badges">' +
              '<div class="map-badge"><b id="rb-grade">0,0</b>% pente</div>' +
              '<div class="map-badge"><b id="rb-alt">' + (hasEle ? App.fmt.int(r.minEle) : '—') + '</b>m alt.</div>' +
              '<div class="map-badge" id="rb-src">Simulé</div>' +
              (s.startAt > 0 ? '<div class="map-badge" id="rb-start">Départ km ' + App.fmt.dec(s.startAt / 1000, 1) + '</div>' : '') +
            '</div>' +
          '</div>' +

          '<div class="hud">' +
            '<div class="hud-cell power"><div class="k">Puissance <span class="tag" id="hz-tag">simulée</span></div>' +
              '<div class="hud-v"><span id="hz-power">—</span><i>W</i></div>' +
              '<div class="hud-sub" id="hz-pow-sub"><span id="hz-pow-pct">—</span> % FTP' +
                '<span class="sep">·</span> <span id="hz-pow-wkg">—</span> W/kg' +
                '<span class="zn" id="hz-pow-zone">Z—</span></div></div>' +
            '<div class="hud-cell"><div class="k">Cadence</div>' +
              '<div class="hud-v"><span id="hz-cad">—</span><i>rpm</i></div></div>' +
            '<div class="hud-cell hr"><div class="k">' + App.icon('heart', 11) + ' FC</div>' +
              '<div class="hud-v"><span id="hz-hr">—</span><i>bpm</i></div></div>' +
            '<div class="hud-cell"><div class="k">Vitesse</div>' +
              '<div class="hud-v"><span id="hz-speed">0,0</span><i>km/h</i></div></div>' +
            '<div class="hud-cell grade" id="hz-grade-cell"><div class="k">Pente</div>' +
              '<div class="hud-v"><span id="hz-grade">0,0</span><i>%</i></div></div>' +
          '</div>' +

          '<div class="card profile-card">' +
            '<div class="pc-head"><span class="t">Profil altimétrique</span>' +
              '<span class="hint" id="pr-hover">' + (hasEle ? 'survolez le profil' : 'trace sans altimétrie') + '</span></div>' +
            '<canvas id="ride-profile"></canvas>' +
          '</div>' +

          '<div class="metric-strip">' +
            '<div class="ms"><div class="k">' + (s.startAt > 0 ? 'Position' : 'Parcouru') + '</div><div class="v"><span id="m-dist">0,00</span><small>km</small></div></div>' +
            '<div class="ms"><div class="k">Restant</div><div class="v"><span id="m-rem">' + App.fmt.dec1(r.total / 1000) + '</span><small>km</small></div></div>' +
            '<div class="ms"><div class="k">Arrivée estimée</div><div class="v"><span id="m-eta">—</span></div></div>' +
            '<div class="ms"><div class="k">D+</div><div class="v"><span id="m-gain">0</span><small>m</small></div></div>' +
            '<div class="ms"><div class="k">D−</div><div class="v"><span id="m-loss">0</span><small>m</small></div></div>' +
            '<div class="ms"><div class="k">Durée</div><div class="v"><span id="m-time">0:00</span></div></div>' +
          '</div>' +
        '</div>' +

        '<aside class="ride-side">' +
          '<div class="card side-card">' +
            '<div class="ride-title">' + App.esc(r.name) + '</div>' +
            '<div class="ride-title-sub">' + App.fmt.dec1(r.total / 1000) + ' km' +
              (hasEle ? ' · D+ ' + App.fmt.int(r.gain) + ' m' : ' · sans altimétrie') + '</div>' +
            '<div class="ctrls-row" style="margin-top:14px">' +
              '<button class="btn btn-primary" id="r-pause">' + App.icon('pause', 16) + ' Pause</button>' +
              '<button class="btn" id="r-stop">' + App.icon('flag', 16) + ' Terminer</button>' +
              '<button class="btn btn-ghost" id="r-focus" title="Plein écran (F)">' + App.icon('expand', 16) + '</button>' +
            '</div>' +
          '</div>' +

          '<div class="card side-card">' +
            '<h3>Source de vitesse</h3>' +
            '<div class="seg block" id="src-seg">' +
              '<button data-src="sim"' + (s.source === 'sim' ? ' class="on"' : '') + '>Simulé</button>' +
              '<button data-src="manual"' + (s.source === 'manual' ? ' class="on"' : '') + '>Manuel</button>' +
              '<button data-src="sensor"' + (s.source === 'sensor' ? ' class="on"' : '') + '>Capteur</button>' +
            '</div>' +
            '<div id="src-body" style="margin-top:14px"></div>' +
          '</div>' +

          '<div class="card side-card">' +
            '<h3>Capteur</h3>' +
            '<div id="live-body"></div>' +
          '</div>' +
        '</aside>' +
      '</div>';

    var $ = function (id) { return view.querySelector('#' + id); };

    /* --- carte --- */
    initMap(s, $('ride-map'));
    if (s.startAt > 0) {
      updateMap(s);
      App.ui.toast('Départ au kilomètre ' + App.fmt.dec(s.startAt / 1000, 2) + ' — ' +
        App.fmt.dec((r.total - s.startAt) / 1000, 1) + ' km restants', 'info', 3600);
    }

    /* --- profil --- */
    s.canvas = $('ride-profile');
    s.profile = App.geo.sampleProfile(r, 300);
    s.pMin = hasEle ? r.minEle : 0;
    s.pMax = hasEle ? r.maxEle : 100;
    drawProfile(s);
    bindProfileHover(s, $('pr-hover'));

    var onResize = function () { drawProfile(s); if (s.map) s.map.invalidateSize(); };
    window.addEventListener('resize', onResize);

    /* --- contrôles --- */
    $('r-pause').addEventListener('click', function () { togglePause(s); });
    App._rideSession = s;
    [].forEach.call(view.querySelectorAll('[data-mapmode]'), function (b) {
      b.addEventListener('click', function () { setMapMode(b.getAttribute('data-mapmode')); });
    });
    applyMapMode(mapMode(), s);
    var fb = $('r-focus');
    if (fb) fb.addEventListener('click', function () { setFocus(!document.body.classList.contains('focus')); });

    function setFocus(on) {
      document.body.classList.toggle('focus', !!on);
      try { localStorage.setItem('gpxTrainer.focus', on ? '1' : '0'); } catch (e) { }
      var chip = view.querySelector('#r-focus-exit');
      if (on && !chip) {
        view.insertAdjacentHTML('beforeend',
          '<button class="focus-exit" id="r-focus-exit">' + App.icon('x', 15) + ' Quitter le plein écran <span style="opacity:.6">(F)</span></button>');
        chip = view.querySelector('#r-focus-exit');
        if (chip) chip.addEventListener('click', function () { setFocus(false); });
      } else if (!on && chip) {
        chip.remove();
      }
      if (s.map) setTimeout(function () { try { s.map.invalidateSize(); } catch (e) { } }, 60);
      setTimeout(function () { if (s.view) paint(s, performance.now(), true); }, 30);
    }
    s.setFocus = setFocus;
    try { if (localStorage.getItem('gpxTrainer.focus') === '1') setFocus(true); } catch (e) { }
    $('r-stop').addEventListener('click', function () { askFinish(s); });
    view.querySelectorAll('#src-seg button').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.dataset.src === 'sensor' && !App.bt.state.connected) {
          App.ui.toast('Connectez un capteur pour utiliser cette source', 'info');
          App.ui.deviceModal();
          return;
        }
        s.source = b.dataset.src;
        view.querySelectorAll('#src-seg button').forEach(function (x) { x.classList.toggle('on', x === b); });
        renderSource(s);
        paint(s, performance.now(), true);
      });
    });
    renderSource(s);
    renderLive(s);

    var onKey = function (e) {
      if (e.target && /input|textarea|select/i.test(e.target.tagName)) return;
      if (e.code === 'Space') { e.preventDefault(); togglePause(s); }
      if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setFocus(!document.body.classList.contains('focus'));
      }
      if (e.key === 'Escape' && !document.querySelector('.modal-back')) {
        if (document.body.classList.contains('focus')) { e.preventDefault(); setFocus(false); return; }
        askFinish(s);
      }
    };
    document.addEventListener('keydown', onKey);

    s.unsub = App.bt.subscribe(function () {
      var lb = view.querySelector('#live-body');
      if (lb) renderLive(s);
      if (s.source === 'sensor') { var sb = view.querySelector('#src-body'); if (sb) renderSource(s, true); }
    });

    s.lastTs = 0;
    s.raf = requestAnimationFrame(function (ts) { loop(ts, s); });
    paint(s, performance.now(), true);

    /* --- nettoyage --- */
    return function cleanup() {
      openToken++;
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      if (s.unsub) { try { s.unsub(); } catch (e) { } s.unsub = null; }
      if (s.raf) cancelAnimationFrame(s.raf);
      s.raf = 0;
      if (s.map) { try { s.map.remove(); } catch (e) { } s.map = null; }
      document.body.classList.remove('focus');
      if (s.active) {
        s.active = false;
        if (App.rideSession === s) App.rideSession = null;
        if (App.bt.state.connected) { try { App.bt.stopControl(); } catch (e) { } }
        if (s.d > 200) saveSession(s, true);
      }
    };
  }

  function togglePause(s) {
    if (s.finished) return;
    s.paused = !s.paused;
    s.lastTs = 0;
    var b = s.view && s.view.querySelector('#r-pause');
    if (b) {
      b.innerHTML = s.paused ? App.icon('play', 16) + ' Reprendre' : App.icon('pause', 16) + ' Pause';
      b.classList.toggle('btn-primary', !s.paused);
    }
    App.ui.toast(s.paused ? 'Sortie en pause' : 'Reprise', 'info', 1400);
  }

  /* ------------------------------------------------------------- rendu UI */
  function renderSource(s, keepValues) {
    var body = s.view.querySelector('#src-body');
    if (!body) return;
    var html = '';
    if (s.source === 'sim') {
      html =
        '<div class="slider-row"><span>Puissance simulée</span><b id="src-val">' + Math.round(s.simPower) + '<small> W</small></b></div>' +
        '<input type="range" id="src-range" min="70" max="420" step="5" value="' + s.simPower + '">' +
        '<div class="note" style="margin-top:8px">' + App.icon('info', 13) +
          '<span>La vitesse est calculée à partir de cette puissance, de la pente et de votre poids (' +
          App.fmt.dec1(App.state.settings.weight) + ' kg + vélo). Aucun capteur nécessaire.</span></div>';
    } else if (s.source === 'manual') {
      html =
        '<div class="slider-row"><span>Vitesse de base</span><b id="src-val">' + App.fmt.dec1(s.baseSpeed) + '<small> km/h</small></b></div>' +
        '<input type="range" id="src-range" min="6" max="46" step="0.5" value="' + s.baseSpeed + '">' +
        '<label class="check" style="margin-top:10px"><input type="checkbox" id="src-follow"' + (s.followGrade ? ' checked' : '') + '>' +
          ' Adapter la vitesse à la pente</label>' +
        '<div class="note" style="margin-top:8px">' + App.icon('info', 13) +
          '<span>Vitesse fixe, réduite dans les montées et accélérée en descente si l\'option est active.</span></div>';
    } else {
      if (App.bt.state.connected) {
        html = '<div class="dev-item"><span class="ok">' + App.icon('bt', 15) + '</span>' +
          '<div style="flex:1"><b>' + App.esc(App.bt.state.name) + '</b>' +
          '<div style="color:var(--tx-3);font-size:11px">' + (App.bt.fresh('speed') != null ? 'Vitesse reçue' : 'En attente de données…') + '</div></div></div>' +
          '<div class="note" style="margin-top:10px">' + App.icon('info', 13) +
          '<span>La vitesse affichée par le home trainer fait avancer la position sur la trace.</span></div>';
      } else {
        html = '<div class="note">' + App.icon('alert', 14) + '<span>Aucun capteur connecté.</span></div>' +
          '<button class="btn btn-block btn-sm" style="margin-top:10px" id="src-connect">' + App.icon('bt', 15) + ' Connecter un capteur</button>';
      }
    }
    body.innerHTML = html;

    if (App.bt.state.connected && !App.bt.state.erg) {
      body.insertAdjacentHTML('beforeend',
        '<label class="check" style="margin-top:12px"><input type="checkbox" id="src-trainer"' + (s.trainerSim ? ' checked' : '') + '>' +
          ' Piloter la résistance du home trainer</label>' +
        '<div class="note" style="margin-top:6px">' + App.icon('info', 13) +
          '<span>La pente de la trace est envoyée au home trainer : plus la pente est forte, plus le pédalage est dur. ' +
          'Cela fonctionne aussi à travers BikeControl, si c\'est lui qui est appairé.</span></div>');
      var tr = body.querySelector('#src-trainer');
      if (tr) tr.addEventListener('change', function () {
        s.trainerSim = tr.checked;
        s.lastSimGrade = null;
        if (!tr.checked && App.bt.state.connected) App.bt.stopControl();
      });
    }

    var range = body.querySelector('#src-range');
    if (range) {
      App.ui.rangeFill(range);
      range.addEventListener('input', function () {
        var v = parseFloat(range.value);
        if (s.source === 'sim') { s.simPower = v; body.querySelector('#src-val').innerHTML = Math.round(v) + '<small> W</small>'; }
        else { s.baseSpeed = v; body.querySelector('#src-val').innerHTML = App.fmt.dec1(v) + '<small> km/h</small>'; }
        App.ui.rangeFill(range);
      });
    }
    var follow = body.querySelector('#src-follow');
    if (follow) follow.addEventListener('change', function () { s.followGrade = follow.checked; });
    var cb = body.querySelector('#src-connect');
    if (cb) cb.addEventListener('click', function () { App.ui.deviceModal(); });

    var badge = s.view.querySelector('#rb-src');
    if (badge) badge.textContent = s.source === 'sim' ? 'Simulé' : s.source === 'manual' ? 'Manuel' : 'Capteur';
  }

  function renderLive(s) {
    var body = s.view && s.view.querySelector('#live-body');
    if (!body) return;
    var st = App.bt.state;
    if (!st.connected) {
      body.innerHTML = '<div class="note">' + App.icon('bt', 14) + '<span>Aucun capteur. L\'application fonctionne sans : utilisez le mode simulé ou manuel.</span></div>' +
        '<button class="btn btn-block btn-sm" style="margin-top:10px" id="live-connect">Connecter</button>';
      var b = body.querySelector('#live-connect');
      if (b) b.addEventListener('click', function () { App.ui.deviceModal(); });
      return;
    }
    var pw = App.bt.fresh('power'), cad = App.bt.fresh('cadence'), hr = App.bt.fresh('hr');
    body.innerHTML =
      '<div class="dev-item" style="margin-bottom:10px"><span class="ok">' + App.icon('bt', 15) + '</span>' +
        '<div style="flex:1;min-width:0"><b style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + App.esc(st.name) + '</b>' +
        '<div style="color:var(--tx-3);font-size:11px">' + (st.services.length ? App.esc(st.services.join(' · ')) : 'connecté') + '</div></div></div>' +
      '<div class="row-between" style="font-size:12px;color:var(--tx-2);padding:4px 0"><span>Puissance</span><b class="mono-num" style="font-size:16px">' + (pw != null ? Math.round(pw) + ' W' : '—') + '</b></div>' +
      '<div class="row-between" style="font-size:12px;color:var(--tx-2);padding:4px 0"><span>Cadence</span><b class="mono-num" style="font-size:16px">' + (cad != null ? Math.round(cad) + ' rpm' : '—') + '</b></div>' +
      (hr != null ? '<div class="row-between" style="font-size:12px;color:var(--tx-2);padding:4px 0"><span>Fréquence cardiaque</span><b class="mono-num" style="font-size:16px">' + Math.round(hr) + ' bpm</b></div>' : '') +
      '<button class="btn btn-block btn-sm btn-ghost" style="margin-top:10px" id="live-disconnect">Déconnecter</button>';
    var d = body.querySelector('#live-disconnect');
    if (d) d.addEventListener('click', function () { App.bt.disconnect(); renderLive(s); renderSource(s); });
  }

  /* ------------------------------------------------------------- moteur */
  function mass() { return (App.state.settings.weight || 75) + 7; }

  function speedFromPower(P, grade) {
    var m = mass(), g = 9.81, Crr = 0.0045, CdA = 0.42, rho = 1.225;
    var th = Math.atan(grade / 100);
    var a = m * g * Math.sin(th) + Crr * m * g * Math.cos(th);
    var b = 0.5 * rho * CdA;
    var lo = 0, hi = 30;
    for (var i = 0; i < 36; i++) {
      var mid = (lo + hi) / 2;
      if (a * mid + b * mid * mid * mid < P) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  }
  function gradeFactor(grade) {
    return Math.max(0.42, Math.min(1.75, 1 / (1 + grade * 0.075)));
  }

  function simulate(s, dt) {
    if (s.paused || s.finished) return;
    var p = App.geo.pointAt(s.route, s.d);
    var grade = p ? p.grade : 0;
    var v = 0;
    var sp = App.bt.fresh('speed');

    if (s.source === 'sensor' && sp != null) v = sp / 3.6;
    else if (s.source === 'sim') v = speedFromPower(s.simPower, grade);
    else { v = s.baseSpeed / 3.6; if (s.followGrade) v *= gradeFactor(grade); }

    if (!isFinite(v) || v < 0) v = 0;
    v = Math.min(v, 25);

    var tau = v > s.speed + 1 ? 1.6 : 0.8;
    var a = 1 - Math.exp(-dt / tau);
    s.speed += (v - s.speed) * a;
    if (s.speed < 0.03) s.speed = 0;

    s.elapsed += dt;
    s.grade = grade;

    var pw = App.bt.fresh('power');
    if (pw == null && s.source === 'sim') pw = s.simPower;
    s.power = pw;
    s.cadence = App.bt.fresh('cadence');
    s.hr = App.bt.fresh('hr');

    if (pw != null) { s.sumPower += pw * dt; s.nPower += dt; if (pw > s.maxPower) s.maxPower = pw; }
    if (s.cadence != null) { s.sumCad += s.cadence * dt; s.nCad += dt; }

    var dist = s.speed * dt;
    if (dist > 0) {
      s.moving += dt;
      s.d += dist;
      var np = App.geo.pointAt(s.route, s.d);
      if (np && np.ele != null) {
        if (s.lastEle != null) {
          var de = np.ele - s.lastEle;
          if (de > 0) s.gain += de; else s.loss -= de;
        }
        s.lastEle = np.ele;
      }
      if (s.d >= s.route.total) { s.d = s.route.total; s.finished = true; onRouteEnd(s); }
    }

    sample(s);
  }

  /* Un échantillon par seconde pour l'export .fit (et la miniature d'historique) */
  function sample(s) {
    if (!s.samples) s.samples = [];
    if (s.lastSampleAt == null) s.lastSampleAt = -1;
    var at = Math.floor(s.moving);
    if (at === s.lastSampleAt) return;
    if (s.lastSampleAt >= 0 && at < s.lastSampleAt) return;
    s.lastSampleAt = at;
    if (s.samples.length >= 7200) return;
    var p = App.geo.pointAt(s.route, s.d);
    s.samples.push({
      t: Math.round(Date.now() / 1000),
      d: Math.round((s.d - (s.startAt || 0)) * 10) / 10,
      spd: Math.round(s.speed * 100) / 100,
      p: s.power != null ? Math.round(s.power) : null,
      cad: s.cadence != null ? Math.round(s.cadence) : null,
      hr: s.hr != null ? Math.round(s.hr) : null,
      lat: p ? Math.round(p.lat * 1e6) / 1e6 : null,
      lon: p ? Math.round(p.lon * 1e6) / 1e6 : null,
      ele: p && p.ele != null ? Math.round(p.ele * 10) / 10 : null,
      gr: p ? Math.round((p.grade || 0) * 10) / 10 : null
    });
  }

  function loop(ts, s) {
    if (!s.active || s.view !== (document.getElementById('view'))) return;
    if (!s.lastTs) s.lastTs = ts;
    var dt = (ts - s.lastTs) / 1000;
    s.lastTs = ts;
    if (dt < 0) dt = 0;
    if (dt > 0.45) dt = 0.45;
    simulate(s, dt);
    followTrainer(s, ts);
    if (ts - s.lastUi > 100) { paint(s, ts); s.lastUi = ts; }
    s.raf = requestAnimationFrame(function (t) { loop(t, s); });
  }

  /* Envoie la pente au home trainer (FTMS 0x11, ou page 51 en FE-C) */
  function followTrainer(s, ts) {
    if (!s.trainerSim || s.paused || s.finished) return;
    if (!App.bt.state.connected || App.bt.state.erg) return;
    if (ts - s.lastSimAt < 2500) return;
    if (s.lastSimGrade != null && Math.abs(s.grade - s.lastSimGrade) < 0.5) return;
    s.lastSimAt = ts;
    s.lastSimGrade = s.grade;
    try { Promise.resolve(App.bt.setSimulation(s.grade, 0.0045, 0.42)).catch(function () { }); } catch (e) { }
  }

  /* Repères sous la puissance : %FTP, W/kg et zone — lisibles d'un coup d'œil */
  function paintPowerRepères(s, q) {
    var ftp = (App.state.settings && App.state.settings.ftp) || 250;
    var pct = q('hz-pow-pct'), wkg = q('hz-pow-wkg'), zn = q('hz-pow-zone');
    if (s.power == null) {
      if (pct) pct.textContent = '—';
      if (wkg) wkg.textContent = '—';
      if (zn) { zn.textContent = 'Z—'; zn.style.color = ''; zn.style.background = ''; }
      return;
    }
    var p = s.power / ftp;
    var z = App.zoneOf(p);
    if (pct) pct.textContent = Math.round(p * 100);
    if (wkg) wkg.textContent = String(App.wkg(s.power)).replace('.', ',');
    if (zn) {
      zn.textContent = 'Z' + z;
      zn.style.color = App.zoneColor(p);
      zn.style.background = 'rgba(255,255,255,.06)';
    }
  }

  function hrZoneOf(bpm) {
    var prof = App.profile();
    var pct = bpm / (prof.hrMax || 190);
    if (pct < 0.60) return 1;
    if (pct < 0.70) return 2;
    if (pct < 0.80) return 3;
    if (pct < 0.90) return 4;
    return 5;
  }

  function paint(s, ts, force) {
    if (!s.view) return;
    var v = s.view;
    var q = function (id) { return v.querySelector('#' + id); };
    var el;
    el = q('hz-power'); if (el) el.textContent = s.power != null ? Math.round(s.power) : '—';
    el = q('hz-tag'); if (el) el.textContent = s.power == null ? '—' : (s.source === 'sim' ? 'simulée' : 'capteur');
    paintPowerRepères(s, q);
    el = q('hz-cad'); if (el) el.textContent = s.cadence != null ? Math.round(s.cadence) : '—';
    el = q('hz-hr'); if (el) el.textContent = s.hr != null ? Math.round(s.hr) : '—';
    var hrCell = v.querySelector('.hud-cell.hr');
    if (hrCell) {
      var hz = (s.hr != null) ? hrZoneOf(s.hr) : 0;
      hrCell.classList.remove('zone-1', 'zone-2', 'zone-3', 'zone-4', 'zone-5');
      if (hz) hrCell.classList.add('zone-' + hz);
    }
    el = q('hz-speed'); if (el) el.textContent = App.fmt.dec1(s.speed * 3.6);
    el = q('hz-grade'); if (el) el.textContent = App.fmt.dec1(s.grade);
    var gcell = q('hz-grade-cell');
    if (gcell) {
      gcell.classList.toggle('up', s.grade > 0.6);
      gcell.classList.toggle('down', s.grade < -0.6);
    }
    el = q('rb-grade'); if (el) el.textContent = App.fmt.dec1(s.grade);
    var cur = App.geo.pointAt(s.route, s.d);
    el = q('rb-alt'); if (el) el.textContent = cur && cur.ele != null ? App.fmt.int(cur.ele) : '—';

    el = q('m-dist'); if (el) el.textContent = App.fmt.dec(Math.max(0, s.d) / 1000, 2);
    var rem = Math.max(0, s.route.total - s.d);
    el = q('m-rem'); if (el) el.textContent = App.fmt.dec1(rem / 1000);
    el = q('m-gain'); if (el) el.textContent = App.fmt.int(s.gain);
    el = q('m-loss'); if (el) el.textContent = App.fmt.int(s.loss);
    el = q('m-time'); if (el) el.textContent = App.fmt.clock(s.moving);
    el = q('m-eta');
    if (el) el.textContent = (s.speed > 0.6 && rem > 0) ? App.fmt.clock(rem / s.speed) : (rem <= 0 ? '0:00' : '—');

    if (ts - s.lastProf > 180 || force) { drawProfile(s); s.lastProf = ts; }
    if (ts - s.lastMap > 320 || force) { updateMap(s); s.lastMap = ts; }
  }

  /* --------------------------------------------------------------- carte */
  var MAPMODE_KEY = 'gpxTrainer.mapmode';
  function mapMode() {
    try { return localStorage.getItem(MAPMODE_KEY) === 'plain' ? 'plain' : 'tiles'; } catch (e) { return 'tiles'; }
  }
  function applyMapMode(mode, s) {
    var card = document.querySelector('.map-card');
    if (!card) return;
    card.classList.toggle('no-tiles', mode === 'plain');
    if (mode === 'plain') card.classList.remove('tiles-failed');
    [].forEach.call(card.querySelectorAll('[data-mapmode]'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-mapmode') === mode);
    });
    if (s && s.map) setTimeout(function () { try { s.map.invalidateSize(); } catch (e) { } }, 60);
  }
  function setMapMode(mode) {
    try { localStorage.setItem(MAPMODE_KEY, mode); } catch (e) { }
    applyMapMode(mode, App._rideSession);
    App.ui.toast(mode === 'plain' ? 'Carte masquée · tracé seul' : 'Fond de carte OpenStreetMap', 'info', 1800);
  }

  function initMap(s, container) {
    if (!container || typeof L === 'undefined') {
      if (container) container.innerHTML = '<div style="display:grid;place-items:center;height:100%;color:var(--tx-3);font-size:12px;padding:20px;text-align:center">Carte indisponible (bibliothèque Leaflet non chargée).<br>Le profil et la progression restent actifs.</div>';
      return;
    }
    var ll = s.route.pts.map(function (p) { return [p.lat, p.lon]; });
    s.latlngs = ll;
    try {
      s.map = L.map(container, { zoomControl: true, attributionControl: true, preferCanvas: true, zoomSnap: 0.5 })
        .setView([ll[0][0], ll[0][1]], 13);
      var tiles = L.tileLayer(OSM, {
        maxZoom: 19,
        crossOrigin: true,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>'
      });
      /* Si les tuiles sont refusées (réseau, politique d'usage), on garde une
         carte lisible : tracé sur fond sobre, sans carreaux d'erreur. */
      var tileErrors = 0;
      tiles.on('tileerror', function () {
        tileErrors++;
        if (tileErrors < 4 || !s.map) return;
        try { s.map.removeLayer(tiles); } catch (e) { }
        container.classList.add('no-tiles', 'tiles-failed');
        App.ui.toast('Fond de carte indisponible — le tracé reste affiché', 'info', 3200);
      });
      tiles.addTo(s.map);
      L.polyline(ll, { color: '#55637c', weight: 5, opacity: 0.9, lineCap: 'round' }).addTo(s.map);
      s.done = L.polyline([], { color: '#c9f94f', weight: 5, opacity: 1, lineCap: 'round' }).addTo(s.map);
      var icon = L.divIcon({
        className: 'rider-icon',
        html: '<div class="rider-dot">' + App.icon('bike', 14) + '</div>',
        iconSize: [26, 26], iconAnchor: [13, 13]
      });
      s.marker = L.marker(ll[0], { icon: icon, zIndexOffset: 800 }).addTo(s.map);
      s.markerEl = s.marker.getElement() ? s.marker.getElement().firstChild : null;
      var b = L.latLngBounds(ll);
      s.map.fitBounds(b, { padding: [34, 34], maxZoom: 16 });
      setTimeout(function () { if (s.map) s.map.invalidateSize(); }, 160);
    } catch (e) {
      console.error('[error] map', e);
      container.innerHTML = '<div style="display:grid;place-items:center;height:100%;color:var(--tx-3);font-size:12px;padding:20px">Carte indisponible.</div>';
      s.map = null;
    }
  }

  function updateMap(s) {
    if (!s.map || !s.marker) return;
    var p = App.geo.pointAt(s.route, s.d);
    if (!p) return;
    var latlng = [p.lat, p.lon];
    s.marker.setLatLng(latlng);
    if (s.markerEl) s.markerEl.style.setProperty('--rot', Math.round(p.bearing) + 'deg');
    var arr = s.latlngs.slice(0, p.index + 1);
    arr.push(latlng);
    if (s.done) s.done.setLatLngs(arr.length > 1 ? arr : [latlng, latlng]);
    if (!s.map.getBounds().pad(-0.15).contains(latlng)) {
      s.map.panTo(latlng, { animate: true, duration: 0.5 });
    }
  }

  /* ------------------------------------------------------------- profil */
  function gradeColor(g) {
    if (g > 8) return '#ff5b3c';
    if (g > 4) return '#ff9f2e';
    if (g > 1) return '#f2d13c';
    if (g < -4) return '#3ad4ff';
    if (g < -1) return '#4aa8c8';
    return 'rgba(255,255,255,.42)';
  }

  function drawProfile(s) {
    var c = s.canvas;
    if (!c) return;
    var rect = c.getBoundingClientRect();
    if (!rect.width) return;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var W = Math.round(rect.width * dpr), H = Math.round(rect.height * dpr);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    var ctx = c.getContext('2d');
    ctx.clearRect(0, 0, W, H);
    var padX = 8 * dpr, padY = 8 * dpr;
    var total = s.route.total || 1;
    var mn = s.pMin, mx = s.pMax;
    var span = Math.max(12, mx - mn);
    function X(d) { return padX + (d / total) * (W - padX * 2); }
    function Y(e) { return H - padY - ((e - mn) / span) * (H - padY * 2); }

    /* aire */
    ctx.beginPath();
    ctx.moveTo(X(0), H - padY);
    for (var i = 0; i < s.profile.length; i++) {
      var p = s.profile[i];
      ctx.lineTo(X(p.d), Y(p.ele != null ? p.ele : mn));
    }
    ctx.lineTo(X(total), H - padY);
    ctx.closePath();
    var grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, 'rgba(201,249,79,.26)');
    grad.addColorStop(1, 'rgba(201,249,79,.02)');
    ctx.fillStyle = grad;
    ctx.fill();

    /* ligne colorée par pente */
    ctx.lineWidth = 2 * dpr;
    ctx.lineJoin = 'round';
    for (var k = 1; k < s.profile.length; k++) {
      var a = s.profile[k - 1], b = s.profile[k];
      if (a.ele == null || b.ele == null) continue;
      ctx.beginPath();
      ctx.moveTo(X(a.d), Y(a.ele));
      ctx.lineTo(X(b.d), Y(b.ele));
      ctx.strokeStyle = gradeColor(b.grade || 0);
      ctx.stroke();
    }

    /* repères km */
    var stepKm = total > 60000 ? 20 : total > 30000 ? 10 : total > 12000 ? 5 : 2;
    ctx.strokeStyle = 'rgba(255,255,255,.06)';
    ctx.lineWidth = 1 * dpr;
    for (var d = stepKm * 1000; d < total; d += stepKm * 1000) {
      ctx.beginPath(); ctx.moveTo(X(d), 0); ctx.lineTo(X(d), H); ctx.stroke();
    }

    /* curseur de position */
    var cur = App.geo.pointAt(s.route, s.d);
    if (cur) {
      var cx = X(s.d);
      ctx.strokeStyle = 'rgba(255,255,255,.22)';
      ctx.lineWidth = 1 * dpr;
      ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, H); ctx.stroke();
      if (cur.ele != null) {
        var cy = Y(cur.ele);
        ctx.beginPath(); ctx.arc(cx, cy, 4.5 * dpr, 0, Math.PI * 2);
        ctx.fillStyle = '#c9f94f'; ctx.fill();
        ctx.strokeStyle = '#0a0d13'; ctx.lineWidth = 2 * dpr; ctx.stroke();
      }
    }
  }

  function bindProfileHover(s, hint) {
    var c = s.canvas;
    if (!c) return;
    c.addEventListener('mousemove', function (e) {
      var rect = c.getBoundingClientRect();
      var f = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      var d = f * s.route.total;
      var p = App.geo.pointAt(s.route, d);
      if (!p) return;
      hint.textContent = App.fmt.dec1(d / 1000) + ' km' +
        (p.ele != null ? ' · ' + App.fmt.int(p.ele) + ' m · ' + (p.grade >= 0 ? '+' : '') + App.fmt.dec1(p.grade) + ' %' : '');
    });
    c.addEventListener('mouseleave', function () {
      hint.textContent = s.route.hasEle ? 'survolez le profil' : 'trace sans altimétrie';
    });
  }

  /* ------------------------------------------------------------- fin */
  function onRouteEnd(s) {
    if (s.view) {
      var b = s.view.querySelector('#r-pause');
      if (b) b.innerHTML = App.icon('check', 16) + ' Terminé';
    }
    App.ui.toast('Trace terminée — pensez à enregistrer', 'info', 4200);
    setTimeout(function () { if (s.active && s.finished) askFinish(s); }, 700);
  }

  function askFinish(s) {
    if (!s.active) return;
    var km = s.d / 1000;
    var dur = s.moving;
    var avg = s.nPower ? s.sumPower / s.nPower : null;
    var hrs = App.hrStats(s.samples);
    var finished = s.d >= s.route.total - 1;
    if (km < 0.15) {
      App.ui.confirm('Quitter la sortie ?', 'Moins de 150 m parcourus : la sortie ne sera pas enregistrée.', 'Quitter', true)
        .then(function (ok) { if (ok) exit(s, false); });
      return;
    }
    var body =
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;margin:14px 0 4px">' +
        stat('Distance', App.fmt.dec(km, 2) + ' km') +
        stat('Durée', App.fmt.clock(dur)) +
        stat('D+', App.fmt.int(s.gain) + ' m') +
        stat('Puissance moy.', avg != null ? Math.round(avg) + ' W' : '—') +
        stat('FC moyenne', hrs.avg != null ? hrs.avg + ' bpm' : '—') +
        stat('FC max', hrs.max != null ? hrs.max + ' bpm' : '—') +
      '</div>' +
      '<p style="margin-top:12px;font-size:12px;color:var(--tx-3)">La sortie sera ajoutée à votre historique.</p>';
    var actions = [];
    if (!finished) actions.push({ label: 'Continuer', onClick: function () { if (s.paused) togglePause(s); } });
    actions.push({ label: 'Enregistrer', kind: 'primary', onClick: function () { exit(s, true); } });
    if (s.samples && s.samples.length > 2) {
      actions.push({ label: 'Exporter .fit', kind: 'ghost', keepOpen: true, onClick: function () { exportSession(s); } });
    }
    actions.push({ label: 'Abandonner', kind: 'danger', onClick: function () { exit(s, false); } });
    App.ui.modal({
      title: finished ? 'Trace terminée' : 'Terminer la sortie ?',
      body: body, actions: actions
    });
  }

  function stat(k, v) {
    return '<div><div style="font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:var(--tx-3);font-weight:650">' +
      k + '</div><div class="mono-num" style="font-size:24px;font-weight:600">' + v + '</div></div>';
  }

  /* ------------------------------------------------------ résumé de séance */
  function powerStats(samples, ftp) {
    var ps = [], times = [];
    (samples || []).forEach(function (x) {
      if (!x) return;
      times.push(Number(x.t) || 0);
      ps.push(x.p != null && x.p > 0 ? x.p : 0);
    });
    if (!ps.length) return null;
    var np = 0, n30 = 0;
    for (var i = 0; i < ps.length; i++) {
      var s30 = 0;
      for (var j = Math.max(0, i - 29); j <= i; j++) s30 += ps[j];
      if (i >= 29) { np += Math.pow(s30 / 30, 4); n30 += 1; }
    }
    var best = 0;
    for (var k = 59; k < ps.length; k++) {
      var s60 = 0;
      for (var m = k - 59; m <= k; m++) s60 += ps[m];
      if (s60 / 60 > best) best = s60 / 60;
    }
    var z = [0, 0, 0, 0, 0, 0, 0], sec = 0;
    for (var a = 0; a < ps.length; a++) {
      var dt = 1;
      if (a + 1 < times.length) dt = Math.max(1, Math.min(5, times[a + 1] - times[a]));
      sec += dt;
      if (ps[a] > 0) z[App.zoneOf(ps[a] / ftp) - 1] += dt;
    }
    return { np: n30 ? Math.pow(np / n30, .25) : null, best1: best, zones: z, seconds: sec };
  }

  function zoneBar(sizes, colors, unit) {
    var tot = sizes.reduce(function (a, b) { return a + b; }, 0);
    if (!tot) return '<div class="sm-empty">Aucune donnée</div>';
    var bar = sizes.map(function (v, i) {
      return v > 0 ? '<i style="width:' + (v / tot * 100).toFixed(2) + '%;background:' + colors[i] + '" title="Z' + (i + 1) + ' · ' + Math.round(v / 60) + ' min"></i>' : '';
    }).join('');
    var leg = sizes.map(function (v, i) {
      if (v <= 0) return '';
      var txt = v >= 60 ? Math.round(v / 60) + ' min' : Math.round(v) + ' s';
      return '<span class="sm-zl"><b style="background:' + colors[i] + '"></b>Z' + (i + 1) + ' ' + txt + '</span>';
    }).join('');
    return '<div class="sm-zone-bar">' + bar + '</div><div class="sm-zone-leg">' + leg + '</div>';
  }

  function drawSummaryChart(cv, samples, ftp, hrMax) {
    if (!cv || !samples || samples.length < 2) return;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var w = Math.max(240, cv.clientWidth || 600), h = Math.max(70, cv.clientHeight || 130);
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    var c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    var t0 = samples[0].t, t1 = samples[samples.length - 1].t;
    var span = Math.max(1, t1 - t0);
    var pmax = 60, hmax = hrMax || 0;
    samples.forEach(function (x) { if (x.p != null && x.p > pmax) pmax = x.p; });
    pmax *= 1.12;
    var X = function (t) { return (t - t0) / span * (w - 2) + 1; };
    var YP = function (v) { return h - 3 - Math.max(0, v) / pmax * (h - 8); };
    var YB = function (v) { return h - 3 - Math.max(0, v) / (hmax * 1.02) * (h - 8); };
    c.strokeStyle = 'rgba(255,255,255,.055)'; c.lineWidth = 1;
    [0, .25, .5, .75, 1].forEach(function (f) {
      var y = Math.round(3 + f * (h - 8)) + .5;
      c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke();
    });
    c.beginPath(); c.moveTo(X(t0), h);
    samples.forEach(function (x) { c.lineTo(X(x.t), YP(x.p || 0)); });
    c.lineTo(X(t1), h); c.closePath();
    var g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(77,141,255,.34)'); g.addColorStop(1, 'rgba(77,141,255,.02)');
    c.fillStyle = g; c.fill();
    var prev = null;
    samples.forEach(function (x) {
      var v = x.p || 0;
      if (prev) {
        c.beginPath(); c.moveTo(X(prev.t), YP(prev.v)); c.lineTo(X(x.t), YP(v));
        c.strokeStyle = v <= 0 ? 'rgba(127,140,160,.35)' : App.zoneColor(v / ftp);
        c.lineWidth = 2; c.stroke();
      }
      prev = { t: x.t, v: v };
    });
    if (hmax) {
      c.beginPath();
      var started = false;
      samples.forEach(function (x) {
        if (x.hr == null || x.hr <= 0) { started = false; return; }
        if (!started) { c.moveTo(X(x.t), YB(x.hr)); started = true; }
        else c.lineTo(X(x.t), YB(x.hr));
      });
      c.strokeStyle = 'rgba(255,91,92,.85)'; c.lineWidth = 1.5; c.stroke();
    }
  }

  function summaryScreen(s, row) {
    if (!s || !row) return;
    var st = App.state.settings || {};
    var ftp = st.ftp || 250, weight = st.weight || 75, hrMax = st.hr_max || 190;
    var p = powerStats(s.samples, ftp);
    var hrs = App.hrStats(s.samples);
    var dur = row.duration_s || 0;
    var iff = p && p.np ? p.np / ftp : null;
    var tss = iff ? Math.round(dur * iff * iff / 36 * 10) / 10 : null;
    var kj = row.avg_power && dur ? Math.round(row.avg_power * dur / 1000) : null;
    var startKm = (s.startAt || 0) / 1000;
    var hz = App.hrZones(s.samples, hrMax);
    var hzSec = hz.map(function (n) { return n; });
    var zColors = ['#3d7eff', '#35d6a4', '#f2d13c', '#ff9f2e', '#ff5b3c', '#c46bff', '#ff3d9a'];
    var hzColors = ['#3d7eff', '#35d6a4', '#f2d13c', '#ff9f2e', '#ff5b3c'];

    var prev = null;
    var rid = s.meta && s.meta.id;
    if (rid) {
      var list = (App.state.rides || []).filter(function (r) {
        return r.route_id === rid && r.started_at !== row.started_at;
      }).sort(function (a, b) { return new Date(b.started_at) - new Date(a.started_at); });
      prev = list[0] || null;
    }
    var cmpHtml = '';
    if (prev) {
      var dW = (row.avg_power || 0) - (prev.avg_power || 0);
      var dT = (row.duration_s || 0) - (prev.duration_s || 0);
      var dH = (row.avg_hr || 0) - (prev.avg_hr || 0);
      var ch = function (v, unit, inv) {
        if (!v) return '<span class="sm-d">=</span>';
        var good = inv ? v < 0 : v > 0;
        return '<span class="sm-d ' + (good ? 'up' : 'dn') + '">' + (v > 0 ? '+' : '−') +
          Math.abs(Math.round(v)) + ' ' + unit + '</span>';
      };
      cmpHtml = '<div class="sm-cmp">' +
        '<div class="sm-cmp-t">' + App.icon('history', 14) + ' Comparaison avec la dernière sortie sur cette trace</div>' +
        '<div class="sm-cmp-g">' +
        '<div><span class="sm-lbl">Puissance moy.</span>' + ch(dW, 'W') + '<em>' + Math.round(prev.avg_power || 0) + ' W</em></div>' +
        '<div><span class="sm-lbl">Durée</span>' + ch(dT / 60, 'min') + '<em>' + App.fmt.clock(prev.duration_s) + '</em></div>' +
        '<div><span class="sm-lbl">FC moyenne</span>' + ch(dH, 'bpm', true) + '<em>' + (prev.avg_hr || '—') + ' bpm</em></div>' +
        '</div></div>';
    }

    var body =
      '<div class="sm-head">' +
        '<div>' +
          '<div class="sm-kicker">Séance terminée</div>' +
          '<div class="sm-title">' + App.esc(s.route.name) + '</div>' +
          '<div class="sm-sub">' + App.esc(new Date(row.started_at).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })) + '</div>' +
        '</div>' +
        (startKm > 0.01 ? '<div class="sm-tag">' + App.icon('target', 13) + ' Départ km ' + App.fmt.dec1(startKm) + '</div>' : '') +
      '</div>' +
      '<div class="sm-hero">' +
        '<div><span class="sm-lbl">Distance</span><span class="sm-val">' + App.fmt.dec((row.distance_m || 0) / 1000, 2) + '<em>km</em></span></div>' +
        '<div><span class="sm-lbl">Durée</span><span class="sm-val">' + App.fmt.clock(dur) + '</span></div>' +
        '<div><span class="sm-lbl">Dénivelé +</span><span class="sm-val">' + App.fmt.int(row.elev_gain) + '<em>m</em></span></div>' +
        '<div><span class="sm-lbl">Vitesse moy.</span><span class="sm-val">' + App.fmt.dec1(row.avg_speed) + '<em>km/h</em></span></div>' +
      '</div>' +
      '<div class="sm-grid">' +
        '<div><span class="sm-lbl">Puissance moy.</span><span class="sm-val">' + (row.avg_power ? row.avg_power + '<em>W</em>' : '—') + '</span><span class="sm-x">' + (row.avg_power ? App.wkg(row.avg_power) + ' W/kg' : '') + '</span></div>' +
        '<div><span class="sm-lbl">Puissance norm.</span><span class="sm-val">' + (p && p.np ? Math.round(p.np) + '<em>W</em>' : '—') + '</span><span class="sm-x">' + (iff ? Math.round(iff * 100) + ' % FTP' : '') + '</span></div>' +
        '<div><span class="sm-lbl">Puissance max</span><span class="sm-val">' + (row.max_power ? row.max_power + '<em>W</em>' : '—') + '</span><span class="sm-x">' + (p && p.best1 ? '1 min : ' + Math.round(p.best1) + ' W' : '') + '</span></div>' +
        '<div><span class="sm-lbl">Cadence moy.</span><span class="sm-val">' + (row.avg_cadence ? row.avg_cadence + '<em>rpm</em>' : '—') + '</span></div>' +
        '<div><span class="sm-lbl">FC moyenne</span><span class="sm-val">' + (hrs.avg ? hrs.avg + '<em>bpm</em>' : '—') + '</span><span class="sm-x">' + (hrs.max ? 'max ' + hrs.max : '') + '</span></div>' +
        '<div><span class="sm-lbl">Charge</span><span class="sm-val">' + (tss != null ? Math.round(tss) : '—') + '</span><span class="sm-x">' + (tss != null ? 'TSS · IF ' + App.fmt.dec(iff, 2) : '') + '</span></div>' +
        '<div><span class="sm-lbl">Énergie</span><span class="sm-val">' + (kj != null ? App.fmt.int(kj) + '<em>kJ</em>' : '—') + '</span><span class="sm-x">' + (kj != null ? Math.round(kj * 0.239) + ' kcal' : '') + '</span></div>' +
        '<div><span class="sm-lbl">Temps en selle</span><span class="sm-val">' + App.fmt.clock(dur) + '</span></div>' +
      '</div>' +
      '<div class="sm-chart-wrap"><canvas id="sm-chart"></canvas>' +
        '<div class="sm-chart-lg"><span><b style="background:#4d8dff"></b>Watts</span><span><b style="background:#ff5b5c"></b>FC</span>' +
        '<span class="sm-chart-n">couleur = zone de puissance</span></div></div>' +
      '<div class="sm-zones">' +
        '<div class="sm-zone"><div class="sm-zone-t">Temps par zone de puissance</div>' + zoneBar(p ? p.zones : [], zColors) + '</div>' +
        '<div class="sm-zone"><div class="sm-zone-t">Temps par zone cardiaque</div>' + zoneBar(hzSec, hzColors) + '</div>' +
      '</div>' +
      cmpHtml;

    var m = App.ui.modal({
      title: '',
      wide: true,
      body: body,
      actions: [
        { label: 'Exporter .fit', kind: 'ghost', keepOpen: true, onClick: function () { exportSession(s); } },
        { label: 'Historique', kind: 'ghost', onClick: function () { setTimeout(function () { App.go('history'); }, 60); } },
        { label: 'Fermer', kind: 'primary' }
      ]
    });
    requestAnimationFrame(function () {
      drawSummaryChart(document.getElementById('sm-chart'), s.samples, ftp, hrMax);
    });
    return m;
  }

  App.rideSummary = summaryScreen;

  function exportSession(s) {
    if (!s) return;
    var avg = s.nPower ? s.sumPower / s.nPower : null;
    var row = {
      kind: 'gpx', title: s.route.name,
      started_at: s.startedAt,
      duration_s: Math.round(s.moving),
      distance_m: Math.round(s.d),
      avg_power: avg != null ? Math.round(avg) : null,
      max_power: s.maxPower ? Math.round(s.maxPower) : null,
      avg_cadence: s.nCad ? Math.round(s.sumCad / s.nCad) : null,
      avg_speed: s.moving > 0 ? Math.round((s.d / s.moving) * 3.6 * 10) / 10 : null,
      elev_gain: Math.round(s.gain),
      avg_hr: App.hrStats(s.samples).avg,
      max_hr: App.hrStats(s.samples).max,
      samples: s.samples && s.samples.length ? JSON.stringify(s.samples) : null
    };
    try {
      var bytes = App.fit.fromRide(row, App.state.settings.ftp);
      App.fit.download(bytes, App.fit.filename({
        start: Math.round(new Date(row.started_at).getTime() / 1000),
        title: row.title
      }));
      App.ui.toast('Fichier .fit généré', 'ok');
    } catch (e) {
      console.error('[fit] sortie', e);
      App.ui.toast('Export .fit impossible', 'danger', 4200);
    }
  }

  async function exit(s, save) {
    s.active = false;
    if (App.bt.state.connected) { try { App.bt.stopControl(); } catch (e) { } }
    if (s.raf) cancelAnimationFrame(s.raf);
    s.raf = 0;
    if (App.rideSession === s) App.rideSession = null;
    var row = null;
    if (save) row = await saveSession(s, false);
    App.go('home');
    if (row) summaryScreen(s, row);
  }

  async function saveSession(s, silent) {
    var avg = s.nPower ? s.sumPower / s.nPower : null;
    var cad = s.nCad ? s.sumCad / s.nCad : null;
    var hr = App.hrStats(s.samples);
    var travelled = Math.max(0, s.d - (s.startAt || 0));
    var dist = Math.round(travelled);
    if (dist < 150) return null;
    try {
      var fitRow = {
        kind: 'gpx',
        title: s.route.name,
        started_at: s.startedAt,
        duration_s: Math.round(s.moving),
        distance_m: dist,
        avg_power: avg != null ? Math.round(avg) : null,
        max_power: s.maxPower ? Math.round(s.maxPower) : null,
        avg_cadence: cad != null ? Math.round(cad) : null,
        avg_speed: s.moving > 0 ? Math.round((travelled / s.moving) * 3.6 * 10) / 10 : null,
        elev_gain: Math.round(s.gain),
        avg_hr: hr.avg,
        max_hr: hr.max,
        samples: s.samples && s.samples.length ? JSON.stringify(s.samples) : null
      };
      await App.api('insert_ride', Object.assign({
        route_id: s.meta && s.meta.id ? s.meta.id : null,
        workout_id: null
      }, fitRow));
      if (App.files) App.files.autoFit(fitRow);
      if (!silent) App.ui.toast('Sortie enregistrée');
      else App.ui.toast('Sortie enregistrée automatiquement', 'info');
      App.refreshRides();
      return fitRow;
    } catch (e) {
      console.error(e);
      App.ui.toast('Échec de l\'enregistrement de la sortie', 'danger', 4500);
      return null;
    }
  }

  App.rideEngine = { speedFromPower: speedFromPower, gradeFactor: gradeFactor, mass: mass, step: simulate };
})();
