#!/usr/bin/env node
'use strict';
/**
 * GPX Trainer — appli de bureau, partie locale.
 *
 * Sert l'application (dossier ./app) sur http://localhost et ouvre la voie
 * Wi-Fi : découverte mDNS + protocole DirCon vers le home trainer ou le pont
 * BikeControl. Le Bluetooth reste géré par le navigateur (Web Bluetooth),
 * disponible parce qu'une page servie depuis localhost est un contexte sûr.
 *
 * Aucune dépendance : Node.js 16+ suffit.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const { WifiManager } = require('./lib/wifi');
const { Store } = require('./lib/store');

const APP_DIR = path.join(__dirname, 'app');
const VERSION = '1.0.0';
const START_PORT = Number(process.env.PORT || 4173);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json'
};

const PROFILE_DIR = path.join(__dirname, 'Profil');
const FOLDERS = {
  gpx: path.join(__dirname, 'GPX'),
  workouts: path.join(__dirname, 'Training'),
  exports: path.join(__dirname, 'Exports'),
  profile: PROFILE_DIR
};
Object.keys(FOLDERS).forEach(function (k) {
  try { fs.mkdirSync(FOLDERS[k], { recursive: true }); } catch (e) { }
});

const wifi = new WifiManager();
const store = new Store(PROFILE_DIR, { legacy: path.join(__dirname, 'data') });

function json(res, code, body) {
  const s = JSON.stringify(body);
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(s)
  });
  res.end(s);
}

function body(req) {
  return new Promise(function (resolve) {
    let chunks = '';
    req.on('data', function (c) { chunks += c; if (chunks.length > 12e6) req.destroy(); });
    req.on('end', function () {
      try { resolve(chunks ? JSON.parse(chunks) : {}); } catch (e) { resolve({}); }
    });
  });
}

/* ---------------------------------------------------- dossiers de travail */
const FILE_EXT = { gpx: ['.gpx', '.xml'], workouts: ['.zwo', '.erg', '.xml'], exports: ['.fit'] };

function listDir(dir, exts) {
  const out = [];
  let names = [];
  try { names = fs.readdirSync(dir); } catch (e) { return out; }
  for (const n of names) {
    const full = path.join(dir, n);
    let st;
    try { st = fs.statSync(full); } catch (e) { continue; }
    if (!st.isFile()) continue;
    if (exts.indexOf(path.extname(n).toLowerCase()) < 0) continue;
    out.push({ name: n, size: st.size, mtime: Math.round(st.mtimeMs) });
  }
  out.sort(function (a, b) { return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1; });
  return out;
}

