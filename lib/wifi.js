'use strict';
/**
 * Chef d'orchestre Wi-Fi : découverte mDNS, connexion DirCon, état unifié
 * poussé à la page via SSE.
 */
const { EventEmitter } = require('events');
const { DirconClient } = require('./dircon');
const mdns = require('./mdns');

const STALE_MS = 6000;

function this_client_alive(c) { return !!(c && c.socket && !c.socket.destroyed); }

class WifiManager extends EventEmitter {
  constructor() {
    super();
    this.client = null;
    this.devices = [];
    this.scanning = false;
    this.state = {
      transport: 'wifi',
      available: true,
      scanning: false,
      devices: [],
      connected: false,
      ready: false,
      connecting: false,
      name: null,
      host: null,
      port: null,
      link: null,
      isBikeControl: false,
      power: null, cadence: null, speed: null, hr: null,
      target: null, control: false, caps: null,
      lastAt: 0, error: null, errorAt: 0, protocol: null,
      frames: 0, lastFrameAt: 0
    };
    this._lastTelemetry = 0;
    setInterval(() => this._tickStale(), 2000).unref();
  }

  snapshot() {
    const s = Object.assign({}, this.state);
    s.devices = this.devices.slice();
    s.stale = s.connected && this._lastTelemetry > 0 && (Date.now() - this._lastTelemetry > STALE_MS);
    s.frames = this.client ? this.client.frames : 0;
    s.lastFrameAt = this.client ? this.client.lastFrameAt : 0;
    return s;
  }

  /* Journal complet (abonnements, trames, erreurs) pour diagnostiquer un appareil muet */
  diag() {
    if (!this.client) return null;
    return this.client.diag();
  }

  resubscribe() {
    if (!this.client) return { ok: false, error: 'non connecté' };
    const ok = this.client.resubscribe();
    return { ok: ok };
  }

  _update(patch) {
    Object.assign(this.state, patch);
    this.emit('state', this.snapshot());
  }

  _tickStale() {
    if (!this.state.connected) return;
    if (!this._lastTelemetry) return;
    const stale = Date.now() - this._lastTelemetry > STALE_MS;
    if (stale !== this.state.stale) this._update({ stale: stale });
  }

  async scan(timeout) {
    if (this.scanning) return this.devices;
    this.scanning = true;
    this._update({ scanning: true });
    let found = [];
    try {
      found = await mdns.scanLocal({ timeout: timeout || 2200 });
    } catch (e) {
      this._update({ error: 'Découverte mDNS impossible : ' + (e.message || e), errorAt: Date.now() });
    }
    const seen = {};
    this.devices = found.filter(function (d) {
      const k = (d.host || d.hostname) + ':' + d.port;
      if (seen[k]) return false;
      seen[k] = 1;
      return true;
    }).map(function (d, i) {
      return {
        id: (d.host || d.hostname || 'dev') + ':' + d.port,
        name: d.name || 'Home trainer Wi-Fi',
        host: d.host,
        hostname: d.hostname,
        port: d.port,
        service: d.service,
        isBikeControl: /bike\s*control/i.test(d.name || ''),
        txt: d.txt || {}
      };
    });
    this.scanning = false;
    this._update({ scanning: false });
    return this.devices;
  }

  addManual(host, port, name) {
    const id = host + ':' + (port || 36866);
    if (this.devices.some((d) => d.id === id)) return this.devices;
    this.devices.push({
      id: id,
      name: name || ('Home trainer ' + host),
      host: host,
      hostname: null,
      port: port || 36866,
      manual: true,
      isBikeControl: false,
      txt: {}
    });
    this._update({});
    return this.devices;
  }

  connect(opts) {
    const self = this;
    opts = opts || {};
    const host = opts.host;
    const port = Number(opts.port || 36866);
    if (!host) return Promise.reject(new Error('adresse manquante'));
    this.disconnect({ silent: true });

    const client = new DirconClient({ host: host, port: port, name: opts.name || 'Home trainer Wi-Fi' });
    this.client = client;
    const label = opts.name || 'Home trainer Wi-Fi';

    this._update({
      connecting: true, connected: false, ready: false, error: null,
      name: label, host: host, port: port, link: 'dircon',
      isBikeControl: /bike\s*control/i.test(label),
      power: null, cadence: null, speed: null, hr: null, target: null, control: false
    });

    client.on('state', function (s) {
      const patch = {
        connected: !!s.connected,
        ready: !!s.ready,
        connecting: s.connecting === true,
        control: !!s.control,
        target: s.target == null ? null : s.target,
        caps: s.caps || null
      };
      if (s.error) { patch.error = s.error; patch.errorAt = Date.now(); }
      self._update(patch);
    });

    client.on('telemetry', function (t) {
      self._lastTelemetry = Date.now();
      const patch = { lastAt: Date.now(), connected: true, stale: false };
      if (t.power != null) patch.power = t.power;
      if (t.cadence != null) patch.cadence = t.cadence;
      if (t.speed != null) patch.speed = t.speed;
      if (t.hr != null) patch.hr = t.hr;
      if (t.resistance != null) patch.resistance = t.resistance;
      if (self.client) patch.frames = self.client.frames;
      self._update(patch);
    });

    client.on('ready', function () {
      self._update({ connected: true, ready: true, connecting: false });
      self.emit('ready', self.snapshot());
      if (!client.autoControl) {
        client.autoControl = true;
        setTimeout(function () {
          if (this_client_alive(client)) client.requestControl().catch(function () { });
        }, 400);
      }
    });
    client.on('protocol', function (p) {
      self._update({ protocol: p });
      self.emit('protocol', p);
    });
    client.on('error', function (e) {
      self._update({ error: e.message, errorAt: Date.now(), connecting: false });
      self.emit('error', e);
    });
    client.on('close', function () {
      self._update({
        connected: false, ready: false, connecting: false, control: false,
        power: null, cadence: null, speed: null, hr: null, target: null
      });
      self.emit('close');
    });

    client.connect();
    return Promise.resolve(this.snapshot());
  }

  disconnect(opts) {
    const c = this.client;
    this.client = null;
    if (c) {
      try { c.removeAllListeners(); c.disconnect(); } catch (e) { }
    }
    this._lastTelemetry = 0;
    this._update({
      connected: false, ready: false, connecting: false, control: false,
      power: null, cadence: null, speed: null, hr: null, target: null,
      name: null, host: null, port: null, link: null, stale: false
    });
    if (!opts || !opts.silent) this.emit('close');
    return this.snapshot();
  }

  target(watts) {
    if (!this.client) return Promise.resolve({ ok: false, error: 'non connecté en Wi-Fi' });
    return this.client.setTargetPower(watts).then((r) => {
      if (!r.ok) this._update({ error: r.error, errorAt: Date.now() });
      return r;
    });
  }

  sim(grade, crr, cda) {
    if (!this.client) return Promise.resolve({ ok: false, error: 'non connecté en Wi-Fi' });
    return this.client.setSimulation(grade, crr, cda).then((r) => {
      if (!r.ok) this._update({ error: r.error, errorAt: Date.now() });
      return r;
    });
  }

  stop() {
    if (!this.client) return Promise.resolve({ ok: false, error: 'non connecté en Wi-Fi' });
    return this.client.stopControl();
  }
}

module.exports = { WifiManager };
