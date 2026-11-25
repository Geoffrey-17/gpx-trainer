'use strict';
/**
 * DirCon — protocole « Direct Connect » (Wahoo KICKR Direct Connect, KICKR Wi-Fi,
 * ponts Wi-Fi compatibles Zwift, dont BikeControl).
 *
 * Trame : version(1) | message-id(1) | sequence(1) | code-réponse(1) | longueur(2, BE) | charge
 * Un UUID 16 bits est écrit sur 16 octets (base Bluetooth), l'alias aux octets 2-3.
 *
 * Message-id : 0x01 services · 0x02 caractéristiques · 0x03 lecture · 0x04 écriture
 *              0x05 abonnement · 0x06 notification non sollicitée
 */

const net = require('net');
const { EventEmitter } = require('events');

const HEADER = 6;
const MSG = {
  SERVICES: 0x01, CHARS: 0x02, READ: 0x03, WRITE: 0x04, SUBSCRIBE: 0x05, NOTIFY: 0x06
};
const RES = {
  0x00: 'ok', 0x01: 'type inconnu', 0x02: 'erreur', 0x03: 'service introuvable',
  0x04: 'caractéristique introuvable', 0x05: 'opération non supportée',
  0x06: 'écriture refusée', 0x07: 'protocole inconnu'
};

/* UUID 16 bits utilisés par FTMS / capteurs */
const U = {
  FTMS: 0x1826,
  IBD: 0x2AD2,          /* Indoor Bike Data */
  STATUS: 0x2AD6,       /* Fitness Machine Status */
  FEATURE: 0x2ACC,      /* Fitness Machine Feature */
  CP: 0x2AD9,           /* Control Point */
  CPS: 0x2A63,          /* Cycling Power Measurement */
  CSC_SVC: 0x1816,      /* Cycling Speed and Cadence (service) */
  CSC: 0x2A5B,          /* CSC Measurement */
  HR: 0x2A37            /* Heart Rate Measurement */
};

const NAME = {};
Object.keys(U).forEach(function (k) { NAME[U[k]] = k; });

function uuidBuf(u16) {
  const b = Buffer.from([0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x10, 0x00,
    0x80, 0x00, 0x00, 0x80, 0x5F, 0x9B, 0x34, 0xFB]);
  b[2] = (u16 >> 8) & 0xFF;
  b[3] = u16 & 0xFF;
  return b;
}

function uuidOf(buf, off) {
  return ((buf[off + 2] << 8) | buf[off + 3]) & 0xFFFF;
}

/** Construit une trame. data = Buffer|null */
function encode(id, seq, uuid, data) {
  let body = Buffer.alloc(0);
  if (id === MSG.SERVICES) {
    body = Buffer.alloc(0);
  } else if (id === MSG.CHARS || id === MSG.READ || id === MSG.SUBSCRIBE) {
    body = Buffer.concat([uuidBuf(uuid), id === MSG.SUBSCRIBE ? Buffer.from([0x01]) : Buffer.alloc(0)]);
  } else if (id === MSG.WRITE || id === MSG.NOTIFY) {
    body = Buffer.concat([uuidBuf(uuid), data || Buffer.alloc(0)]);
  }
  const head = Buffer.from([0x01, id & 0xFF, seq & 0xFF, 0x00, (body.length >> 8) & 0xFF, body.length & 0xFF]);
  return Buffer.concat([head, body]);
}

/** Trame avec charge brute (réponses de service / caractéristiques) */
function encodeRaw(id, seq, body) {
  body = body || Buffer.alloc(0);
  const head = Buffer.from([0x01, id & 0xFF, seq & 0xFF, 0x00, (body.length >> 8) & 0xFF, body.length & 0xFF]);
  return Buffer.concat([head, body]);
}

