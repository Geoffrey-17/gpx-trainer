'use strict';
/**
 * Découverte mDNS minimale (aucune dépendance).
 * On interroge « _wahoo-fitness-tnp._tcp.local » — le service publié par les
 * home trainers / ponts DirCon (KICKR Direct Connect, KICKR Wi-Fi, Zwift Direct).
 *
 * La question est envoyée avec le bit « réponse unicast » (QU) : le répondeur
 * répond directement sur notre port éphémère, ce qui évite d'avoir à écouter
 * le port 5353 (souvent occupé par Bonjour sous Windows).
 */
const dgram = require('dgram');

const SERVICES = ['_wahoo-fitness-tnp._tcp.local', '_zwift-direct._tcp.local'];
const GROUP = '224.0.0.251';

function encodeName(name) {
  const parts = name.replace(/\.$/, '').split('.');
  const bufs = parts.map((p) => {
    const b = Buffer.from(p, 'utf8');
    return Buffer.concat([Buffer.from([b.length]), b]);
  });
  return Buffer.concat(bufs.concat([Buffer.from([0x00])]));
}

function buildQuery(name, type, unicast) {
  const head = Buffer.alloc(12);
  head.writeUInt16BE(0, 0);       /* id */
  head.writeUInt16BE(0, 2);       /* flags : question standard */
  head.writeUInt16BE(1, 4);       /* qdcount */
  const q = Buffer.alloc(4);
  q.writeUInt16BE(type || 12, 0);
  q.writeUInt16BE(unicast ? 0x8001 : 0x0001, 2);
  return Buffer.concat([head, encodeName(name), q]);
}

function readName(buf, off) {
  const labels = [];
  let guard = 0;
  let jumped = false;
  let next = off;
  while (off < buf.length && guard++ < 64) {
    const len = buf[off];
    if (len === 0) { off += 1; if (!jumped) next = off; break; }
    if ((len & 0xC0) === 0xC0) {
      const ptr = ((len & 0x3F) << 8) | buf[off + 1];
      if (!jumped) next = off + 2;
      off = ptr;
      jumped = true;
      continue;
    }
    labels.push(buf.toString('utf8', off + 1, off + 1 + len));
    off += 1 + len;
    if (!jumped) next = off;
  }
  return { name: labels.join('.'), next: next };
}

function parse(buf) {
  const out = [];
  if (buf.length < 12) return out;
  const qd = buf.readUInt16BE(4);
  const an = buf.readUInt16BE(6);
  const ns = buf.readUInt16BE(8);
  const ar = buf.readUInt16BE(10);
  let off = 12;
  for (let i = 0; i < qd; i++) {
    const n = readName(buf, off);
    off = n.next + 4;
  }
  const total = an + ns + ar;
  for (let i = 0; i < total && off < buf.length; i++) {
    const n = readName(buf, off);
    off = n.next;
    if (off + 10 > buf.length) break;
    const type = buf.readUInt16BE(off);
    const cls = buf.readUInt16BE(off + 2);
    const ttl = buf.readUInt32BE(off + 4);
    const rdlen = buf.readUInt16BE(off + 8);
    const rdata = off + 10;
    const rec = { name: n.name, type: type, ttl: ttl, cache: (cls & 0x8000) !== 0 };
    if (type === 12) rec.target = readName(buf, rdata).name;
    else if (type === 33) {
      rec.priority = buf.readUInt16BE(rdata);
      rec.weight = buf.readUInt16BE(rdata + 2);
      rec.port = buf.readUInt16BE(rdata + 4);
      rec.target = readName(buf, rdata + 6).name;
    } else if (type === 1 && rdlen === 4) {
      rec.address = [buf[rdata], buf[rdata + 1], buf[rdata + 2], buf[rdata + 3]].join('.');
    } else if (type === 16) {
      rec.txt = {};
      let p = rdata;
      while (p < rdata + rdlen) {
        const l = buf[p];
        if (l === 0) { p += 1; continue; }
        const s = buf.toString('utf8', p + 1, p + 1 + l);
        const eq = s.indexOf('=');
        if (eq > 0) rec.txt[s.slice(0, eq)] = s.slice(eq + 1);
        else rec.txt[s] = '1';
        p += 1 + l;
      }
    }
    out.push(rec);
    off = rdata + rdlen;
  }
  return out;
}