function safeName(dir, name) {
  const base = path.basename(String(name || ''));
  if (!base || base !== String(name || '') || base.charAt(0) === '.') return null;
  return path.join(dir, base);
}

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  const file = path.normalize(path.join(APP_DIR, rel));
  if (!file.startsWith(APP_DIR)) { res.writeHead(403); return res.end('forbidden'); }
  fs.stat(file, function (err, st) {
    if (err || !st.isFile()) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      return res.end('Fichier introuvable : ' + rel);
    }
    const ext = path.extname(file).toLowerCase();
    const noCache = ['.html', '.js', '.css'].indexOf(ext) >= 0;
    res.writeHead(200, {
      'content-type': MIME[ext] || 'application/octet-stream',
      'cache-control': noCache ? 'no-store' : 'public, max-age=3600',
      'content-length': st.size
    });
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer(async function (req, res) {
  const u = new URL(req.url, 'http://localhost');
  const p = u.pathname;

  /* ----- API locale ----- */
  if (p === '/api/health') {
    return json(res, 200, {
      ok: true, app: 'gpx-trainer-desktop', version: VERSION,
      node: process.version, platform: process.platform, host: os.hostname(),
      wifi: true, bluetooth: 'web', files: true
    });
  }

  if (p === '/api/wifi/state') return json(res, 200, wifi.snapshot());

  /* ----- Dossiers GPX / Training / Exports ----- */
  if (p === '/api/files/list') {
    return json(res, 200, {
      ok: true,
      dirs: FOLDERS,
      gpx: listDir(FOLDERS.gpx, FILE_EXT.gpx),
      workouts: listDir(FOLDERS.workouts, FILE_EXT.workouts),
      exports: listDir(FOLDERS.exports, FILE_EXT.exports)
    });
  }

  if (p === '/api/files/read') {
    const kind = u.searchParams.get('kind');
    const dir = FOLDERS[kind];
    if (!dir) return json(res, 400, { error: 'dossier inconnu' });
    const full = safeName(dir, u.searchParams.get('name'));
    if (!full || FILE_EXT[kind].indexOf(path.extname(full).toLowerCase()) < 0) {
      return json(res, 400, { error: 'fichier refusé' });
    }
    try {
      const st = fs.statSync(full);
      if (st.size > 24 * 1024 * 1024) return json(res, 413, { error: 'fichier trop volumineux (max 24 Mo)' });
      return json(res, 200, { name: path.basename(full), text: fs.readFileSync(full, 'utf8') });
    } catch (e) { return json(res, 404, { error: 'fichier introuvable' }); }
  }

  if (p === '/api/files/save-fit' && req.method === 'POST') {
    const b = await body(req);
    const dir = FOLDERS.exports;
    let name = path.basename(String(b.name || 'sortie.fit')).replace(/[\\/:*?"<>|]+/g, '-');
    if (!/\.fit$/i.test(name)) name += '.fit';
    let full = path.join(dir, name);
    let i = 2;
    while (fs.existsSync(full) && i < 500) {
      full = path.join(dir, name.replace(/\.fit$/i, '') + '-' + i + '.fit');
      i++;
    }
    try {
      const buf = Buffer.from(String(b.data || ''), 'base64');
      if (buf.length < 12) return json(res, 400, { error: 'fichier vide' });
      fs.writeFileSync(full, buf);
      return json(res, 200, { ok: true, name: path.basename(full), size: buf.length });
    } catch (e) {
      return json(res, 500, { error: 'écriture impossible : ' + e.message });
    }
  }

  if (p === '/api/files/open' && req.method === 'POST') {
    const b = await body(req);
    const dir = FOLDERS[b.kind] || null;
    if (!dir) return json(res, 400, { error: 'dossier inconnu' });
    try {
      if (process.platform === 'win32') spawn('explorer.exe', [dir], { detached: true, stdio: 'ignore' }).unref();
      else if (process.platform === 'darwin') spawn('open', [dir], { detached: true, stdio: 'ignore' }).unref();
      else spawn('xdg-open', [dir], { detached: true, stdio: 'ignore' }).unref();
      return json(res, 200, { ok: true, dir: dir });
    } catch (e) { return json(res, 500, { error: e.message }); }
  }

  /* Profil : sauvegarde de toutes les données de l'utilisateur */
  if (p === '/api/profile/info' && req.method === 'GET') {
    return json(res, 200, {
      dir: PROFILE_DIR,
      file: store.file,
      counts: {
        routes: store.data.routes.length,
        workouts: store.data.workouts.length,
        rides: store.data.rides.length
      }
    });
  }

  if (p === '/api/profile/export' && req.method === 'GET') {
    const raw = JSON.stringify(store.data, null, 1);
    const day = new Date().toISOString().slice(0, 10);
    res.writeHead(200, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'content-disposition': 'attachment; filename="profil-gpx-trainer-' + day + '.json"',
      'content-length': Buffer.byteLength(raw)
    });
    return res.end(raw);
  }

  /* Données locales : mêmes requêtes nommées que la version hébergée */
  if (p.indexOf('/api/db/') === 0 && req.method === 'POST') {
    const name = decodeURIComponent(p.slice('/api/db/'.length));
    const b = await body(req);
    try { return json(res, 200, store.query(name, b)); }
    catch (e) { return json(res, 400, { error: e.message, rows: [], row_count: 0 }); }
  }

  if (p === '/api/wifi/scan' && req.method === 'POST') {
    try { await wifi.scan(2600); } catch (e) { /* déjà remonté dans l'état */ }
    return json(res, 200, wifi.snapshot());
  }

  if (p === '/api/wifi/connect' && req.method === 'POST') {
    const b = await body(req);
    try {
      const st = await wifi.connect({ host: b.host, port: b.port, name: b.name });
      return json(res, 200, st);
    } catch (e) {
      return json(res, 400, { ok: false, error: e.message || 'connexion impossible' });
    }
  }

  if (p === '/api/wifi/manual' && req.method === 'POST') {
    const b = await body(req);
    wifi.addManual(b.host, b.port, b.name);
    return json(res, 200, wifi.snapshot());
  }

  if (p === '/api/wifi/disconnect' && req.method === 'POST') {
    return json(res, 200, wifi.disconnect());
  }

  if (p === '/api/wifi/diag') return json(res, 200, wifi.diag() || { connected: false });
  if (p === '/api/wifi/resubscribe' && req.method === 'POST') return json(res, 200, wifi.resubscribe());
  if (p === '/api/wifi/target' && req.method === 'POST') {
    const b = await body(req);
    return json(res, 200, await wifi.target(b.watts));
  }

  if (p === '/api/wifi/sim' && req.method === 'POST') {
    const b = await body(req);
    return json(res, 200, await wifi.sim(b.grade, b.crr, b.cda));
  }

  if (p === '/api/wifi/stop' && req.method === 'POST') {
    return json(res, 200, await wifi.stop());
  }

  /* Flux d'état (Server-Sent Events) */
  if (p === '/api/wifi/events') {
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-store',
      'connection': 'keep-alive',
      'x-accel-buffering': 'no'
    });
    res.write('retry: 1500\n\n');
    const send = function (s) {
      try { res.write('data: ' + JSON.stringify(s) + '\n\n'); } catch (e) { }
    };
    send(wifi.snapshot());
    wifi.on('state', send);
    const ping = setInterval(function () { try { res.write(': ping\n\n'); } catch (e) { } }, 15000);
    req.on('close', function () { clearInterval(ping); wifi.removeListener('state', send); });
    return;
  }

  if (p === '/favicon.ico') { res.writeHead(204); return res.end(); }

  return serveStatic(req, res, p);
});

