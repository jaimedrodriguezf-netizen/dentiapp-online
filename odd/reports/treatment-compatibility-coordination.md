# Reporte de Coordinación de Compatibilidad de Esquema: Treatment Plans
**Proyecto Remoto TEST**: `hevqfjyimtjnxpxrxquy`  
**Referencia de Commit Base**: `e3ccf0f`  
**Fecha**: 2026-06-30  
**Estado**: Batch de corrección integral completado / Hallazgos resueltos

---

## 1. Estado de Tareas Hijas (Child Status)
- **Subagente Verificador**: Batch completado con éxito.
- **Procesos en Segundo Plano / Subagentes Activos**: **0 activos, 0 encolados, 0 en estado incierto**.

---

## 2. Acciones Ejecutadas en el Lote de Corrección

| Hallazgo Original | Corrección Aplicada | Archivos Modificados |
| :--- | :--- | :--- |
| **1. Nomenclatura y Orden de Migración** | Reemplazo de `20260627170000` por `20260630000000_treatment_plans_compat.sql` (orden posterior a `20260629212709`). Migraciones `014`, `015` y `016` no modificadas. | `supabase/migrations/20260630000000_treatment_plans_compat.sql` |
| **2. Idempotencia y Políticas RLS** | Comprobaciones `IF NOT EXISTS` en columnas, constraints en `pg_constraint`, `DROP POLICY IF EXISTS`, y revocación de permisos a `anon` en `current_user_tenant_ids()`. | `supabase/migrations/20260630000000_treatment_plans_compat.sql` |
| **3. Resolución de Odontólogos (`doctor_id` vs `dentist_id`)** | Trigger y server actions resuelven `tenant_members.id` <-> `tenant_members.user_id` sin cruzar auth UUIDs a la FK de membresía. | `supabase/migrations/20260630000000_treatment_plans_compat.sql`, `src/app/(tenant)/[slug]/odontology/treatments/actions.ts` |
| **4. Preservación Legacy (`total_cost` / `items JSONB`)** | `syncPlanFinancials` y trigger preservan montos y saldos cuando no existen filas en `treatment_plan_items`. | `src/app/(tenant)/[slug]/odontology/treatments/actions.ts`, `supabase/migrations/20260630000000_treatment_plans_compat.sql` |
| **5. Preflight Script** | Eliminada la asunción de `applied_at` en `schema_migrations`; consulta `SELECT version ... LIMIT 20`. | `odd/reports/treatment-compatibility-preflight.sql` |
| **6. Suite de Regresiones SQL** | 7 columnas/7 valores, captura específica de excepciones, fixtures con UUIDs `u...` vs `m...`, y testeo RLS con `SET LOCAL ROLE authenticated`. | `supabase/tests/treatment_plans_compat_regressions.sql` |

---

## 3. Verificación Automatizada

- **Vitest**: `npx vitest run src/components/odontology/treatment/treatmentPlan.test.ts` -> 22 tests passing.
- **TypeScript**: `npx tsc --noEmit` -> 0 errores.
- **Git Working Tree**: Ediciones limitadas a los archivos autorizados en la compuerta.
