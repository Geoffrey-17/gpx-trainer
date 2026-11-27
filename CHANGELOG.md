# Journal des versions

## 0.90.0 — 25 novembre 2026

Première version publique.

### Installation
- **Installateur Windows** `GPX-Trainer-Setup-0.90.0.exe` : installation par utilisateur (aucun droit administrateur), raccourci Bureau optionnel, menu Démarrer, désinstallation propre qui conserve les données par défaut. Node.js 20.18.1 embarqué (~19 Mo), aucun téléchargement au premier lancement.
- Version portable conservée : archive à décompresser, données dans `Profil/` à côté de l'application.

### Rouler sur une trace
- Import GPX (glisser-déposer, dossier `GPX/`, trace de démonstration).
- Carte + profil altimétrique, pente réelle, vitesse simulée à partir de la puissance.
- Choix libre du point de départ : survol repéré sur la carte, double-clic sur le profil, kilomètres restants et distance réellement parcourue enregistrée.
- Bascule Carte / Tracé quand le fond de carte n'est pas disponible.

### Séances
- Séances par blocs en %FTP, import ZWO / ERG.
- Lecteur : bloc en cours, capteur au centre, bloc suivant, TSS et IF.
- Courbes temps réel FC / watts / cadence, watts colorés selon la cible.
- Plein écran de séance (`F`).
- Écran de résumé : chiffres clés, zones de puissance et cardiaques, graphique, comparaison à la dernière sortie sur la même trace.

### Home trainer
- Wi-Fi DirCon : détection automatique, adresse manuelle, cadence dérivée des tours de pédale.
- Bluetooth : FTMS, FE-C en secours, capteurs et ceintures cardio.
- Télécommande de résistance (ERG et pente).

### Données
- Dossier `Profil/` : les données survivent aux mises à jour, reprise automatique de l'ancien `data/`.
- Sauvegarde en un clic depuis les Réglages, export .FIT de chaque sortie.

### Interface
- Thème sombre, chiffres larges pour écran à distance, zones colorées de façon cohérente.
- Carte Leaflet embarquée (aucun CDN requis).

### Tests
- Protocole DirCon : 22 contrôles.
- Stockage du profil : 14 contrôles.
