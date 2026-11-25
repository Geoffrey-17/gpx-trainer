/* =====================================================================
   FE-C sur BLE (ANT+ Fitness Equipment Control encapsulé en GATT)
   ---------------------------------------------------------------------
   Utilisé en repli quand un home trainer n'expose pas FTMS : Tacx NEO /
   Flux, et les appareils qui diffusent le service Tacx
   6e40fec1-b5a3-f393-e0a9-e50e24dcca9e.

   Trame écrite  : A4 | 09 | 4F | 05 | page | data[1..7] | checksum
   Trame reçue   : A4 | len | 4F | canal | page | données… | checksum
   checksum      = somme des octets 1..n-2, modulo 256
   ===================================================================== */
(function () {
  'use strict';

  var FC = App.fec = {};

  FC.SERVICE = '6e40fec1-b5a3-f393-e0a9-e50e24dcca9e';
  FC.RX = '6e40fec3-b5a3-f393-e0a9-e50e24dcca9e'; /* écriture vers le home trainer */
  FC.TX = '6e40fec2-b5a3-f393-e0a9-e50e24dcca9e'; /* notifications du home trainer */

  var PAGE = FC.PAGE = {
    BASIC_RESISTANCE: 48,
    TARGET_POWER: 49,
    WIND_RESISTANCE: 50,
    TRACK_RESISTANCE: 51,
    USER_CONFIG: 55,
    REQUEST_DATA: 70,
    COMMAND_STATUS: 71,
    GENERAL_FE: 16,
    SPECIFIC_TRAINER: 25
  };

  function checksum(bytes) {
    var s = 0;
    for (var i = 1; i < bytes.length; i++) s += bytes[i];
    return s & 0xFF;
  }
  FC.checksum = checksum;

  /* Construit une trame de commande à partir de la page et de ses 8 octets de données */
  function frame(page, data) {
    var out = [0xA4, 0x09, 0x4F, 0x05, page & 0xFF];
    for (var i = 0; i < 7; i++) out.push(data && data[i] != null ? data[i] & 0xFF : 0xFF);
    out.push(checksum(out));
    return new Uint8Array(out);
  }
  FC.frame = frame;

  function pair16(v) {
    v = Math.max(0, Math.min(0xFFFF, Math.round(v)));
    return [v & 0xFF, (v >> 8) & 0xFF];
  }

  /* Page 49 — puissance cible (ERG), résolution 0,25 W */
  FC.targetPower = function (watts) {
    var raw = Math.max(0, Math.min(4000, watts)) / 0.25;
    var p = pair16(raw);
    return frame(PAGE.TARGET_POWER, [0xFF, 0xFF, 0xFF, 0xFF, 0xFF, p[0], p[1]]);
  };

  /* Page 48 — résistance de base (0 à 200 N) */
  FC.basicResistance = function (newtons) {
    var v = Math.max(0, Math.min(200, newtons)) * 1.0;
    return frame(PAGE.BASIC_RESISTANCE, [0xFF, 0xFF, 0xFF, 0xFF, 0xFF, Math.round(v), 0xFF]);
  };

  /* Page 51 — résistance de piste : pente en % et coefficient de roulement */
  FC.trackResistance = function (grade, crr) {
    var g = pair16((Math.max(-200, Math.min(200, grade)) + 200) / 0.01);
    var c = Math.max(0, Math.min(0.0127, crr == null ? 0.004 : crr)) / 0.00005;
    return frame(PAGE.TRACK_RESISTANCE, [0xFF, 0xFF, 0xFF, 0xFF, g[0], g[1], Math.round(c)]);
  };

  /* Page 50 — vent (coefficient, vitesse en km/h, drafting) */
  FC.windResistance = function (coeff, windKmh, drafting) {
    return frame(PAGE.WIND_RESISTANCE, [
      0xFF, 0xFF, 0xFF, 0xFF,
      Math.round(Math.max(0, Math.min(1.86, coeff)) / 0.01),
      Math.max(0, Math.min(254, Math.round((windKmh || 0) + 127))),
      Math.round(Math.max(0, Math.min(1, drafting == null ? 1 : drafting)) / 0.01)
    ]);
  };

  /* Page 55 — configuration utilisateur (poids, poids vélo, circonférence, braquet) */
  FC.userConfig = function (riderKg, bikeKg, wheelM, gearRatio) {
    var w = pair16(riderKg / 0.01);
    var bike = Math.round(Math.max(0, bikeKg) / 0.05);
    var wheel = Math.round(wheelM / 0.01);
    var gear = Math.round(Math.max(0.03, Math.min(7.65, gearRatio)) / 0.03);
    return frame(PAGE.USER_CONFIG, [
      w[0], w[1],
      0xFF,
      wheel,
      ((bike & 0x0F) << 4) | ((bike >> 4) & 0x0F),
      gear,
      (bike >> 8) & 0xFF
    ]);
  };

  /* Page 70 — demande d'une page de données précise */
  FC.requestPage = function (page, raw) {
    return frame(PAGE.REQUEST_DATA, [0xFF, 0xFF, 0xFF, 0xFF, 0x80, page & 0xFF, raw ? 0x01 : 0x00]);
  };

  /* ------------------------------------------------------------ décodage */
  /**
   * Décode une notification FE-C. Tolère une trame tronquée ou un préfixe
   * parasite (recherche du 0xA4 et vérification du checksum).
   * Retourne null si la trame n'est pas exploitable.
   */
  FC.parse = function (bytes) {
    if (!bytes || bytes.length < 6) return null;
    var start = -1;
    for (var i = 0; i < bytes.length; i++) {
      if (bytes[i] !== 0xA4) continue;
      var len = bytes[i + 1];
      if (!len || len < 3) continue;
      if (bytes[i + 2] !== 0x4F) continue;
      if (i + len + 4 > bytes.length) continue;
      var chk = 0;
      for (var j = i + 1; j <= i + len + 2; j++) chk += bytes[j];
      if ((chk & 0xFF) === bytes[i + len + 3]) { start = i; break; }
    }
    if (start < 0) return null;

    var dataLen = bytes[start + 1] - 1; /* octets utiles, page comprise */
    var payload = [];
    for (var k = start + 4; k < start + 4 + dataLen; k++) payload.push(bytes[k]);
    var page = payload[0];

    if (page === PAGE.GENERAL_FE) {
      var speedRaw = payload[4] | (payload[5] << 8);
      var hr = payload[6];
      return {
        page: page,
        equipmentType: payload[1],
        elapsed: payload[2] * 0.25,
        distance: payload[3],
        speed: speedRaw === 0xFFFF ? null : speedRaw / 1000,
        hr: hr === 0xFF ? null : hr,
        state: (payload[7] >> 4) & 0x07,
        lapToggle: !!(payload[7] & 0x80)
      };
    }

    if (page === PAGE.SPECIFIC_TRAINER) {
      var cad = payload[2];
      var power = payload[5] + ((payload[6] & 0x0F) << 8);
      return {
        page: page,
        eventCount: payload[1],
        cadence: cad === 0xFF ? null : cad,
        accPower: payload[3] | (payload[4] << 8),
        power: power === 0xFFF ? null : power,
        status: (payload[6] >> 4) & 0x0F,
        state: (payload[7] >> 4) & 0x07,
        lapToggle: !!(payload[7] & 0x80)
      };
    }

    if (page === PAGE.COMMAND_STATUS) {
      return {
        page: page,
        lastCommand: payload[1],
        status: payload[3],
        ok: payload[3] === 0
      };
    }

    return { page: page };
  };
})();