/** Extrait les trames complètes d'un tampon ; renvoie {packets, rest} */
function decode(buf) {
  const packets = [];
  let off = 0;
  while (buf.length - off >= HEADER) {
    const len = (buf[off + 4] << 8) | buf[off + 5];
    if (buf.length - off < HEADER + len) break;
    const base = off + HEADER;
    const p = {
      id: buf[off + 1],
      seq: buf[off + 2],
      res: buf[off + 3],
      len: len,
      uuid: null,
      uuids: [],
      chars: [],
      data: Buffer.alloc(0)
    };
    if (p.id === MSG.SERVICES) {
      for (let i = 0; i + 16 <= len; i += 16) p.uuids.push(uuidOf(buf, base + i));
    } else if (p.id === MSG.CHARS) {
      if (len >= 16) {
        p.uuid = uuidOf(buf, base);
        for (let i = 16; i + 17 <= len; i += 17) {
          p.uuids.push(uuidOf(buf, base + i));
          p.chars.push({ uuid: uuidOf(buf, base + i), props: buf[base + i + 16] });
        }
      }
    } else if (p.id === MSG.READ || p.id === MSG.WRITE || p.id === MSG.SUBSCRIBE || p.id === MSG.NOTIFY) {
      if (len >= 16) {
        p.uuid = uuidOf(buf, base);
        p.data = buf.slice(base + 16, base + len);
      }
    }
    packets.push(p);
    off = base + len;
  }
  return { packets: packets, rest: buf.slice(off) };
}

/* ---------- télémétrie ---------- */

/** Indoor Bike Data (0x2AD2) : même disposition que le profil FTMS */
function parseIndoorBikeData(buf) {
  if (!buf || buf.length < 2) return null;
  const flags = buf.readUInt16LE(0);
  const has = (b) => (flags & (1 << b)) !== 0;
  let o = 2;
  const out = {};
  const room = (n) => o + n <= buf.length;
  if (!has(0) && room(2)) { out.speed = buf.readUInt16LE(o) / 100; o += 2; }
  if (has(1) && room(2)) o += 2;
  if (has(2) && room(2)) { out.cadence = buf.readUInt16LE(o) / 2; o += 2; }
  if (has(3) && room(2)) o += 2;
  if (has(4) && room(3)) o += 3;
  if (has(5) && room(2)) { out.resistance = buf.readUInt16LE(o); o += 2; }
  if (has(6) && room(2)) { out.power = buf.readInt16LE(o); o += 2; }
  if (has(7) && room(2)) o += 2;
  if (has(8) && room(5)) o += 5;
  if (has(9) && room(1)) { out.hr = buf.readUInt8(o); o += 1; }
  return out;
}

/** Cycling Power Measurement (0x2A63) : puissance et cadence (tours de pédale) */
function parseCps(buf, prev) {
  if (!buf || buf.length < 4) return null;
  const flags = buf.readUInt16LE(0);
  let o = 2;
  const out = { power: buf.readInt16LE(o) };
  o += 2;
  if (flags & 0x0001) o += 1;                       /* équilibre gauche/droite */
  if (flags & 0x0004) o += 2;                       /* couple cumulé */
  if (flags & 0x0010) o += 6;                       /* roue : tours + temps */
  if ((flags & 0x0020) && o + 4 <= buf.length) {    /* pédale : tours + temps */
    const rev = buf.readUInt16LE(o);
    const t = buf.readUInt16LE(o + 2);
    const c = cadenceFromCrank(prev, rev, t);
    if (c != null) out.cadence = c;
  }
  return out;
}

/**
 * Cadence à partir de deux relevés « tours de pédale / dernier évènement »
 * (temps en 1/1024 s). Gère le rebouclage des compteurs 16 bits.
 */
function cadenceFromCrank(prev, rev, t) {
  if (!prev || prev.rev == null || prev.t == null) return null;
  let dr = rev - prev.rev;
  if (dr < 0) dr += 65536;
  let dt = (t - prev.t) & 0xFFFF;                   /* 1/1024 s, rebouclage */
  if (!dt) return null;
  const secs = dt / 1024;
  if (secs > 8) return null;                        /* mesure trop vieille */
  if (dr > 200) return null;                        /* saut aberrant */
  const cad = (dr / secs) * 60;
  if (!isFinite(cad) || cad < 0 || cad > 260) return null;
  return Math.round(cad);
}

