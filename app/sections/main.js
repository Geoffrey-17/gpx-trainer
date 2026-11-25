/* ==========================================================================
   main.js — coquille, navigation, routeur
   ========================================================================== */
(function () {
  'use strict';
  var App = window.App;
  App.screens = App.screens || {};

  var NAV = [
    { key: 'home', label: 'Accueil', icon: 'home', title: 'Accueil', kicker: "Vue d'ensemble" },
    { key: 'ride', label: 'Rouler', icon: 'bike', title: 'Rouler sur mes traces', kicker: 'Mode GPX' },
    { key: 'training', label: 'Training', icon: 'bars', title: 'Training par blocs', kicker: 'Mode séance' },
    { key: 'routes', label: 'Traces', icon: 'route', title: 'Mes traces GPX', kicker: 'Bibliothèque' },
    { key: 'history', label: 'Historique', icon: 'clock', title: 'Historique', kicker: 'Mes sorties' },
    { key: 'settings', label: 'Réglages', icon: 'settings', title: 'Réglages', kicker: 'Profil & matériel' }
  ];

  App.nav = NAV;
  App.current = 'home';

  function navHTML() {
    var main = NAV.slice(0, 5).map(function (n) {
      return '<button class="nav-item" data-nav="' + n.key + '">' + App.icon(n.icon, 19) + '<span>' + n.label + '</span></button>';
    }).join('');
    var bottom = NAV.slice(5).map(function (n) {
      return '<button class="nav-item" data-nav="' + n.key + '">' + App.icon(n.icon, 19) + '<span>' + n.label + '</span></button>';
    }).join('');
    return '<div class="nav-cap">Entraînement</div>' + main + '<div class="nav-sep"></div>' + bottom;
  }

  function tabbarHTML() {
    return NAV.slice(0, 5).map(function (n) {
      return '<button class="tab" data-nav="' + n.key + '">' + App.icon(n.icon, 19) + '<span>' + n.label + '</span></button>';
    }).join('');
  }

  App.mount = function (el) {
    el.innerHTML =
      '<aside class="side">' +
        '<div class="brand">' +
          '<div class="brand-mark">' + App.icon('bike', 22) + '</div>' +
          '<div class="brand-txt"><b>GPX TRAINER</b><small>Cyclisme indoor</small></div>' +
        '</div>' +
        '<nav class="nav">' + navHTML() + '</nav>' +
        '<div class="side-foot">' +
          '<button class="dev-card" id="dev-card">' +
            '<span class="dot" data-dev-dot></span>' +
            '<div class="dev-info"><b data-dev-name>Aucun capteur</b><small data-dev-sub>Connecter un home trainer</small></div>' +
            '<span class="dev-ic">' + App.icon('bt', 17) + '</span>' +
          '</button>' +
          '<button class="ftp-mini" id="ftp-mini"><span>FTP</span><b data-ftp>250 W</b></button>' +
          '<div class="side-ver">v0.90</div>' +
        '</div>' +
      '</aside>' +
      '<div class="main">' +
        '<header class="topbar">' +
          '<div><span class="tb-kicker" id="tb-kicker">Vue d\'ensemble</span>' +
          '<h1 class="tb-title" id="tb-title">Accueil</h1></div>' +
          '<div class="tb-r">' +
            '<button class="chip" id="chip-dev" data-dev-chip><span class="dot" data-dev-dot></span>' +
              '<span data-dev-chip-label>Capteur</span></button>' +
            '<button class="chip" id="chip-ftp"><b data-ftp>250 W</b><span>FTP</span></button>' +
          '</div>' +
        '</header>' +
        '<main id="view"></main>' +
      '</div>' +
      '<nav class="tabbar">' + tabbarHTML() + '</nav>';

    el.querySelectorAll('[data-nav]').forEach(function (b) {
      b.addEventListener('click', function () { App.go(b.dataset.nav); });
    });
    el.querySelector('#dev-card').addEventListener('click', function () { App.ui.deviceModal(); });
    el.querySelector('#chip-dev').addEventListener('click', function () { App.ui.deviceModal(); });
    el.querySelector('#chip-ftp').addEventListener('click', function () { App.go('settings'); });
    el.querySelector('#ftp-mini').addEventListener('click', function () { App.go('settings'); });

    App.ui.syncGlobals();
    App.ui.syncDevice();

    var view = el.querySelector('#view');
    view.innerHTML = '<div style="padding:80px 0;text-align:center;color:var(--tx-3)">Chargement de vos données…</div>';

    App.bootData();
  };

  App.bootData = async function () {
    var failed = await App.loadAll();
    /* Appli de bureau : import des fichiers déposés dans GPX/ et Training/ */
    if (App.files) {
      try {
        var fr = await App.files.sync({ silent: true });
        if (fr && (fr.gpx || fr.workouts)) {
          var bits = [];
          if (fr.gpx) bits.push(fr.gpx + ' trace' + (fr.gpx > 1 ? 's' : ''));
          if (fr.workouts) bits.push(fr.workouts + ' séance' + (fr.workouts > 1 ? 's' : ''));
          App.ui.toast('Importés des dossiers : ' + bits.join(' et '), 'ok', 4200);
        }
        if (fr && fr.errors && fr.errors.length) App.ui.toast(fr.errors[0], 'warn', 5200);
      } catch (e) { console.warn('[files] sync', e); }
    }
    App.ui.syncGlobals();
    App.bt.subscribe(function () { App.ui.syncDevice(); });
    if (failed && failed.length) {
      App.ui.toast('Certaines données n\'ont pas pu être chargées', 'warn', 4200);
    }
    App.go(App.current === 'home' ? 'home' : App.current);
  };

  App.go = function (key, params) {
    if (!App.screens[key]) key = 'home';
    if (App._cleanup) { try { App._cleanup(); } catch (e) { console.warn(e); } App._cleanup = null; }
    App.current = key;
    var meta = null;
    for (var i = 0; i < NAV.length; i++) if (NAV[i].key === key) meta = NAV[i];
    document.querySelectorAll('[data-nav]').forEach(function (b) {
      b.classList.toggle('on', b.dataset.nav === key);
    });
    App.ui.setTitle(meta ? meta.kicker : '', meta ? meta.title : '');
    var view = document.getElementById('view');
    if (!view) return;
    view.innerHTML = '';
    window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
    if (!App.state.ready) {
      view.innerHTML = '<div style="padding:80px 0;text-align:center;color:var(--tx-3)">Chargement…</div>';
      return;
    }
    var cleanup = App.screens[key].render(view, params || {});
    if (typeof cleanup === 'function') App._cleanup = cleanup;
  };

  App.rerender = function () { App.go(App.current); };

  /* ---------------------------------------------------- panneau Bluetooth */
  App.ui.deviceModal = function () {
    var st = App.bt.state;
    var sup = App.btSupport();
    var body = '';
    if (st.connected) {
      body += '<div class="dev-item"><span class="ok">' + App.icon('bt', 16) + '</span><div style="flex:1"><b>' +
        App.esc(st.name) + '</b><div style="color:var(--tx-3);font-size:11px">' +
        (st.services.length ? App.esc(st.services.join(' · ')) : 'Services standards') + '</div></div></div>';
      if (st.link) body += '<div class="dev-item"><span class="ok">' + App.icon('link', 16) + '</span><div style="flex:1">' +
        (st.isBikeControl ? 'Pont BikeControl · ' : 'Liaison ') + (st.link === 'fec' ? 'FE-C' : 'FTMS') + '</div></div>';
      body += '<div class="dev-item"><span class="' + (st.control ? 'ok' : 'no') + '">' + App.icon(st.control ? 'check' : 'x', 16) +
        '</span><div style="flex:1">Contrôle ERG ' + (st.control ? 'actif' : 'non disponible') + '</div></div>';
      if (st.transport === 'wifi') body += '<div class="dev-item"><span class="ok">' + App.icon('wifi', 16) +
        '</span><div style="flex:1">Liaison Wi-Fi · DirCon' + (App.wifi && App.wifi.state.ready ? '' : ' (initialisation…)') + '</div></div>';
      if (st.hr != null) body += '<div class="dev-item"><span class="ok">' + App.icon('heart', 16) +
        '</span><div style="flex:1">Fréquence cardiaque : <b>' + Math.round(st.hr) + ' bpm</b></div></div>';
      if (st.target) body += '<div class="dev-item"><span class="ok">' + App.icon('target', 16) + '</span><div style="flex:1">Consigne actuelle : <b>' + st.target + ' W</b></div></div>';
      body += '<p style="margin-top:12px;font-size:12px;color:var(--tx-3)">Les valeurs du capteur sont lues en direct. En mode GPX, la vitesse du capteur pilote la progression sur la trace ; en séance, la puissance réelle s\'affiche à côté de la consigne.</p>';
      App.ui.modal({
        title: 'Capteur connecté', body: body,
        actions: [
          { label: 'Déconnecter', kind: 'danger', onClick: function () { App.bt.disconnect(); App.ui.toast('Capteur déconnecté', 'info'); } },
          { label: 'Fermer', kind: 'primary' }
        ]
      });
      return;
    }

    if (!sup.ok) {
      body += '<div class="bt-note bt-warn" style="margin-bottom:14px">' + App.icon('alert', 18) + '<div><b>Web Bluetooth non disponible</b><p>' +
        (sup.reason === 'navigateur'
          ? "Ce navigateur ne gère pas Web Bluetooth. Utilisez Chrome ou Edge sur ordinateur, ou Chrome sur Android. L'application reste entièrement utilisable en mode manuel ou simulé."
          : "La page n'est pas servie en HTTPS sécurisé, Web Bluetooth est donc bloqué. L'application reste utilisable sans capteur.") +
        '</p></div></div>';
    } else {
      body += '<p style="font-size:12.5px;color:var(--tx-2);margin-bottom:14px">' +
        'Allumez votre home trainer et pédalez quelques secondes pour le réveiller, puis lancez la recherche. ' +
        'Les home trainers récents exposent le service FTMS (vitesse, puissance, cadence, contrôle ERG). ' +
        'Si vous passez par <b>BikeControl</b>, appairez d\'abord le home trainer dans BikeControl, activez son pont, ' +
        'puis utilisez le bouton <b>BikeControl</b> ci-dessous : l\'application se lie au pont et lui transmet les consignes ERG.</p>' +
        '<div class="bt-note">' + App.icon('info', 18) + '<div><b>Compatibilité</b><p>Chrome / Edge sur ordinateur et Chrome sur Android. ' +
        'Sur iPhone et Safari, le Bluetooth n\'est pas accessible aux pages web : utilisez le mode manuel ou simulé.</p></div></div>';
    }

    body += (App.wifi ? App.wifi.panelHTML() : '');

    var actions = [];
    if (App.wifi && App.wifi.available()) {
      actions.push({ label: 'Wi-Fi', kind: 'primary', onClick: function () { App.wifi.openPanel(); } });
    }
    if (sup.ok) {
      actions.push({ label: 'BikeControl', kind: 'ghost', onClick: function () { App.bt.connect('bikecontrol'); } });
      actions.push({ label: 'Rechercher', kind: 'ghost', onClick: function () { App.bt.connect(true); } });
      actions.push({ label: 'Connecter un capteur', kind: 'primary', onClick: function () { App.bt.connect(false); } });
    } else {
      actions.push({ label: 'Compris', kind: 'primary' });
    }
    actions.push({ label: 'Ceinture cardio', kind: 'ghost', onClick: function () { App.bt.connectHr(); } });
    App.ui.modal({ title: 'Capteurs & home trainer', body: body, actions: actions });
  };

})();

/* --------------------------------------------------------------- démarrage */
var SECTIONS = [{
  el: '#content',
  render: function (result, el) {
    try {
      window.App.mount(el);
    } catch (e) {
      console.error('[error] mount', e);
      if (window.showError) window.showError('Impossible de démarrer l\'application : ' + e.message);
    }
  }
}];
