/* =====================================================================
   Export .FIT (Garmin) — encodeur binaire en JavaScript pur
   ---------------------------------------------------------------------
   Aucune dépendance externe : en-tête 14 octets, définitions de messages
   (little-endian), CRC-16 Garmin, messages FileId / Event / Record / Lap /
   Session / Activity. Le fichier produit s'importe dans Strava, Garmin
   Connect, intervals.icu, etc.

   Référence des numéros de champs : FIT SDK Profile 21.xx.
   ===================================================================== */
(function () {
  'use strict';

  var F = App.fit = {};

  /* Secondes entre l'époque Unix et l'époque FIT (1989-12-31T00:00:00Z) */
  F.EPOCH = 631065600;

  /* ------------------------------------------------------------------ CRC */
  var CRC_TABLE = [
    0x0000, 0xCC01, 0xD801, 0x1400, 0xF001, 0x3C00, 0x2800, 0xE401,
    0xA001, 0x6C00, 0x7800, 0xB401, 0x5000, 0x9C01, 0x8801, 0x4400
  ];

  /* CRC-16 du protocole FIT (polynôme 0xA001, table par quartets) */
  F.crc16 = function (bytes, start) {
    var crc = start || 0;
    for (var i = 0; i < bytes.length; i++) {
      var b = bytes[i];
      var t = CRC_TABLE[crc & 0xF];
      crc = (crc >> 4) & 0x0FFF;
      crc = crc ^ t ^ CRC_TABLE[b & 0xF];
      t = CRC_TABLE[crc & 0xF];
      crc = (crc >> 4) & 0x0FFF;
      crc = crc ^ t ^ CRC_TABLE[(b >> 4) & 0xF];
    }
    return crc & 0xFFFF;
  };

  /* -------------------------------------------------------------- écriture */
  function Buf() { this.a = []; }
  Buf.prototype.u8 = function (v) { this.a.push(v & 0xFF); };
  Buf.prototype.u16 = function (v) { v = Math.round(v); this.a.push(v & 0xFF, (v >> 8) & 0xFF); };
  Buf.prototype.u32 = function (v) {
    v = Math.round(v);
    this.a.push(v & 0xFF, (v >> 8) & 0xFF, (v >> 16) & 0xFF, (v >> 24) & 0xFF);
  };
  Buf.prototype.append = function (other) { for (var i = 0; i < other.a.length; i++) this.a.push(other.a[i]); };
  Buf.prototype.length = function () { return this.a.length; };

  /* Types de base FIT */
  var T = {
    enum: { id: 0x00, inv: 0xFF },
    sint8: { id: 0x01, inv: 0x7F },
    uint8: { id: 0x02, inv: 0xFF },
    uint8z: { id: 0x0A, inv: 0 },
    sint16: { id: 0x83, inv: 0x7FFF },
    uint16: { id: 0x84, inv: 0xFFFF },
    uint16z: { id: 0x8B, inv: 0 },
    sint32: { id: 0x85, inv: 0x7FFFFFFF },
    uint32: { id: 0x86, inv: 0xFFFFFFFF },
    uint32z: { id: 0x8C, inv: 0 },
    string: { id: 0x07, inv: 0 }
  };

  function writeValue(b, type, size, v) {
    var spec = T[type] || T.uint8;
    var inv = v === null || v === undefined || (typeof v === 'number' && !isFinite(v));
    if (type === 'string') {
      var bytes = [];
      if (!inv) {
        var s = String(v);
        for (var i = 0; i < s.length && bytes.length < size - 1; i++) {
          var c = s.charCodeAt(i);
          if (c < 0x80) bytes.push(c);
          else if (c < 0x800) { bytes.push(0xC0 | (c >> 6), 0x80 | (c & 0x3F)); }
          else { bytes.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 0x3F), 0x80 | (c & 0x3F)); }
        }
      }
      for (var k = 0; k < size; k++) b.u8(bytes[k] || 0);
      return;
    }
    var n = inv ? spec.inv : v;
    switch (type) {
      case 'uint16':
      case 'uint16z': b.u16(Math.max(0, Math.min(0xFFFF, n))); break;
      case 'sint16': b.u16((n < 0 ? n + 0x10000 : n) & 0xFFFF); break;
      case 'uint32':
      case 'uint32z': b.u32(Math.max(0, n)); break;
      case 'sint32':
        n = Math.round(n);
        if (n < 0) n += 4294967296;
        b.u32(n);
        break;
      default: b.u8(Math.max(0, Math.min(0xFF, Math.round(n))));
    }
  }

  /* ---------------------------------------------------------- conversion */
  function semi(deg) { return Math.round(deg * (2147483648 / 180)); }
  F.semicircles = semi;

  function fitTs(unix) { return Math.round(unix - F.EPOCH); }
  F.fitTs = fitTs;

  function slug(s) {
    s = String(s || 'sortie').toLowerCase();
    if (s.normalize) s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    s = s.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    return s || 'sortie';
  }

  F.filename = function (ride) {
    var v = (ride && ride.start) || Date.now();
    if (v < 1e12) v = v * 1000;           /* accepte unix (s) ou millisecondes */
    var d = new Date(v);
    function p(n) { return (n < 10 ? '0' : '') + n; }
    var stamp = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes());
    return 'GPX-Trainer_' + stamp + '_' + slug(ride && ride.title) + '.fit';
  };

  /* --------------------------------------------------------- statistiques */
  /* NP = moyenne glissante 30 s, puis racine 4e de la moyenne des puissances^4 */
  function normalizedPower(powers) {
    if (!powers.length) return null;
    if (powers.length < 30) {
      var s = 0;
      for (var i = 0; i < powers.length; i++) s += powers[i];
      return s / powers.length;
    }
    var sum = 0, win = 0, count = 0;
    for (var j = 0; j < powers.length; j++) {
      win += powers[j];
      if (j >= 30) win -= powers[j - 30];
      if (j >= 29) { var avg = win / 30; sum += avg * avg * avg * avg; count++; }
    }
    return count ? Math.pow(sum / count, 0.25) : null;
  }

  /* ---------------------------------------------------------------- encode */
  /**
   * opts = {
   *   start: unix s, title, ftp,
   *   records: [{ t, lat, lon, ele, hr, cad, dist, speed, power, grade }],
   *   summary: { duration_s, distance_m, avg_power, max_power, avg_cadence, max_cadence,
   *              avg_hr, max_hr, avg_speed, max_speed, elev_gain, elev_loss, calories, tss, if, np },
   *   laps: [{ start, end, dist, ... }] (facultatif)
   * }
   */
  /* Normalise un échantillon : accepte la forme courte stockée dans `rides.samples`
     (p, cad, hr, spd, d, gr) comme la forme longue du SDK (power, cadence, distance…) */
  function norm(r) {
    if (!r) return null;
    function num(v) { return v == null || v === '' || isNaN(+v) ? null : +v; }
    return {
      t: +r.t,
      lat: num(r.lat), lon: num(r.lon), ele: num(r.ele), hr: num(r.hr),
      cad: num(r.cad != null ? r.cad : r.cadence),
      dist: num(r.dist != null ? r.dist : r.d),
      speed: num(r.speed != null ? r.speed : r.spd),
      power: num(r.power != null ? r.power : r.p),
      grade: num(r.grade != null ? r.grade : r.gr)
    };
  }
  F.norm = norm;

  F.encode = function (opts) {
    var records = (opts.records || []).map(norm).filter(Boolean)
      .sort(function (a, b) { return a.t - b.t; });
    var start = opts.start || (records.length ? records[0].t : Math.floor(Date.now() / 1000));
    var sum = opts.summary || {};
    var end = records.length ? records[records.length - 1].t : start + (sum.duration_s || 0);

    var hasGps = records.some(function (r) { return r.lat != null && r.lon != null; });
    var hasEle = records.some(function (r) { return r.ele != null; });
    var hasHr = records.some(function (r) { return r.hr != null; });
    var hasCad = records.some(function (r) { return r.cad != null; });
    var hasPower = records.some(function (r) { return r.power != null; });
    var hasGrade = records.some(function (r) { return r.grade != null; });

    var dur = sum.duration_s != null ? sum.duration_s : Math.max(0, end - start);
    var dist = sum.distance_m != null ? sum.distance_m : (records.length ? records[records.length - 1].dist : 0) || 0;

    /* puissance : NP / IF / TSS calculés sur les échantillons si possible */
    var powers = records.map(function (r) { return r.power; }).filter(function (v) { return v != null && v > 0; });
    var np = sum.np != null ? sum.np : (powers.length ? normalizedPower(powers) : null);
    var ftp = opts.ftp || null;
    var iff = sum.if != null ? sum.if : (np && ftp ? np / ftp : null);
    var tss = sum.tss != null ? sum.tss : (np && ftp && dur ? (dur * np * iff) / (ftp * 3600) * 100 : null);

    /* calories : estimation à partir du travail mécanique (kJ ≈ kcal) */
    var calories = sum.calories;
    if (calories == null && powers.length) {
      var work = 0;
      for (var pw = 0; pw < powers.length; pw++) work += powers[pw];
      calories = Math.round(work / 1000);
    }

    var data = new Buf();
    var fieldsByLocal = {};

    function define(local, global, fields) {
      var b = new Buf();
      b.u8(0x40 | local);
      b.u8(0);
      b.u8(0);              /* architecture 0 = little-endian */
      b.u16(global);
      b.u8(fields.length);
      for (var i = 0; i < fields.length; i++) {
        b.u8(fields[i].num);
        b.u8(fields[i].size);
        b.u8(T[fields[i].type].id);
      }
      data.append(b);
      fieldsByLocal[local] = fields;
    }

    function write(local, values) {
      var fields = fieldsByLocal[local];
      var b = new Buf();
      b.u8(local & 0x0F);
      for (var i = 0; i < fields.length; i++) {
        var f = fields[i];
        writeValue(b, f.type, f.size, values[i] === undefined ? null : values[i]);
      }
      data.append(b);
    }

    /* --- file_id --- */
    define(0, 0, [
      { num: 0, size: 1, type: 'enum' },
      { num: 1, size: 2, type: 'uint16' },
      { num: 2, size: 2, type: 'uint16' },
      { num: 3, size: 4, type: 'uint32z' },
      { num: 4, size: 4, type: 'uint32' },
      { num: 8, size: 16, type: 'string' }
    ]);
    write(0, [4 /* activity */, 255 /* development */, 1, 0x1A2B3C4D, fitTs(start), 'GPX Trainer']);

    /* --- device_info (créateur) --- */
    define(1, 23, [
      { num: 253, size: 4, type: 'uint32' },
      { num: 0, size: 1, type: 'uint8' },
      { num: 2, size: 2, type: 'uint16' },
      { num: 4, size: 2, type: 'uint16' },
      { num: 5, size: 2, type: 'uint16' },
      { num: 27, size: 16, type: 'string' }
    ]);
    write(1, [fitTs(start), 0 /* creator */, 255, 1, 100, 'GPX Trainer 1.0']);

    /* --- event : début d'activité --- */
    define(2, 21, [
      { num: 253, size: 4, type: 'uint32' },
      { num: 0, size: 1, type: 'enum' },
      { num: 1, size: 1, type: 'enum' },
      { num: 4, size: 1, type: 'uint8' }
    ]);
    write(2, [fitTs(start), 0 /* timer */, 0 /* start */, 0]);
    write(2, [fitTs(start), 26 /* activity */, 0 /* start */, 0]);

    /* --- record --- */
    var recFields = [{ num: 253, size: 4, type: 'uint32' }];
    if (hasGps) recFields.push({ num: 0, size: 4, type: 'sint32' }, { num: 1, size: 4, type: 'sint32' });
    if (hasEle) recFields.push({ num: 2, size: 2, type: 'uint16' });
    if (hasHr) recFields.push({ num: 3, size: 1, type: 'uint8' });
    if (hasCad) recFields.push({ num: 4, size: 1, type: 'uint8' });
    recFields.push({ num: 5, size: 4, type: 'uint32' }, { num: 6, size: 2, type: 'uint16' });
    if (hasPower) recFields.push({ num: 7, size: 2, type: 'uint16' });
    if (hasGrade) recFields.push({ num: 9, size: 2, type: 'sint16' });
    define(3, 20, recFields);

    var lastTs = -1;
    for (var i = 0; i < records.length; i++) {
      var r = records[i];
      var ts = fitTs(r.t);
      if (ts <= lastTs) ts = lastTs + 1;
      lastTs = ts;
      var vals = [ts];
      if (hasGps) vals.push(r.lat != null ? semi(r.lat) : null, r.lon != null ? semi(r.lon) : null);
      if (hasEle) vals.push(r.ele != null ? Math.round((r.ele + 500) * 5) : null);
      if (hasHr) vals.push(r.hr != null ? Math.round(r.hr) : null);
      if (hasCad) vals.push(r.cad != null ? Math.round(r.cad) : null);
      vals.push(r.dist != null ? Math.round(r.dist * 100) : null);
      vals.push(r.speed != null ? Math.max(0, Math.round(r.speed * 1000)) : null);
      if (hasPower) vals.push(r.power != null ? Math.max(0, Math.round(r.power)) : null);
      if (hasGrade) vals.push(r.grade != null ? Math.round(r.grade * 100) : null);
      write(3, vals);
    }

    /* --- lap --- */
    var lapFields = [
      { num: 253, size: 4, type: 'uint32' },
      { num: 0, size: 1, type: 'enum' },
      { num: 1, size: 1, type: 'enum' },
      { num: 2, size: 4, type: 'uint32' },
      { num: 7, size: 4, type: 'uint32' },
      { num: 8, size: 4, type: 'uint32' },
      { num: 9, size: 4, type: 'uint32' }
    ];
    if (hasGps) {
      lapFields.push(
        { num: 3, size: 4, type: 'sint32' }, { num: 4, size: 4, type: 'sint32' },
        { num: 5, size: 4, type: 'sint32' }, { num: 6, size: 4, type: 'sint32' }
      );
    }
    lapFields.push(
      { num: 11, size: 2, type: 'uint16' },
      { num: 13, size: 2, type: 'uint16' },
      { num: 14, size: 2, type: 'uint16' }
    );
    if (hasHr) lapFields.push({ num: 15, size: 1, type: 'uint8' }, { num: 16, size: 1, type: 'uint8' });
    if (hasCad) lapFields.push({ num: 17, size: 1, type: 'uint8' }, { num: 18, size: 1, type: 'uint8' });
    if (hasPower) lapFields.push({ num: 19, size: 2, type: 'uint16' }, { num: 20, size: 2, type: 'uint16' });
    lapFields.push(
      { num: 21, size: 2, type: 'uint16' },
      { num: 22, size: 2, type: 'uint16' },
      { num: 23, size: 1, type: 'enum' },
      { num: 24, size: 1, type: 'enum' },
      { num: 25, size: 1, type: 'enum' },
      { num: 39, size: 1, type: 'enum' }
    );
    if (hasEle) lapFields.push({ num: 42, size: 2, type: 'uint16' }, { num: 43, size: 2, type: 'uint16' });
    define(4, 19, lapFields);

    var firstRec = records[0] || {};
    var lastRec = records[records.length - 1] || {};
    var elevs = records.map(function (r) { return r.ele; }).filter(function (v) { return v != null; });
    var avgAlt = elevs.length ? elevs.reduce(function (a, b) { return a + b; }, 0) / elevs.length : null;

    var lapVals = [fitTs(end), 9 /* lap */, 1 /* stop */, fitTs(start),
      Math.round(dur * 1000), Math.round(dur * 1000), Math.round(dist * 100)];
    if (hasGps) {
      lapVals.push(
        firstRec.lat != null ? semi(firstRec.lat) : null, firstRec.lon != null ? semi(firstRec.lon) : null,
        lastRec.lat != null ? semi(lastRec.lat) : null, lastRec.lon != null ? semi(lastRec.lon) : null
      );
    }
    lapVals.push(
      calories != null ? Math.round(calories) : null,
      sum.avg_speed != null ? Math.round(sum.avg_speed * 1000) : null,
      sum.max_speed != null ? Math.round(sum.max_speed * 1000) : null
    );
    if (hasHr) lapVals.push(sum.avg_hr != null ? Math.round(sum.avg_hr) : null, sum.max_hr != null ? Math.round(sum.max_hr) : null);
    if (hasCad) lapVals.push(sum.avg_cadence != null ? Math.round(sum.avg_cadence) : null, sum.max_cadence != null ? Math.round(sum.max_cadence) : null);
    if (hasPower) lapVals.push(sum.avg_power != null ? Math.round(sum.avg_power) : null, sum.max_power != null ? Math.round(sum.max_power) : null);
    lapVals.push(
      sum.elev_gain != null ? Math.round(sum.elev_gain) : null,
      sum.elev_loss != null ? Math.round(sum.elev_loss) : null,
      0 /* active */, 7 /* session_end */, 2 /* cycling */, 6 /* indoor_cycling */
    );
    if (hasEle) lapVals.push(avgAlt != null ? Math.round((avgAlt + 500) * 5) : null, elevs.length ? Math.round((Math.max.apply(null, elevs) + 500) * 5) : null);
    write(4, lapVals);

    /* --- session --- */
    var sesFields = [
      { num: 253, size: 4, type: 'uint32' },
      { num: 0, size: 1, type: 'enum' },
      { num: 1, size: 1, type: 'enum' },
      { num: 2, size: 4, type: 'uint32' },
      { num: 5, size: 1, type: 'enum' },
      { num: 6, size: 1, type: 'enum' },
      { num: 7, size: 4, type: 'uint32' },
      { num: 8, size: 4, type: 'uint32' },
      { num: 9, size: 4, type: 'uint32' },
      { num: 11, size: 2, type: 'uint16' },
      { num: 14, size: 2, type: 'uint16' },
      { num: 15, size: 2, type: 'uint16' }
    ];
    if (hasHr) sesFields.push({ num: 16, size: 1, type: 'uint8' }, { num: 17, size: 1, type: 'uint8' });
    if (hasCad) sesFields.push({ num: 18, size: 1, type: 'uint8' }, { num: 19, size: 1, type: 'uint8' });
    if (hasPower) sesFields.push({ num: 20, size: 2, type: 'uint16' }, { num: 21, size: 2, type: 'uint16' });
    sesFields.push(
      { num: 22, size: 2, type: 'uint16' },
      { num: 23, size: 2, type: 'uint16' },
      { num: 25, size: 2, type: 'uint16' },
      { num: 26, size: 2, type: 'uint16' },
      { num: 28, size: 1, type: 'enum' }
    );
    if (hasGps) {
      sesFields.push(
        { num: 38, size: 4, type: 'sint32' }, { num: 39, size: 4, type: 'sint32' },
        { num: 3, size: 4, type: 'sint32' }, { num: 4, size: 4, type: 'sint32' }
      );
    }
    if (np != null) sesFields.push({ num: 34, size: 2, type: 'uint16' });
    if (tss != null) sesFields.push({ num: 35, size: 2, type: 'uint16' });
    if (iff != null) sesFields.push({ num: 36, size: 2, type: 'uint16' });
    if (ftp != null) sesFields.push({ num: 45, size: 2, type: 'uint16' });
    if (hasEle) sesFields.push({ num: 49, size: 2, type: 'uint16' }, { num: 50, size: 2, type: 'uint16' });
    define(5, 18, sesFields);

    var sesVals = [fitTs(end), 8 /* session */, 1 /* stop */, fitTs(start), 2 /* cycling */, 6 /* indoor */,
      Math.round(dur * 1000), Math.round(dur * 1000), Math.round(dist * 100),
      calories != null ? Math.round(calories) : null,
      sum.avg_speed != null ? Math.round(sum.avg_speed * 1000) : null,
      sum.max_speed != null ? Math.round(sum.max_speed * 1000) : null];
    if (hasHr) sesVals.push(sum.avg_hr != null ? Math.round(sum.avg_hr) : null, sum.max_hr != null ? Math.round(sum.max_hr) : null);
    if (hasCad) sesVals.push(sum.avg_cadence != null ? Math.round(sum.avg_cadence) : null, sum.max_cadence != null ? Math.round(sum.max_cadence) : null);
    if (hasPower) sesVals.push(sum.avg_power != null ? Math.round(sum.avg_power) : null, sum.max_power != null ? Math.round(sum.max_power) : null);
    sesVals.push(
      sum.elev_gain != null ? Math.round(sum.elev_gain) : null,
      sum.elev_loss != null ? Math.round(sum.elev_loss) : null,
      0,            /* first_lap_index */
      1,            /* num_laps */
      0             /* trigger : activity_end */
    );
    if (hasGps) {
      sesVals.push(
        lastRec.lat != null ? semi(lastRec.lat) : null, lastRec.lon != null ? semi(lastRec.lon) : null,
        firstRec.lat != null ? semi(firstRec.lat) : null, firstRec.lon != null ? semi(firstRec.lon) : null
      );
    }
    if (np != null) sesVals.push(Math.round(np));
    if (tss != null) sesVals.push(Math.round(tss * 10));
    if (iff != null) sesVals.push(Math.round(iff * 1000));
    if (ftp != null) sesVals.push(Math.round(ftp));
    if (hasEle) sesVals.push(avgAlt != null ? Math.round((avgAlt + 500) * 5) : null, elevs.length ? Math.round((Math.max.apply(null, elevs) + 500) * 5) : null);
    write(5, sesVals);

    /* --- activity --- */
    define(6, 34, [
      { num: 253, size: 4, type: 'uint32' },
      { num: 0, size: 4, type: 'uint32' },
      { num: 1, size: 2, type: 'uint16' },
      { num: 2, size: 1, type: 'enum' },
      { num: 3, size: 1, type: 'enum' },
      { num: 4, size: 1, type: 'enum' },
      { num: 5, size: 4, type: 'uint32' }
    ]);
    write(6, [fitTs(end), Math.round(dur * 1000), 1, 0 /* manual */, 26 /* activity */, 1 /* stop */, fitTs(end)]);

    /* --- assemble --- */
    var header = new Buf();
    header.u8(14);            /* taille de l'en-tête */
    header.u8(0x10);          /* protocole 1.0 */
    header.u16(2122);         /* profil 21.22 */
    header.u32(data.length());
    header.u8(0x2E); header.u8(0x46); header.u8(0x49); header.u8(0x54); /* ".FIT" */
    /* CRC d'en-tête, calculé sur les 12 premiers octets */
    header.u16(F.crc16(header.a, 0));

    var out = new Uint8Array(header.length() + data.length() + 2);
    out.set(header.a, 0);
    out.set(data.a, header.length());
    var crc = F.crc16(out.subarray(0, header.length() + data.length()), 0);
    out[out.length - 2] = crc & 0xFF;
    out[out.length - 1] = (crc >> 8) & 0xFF;
    return out;
  };

  /* ------------------------------------------------------------ téléchargement */
  F.download = function (bytes, filename) {
    try {
      var blob = new Blob([bytes], { type: 'application/vnd.ant.fit' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename || 'sortie.fit';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(url); if (a.parentNode) a.parentNode.removeChild(a); }, 2000);
      return true;
    } catch (e) {
      console.error('[fit] téléchargement', e);
      App.ui.toast('Téléchargement impossible dans ce navigateur', 'danger', 4200);
      return false;
    }
  };

  /* Résumé à partir d'échantillons (utilisé quand la sortie est en mémoire) */
  F.summaryFromSamples = function (samples, extra) {
    extra = extra || {};
    var p = [], cad = [], hr = [], sp = [];
    var gain = 0, loss = 0, prevEle = null;
    samples.forEach(function (s) {
      if (s.p != null) p.push(s.p);
      if (s.cad != null) cad.push(s.cad);
      if (s.hr != null) hr.push(s.hr);
      if (s.spd != null) sp.push(s.spd);
      if (s.ele != null) {
        if (prevEle != null) { var d = s.ele - prevEle; if (d > 0) gain += d; else loss -= d; }
        prevEle = s.ele;
      }
    });
    function avg(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null; }
    function max(a) { return a.length ? Math.max.apply(null, a) : null; }
    var last = samples[samples.length - 1] || {};
    var first = samples[0] || {};
    return {
      duration_s: extra.duration_s != null ? extra.duration_s : Math.max(0, (last.t || 0) - (first.t || 0)),
      distance_m: extra.distance_m != null ? extra.distance_m : (last.d || 0),
      avg_power: avg(p), max_power: max(p),
      avg_cadence: avg(cad), max_cadence: max(cad),
      avg_hr: avg(hr), max_hr: max(hr),
      avg_speed: avg(sp), max_speed: max(sp),
      elev_gain: extra.elev_gain != null ? extra.elev_gain : gain,
      elev_loss: extra.elev_loss != null ? extra.elev_loss : loss
    };
  };

  /* Construction d'un fichier depuis une ligne `rides` (samples JSON) */
  F.fromRide = function (row, ftp) {
    var samples = [];
    try { samples = row && row.samples ? JSON.parse(row.samples) : []; } catch (e) { samples = []; }
    var start = row && row.started_at ? Math.round(new Date(row.started_at).getTime() / 1000) : Math.floor(Date.now() / 1000);
    if (samples.length && samples[0].t) start = samples[0].t;
    var summary = {
      duration_s: row.duration_s,
      distance_m: row.distance_m,
      avg_power: row.avg_power,
      max_power: row.max_power,
      avg_cadence: row.avg_cadence,
      avg_speed: row.avg_speed,
      elev_gain: row.elev_gain
    };
    if (samples.length) {
      var s2 = F.summaryFromSamples(samples, summary);
      s2.duration_s = row.duration_s || s2.duration_s;
      s2.distance_m = row.distance_m || s2.distance_m;
      s2.avg_power = row.avg_power != null ? row.avg_power : s2.avg_power;
      s2.max_power = row.max_power != null ? row.max_power : s2.max_power;
      s2.avg_cadence = row.avg_cadence != null ? row.avg_cadence : s2.avg_cadence;
      s2.avg_speed = row.avg_speed != null ? row.avg_speed : s2.avg_speed;
      summary = s2;
    }
    return F.encode({
      start: start,
      title: row.title,
      ftp: ftp,
      records: samples,
      summary: summary
    });
  };
})();
