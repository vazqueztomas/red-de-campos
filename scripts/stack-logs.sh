#!/bin/sh
# pnpm stack:logs [servicio...] — sigue los logs del stack.
set -eu
cd "$(dirname "$0")/.."
ENV_FILE=""
[ -f .env.local ] && ENV_FILE="--env-file .env.local"
# shellcheck disable=SC2086
exec docker compose $ENV_FILE logs -f --tail=100 "$@"
