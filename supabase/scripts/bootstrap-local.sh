#!/usr/bin/env bash
# ============================================================================
# bootstrap-local.sh — levanta la base local en el ÚNICO orden que funciona
# ============================================================================
# El repo no se puede crear solo con `supabase start`: las migraciones 001–014
# son ALTER sobre un esquema que no está en supabase/migrations/. El esquema
# base vive en supabase/scripts/initialize-dentiapp-schema.sql (20 tablas, con
# DROP previos).
#
# Orden real:
#   1. arrancar el stack con las migraciones apartadas (base vacía)
#   2. aplicar el esquema base
#   3. devolver y aplicar las migraciones
#   4. verificar
#
# Uso:  ./supabase/scripts/bootstrap-local.sh
# Requiere: grupo docker (usar `sg docker -c` si tu sesión no lo tiene).
# ============================================================================
set -uo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$REPO"

SB() { sg docker -c "cd '$REPO' && npx --yes supabase@latest $*"; }
DB_CONTAINER() { sg docker -c "docker ps --format '{{.Names}}'" | grep -m1 'supabase_db' || true; }

HOLD="$REPO/.migrations.hold"
restore_migrations() {
  if [ -d "$HOLD" ]; then
    rm -rf "$REPO/supabase/migrations"
    mv "$HOLD" "$REPO/supabase/migrations"
    echo "· migraciones restauradas"
  fi
}
trap restore_migrations EXIT

echo "== 1/4 · arrancando stack con la base vacía =="
mv "$REPO/supabase/migrations" "$HOLD"
SB start || { echo "✘ falló supabase start"; exit 1; }

DB=$(DB_CONTAINER)
[ -n "$DB" ] || { echo "✘ no encontré el contenedor de la base"; exit 1; }
echo "· contenedor: $DB"

echo "== 2/4 · aplicando esquema base =="
# shellcheck disable=SC2086
if ! sg docker -c "docker exec -i $DB psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q" \
      < "$REPO/supabase/scripts/initialize-dentiapp-schema.sql"; then
  echo "✘ falló el esquema base (ver arriba la primera sentencia que rompió)"
  exit 1
fi
echo "· esquema base aplicado"

echo "== 3/4 · aplicando migraciones 001–014 =="
restore_migrations
trap - EXIT
if ! SB migration up; then
  echo "⚠ alguna migración falló: revisar la salida anterior (posible drift)"
fi

echo "== 4/4 · verificación de salud =="
sg docker -c "docker exec -i $DB psql -U postgres -d postgres -q" \
  < "$REPO/supabase/scripts/verify-schema-health.sql"

echo ""
echo "Listo. DB local: postgresql://postgres:postgres@127.0.0.1:54322/postgres"