/** CSC Measurement (0x2A5B) : roue et/ou pédale */
function parseCsc(buf, prev) {
  if (!buf || buf.length < 1) return null;
  const flags = buf[0];
  let o = 1;
  const out = {};
  if (flags & 0x01) o += 6;                         /* roue */
  if ((flags & 0x02) && o + 4 <= buf.length) {      /* pédale */
    const rev = buf.readUInt16LE(o);
    const t = buf.readUInt16LE(o + 2);
    const c = cadenceFromCrank(prev, rev, t);
    if (c != null) out.cadence = c;
  }
  return (out.cadence != null) ? out : null;
}

/** Heart Rate Measurement (0x2A37) */
function parseHr(buf) {
  if (!buf || buf.length < 2) return null;
  const flags = buf[0];
  return { hr: (flags & 0x01) ? buf.readUInt16LE(1) : buf.readUInt8(1) };
}

/* ---------- client ---------- */

class DirconClient extends EventEmitter {
  constructor(opts) {
    super();
    opts = opts || {};
    this.host = opts.host;
    this.port = opts.port || 36866;
    this.name = opts.name || 'Home trainer Wi-Fi';
    this.socket = null;
    this.buf = Buffer.alloc(0);
    this.seq = 0;
    this.ready = false;
    this.caps = { control: false, erg: false, sim: null, hr: false, power: false, cadence: false };
    this.lastAck = null;
    this.waiters = [];
    this.target = null;
    this.control = false;
    this.rtt = null;
    this.pendingPing = null;
    this._timers = [];
    /* Diagnostic : tout ce qui entre et sort, pour comprendre un appareil muet */
    this.log = [];
    this.frames = 0;
    this.lastFrameAt = 0;
    this.services = [];
    this.charsFound = [];
    this.crank = { cps: null, csc: null };
    this.lastFlags = {};
    this.subscribed = [];
    this.autoControl = false;
  }

  /* --- bas niveau --- */
  _send(id, uuid, data) {
    if (!this.socket || this.socket.destroyed) return false;
    this.seq = (this.seq + 1) & 0xFF;
    try {
      const buf = encode(id, this.seq, uuid, data);
      this._log('→', buf);
      this.socket.write(buf);
      return true;
    } catch (e) { return false; }
  }

  _log(dir, buf) {
    const hex = Buffer.from(buf).slice(0, 48).toString('hex').replace(/(..)/g, '$1 ').trim();
    this.log.push({ at: Date.now(), dir: dir, hex: hex, len: buf.length });
    if (this.log.length > 120) this.log.shift();
  }

  diag() {
    return {
      frames: this.frames,
      lastFrameAt: this.lastFrameAt,
      services: this.services.slice(),
      chars: this.charsFound.slice(),
      flags: this.lastFlags,
      subscribed: this.subscribed.slice(),
      caps: this.caps,
      control: this.control,
      ready: this.ready,
      log: this.log.slice(-60)
    };
  }

  /* Relance les abonnements (utile si l'appareil n'a rien envoyé) */
  resubscribe() {
    if (!this.socket) return false;
    const again = this.subscribed.length ? this.subscribed.slice() : [U.IBD, U.STATUS];
    again.forEach((u) => this._send(MSG.SUBSCRIBE, u));
    this._send(MSG.READ, U.FEATURE);
    this._log('i', Buffer.from('resubscribe ' + again.length));
    return true;
  }

  _later(fn, ms) {
    const t = setTimeout(() => { const i = this._timers.indexOf(t); if (i >= 0) this._timers.splice(i, 1); fn(); }, ms);
    this._timers.push(t);
    return t;
  }

  _state(patch) {
    const s = Object.assign({
      transport: 'wifi', link: 'dircon', connected: false, ready: false,
      name: this.name, host: this.host, port: this.port,
      power: null, cadence: null, speed: null, hr: null, target: this.target,
      control: this.control, caps: this.caps, error: null, rtt: this.rtt
    }, patch || {});
    this.emit('state', s);
  }

