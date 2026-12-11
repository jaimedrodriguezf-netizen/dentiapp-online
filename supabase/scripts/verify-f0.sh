#!/usr/bin/env bash
# ============================================================================
# verify-f0.sh — verificación reproducible de F0 (bloque 1)
# ============================================================================
# Corre todo lo que se afirma sobre la rama feat/bloque1-f0 y emite PASS/FAIL.
# Es destructivo SOLO sobre la base LOCAL (dropea el schema public local).
#
# Uso:  ./supabase/scripts/verify-f0.sh
# ============================================================================
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.." || exit 1
REPO=$(pwd)
DB=supabase_db_dentiapp-online
PSQL() { sg docker -c "docker exec -i $DB psql -U postgres -d postgres $*"; }

PASS=0; FAIL=0; SKIP=0
declare -a ROWS
row() { ROWS+=("$(printf '%-42s %s' "$1" "$2")"); }
ok()   { PASS=$((PASS+1)); row "$1" "PASS"; }
bad()  { FAIL=$((FAIL+1)); row "$1" "FAIL — $2"; }
skip() { SKIP=$((SKIP+1)); row "$1" "SKIP — $2"; }

echo "== 1/8 · estado del árbol =="
# La comprobación mira el CONTENIDO presente, no la historia de git: el script
# tiene que servir igual sobre main, en una rama o en un worktree detached.
BRANCH=$(git branch --show-current)
case "$BRANCH" in
  "")          row "  (contexto)" "HEAD detached" ;;
  *bloque1-f0*) row "  (contexto)" "rama $BRANCH" ;;
  main)        row "  (contexto)" "rama main" ;;
  *)           row "  (contexto)" "rama $BRANCH (se verifica contenido igual)" ;;
esac
[ -f supabase/migrations/000_baseline.sql ] \
  && ok "000_baseline.sql presente" || bad "baseline" "falta supabase/migrations/000_baseline.sql"
if grep -v '^[[:space:]]*--' supabase/migrations/014_*.sql 2>/dev/null | grep -qE "ALTER TYPE"; then
  bad "014 sin ALTER TYPE" "hay un ALTER TYPE real (no en comentario): producción no tiene ese enum"
else
  ok "014 sin ALTER TYPE"
fi
[ -f supabase/scripts/verify-schema-health.sql ] \
  && ok "verify-schema-health.sql presente" || bad "health check" "falta el script"

echo "== 2/8 · typecheck =="
npx tsc --noEmit >/tmp/vf_tsc.log 2>&1 && ok "tsc --noEmit" || bad "tsc" "ver /tmp/vf_tsc.log"

echo "== 3/8 · tests =="
npx vitest run src/lib/commands "src/app/(tenant)/[slug]/admission" >/tmp/vf_vitest.log 2>&1 \
  && ok "vitest commands+admission" || bad "vitest" "ver /tmp/vf_vitest.log"
grep -qE "Tests +[0-9]+ passed" /tmp/vf_vitest.log \
  && row "  (tests)" "$(grep -oE 'Tests +[0-9]+ passed' /tmp/vf_vitest.log | head -1)"

echo "== 4/8 · baseline desde cero =="
PSQL "-q -c 'drop schema public cascade; create schema public;'" >/tmp/vf_drop.log 2>&1 \
  && ok "drop schema public (local)" || bad "drop schema" "ver /tmp/vf_drop.log"
PSQL "-v ON_ERROR_STOP=1 -q" < supabase/migrations/000_baseline.sql >/tmp/vf_base.log 2>&1 \
  && ok "000_baseline.sql aplica" || bad "baseline" "ver /tmp/vf_base.log"

echo "== 5/8 · migración 014 (primera vez) =="
PSQL "-v ON_ERROR_STOP=1 -q" < supabase/migrations/014_appointment_status_flow.sql >/tmp/vf_014a.log 2>&1 \
  && ok "014 aplica" || bad "014" "ver /tmp/vf_014a.log"

echo "== 6/8 · migración 014 (reaplicación / idempotencia) =="
PSQL "-v ON_ERROR_STOP=1 -q" < supabase/migrations/014_appointment_status_flow.sql >/tmp/vf_014b.log 2>&1 \
  && ok "014 reaplica sin error" || bad "014 idempotente" "ver /tmp/vf_014b.log"

echo "== 7/8 · salud del esquema =="
PSQL "-q" < supabase/scripts/verify-schema-health.sql >/tmp/vf_health.log 2>&1
if grep -qiE "FALLA|ERROR" /tmp/vf_health.log; then
  bad "verify-schema-health sin FALLA" "ver /tmp/vf_health.log"
else
  ok "verify-schema-health sin FALLA"
fi
grep -q "valores=7" /tmp/vf_health.log || grep -qE "\b7\b.*OK" /tmp/vf_health.log \
  && ok "CHECK con 7 estados" || bad "CHECK 7 estados" "ver sección 1 en /tmp/vf_health.log"
MISS=$(grep -c "FALTA" /tmp/vf_health.log || true)
[ "$MISS" = "0" ] && ok "0 tablas/RPC faltantes" || bad "faltantes" "$MISS marcados FALTA"

echo "== 8/8 · traducción in_progress -> in_chair =="
PSQL "-v ON_ERROR_STOP=1 -q -c \"insert into tenants (name, slug) values ('VF','vf') on conflict do nothing\"" >/tmp/vf_seed0.log 2>&1
if [ $? -ne 0 ]; then
  skip "traducción in_progress" "no se pudo sembrar tenant (columnas distintas)"
else
  PSQL "-v ON_ERROR_STOP=1 -q -c \"insert into patients (tenant_id, first_name, last_name) select id,'VF','Patient' from tenants where slug='vf' limit 1\"" >>/tmp/vf_seed0.log 2>&1
  PSQL "-v ON_ERROR_STOP=1 -q -c \"alter table appointments drop constraint appointments_status_check; alter table appointments add constraint appointments_status_check check (status in ('scheduled','confirmed','in_progress','completed','cancelled','no_show'))\"" >>/tmp/vf_seed0.log 2>&1
  PSQL "-v ON_ERROR_STOP=1 -q -c \"insert into appointments (tenant_id, patient_id, date, time, status) select t.id, p.id, current_date, current_time, 'in_progress' from tenants t join patients p on p.tenant_id=t.id where t.slug='vf' limit 1\"" >>/tmp/vf_seed0.log 2>&1
  if [ $? -ne 0 ]; then
    skip "traducción in_progress" "seed falló (ver /tmp/vf_seed0.log)"
  else
    PSQL "-v ON_ERROR_STOP=1 -q" < supabase/migrations/014_appointment_status_flow.sql >/tmp/vf_014c.log 2>&1
    GOT=$(PSQL "-t -A -q -c 'select status from appointments limit 1'" 2>/dev/null | tr -d '[:space:]')
    [ "$GOT" = "in_chair" ] && ok "in_progress traducido a in_chair" || bad "traducción" "quedó '$GOT'"
  fi
fi

echo
echo "================= RESUMEN ================="
for r in "${ROWS[@]}"; do echo "  $r"; done
echo "-------------------------------------------"
echo "  PASS $PASS · FAIL $FAIL · SKIP $SKIP"
echo "  logs: /tmp/vf_*.log"
echo "==========================================="
[ "$FAIL" -eq 0 ] || exit 1
