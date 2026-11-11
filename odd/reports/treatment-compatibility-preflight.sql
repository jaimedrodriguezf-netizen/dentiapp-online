-- ==============================================================================
-- PREFLIGHT INSPECTION SCRIPT: Treatment Plans Schema Compatibility
-- Remote TEST Project Reference: hevqfjyimtjnxpxrxquy
-- Target: public.treatment_plans & related tables
-- STRICTLY READ-ONLY: No modifications, DDL, or data mutations are executed.
-- ==============================================================================

-- 1. Verificación de existencia de tablas relevantes en el esquema público
SELECT 
  table_name,
  EXISTS (
    SELECT 1 
    FROM information_schema.tables 
    WHERE table_schema = 'public' 
      AND information_schema.tables.table_name = expected.table_name
  ) AS exists_in_db
FROM (
  VALUES 
    ('treatment_plans'),
    ('treatment_plan_items'),
    ('dental_procedures'),
    ('clinical_evolutions'),
    ('tenants'),
    ('patients'),
    ('dental_records'),
    ('tenant_members')
) AS expected(table_name);

-- 2. Inspección detallada de columnas existentes en public.treatment_plans
SELECT 
  ordinal_position,
  column_name,
  data_type,
  udt_name,
  is_nullable,
  column_default,
  character_maximum_length,
  numeric_precision,
  numeric_scale
FROM information_schema.columns
WHERE table_schema = 'public' 
  AND table_name = 'treatment_plans'
ORDER BY ordinal_position;

-- 3. Inspección detallada de columnas en public.treatment_plan_items (si ya existe)
SELECT 
  ordinal_position,
  column_name,
  data_type,
  udt_name,
  is_nullable,
  column_default
FROM information_schema.columns
WHERE table_schema = 'public' 
  AND table_name = 'treatment_plan_items'
ORDER BY ordinal_position;

-- 4. Inspección de restricciones (PK, FK, UNIQUE, CHECK) en public.treatment_plans
SELECT 
  con.conname AS constraint_name,
  CASE con.contype
    WHEN 'p' THEN 'PRIMARY KEY'
    WHEN 'f' THEN 'FOREIGN KEY'
    WHEN 'u' THEN 'UNIQUE'
    WHEN 'c' THEN 'CHECK'
    WHEN 't' THEN 'TRIGGER'
    ELSE con.contype::text
  END AS constraint_type,
  pg_get_constraintdef(con.oid, true) AS definition
FROM pg_constraint con
JOIN pg_class cls ON cls.oid = con.conrelid
JOIN pg_namespace nsp ON nsp.oid = cls.relnamespace
WHERE nsp.nspname = 'public'
  AND cls.relname = 'treatment_plans'
ORDER BY con.contype, con.conname;

-- 5. Verificación específica de la restricción uq_treatment_plans_id_tenant
SELECT 
  con.conname,
  con.contype,
  pg_get_constraintdef(con.oid) AS definition,
  EXISTS (
    SELECT 1 
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public' 
      AND t.relname = 'treatment_plans' 
      AND c.conname = 'uq_treatment_plans_id_tenant'
  ) AS uq_constraint_exists
FROM pg_constraint con
JOIN pg_class cls ON cls.oid = con.conrelid
JOIN pg_namespace nsp ON nsp.oid = cls.relnamespace
WHERE nsp.nspname = 'public'
  AND cls.relname = 'treatment_plans'
  AND con.conname = 'uq_treatment_plans_id_tenant';

-- 6. Índices existentes en public.treatment_plans y public.treatment_plan_items
SELECT 
  tablename,
  indexname,
  indexdef
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename IN ('treatment_plans', 'treatment_plan_items')
ORDER BY tablename, indexname;

-- 7. Triggers y funciones de trigger en public.treatment_plans
SELECT 
  trigger_name,
  event_manipulation,
  event_object_table,
  action_timing,
  action_orientation,
  action_statement
FROM information_schema.triggers
WHERE event_object_schema = 'public'
  AND event_object_table = 'treatment_plans'
ORDER BY trigger_name;

-- 8. Estado de RLS (Row Level Security) y políticas activas en public.treatment_plans
SELECT 
  cls.relname AS table_name,
  cls.relrowsecurity AS rls_enabled,
  cls.relforcerowsecurity AS rls_forced
FROM pg_class cls
JOIN pg_namespace nsp ON nsp.oid = cls.relnamespace
WHERE nsp.nspname = 'public'
  AND cls.relname IN ('treatment_plans', 'treatment_plan_items');

SELECT 
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual AS using_expression,
  with_check AS with_check_expression
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('treatment_plans', 'treatment_plan_items')
ORDER BY tablename, policyname;

-- 9. Verificación de existencia de la función helper current_user_tenant_ids()
SELECT 
  p.proname AS function_name,
  n.nspname AS schema_name,
  pg_get_functiondef(p.oid) AS definition,
  p.prosecdef AS is_security_definer
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname = 'current_user_tenant_ids';

-- 10. Historial de migraciones aplicadas en el proyecto remoto
SELECT 
  version,
  name,
  applied_at
FROM supabase_migrations.schema_migrations
WHERE version LIKE '%treatment%' 
   OR name LIKE '%treatment%'
   OR version >= '20260627160000'
ORDER BY version DESC;

-- 11. Diagnóstico de volumen de datos y uso de columnas legacy en public.treatment_plans
SELECT 
  COUNT(*) AS total_rows,
  COUNT(dental_record_id) AS rows_with_dental_record_id,
  COUNT(description) AS rows_with_description,
  COUNT(total_cost) AS rows_with_total_cost,
  COUNT(CASE WHEN total_cost > 0 THEN 1 END) AS rows_with_positive_total_cost,
  COUNT(items) AS rows_with_items,
  COUNT(CASE WHEN items IS NOT NULL AND jsonb_array_length(CASE WHEN jsonb_typeof(items) = 'array' THEN items ELSE '[]'::jsonb END) > 0 THEN 1 END) AS rows_with_nonempty_items,
  COUNT(dentist_id) AS rows_with_dentist_id
FROM public.treatment_plans;
