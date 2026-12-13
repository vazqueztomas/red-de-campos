#!/bin/sh
# pnpm stack:down — baja el stack; conserva los volúmenes (datos de db y minio).
set -eu
cd "$(dirname "$0")/.."
ENV_FILE=""
[ -f .env.local ] && ENV_FILE="--env-file .env.local"
# shellcheck disable=SC2086
docker compose $ENV_FILE down
