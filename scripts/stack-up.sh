#!/bin/sh
# pnpm stack:up — levanta el stack local completo (db, minio, mailpit, api, web), migra y siembra.
set -eu
cd "$(dirname "$0")/.."

if ! docker info >/dev/null 2>&1; then
  echo "error: el daemon de Docker no responde (abrí Docker Desktop / arrancá dockerd)." >&2
  exit 1
fi

# .env.local (opcional) pisa los defaults del compose; ver .env.local.example.
ENV_FILE=""
[ -f .env.local ] && ENV_FILE="--env-file .env.local"

# shellcheck disable=SC2086
docker compose $ENV_FILE up -d --build --wait

echo "Sembrando datos de desarrollo (pnpm db:seed dentro de la API)..."
# La API corre con NODE_ENV=production y el seed se niega a correr así; esta DB es siempre la local del compose.
if ! docker compose $ENV_FILE exec -T -e NODE_ENV=development api pnpm db:seed; then
  echo "aviso: el seed falló o no está implementado todavía; el stack igual está arriba." >&2
fi

cat <<MSG

Stack listo:
  Web        http://localhost:3000
  API        http://localhost:3001/v1/health
  Mailpit    http://localhost:8025   (emails de verificación, aprobación, etc.)
  MinIO      http://localhost:9001   (consola; usuario/clave en .env.local.example)
Verificación de punta a punta: pnpm stack:smoke
MSG
