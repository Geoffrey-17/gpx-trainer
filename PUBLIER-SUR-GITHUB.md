# Publier GPX Trainer sur GitHub

Le dépôt est prêt (code, README, CHANGELOG 0.90.0, exemples GPX, tests). Il ne manque qu'un compte GitHub, qui ne peut être créé qu'avec votre adresse e-mail et la validation anti-robot de GitHub.

Comptez 5 minutes, une seule fois.

---

## 1. Créer le compte

1. Allez sur **https://github.com/signup**
2. Renseignez e-mail, mot de passe, nom d'utilisateur (visible publiquement, lettres/chiffres/tirets uniquement — pas de point), puis validez le code reçu par e-mail.
3. Choisissez le plan **Free** (gratuit, dépôts publics illimités).

## 2. Créer le dépôt

1. Bouton **+** en haut à droite → **New repository**.
2. Nom : **`gpx-trainer`**
3. Visibilité : **Public**
4. Ne cochez **ni** « Add a README file », **ni** .gitignore, **ni** licence.
5. **Create repository** — vous arrivez sur une page de commandes, c'est normal.

## 3. Envoyer les fichiers

### Option A — glisser-déposer (le plus simple)
1. Sur la page du dépôt vide, cliquez sur **uploading an existing file**.
2. Ouvrez le dossier `gpx-trainer` décompressé, sélectionnez **tout son contenu** (Ctrl+A) et glissez-le dans la zone d'envoi.
   Les sous-dossiers (`app`, `lib`, `test`, `GPX`, `Training`, `.github`…) sont conservés.
   Si un fichier commençant par un point (`.gitignore`, `.github`) n'est pas pris, envoyez-le séparément par le même bouton.
3. Message de commit : `GPX Trainer 0.90.0` → **Commit changes**.

### Option B — ligne de commande (si Git est installé)
```bash
cd chemin/vers/gpx-trainer
git init
git add .
git commit -m "GPX Trainer 0.90.0"
git branch -M main
git remote add origin https://github.com/VOTRE-PSEUDO/gpx-trainer.git
git push -u origin main
```

### Option C — GitHub Desktop
Installez [GitHub Desktop](https://desktop.github.com/), **File → Add local repository**, choisissez le dossier `gpx-trainer`, puis **Publish repository** (décochez « Keep this code private »).

## 4. Vérifier

- La page du dépôt affiche le README avec le titre **GPX Trainer — cyclisme indoor**.
- Onglet **Actions** : le workflow `tests` lance les 22 contrôles DirCon et les 14 contrôles du stockage.
- Votre profil contient désormais un lien public vers `github.com/VOTRE-PSEUDO/gpx-trainer`.

## 5. Ensuite, pour les mises à jour

À chaque nouvelle version, remplacez les fichiers modifiés et envoyez un commit :
- soit par le web (bouton **Add file → Upload files**, mêmes noms de fichiers) ;
- soit en ligne de commande : `git add . && git commit -m "v0.91" && git push`.

Le dossier `Profil/` ne contient jamais vos données dans le dépôt : `db.json` est exclu par `.gitignore`. Vos traces d'exemple (`GPX/`, `Training/`) restent versionnées, comme demandé.
