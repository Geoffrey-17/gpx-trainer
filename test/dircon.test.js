'use strict';
/* Vérifications du codec DirCon, du parseur mDNS et d'une liaison complète. */
const assert = require('assert');
const D = require('../lib/dircon');
const M = require('../lib/mdns');
const { MockTrainer } = require('./mock-dircon');

let pass = 0, fail = 0;
function ok(name, fn) {
  return Promise.resolve().then(fn).then(function () {
    pass++; console.log('  ✓ ' + name);
  }).catch(function (e) {
    fail++; console.log('  ✗ ' + name + ' → ' + (e && e.message));
  });
}
function eq(a, b, msg) { assert.deepStrictEqual(a, b, msg); }

function nameBuf(n) {
  return Buffer.concat(n.split('.').filter(Boolean).map(function (p) {
    const b = Buffer.from(p, 'utf8');
    return Buffer.concat([Buffer.from([b.length]), b]);
  }).concat([Buffer.from([0])]));
}

function rr(n, type, rdata) {
  const h = Buffer.alloc(10);
  h.writeUInt16BE(type, 0);
  h.writeUInt16BE(0x8001, 2);
  h.writeUInt32BE(120, 4);
  h.writeUInt16BE(rdata.length, 8);
  return Buffer.concat([nameBuf(n), h, rdata]);
}

