#!/bin/sh
# Descarga el catálogo de municipios 2026 a una caché local persistente.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
DEST="$ROOT/data/municipios-ine-2026.json"
mkdir -p "$ROOT/data"
TMP="$DEST.tmp.$$"
trap 'rm -f "$TMP"' EXIT HUP INT TERM
curl -fsSL --connect-timeout 15 --max-time 60 \
 'https://raw.githubusercontent.com/codeforspain/ds-organizacion-administrativa/master/data/municipios.json' \
 -o "$TMP"
node -e 'const fs=require("node:fs");const a=JSON.parse(fs.readFileSync(process.argv[1]));if(!Array.isArray(a)||a.length<8000||a.some(x=>!x.provincia_id||!x.nombre))process.exit(1);console.log(`Catálogo verificado: ${a.length} municipios.`)' "$TMP"
mv "$TMP" "$DEST"
