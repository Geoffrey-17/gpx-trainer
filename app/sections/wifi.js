/* ==========================================================================
   wifi.js — transport Wi-Fi (DirCon) vers le home trainer ou le pont BikeControl
   S'appuie sur le petit serveur local (appli de bureau) : /api/wifi/*.
   Le Bluetooth continue de fonctionner en parallèle (Web Bluetooth).
   ========================================================================== */
(function () {
  'use strict';
  var App = window.App;
  if (!App) return;

  var S = {
    checked: false,
    available: false,
    scanning: false,
    devices: [],
    connected: false,
    connecting: false,
    ready: false,
    name: null,
    host: null,
    port: null,
    link: null,
    caps: null,
    target: null,
    control: false,
    error: null,
    lastAt: 0,
    stale: false,
    power: null, cadence: null, speed: null, hr: null,
    frames: 0, lastFrameAt: 0
  };

  var stream = null;

  function get(path) {
    return fetch(path, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }
  function post(path, body) {
    return fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body || {})
    }).then(function (r) { return r.json().catch(function () { return {}; }); });
  }

  /* --------------------------------------------------------------- état */
  function apply(s) {
    if (!s) return;
    ['connected', 'connecting', 'ready', 'scanning', 'name', 'host', 'port', 'link', 'caps',
      'target', 'control', 'error', 'lastAt', 'stale', 'devices',
      'power', 'cadence', 'speed', 'hr', 'frames', 'lastFrameAt'].forEach(function (k) {
        if (s[k] !== undefined) S[k] = s[k];
      });

    /* On recopie dans l'état BT : toute l'interface lit App.bt.state */
    var st = App.bt.state;
    st.transport = 'wifi';
    st.connected = !!S.connected;
    st.connecting = !!S.connecting;
    if (S.name) st.name = S.name;
    st.link = 'dircon';
    st.isBikeControl = /bike\s*control/i.test(S.name || '');
    st.services = ['Wi-Fi · DirCon'];
    st.control = !!S.control;
    st.target = S.target == null ? null : S.target;

    /* Télémétrie : recopiée telle quelle, y compris les remises à zéro */
    if (S.connected) {
      st.power = S.power == null ? null : S.power;
      st.cadence = S.cadence == null ? null : S.cadence;
      st.speed = S.speed == null ? null : S.speed;
      st.hr = S.hr == null ? null : S.hr;
    }
    if (S.lastAt) st.lastAt = S.lastAt;

    if (!S.connected) {
      st.power = st.cadence = st.speed = st.hr = null;
      st.target = null;
      st.control = false;
    }
    App.bt.emit();
    if (App.ui && App.ui.syncDevice) App.ui.syncDevice();
  }

  function openStream() {
    if (stream || !window.EventSource) return;
    try {
      stream = new EventSource('/api/wifi/events');
      stream.onmessage = function (e) {
        try { apply(JSON.parse(e.data)); } catch (err) { }
      };
      stream.onerror = function () { /* EventSource se reconnecte seul */ };
    } catch (e) { stream = null; }
  }

  function init() {
    if (S.checked) return Promise.resolve(S.available);
    S.checked = true;
    if (!window.fetch) return Promise.resolve(false);
    var ctrl = window.AbortController ? new AbortController() : null;
    var opts = { cache: 'no-store' };
    if (ctrl) opts.signal = ctrl.signal;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 1600);
    return fetch('/api/health', opts).then(function (r) {
      var ct = r.headers.get('content-type') || '';
      if (!r.ok || ct.indexOf('json') < 0) throw new Error('pas de serveur local');
      return r.json();
    }).then(function (h) {
      clearTimeout(timer);
      S.available = !!(h && h.wifi);
      if (S.available) openStream();
      return S.available;
    }).catch(function () {
      clearTimeout(timer);
      S.available = false;
      return false;
    });
  }

  /* --------------------------------------------------------------- actions */
  function scan() {
    if (!S.available) return Promise.resolve([]);
    S.scanning = true;
    notify();
    return post('/api/wifi/scan').then(function (s) {
      S.scanning = false;
      apply(s);
      notify();
      return S.devices;
    }).catch(function (e) {
      S.scanning = false; notify();
      App.ui.toast('Recherche Wi-Fi impossible : ' + e.message, 'danger', 4200);
      return [];
    });
  }

  function connect(dev) {
    if (!dev || !dev.host) {
      App.ui.toast('Adresse du home trainer inconnue : saisissez son IP', 'warn', 4200);
      return Promise.resolve(false);
    }
    S.connecting = true; notify();
    return post('/api/wifi/connect', { host: dev.host, port: dev.port || 36866, name: dev.name }).then(function (r) {
      if (r && r.error) App.ui.toast('Wi-Fi : ' + r.error, 'danger', 4600);
      apply(r);
      return S.connected;
    }).catch(function (e) {
      S.connecting = false; notify();
      App.ui.toast('Connexion Wi-Fi impossible : ' + e.message, 'danger', 4600);
      return false;
    });
  }

  function addManual(host, port, name) {
    return post('/api/wifi/manual', { host: host, port: port || 36866, name: name }).then(function (s) {
      apply(s); return S.devices;
    });
  }

  function disconnect() {
    return post('/api/wifi/disconnect').then(function (s) {
      apply(s);
      App.ui.toast('Liaison Wi-Fi fermée', 'info');
      return true;
    });
  }

  function target(w) {
    return post('/api/wifi/target', { watts: w }).then(function (r) {
      if (r && r.ok) { S.target = Math.round(w); }
      else if (r && r.error) App.ui.toast('Consigne Wi-Fi : ' + r.error, 'danger', 4200);
      return r;
    }).catch(function () { return { ok: false, error: 'serveur local injoignable' }; });
  }
  function sim(grade, crr, cda) {
    return post('/api/wifi/sim', { grade: grade, crr: crr, cda: cda }).then(function (r) {
      if (r && !r.ok && r.error) App.ui.toast('Pente Wi-Fi : ' + r.error, 'danger', 4200);
      return r;
    }).catch(function () { return { ok: false, error: 'serveur local injoignable' }; });
  }
  function stop() {
    return post('/api/wifi/stop').then(function (r) { return r; }).catch(function () { return { ok: false }; });
  }

  function isOn() { return S.available && !!S.connected; }

  /* --------------------------------------------------------- interface */
  var watchers = [];
  function watch(fn) { watchers.push(fn); return function () { var i = watchers.indexOf(fn); if (i >= 0) watchers.splice(i, 1); }; }
  function notify() { watchers.forEach(function (f) { try { f(S); } catch (e) { } }); }

  function badge() {
    if (S.connected) return '<span class="chip chip-ok">' + App.icon('wifi', 13) + ' Wi-Fi</span>';
    if (S.connecting) return '<span class="chip chip-wait">Connexion…</span>';
    return '';
  }

  function panelHTML() {
    if (!S.available) {
      return '<div class="bt-note" style="margin-top:14px">' + App.icon('wifi', 18) +
        '<div><b>Wi-Fi — appli de bureau</b><p>La liaison Wi-Fi (home trainer direct ou pont BikeControl) ' +
        'demande le programme local : lancez <b>GPX Trainer</b> sur l\'ordinateur, l\'application s\'ouvre ' +
        'sur <b>localhost</b> et le Wi-Fi devient disponible ici. Le Bluetooth fonctionne dans les deux cas.</p></div></div>';
    }
    if (S.connected) {
      return '<div class="dev-item"><span class="ok">' + App.icon('wifi', 16) + '</span><div style="flex:1">' +
        '<b>' + App.esc(S.name || 'Home trainer Wi-Fi') + '</b>' +
        '<div style="color:var(--tx-3);font-size:11px">' + App.esc((S.host || '') + ':' + (S.port || '')) +
        ' · DirCon' + (S.ready ? '' : ' (initialisation…)') + '</div></div></div>' +
        '<div class="dev-item"><span class="' + (S.control ? 'ok' : 'no') + '">' +
        App.icon(S.control ? 'check' : 'x', 16) + '</span><div style="flex:1">Contrôle ERG ' +
        (S.control ? 'actif' : 'en attente') + '</div></div>' +
        '<div class="dev-item"><span class="' + (S.frames ? 'ok' : 'no') + '">' +
        App.icon(S.frames ? 'check' : 'x', 16) + '</span><div style="flex:1">' +
        (S.frames ? S.frames + ' paquet(s) reçu(s)' : 'Aucune donnée reçue') +
        '<span style="display:block;color:var(--tx-3);font-size:11px">' +
        (S.lastFrameAt ? 'dernier il y a ' + Math.max(0, Math.round((Date.now() - S.lastFrameAt) / 1000)) + ' s' : 'abonnements envoyés') +
        '</span></div></div>' +
        '<div style="margin-top:10px;display:flex;gap:8px">' +
        '<button class="btn btn-ghost btn-sm" data-wifi-diag="1">' + App.icon('list', 14) + ' Journal</button>' +
        '<button class="btn btn-ghost btn-sm" data-wifi-resub="1">' + App.icon('refresh', 14) + ' Relancer</button></div>';
    }
    if (S.scanning) {
      return '<div style="margin-top:12px;color:var(--tx-3);font-size:12.5px">Recherche des home trainers Wi-Fi sur le réseau…</div>';
    }
    if (S.devices.length) {
      return '<div style="margin-top:12px;display:grid;gap:8px">' + S.devices.map(function (d, i) {
        return '<button class="btn btn-ghost" data-wifi-connect="' + i + '" style="justify-content:flex-start;text-align:left">' +
          App.icon('wifi', 16) + ' <span style="flex:1">' + App.esc(d.name) +
          '<span style="display:block;color:var(--tx-3);font-size:11px">' + App.esc((d.host || 'résolution…') + ':' + d.port) + '</span></span>' +
          App.icon('right', 15) + '</button>';
      }).join('') + '</div>';
    }
    return '';
  }

  function diagModal() {
    get('/api/wifi/diag').then(function (d) {
      var lines = [];
      if (!d || !d.frames && !(d.log || []).length) {
        lines.push('Aucun journal : la liaison n\'a rien reçu.');
      } else {
        lines.push('Paquets : ' + (d.frames || 0));
        lines.push('Services : ' + ((d.services || []).map(function (x) { return (x.name || '?') + ' ' + x.uuid; }).join(', ') || 'aucun'));
        lines.push('Caractéristiques : ' + ((d.chars || []).map(function (x) { return (x.name || '?') + ' ' + x.uuid; }).join(', ') || 'aucune'));
        lines.push('Abonnements : ' + ((d.subscribed || []).map(function (u) { return '0x' + Number(u).toString(16); }).join(', ') || 'aucun'));
        lines.push('Contrôle : ' + (d.control ? 'oui' : 'non') + ' · prêt : ' + (d.ready ? 'oui' : 'non'));
        lines.push('');
        (d.log || []).forEach(function (l) {
          var t = new Date(l.at);
          lines.push(('0' + t.getHours()).slice(-2) + ':' + ('0' + t.getMinutes()).slice(-2) + ':' + ('0' + t.getSeconds()).slice(-2) + ' ' + l.dir + ' ' + l.hex);
        });
      }
      var txt = lines.join('\n');
      var m = App.ui.modal({
        title: 'Journal Wi-Fi (DirCon)',
        body: '<p style="font-size:12px;color:var(--tx-2);margin-bottom:10px">Copiez ce texte et envoyez-le : il dit exactement ce que le home trainer renvoie.</p>' +
          '<textarea class="input" readonly style="width:100%;height:260px;font-family:ui-monospace,Menlo,monospace;font-size:11px;white-space:pre">' + App.esc(txt) + '</textarea>',
        actions: [
          { label: 'Copier', kind: 'ghost', keepOpen: true, onClick: function () {
              try { navigator.clipboard.writeText(txt); App.ui.toast('Journal copié', 'ok'); }
              catch (e) { App.ui.toast('Sélectionnez le texte pour le copier', 'warn'); }
            } },
          { label: 'Fermer', kind: 'primary' }
        ]
      });
    }).catch(function () { App.ui.toast('Journal indisponible (serveur local ?)', 'warn'); });
  }

  function bindPanel(root) {
    if (!root) return;
    root.querySelectorAll('[data-wifi-diag]').forEach(function (b) {
      b.addEventListener('click', function () { diagModal(); });
    });
    root.querySelectorAll('[data-wifi-resub]').forEach(function (b) {
      b.addEventListener('click', function () {
        post('/api/wifi/resubscribe').then(function () { App.ui.toast('Abonnements relancés', 'ok'); });
      });
    });
    root.querySelectorAll('[data-wifi-connect]').forEach(function (b) {
      b.addEventListener('click', function () {
        var d = S.devices[+b.dataset.wifiConnect];
        if (d) connect(d);
      });
    });
  }

  function openPanel() {
    var body = '';
    body += '<p style="font-size:12.5px;color:var(--tx-2);margin-bottom:12px">' +
      (S.available
        ? 'Le home trainer (ou le pont BikeControl) doit être sur le même réseau que cet ordinateur. La découverte est automatique ; l\'adresse IP reste saisissable à la main.'
        : 'Le Wi-Fi nécessite l\'application de bureau. Le Bluetooth, lui, fonctionne directement dans le navigateur.') + '</p>';
    body += '<div id="wifi-panel">' + panelHTML() + '</div>';
    if (S.available) {
      body += '<div style="display:flex;gap:8px;margin-top:14px">' +
        '<input class="input" id="wifi-ip" placeholder="192.168.1.42" style="flex:1" />' +
        '<input class="input" id="wifi-port" placeholder="36866" style="width:88px" />' +
        '<button class="btn btn-ghost" id="wifi-add">Ajouter</button></div>';
    }
    var actions = [];
    if (S.available && S.connected) actions.push({ label: 'Déconnecter', kind: 'danger', onClick: function () { disconnect(); } });
    if (S.available) actions.push({ label: 'Rechercher', kind: 'ghost', keepOpen: true, onClick: function () { scan(); } });
    actions.push({ label: 'Fermer', kind: 'primary' });

    var m = App.ui.modal({ title: 'Liaison Wi-Fi', body: body, actions: actions });
    var root = m.el;
    bindPanel(root);
    var off = watch(function () {
      var p = root.querySelector('#wifi-panel');
      if (p) { p.innerHTML = panelHTML(); bindPanel(root); }
    });
    root.addEventListener('click', function (e) { if (e.target === root) off(); });

    var add = root.querySelector('#wifi-add');
    if (add) add.addEventListener('click', function () {
      var ip = (root.querySelector('#wifi-ip') || {}).value || '';
      var pt = (root.querySelector('#wifi-port') || {}).value || '';
      if (!ip) return App.ui.toast('Saisissez l\'adresse IP du home trainer', 'warn');
      addManual(ip.trim(), parseInt(pt, 10) || 36866).then(function (list) {
        var p = root.querySelector('#wifi-panel');
        if (p) { p.innerHTML = panelHTML(); bindPanel(root); }
        if (list && list.length) {
          var d = list[list.length - 1];
          connect(d);
        }
      });
    });
  }

  /* --------------------------------- routage des consignes vers le Wi-Fi */
  var orig = {
    setTargetPower: App.bt.setTargetPower,
    setSimulation: App.bt.setSimulation,
    stopControl: App.bt.stopControl,
    requestControl: App.bt.requestControl,
    startMachine: App.bt.startMachine,
    disconnect: App.bt.disconnect
  };

  App.bt.setTargetPower = function (w) {
    if (isOn()) return target(w).then(function (r) { return !!(r && r.ok); });
    return orig.setTargetPower.apply(App.bt, arguments);
  };
  App.bt.setSimulation = function (g, crr, cda) {
    if (isOn()) return sim(g, crr, cda).then(function (r) { return !!(r && r.ok); });
    return orig.setSimulation.apply(App.bt, arguments);
  };
  App.bt.stopControl = function () {
    if (isOn()) return stop();
    return orig.stopControl.apply(App.bt, arguments);
  };
  App.bt.requestControl = function () {
    if (isOn()) return Promise.resolve(!!S.control);
    return orig.requestControl.apply(App.bt, arguments);
  };
  App.bt.startMachine = function () {
    if (isOn()) return false;
    return orig.startMachine.apply(App.bt, arguments);
  };
  App.bt.disconnect = function () {
    if (isOn() || S.connecting) { disconnect(); }
    return orig.disconnect.apply(App.bt, arguments);
  };

  App.wifi = {
    init: init,
    scan: scan,
    connect: connect,
    disconnect: disconnect,
    addManual: addManual,
    openPanel: openPanel,
    panelHTML: panelHTML,
    badge: badge,
    watch: watch,
    isOn: isOn,
    available: function () { return S.available; },
    state: S,
    _apply: apply,
    _diag: diagModal
  };

  /* Démarrage dès que la page est prête */
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
