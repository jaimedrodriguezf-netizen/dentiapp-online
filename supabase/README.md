# Esquema de DentiApp en Supabase

## Fuente de verdad

El esquema `public` de producción está capturado en:

| Archivo | Qué es |
| --- | --- |
| `schema-snapshot.json` | Introspección **read-only** del esquema real: 24 tablas, 268 columnas, 102 constraints, 65 índices, 56 policies, 11 funciones, 11 triggers, 47 enums (0 de `public`), 18 migraciones. |
| `SCHEMA_PROD.md` | Resumen legible del mismo snapshot. |
| `migrations/000_baseline.sql` | DDL **generado** desde el snapshot. Crea `public` completo desde cero. |

Nada del esquema base se escribe a mano: `000_baseline.sql` es un artefacto generado.

## Regenerar la baseline

```bash
python3 supabase/scripts/generate-baseline.py
```

- Lee `supabase/schema-snapshot.json` y emite `supabase/migrations/000_baseline.sql`.
- Opciones: `--snapshot ARCHIVO --output ARCHIVO`.
- Orden de emisión: enums de `public` → tablas (columnas, defaults, NOT NULL, PK/UNIQUE/CHECK)
  → índices → funciones → triggers → `ENABLE ROW LEVEL SECURITY` → policies → **FK al final**
  (permite dependencias circulares).
- Idempotente: `CREATE ... IF NOT EXISTS`, `CREATE OR REPLACE`, `DROP ... IF EXISTS` y
  `DROP POLICY/TRIGGER/CONSTRAINT IF EXISTS` antes de recrear.
- Función/trigger/índice/policy: el cuerpo o la expresión se copian **verbatim** de lo que
  devuelve el catálogo (`pg_get_functiondef`, `pg_get_triggerdef`, `indexdef`, `pg_policies`).
- Tipos con typmod: `character varying(n)`, `numeric(p,s)`. Si apareciera una columna
  `identity` (cuyas opciones de secuencia el snapshot no trae) el generador **aborta** en
  vez de aproximar.

Revisá el diff antes de commitear: si el snapshot cambió, el DDL cambia con él.

## Introspección (snapshot)

```bash
python3 supabase/scripts/introspect-prod-schema.py    # datasets chicos + filas por tabla
python3 supabase/scripts/introspect-prod-schema-2.py  # cuerpos de funciones en trozos
```

El MCP (`supabase-prod-ro`, proyecto `hevqfjyimtjnxpxrxquy`, `read_only=true`) trunca las
respuestas **por bytes**. Por eso:

- Toda consulta va con `LIMIT 10 OFFSET n` y pagina hasta una página incompleta.
- Si una página igual llega truncada, el tamaño se reduce a la mitad y se reintenta
  (paginación adaptativa).
- Cada dataset se contrasta con un `COUNT(*)` de una sola fila; si no coincide, el script
  **aborta y no escribe** el snapshot.
- El extractor de la respuesta ancla el bloque `<untrusted-data-…>` a un `[`/`{`. El
  fallback anterior cortaba mal cualquier valor que contuviera `[]` (p. ej. un
  `DEFAULT '[]'::jsonb`), lo que corrompía filas de `clinical_evolutions`,
  `treatment_plan_items` y `treatment_plans`.

Conteos verificados contra `COUNT(*)`: tablas 24, columnas 268, constraints 102, índices 65,
policies 56, funciones 11, triggers 11, enums 47, migraciones 18, RLS 24.

## Crear un entorno nuevo desde cero

Las migraciones `001`–`014` son `ALTER`/policies sobre un esquema base que **no** existía en
`migrations/`; con la baseline delante siguen chocando (por ejemplo `001` vuelve a crear
policies que la baseline ya creó). Por eso un entorno nuevo se crea con la baseline y se
**marca** `001`–`014` como aplicadas, sin volver a ejecutarlas.

Requiere el grupo `docker` (usar `sg docker -c '...'` si la sesión no lo tiene).

```bash
# 1. Arrancar el stack. La baseline se aplica; 001 falla por policies duplicadas.
npx --yes supabase@latest start

# 2. Aplicar 014 explícitamente. `migration repair` NO ejecuta SQL, y el CHECK de
#    7 estados de appointments.status solo existe si 014 corre de verdad.
sg docker -c "docker exec -i supabase_db_dentiapp-online psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q" \
  < supabase/migrations/014_appointment_status_flow.sql

# 3. Marcar 001–014 como aplicadas (escribe solo el historial; NO ejecuta su SQL).
#    Versiones = prefijo numérico de cada archivo en supabase/migrations/.
npx --yes supabase@latest migration repair --status applied \
  --db-url "postgresql://postgres:postgres@127.0.0.1:54322/postgres" \
  001 002 003 004 005 006 007 008 010 011 012 013 014

# 4. Arrancar de nuevo: ya no hay migraciones pendientes.
npx --yes supabase@latest start
```

> 014 es la **única** de `001`–`014` cuyo DDL sigue siendo necesario: reemplaza el
> CHECK de `appointments.status` (snapshot: 6 valores con `in_progress`) por los 7
> del flujo operativo, traduciendo `in_progress` a `in_chair`. El resto se marca
> aplicado sin ejecutarse.

