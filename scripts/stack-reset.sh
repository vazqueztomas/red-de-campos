#!/bin/sh
# pnpm stack:reset — borra contenedores Y volúmenes (db, minio) y vuelve a levantar. SOLO local.
set -eu
cd "$(dirname "$0")/.."
ENV_FILE=""
[ -f .env.local ] && ENV_FILE="--env-file .env.local"
# shellcheck disable=SC2086
docker compose $ENV_FILE down -v --remove-orphans
exec ./scripts/stack-up.sh