  connect() {
    const self = this;
    if (this.socket) return this;
    this._state({ connected: false, connecting: true });
    const sock = net.connect({ host: this.host, port: this.port });
    this.socket = sock;
    sock.setNoDelay(true);
    sock.setTimeout(9000);

    sock.on('connect', function () {
      sock.setTimeout(0);
      self.buf = Buffer.alloc(0);
      self.seq = 0;
      self._state({ connected: true, connecting: false });
      self._send(MSG.SERVICES, 0);
      /* Certains ponts n'attendent pas la découverte : on balaye aussi après 400 ms */
      self._later(function () {
        if (!self.ready) self._send(MSG.CHARS, U.FTMS);
      }, 700);
    });

    sock.on('data', function (chunk) {
      self.buf = Buffer.concat([self.buf, chunk]);
      const r = decode(self.buf);
      self.buf = r.rest;
      for (const p of r.packets) self._packet(p);
    });

    sock.on('timeout', function () {
      self.emit('error', { message: 'Délai d\'attente dépassé (pas de réponse du home trainer)' });
      self.disconnect();
    });
    sock.on('error', function (e) {
      self.emit('error', { message: e.code === 'ECONNREFUSED' ? 'Connexion refusée — vérifiez l\'adresse IP et le port' : (e.message || 'Erreur réseau') });
      self._state({ connected: false, error: e.message });
    });
    sock.on('close', function () {
      self.ready = false;
      self.control = false;
      self._state({ connected: false, ready: false, power: null, cadence: null, speed: null, hr: null });
      self.emit('close');
    });

    /* Balayage de secours si le home trainer diffuse sans abonnement */
    this._later(function () { if (self.socket && !self.ready) self._send(MSG.CHARS, U.FTMS); }, 1500);
    this._later(function () {
      if (self.socket && !self.ready) {
        self.ready = true;
        self._state({ ready: true, connected: true });
        self.emit('ready');
      }
    }, 2600);
    return this;
  }

  _packet(p) {
    if (p.id === MSG.NOTIFY) {
      this.frames++;
      this.lastFrameAt = Date.now();
    }
    if (p.res !== 0x00 && p.id !== MSG.NOTIFY) {
      this.emit('protocol', { id: p.id, res: p.res, text: RES[p.res] || ('code ' + p.res) });
    }
    if (p.id === MSG.SERVICES) {
      if (p.uuids.length) {
        this.services = p.uuids.map((u) => ({ uuid: '0x' + u.toString(16), name: NAME[u] || null }));
        this.emit('services', p.uuids.map((u) => NAME[u] || u.toString(16)));
        if (p.uuids.indexOf(U.FTMS) >= 0) this._send(MSG.CHARS, U.FTMS);
        if (p.uuids.indexOf(U.CSC_SVC) >= 0) this._send(MSG.CHARS, U.CSC_SVC);
      }
    } else if (p.id === MSG.CHARS) {
      const found = p.chars;
      if (found.length) {
        this.charsFound = found.map((c) => ({ uuid: '0x' + c.uuid.toString(16), name: NAME[c.uuid] || null, props: c.props }));
        this.emit('characteristics', found.map((c) => (NAME[c.uuid] || c.uuid.toString(16)) + ':' + c.props.toString(16)));
        const cp = found.find((c) => c.uuid === U.CP);
        if (cp) { this.caps.control = true; this.caps.erg = true; }
        if (!this.subscribed.length) this.subscribed = [U.IBD, U.STATUS];
        this._send(MSG.SUBSCRIBE, U.IBD);
        this._send(MSG.SUBSCRIBE, U.STATUS);
        if (found.some((c) => c.uuid === U.CPS) && this.subscribed.indexOf(U.CPS) < 0) { this.subscribed.push(U.CPS); this._send(MSG.SUBSCRIBE, U.CPS); }
        if (found.some((c) => c.uuid === U.HR) && this.subscribed.indexOf(U.HR) < 0) { this.subscribed.push(U.HR); this._send(MSG.SUBSCRIBE, U.HR); }
        if (found.some((c) => c.uuid === U.CSC) && this.subscribed.indexOf(U.CSC) < 0) { this.subscribed.push(U.CSC); this._send(MSG.SUBSCRIBE, U.CSC); }
        this._send(MSG.READ, U.FEATURE);
        const self = this;
        this._later(function () {
          if (!self.ready) {
            self.ready = true;
            self._state({ ready: true, connected: true });
            self.emit('ready');
          }
        }, 300);
      }
    } else if (p.id === MSG.READ) {
      if (p.uuid === U.FEATURE && p.data.length >= 8) {
        this.caps.feature = p.data.toString('hex');
      }
    } else if (p.id === MSG.WRITE) {
      /* écho d'écriture : sert d'acquittement */
      this._ack(p.uuid, p.data);
    } else if (p.id === MSG.NOTIFY) {
      this._notification(p.uuid, p.data);
    }
  }