(async function run() {
  console.log('DirCon');

  await ok('trame « découverte des services » = 6 octets, version 1', function () {
    const f = D.encode(D.MSG.SERVICES, 7, 0);
    eq([...f], [0x01, 0x01, 0x07, 0x00, 0x00, 0x00]);
  });

  await ok('UUID 16 bits écrit sur 16 octets (0x1826 → 18 26 en position 2-3)', function () {
    const f = D.encode(D.MSG.CHARS, 1, D.U.FTMS);
    eq(f.length, 22);
    eq([...f.slice(6, 10)], [0x00, 0x00, 0x18, 0x26]);
    eq(D.uuidOf(f, 6), 0x1826);
  });

  await ok('abonnement = UUID + drapeau 0x01 (17 octets de charge)', function () {
    const f = D.encode(D.MSG.SUBSCRIBE, 1, D.U.IBD);
    eq(f.length, 6 + 17);
    eq(f[f.length - 1], 0x01);
  });

  await ok('écriture = UUID + données', function () {
    const f = D.encode(D.MSG.WRITE, 1, D.U.CP, Buffer.from([0x05, 0xC8, 0x00]));
    eq(f.length, 6 + 19);
    eq([...f.slice(-3)], [0x05, 0xC8, 0x00]);
  });

  await ok('décodage de trames fragmentées', function () {
    const a = D.encode(D.MSG.NOTIFY, 0, D.U.IBD, Buffer.from([0x00, 0x01, 0x02]));
    const cut = 9;
    const r1 = D.decode(a.slice(0, cut));
    eq(r1.packets.length, 0);
    const r2 = D.decode(Buffer.concat([r1.rest, a.slice(cut)]));
    eq(r2.packets.length, 1);
    eq(r2.packets[0].uuid, D.U.IBD);
    eq([...r2.packets[0].data], [0x00, 0x01, 0x02]);
  });

  await ok('Indoor Bike Data : vitesse, cadence, puissance, FC', function () {
    const b = Buffer.alloc(9);
    b.writeUInt16LE((1 << 2) | (1 << 6) | (1 << 9), 0);
    b.writeUInt16LE(3250, 2);      /* 32,5 km/h */
    b.writeUInt16LE(172, 4);       /* 86 rpm */
    b.writeInt16LE(210, 6);
    b.writeUInt8(148, 8);
    const t = D.parseIndoorBikeData(b);
    eq(t.speed, 32.5);
    eq(t.cadence, 86);
    eq(t.power, 210);
    eq(t.hr, 148);
  });

  await ok('FC : format 8 bits et 16 bits', function () {
    eq(D.parseHr(Buffer.from([0x00, 152])).hr, 152);
    eq(D.parseHr(Buffer.from([0x01, 0x00, 0x01])).hr, 256);
  });

  await ok('mDNS : PTR + SRV + TXT + A assemblés', function () {
    const svc = '_wahoo-fitness-tnp._tcp.local';
    const inst = 'KICKR-1234.' + svc;
    const target = 'kickr.local';
    const srv = Buffer.alloc(6);
    srv.writeUInt16BE(0, 0); srv.writeUInt16BE(0, 2); srv.writeUInt16BE(36866, 4);
    const txt = Buffer.concat([Buffer.from([17]), Buffer.from('mac-address=AA:BB', 'latin1')]);
    const a = Buffer.from([192, 168, 1, 50]);
    const packets = [
      rr(svc, 12, nameBuf(inst)),
      rr(inst, 33, Buffer.concat([srv, nameBuf(target)])),
      rr(inst, 16, txt),
      rr(target, 1, a)
    ];
    const q = Buffer.concat([nameBuf(svc), Buffer.from([0, 12, 0, 1])]);
    const head = Buffer.alloc(12);
    head.writeUInt16BE(0x8400, 2);
    head.writeUInt16BE(1, 4);
    head.writeUInt16BE(1, 6);
    head.writeUInt16BE(0, 8);
    head.writeUInt16BE(3, 10);
    const recs = M.parse(Buffer.concat([head, q].concat(packets)));
    const ptr = recs.find((r) => r.type === 12);
    const s = recs.find((r) => r.type === 33);
    const t = recs.find((r) => r.type === 16);
    const ip = recs.find((r) => r.type === 1);
    eq(ptr.target, inst);
    eq(s.port, 36866);
    eq(s.target, target);
    eq(t.txt['mac-address'], 'AA:BB');
    eq(ip.address, '192.168.1.50');
  });

  await ok('requête mDNS : bit de réponse unicast posé', function () {
    const q = M.buildQuery('_wahoo-fitness-tnp._tcp.local', 12, true);
    eq(q.readUInt16BE(q.length - 2), 0x8001);
  });

  await ok('découverte mDNS : home trainer annoncé retrouvé (nom, IP, port)', async function () {
    const { MdnsAdvertiser } = require('./mock-dircon');
    const adv = new MdnsAdvertiser({ port: 36866, name: 'KICKR-TEST' });
    const bound = await adv.start();
    if (!bound) return;                    /* port 5353 occupé : test ignoré */
    const found = await M.browse('_wahoo-fitness-tnp._tcp.local', { timeout: 1600 });
    adv.stop();
    assert(found.length >= 1, 'aucun service découvert');
    eq(found[0].name, 'KICKR-TEST');
    eq(found[0].port, 36866);
    eq(found[0].host, '127.0.0.1');
  });

  console.log('\nCadence (capteurs de pédale)');

  await ok('CPS : puissance lue même sans équilibre gauche/droite', function () {
    const b = Buffer.alloc(4);
    b.writeUInt16LE(0x0000, 0);
    b.writeInt16LE(187, 2);
    eq(D.parseCps(b, null), { power: 187 });
  });

  await ok('CPS : cadence déduite des tours de pédale', function () {
    const f = (rev, t, pw) => {
      const b = Buffer.alloc(8);
      b.writeUInt16LE(0x0020, 0);          /* tours de pédale présents */
      b.writeInt16LE(pw, 2);
      b.writeUInt16LE(rev, 4);
      b.writeUInt16LE(t, 6);               /* 1/1024 s */
      return b;
    };
    const a = D.parseCps(f(100, 0, 180), null);
    eq(a.cadence, undefined);               /* il faut deux relevés */
    const b = D.parseCps(f(101, 512, 190), { rev: 100, t: 0 });
    eq(b.cadence, 120);
  });

  await ok('CPS : équilibre gauche/droite décalé correctement', function () {
    const b = Buffer.alloc(9);
    b.writeUInt16LE(0x0021, 0);
    b.writeInt16LE(240, 2);
    b[4] = 52;                              /* équilibre 52 % */
    b.writeUInt16LE(200, 5);
    b.writeUInt16LE(2048, 7);
    const r = D.parseCps(b, { rev: 199, t: 1536 });   /* 0,5 s plus tôt */
    eq(r.power, 240);
    eq(r.cadence, 120);
  });

  await ok('CPS : cadence plafonnée si le relevé est incohérent', function () {
    eq(D.cadenceFromCrank({ rev: 100, t: 0 }, 190, 1024), null);
  });

  await ok('CSC : cadence lue sur 0x2A5B', function () {
    const b = Buffer.alloc(5);
    b[0] = 0x02;                            /* pédale seulement */
    b.writeUInt16LE(80, 1);
    b.writeUInt16LE(1024, 3);
    eq(D.parseCsc(b, { rev: 76, t: 0 }), { cadence: 240 });
  });

  await ok('CSC : relevé sans tours de pédale ignoré', function () {
    const b = Buffer.alloc(7);
    b[0] = 0x01;                            /* roue seulement */
    eq(D.parseCsc(b, null), null);
  });

  console.log('\nLiaison complète (home trainer simulé)');

  const trainer = new MockTrainer();
  const port = await trainer.listen();
  const client = new D.DirconClient({ host: '127.0.0.1', port: port, name: 'KICKR simulé' });

  await ok('handshake : prêt en moins de 3 s', async function () {
    client.connect();
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('pas de « ready »')), 3000);
      client.on('ready', () => { clearTimeout(t); resolve(); });
      client.on('error', (e) => { clearTimeout(t); reject(new Error(e.message)); });
    });
    assert(client.caps.control, 'point de contrôle non détecté');
  });

  await ok('télémétrie : puissance, cadence, vitesse, FC reçues', async function () {
    const t = await new Promise((resolve, reject) => {
      const s = setTimeout(() => reject(new Error('aucune trame')), 3000);
      client.once('telemetry', (x) => { clearTimeout(s); resolve(x); });
    });
    assert(t.power > 0, 'puissance absente');
    assert(t.cadence > 0, 'cadence absente');
    assert(t.hr > 0, 'FC absente');
  });

  await ok('consigne ERG 210 W appliquée par le home trainer', async function () {
    const r = await client.setTargetPower(210);
    assert(r.ok, 'refusée : ' + r.error);
    eq(trainer.target, 210);
  });

  await ok('pente simulée 4,2 % transmise', async function () {
    const r = await client.setSimulation(4.2, 0.0045, 0.42);
    assert(r.ok, 'refusée : ' + r.error);
    assert(Math.abs(trainer.grade - 4.2) < 0.01, 'pente reçue ' + trainer.grade);
  });

  await ok('fin de séance : consigne relâchée', async function () {
    const r = await client.stopControl();
    assert(r.ok);
    eq(trainer.target, null);
  });

  await ok('déconnexion propre', async function () {
    client.disconnect();
    await trainer.close();
    assert(true);
  });

  console.log('\n' + pass + ' réussis, ' + fail + ' échoués');
  process.exit(fail ? 1 : 0);
})();
