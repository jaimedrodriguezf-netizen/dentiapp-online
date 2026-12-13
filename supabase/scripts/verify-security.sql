-- ============================================================================
-- verify-security.sql — Chequeo reejecutable de la postura de seguridad
-- ============================================================================
-- Solo lectura. No modifica nada: se puede correr tantas veces como se quiera,
-- en local o contra el entorno desplegado.
--
-- Como correrlo:
--   psql "$DATABASE_URL" -f supabase/scripts/verify-security.sql
--   supabase db execute --file supabase/scripts/verify-security.sql
--   o pegarlo en el editor SQL del panel de Supabase.
--
-- La última consulta devuelve la tabla de resultados: una fila por control con
-- estado PASS / FAIL / WARN. Un FAIL es una regresion de seguridad. Un WARN es
-- algo que existe a proposito o que conviene revisar a mano.
--
-- Para que sirve: despues de cada migracion, o antes de una revision humana,
-- en vez de volver a escribir a mano las mismas consultas de auditoria.
-- ============================================================================

WITH
-- Tablas que hoy tienen RLS sin policies a proposito (deny-all para no-service).
intencionales_sin_policy(nombre) AS (
  VALUES ('platform_admins')
),

rls_sin_policy AS (
  SELECT c.relname
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind = 'r'
    AND c.relrowsecurity
    AND NOT EXISTS (
      SELECT 1 FROM pg_policies p
      WHERE p.schemaname = 'public' AND p.tablename = c.relname
    )
    AND c.relname NOT IN (SELECT nombre FROM intencionales_sin_policy)
),

tablas_sin_rls AS (
  SELECT c.relname
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind = 'r'
    AND NOT c.relrowsecurity
),

policies_publicas AS (
  SELECT tablename, policyname
  FROM pg_policies
  WHERE schemaname = 'public'
    AND ('public' = ANY (roles) OR 'anon' = ANY (roles))
),

funciones_trigger_invocables AS (
  SELECT p.proname
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.prorettype = 'trigger'::regtype
    AND (has_function_privilege('anon', p.oid, 'EXECUTE')
         OR has_function_privilege('authenticated', p.oid, 'EXECUTE'))
),

definer_search_path_mutable AS (
  SELECT p.proname
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.prosecdef
    AND p.prokind = 'f'
    AND NOT EXISTS (
      SELECT 1 FROM unnest(coalesce(p.proconfig, ARRAY[]::text[])) AS cfg
      WHERE cfg LIKE 'search_path=%'
    )
),

-- Los controles. Cada uno: id, descripcion, esperado, obtenido, estado.
controles AS (

  SELECT
    'anon_table_privileges'::text AS id,
    'anon sin privilegios de tabla en public'::text AS control,
    '0'::text AS esperado,
    (SELECT count(*)::text
       FROM information_schema.role_table_grants
      WHERE table_schema = 'public' AND grantee = 'anon') AS obtenido
  UNION ALL
  SELECT
    'anon_function_execute',
    'anon sin EXECUTE sobre funciones de public',
    '0',
    (SELECT count(*)::text
       FROM pg_proc p
       JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.prokind = 'f'
        AND has_function_privilege('anon', p.oid, 'EXECUTE'))
  UNION ALL
  SELECT
    'policies_reaching_anon',
    'Ninguna policy alcanza a public/anon',
    '0',
    (SELECT count(*)::text FROM policies_publicas)
  UNION ALL
  SELECT
    'tables_without_rls',
    'Toda tabla de public tiene RLS',
    '0',
    (SELECT count(*)::text FROM tablas_sin_rls)
  UNION ALL
  SELECT
    'rls_without_policy',
    'Toda tabla con RLS tiene al menos una policy',
    '0',
    (SELECT count(*)::text FROM rls_sin_policy)
  UNION ALL
  SELECT
    'trigger_functions_not_callable',
    'Las funciones de trigger no se invocan por RPC',
    '0',
    (SELECT count(*)::text FROM funciones_trigger_invocables)
  UNION ALL
  SELECT
    'definer_fixed_search_path',
    'Toda SECURITY DEFINER fija search_path',
    '0',
    (SELECT count(*)::text FROM definer_search_path_mutable)
  UNION ALL
  SELECT
    'authenticated_keeps_access',
    'authenticated conserva acceso a las tablas de negocio',
    '>0',
    (SELECT count(*)::text
       FROM information_schema.role_table_grants
      WHERE table_schema = 'public' AND grantee = 'authenticated')
)

SELECT
  c.id,
  c.control,
  c.esperado,
  c.obtenido,
  CASE
    WHEN c.esperado = c.obtenido THEN 'PASS'
    WHEN c.esperado = '>0' AND c.obtenido NOT IN ('0', '') THEN 'PASS'
    ELSE 'FAIL'
  END AS estado,
  CASE
    WHEN c.id = 'rls_without_policy' THEN
      (SELECT string_agg(relname, ', ') FROM rls_sin_policy)
    WHEN c.id = 'tables_without_rls' THEN
      (SELECT string_agg(relname, ', ') FROM tablas_sin_rls)
    WHEN c.id = 'policies_reaching_anon' THEN
      (SELECT string_agg(tablename || '.' || policyname, ', ') FROM policies_publicas)
    WHEN c.id = 'trigger_functions_not_callable' THEN
      (SELECT string_agg(proname, ', ') FROM funciones_trigger_invocables)
    WHEN c.id = 'definer_fixed_search_path' THEN
      (SELECT string_agg(proname, ', ') FROM definer_search_path_mutable)
    ELSE NULL
  END AS detalle
FROM controles c
ORDER BY
  CASE WHEN c.esperado = c.obtenido THEN 1
       WHEN c.esperado = '>0' AND c.obtenido NOT IN ('0', '') THEN 1
       ELSE 0 END,
  c.id;
