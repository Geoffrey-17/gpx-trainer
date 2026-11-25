/* ==========================================================================
   library.js — traces, historique, réglages (+ import GPX partagé)
   ========================================================================== */
(function () {
  'use strict';
  var App = window.App;

  /* ------------------------------------------------------ vignette profil */
  App.ui.sparkline = function (arr) {
    if (!arr || arr.length < 2) {
      return '<svg viewBox="0 0 100 32" preserveAspectRatio="none" style="width:100%;height:100%;display:block">' +
        '<line x1="0" y1="26" x2="100" y2="26" stroke="rgba(255,255,255,.14)" stroke-width="1" vector-effect="non-scaling-stroke"/></svg>';
    }
    var n = arr.length;
    var pts = arr.map(function (v, i) {
      return (i / (n - 1) * 100).toFixed(2) + ',' + (27 - Math.max(0, Math.min(1, v)) * 22).toFixed(2);
    }).join(' ');
    return '<svg viewBox="0 0 100 32" preserveAspectRatio="none" style="width:100%;height:100%;display:block">' +
      '<polygon points="0,32 ' + pts + ' 100,32" fill="rgba(201,249,79,.13)"/>' +
      '<polyline points="' + pts + '" fill="none" stroke="rgba(201,249,79,.8)" stroke-width="1.3" vector-effect="non-scaling-stroke"/></svg>';
  };

  /* --------------------------------------------------------- import GPX */
  App.saveParsedRoute = async function (route, filename) {
    var thumb = App.geo.thumbnailProfile(route, 96);
    var res = await App.api('insert_route', {
      name: (route.name || 'Trace').slice(0, 120),
      source_file: filename || null,
      distance_m: Math.round(route.total),
      elev_gain: Math.round(route.gain),
      elev_loss: Math.round(route.loss),
      min_ele: route.hasEle ? Math.round(route.minEle * 10) / 10 : null,
      max_ele: route.hasEle ? Math.round(route.maxEle * 10) / 10 : null,
      has_elevation: !!route.hasEle,
      point_count: route.pts.length,
      track: App.geo.toTrackJSON(route),
      profile: thumb ? JSON.stringify(thumb) : null
    });
    return App.one(res);
  };

  App.importGPX = async function (files) {
    var added = 0, errors = [];
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      if (!/\.(gpx|xml)$/i.test(f.name)) { errors.push(f.name + ' : format non reconnu'); continue; }
      try {
        if (f.size > 24 * 1024 * 1024) throw new Error('fichier trop volumineux (max 24 Mo)');
        var text = await f.text();
        var route = App.geo.parseGPX(text, f.name.replace(/\.[^.]+$/, ''));
        await App.saveParsedRoute(route, f.name);
        added++;
        App.ui.toast('« ' + route.name + ' » importée · ' + App.fmt.dec1(route.total / 1000) + ' km');
      } catch (e) {
        console.error('[error] gpx ' + f.name, e);
        errors.push(f.name + ' : ' + (e.message || 'lecture impossible'));
      }
    }
    await App.refreshRoutes();
    if (errors.length) App.ui.toast(errors[0], 'danger', 5000);
    return { added: added, errors: errors };
  };

  /* ================================================================ traces */
  App.screens.routes = {
    render: function (view) {
      var routes = App.state.routes || [];
      view.innerHTML =
        '<div class="page-head">' +
          '<div><h1>Mes traces GPX</h1>' +
            '<p class="sub">Vos parcours sont stockés dans l\'application et disponibles à chaque session.</p></div>' +
          '<div class="head-actions">' +
            '<button class="btn btn-ghost" id="rt-demo">' + App.icon('zap', 16) + ' Démo</button>' +
            '<button class="btn btn-primary" id="rt-add">' + App.icon('upload', 16) + ' Importer des GPX</button>' +
            '<input type="file" id="rt-file" accept=".gpx,.xml" multiple hidden>' +
          '</div>' +
        '</div>' +
        '<div id="rt-detail"></div>' +
        (routes.length
          ? '<div class="route-grid">' + routes.map(routeCard).join('') + '</div>'
          : '<div class="card"><div class="empty"><div class="ic-wrap">' + App.icon('route', 24) + '</div>' +
              '<h3>Aucune trace</h3><p>Importez vos fichiers GPX pour rouler dessus avec la carte et le profil altimétrique.</p>' +
              '<button class="btn btn-sm btn-primary" id="rt-add2">Choisir des fichiers</button></div></div>') +
        '<div class="dropzone" id="rt-drop" style="margin-top:16px;padding:18px">' +
          '<b style="font-size:13px">Glissez-déposez des fichiers GPX ici</b>' +
          '<small>Ils seront ajoutés à votre bibliothèque</small>' +
        '</div>' + (App.files ? App.files.stripHTML('gpx') : '');

      if (App.files) App.files.bind(view);
      var file = view.querySelector('#rt-file');
      ['rt-add', 'rt-add2'].forEach(function (id) {
        var b = view.querySelector('#' + id);
        if (b) b.addEventListener('click', function () { file.click(); });
      });
      file.addEventListener('change', async function () {
        if (file.files && file.files.length) { await App.importGPX(file.files); App.rerender(); }
        file.value = '';
      });
      var drop = view.querySelector('#rt-drop');
      ['dragenter', 'dragover'].forEach(function (ev) {
        drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); });
      });
      ['dragleave', 'drop'].forEach(function (ev) {
        drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); });
      });
      drop.addEventListener('drop', async function (e) {
        if (e.dataTransfer && e.dataTransfer.files.length) {
          await App.importGPX(e.dataTransfer.files);
          App.rerender();
        }
      });
      view.querySelector('#rt-demo').addEventListener('click', async function () {
        try {
          var route = App.geo.parseGPX(App.geo.demoGPX(), 'Démo · Col de la Croix');
          await App.saveParsedRoute(route, 'demo-col-de-la-croix.gpx');
          await App.refreshRoutes();
          App.ui.toast('Trace de démonstration importée');
          App.rerender();
        } catch (err) { App.ui.toast('Génération impossible', 'danger'); }
      });
      view.querySelectorAll('[data-open]').forEach(function (b) {
        b.addEventListener('click', function () {
          if (!App.routeDetail) return;
          var host = view.querySelector('#rt-detail');
          App.routeDetail.open(+b.dataset.open, host);
          if (host && host.scrollIntoView) host.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });
      });
      view.querySelectorAll('[data-start]').forEach(function (b) {
        b.addEventListener('click', function () { App.go('ride', { routeId: +b.dataset.start }); });
      });
      view.querySelectorAll('[data-del]').forEach(function (b) {
        b.addEventListener('click', async function () {
          var ok = await App.ui.confirm('Supprimer cette trace ?', 'Vos sorties passées restent dans l\'historique.', 'Supprimer', true);
          if (!ok) return;
          var rr = (App.state.routes || []).filter(function (x) { return x.id === +b.dataset.del; })[0];
          if (rr && App.files) App.files.ignoreRoute(rr.source_file);
          await App.api('delete_route', { id: +b.dataset.del });
          await App.refreshRoutes();
          App.ui.toast('Trace supprimée');
          App.rerender();
        });
      });
    }
  };

  function routeCard(r) {
    var prof = null;
    try { prof = r.profile ? JSON.parse(r.profile) : null; } catch (e) { }
    return '<div class="route-card">' +
      '<div class="rc-body" data-open="' + r.id + '" title="Ouvrir le profil pour choisir le point de départ">' +
        '<div class="rc-head"><h3>' + App.esc(r.name) + '</h3>' +
          (r.has_elevation ? '<span class="badge orange">D+ ' + App.fmt.int(r.elev_gain) + ' m</span>'
                           : '<span class="badge">Sans altimétrie</span>') + '</div>' +
        '<div class="rc-meta">' +
          '<span><b>' + App.fmt.km(r.distance_m) + '</b> km</span>' +
          '<span><b>' + App.fmt.int(r.point_count) + '</b> pts</span>' +
          '<span style="color:var(--tx-3)">' + App.fmt.date(r.created_at) + '</span>' +
        '</div>' +
        '<div class="rc-spark">' + App.ui.sparkline(prof) + '</div>' +
        '<div class="rc-pick-hint">' + App.icon('target', 12) + ' Choisir le départ sur le profil</div>' +
      '</div>' +
      '<div class="rc-actions">' +
        '<button class="btn btn-primary btn-sm" style="flex:1" data-start="' + r.id + '">' + App.icon('play', 13) + ' Rouler</button>' +
        '<button class="btn btn-sm btn-ghost btn-icon" data-del="' + r.id + '" title="Supprimer">' + App.icon('trash', 15) + '</button>' +
      '</div>' +
    '</div>';
  }

  /* ============================================================= historique */
  App.screens.history = {
    render: function (view) {
      var rides = App.state.rides || [];
      var st = App.state.stats || {};
      view.innerHTML =
        '<div class="page-head">' +
          '<div><h1>Historique</h1><p class="sub">Toutes vos sorties enregistrées, sur trace ou en séance.</p></div>' +
          '<div class="head-actions">' +
            (rides.length ? '<button class="btn btn-ghost" id="hi-csv">' + App.icon('download', 16) + ' Export CSV</button>' : '') +
          '</div>' +
        '</div>' +
        '<div class="hist-sum">' +
          kpi('Sorties', App.fmt.int(st.ride_count || 0), '') +
          kpi('Distance', App.fmt.km(st.distance_m || 0, 1), 'km') +
          kpi('Temps', App.fmt.dur(st.duration_s || 0), '') +
          kpi('Dénivelé', App.fmt.int(st.elev_gain || 0), 'm') +
        '</div>' +
        (rides.length
          ? '<div class="card" style="overflow:hidden"><div class="tbl-wrap"><table class="tbl">' +
              '<thead><tr><th>Sortie</th><th>Type</th><th class="r">Durée</th><th class="r">Distance</th>' +
              '<th class="r">P. moy.</th><th class="r">Cadence</th><th class="r">FC moy.</th><th class="r">D+</th><th></th></tr></thead><tbody>' +
              rides.map(row).join('') +
            '</tbody></table></div></div>'
          : '<div class="card"><div class="empty"><div class="ic-wrap">' + App.icon('clock', 24) + '</div>' +
              '<h3>Aucune sortie enregistrée</h3>' +
              '<p>Terminez une sortie sur trace ou une séance pour la retrouver ici avec sa durée, sa distance et sa puissance moyenne.</p>' +
              '<div style="display:flex;gap:8px"><button class="btn btn-sm" data-go="ride">Rouler</button>' +
              '<button class="btn btn-sm btn-primary" data-go="training">Lancer une séance</button></div></div></div>');

      var csv = view.querySelector('#hi-csv');
      if (csv) csv.addEventListener('click', function () {
        var head = 'date;titre;type;duree_s;distance_m;puissance_moyenne_w;cadence_moyenne;fc_moyenne;fc_max;denivele_m\n';
        var body = rides.map(function (r) {
          return [new Date(r.started_at).toISOString(), (r.title || '').replace(/;/g, ','), r.kind,
            r.duration_s, Math.round(r.distance_m), r.avg_power ? Math.round(r.avg_power) : '',
            r.avg_cadence ? Math.round(r.avg_cadence) : '', r.avg_hr ? Math.round(r.avg_hr) : '',
            r.max_hr ? Math.round(r.max_hr) : '', r.elev_gain ? Math.round(r.elev_gain) : ''].join(';');
        }).join('\n');
        var text = head + body;
        try {
          if (window.agentdb && window.agentdb.download) window.agentdb.download(text, 'gpx-trainer-historique.csv');
          else {
            var a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
            a.download = 'gpx-trainer-historique.csv';
            a.click();
          }
        } catch (e) { App.ui.toast('Export impossible', 'danger'); }
      });

      view.querySelectorAll('[data-fit]').forEach(function (b) {
        b.addEventListener('click', async function () {
          if (b.disabled) return;
          b.disabled = true;
          try {
            var one = App.one(await App.api('get_ride', { id: +b.dataset.fit }));
            if (!one) { App.ui.toast('Sortie introuvable', 'danger'); b.disabled = false; return; }
            var bytes = App.fit.fromRide(one, App.state.settings.ftp);
            App.fit.download(bytes, App.fit.filename({
              start: Math.round(new Date(one.started_at).getTime() / 1000),
              title: one.title
            }));
            App.ui.toast('Fichier .fit généré', 'ok');
          } catch (e) {
            console.error('[fit] historique', e);
            App.ui.toast('Export .fit impossible', 'danger', 4200);
          }
          b.disabled = false;
        });
      });

      view.querySelectorAll('[data-del]').forEach(function (b) {
        b.addEventListener('click', async function () {
          var ok = await App.ui.confirm('Supprimer cette sortie ?', 'Cette action retirera la sortie de votre historique.', 'Supprimer', true);
          if (!ok) return;
          await App.api('delete_ride', { id: +b.dataset.del });
          await App.refreshRides();
          App.ui.toast('Sortie supprimée');
          App.rerender();
        });
      });
      view.querySelectorAll('[data-go]').forEach(function (b) {
        b.addEventListener('click', function () { App.go(b.dataset.go); });
      });

      function kpi(k, v, u) {
        return '<div class="kpi"><span class="k">' + k + '</span><span class="v">' + v +
          (u ? '<small>' + u + '</small>' : '') + '</span></div>';
      }
      function row(r) {
        var isWo = r.kind === 'workout';
        return '<tr>' +
          '<td><div style="font-weight:550">' + App.esc(r.title || 'Sortie') + '</div>' +
            '<div style="font-size:11px;color:var(--tx-3)">' + App.fmt.dateTime(r.started_at) + '</div></td>' +
          '<td><span class="badge ' + (isWo ? 'blue' : 'lime') + '">' + (isWo ? 'Séance' : 'GPX') + '</span></td>' +
          '<td class="r n">' + App.fmt.clock(r.duration_s) + '</td>' +
          '<td class="r n">' + (r.distance_m > 0 ? App.fmt.km(r.distance_m) + ' km' : '—') + '</td>' +
          '<td class="r n">' + (r.avg_power ? Math.round(r.avg_power) + ' W' : '—') + '</td>' +
          '<td class="r n">' + (r.avg_cadence ? Math.round(r.avg_cadence) + ' rpm' : '—') + '</td>' +
          '<td class="r n">' + (r.avg_hr ? Math.round(r.avg_hr) + ' bpm' : '—') + '</td>' +
          '<td class="r n">' + (r.elev_gain ? Math.round(r.elev_gain) + ' m' : '—') + '</td>' +
          '<td class="r" style="white-space:nowrap">' +
            '<button class="btn btn-sm btn-ghost btn-icon" data-fit="' + r.id + '" title="Exporter en .fit (Garmin, Strava)">' +
              App.icon('download', 14) + '</button>' +
            '<button class="btn btn-sm btn-ghost btn-icon" data-del="' + r.id + '" title="Supprimer">' +
              App.icon('trash', 14) + '</button></td>' +
        '</tr>';
      }
    }
  };

  /* =============================================================== réglages */
  /* --- Réglages : liaison BikeControl --- */
  function bikecontrolCard(sup) {
    var st = App.bt.state;
    var isBc = !!(st.connected && st.isBikeControl);
    var linkName = st.link === 'fec' ? 'FE-C' : 'FTMS';
    var bubble = st.connected
      ? '<span class="badge ' + (isBc ? 'lime' : 'blue') + '">' +
          (isBc ? 'BikeControl · pont ' + linkName : App.esc(st.name || 'Appareil')) + '</span>'
      : '<span class="badge">Non lié</span>';

    return '<div class="card card-pad">' +
        '<div class="row-between" style="margin-bottom:10px">' +
          '<h3 style="font-size:14px">Liaison BikeControl</h3>' + bubble +
        '</div>' +
        '<p style="font-size:12px;color:var(--tx-2);line-height:1.5">' +
          'BikeControl (ex-SwiftControl) se place <b>entre</b> votre home trainer et cette application. ' +
          'Votre home trainer est appairé à BikeControl, qui se présente ensuite à son tour comme un home trainer. ' +
          'Vos manettes (Zwift Click / Play, Shimano Di2, SRAM AXS…) gèrent alors les braquets pendant que l\'application ' +
          'pilote la résistance du mode ERG.' +
        '</p>' +
        '<ol class="bc-steps">' +
          '<li>Ouvrez <b>BikeControl</b> sur l\'ordinateur ou le téléphone, puis appairez-y votre home trainer.</li>' +
          '<li>Activez le <b>pont Bluetooth</b> (virtual shifting) : BikeControl se remet à diffuser, sous le nom « BikeControl ».</li>' +
          '<li>Ici, cliquez sur <b>Rechercher BikeControl</b> et choisissez « BikeControl » dans la fenêtre du navigateur.</li>' +
          '<li>Le bandeau <b>Matériel</b> ci-dessus affiche alors « BikeControl · pont FTMS » : les consignes ERG passent par le pont.</li>' +
        '</ol>' +
        '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:16px">' +
          '<button class="btn btn-primary btn-sm" id="st-bc"' + (sup.ok ? '' : ' disabled') +
            '>' + App.icon('bt', 15) + ' Rechercher BikeControl</button>' +
          (st.connected
            ? '<button class="btn btn-sm" id="st-bc-off">' + App.icon('x', 15) + ' Déconnecter</button>'
            : '') +
        '</div>' +
        '<div class="bt-note" style="margin-top:14px">' + App.icon('wifi', 18) +
          '<div><b>Wi-Fi et Bluetooth</b><p>' +
            'Dans l\'<b>appli de bureau</b> (GPX Trainer lancé sur l\'ordinateur), le pont Wi-Fi de BikeControl et le ' +
            'home trainer en Wi-Fi direct sont tous deux utilisables, en plus du Bluetooth. La présente version ' +
            'hébergée reste limitée au Bluetooth ; ouvrez la modale <b>Capteurs</b> pour voir l\'état des deux liaisons.' +
          '</p></div></div>' +
        '<p class="note" style="margin-top:12px">' + App.icon('info', 13) +
          '<span>Si BikeControl n\'apparaît pas : vérifiez que son pont diffuse bien, que le home trainer n\'est pas déjà ' +
          'connecté à une autre application, et que Bluetooth est autorisé pour le navigateur. ' +
          'Un home trainer qui refuse la commande FTMS bascule automatiquement en <b>FE-C</b> (Tacx / Garmin).</span></p>' +
      '</div>';
  }

  App.screens.settings = {
    render: function (view) {
      var s = App.state.settings;
      var sup = App.btSupport();
      var draft = { ftp: s.ftp, weight: s.weight, rider_name: s.rider_name || '', hr_max: s.hr_max || 190, sound: s.sound, age: s.age || null };

      view.innerHTML =
        '<div class="page-head">' +
          '<div><h1>Réglages</h1><p class="sub">Votre FTP sert de référence à toutes les zones de la séance et aux cibles de puissance.</p></div>' +
          '<div class="head-actions"><button class="btn btn-primary" id="st-save" disabled>Enregistrer</button></div>' +
        '</div>' +
        '<div class="grid-2" style="align-items:start">' +
          '<div class="stack">' +
            '<div class="card card-pad">' +
              '<div class="row-between" style="margin-bottom:12px">' +
                '<h3 style="font-size:14px">FTP — puissance au seuil</h3>' +
                '<span class="badge lime" id="st-ftp-badge">' + s.ftp + ' W</span>' +
              '</div>' +
              '<div style="display:flex;align-items:center;gap:12px">' +
                '<button class="btn btn-icon" id="st-minus">−</button>' +
                '<input class="input" type="number" id="st-ftp" min="80" max="600" step="1" value="' + s.ftp + '" style="text-align:center;font-family:var(--num);font-size:26px;height:56px">' +
                '<button class="btn btn-icon" id="st-plus">+</button>' +
              '</div>' +
              '<input type="range" id="st-ftp-range" min="100" max="500" step="1" value="' + s.ftp + '" style="margin-top:14px">' +
              '<p class="note" style="margin-top:8px">' + App.icon('info', 13) +
                '<span>Si vous connaissez votre FTP en watts, saisissez-la directement. Les zones Z1 à Z7 se recalculent aussitôt.</p>' +
            '</div>' +
            '<div class="card card-pad">' +
              '<h3 style="font-size:14px;margin-bottom:12px">Profil</h3>' +
              '<div class="grid-2" style="gap:12px">' +
                '<div class="field"><label>Prénom</label><input class="input" id="st-name" value="' + App.esc(draft.rider_name) + '" placeholder="Optionnel"></div>' +
                '<div class="field"><label>Âge</label><input class="input" type="number" id="st-age" min="12" max="99" step="1" value="' + (draft.age != null ? draft.age : '') + '" placeholder="ex. 42"></div>' +
                '<div class="field"><label>Poids (kg)</label><input class="input" type="number" id="st-weight" min="35" max="180" step="0.5" value="' + draft.weight + '"></div>' +
                '<div class="field"><label>FC max (bpm)</label><input class="input" type="number" id="st-hr" min="120" max="230" step="1" value="' + draft.hr_max + '"></div>' +
              '</div>' +
              '<div id="st-hr-hint" style="margin-top:10px"></div>' +
              '<div class="field" style="margin-top:10px"><label>Son</label>' +
                '<label class="check" style="height:40px"><input type="checkbox" id="st-sound"' + (draft.sound ? ' checked' : '') + '> Bips de séance</label>' +
              '</div>' +
              '<p class="note" style="margin-top:10px">' + App.icon('info', 13) +
                '<span>Le poids sert au calcul des watts par kilo et de la vitesse simulée sur les traces (cycliste + 7 kg de vélo). ' +
                'L\'âge sert à estimer la FC max, la FC max aux zones cardio et les calories.</span></p>' +
            '</div>' +
            '<div class="card card-pad">' +
              '<h3 style="font-size:14px;margin-bottom:12px">Matériel</h3>' +
              '<div class="row-between" style="margin-bottom:12px">' +
                '<div><div style="font-weight:550;font-size:13px" id="st-dev-name">' + (App.bt.state.connected ? App.esc(App.bt.state.name) : 'Aucun capteur connecté') + '</div>' +
                '<div style="font-size:11.5px;color:var(--tx-3)">Web Bluetooth · FTMS / Cycling Power</div></div>' +
                '<button class="btn btn-sm" id="st-dev">' + App.icon('bt', 15) + ' Gérer</button>' +
              '</div>' +
              '<div class="bt-note' + (sup.ok ? '' : ' bt-warn') + '">' + App.icon(sup.ok ? 'info' : 'alert', 18) +
                '<div><b>' + (sup.ok ? 'Navigateur compatible' : 'Web Bluetooth indisponible ici') + '</b><p>' +
                (sup.ok
                  ? 'Connectez votre home trainer pour lire vitesse, puissance et cadence, et piloter la résistance en mode ERG.'
                  : 'Chrome ou Edge sur ordinateur, ou Chrome sur Android. Sur Safari / iPhone, l\'application reste complète en mode manuel et simulé.') +
                '</p></div></div>' +
            '</div>' +
            '<div class="card card-pad">' +
              '<h3 style="font-size:14px;margin-bottom:6px">Mes données</h3>' +
              '<p style="font-size:11.5px;color:var(--tx-3)">Profil, traces, séances et historique sont enregistrés dans le dossier ' +
                '<b style="color:var(--tx-2)">Profil</b> de l\'application. Une mise à jour du logiciel ne le remplace jamais.</p>' +
              '<div id="st-data-info" style="font-size:11px;color:var(--tx-3);margin-top:6px">—</div>' +
              '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">' +
                '<button class="btn btn-sm" id="st-backup">' + App.icon('download', 15) + ' Exporter une sauvegarde</button>' +
              '</div>' +
              '<p class="note" style="margin-top:10px">' + App.icon('info', 13) +
                '<span>La sauvegarde est un fichier .json daté : copiez-le sur une clé USB ou dans votre cloud. Pour restaurer, remplacez Profil\\db.json par ce fichier, puis relancez l\'application.</span></p>' +
            '</div>' +
          '</div>' +
          '<div class="stack">' +
            '<div class="card card-pad" id="st-prof-card">' +
              '<div class="row-between" style="margin-bottom:10px">' +
                '<h3 style="font-size:14px">Profil du cycliste</h3>' +
                '<span class="badge" id="st-prof-name">' + App.esc(draft.rider_name || 'Sans prénom') + '</span>' +
              '</div>' +
              '<div class="grid-2" style="gap:10px">' +
                '<div><div style="font-size:11px;color:var(--tx-3)">Puissance / poids</div>' +
                  '<div style="font-family:var(--num);font-size:24px;color:var(--lime)"><span id="st-wkg">—</span><i style="font-size:12px;font-style:normal;color:var(--tx-3)"> W/kg</i></div></div>' +
                '<div><div style="font-size:11px;color:var(--tx-3)">FC max retenue</div>' +
                  '<div style="font-family:var(--num);font-size:24px"><span id="st-prof-hr">—</span><i style="font-size:12px;font-style:normal;color:var(--tx-3)"> bpm</i></div></div>' +
              '</div>' +
              '<div id="st-hrzones" style="margin-top:12px"></div>' +
            '</div>' +
            '<div class="card card-pad">' +
              '<h3 style="font-size:14px;margin-bottom:4px">Zones de puissance</h3>' +
              '<p style="font-size:11.5px;color:var(--tx-3);margin-bottom:10px">Calculées sur un FTP de <b id="st-zftp" style="color:var(--tx-2)">' + s.ftp + ' W</b></p>' +
              '<div id="st-zones"></div>' +
            '</div>' +
            bikecontrolCard(sup) +
          '</div>' +
        '</div>';

      var $ = function (id) { return view.querySelector('#' + id); };
      var saveBtn = $('st-save');

      /* Dossier Profil : emplacement et sauvegarde des données */
      (function dataCard() {
        fetch('/api/profile/info').then(function (r) { return r.ok ? r.json() : null; }).then(function (info) {
          var el = $('st-data-info');
          if (!el || !info) return;
          var c = info.counts || {};
          el.innerHTML = App.esc(info.dir) + '<br>' + (c.routes || 0) + ' trace(s) · ' +
            (c.workouts || 0) + ' séance(s) · ' + (c.rides || 0) + ' sortie(s)';
        }).catch(function () { });
        var b = $('st-backup');
        if (!b) return;
        b.addEventListener('click', function () {
          b.disabled = true;
          fetch('/api/profile/export').then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.blob();
          }).then(function (blob) {
            var url = URL.createObjectURL(blob);
            var a = document.createElement('a');
            a.href = url;
            a.download = 'profil-gpx-trainer-' + new Date().toISOString().slice(0, 10) + '.json';
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
            App.ui.toast('Sauvegarde téléchargée', 'ok');
          }).catch(function () {
            App.ui.toast('Sauvegarde disponible dans l\'application de bureau', 'warn', 4600);
          }).then(function () { b.disabled = false; });
        });
      })();

      function markDirty() { saveBtn.disabled = false; saveBtn.textContent = 'Enregistrer les modifications'; }
      function clampFtp(v) { return Math.max(80, Math.min(600, Math.round(v || 0))); }

      function setFtp(v, fromRange) {
        draft.ftp = clampFtp(v);
        if (!fromRange) $('st-ftp-range').value = Math.min(500, draft.ftp);
        if (fromRange) $('st-ftp').value = draft.ftp;
        $('st-ftp-badge').textContent = draft.ftp + ' W';
        $('st-zftp').textContent = draft.ftp + ' W';
        App.ui.rangeFill($('st-ftp-range'));
        renderZones();
        markDirty();
      }
      function renderZones() {
        var zones = App.zones(draft.ftp);
        $('st-zones').innerHTML = zones.map(function (z) {
          return '<div class="zone-row"><span class="sw" style="background:' + z.color + '"></span>' +
            '<span class="zn" style="color:' + z.color + '">Z' + z.z + '</span>' +
            '<span class="znm">' + z.name + '</span>' +
            '<span class="zw">' + z.wlo + '–' + (z.hi >= 999 ? '+' : z.whi) + ' W</span></div>';
        }).join('');
      }

      /* Repères dérivés du profil : W/kg, FC max estimée, zones cardio */
      function renderProfile() {
        var w = draft.weight || 75, ftp = draft.ftp || 250;
        var wkg = (ftp / w).toFixed(1).replace('.', ',');
        if ($('st-wkg')) $('st-wkg').textContent = wkg;
        if ($('st-prof-hr')) $('st-prof-hr').textContent = draft.hr_max;
        if ($('st-prof-name')) $('st-prof-name').textContent = draft.rider_name || 'Sans prénom';
        if ($('st-hrzones')) {
          $('st-hrzones').innerHTML = App.hrZoneTable(draft.hr_max).map(function (z) {
            return '<div class="zone-row"><span class="sw" style="background:' + z.color + '"></span>' +
              '<span class="zn" style="color:' + z.color + '">Z' + z.z + '</span>' +
              '<span class="znm">' + z.name + '</span>' +
              '<span class="zw">' + z.bpmLo + '–' + z.bpmHi + ' bpm</span></div>';
          }).join('');
        }
        var est = draft.age ? Math.round(208 - 0.7 * draft.age) : null;
        var hint = $('st-hr-hint');
        if (hint) {
          hint.innerHTML = est
            ? '<div class="folder-strip" style="margin-top:0">' +
                '<span class="fs-ic">' + App.icon('heart', 16) + '</span>' +
                '<div style="flex:1"><b style="font-size:12.5px;color:var(--tx)">FC max estimée ≈ ' + est + ' bpm</b>' +
                  '<span style="color:var(--tx-3);font-size:11.5px"> · ' + draft.age + ' ans, formule de Tanaka</span></div>' +
                '<div class="fs-r"><button class="btn btn-sm btn-ghost" id="st-hr-use">Utiliser</button></div></div>'
            : '<div style="color:var(--tx-3);font-size:11.5px">Renseignez votre âge pour obtenir une estimation de la FC max.</div>';
          var use = $('st-hr-use');
          if (use) use.addEventListener('click', function () {
            draft.hr_max = est;
            $('st-hr').value = est;
            renderProfile();
            markDirty();
          });
        }
      }

      $('st-ftp').addEventListener('change', function () { setFtp(parseFloat(this.value)); renderProfile(); });
      $('st-ftp-range').addEventListener('input', function () { setFtp(parseFloat(this.value), true); });
      $('st-minus').addEventListener('click', function () { setFtp(draft.ftp - 5); });
      $('st-plus').addEventListener('click', function () { setFtp(draft.ftp + 5); });
      $('st-name').addEventListener('input', function () { draft.rider_name = this.value; renderProfile(); markDirty(); });
      $('st-age').addEventListener('change', function () {
        var v = parseInt(this.value);
        draft.age = (v >= 12 && v <= 99) ? v : null;
        renderProfile();
        markDirty();
      });
      $('st-weight').addEventListener('change', function () { draft.weight = Math.max(35, Math.min(180, parseFloat(this.value) || 75)); renderProfile(); markDirty(); });
      $('st-hr').addEventListener('change', function () { draft.hr_max = Math.max(120, Math.min(230, parseInt(this.value) || 190)); renderProfile(); markDirty(); });
      $('st-sound').addEventListener('change', function () { draft.sound = this.checked; markDirty(); });
      $('st-dev').addEventListener('click', function () { App.ui.deviceModal(); });
      var bcBtn = $('st-bc');
      if (bcBtn) bcBtn.addEventListener('click', async function () {
        if (!sup.ok) { App.ui.toast('Web Bluetooth indisponible : utilisez Chrome ou Edge', 'warn', 4200); return; }
        bcBtn.disabled = true;
        var ok = await App.bt.connect('bikecontrol');
        bcBtn.disabled = false;
        if (ok) App.rerender();
      });
      var bcOff = $('st-bc-off');
      if (bcOff) bcOff.addEventListener('click', function () { App.bt.disconnect(); App.rerender(); });

      saveBtn.addEventListener('click', async function () {
        saveBtn.disabled = true;
        saveBtn.textContent = 'Enregistrement…';
        try {
          await App.saveSettings(draft);
          App.ui.toast('Réglages enregistrés');
          App.rerender();
        } catch (e) {
          console.error(e);
          App.ui.toast('Enregistrement impossible', 'danger');
          saveBtn.disabled = false;
          saveBtn.textContent = 'Réessayer';
        }
      });

      App.ui.rangeFill($('st-ftp-range'));
      renderZones();
      renderProfile();
      App.ui.syncGlobals();
    }
  };
})();
