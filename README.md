# GPX Trainer — cyclisme indoor

Application de bureau **hors ligne** pour s'entraîner sur home trainer avec ses propres traces GPX et ses séances par blocs. Elle lit la puissance, la cadence, la vitesse et la fréquence cardiaque, pilote la résistance (pente ou ERG) et enregistre chaque sortie.

**Version 0.90** — première version publique.

> Vos données restent sur votre ordinateur : aucun compte, aucun serveur, aucun envoi vers le cloud.

---

## Sommaire

- [Fonctionnalités](#fonctionnalités)
- [Démarrage rapide](#démarrage-rapide)
- [Vos dossiers](#vos-dossiers)
- [Matériel compatible](#matériel-compatible)
- [Mises à jour et sauvegarde](#mises-à-jour-et-sauvegarde)
- [Développement](#développement)
- [Structure du projet](#structure-du-projet)
- [Feuille de route](#feuille-de-route)

---

## Fonctionnalités

### Rouler sur une trace GPX
- Import par glisser-déposer, dossier `GPX/` ou trace de démonstration fournie.
- Carte avec position virtuelle, profil altimétrique et pente réelle.
- Vitesse calculée à partir de la puissance, du poids et de la pente (cycliste + 7 kg de vélo).
- **Départ libre** : survolez le profil, un repère suit la trace sur la carte, double-cliquez pour démarrer au kilomètre choisi. L'historique enregistre la distance réellement parcourue.
- Bascule **Carte / Tracé** si le fond de carte n'est pas disponible (hors ligne).

### Séances par blocs
- Création manuelle ou import **ZWO** (Zwift) et **ERG**.
- Blocs en %FTP, compte à rebours, puissance cible, pente simulée.
- Lecteur avec bloc en cours, capteur au centre (puissance, cadence, FC) et bloc suivant, TSS et IF.
- Courbes temps réel FC / watts / cadence, **watts colorés selon la cible du bloc**.
- Bips de changement de bloc.

### Home trainer
- **Wi-Fi (DirCon)** : KICKR Direct Connect, pont BikeControl, passerelles compatibles Zwift — détection automatique (mDNS) ou adresse IP + port 36866.
- **Bluetooth** : FTMS, FE-C en secours, capteurs de puissance / cadence et ceintures cardio.
- Puissance, cadence, vitesse et FC remontées par le home trainer en Wi-Fi, y compris la cadence calculée depuis les tours de pédale quand elle n'est pas transmise.

### Suivi
- Historique des sorties, statistiques, graphiques.
- **Écran de résumé** en fin de séance : distance, durée, D+, vitesse, puissance moyenne / normalisée / max, meilleure minute, cadence, FC moyenne et max, TSS, IF, énergie, temps par zone de puissance et cardiaque, comparaison avec la dernière sortie sur la même trace.
- Export **.FIT** compatible Zwift, Garmin, Strava, intervals.icu.

### Confort
- Interface sombre pensée pour un écran à distance (chiffres larges, hiérarchie claire).
- **Plein écran de séance** (touche `F`, `Échap` pour sortir).
- Profil cycliste : prénom, âge, poids, FTP, FC max estimée (Tanaka) et zones cardio en bpm.

---

## Démarrage rapide

### Windows — installateur (recommandé)
1. Lancez **`GPX-Trainer-Setup-0.90.0.exe`**.
2. Suivez l'assistant (français) : raccourci sur le Bureau si vous le souhaitez, menu Démarrer, lancement immédiat.
3. C'est tout : l'application s'ouvre dans le navigateur. Aucun droit administrateur n'est demandé, rien n'est installé dans `C:\Program Files`.

L'installateur contient le moteur Node.js : **aucun téléchargement** au premier lancement.

> **Avertissement Windows** — l'installateur n'est pas encore signé numériquement. Windows peut afficher « Windows a protégé votre PC » : cliquez sur **Informations complémentaires**, puis **Exécuter quand même**. L'application reste entièrement locale.

Installation silencieuse (déploiement) : `GPX-Trainer-Setup-0.90.0.exe /S`.

Désinstallation : *Paramètres → Applications → GPX Trainer → Désinstaller*. Vos données (`Profil/`, `GPX/`, `Training/`, `Exports/`) sont conservées par défaut ; l'assistant propose de les supprimer.

### Windows — version portable (archive)
1. Décompressez l'archive où vous voulez.
2. Double-cliquez **`GPX-Trainer.cmd`**.
   Au premier lancement, Node.js est téléchargé automatiquement (~30 Mo). Si le téléchargement échoue, installez [Node.js LTS](https://nodejs.org/fr) puis relancez.
3. Le navigateur s'ouvre sur l'application. Laissez la fenêtre noire ouverte pendant la séance.

La version portable écrit ses données à côté de l'application (`Profil/`), pratique pour une clé USB.

### macOS / Linux
```bash
./GPX-Trainer.sh
```

### Depuis les sources
```bash
git clone https://github.com/UTILISATEUR/gpx-trainer.git
cd gpx-trainer
node server.js        # http://localhost:4173
```

Node.js 16 ou plus récent. Aucune dépendance à installer.

---

## Vos dossiers

| Dossier | Rôle |
| --- | --- |
| `Profil/` | **Vos données** : profil, traces, séances, historique (`db.json`). À conserver et à sauvegarder. |
| `GPX/` | Déposez vos traces `.gpx` : elles sont importées au démarrage. |
| `Training/` | Déposez vos séances `.zwo` / `.erg` : importées au démarrage. |
| `Exports/` | Chaque sortie enregistrée y dépose son fichier `.fit`. |

Les pages Traces et Séances ont un bouton **Ouvrir** (explorateur) et une flèche de relecture pour réimporter sans redémarrer.

### Traces d'exemple
- `GPX/boucle-du-lac.gpx`
- `GPX/demo-col-de-la-croix.gpx` — 26,6 km, 1 100 points, altimétrie complète
- `Training/seance-test.zwo`

---

## Matériel compatible

| Liaison | Ce qui marche |
| --- | --- |
| Wi-Fi (DirCon) | Wahoo KICKR / KICKR Core / KICKR Bike en Direct Connect, pont BikeControl, passerelles DirCon compatibles Zwift |
| Bluetooth | Home trainers FTMS, FE-C en secours, capteurs Cycling Power / Cadence, ceintures cardio (FC) |

- Wi-Fi et Bluetooth peuvent fonctionner **en même temps** (home trainer en Wi-Fi + ceinture en Bluetooth, par exemple).
- Sur Windows, autorisez l'accès réseau privé si le pare-feu demande.
- Le mode ERG (puissance cible en watts) est disponible sur les deux liaisons.

---

## Mises à jour et sauvegarde

**Mettre à jour** : remplacez le programme (`app/`, `server.js`, `lib/`, `package.json`) et **gardez** `Profil/`, `GPX/`, `Training/`, `Exports/`. Vos données sont reprises telles quelles.

**Sauvegarder** : page **Réglages → Mes données → Exporter une sauvegarde** produit un fichier `profil-gpx-trainer-AAAA-MM-JJ.json`. Copiez aussi le dossier `Profil/` sur une clé USB ou dans votre cloud.

**Restaurer** : remplacez `Profil/db.json` par votre sauvegarde, puis relancez l'application.

Les versions antérieures stockaient les données dans `data/db.json` : elles sont reprises automatiquement dans `Profil/` au premier lancement, l'ancien fichier restant intact.

---

## Développement

```bash
node server.js                  # serveur local, port 4173
node test/dircon.test.js        # protocole Wi-Fi DirCon (22 contrôles)
node test/profile.test.js       # dossier Profil, migration, export (14 contrôles)
```

- Interface : HTML/CSS/JS sans framework, servie par un petit serveur Node sans dépendance (`app/` + `lib/`).
- Protocole DirCon : `lib/dircon.js`, mDNS dans `lib/mdns.js`, Wi-Fi dans `lib/wifi.js`.
- Stockage : `lib/store.js` (fichier JSON, dossier `Profil/`).
- Export .FIT : `app/sections/fit.js`.
- Carte : [Leaflet](https://leafletjs.com/) embarqué dans `app/vendor/leaflet/`, tuiles OpenStreetMap.

Les tests tournent aussi sur GitHub Actions à chaque envoi (`.github/workflows/tests.yml`).

---

## Structure du projet

```
gpx-trainer/
├── GPX-Trainer.cmd / .sh    lancement Windows / macOS-Linux
├── server.js                serveur local (port 4173)
├── package.json
├── app/                     interface
│   ├── index.html
│   ├── styles.css
│   ├── section-runner.js
│   ├── sections/            core, geo, ride, training, library, wifi, fit, files…
│   └── vendor/leaflet/      carte embarquée
├── lib/                     dircon (Wi-Fi), mdns, wifi, store
├── test/                    autotests DirCon et stockage
├── GPX/                     traces d'exemple
├── Training/                séances d'exemple
├── Exports/                 vos .fit (non versionnés)
└── Profil/                  vos données (db.json non versionné)
```

---

## Feuille de route

- [ ] Comparaison de séances sur le même parcours
- [ ] Repères de zones sur le profil pendant la séance
- [ ] Reprise automatique d'une trace là où elle a été laissée
- [ ] Ant+ via clé USB
- [ ] Version macOS signée

---

## Licence

À définir (MIT envisagée). Les traces GPX fournies sont des exemples générés pour le projet.

---

*GPX Trainer 0.90 — projet personnel, testé sur home trainer réel. Les retours et propositions d'amélioration sont bienvenus.*
