#!/bin/sh
# Entrypoint de la imagen de la API: migra al arrancar y después levanta el servidor.
set -eu
node --import tsx src/db/prestart.ts
exec node --import tsx src/server.ts