  _notification(uuid, data) {
    if (uuid === U.IBD) {
      const t = parseIndoorBikeData(data);
      if (t) {
        if (t.power != null) { this.caps.power = true; }
        if (t.cadence != null) { this.caps.cadence = true; }
        this.emit('telemetry', t);
      }
    } else if (uuid === U.CPS) {
      this.lastFlags[U.CPS] = data && data.length >= 2 ? data.readUInt16LE(0) : 0;
      const t = parseCps(data, this.crank.cps);
      /* mémorise le couple tours/temps réellement lu, pour le relevé suivant */
      if (t) {
        this.caps.power = true;
        if (t.cadence != null) this.caps.cadence = true;
        this.emit('telemetry', t);
      }
      this._rememberCrank('cps', data);
    } else if (uuid === U.CSC) {
      this.lastFlags[U.CSC] = data && data.length ? data[0] : 0;
      const t = parseCsc(data, this.crank.csc);
      if (t && t.cadence != null) { this.caps.cadence = true; this.emit('telemetry', t); }
      this._rememberCrank('csc', data);
    } else if (uuid === U.HR) {
      const t = parseHr(data);
      if (t) { this.caps.hr = true; this.emit('telemetry', t); }
    } else if (uuid === U.CP) {
      this._ack(uuid, data);
    } else if (uuid === U.STATUS) {
      if (data && data.length >= 2) this.emit('status', { op: data[0], data: data.slice(1).toString('hex') });
    }
  }

  /* Extrait tours + temps de pédale d'une trame pour la cadence suivante */
  _rememberCrank(kind, data) {
    if (!data || data.length < 4) return;
    if (kind === 'csc') {
      const flags = data[0];
      if (!(flags & 0x02) || data.length < 5) return;
      const o = 1 + ((flags & 0x01) ? 6 : 0);
      if (o + 4 > data.length) return;
      this.crank.csc = { rev: data.readUInt16LE(o), t: data.readUInt16LE(o + 2) };
      return;
    }
    /* CPS : la position des tours dépend des drapeaux */
    const flags = data.readUInt16LE(0);
    if (!(flags & 0x0020)) return;
    let o = 4;
    if (flags & 0x0001) o += 1;
    if (flags & 0x0004) o += 2;
    if (flags & 0x0010) o += 6;
    if (o + 4 > data.length) return;
    this.crank.cps = { rev: data.readUInt16LE(o), t: data.readUInt16LE(o + 2) };
  }

  _ack(uuid, data) {
    if (data && data.length >= 3 && data[0] === 0x80) {
      this.lastAck = { op: data[1], res: data[2], at: Date.now() };
      const w = this.waiters.find((x) => x.op === data[1]);
      if (w) { this.waiters.splice(this.waiters.indexOf(w), 1); w.resolve(data[2]); }
    } else {
      const w = this.waiters[0];
      if (w) { this.waiters.shift(); w.resolve(0x00); }
    }
  }

