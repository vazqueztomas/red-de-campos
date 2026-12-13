#!/bin/sh
# Baja las Cartas de Suelos del INTA (Buenos Aires 1:50.000, CC BY 4.0, Zenodo 10.5281/zenodo.7837681),
# verifica el md5 publicado, convierte el shapefile a GeoJSONSeq y lo carga en DATABASE_URL.
# Requiere: curl, 7z con soporte RAR (paquete 7zip-rar o p7zip-rar) y ogr2ogr (gdal-bin).
# Uso: DATABASE_URL=postgres://... sh apps/api/scripts/suelos-inta.sh [directorio-de-trabajo]
set -eu
URL='https://zenodo.org/records/7837681/files/1_Mapa_de_Suelos_BA_50000_V2.rar?download=1'
MD5='18e760cb01ca59b909afa2e060cb945c'
WORK="${1:-$(mktemp -d)}"
HERE="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$WORK"
RAR="$WORK/suelos_ba.rar"
[ -f "$RAR" ] || curl -fL --retry 3 -o "$RAR" "$URL"
echo "$MD5  $RAR" | md5sum -c -
mkdir -p "$WORK/x" && 7z x -y -o"$WORK/x" "$RAR" >/dev/null
SHP="$(find "$WORK/x" -name '*.shp' | head -1)"
# Simplificación de ~10 m: muy por debajo de la precisión de una carta 1:50.000.
ogr2ogr -f GeoJSONSeq "$WORK/suelos_ba.geojsonl" "$SHP" -simplify 0.0001 -lco COORDINATE_PRECISION=6
cd "$HERE" && pnpm suelos:load "$WORK/suelos_ba.geojsonl"
