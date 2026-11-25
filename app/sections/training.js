/* ==========================================================================
   training.js — séances : liste, éditeur de blocs, import ZWO/ERG, lecteur
   ========================================================================== */
(function () {
  'use strict';
  var App = window.App;
  var W = App.workout;

  var ed = null;   /* état de l'éditeur */
  var P = null;    /* état du lecteur */

  App.screens.training = {
    render: function (view, params) {
      if (params && params.editor && ed) return renderEditor(view);
      ed = null;
      return renderList(view);
    }
  };

  /* ================================================================ liste */
  function renderList(view) {
    var list = App.state.workouts || [];
    view.innerHTML =
      '<div class="page-head">' +
        '<div><h1>Training par blocs</h1>' +
          '<p class="sub">Construisez votre séance bloc par bloc (Z1 à Z7 en % de FTP), ou importez un fichier ZWO / ERG.</p></div>' +
        '<div class="head-actions">' +
          '<button class="btn btn-ghost" id="wo-import">' + App.icon('upload', 16) + ' Importer ZWO / ERG</button>' +
          '<button class="btn btn-primary" id="wo-new">' + App.icon('plus', 16) + ' Nouvelle séance</button>' +
          '<input type="file" id="wo-file" accept=".zwo,.erg,.xml,.txt" multiple hidden>' +
        '</div>' +
      '</div>' +
      (list.length
        ? '<div class="wo-grid">' + list.map(woCard).join('') + '</div>'
        : '<div class="card"><div class="empty"><div class="ic-wrap">' + App.icon('bars', 24) + '</div>' +
            '<h3>Aucune séance enregistrée</h3>' +
            '<p>Créez une séance dans l\'éditeur de blocs, ou importez un fichier ZWO (Zwift) ou ERG. ' +
            'Chaque séance s\'exécute avec un minuteur, une cible de puissance et le contrôle ERG du home trainer.</p>' +
            '<div style="display:flex;gap:8px;margin-top:4px">' +
              '<button class="btn btn-sm" id="wo-import2">Importer un fichier</button>' +
              '<button class="btn btn-sm btn-primary" id="wo-new2">Créer une séance</button>' +
            '</div></div></div>') +
      (App.files ? App.files.stripHTML('workouts') : '');

    if (App.files) App.files.bind(view);
    var file = view.querySelector('#wo-file');
    ['wo-new', 'wo-new2'].forEach(function (id) {
      var b = view.querySelector('#' + id);
      if (b) b.addEventListener('click', function () {
        ed = { id: null, name: '', description: '', unit: 'pct', blocks: [{ type: 'steady', d: 300, p: 0.65 }, { type: 'steady', d: 600, p: 0.85 }, { type: 'steady', d: 300, p: 0.55 }] };
        App.go('training', { editor: true });
      });
    });
    ['wo-import', 'wo-import2'].forEach(function (id) {
      var b = view.querySelector('#' + id);
      if (b) b.addEventListener('click', function () { file.click(); });
    });
    file.addEventListener('change', function () {
      if (file.files && file.files.length) importFiles(file.files);
      file.value = '';
    });

    view.querySelectorAll('[data-play]').forEach(function (b) {
      b.addEventListener('click', function () { playWorkout(+b.dataset.play); });
    });
    view.querySelectorAll('[data-edit]').forEach(function (b) {
      b.addEventListener('click', function () { editWorkout(+b.dataset.edit); });
    });
    view.querySelectorAll('[data-del]').forEach(function (b) {
      b.addEventListener('click', async function () {
        var w = findWorkout(+b.dataset.del);
        if (!w) return;
        var ok = await App.ui.confirm('Supprimer « ' + w.name + ' » ?', 'La séance sera retirée de la bibliothèque. Vos sorties passées sont conservées.', 'Supprimer', true);
        if (!ok) return;
        if (App.files) App.files.ignoreWorkout(w.name);
        await App.api('delete_workout', { id: w.id });
        await App.refreshWorkouts();
        App.ui.toast('Séance supprimée');
        App.rerender();
      });
    });
  }

  function findWorkout(id) {
    var l = App.state.workouts || [];
    for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
    return null;
  }

  function woCard(w) {
    var blocks = W.fromJSON(w.blocks);
    var total = W.total(blocks);
    var iff = W.IF(blocks), tss = W.TSS(blocks);
    var src = w.source === 'zwo' ? 'ZWO' : w.source === 'erg' ? 'ERG' : 'Manuel';
    return '<div class="wo-card">' +
      '<div class="wo-body">' +
        '<div class="wo-head"><h3>' + App.esc(w.name) + '</h3><span class="badge">' + src + '</span></div>' +
        '<div class="wo-meta">' +
          '<span><b>' + App.fmt.clock(total) + '</b></span>' +
          '<span>TSS <b>' + Math.round(tss) + '</b></span>' +
          '<span>IF <b>' + App.fmt.dec(iff, 2) + '</b></span>' +
          '<span><b>' + Math.round(W.avgP(blocks) * App.state.settings.ftp) + ' W</b> · ' +
            App.wkg(W.avgP(blocks) * App.state.settings.ftp).toFixed(1).replace('.', ',') + ' W/kg</span>' +
          '<span>' + blocks.length + ' blocs</span>' +
        '</div>' +
      '</div>' +
      '<div class="wo-chart"><div class="chart-wrap">' + W.chart(blocks, { height: 74 }) + '</div></div>' +
      '<div class="wo-actions">' +
        '<button class="btn btn-primary btn-sm" style="flex:1" data-play="' + w.id + '">' + App.icon('play', 13) + ' Lancer</button>' +
        '<button class="btn btn-sm btn-ghost" data-edit="' + w.id + '">' + App.icon('edit', 14) + '</button>' +
        '<button class="btn btn-sm btn-ghost" data-del="' + w.id + '">' + App.icon('trash', 14) + '</button>' +
      '</div>' +
    '</div>';
  }

  /* =============================================================== import */
  async function importFiles(files) {
    var f = files[0];
    if (files.length > 1) App.ui.toast('Import d\'un fichier à la fois', 'info', 2400);
    try {
      var text = await f.text();
      var parsed = null;
      var isZ = /\.zwo$/i.test(f.name) || /\.xml$/i.test(f.name);
      var isE = /\.erg$/i.test(f.name);
      if (isZ) parsed = W.parseZWO(text);
      else if (isE) parsed = W.parseERG(text, App.state.settings.ftp);
      else {
        try { parsed = W.parseZWO(text); }
        catch (e) { parsed = W.parseERG(text, App.state.settings.ftp); }
      }
      if (!parsed || !parsed.blocks.length) throw new Error('Aucun bloc détecté');
      ed = {
        id: null,
        name: parsed.name || f.name.replace(/\.[^.]+$/, ''),
        description: parsed.description || '',
        unit: 'pct',
        blocks: parsed.blocks,
        source: isZ ? 'zwo' : isE ? 'erg' : (parsed.name && /zwo/i.test(f.name) ? 'zwo' : 'erg')
      };
      App.ui.toast('Fichier importé — vérifiez puis enregistrez');
      App.go('training', { editor: true });
    } catch (err) {
      console.error(err);
      App.ui.toast('Import impossible : ' + (err.message || 'format non reconnu'), 'danger', 4600);
    }
  }

  function editWorkout(id) {
    var w = findWorkout(id);
    if (!w) return;
    ed = {
      id: w.id, name: w.name, description: w.description || '',
      unit: 'pct', blocks: W.fromJSON(w.blocks), source: w.source
    };
    App.go('training', { editor: true });
  }

  /* =============================================================== éditeur */
  function renderEditor(view) {
    var ftp = App.state.settings.ftp;
    view.innerHTML =
      '<div class="page-head">' +
        '<div>' +
          '<button class="btn btn-sm btn-ghost" id="ed-back" style="margin-bottom:8px">' + App.icon('left', 14) + ' Toutes les séances</button>' +
          '<h1>' + (ed.id ? 'Modifier la séance' : 'Nouvelle séance') + '</h1>' +
        '</div>' +
        '<div class="head-actions">' +
          '<button class="btn" id="ed-cancel">Annuler</button>' +
          '<button class="btn btn-primary" id="ed-save">' + App.icon('check', 16) + ' Enregistrer</button>' +
        '</div>' +
      '</div>' +
      '<div class="editor">' +
        '<div class="editor-main">' +
          '<div class="card card-pad">' +
            '<div class="field"><label>Nom de la séance</label>' +
              '<input class="input" id="ed-name" placeholder="Ex. Sweet spot 3 × 12 min" value="' + App.esc(ed.name) + '"></div>' +
            '<div class="field" style="margin-top:12px"><label>Description (optionnel)</label>' +
              '<input class="input" id="ed-desc" placeholder="Objectif, consignes…" value="' + App.esc(ed.description || '') + '"></div>' +
          '</div>' +
          '<div class="card card-pad">' +
            '<div class="row-between" style="margin-bottom:14px">' +
              '<h3 style="font-size:14px">Blocs <span style="color:var(--tx-3);font-weight:400">· ' + (ftp) + ' W FTP</span></h3>' +
              '<div class="seg" id="ed-unit">' +
                '<button data-unit="pct" class="' + (ed.unit === 'pct' ? 'on' : '') + '">% FTP</button>' +
                '<button data-unit="w" class="' + (ed.unit === 'w' ? 'on' : '') + '">Watts</button>' +
              '</div>' +
            '</div>' +
            '<div class="blk-list" id="ed-blocks"></div>' +
            '<div class="blk-group" style="margin-top:14px">' +
              '<button class="btn btn-sm" id="ed-add">' + App.icon('plus', 14) + ' Bloc</button>' +
              '<button class="btn btn-sm" id="ed-add-ramp">' + App.icon('plus', 14) + ' Rampe</button>' +
              '<button class="btn btn-sm" id="ed-add-rec">' + App.icon('plus', 14) + ' Récupération</button>' +
            '</div>' +
            '<p class="note" style="margin-top:12px">' + App.icon('info', 13) +
              '<span>Durée au format mm:ss (ex. <b>8:30</b>) ou en minutes (ex. <b>8</b>). La cible est exprimée en % du FTP, ou en watts.</span></p>' +
          '</div>' +
        '</div>' +
        '<aside class="editor-side">' +
          '<div class="card card-pad">' +
            '<div class="chart-wrap" id="ed-chart"></div>' +
            '<div class="totals" style="margin-top:14px" id="ed-totals"></div>' +
            '<div class="zone-legend" id="ed-legend"></div>' +
          '</div>' +
        '</aside>' +
      '</div>';

    var $ = function (id) { return view.querySelector('#' + id); };
    $('ed-name').addEventListener('input', function (e) { ed.name = e.target.value; });
    $('ed-desc').addEventListener('input', function (e) { ed.description = e.target.value; });
    $('ed-back').addEventListener('click', backToList);
    $('ed-cancel').addEventListener('click', backToList);
    $('ed-save').addEventListener('click', saveWorkout);
    $('ed-add').addEventListener('click', function () {
      ed.blocks.push({ type: 'steady', d: 300, p: 0.75 });
      renderBlocks(view);
    });
    $('ed-add-ramp').addEventListener('click', function () {
      ed.blocks.push({ type: 'ramp', d: 600, p0: 0.55, p1: 0.85 });
      renderBlocks(view);
    });
    $('ed-add-rec').addEventListener('click', function () {
      ed.blocks.push({ type: 'steady', d: 180, p: 0.5, label: 'Récup' });
      renderBlocks(view);
    });
    view.querySelectorAll('#ed-unit button').forEach(function (b) {
      b.addEventListener('click', function () {
        ed.unit = b.dataset.unit;
        view.querySelectorAll('#ed-unit button').forEach(function (x) { x.classList.toggle('on', x === b); });
        renderBlocks(view);
      });
    });

    renderBlocks(view);
  }

  function backToList() {
    ed = null;
    App.go('training');
  }

  function mmss(sec) {
    sec = Math.max(0, Math.round(sec));
    return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
  }

  function parseDuration(str) {
    str = String(str || '').trim().replace(',', '.');
    if (str.indexOf(':') >= 0) {
      var parts = str.split(':');
      var m = parseFloat(parts[0]) || 0, s = parseFloat(parts[1]) || 0;
      return Math.max(0, Math.round(m * 60 + s));
    }
    var v = parseFloat(str);
    if (!isFinite(v)) return null;
    return Math.max(0, Math.round(v * 60));
  }

  function renderBlocks(view) {
    var ftp = App.state.settings.ftp;
    var unit = ed.unit;
    var wrap = view.querySelector('#ed-blocks');
    if (!wrap) return;

    if (!ed.blocks.length) {
      wrap.innerHTML = '<div style="padding:22px;text-align:center;color:var(--tx-3);font-size:12.5px;border:1px dashed var(--line-2);border-radius:10px">' +
        'Aucun bloc — ajoutez-en un ci-dessous.</div>';
    } else {
      wrap.innerHTML =
        '<div class="blk-head"><span>#</span><span>Zone</span><span>Durée</span><span>Cible</span><span style="text-align:right">Watts</span><span></span></div>' +
        ed.blocks.map(function (b, i) { return blockRow(b, i, unit, ftp); }).join('');
    }

    wrap.querySelectorAll('[data-f]').forEach(function (inp) {
      inp.addEventListener('change', function () {
        var i = +inp.dataset.i, f = inp.dataset.f, b = ed.blocks[i];
        if (!b) return;
        if (f === 'd') {
          var d = parseDuration(inp.value);
          if (d === null || d <= 0) { inp.value = mmss(b.d); return; }
          b.d = Math.min(7200, d);
          inp.value = mmss(b.d);
        } else if (f === 'p') {
          var v = parseFloat(String(inp.value).replace(',', '.'));
          if (!isFinite(v) || v <= 0) { inp.value = targetValue(b, 0, unit, ftp); return; }
          b.p = Math.max(0.2, Math.min(2.2, unit === 'w' ? v / ftp : v / 100));
          inp.value = targetValue(b, 0, unit, ftp);
        } else if (f === 'p0' || f === 'p1') {
          var vv = parseFloat(String(inp.value).replace(',', '.'));
          if (!isFinite(vv) || vv <= 0) { inp.value = targetValue(b, f === 'p0' ? 0 : 1, unit, ftp); return; }
          b[f] = Math.max(0.2, Math.min(2.2, unit === 'w' ? vv / ftp : vv / 100));
          inp.value = targetValue(b, f === 'p0' ? 0 : 1, unit, ftp);
        }
        refreshEditor(view);
      });
    });
    wrap.querySelectorAll('[data-act]').forEach(function (b) {
      b.addEventListener('click', function () {
        var i = +b.dataset.i, a = b.dataset.act;
        if (a === 'up' && i > 0) { var t = ed.blocks[i - 1]; ed.blocks[i - 1] = ed.blocks[i]; ed.blocks[i] = t; }
        if (a === 'down' && i < ed.blocks.length - 1) { var t2 = ed.blocks[i + 1]; ed.blocks[i + 1] = ed.blocks[i]; ed.blocks[i] = t2; }
        if (a === 'dup') ed.blocks.splice(i + 1, 0, JSON.parse(JSON.stringify(ed.blocks[i])));
        if (a === 'del') ed.blocks.splice(i, 1);
        renderBlocks(view);
      });
    });

    refreshEditor(view);
  }

  function targetValue(b, which, unit, ftp) {
    var p = which === 0 && b.type === 'ramp' ? b.p0 : which === 1 && b.type === 'ramp' ? b.p1 : b.p;
    if (p === undefined) p = b.p0;
    return unit === 'w' ? String(Math.round(p * ftp)) : String(Math.round(p * 100));
  }

  function blockRow(b, i, unit, ftp) {
    var pAvg = b.type === 'ramp' ? (b.p0 + b.p1) / 2 : b.p;
    var zone = W.zone(pAvg);
    var col = W.ZONE_COLORS[zone - 1];
    var target;
    if (b.type === 'ramp') {
      target = '<div class="blk-ramp"><input data-f="p0" data-i="' + i + '" value="' + targetValue(b, 0, unit, ftp) + '">' +
        '<span>→</span><input data-f="p1" data-i="' + i + '" value="' + targetValue(b, 1, unit, ftp) + '"></div>';
    } else {
      target = '<input data-f="p" data-i="' + i + '" value="' + targetValue(b, 0, unit, ftp) + '">';
    }
    return '<div class="blk">' +
      '<span class="idx">' + (i + 1) + '</span>' +
      '<span class="zin" style="background:' + col + '">Z' + zone + '</span>' +
      '<div class="d-input"><input data-f="d" data-i="' + i + '" value="' + mmss(b.d) + '" title="Durée mm:ss"></div>' +
      '<div class="p-wrap">' + target + '</div>' +
      '<span class="watts">' + Math.round(pAvg * ftp) + ' W</span>' +
      '<div class="acts">' +
        '<button data-act="up" data-i="' + i + '" title="Monter">' + App.icon('up', 13) + '</button>' +
        '<button data-act="down" data-i="' + i + '" title="Descendre">' + App.icon('down', 13) + '</button>' +
        '<button data-act="dup" data-i="' + i + '" title="Dupliquer">' + App.icon('copy', 13) + '</button>' +
        '<button class="del" data-act="del" data-i="' + i + '" title="Supprimer">' + App.icon('x', 13) + '</button>' +
      '</div>' +
    '</div>';
  }

  function refreshEditor(view) {
    var ftp = App.state.settings.ftp;
    var blocks = ed.blocks;
    var total = W.total(blocks);
    var chart = view.querySelector('#ed-chart');
    if (chart) chart.innerHTML = W.chart(blocks, { height: 190, showGrid: true });
    var tot = view.querySelector('#ed-totals');
    if (tot) {
      tot.innerHTML =
        t('Durée', App.fmt.clock(total), '') +
        t('TSS', Math.round(W.TSS(blocks)), '') +
        t('IF', App.fmt.dec(W.IF(blocks), 2), '') +
        t('Blocs', blocks.length, '');
    }
    var leg = view.querySelector('#ed-legend');
    if (leg) {
      leg.innerHTML = W.ZONE_COLORS.map(function (c, k) {
        return '<span class="zl"><i style="background:' + c + '"></i>Z' + (k + 1) + '</span>';
      }).join('');
    }
    function t(k, v) {
      return '<div class="t"><span class="k">' + k + '</span><span class="v">' + v + '</span></div>';
    }
  }

  async function saveWorkout() {
    if (!ed) return;
    var name = (ed.name || '').trim() || 'Séance sans titre';
    var blocks = W.clean(ed.blocks);
    if (!blocks.length) { App.ui.toast('Ajoutez au moins un bloc', 'warn'); return; }
    if (W.total(blocks) < 30) { App.ui.toast('La séance est trop courte', 'warn'); return; }
    try {
      if (ed.id) {
        await App.api('update_workout', {
          id: ed.id, name: name, description: ed.description || null, blocks: W.toJSON(blocks)
        });
      } else {
        await App.api('insert_workout', {
          name: name, description: ed.description || null,
          source: ed.source || 'manual', blocks: W.toJSON(blocks), ftp: App.state.settings.ftp
        });
      }
      await App.refreshWorkouts();
      App.ui.toast('Séance enregistrée');
      ed = null;
      App.go('training');
    } catch (e) {
      console.error(e);
      App.ui.toast('Enregistrement impossible', 'danger', 4200);
    }
  }

  /* =============================================================== lecteur */
  function playWorkout(id) {
    var w = findWorkout(id);
    if (!w) return;
    var blocks = W.fromJSON(w.blocks);
    if (!blocks.length) { App.ui.toast('Cette séance est vide', 'danger'); return; }
    openPlayer(w, blocks);
  }

  function openPlayer(w, blocks) {
    if (P) closePlayer(true);
    var total = W.total(blocks);
    P = {
      w: w, blocks: blocks, total: total,
      t0: performance.now(), pauseAcc: 0, pauseStart: 0, paused: false, done: false,
      lastBlock: -1, lastBeat: -1, lastUi: 0, lastErgAt: 0, lastErgVal: -999,
      erg: false, sound: App.state.settings.sound !== false,
      raf: 0, el: null, saved: false, startedAt: new Date().toISOString(),
      sumPower: 0, nPower: 0, maxPower: 0, sumCad: 0, nCad: 0,
      samples: [], lastSampleAt: -1, sumHr: 0, nHr: 0, maxHr: 0,
      live: [], liveKey: ''
    };
    var ftp = App.state.settings.ftp;

    document.body.insertAdjacentHTML('beforeend',
      '<div class="player" id="player">' +
        '<div class="pl-top">' +
          '<div style="min-width:0">' +
            '<div class="pl-name">' + App.esc(w.name) + '</div>' +
            '<div class="pl-sub" id="pl-sub">Bloc 1/' + blocks.length + ' · FTP ' + ftp + ' W</div>' +
          '</div>' +
          '<div class="pl-top-r">' +
            '<div class="pl-clock"><span id="pl-el">0:00</span><small>/ ' + App.fmt.clock(total) + '</small></div>' +
            '<button class="btn btn-icon btn-ghost" id="pl-sound" title="Son">' + App.icon(P.sound ? 'volume' : 'mute', 17) + '</button>' +
            '<button class="btn btn-icon btn-ghost" id="pl-close" title="Arrêter">' + App.icon('x', 17) + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="pl-main">' +
          '<div class="pl-grid">' +
            '<div class="pl-panel pl-cur" id="pl-cur" style="--z:#f2d13c">' +
              '<div class="pl-lbl">Bloc en cours</div>' +
              '<div class="pl-target"><span class="v" id="pl-target">—</span><span class="u">W</span></div>' +
              '<div class="pl-pct" id="pl-pct">—</div>' +
              '<div class="pl-zone"><span class="badge z" id="pl-zone-badge">Z3</span>' +
                '<span class="zname" id="pl-zone-name">Tempo</span></div>' +
              '<div class="pl-count">' +
                '<div class="pl-lbl">Restant sur le bloc</div>' +
                '<div class="v" id="pl-remain">—</div>' +
                '<div class="pl-progress"><i id="pl-blockbar" style="width:0%"></i></div>' +
              '</div>' +
            '</div>' +
            '<div class="pl-panel pl-sensor" id="pl-sensor">' +
              '<div class="pl-lbl">Capteur</div>' +
              '<div class="sens">' +
                '<div class="s-cell pow"><div class="k">Puissance</div><div class="v" id="pl-power">—</div></div>' +
                '<div class="s-cell cad"><div class="k">Cadence</div><div class="v" id="pl-cad">—</div></div>' +
                '<div class="s-cell hr"><div class="k">FC</div><div class="v" id="pl-hr">—</div></div>' +
              '</div>' +
              '<div class="sens-foot">' +
                '<span class="ergv">Cible ERG <b id="pl-ergv">—</b></span>' +
                '<span class="sens-btns">' +
                  '<button class="btn btn-sm" id="pl-erg">' + App.icon('zap', 14) + ' <span id="pl-erg-lbl">Activer l\'ERG</span></button>' +
                  '<button class="btn btn-sm btn-ghost" id="pl-dev">' + App.icon('bt', 14) + ' <span id="pl-dev-lbl">Connecter un capteur</span></button>' +
                '</span>' +
              '</div>' +
            '</div>' +
            '<div class="pl-panel pl-next">' +
              '<div class="pl-lbl">Bloc suivant</div>' +
              '<div class="pl-next-name" id="pl-next-name">Dernier bloc</div>' +
              '<div class="pl-next-meta">' +
                '<div><div class="k">Durée</div><div class="v" id="pl-next-dur">—</div></div>' +
                '<div><div class="k">Cible</div><div class="v" id="pl-next-p">—</div></div>' +
              '</div>' +
              '<div style="margin-top:auto;padding-top:18px;border-top:1px solid var(--line);display:grid;grid-template-columns:1fr 1fr;gap:10px">' +
                '<div><div class="k" style="font-size:9.5px;letter-spacing:.1em;text-transform:uppercase;color:var(--tx-3);font-weight:650">TSS</div>' +
                  '<div class="mono-num" style="font-size:20px">' + Math.round(W.TSS(blocks)) + '</div></div>' +
                '<div><div class="k" style="font-size:9.5px;letter-spacing:.1em;text-transform:uppercase;color:var(--tx-3);font-weight:650">IF</div>' +
                  '<div class="mono-num" style="font-size:20px">' + App.fmt.dec(W.IF(blocks), 2) + '</div></div>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="pl-legend">' +
            '<span class="lg"><span class="dot" style="background:#ff5b5c"></span> FC <b id="pl-lg-hr">—</b></span>' +
            '<span class="lg" title="Bleu : sous la cible · vert : dans la cible · rouge : plus de 10 % au-dessus"><span class="dot" style="background:#4d8dff"></span> Watts <b id="pl-lg-pw">—</b></span>' +
            '<span class="lg"><span class="dot" style="background:#ffffff"></span> Cadence <b id="pl-lg-cad">—</b></span>' +
            '<span class="note">chaque courbe a sa propre échelle</span>' +
          '</div>' +
          '<div class="pl-chart has-live"><div class="chart-wrap" id="pl-chart">' + W.chart(blocks, { height: 250, progress: 0, showGrid: true }) + '</div>' +
            '<canvas class="pl-live-cv" id="pl-live" aria-hidden="true"></canvas></div>' +
        '</div>' +
        '<div class="pl-bottom">' +
          '<div class="pl-ctrls">' +
            '<button class="pl-big" id="pl-skip" title="Bloc suivant">' + App.icon('skip', 20) + '</button>' +
            '<button class="pl-big play" id="pl-play" title="Pause">' + App.icon('pause', 22) + '</button>' +
            '<button class="pl-big" id="pl-stop" title="Terminer">' + App.icon('stop', 18) + '</button>' +
          '</div>' +
          '<div class="pl-hint"><kbd>Espace</kbd> pause / reprise · <kbd>Échap</kbd> terminer</div>' +
          '<div class="pl-ctrls"><span class="chip" id="pl-state">En cours</span></div>' +
        '</div>' +
      '</div>');

    P.el = document.getElementById('player');
    document.body.style.overflow = 'hidden';
    var $ = function (id) { return P.el.querySelector('#' + id); };
    $('pl-play').addEventListener('click', togglePlay);
    $('pl-stop').addEventListener('click', askStop);
    $('pl-skip').addEventListener('click', skipBlock);
    $('pl-close').addEventListener('click', askStop);
    $('pl-sound').addEventListener('click', function () {
      P.sound = !P.sound;
      $('pl-sound').innerHTML = App.icon(P.sound ? 'volume' : 'mute', 17);
      if (P.sound) beep(880, 0.1, 0.06);
    });
    $('pl-erg').addEventListener('click', toggleErg);
    $('pl-dev').addEventListener('click', function () {
      App.ui.deviceModal();
      setTimeout(syncDeviceChips, 400);
    });

    document.addEventListener('keydown', onKey);
    window.addEventListener('beforeunload', onUnload);
    P.live.push({ at: 0, p: App.bt.fresh('power'), hr: App.bt.fresh('hr'), cad: App.bt.fresh('cadence') });
    P.raf = requestAnimationFrame(loop);
    paintPlayer(true);
  }

  function onKey(e) {
    if (!P) return;
    if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
    else if (e.key === 'Escape') { e.preventDefault(); askStop(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); skipBlock(); }
  }
  function onUnload() { if (P && !P.saved && !P.done) { /* laisse le navigateur prévenir */ } }

  function togglePlay() {
    if (!P || P.done) return;
    var now = performance.now();
    if (!P.paused) { P.pauseStart = now; P.paused = true; }
    else { P.pauseAcc += now - P.pauseStart; P.pauseStart = 0; P.paused = false; }
    if (P.el) {
      var b = P.el.querySelector('#pl-play');
      b.innerHTML = App.icon(P.paused ? 'play' : 'pause', 22);
      P.el.querySelector('#pl-state').textContent = P.paused ? 'En pause' : 'En cours';
    }
    if (P.erg) applyErg(true);
  }

  function elapsedNow() {
    var now = performance.now();
    var end = P.paused ? P.pauseStart : now;
    return Math.max(0, (end - P.t0 - P.pauseAcc) / 1000);
  }

  function seekTo(sec) {
    var now = performance.now();
    P.pauseAcc = 0;
    P.t0 = now - sec * 1000;
    if (P.paused) P.pauseStart = now;
  }

  function skipBlock() {
    if (!P || P.done) return;
    var t = W.targetAt(P.blocks, elapsedNow());
    if (!t) return;
    var next = t.blockStart + t.block.d;
    if (next >= P.total) { seekTo(P.total); return; }
    seekTo(next + 0.01);
    P.lastBlock = -1;
    beep(700, 0.08, 0.05);
  }

  function loop() {
    if (!P) return;
    var now = performance.now();
    var el = elapsedNow();
    if (!P.done && el >= P.total) {
      el = P.total;
      finishWorkout();
      return;
    }
    var t = W.targetAt(P.blocks, el);
    if (t) {
      if (t.i !== P.lastBlock) {
        P.lastBlock = t.i;
        if (el > 1) beep(920, 0.16, 0.07);
        applyErg(true);
      }
      var rem = Math.ceil(t.remaining);
      if (rem <= 3 && rem >= 1 && rem !== P.lastBeat && t.remaining > 0.2) {
        P.lastBeat = rem;
        beep(1240, 0.06, 0.04);
      }
      if (now - P.lastErgAt > 3000 && P.erg) { applyErg(false); }
    }
    if (now - P.lastUi > 90) { paintPlayer(false); P.lastUi = now; }
    P.raf = requestAnimationFrame(loop);
  }

  function paintPlayer(force) {
    if (!P || !P.el) return;
    var el = elapsedNow();
    var t = W.targetAt(P.blocks, el);
    if (!t) return;
    var ftp = App.state.settings.ftp;
    var q = function (id) { return P.el.querySelector('#' + id); };

    var targetW = Math.round(t.p * ftp);
    var zone = W.zone(t.p);
    var col = W.ZONE_COLORS[zone - 1];

    q('pl-el').textContent = App.fmt.clock(el);
    q('pl-target').textContent = targetW;
    q('pl-pct').textContent = Math.round(t.p * 100) + ' % FTP · ' + App.wkg(targetW).toFixed(1).replace('.', ',') + ' W/kg · Z' + zone + ' ' + W.ZONE_NAMES[zone - 1];
    var cur = q('pl-cur');
    if (cur) cur.style.setProperty('--z', col);
    var zb = q('pl-zone-badge');
    if (zb) { zb.textContent = 'Z' + zone; zb.style.background = col; }
    q('pl-zone-name').textContent = t.block.label || W.ZONE_NAMES[zone - 1];
    q('pl-remain').textContent = App.fmt.clock(Math.ceil(t.remaining));
    var bar = q('pl-blockbar');
    if (bar) {
      bar.style.width = (t.block.d > 0 ? Math.min(100, (t.elapsedInBlock / t.block.d) * 100) : 0) + '%';
      bar.style.background = col;
    }
    q('pl-sub').textContent = 'Bloc ' + (t.i + 1) + '/' + P.blocks.length + ' · FTP ' + ftp + ' W';

    var nb = t.next;
    if (nb) {
      var np = nb.type === 'ramp' ? (nb.p0 + nb.p1) / 2 : nb.p;
      var nz = W.zone(np);
      q('pl-next-name').textContent = nb.label || ('Z' + nz + ' ' + W.ZONE_NAMES[nz - 1]);
      q('pl-next-dur').textContent = App.fmt.clock(nb.d);
      q('pl-next-p').textContent = Math.round(np * ftp) + ' W';
    } else {
      q('pl-next-name').textContent = 'Dernier bloc';
      q('pl-next-dur').textContent = '—';
      q('pl-next-p').textContent = '—';
    }

    var pw = App.bt.fresh('power');
    var cad = App.bt.fresh('cadence');
    q('pl-power').innerHTML = pw != null ? Math.round(pw) + '<small> W</small>' : '—';
    q('pl-cad').innerHTML = cad != null ? Math.round(cad) + '<small> rpm</small>' : '—';
    var hrNow = App.bt.fresh('hr');
    var hrEl = q('pl-hr');
    if (hrEl) hrEl.innerHTML = hrNow != null ? Math.round(hrNow) + '<small> bpm</small>' : '—';
    var lgHr = q('pl-lg-hr'), lgPw = q('pl-lg-pw'), lgCad = q('pl-lg-cad');
    if (lgHr) lgHr.textContent = hrNow != null ? Math.round(hrNow) + ' bpm' : '—';
    if (lgPw) {
      lgPw.textContent = pw != null ? Math.round(pw) + ' W' : '—';
      lgPw.style.color = pw != null ? powerColor(powerState(pw, el)) : '';
    }
    if (lgCad) lgCad.textContent = cad != null ? Math.round(cad) + ' rpm' : '—';
    q('pl-ergv').innerHTML = (P.erg && App.bt.state.target != null) ? App.bt.state.target + '<small> W</small>' : '—';

    if (force || P.lastChartPct !== Math.round(el)) {
      var cw = P.el.querySelector('#pl-chart');
      if (cw) W.setProgress(cw, P.blocks, el);
      P.lastChartPct = Math.round(el);
    }
    drawLive(el);

    if (!P.paused && !P.done) {
      var dt = P.lastEl != null ? el - P.lastEl : 0;
      if (dt > 0 && dt < 2) {
        if (pw != null) { P.sumPower += pw * dt; P.nPower += dt; if (pw > P.maxPower) P.maxPower = pw; }
        if (cad != null) { P.sumCad += cad * dt; P.nCad += dt; }
      }
      liveTick(el, pw, cad);
      sampleTick(el, pw, cad);
    }
    P.lastEl = el;
    syncDeviceChips();
  }

  function syncDeviceChips() {
    if (!P || !P.el) return;
    var st = App.bt.state;
    var b = P.el.querySelector('#pl-dev-lbl');
    if (b) b.textContent = st.connected ? st.name : 'Connecter un capteur';
    var e = P.el.querySelector('#pl-erg-lbl');
    if (e) e.textContent = P.erg ? 'Désactiver l\'ERG' : "Activer l'ERG";
    var er = P.el.querySelector('#pl-erg');
    if (er) er.classList.toggle('btn-primary', !!P.erg);
    var s = P.el.querySelector('#pl-state');
    if (s) s.textContent = P.done ? 'Terminée' : P.paused ? 'En pause' : 'En cours';
  }

  async function toggleErg() {
    if (!P) return;
    if (P.erg) {
      P.erg = false;
      try { await App.bt.stopControl(); } catch (e) { }
      App.ui.toast('Contrôle ERG désactivé', 'info');
      syncDeviceChips();
      return;
    }
    if (!App.bt.state.connected) {
      App.ui.toast('Connectez un home trainer pour l\'ERG', 'info');
      App.ui.deviceModal();
      return;
    }
    var ok = await App.bt.requestControl();
    if (!ok) {
      App.ui.toast('Ce home trainer n\'expose pas le contrôle ERG (FTMS)', 'warn', 4200);
      return;
    }
    P.erg = true;
    applyErg(true);
    App.ui.toast('Contrôle ERG activé');
    syncDeviceChips();
  }

  var ergBusy = false;
  async function applyErg(force) {
    if (!P || !P.erg || ergBusy) return;
    var t = W.targetAt(P.blocks, elapsedNow());
    if (!t) return;
    var target = P.paused ? 0 : Math.round(t.p * App.state.settings.ftp);
    if (!force && Math.abs(target - P.lastErgVal) < 4) return;
    P.lastErgVal = target;
    P.lastErgAt = performance.now();
    ergBusy = true;
    try { await App.bt.setTargetPower(target); }
    catch (e) { console.warn(e); }
    ergBusy = false;
  }

  function beep(freq, dur, vol) {
    if (!P || !P.sound) return;
    try {
      if (!P.actx) P.actx = new (window.AudioContext || window.webkitAudioContext)();
      var ctx = P.actx;
      if (ctx.state === 'suspended') ctx.resume();
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = freq;
      g.gain.setValueAtTime(vol || 0.05, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
      o.connect(g); g.connect(ctx.destination);
      o.start(); o.stop(ctx.currentTime + dur + 0.02);
    } catch (e) { }
  }

  /* ---------------------------------------------- échantillons 1 Hz + .fit */
  /* ---------------------------------------- graphique temps réel (FC/W/cadence) */
  function liveTick(el, pw, cad) {
    if (!P || P.done) return;
    var at = Math.floor(el);
    if (P.live.length && at === P.live[P.live.length - 1].at) return;
    if (P.live.length >= 7200) return;
    P.live.push({
      at: at,
      p: pw != null ? Math.round(pw) : null,
      hr: App.bt.fresh('hr') != null ? Math.round(App.bt.fresh('hr')) : null,
      cad: cad != null ? Math.round(cad) : null
    });
  }

  var PWR_UNDER = '#4d8dff', PWR_OK = '#35d6a4', PWR_OVER = '#ff5b5c';
  /* Position de la puissance par rapport à la cible du bloc :
     sous la cible = bleu, dans la cible (+10 %) = vert, au-delà = rouge. */
  function powerState(p, at) {
    if (p == null) return 'none';
    var ftp = (App.state.settings && App.state.settings.ftp) || 250;
    var tg = W.targetAt(P.blocks, Math.max(0, at));
    if (!tg) return 'ok';
    var t = tg.p * ftp;
    if (p < t * 0.98) return 'under';
    if (p <= t * 1.1) return 'ok';
    return 'over';
  }
  function powerColor(state) {
    return state === 'under' ? PWR_UNDER : (state === 'over' ? PWR_OVER : PWR_OK);
  }

  function drawLive(el) {
    if (!P || !P.el) return;
    var cv = P.el.querySelector('#pl-live');
    if (!cv) return;
    var box = cv.parentElement.getBoundingClientRect();
    var w = Math.max(1, Math.round(box.width)), h = Math.max(1, Math.round(box.height));
    if (!w || !h) return;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    }
    var ctx = cv.getContext && cv.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!P.live.length) return;

    var ftp = (App.state.settings && App.state.settings.ftp) || 250;
    var total = Math.max(1, P.total);
    var hrMax = (App.profile().hrMax || 190) * 1.02;
    var pMax = Math.max(1.15 * ftp, (W.peakP(P.blocks) || 1) * ftp * 1.08);
    var cMax = 130;
    P.live.forEach(function (s) {
      if (s.p != null && s.p > pMax) pMax = s.p * 1.04;
      if (s.cad != null && s.cad > cMax) cMax = s.cad * 1.08;
      if (s.hr != null && s.hr > hrMax) hrMax = s.hr * 1.03;
    });

    var series = [
      { k: 'hr', color: '#ff5b5c', max: hrMax },
      { k: 'cad', color: '#ffffff', max: cMax }
    ];
    var top = h * 0.06, bottom = h * 0.985;
    var pos = function (s) {
      return {
        x: Math.min(w, (s.at / total) * w),
        y: bottom - Math.max(0, Math.min(1, s.p / pMax)) * (bottom - top)
      };
    };

    /* Puissance : tracé segmenté selon l'écart à la cible du bloc. */
    var runs = [], run = null, prev = null;
    for (var i2 = 0; i2 < P.live.length; i2++) {
      var sp = P.live[i2];
      if (sp.p == null) { prev = null; run = null; continue; }
      var pt = pos(sp);
      if (!prev) { prev = pt; continue; }
      var st2 = powerState(sp.p, sp.at);
      if (!run || run.state !== st2) { run = { state: st2, pts: [prev] }; runs.push(run); }
      run.pts.push(pt);
      prev = pt;
    }
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.globalAlpha = 1;
    runs.forEach(function (rn) {
      if (rn.pts.length < 2) return;
      ctx.beginPath();
      rn.pts.forEach(function (q2, idx2) { if (idx2 === 0) ctx.moveTo(q2.x, q2.y); else ctx.lineTo(q2.x, q2.y); });
      ctx.strokeStyle = powerColor(rn.state);
      ctx.stroke();
    });
    var lastP = null;
    P.live.forEach(function (s3) { if (s3.p != null) lastP = s3; });
    if (lastP) {
      var lp = pos(lastP);
      ctx.fillStyle = powerColor(powerState(lastP.p, lastP.at));
      ctx.beginPath(); ctx.arc(lp.x, lp.y, 3.4, 0, Math.PI * 2); ctx.fill();
    }

    series.forEach(function (se) {
      var started = false;
      var last = null;
      ctx.beginPath();
      for (var i = 0; i < P.live.length; i++) {
        var s = P.live[i];
        var v = s[se.k];
        if (v == null) { started = false; continue; }
        var x = Math.min(w, (s.at / total) * w);
        var y = bottom - Math.max(0, Math.min(1, v / se.max)) * (bottom - top);
        if (!started) { ctx.moveTo(x, y); started = true; }
        else ctx.lineTo(x, y);
        last = { x: x, y: y };
      }
      ctx.strokeStyle = se.color;
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.globalAlpha = se.k === 'cad' ? 0.9 : 0.95;
      ctx.stroke();
      if (last) {
        ctx.globalAlpha = 1;
        ctx.fillStyle = se.color;
        ctx.beginPath();
        ctx.arc(last.x, last.y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    });
  }

  function sampleTick(el, pw, cad) {
    if (!P || P.done || P.paused) return;
    var at = Math.floor(el);
    if (at < 0 || at === P.lastSampleAt) return;
    if (P.lastSampleAt >= 0 && at < P.lastSampleAt) return;
    P.lastSampleAt = at;
    if (P.samples.length >= 7200) return;
    var hr = App.bt.fresh('hr');
    if (hr != null) { P.sumHr += hr; P.nHr += 1; if (hr > P.maxHr) P.maxHr = hr; }
    var spd = App.bt.fresh('speed');
    P.samples.push({
      t: Math.round(Date.now() / 1000),
      d: 0,
      p: pw != null ? Math.round(pw) : null,
      cad: cad != null ? Math.round(cad) : null,
      hr: hr != null ? Math.round(hr) : null,
      spd: spd != null ? Math.round(spd * 100) / 100 : null
    });
  }

  function sessionRow() {
    if (!P) return null;
    var dur = P.stopAt != null ? P.stopAt : Math.min(elapsedNow(), P.total);
    var avg = P.nPower ? P.sumPower / P.nPower : null;
    return {
      kind: 'workout', title: P.w.name,
      started_at: P.startedAt,
      duration_s: Math.round(dur),
      distance_m: 0,
      avg_power: avg != null ? Math.round(avg) : null,
      max_power: P.maxPower ? Math.round(P.maxPower) : null,
      avg_cadence: P.nCad ? Math.round(P.sumCad / P.nCad) : null,
      avg_hr: P.nHr ? Math.round(P.sumHr / P.nHr) : null,
      max_hr: P.maxHr ? Math.round(P.maxHr) : null,
      samples: P.samples.length ? JSON.stringify(P.samples) : null
    };
  }

  function exportSession() {
    var row = sessionRow();
    if (!row) return;
    try {
      var bytes = App.fit.fromRide(row, App.state.settings.ftp);
      App.fit.download(bytes, App.fit.filename({
        start: Math.round(new Date(row.started_at).getTime() / 1000),
        title: row.title
      }));
      App.ui.toast('Fichier .fit généré', 'ok');
    } catch (e) {
      console.error('[fit] séance', e);
      App.ui.toast('Export .fit impossible', 'danger', 4200);
    }
  }

  function askStop() {
    if (!P) return;
    var el = elapsedNow();
    if (el < 20) { closePlayer(false); return; }
    var body = '<p>Séance en cours depuis ' + App.fmt.clock(el) + '. Voulez-vous l\'enregistrer dans l\'historique ?</p>';
    App.ui.modal({
      title: 'Terminer la séance ?',
      body: body,
      actions: [
        { label: 'Continuer', onClick: function () { } },
        { label: 'Quitter sans enregistrer', kind: 'danger', onClick: function () { closePlayer(false); } },
        { label: 'Enregistrer et quitter', kind: 'primary', onClick: async function () { await saveWorkoutSession(); closePlayer(true); } }
      ]
    });
  }

  async function saveWorkoutSession() {
    if (!P || P.saved) return;
    P.saved = true;
    /* Instantané : la séance peut être détruite pendant l'enregistrement */
    var session = P;
    var avg = session.nPower ? session.sumPower / session.nPower : null;
    var cad = session.nCad ? session.sumCad / session.nCad : null;
    var dur = Math.round(Math.min(elapsedNow(), session.total));
    if (dur < 30) return;
    var row = {
      kind: 'workout', title: session.w.name,
      route_id: null, workout_id: session.w.id || null,
      duration_s: dur, distance_m: 0,
      avg_power: avg != null ? Math.round(avg) : null,
      max_power: session.maxPower ? Math.round(session.maxPower) : null,
      avg_cadence: cad != null ? Math.round(cad) : null,
      avg_hr: session.nHr ? Math.round(session.sumHr / session.nHr) : null,
      max_hr: session.maxHr ? Math.round(session.maxHr) : null,
      avg_speed: null, elev_gain: null, started_at: session.startedAt,
      samples: session.samples.length ? JSON.stringify(session.samples) : null
    };
    try {
      await App.api('insert_ride', row);
      if (App.files) App.files.autoFit(row);
      App.ui.toast('Séance enregistrée');
      App.refreshRides();
    } catch (e) {
      console.error(e);
      App.ui.toast('Enregistrement impossible', 'danger');
    }
  }

  function finishWorkout() {
    if (!P) return;
    P.done = true;
    if (P.raf) cancelAnimationFrame(P.raf);
    P.raf = 0;
    try { beep(660, 0.14, 0.07); setTimeout(function () { beep(880, 0.14, 0.07); }, 170); setTimeout(function () { beep(1180, 0.24, 0.08); }, 350); } catch (e) { }
    paintPlayer(true);
    if (P.erg) App.bt.stopControl().catch(function () { });
    P.stopAt = elapsedNow();
    saveWorkoutSession();
    var avg = P.nPower ? P.sumPower / P.nPower : null;
    App.ui.modal({
      title: 'Séance terminée',
      body: '<div style="display:grid;grid-template-columns:1fr 1fr;gap:14px">' +
        mini('Durée', App.fmt.clock(Math.min(elapsedNow(), P.total))) +
        mini('TSS réalisé', Math.round(W.TSS(P.blocks))) +
        mini('Puissance moy.', avg != null ? Math.round(avg) + ' W' : '—') +
        mini('Puissance max', P.maxPower ? Math.round(P.maxPower) + ' W' : '—') +
        mini('FC moyenne', P.nHr ? Math.round(P.sumHr / P.nHr) + ' bpm' : '—') +
        mini('FC max', P.maxHr ? Math.round(P.maxHr) + ' bpm' : '—') +
        '</div>' + (avg == null ? '<p style="margin-top:12px;font-size:12px;color:var(--tx-3)">Aucune donnée de puissance : pensez à connecter un capteur pour suivre vos valeurs réelles.</p>' : ''),
      actions: [
        { label: 'Exporter .fit', kind: 'ghost', keepOpen: true, onClick: function () { exportSession(); } },
        { label: 'Fermer', kind: 'primary', onClick: function () { closePlayer(true); } }
      ],
      onClose: function () { closePlayer(true); }
    });
  }

  function mini(k, v) {
    return '<div><div style="font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:var(--tx-3);font-weight:650">' +
      k + '</div><div class="mono-num" style="font-size:24px;font-weight:600">' + v + '</div></div>';
  }

  function closePlayer(saved) {
    if (!P) return;
    if (P.raf) cancelAnimationFrame(P.raf);
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('beforeunload', onUnload);
    if (P.erg) { try { App.bt.stopControl(); } catch (e) { } }
    if (P.actx && P.actx.close) { try { P.actx.close(); } catch (e) { } }
    if (P.el) P.el.remove();
    document.body.style.overflow = '';
    P = null;
  }

  /* Accès en lecture au lecteur en cours (diagnostic / tests) */
  App.player = function () { return P; };

  App.training = { openPlayer: playWorkout };
})();