El orden importa: `migration repair` necesita la base arriba. Si tu entorno ya tenía el
historial de producción (18 versiones con timestamps), repará **esas** versiones, que son
las del snapshot:

```text
001 002 20260519024408 20260626225739 20260626225757 20260626225953
20260626233439 20260626233455 20260627005422 20260627005429 20260627005800
20260627152617 20260627164606 20260627225420 20260629153149 20260629153641
20260629190434 20260629212709
```

> Limitación conocida: `supabase db reset` vuelve a ejecutar **todos** los archivos de
> `migrations/` y por eso hoy choca de nuevo en `001`. La solución definitiva es archivar
> `001`–`014` fuera de `migrations/` una vez adoptada la baseline; en este bloque no se
> hace porque el requisito es no reescribir ni sacar esas migraciones del repo (S7).

## Verificación obligatoria

Todo contra la base local (contenedor `supabase_db_<proyecto>`), nunca contra producción:

```bash
sg docker -c "docker exec -i supabase_db_dentiapp-online psql -U postgres -d postgres -c 'drop schema public cascade; create schema public;'"
sg docker -c "docker exec -i supabase_db_dentiapp-online psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q" < supabase/migrations/000_baseline.sql
sg docker -c "docker exec -i supabase_db_dentiapp-online psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q" < supabase/migrations/014_appointment_status_flow.sql
sg docker -c "docker exec -i supabase_db_dentiapp-online psql -U postgres -d postgres -q" < supabase/scripts/verify-schema-health.sql
```

Para probar idempotencia, repetir la tercera sentencia sin dropear: no debe fallar.
Para probar la traducción, sembrar un turno con `status = 'in_progress'` entre la
baseline y 014 y verificar que queda como `in_chair`.

Resultado medido el 2026-12-11 con el snapshot completo (baseline + 014):

- **Sección 1 (CHECK de `appointments.status`): OK, 7 valores**
  (`scheduled, confirmed, waiting_room, in_chair, completed, cancelled, no_show`).
  Producción no tiene enums en `public`: el estado es `text` + CHECK, y 014 lo alinea.
- **Sección 2 (tablas): 0 faltantes** (18/18). Se sacaron de la lista `profiles`,
  `vital_signs` y `stomatognathic_exam`: verificado con `COUNT(*)` y en todos los schemas,
  **no existen en producción**. El código las usa (p. ej.
  `src/app/(tenant)/[slug]/nursing/actions.ts`), así que es drift real repo↔base, no un
  problema de la baseline.
- **Sección 3 (RPC): 0 faltantes** — `evolve_treatment_items_atomic` y `book_appointment`.

Conteos medidos en la base reconstruida (coinciden exactamente con el snapshot): 24 tablas,
268 columnas, 102 constraints, 65 índices, 56 policies, 11 funciones, 11 triggers, 24 tablas
con RLS. Round-trip de fidelidad: columnas, índices, policies, funciones, triggers y RLS
idénticos; 101/102 constraints byte-idénticos (ver limitación 1).

## Limitaciones conocidas del snapshot

1. **`patients_status_check`**: único constraint que no se re-depara igual. El snapshot lo
   trae como `(ARRAY['active'::character varying, …])::text[]` y PostgreSQL local lo imprime
   como `ARRAY[('active'::character varying)::text, …]`. Es la misma expresión semántica.
2. **Sin enums de `public`**: el proyecto de producción no tiene ninguno. `appointments.status`
   es `text` + CHECK (`appointments_status_check`); la baseline trae el CHECK de 6 valores del
   snapshot y la migración `014` lo lleva a los 7 del flujo operativo, traduciendo
   `in_progress` a `in_chair`. Runbook: `docs/MIGRACION_014_RUNBOOK.md`.
3. **Tablas que el código espera y producción no tiene**: `profiles`, `vital_signs`,
   `stomatognathic_exam` (existían en el viejo `scripts/initialize-dentiapp-schema.sql`).
   Es drift de la base, no del generador.
4. **No se capturan grants, `COMMENT ON`, extensiones ni secuencias.** Las policies dependen
   de los grants por defecto de Supabase para `anon`/`authenticated`/`service_role`.
5. **Versiones de migración**: el historial de producción usa timestamps para varias
   migraciones y los archivos locales usan prefijos `00x`. Los `version` del snapshot son los
   válidos para reparar un entorno con historial de producción.

## Scripts

| Archivo | Estado |
| --- | --- |
| `scripts/generate-baseline.py` | **vigente** — genera `migrations/000_baseline.sql`. |
| `scripts/verify-schema-health.sql` | **vigente** — verificación de salud (read-only). |
| `scripts/introspect-prod-schema.py`, `introspect-prod-schema-2.py` | **vigente** — introspección read-only vía MCP, paginada y validada por `COUNT(*)`. |
| `scripts/initialize-dentiapp-schema.sql` | **obsoleto** — choca con `002`; lo reemplaza la baseline. |
| `scripts/bootstrap-local.sh` | **obsoleto** — procedimiento previo (mover migraciones, esquema base viejo) reemplazado por el flujo de arriba. |
