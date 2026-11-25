/* ==========================================================================
   routedetail.js — choisir son point de départ sur une trace GPX
   Panneau profil + carte : survol = repère sur la carte, double-clic = départ.
   ========================================================================== */
(function () {
  'use strict';
  var App = window.App;
  var OSM = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
  var cur = null;

  function fmtKm(m) { return App.fmt.dec(m / 1000, 2); }

  function close() {
    if (cur && cur.map) { try { cur.map.remove(); } catch (e) { } }
    cur = null;
  }

  function open(id, host) {
    if (!host) return;
    close();
    host.innerHTML = '<div class="card rd-card"><div class="rd-loading">Chargement du profil…</div></div>';
    App.api('get_route', { id: id }).then(function (res) {
      var row = App.one(res);
      if (!row) { host.innerHTML = ''; App.ui.toast('Trace introuvable', 'danger'); return; }
      var route;
      try { route = App.geo.fromTrackJSON(row.track, row); }
      catch (e) { host.innerHTML = ''; App.ui.toast('Trace illisible', 'danger'); return; }
      if (!route.total || route.pts.length < 2) { host.innerHTML = ''; App.ui.toast('Trace vide', 'danger'); return; }
      render(host, route, row);
    }).catch(function (e) {
      console.error(e);
      host.innerHTML = '';
      App.ui.toast('Impossible de charger la trace', 'danger');
    });
  }

  function render(host, route, row) {
    var hasEle = route.hasEle;
    host.innerHTML =
      '<div class="card rd-card">' +
        '<div class="rd-head">' +
          '<div class="rd-title"><h2>' + App.esc(route.name) + '</h2>' +
            '<div class="rd-meta">' + fmtKm(route.total) + ' km' +
              (hasEle ? ' · D+ ' + App.fmt.int(row.elev_gain || route.gain || 0) + ' m' : ' · sans altimétrie') +
              ' · ' + App.fmt.int(route.pts.length) + ' pts</div></div>' +
          '<button class="btn btn-ghost btn-sm" id="rd-close">' + App.icon('x', 15) + ' Fermer</button>' +
        '</div>' +
        '<div class="rd-grid">' +
          '<div class="rd-map" id="rd-map"></div>' +
          '<div class="rd-side">' +
            '<div class="rd-hint">' + App.icon('target', 14) +
              '<span><b>Double-cliquez sur le profil</b> pour placer le départ. Survolez pour le repérer sur la carte.</span></div>' +
            '<div class="rd-prof">' +
              '<canvas id="rd-profile" aria-label="Profil altimétrique, double-clic pour choisir le départ"></canvas>' +
              '<div class="rd-cursor" id="rd-cursor" hidden><i></i><span id="rd-cursor-lbl"></span></div>' +
            '</div>' +
            '<div class="rd-pick">' +
              '<div class="rd-pick-main"><span class="k">Départ</span><b id="rd-km">Début de la trace</b></div>' +
              '<div class="rd-pick-sub" id="rd-sub">0 % du parcours</div>' +
              '<div class="rd-note" id="rd-note">Vous partez du kilomètre 0.</div>' +
            '</div>' +
            '<div class="rd-actions">' +
              '<button class="btn btn-primary" id="rd-go">' + App.icon('play', 15) + ' <span id="rd-go-lbl">Rouler depuis le début</span></button>' +
              '<button class="btn btn-ghost btn-sm" id="rd-reset" disabled>Revenir au début</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';

    var hostEl = host;
    var st = {
      route: route, row: row, startAt: 0, hover: null, map: null,
      markerStart: null, markerHover: null, canvas: hostEl.querySelector('#rd-profile')
    };
    cur = st;

    /* ------------------------------------------------------------- carte */
    function initMap() {
      var el = hostEl.querySelector('#rd-map');
      if (!el || typeof L === 'undefined') {
        if (el) el.innerHTML = '<div class="rd-no-map">Carte indisponible — le profil reste utilisable.</div>';
        return;
      }
      var ll = route.pts.map(function (p) { return [p.lat, p.lon]; });
      st.latlngs = ll;
      try {
        st.map = L.map(el, { zoomControl: true, attributionControl: true, preferCanvas: true }).setView(ll[0], 13);
        var tiles = L.tileLayer(OSM, { maxZoom: 19, crossOrigin: true, attribution: '&copy; OpenStreetMap' });
        var terr = 0;
        tiles.on('tileerror', function () {
          terr++;
          if (terr < 4 || !st.map) return;
          try { st.map.removeLayer(tiles); } catch (e) { }
          el.classList.add('no-tiles');
          App.ui.toast('Fond de carte indisponible — le tracé reste affiché', 'info', 3000);
        });
        tiles.addTo(st.map);
        L.polyline(ll, { color: '#55637c', weight: 5, opacity: .9, lineCap: 'round' }).addTo(st.map);

        var startIcon = L.divIcon({
          className: 'rd-start-icon',
          html: '<div class="rd-start-dot">' + App.icon('play', 13) + '</div>',
          iconSize: [24, 24], iconAnchor: [12, 12]
        });
        st.markerStart = L.marker(ll[0], { icon: startIcon, zIndexOffset: 900 }).addTo(st.map);
        st.markerHover = L.circleMarker(ll[0], {
          radius: 6, color: '#ffffff', weight: 2, fillColor: '#3ad4ff', fillOpacity: 1, opacity: 0
        }).addTo(st.map);

        var b = L.latLngBounds(ll);
        st.map.fitBounds(b, { padding: [26, 26], maxZoom: 16 });
        setTimeout(function () { if (st.map) st.map.invalidateSize(); }, 140);
      } catch (e) {
        console.error('[error] route detail map', e);
        el.innerHTML = '<div class="rd-no-map">Carte indisponible — le profil reste utilisable.</div>';
        st.map = null;
      }
    }

    function placeStartMarker() {
      if (!st.map || !st.markerStart) return;
      var p = App.geo.pointAt(route, st.startAt);
      if (!p) return;
      st.markerStart.setLatLng([p.lat, p.lon]);
      if (st.map && st.startAt > 0) {
        try { st.map.panTo([p.lat, p.lon], { animate: true, duration: .4 }); } catch (e) { }
      }
    }

    function placeHoverMarker(d) {
      if (!st.map || !st.markerHover) return;
      if (d == null) {
        if (st.markerHover.setStyle) st.markerHover.setStyle({ opacity: 0, fillOpacity: 0 });
        return;
      }
      var p = App.geo.pointAt(route, d);
      if (!p) return;
      st.markerHover.setLatLng([p.lat, p.lon]);
      if (st.markerHover.setStyle) st.markerHover.setStyle({ opacity: 1, fillOpacity: 1 });
    }

    /* ----------------------------------------------------------- profil */
    var profile = App.geo.sampleProfile(route, 320);

    function draw() {
      var cv = st.canvas;
      if (!cv) return;
      var box = cv.parentElement.getBoundingClientRect();
      var w = Math.max(1, Math.round(box.width)), h = Math.max(1, Math.round(box.height));
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      }
      var ctx = cv.getContext && cv.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      var min = route.hasEle ? route.minEle : 0;
      var max = route.hasEle ? route.maxEle : 1;
      var span = Math.max(1, max - min);
      var pad = 10, top = 12, bottom = h - 18;
      var X = function (d) { return (d / Math.max(1, route.total)) * w; };
      var Y = function (ele) {
        var v = route.hasEle ? (ele - min) / span : 0.5;
        return bottom - Math.max(0, Math.min(1, v)) * (bottom - top);
      };

      /* sol */
      ctx.fillStyle = 'rgba(255,255,255,.035)';
      ctx.fillRect(0, bottom, w, 1);

      /* aire */
      if (profile.length > 1) {
        var grad = ctx.createLinearGradient(0, top, 0, bottom);
        grad.addColorStop(0, 'rgba(201,249,79,.28)');
        grad.addColorStop(1, 'rgba(201,249,79,.02)');
        ctx.beginPath();
        ctx.moveTo(0, bottom);
        profile.forEach(function (p) { ctx.lineTo(X(p.d), Y(p.ele)); });
        ctx.lineTo(w, bottom);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
      }

      /* ligne */
      if (profile.length > 1) {
        ctx.beginPath();
        profile.forEach(function (p, i) {
          if (i === 0) ctx.moveTo(X(p.d), Y(p.ele)); else ctx.lineTo(X(p.d), Y(p.ele));
        });
        ctx.strokeStyle = '#c9f94f';
        ctx.lineWidth = 2;
        ctx.lineJoin = 'round';
        ctx.stroke();
      }

      /* repère de départ */
      var xs = X(st.startAt);
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(58,212,255,.75)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(xs, top - 6);
      ctx.lineTo(xs, bottom);
      ctx.stroke();
      ctx.setLineDash([]);
      if (route.hasEle) {
        var ps = App.geo.pointAt(route, st.startAt);
        if (ps && ps.ele != null) {
          ctx.beginPath();
          ctx.arc(xs, Y(ps.ele), 4.5, 0, Math.PI * 2);
          ctx.fillStyle = '#3ad4ff';
          ctx.fill();
          ctx.strokeStyle = '#0b1017';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }

      /* curseur de survol */
      if (st.hover != null) {
        var xh = X(st.hover);
        ctx.strokeStyle = 'rgba(255,255,255,.32)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(xh, top - 8);
        ctx.lineTo(xh, bottom);
        ctx.stroke();
      }
    }

    function dFromEvent(e) {
      var rect = st.canvas.getBoundingClientRect();
      var x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      return Math.max(0, Math.min(route.total, (x / Math.max(1, rect.width)) * route.total));
    }

    function setHover(d) {
      st.hover = d;
      placeHoverMarker(d);
      var tip = hostEl.querySelector('#rd-cursor');
      var lbl = hostEl.querySelector('#rd-cursor-lbl');
      if (tip && lbl) {
        if (d == null) { tip.hidden = true; }
        else {
          var p = App.geo.pointAt(route, d);
          tip.hidden = false;
          tip.style.left = Math.max(7, Math.min(93, (d / Math.max(1, route.total)) * 100)) + '%';
          lbl.textContent = fmtKm(d) + ' km' + (p && p.ele != null ? ' · ' + App.fmt.int(p.ele) + ' m' : '');
        }
      }
      draw();
    }

    function setStart(d) {
      st.startAt = Math.max(0, Math.min(route.total, d));
      var p = App.geo.pointAt(route, st.startAt);
      var pct = Math.round((st.startAt / Math.max(1, route.total)) * 100);
      var km = fmtKm(st.startAt);
      var el = function (id) { return hostEl.querySelector('#' + id); };
      var k = el('rd-km'), s = el('rd-sub'), n = el('rd-note'), g = el('rd-go-lbl'), r = el('rd-reset');
      if (k) k.textContent = st.startAt <= 1 ? 'Début de la trace' : ('Kilomètre ' + km);
      if (s) s.textContent = st.startAt <= 1 ? '0 % du parcours' : (pct + ' % du parcours · ' + fmtKm(route.total - st.startAt) + ' km restants');
      if (n) n.textContent = st.startAt <= 1
        ? 'Vous partez du kilomètre 0.'
        : ('Départ à ' + km + ' km' + (p && p.ele != null ? ' · ' + App.fmt.int(p.ele) + ' m d\'altitude' : '') +
           (p && p.grade ? ' · pente ' + App.fmt.dec1(p.grade) + ' %' : ''));
      if (g) g.textContent = st.startAt <= 1 ? 'Rouler depuis le début' : ('Rouler depuis ' + km + ' km');
      if (r) r.disabled = st.startAt <= 1;
      placeStartMarker();
      draw();
    }

    /* --------------------------------------------------------- écouteurs */
    initMap();
    draw();
    placeStartMarker();

    var cv = st.canvas;
    if (cv) {
      cv.addEventListener('mousemove', function (e) { setHover(dFromEvent(e)); });
      cv.addEventListener('mouseleave', function () { setHover(null); });
      cv.addEventListener('dblclick', function (e) {
        e.preventDefault();
        setStart(dFromEvent(e));
        if (st.map && st.markerStart) {
          var p = App.geo.pointAt(route, st.startAt);
          if (p) { try { st.map.panTo([p.lat, p.lon], { animate: true, duration: .45 }); } catch (err) { } }
        }
        App.ui.toast('Départ placé au kilomètre ' + fmtKm(st.startAt) + ' — prêt à rouler', 'ok', 2400);
      });
      cv.addEventListener('click', function (e) { setHover(dFromEvent(e)); });
    }

    var closeBtn = hostEl.querySelector('#rd-close');
    if (closeBtn) closeBtn.addEventListener('click', function () { host.innerHTML = ''; close(); });
    var goBtn = hostEl.querySelector('#rd-go');
    if (goBtn) goBtn.addEventListener('click', function () {
      App.go('ride', { routeId: route.id, startAt: Math.round(st.startAt) });
    });
    var resetBtn = hostEl.querySelector('#rd-reset');
    if (resetBtn) resetBtn.addEventListener('click', function () { setStart(0); });

    var onResize = function () { draw(); if (st.map) st.map.invalidateSize(); };
    window.addEventListener('resize', onResize);
    var prevClean = App._routeDetailCleanup;
    App._routeDetailCleanup = function () { window.removeEventListener('resize', onResize); if (prevClean) prevClean(); };

    if (!window.ResizeObserver) return;
    try {
      var ro = new ResizeObserver(function () { draw(); });
      ro.observe(cv.parentElement);
    } catch (e) { }
  }

  App.routeDetail = { open: open, close: close };
})();