  /* --- FTMS --- */
  writeCp(frame, op, timeout) {
    const self = this;
    return new Promise(function (resolve) {
      if (!self.socket || !self.caps.control) return resolve(null);
      const before = Date.now();
      let done = false;
      const waiter = {
        op: op,
        resolve: function (res) { if (done) return; done = true; resolve(res); }
      };
      self.waiters.push(waiter);
      self._send(MSG.WRITE, U.CP, frame);
      self._later(function () {
        if (done) return;
        done = true;
        const i = self.waiters.indexOf(waiter);
        if (i >= 0) self.waiters.splice(i, 1);
        /* pas d'accusé : beaucoup de ponts appliquent quand même la consigne */
        resolve(self.lastAck && self.lastAck.at >= before ? self.lastAck.res : null);
      }, timeout || 1400);
    });
  }

  requestControl(force) {
    const self = this;
    if (this.control && !force) return Promise.resolve(true);
    const op = 0x00;
    return this.writeCp(Buffer.from([op]), op).then(function (res) {
      if (res === null || res === 0x01 || res === 0x00) { self.control = true; self._state({ control: true }); return true; }
      if (res === 0x05) { self.control = false; self._state({ control: false }); return false; }
      /* nouvel essai unique : certains appareils ignorent la première demande */
      return self.writeCp(Buffer.from([op]), op).then(function (r2) {
        self.control = (r2 === null || r2 === 0x01 || r2 === 0x00);
        self._state({ control: self.control });
        return self.control;
      });
    });
  }

  setTargetPower(watts) {
    const self = this;
    const w = Math.max(0, Math.min(3000, Math.round(Number(watts) || 0)));
    return this.requestControl().then(function (ok) {
      if (!ok) return { ok: false, error: 'contrôle refusé par le home trainer' };
      const b = Buffer.alloc(3);
      b[0] = 0x05;
      b.writeInt16LE(w, 1);
      return self.writeCp(b, 0x05).then(function (res) {
        if (res === null || res === 0x01 || res === 0x00) {
          self.target = w;
          self._state({ target: w });
          return { ok: true, watts: w };
        }
        return { ok: false, error: RES[res] || ('refus ' + res) };
      });
    });
  }

  setSimulation(grade, crr, cda) {
    const self = this;
    const g = Math.max(-20, Math.min(20, Number(grade) || 0));
    crr = crr == null ? 0.004 : crr;
    cda = cda == null ? 0.42 : cda;
    return this.requestControl().then(function (ok) {
      if (!ok) return { ok: false, error: 'contrôle refusé par le home trainer' };
      const b = Buffer.alloc(7);
      b[0] = 0x11;
      b.writeInt16LE(0, 1);
      b.writeInt16LE(Math.round(g * 100), 3);
      b[5] = Math.round(crr / 0.0001) & 0xFF;
      b[6] = Math.round(cda / 0.01) & 0xFF;
      return self.writeCp(b, 0x11).then(function (res) {
        if (res === null || res === 0x01 || res === 0x00) { self.caps.sim = true; return { ok: true, grade: g }; }
        self.caps.sim = false;
        return { ok: false, error: RES[res] || ('refus ' + res) };
      });
    });
  }

  stopControl() {
    const self = this;
    return this.writeCp(Buffer.from([0x08, 0x01]), 0x08).then(function () {
      self.control = false;
      self.target = null;
      self._state({ control: false, target: null });
      return { ok: true };
    });
  }

  disconnect() {
    this._timers.forEach((t) => clearTimeout(t));
    this._timers = [];
    if (this.socket) {
      try { this.socket.end(); this.socket.destroy(); } catch (e) { }
    }
    this.socket = null;
    this.ready = false;
    this.control = false;
  }
}

module.exports = {
  MSG, U, NAME, RES, encode, encodeRaw, decode, uuidBuf, uuidOf,
  parseIndoorBikeData, parseCps, parseCsc, parseHr, cadenceFromCrank, DirconClient
};
