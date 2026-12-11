-- ============================================================================
-- Verificación de salud del esquema — DentiApp
-- ============================================================================
-- Ejecutar SIEMPRE en local o staging. Es de solo lectura: no modifica nada.
--
--   npx supabase start
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" \
--        -f supabase/scripts/verify-schema-health.sql
--
-- Cada bloque imprime un diagnóstico legible, no un volcado de filas.
-- ============================================================================

\echo ''
\echo '=========== 1. CHECK DE appointments.status (014: 7 valores) ==========='
-- El modelo real de producción es text + CHECK, no un enum. Se leen los valores
-- de la definición del constraint `appointments_status_check` y se comparan con
-- los 7 esperados. No se usa enum_range ni public.appointment_status.
WITH c AS (
  SELECT pg_get_constraintdef(oid) AS def
  FROM pg_constraint
  WHERE conrelid = 'public.appointments'::regclass
    AND conname  = 'appointments_status_check'
), vals AS (
  SELECT COALESCE(array_agg(m[1] ORDER BY m[1]), ARRAY[]::text[]) AS estados
  FROM c, regexp_matches(c.def, '''([a-z_]+)''', 'g') AS m
)
SELECT
  (SELECT count(*) FROM c) AS constraints,
  array_length(estados, 1) AS valores,
  estados,
  CASE WHEN estados = ARRAY[
         'cancelled','completed','confirmed','in_chair','no_show','scheduled','waiting_room'
       ]
       THEN 'OK'
       ELSE 'FALLA — se esperaban los 7 estados' END AS diagnostico
FROM vals;

\echo '--- tipo de la columna y turnos in_progress residuales (deben ser text / 0) ---'
SELECT data_type, udt_name
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name   = 'appointments'
  AND column_name  = 'status';

SELECT count(*) AS turnos_in_progress
FROM public.appointments
WHERE status = 'in_progress';

\echo ''
\echo '=========== 2. TABLAS QUE EL CÓDIGO USA: ¿EXISTEN? ==========='
WITH esperadas(tabla) AS (
  VALUES
    -- núcleo
    ('tenants'), ('tenant_members'), ('patients'), ('appointments'),
    ('dental_records'), ('odontogram_teeth'), ('prescriptions'), ('periodontograms'),
    ('consents'), ('audit_logs'), ('treatment_sessions'),
    ('nursing_notes'), ('role_permissions'), ('operating_hours'),
    -- OJO: profiles, vital_signs y stomatognathic_exam se sacaron de la lista.
    -- Verificado con COUNT(*) y en todos los schemas: NO existen en producción
    -- (el proyecto tiene 24 tablas en public). El código las usa (p. ej.
    -- src/app/(tenant)/[slug]/nursing/actions.ts), pero eso es drift real entre
    -- repo y base, no algo que la baseline pueda crear. Ver supabase/README.md.
    -- las que el análisis de brecha marcó con DRIFT (sin migración en el repo)
    ('treatment_plans'), ('clinical_evolutions'), ('dental_procedures'), ('icd10_codes')
)
SELECT
  e.tabla,
  CASE WHEN c.relname IS NULL THEN '❌ FALTA' ELSE '✅ existe' END AS estado
FROM esperadas e
LEFT JOIN pg_class c
       ON c.relname = e.tabla
      AND c.relnamespace = 'public'::regnamespace
      AND c.relkind = 'r'
ORDER BY (c.relname IS NULL) DESC, e.tabla;

\echo ''
\echo '=========== 3. RPC QUE EL CÓDIGO LLAMA: ¿EXISTEN? ==========='
SELECT
  p.proname AS funcion,
  CASE WHEN p.proname IS NULL THEN '❌ FALTA' ELSE '✅ existe' END AS estado
FROM (VALUES ('evolve_treatment_items_atomic'), ('book_appointment')) AS esp(nombre)
LEFT JOIN pg_proc p
       ON p.proname = esp.nombre
      AND p.pronamespace = 'public'::regnamespace;

\echo ''
\echo '=========== 4. TABLAS SIN RLS ACTIVADO (debería estar vacío) ==========='
SELECT c.relname AS tabla_sin_rls
FROM pg_class c
WHERE c.relnamespace = 'public'::regnamespace
  AND c.relkind = 'r'
  AND NOT c.relrowsecurity
ORDER BY 1;

\echo ''
\echo '=========== 5. TABLAS CON RLS PERO SIN NINGUNA POLICY ==========='
SELECT c.relname AS tabla_rls_sin_policy
FROM pg_class c
WHERE c.relnamespace = 'public'::regnamespace
  AND c.relkind = 'r'
  AND c.relrowsecurity
  AND NOT EXISTS (SELECT 1 FROM pg_policies p WHERE p.tablename = c.relname AND p.schemaname = 'public')
ORDER BY 1;

\echo ''
\echo '=========== 6. POLICIES PERMISIVAS (WITH CHECK true) ==========='
SELECT tablename, policyname, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND (
    coalesce(with_check, '') IN ('true', '(true)')
    OR coalesce(qual, '') IN ('true', '(true)')
  )
ORDER BY tablename, policyname;

\echo ''
\echo '=========== 7. TABLAS DE NEGOCIO SIN tenant_id ==========='
WITH con_tenant AS (
  SELECT c.relname
  FROM pg_class c
  JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND a.attnum > 0
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
)
SELECT c.relname AS tabla_sin_tenant_id
FROM pg_class c
WHERE c.relnamespace = 'public'::regnamespace
  AND c.relkind = 'r'
  AND c.relname NOT IN (SELECT relname FROM con_tenant)
  AND c.relname NOT IN ('profiles', 'platform_admins', 'schema_migrations', 'spatial_ref_sys')
ORDER BY 1;

\echo ''
\echo '=========== 8. ESTADOS REALES EN appointments ==========='
SELECT status::text AS estado, count(*) AS turnos
FROM public.appointments
GROUP BY 1
ORDER BY 2 DESC;

\echo ''
\echo '=========== 9. MIGRACIONES REGISTRADAS ==========='
SELECT version, name
FROM supabase_migrations.schema_migrations
ORDER BY version;

\echo ''
\echo '=========== 10. COLUMNAS DE INMUTABILIDAD DEL 033 (F1) ==========='
SELECT a.attname AS columna, '✅' AS estado
FROM pg_attribute a
WHERE a.attrelid = 'public.dental_records'::regclass
  AND a.attname IN ('status', 'signed_at', 'signed_by', 'valid_from', 'valid_until', 'is_initial_snapshot')
  AND a.attnum > 0;

\echo '(si el bloque 10 no imprime filas, F1 no está implementada: es lo esperado hoy)'
