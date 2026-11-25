'use strict';
/**
 * Home trainer DirCon factice : sert à vérifier le client sans matériel.
 * Il répond au handshake exact (services, caractéristiques, abonnements),
 * diffuse de la télémétrie Indoor Bike Data + FC, et acquitte le point de
 * contrôle FTMS (contrôle, puissance cible, pente).
 */
const net = require('net');
const D = require('../lib/dircon');

function frame(id, seq, uuid, data) {
  return D.encode(id, seq, uuid, data);
}

function raw(id, seq, body) {
  return D.encodeRaw(id, seq, body);
}

function ibd(power, cadence, speed, hr, opts) {
  opts = opts || {};
  const b = Buffer.alloc(opts.noCadence ? 7 : 9);
  /* bit0 = 0 (vitesse présente), bit2 cadence, bit6 puissance, bit9 FC */
  let flags = (1 << 6) | (1 << 9);
  if (!opts.noCadence) flags |= (1 << 2);
  b.writeUInt16LE(flags, 0);
  let o = 2;
  b.writeUInt16LE(Math.round(speed * 100), o); o += 2;
  if (!opts.noCadence) { b.writeUInt16LE(Math.round(cadence * 2), o); o += 2; }
  b.writeInt16LE(Math.round(power), o); o += 2;
  b.writeUInt8(Math.round(hr), o);
  return b;
}

/** Cycling Power Measurement : puissance + tours de pédale (cadence déductible) */
function cpsFrame(power, rev, t) {
  const b = Buffer.alloc(8);
  b.writeUInt16LE(0x0001 | 0x0020, 0);    /* puissance + tours de pédale */
  b.writeInt16LE(Math.round(power), 2);
  b.writeUInt16LE(rev & 0xFFFF, 4);
  b.writeUInt16LE(t & 0xFFFF, 6);
  return b;
}

function hrFrame(bpm) {
  return Buffer.from([0x00, bpm & 0xFF]);
}

class MockTrainer {
  constructor(opts) {
    opts = opts || {};
    this.port = opts.port || 0;
    this.rm = 120;                       /* puissance simulée */
    this.noIbdCadence = !!opts.noIbdCadence;   /* cadence envoyée via CPS seulement */
    this.target = null;
    this.grade = 0;
    this.requests = [];
    this.clients = [];
    this.server = net.createServer((sock) => this._client(sock));
  }

  listen() {
    return new Promise((resolve) => {
      this.server.listen(this.port, '127.0.0.1', () => {
        this.port = this.server.address().port;
        resolve(this.port);
      });
    });
  }

  close() {
    this.clients.forEach((c) => { try { c.destroy(); } catch (e) { } });
    return new Promise((r) => this.server.close(() => r()));
  }

  _client(sock) {
    const state = { buf: Buffer.alloc(0), timer: null, subscribed: false, seq: 1 };
    this.clients.push(sock);
    sock.on('data', (chunk) => {
      state.buf = Buffer.concat([state.buf, chunk]);
      const r = D.decode(state.buf);
      state.buf = r.rest;
      r.packets.forEach((p) => this._packet(sock, state, p));
    });
    sock.on('error', () => { });
    sock.on('close', () => { if (state.timer) clearInterval(state.timer); });
  }

