#!/usr/bin/env bash
# Construit l'installateur Windows (GPX-Trainer-Setup-<version>.exe) depuis Linux.
# Dépendances : makensis (NSIS 3), curl, unzip, rsync.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="$(node -p "require('$ROOT/package.json').version")"
OUT="${OUT:-$ROOT/dist}"
STAGE="$OUT/stage/gpx-trainer"
NODE_VERSION="${NODE_VERSION:-20.18.1}"

mkdir -p "$OUT"
rm -rf "$STAGE"

# 1. Moteur Node.js Windows x64
if [ ! -f "$OUT/node-win.zip" ]; then
  curl -fL --retry 3 -o "$OUT/node-win.zip" \
    "https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-win-x64.zip"
fi
rm -rf "$OUT/node-win"; mkdir -p "$OUT/node-win"
unzip -q -o "$OUT/node-win.zip" "node-v$NODE_VERSION-win-x64/node.exe" \
  "node-v$NODE_VERSION-win-x64/LICENSE" -d "$OUT/node-win"

# 2. Arborescence de l'application
mkdir -p "$STAGE/runtime"
cp "$OUT/node-win/node-v$NODE_VERSION-win-x64/node.exe" "$STAGE/runtime/node.exe"
cp "$OUT/node-win/node-v$NODE_VERSION-win-x64/LICENSE" "$STAGE/runtime/LICENSE.txt"
printf 'MOTEUR NODE.JS (runtime)\n\nNode.js 20.18.1 (Windows x64), licence MIT — voir LICENSE.txt.\n' \
  > "$STAGE/runtime/LISEZ-MOI.txt"

rsync -a \
  --exclude '.git' --exclude 'dist' --exclude 'installer' --exclude 'tools' \
  --exclude 'Profil/db.json' --exclude 'Exports/*.fit' --exclude 'data/' \
  "$ROOT/" "$STAGE/"

cp "$ROOT/installer/icon.ico" "$STAGE/icon.ico"
cp "$ROOT/installer/GPX-Trainer.vbs" "$STAGE/GPX-Trainer.vbs"

# 3. Compilation
cp "$ROOT/installer/gpx-trainer.nsi" "$STAGE/installer.nsi"
( cd "$STAGE" && makensis -INPUTCHARSET UTF8 -DVERSION="$VERSION" installer.nsi )
mv "$STAGE/GPX-Trainer-Setup-$VERSION.exe" "$OUT/"
echo "OK : $OUT/GPX-Trainer-Setup-$VERSION.exe"
