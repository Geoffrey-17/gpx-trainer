'use strict';
/* Autotests : dossier Profil (persistance, reprise de l'ancien data/, export) */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { Store } = require('../lib/store');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('PASS ' + name + (extra ? ' — ' + extra : '')); }
  else { fail++; console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); }
};
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'gpx-profil-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  /* 1. Création du dossier Profil et du fichier */
  const p1 = path.join(tmp(), 'Profil');
  const s1 = new Store(p1);
  ok('dossier Profil créé', fs.existsSync(path.join(p1, 'db.json')));
  ok('réglages par défaut', s1.query('load_settings').rows[0].ftp === 250);

  /* 2. Persistance des données utilisateur */
  s1.query('insert_route', { name: 'Col test', distance_m: 24300, track: '[]' });
  s1.query('save_settings', { ftp: 268, weight: 71, rider_name: 'Alex', hr_max: 186, age: 41 });
  s1.query('insert_ride', { title: 'Col test', duration_s: 3600, distance_m: 24300, avg_power: 210, started_at: new Date().toISOString() });
  const s2 = new Store(p1);
  ok('trace conservée', s2.query('load_routes').rows.length === 1, s2.query('load_routes').rows[0].name);
  ok('réglages conservés', s2.query('load_settings').rows[0].ftp === 268);
  ok('historique conservé', s2.query('load_rides').rows.length === 1);

  /* 3. Reprise d'une version antérieure (dossier data/) */
  const root = tmp();
  const legacy = path.join(root, 'data');
  fs.mkdirSync(legacy, { recursive: true });
  const oldStore = new Store(legacy);
  oldStore.query('insert_route', { name: 'Ancienne trace', distance_m: 1000, track: '[]' });
  const legacyRaw = fs.readFileSync(path.join(legacy, 'db.json'), 'utf8');
  const profile2 = path.join(root, 'Profil');
  const s3 = new Store(profile2, { legacy: legacy });
  ok('reprise : trace ancienne', s3.query('load_routes').rows.some((r) => r.name === 'Ancienne trace'));
  ok('reprise : copie écrite', fs.existsSync(path.join(profile2, 'db.json')));
  ok('reprise : ancien fichier intact', fs.readFileSync(path.join(legacy, 'db.json'), 'utf8') === legacyRaw);

  /* 4. Un deuxième démarrage ne réécrase pas Profil avec l'ancien data/ */
  s3.query('save_settings', { ftp: 300, weight: 71, rider_name: 'Alex' });
  const s4 = new Store(profile2, { legacy: legacy });
  ok('pas de réécrasement', s4.query('load_settings').rows[0].ftp === 300);

  /* 5. Fichier abîmé : base neuve, pas de plantage */
  const broken = path.join(tmp(), 'Profil');
  fs.mkdirSync(broken, { recursive: true });
  fs.writeFileSync(path.join(broken, 'db.json'), '{ oops');
  const s5 = new Store(broken);
  ok('fichier abîmé → base neuve', s5.query('load_settings').rows[0].ftp === 250);

  /* 6. Serveur : /api/profile/info et /api/profile/export */
  const PORT = 4195;
  const srv = spawn(process.execPath, ['server.js', '--no-open'], {
    cwd: path.join(__dirname, '..'), env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore'
  });
  await sleep(1200);
  try {
    const info = await fetch('http://127.0.0.1:' + PORT + '/api/profile/info').then((r) => r.json());
    ok('serveur : dossier Profil', /Profil$/.test(info.dir), info.dir);
    ok('serveur : compteurs', typeof info.counts.rides === 'number');
    const res = await fetch('http://127.0.0.1:' + PORT + '/api/profile/export');
    const cd = res.headers.get('content-disposition') || '';
    const body = await res.json();
    ok('export : téléchargement daté', /attachment; filename="profil-gpx-trainer-\d{4}-\d{2}-\d{2}\.json"/.test(cd), cd);
    ok('export : contenu complet', !!body.settings && Array.isArray(body.routes) && Array.isArray(body.rides),
      'settings=' + !!body.settings + ' routes=' + (body.routes || []).length);
  } finally {
    srv.kill();
  }

  console.log('\n' + pass + ' réussis, ' + fail + ' échoués');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
