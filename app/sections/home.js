/* ==========================================================================
   home.js — accueil
   ========================================================================== */
(function () {
  'use strict';
  var App = window.App;

  App.screens.home = {
    render: function (view) {
      var st = App.state.stats || {};
      var routes = App.state.routes || [];
      var workouts = App.state.workouts || [];
      var rides = (App.state.rides || []).slice(0, 4);
      var s = App.state.settings;
      var lastRoute = routes[0];

      var kpi = [
        { k: 'Sorties', v: App.fmt.int(st.ride_count || 0), u: 'enregistrées' },
        { k: 'Distance', v: App.fmt.km(st.distance_m || 0, 1), u: 'km cumulés' },
        { k: 'Temps', v: App.fmt.dur(st.duration_s || 0), u: 'de selle' },
        { k: 'Dénivelé', v: App.fmt.int(st.elev_gain || 0), u: 'm positifs' }
      ];

      view.innerHTML =
        '<div class="hero">' +
          '<div>' +
            '<h1 id="greet-name">Bonjour</h1>' +
            '<p class="sub">' + (rides.length
              ? 'Votre dernière sortie : <b>' + App.esc(rides[0].title || 'Sortie') + '</b> · ' + App.fmt.date(rides[0].started_at)
              : 'Deux façons de rouler : suivez une de vos traces GPX, ou enchaînez des blocs à la puissance cible.') + '</p>' +
          '</div>' +
          '<div class="head-actions">' +
            '<button class="btn btn-ghost" id="h-device">' + App.icon('bt', 17) + ' Capteur</button>' +
            '<button class="btn btn-primary" id="h-ride">' + App.icon('bike', 17) + ' Démarrer une sortie</button>' +
          '</div>' +
        '</div>' +

        '<div class="mode-grid">' +
          '<button class="mode-card" data-go="ride">' +
            '<div class="mode-ic">' + App.icon('route', 22) + '</div>' +
            '<div>' +
              '<h2>Rouler sur mes traces</h2>' +
              '<p>Carte, position virtuelle et relief : votre home trainer (ou une vitesse simulée) fait avancer le point sur la trace.</p>' +
            '</div>' +
            '<div class="mode-foot">' +
              '<span>' + routes.length + ' trace' + (routes.length > 1 ? 's' : '') + ' · ' + workouts.length + ' séance' + (workouts.length > 1 ? 's' : '') + '</span>' +
              '<span class="go">' + (lastRoute ? App.esc(lastRoute.name) : 'Importer un GPX') + ' ' + App.icon('right', 15) + '</span>' +
            '</div>' +
          '</button>' +
          '<button class="mode-card alt" data-go="training">' +
            '<div class="mode-ic">' + App.icon('bars', 22) + '</div>' +
            '<div>' +
              '<h2>Training par blocs</h2>' +
              '<p>Séances en zones Z1 à Z7, éditeur de blocs, import ZWO / ERG et contrôle ERG du home trainer.</p>' +
            '</div>' +
            '<div class="mode-foot">' +
              '<span>FTP ' + s.ftp + ' W</span>' +
              '<span class="go">' + (workouts.length ? workouts.length + ' séance' + (workouts.length > 1 ? 's' : '') + ' prête' + (workouts.length > 1 ? 's' : '') : 'Créer une séance') + ' ' + App.icon('right', 15) + '</span>' +
            '</div>' +
          '</button>' +
        '</div>' +

        '<div class="kpi-grid">' + kpi.map(function (k) {
          return '<div class="kpi"><span class="k">' + k.k + '</span>' +
            '<span class="v">' + k.v + '</span><span class="u">' + k.u + '</span></div>';
        }).join('') + '</div>' +

        '<div class="grid-2" style="align-items:start">' +
          '<div class="card">' +
            '<div class="section-head" style="padding:16px 18px 0"><h2>Dernières sorties</h2>' +
              '<span class="link" data-go="history">Tout l\'historique ' + App.icon('right', 13) + '</span></div>' +
            (rides.length
              ? '<div class="recent-list">' + rides.map(recentRow).join('') + '</div>'
              : '<div class="empty" style="padding:34px 24px">' +
                  '<div class="ic-wrap">' + App.icon('clock', 22) + '</div>' +
                  '<h3>Aucune sortie pour l\'instant</h3>' +
                  '<p>Vos sorties terminées apparaîtront ici avec la distance, la durée et la puissance moyenne.</p>' +
                  '<button class="btn btn-sm" data-go="ride">Lancer une première sortie</button>' +
                '</div>') +
          '</div>' +
          '<div class="stack">' +
            '<div class="card card-pad">' +
              '<div class="row-between" style="margin-bottom:14px"><h2 style="font-size:15px">Mes traces</h2>' +
                '<span class="link" style="font-size:12px;color:var(--tx-3);cursor:pointer" data-go="routes">Gérer ' + App.icon('right', 13) + '</span></div>' +
              (routes.length
                ? routes.slice(0, 3).map(function (r) {
                    return '<div class="recent-row" style="padding:10px 0">' +
                      '<div class="rr-ic">' + App.icon('route', 17) + '</div>' +
                      '<div class="rr-main"><b>' + App.esc(r.name) + '</b><small>' + App.fmt.km(r.distance_m) + ' km · D+ ' + App.fmt.int(r.elev_gain) + ' m</small></div>' +
                      '<button class="btn btn-sm" data-start-route="' + r.id + '">Rouler</button></div>';
                  }).join('')
                : '<p style="font-size:12.5px;color:var(--tx-3)">Aucune trace importée.</p>' +
                  '<button class="btn btn-sm" style="margin-top:12px" data-go="routes">' + App.icon('upload', 15) + ' Importer un GPX</button>') +
            '</div>' +
            '<div class="card card-pad">' +
              '<h2 style="font-size:15px;margin-bottom:10px">Conseil capteur</h2>' +
              '<div class="bt-note' + (App.btSupport().ok ? '' : ' bt-warn') + '">' + App.icon(App.btSupport().ok ? 'info' : 'alert', 18) +
                '<div><b>' + (App.btSupport().ok ? 'Home trainer compatible' : 'Sans Bluetooth, tout fonctionne') + '</b>' +
                '<p>' + (App.btSupport().ok
                  ? 'Connectez votre home trainer en FTMS pour piloter la vitesse et la résistance. Sans capteur, utilisez la vitesse manuelle ou simulée.'
                  : 'Web Bluetooth n\'est disponible que sur Chrome / Edge (ordinateur) et Chrome Android. Ici, utilisez la vitesse manuelle ou le mode simulé : rien ne bloque.') +
                '</p></div></div>' +
            '</div>' +
          '</div>' +
        '</div>';

      view.querySelectorAll('[data-go]').forEach(function (b) {
        b.addEventListener('click', function () { App.go(b.dataset.go); });
      });
      view.querySelectorAll('[data-start-route]').forEach(function (b) {
        b.addEventListener('click', function () { App.go('ride', { routeId: +b.dataset.startRoute }); });
      });
      document.getElementById('h-ride').addEventListener('click', function () { App.go('ride'); });
      document.getElementById('h-device').addEventListener('click', function () { App.ui.deviceModal(); });
      App.ui.syncGlobals();
    }
  };

  function recentRow(r) {
    var icon = r.kind === 'workout' ? 'bars' : 'route';
    return '<div class="recent-row">' +
      '<div class="rr-ic">' + App.icon(icon, 17) + '</div>' +
      '<div class="rr-main"><b>' + App.esc(r.title || 'Sortie') + '</b>' +
        '<small>' + App.fmt.date(r.started_at) + ' · ' + App.fmt.dur(r.duration_s) +
        (r.avg_power ? ' · ' + Math.round(r.avg_power) + ' W moy.' : '') + '</small></div>' +
      '<div class="rr-val">' + (r.distance_m > 0 ? App.fmt.km(r.distance_m) + '<small>km</small>' : App.fmt.clock(r.duration_s) + '<small>durée</small>') + '</div>' +
      '</div>';
  }
})();
