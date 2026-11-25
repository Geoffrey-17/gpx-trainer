#!/bin/bash
cd "$(dirname "$0")" || exit 1
if command -v node >/dev/null 2>&1; then
  exec node server.js
fi
echo "Node.js est requis : https://nodejs.org/fr (version LTS)"
read -r -p "Appuyez sur Entrée pour fermer..."
