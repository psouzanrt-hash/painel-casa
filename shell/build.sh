#!/bin/sh
# Gera PainelCasa.wgt (a "casca" instalada na TV). Precisa de shell/local-config.js.
set -e
cd "$(dirname "$0")"
[ -f local-config.js ] || { echo "Falta shell/local-config.js (copie de local-config.example.js)"; exit 1; }
cp ../loader.js loader.js
rm -f ../PainelCasa.wgt
zip -q -X ../PainelCasa.wgt config.xml index.html loader.js local-config.js icon.png
rm loader.js
echo "OK: PainelCasa.wgt"