/**
 * Écoute sur le port 5353 (réponses multicast) et, si le port est pris,
 * sur un port éphémère avec le bit QU (réponse unicast).
 * @returns {Promise<Array<{name,host,hostname,port,txt}>>}
 */
function browse(service, opts) {
  opts = opts || {};
  const wait = opts.timeout || 2200;
  return new Promise(function (resolve) {
    const sockets = [];
    const srv = {};
    const addrs = {};
    let done = false;

    function onMessage(msg) {
      let recs = [];
      try { recs = parse(msg); } catch (e) { return; }
      for (const r of recs) {
        if (r.type === 33) {
          const inst = r.name.replace(/\.$/, '');
          srv[inst] = srv[inst] || {};
          srv[inst].port = r.port;
          srv[inst].target = (r.target || '').replace(/\.$/, '');
        } else if (r.type === 16 && r.txt) {
          const inst = r.name.replace(/\.$/, '');
          srv[inst] = srv[inst] || {};
          srv[inst].txt = r.txt;
        } else if (r.type === 1 && r.address) {
          addrs[r.name.replace(/\.$/, '').toLowerCase()] = r.address;
        } else if (r.type === 12 && r.target) {
          const inst = r.target.replace(/\.$/, '');
          srv[inst] = srv[inst] || {};
        }
      }
    }

    function finish() {
      if (done) return;
      done = true;
      const list = Object.keys(srv).filter(function (k) { return srv[k].port; }).map(function (inst) {
        const s = srv[inst];
        const target = (s.target || '').toLowerCase();
        return {
          id: inst,
          name: (inst.split('._')[0] || inst),
          host: addrs[target] || null,
          hostname: s.target || null,
          port: s.port,
          txt: s.txt || {}
        };
      });
      sockets.forEach(function (s) { try { s.close(); } catch (e) { } });
      resolve(list);
    }

    function ask(sock) {
      try { sock.send(buildQuery(service, 12, true), 5353, GROUP); } catch (e) { }
    }

    /* 1. socket éphémère : question avec bit QU → réponse unicast sur notre port.
          C'est la voie la plus fiable sous Windows (le port 5353 est souvent pris). */
    const main = dgram.createSocket({ type: 'udp4' });
    main.on('message', onMessage);
    main.on('error', function () { finish(); });
    main.bind(0, '0.0.0.0', function () {
      sockets.push(main);
      ask(main);
      setTimeout(function () { ask(main); }, 500);
      setTimeout(function () { ask(main); }, 1300);

      /* 2. écoute multicast classique, si le port 5353 est libre */
      try {
        const mc = dgram.createSocket({ type: 'udp4', reuseAddr: true });
        mc.on('message', onMessage);
        mc.on('error', function () { });
        mc.bind(5353, function () {
          try { mc.addMembership(GROUP); } catch (e) { }
          sockets.push(mc);
          ask(mc);
        });
      } catch (e) { }

      setTimeout(finish, wait);
    });
  });
}

/** Balayage de tous les services connus, résultats fusionnés */
async function scanLocal(opts) {
  const all = [];
  for (const s of SERVICES) {
    const found = await browse(s, opts);
    found.forEach(function (f) { f.service = s; all.push(f); });
  }
  return all;
}

/** Envoi d'une question A pour résoudre un nom .local (repli) */
function resolveHost(hostname) {
  return browse(hostname, { timeout: 900 }).then(function () { return null; });
}

module.exports = { browse, scanLocal, buildQuery, parse, encodeName, resolveHost, SERVICES };
