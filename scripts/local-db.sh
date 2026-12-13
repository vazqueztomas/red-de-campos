#!/bin/sh
# Alternativa SIN Docker: prepara un Postgres 16 + PostGIS ya instalado por apt (Ubuntu).
# Crea el rol `campos` (superusuario, pass `campos`) y las bases `campos` y `campos_test`.
# Uso: sudo ./scripts/local-db.sh
set -e
pg_lsclusters | grep -q online || pg_ctlcluster 16 main start
as_pg() { su postgres -c "$1"; }
as_pg "psql -tc \"SELECT 1 FROM pg_roles WHERE rolname='campos'\"" | grep -q 1 \
  || as_pg "psql -c \"CREATE ROLE campos LOGIN SUPERUSER PASSWORD 'campos'\""
for db in campos campos_test; do
  as_pg "psql -tc \"SELECT 1 FROM pg_database WHERE datname='$db'\"" | grep -q 1 \
    || as_pg "psql -c \"CREATE DATABASE $db OWNER campos\""
  PGPASSWORD=campos psql -h localhost -U campos -d "$db" -v ON_ERROR_STOP=1 \
    -f "$(dirname "$0")/../docker/initdb/01-extensions.sql"
done
echo "OK: postgres://campos:campos@localhost:5432/{campos,campos_test}"
