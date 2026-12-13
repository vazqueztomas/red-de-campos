#!/bin/sh
# Crea la base campos_test con las mismas extensiones (los tests clonan templates desde acá).
set -e
psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d postgres -c "CREATE DATABASE campos_test"
psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d campos_test -f /docker-entrypoint-initdb.d/01-extensions.sql