function openBrowser(url) {
  if (process.argv.indexOf('--no-open') >= 0) return;
  try {
    if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '""', url], { detached: true, stdio: 'ignore' }).unref();
    else if (process.platform === 'darwin') spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    else spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
  } catch (e) { /* l'utilisateur ouvre l'adresse à la main */ }
}

let port = START_PORT;
let attempts = 0;

function listen() {
  server.once('error', function (e) {
    if (e.code === 'EADDRINUSE' && attempts < 8) {
      attempts += 1;
      port += 1;
      setTimeout(listen, 120);
      return;
    }
    console.error('\n  Impossible de démarrer le serveur local : ' + e.message + '\n');
    process.exit(1);
  });
  server.listen(port, '127.0.0.1', function () {
    const url = 'http://localhost:' + port;
    console.log('');
    console.log('  GPX Trainer — appli de bureau');
    console.log('  ─────────────────────────────');
    console.log('  Application  : ' + url);
    console.log('  Wi-Fi        : DirCon (KICKR Direct Connect, pont BikeControl)');
    console.log('  Bluetooth    : via le navigateur (Chrome / Edge)');
    console.log('');
    console.log('  Laissez cette fenêtre ouverte pendant la séance.');
    console.log('  Fermez-la (ou Ctrl+C) pour tout arrêter.');
    console.log('');
    openBrowser(url);
  });
}

/* Arrêt propre : on relâche le home trainer */
['SIGINT', 'SIGTERM'].forEach(function (sig) {
  process.on(sig, function () {
    try { wifi.disconnect({ silent: true }); } catch (e) { }
    process.exit(0);
  });
});

listen();