  _packet(sock, state, p) {
    const reply = (id, uuid, data) => {
      state.seq = (state.seq + 1) & 0xFF;
      sock.write(frame(id, state.seq, uuid, data));
    };

    if (p.id === D.MSG.SERVICES) {
      this.requests.push('services');
      /* services : FTMS */
      state.seq = (state.seq + 1) & 0xFF;
      sock.write(raw(D.MSG.SERVICES, state.seq, D.uuidBuf(D.U.FTMS)));
      return;
    }
    if (p.id === D.MSG.CHARS) {
      this.requests.push('chars:' + p.uuid.toString(16));
      const chars = [
        { u: D.U.IBD, props: 0x10 },
        { u: D.U.STATUS, props: 0x10 },
        { u: D.U.FEATURE, props: 0x02 },
        { u: D.U.CP, props: 0x28 },
        { u: D.U.HR, props: 0x10 }
      ];
      if (this.noIbdCadence) chars.push({ u: D.U.CPS, props: 0x10 });
      const body = Buffer.concat([D.uuidBuf(D.U.FTMS)].concat(chars.map((c) => Buffer.concat([D.uuidBuf(c.u), Buffer.from([c.props])]))));
      state.seq = (state.seq + 1) & 0xFF;
      sock.write(raw(D.MSG.CHARS, state.seq, body));
      return;
    }
    if (p.id === D.MSG.SUBSCRIBE) {
      this.requests.push('sub:' + p.uuid.toString(16));
      reply(D.MSG.SUBSCRIBE, p.uuid, Buffer.from([0x01]));
      if (p.uuid === D.U.IBD && !state.subscribed) {
        state.subscribed = true;
        let tick = 0;
        state.timer = setInterval(() => {
          tick += 1;
          const power = this.target == null ? this.rm : this.target + Math.round(Math.sin(tick / 3) * 6);
          sock.write(frame(D.MSG.NOTIFY, 0, D.U.IBD, ibd(power, 86, 32.5, 142 + (tick % 3), { noCadence: this.noIbdCadence })));
          sock.write(frame(D.MSG.NOTIFY, 0, D.U.HR, hrFrame(143)));
          if (this.noIbdCadence) {
            const t = Math.round(tick * 900 * 1024 / 1000) & 0xFFFF;
            sock.write(frame(D.MSG.NOTIFY, 0, D.U.CPS, cpsFrame(power, tick * 2, t)));
          }
        }, 900);
        state.timer.unref && state.timer.unref();
      }
      return;
    }
    if (p.id === D.MSG.READ) {
      this.requests.push('read:' + p.uuid.toString(16));
      reply(D.MSG.READ, p.uuid, Buffer.from([0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]));
      return;
    }
    if (p.id === D.MSG.WRITE) {
      const op = p.data[0];
      this.requests.push('write:' + op.toString(16));
      if (p.uuid !== D.U.CP) return;
      if (op === 0x00) return reply(D.MSG.NOTIFY, D.U.CP, Buffer.from([0x80, 0x00, 0x01]));
      if (op === 0x05) {
        this.target = p.data.readInt16LE(1);
        return reply(D.MSG.NOTIFY, D.U.CP, Buffer.from([0x80, 0x05, 0x01]));
      }
      if (op === 0x11) {
        this.grade = p.data.readInt16LE(3) / 100;
        return reply(D.MSG.NOTIFY, D.U.CP, Buffer.from([0x80, 0x11, 0x01]));
      }
      if (op === 0x08) {
        this.target = null;
        this.grade = 0;
        return reply(D.MSG.NOTIFY, D.U.CP, Buffer.from([0x80, 0x08, 0x01]));
      }
      return reply(D.MSG.NOTIFY, D.U.CP, Buffer.from([0x80, op, 0x02]));
    }
  }
}

module.exports = { MockTrainer, ibd, hrFrame, cpsFrame };

/* ---------------- annonceur mDNS ---------------- */

function nameBuf(n) {
  return Buffer.concat(n.split('.').filter(Boolean).map(function (p) {
    const b = Buffer.from(p, 'utf8');
    return Buffer.concat([Buffer.from([b.length]), b]);
  }).concat([Buffer.from([0])]));
}

class MdnsAdvertiser {
  constructor(opts) {
    this.service = opts.service || '_wahoo-fitness-tnp._tcp.local';
    this.instance = (opts.name || 'KICKR-TEST') + '.' + this.service;
    this.target = 'mock-trainer.local';
    this.port = opts.port;
    this.sock = null;
  }
  start() {
    const dgram = require('dgram');
    const self = this;
    return new Promise(function (resolve) {
      const s = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      self.sock = s;
      s.on('error', function () { resolve(false); });
      s.on('message', function (msg, rinfo) {
        let recs = [];
        try { recs = require('../lib/mdns').parse(msg); } catch (e) { return; }
        /* le parseur ne renvoie que les enregistrements : on regarde la question brute */
        const txt = msg.toString('latin1');
        if (txt.indexOf(self.service.split('.')[0]) < 0 && recs.length === 0) return;
        const ptr = Buffer.concat([nameBuf(self.instance)]);
        const srv = Buffer.alloc(6);
        srv.writeUInt16BE(0, 0); srv.writeUInt16BE(0, 2); srv.writeUInt16BE(self.port, 4);
        const srvData = Buffer.concat([srv, nameBuf(self.target)]);
        const txtStr = 'mac-address=AA:BB:CC';
        const txtData = Buffer.concat([Buffer.from([txtStr.length]), Buffer.from(txtStr, 'latin1')]);
        const aData = Buffer.from([127, 0, 0, 1]);

        function rr(n, type, rdata) {
          const h = Buffer.alloc(10);
          h.writeUInt16BE(type, 0);
          h.writeUInt16BE(0x8001, 2);
          h.writeUInt32BE(120, 4);
          h.writeUInt16BE(rdata.length, 8);
          return Buffer.concat([nameBuf(n), h, rdata]);
        }
        const head = Buffer.alloc(12);
        head.writeUInt16BE(0x8400, 2);
        head.writeUInt16BE(0, 4);
        head.writeUInt16BE(1, 6);
        head.writeUInt16BE(0, 8);
        head.writeUInt16BE(3, 10);
        const out = Buffer.concat([
          head,
          rr(self.service, 12, ptr),
          rr(self.instance, 33, srvData),
          rr(self.instance, 16, txtData),
          rr(self.target, 1, aData)
        ]);
        try { s.send(out, rinfo.port, rinfo.address); } catch (e) { }
        try { s.setMulticastLoopback(true); s.send(out, 5353, '224.0.0.251'); } catch (e) { }
      });
      s.bind(5353, function () {
        try { s.addMembership('224.0.0.251'); } catch (e) { }
        resolve(true);
      });
    });
  }
  stop() { try { this.sock.close(); } catch (e) { } }
}

module.exports.MdnsAdvertiser = MdnsAdvertiser;
