# Bloque 1 · F0 — Saneamiento del esquema

Estado: en curso. F0/T2 (estados de agenda) cerrada en rama `feat/bloque1-f0`.
Este documento cubre **T1: baseline reproducible del esquema**.

## Contexto verificado

- `supabase start` **falla en la migración 001**: `relation "patients" does not exist`. Las 14 migraciones son `ALTER` sobre un esquema base que no está versionado en `migrations/`.
- Script base + migraciones **también falla**, en `002`: `policy "Public can view operating hours" already exists`. Se pisan entre sí.
- **Producción tiene 8 tablas y 7 funciones que no existen en el repo.** Inventario real en `supabase/SCHEMA_PROD.md` y `supabase/schema-snapshot.json` (introspección read-only del 2026-12-11).

Tablas ausentes del repo: `treatment_plans`, `treatment_plan_items`, `clinical_evolutions`, `dental_procedures`, `icd10_codes`, `vademecum`, `plan_limits`, `plan_prices`.

Funciones ausentes: `evolve_treatment_items_atomic`, `validate_treatment_plan_item_financials`, `check_treatment_plan_coherence`, `check_clinical_evolutions_coherence`, `enforce_patient_limit`, `enforce_admission_limit`, `api_update_tenant_plan`.

## Specs

- **S1** — `supabase/migrations/000_baseline.sql` debe crear el esquema `public` completo y **reproducible desde cero**, derivado **solo** de `supabase/schema-snapshot.json`. Prohibido inventar columnas, defaults, tipos o constraints que no estén en el snapshot.
- **S2** — Debe incluir: `CREATE TYPE` de los enums de `public`, `CREATE TABLE` con columnas, defaults y NULL/NOT NULL, PK/FK/UNIQUE/CHECK, índices, funciones con su cuerpo del snapshot, triggers, `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` y todas las policies.
- **S3** — Orden de dependencias correcto: enums → tablas → funciones → triggers → RLS → policies. Las FK se resuelven al final para permitir dependencias circulares.
- **S4** — Idempotente: `DROP ... IF EXISTS` o `CREATE ... IF NOT EXISTS` donde aplique, para poder reaplicar sin romper.
- **S5** — Verificación obligatoria: `supabase start` desde cero con la baseline debe levantar, y `supabase/scripts/verify-schema-health.sql` debe reportar **0 tablas faltantes** y **0 RPC faltantes**.
- **S6** — No tocar producción. Todo se prueba contra la base local (`sg docker -c`).
- **S7** — Las migraciones `001`–`014` no se reescriben en contenido: se documenta su reemplazo por la baseline y se las saca del camino con `supabase migration repair --status applied` (procedimiento en el propio runbook o README).

## Tasks

| ID | Tarea | Specs |
| --- | --- | --- |
| T1.1 | Generador `supabase/scripts/generate-baseline.py` que lee el snapshot y emite el DDL | S1, S2, S3, S4 |
| T1.2 | `supabase/migrations/000_baseline.sql` generado y revisado | S1, S2, S3 |
| T1.3 | Reconstruir desde cero en local y correr `verify-schema-health.sql` | S5, S6 |
| T1.4 | Documentar el procedimiento de adopción de la baseline | S7 |

## Criterio de cierre

`supabase start` funciona sin el script destructivo, y `verify-schema-health.sql` devuelve 0 faltantes. Sin eso, T1 no está cerrada.

## Log

- **L1** — Introspección completada con el MCP de Supabase en modo `read_only=true` (verificado: `CREATE TEMP TABLE` rechazado con 42501). 24 tablas, 268 columnas, 102 constraints, 56 policies, 11 funciones, 47 enums.
- **L2** — El aviso del primer intento: `DELETE FROM storage.buckets` del script base está bloqueado por `storage.protect_delete()`. Ya corregido en el script.
