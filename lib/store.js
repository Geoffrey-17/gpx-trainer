'use strict';
/**
 * Stockage local de l'appli de bureau : mêmes « requêtes nommées » que la
 * version hébergée, mais persistées dans un fichier JSON.
 * Les données vivent dans le dossier « Profil » : une mise à jour de
 * l'application remplace le programme, jamais ce dossier.
 * Aucune dépendance, aucune base à installer.
 */
const fs = require('fs');
const path = require('path');

const DEFAULTS = function () {
  return {
    seq: { routes: 0, workouts: 0, rides: 0 },
    routes: [],
    workouts: [],
    rides: [],
    settings: { id: 1, ftp: 250, weight: 75, rider_name: '', hr_max: 190, sound: true, age: null }
  };
};

function num(v, d) {
  if (v === null || v === undefined || v === '') return d === undefined ? null : d;
  const n = Number(v);
  return isFinite(n) ? n : (d === undefined ? null : d);
}

class Store {
  constructor(dir, opts) {
    this.dir = dir;
    this.file = path.join(dir, 'db.json');
    this.data = DEFAULTS();
    this._migrate(opts && opts.legacy);
    this._load();
  }

  /* Reprise des données d'une version antérieure (dossier « data ») :
     copiées une seule fois, l'ancien fichier reste intact. */
  _migrate(legacyDir) {
    if (!legacyDir) return;
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      const oldFile = path.join(legacyDir, 'db.json');
      if (!fs.existsSync(this.file) && fs.existsSync(oldFile)) {
        fs.copyFileSync(oldFile, this.file);
        console.log('[store] données reprises depuis', oldFile, '→', this.file);
      }
    } catch (e) {
      console.error('[store] reprise impossible :', e.message);
    }
  }

  _load() {
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      if (fs.existsSync(this.file)) {
        const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
        this.data = Object.assign(DEFAULTS(), raw);
      } else {
        this._save();
      }
    } catch (e) {
      console.error('[store] lecture impossible, base neuve :', e.message);
    }
  }

  _save() {
    try {
      const tmp = this.file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 1));
      fs.renameSync(tmp, this.file);
    } catch (e) {
      console.error('[store] écriture impossible :', e.message);
    }
  }

  _next(kind) {
    this.data.seq[kind] = (this.data.seq[kind] || 0) + 1;
    return this.data.seq[kind];
  }

  query(name, p) {
    p = p || {};
    const d = this.data;
    const rows = (arr) => ({ rows: arr, row_count: arr.length });

    switch (name) {
      /* ------------------------------- traces */
      case 'load_routes':
        return rows(d.routes.slice().sort((a, b) => b.id - a.id));
      case 'get_route': {
        const r = d.routes.find((x) => x.id === Number(p.id));
        return rows(r ? [r] : []);
      }
      case 'insert_route': {
        const r = {
          id: this._next('routes'),
          name: p.name || 'Trace',
          source_file: p.source_file || null,
          distance_m: num(p.distance_m, 0),
          elev_gain: num(p.elev_gain, 0),
          elev_loss: num(p.elev_loss, 0),
          min_ele: num(p.min_ele),
          max_ele: num(p.max_ele),
          has_elevation: !!p.has_elevation,
          point_count: num(p.point_count, 0),
          track: p.track || '[]',
          profile: p.profile || null,
          created_at: new Date().toISOString()
        };
        d.routes.push(r);
        this._save();
        return rows([{ id: r.id }]);
      }
      case 'delete_route': {
        d.routes = d.routes.filter((x) => x.id !== Number(p.id));
        this._save();
        return rows([]);
      }

      /* ------------------------------- séances */
      case 'load_workouts':
        return rows(d.workouts.slice().sort((a, b) => b.id - a.id));
      case 'get_workout': {
        const w = d.workouts.find((x) => x.id === Number(p.id));
        return rows(w ? [w] : []);
      }
      case 'insert_workout': {
        const w = {
          id: this._next('workouts'),
          name: p.name || 'Séance',
          description: p.description || null,
          source: p.source || 'manual',
          blocks: p.blocks || '[]',
          ftp: num(p.ftp),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        };
        d.workouts.push(w);
        this._save();
        return rows([{ id: w.id }]);
      }
      case 'update_workout': {
        const w = d.workouts.find((x) => x.id === Number(p.id));
        if (w) {
          if (p.name != null) w.name = p.name;
          if (p.description != null) w.description = p.description;
          if (p.blocks != null) w.blocks = p.blocks;
          w.updated_at = new Date().toISOString();
          this._save();
        }
        return rows(w ? [{ id: w.id }] : []);
      }
      case 'delete_workout': {
        d.workouts = d.workouts.filter((x) => x.id !== Number(p.id));
        this._save();
        return rows([]);
      }

      /* ------------------------------- sorties */
      case 'load_rides':
        return rows(d.rides.slice().sort((a, b) => new Date(b.started_at) - new Date(a.started_at)).slice(0, 200));
      case 'get_ride': {
        const r = d.rides.find((x) => x.id === Number(p.id));
        return rows(r ? [r] : []);
      }
      case 'insert_ride': {
        const r = {
          id: this._next('rides'),
          kind: p.kind || 'gpx',
          title: p.title || null,
          route_id: p.route_id == null ? null : num(p.route_id),
          workout_id: p.workout_id == null ? null : num(p.workout_id),
          duration_s: num(p.duration_s, 0),
          distance_m: num(p.distance_m, 0),
          avg_power: num(p.avg_power),
          max_power: num(p.max_power),
          avg_cadence: num(p.avg_cadence),
          avg_speed: num(p.avg_speed),
          elev_gain: num(p.elev_gain),
          avg_hr: p.avg_hr == null ? null : Math.round(num(p.avg_hr)),
          max_hr: p.max_hr == null ? null : Math.round(num(p.max_hr)),
          started_at: p.started_at ? new Date(p.started_at).toISOString() : new Date().toISOString(),
          samples: p.samples || null
        };
        d.rides.push(r);
        this._save();
        return rows([{ id: r.id }]);
      }
      case 'delete_ride': {
        d.rides = d.rides.filter((x) => x.id !== Number(p.id));
        this._save();
        return rows([]);
      }

      /* ------------------------------- réglages & stats */
      case 'load_settings':
        return rows([d.settings]);
      case 'save_settings': {
        d.settings = {
          id: 1,
          ftp: num(p.ftp, 250),
          weight: num(p.weight, 75),
          rider_name: p.rider_name || '',
          hr_max: num(p.hr_max, 190),
          sound: p.sound !== false,
          age: p.age == null || p.age === '' ? null : num(p.age, null),
          updated_at: new Date().toISOString()
        };
        this._save();
        return rows([d.settings]);
      }
      case 'dashboard_stats': {
        const withPower = d.rides.filter((r) => r.avg_power > 0);
        const sum = (k) => d.rides.reduce((a, r) => a + (Number(r[k]) || 0), 0);
        return rows([{
          ride_count: d.rides.length,
          distance_m: sum('distance_m'),
          duration_s: sum('duration_s'),
          elev_gain: sum('elev_gain'),
          route_count: d.routes.length,
          workout_count: d.workouts.length,
          avg_power: withPower.length ? withPower.reduce((a, r) => a + r.avg_power, 0) / withPower.length : 0
        }]);
      }
      default:
        throw new Error('requête locale inconnue : ' + name);
    }
  }
}

module.exports = { Store };
