-- ==============================================================================
-- PREREQUISITES METADATA QUERY: Treatment Module Clean Recreation (T7)
-- Target Project: dentiapp-online (ref: hevqfjyimtjnxpxrxquy, PostgreSQL 17)
-- Strictly Read-Only. Returns a single JSONB summary document.
-- NO DDL, NO DML, NO mutating function executions, NO patient/auth record disclosure.
-- Safe to execute directly via Supabase MCP execute_sql.
-- ==============================================================================

WITH

-- ------------------------------------------------------------------------------
-- 1. PUBLIC.TENANTS METADATA: GRANTS, RLS, POLICIES
-- ------------------------------------------------------------------------------
tenants_meta AS (
  SELECT
    (to_regclass('public.tenants') IS NOT NULL) AS table_exists,
    CASE WHEN to_regclass('public.tenants') IS NOT NULL THEN
      jsonb_build_object(
        'table_privileges_authenticated', jsonb_build_object(
          'select', has_table_privilege('authenticated', 'public.tenants', 'SELECT'),
          'insert', has_table_privilege('authenticated', 'public.tenants', 'INSERT'),
          'update', has_table_privilege('authenticated', 'public.tenants', 'UPDATE'),
          'delete', has_table_privilege('authenticated', 'public.tenants', 'DELETE')
        ),
        'column_update_privileges_authenticated', (
          SELECT jsonb_object_agg(
            att.attname,
            has_column_privilege('authenticated', 'public.tenants', att.attname, 'UPDATE')
          )
          FROM pg_attribute att
          WHERE att.attrelid = 'public.tenants'::regclass
            AND att.attnum > 0
            AND NOT att.attisdropped
        ),
        'rls_enabled', (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = 'public.tenants'::regclass),
        'force_rls_enabled', (SELECT c.relforcerowsecurity FROM pg_class c WHERE c.oid = 'public.tenants'::regclass),
        'policies', (
          SELECT COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'policy_name', pol.polname,
                'command', CASE pol.polcmd
                  WHEN 'r' THEN 'SELECT'
                  WHEN 'a' THEN 'INSERT'
                  WHEN 'w' THEN 'UPDATE'
                  WHEN 'd' THEN 'DELETE'
                  WHEN '*' THEN 'ALL'
                END,
                'roles', CASE
                  WHEN pol.polroles = '{0}'::oid[] THEN ARRAY['PUBLIC']
                  ELSE (
                    SELECT array_agg(COALESCE(r.rolname, 'PUBLIC'))
                    FROM unnest(pol.polroles) AS p_oid
                    LEFT JOIN pg_roles r ON r.oid = p_oid
                  )
                END,
                'using_expression', pg_get_expr(pol.polqual, pol.polrelid),
                'with_check_expression', pg_get_expr(pol.polwithcheck, pol.polrelid)
              )
            ),
            '[]'::jsonb
          )
          FROM pg_policy pol
          WHERE pol.polrelid = 'public.tenants'::regclass
        )
      )
    ELSE NULL END AS details
),

-- ------------------------------------------------------------------------------
-- 2. ENABLED TRIGGERS & INVOKED FUNCTIONS ON SENSITIVE FIXTURE TABLES
-- ------------------------------------------------------------------------------
fixture_tables_list AS (
  SELECT unnest(ARRAY[
    'public.tenants',
    'auth.users',
    'public.profiles',
    'public.tenant_members',
    'public.patients'
  ]) AS full_table_name
),

triggers_on_fixture_tables AS (
  SELECT
    ftl.full_table_name,
    CASE WHEN to_regclass(ftl.full_table_name) IS NOT NULL THEN
      COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'trigger_name', trg.tgname,
            'timing', CASE
              WHEN (trg.tgtype & 2) != 0 THEN 'BEFORE'
              WHEN (trg.tgtype & 64) != 0 THEN 'INSTEAD_OF'
              ELSE 'AFTER'
            END,
            'events', ARRAY[
              CASE WHEN (trg.tgtype & 4) != 0 THEN 'INSERT' END,
              CASE WHEN (trg.tgtype & 8) != 0 THEN 'DELETE' END,
              CASE WHEN (trg.tgtype & 16) != 0 THEN 'UPDATE' END
            ],
            'function_name', proc.proname,
            'function_schema', nsp_p.nspname,
            'function_security_definer', proc.prosecdef,
            'function_search_path', proc.proconfig,
            'function_source_signature', pg_get_function_identity_arguments(proc.oid),
            'function_definition', pg_get_functiondef(proc.oid)
          )
        ),
        '[]'::jsonb
      )
    ELSE '[]'::jsonb END AS triggers
  FROM fixture_tables_list ftl
  LEFT JOIN pg_class cls ON cls.oid = to_regclass(ftl.full_table_name)
  LEFT JOIN pg_trigger trg ON trg.tgrelid = cls.oid AND NOT trg.tgisinternal
  LEFT JOIN pg_proc proc ON proc.oid = trg.tgfoid
  LEFT JOIN pg_namespace nsp_p ON nsp_p.oid = proc.pronamespace
  GROUP BY ftl.full_table_name
),

-- ------------------------------------------------------------------------------
-- 3. FIXTURE TABLES CATALOG SCHEMA: REQUIRED COLUMNS, DEFAULTS, CHECKS, ENUMS
-- ------------------------------------------------------------------------------
fixture_table_schema AS (
  SELECT
    ftl.full_table_name,
    (to_regclass(ftl.full_table_name) IS NOT NULL) AS exists,
    CASE WHEN to_regclass(ftl.full_table_name) IS NOT NULL THEN
      jsonb_build_object(
        'columns', (
          SELECT jsonb_agg(
            jsonb_build_object(
              'column_name', col.column_name,
              'data_type', col.data_type,
              'udt_name', col.udt_name,
              'is_nullable', col.is_nullable,
              'is_required_no_default', (col.is_nullable = 'NO' AND col.column_default IS NULL),
              'column_default', col.column_default
            ) ORDER BY col.ordinal_position
          )
          FROM information_schema.columns col
          WHERE col.table_schema = split_part(ftl.full_table_name, '.', 1)
            AND col.table_name = split_part(ftl.full_table_name, '.', 2)
        ),
        'check_constraints', (
          SELECT COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'constraint_name', con.conname,
                'check_clause', pg_get_constraintdef(con.oid)
              )
            ),
            '[]'::jsonb
          )
          FROM pg_constraint con
          WHERE con.conrelid = to_regclass(ftl.full_table_name)
            AND con.contype = 'c'
        ),
        'foreign_keys', (
          SELECT COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'constraint_name', con.conname,
                'target_table', tgt.relname,
                'definition', pg_get_constraintdef(con.oid)
              )
            ),
            '[]'::jsonb
          )
          FROM pg_constraint con
          JOIN pg_class tgt ON tgt.oid = con.confrelid
          WHERE con.conrelid = to_regclass(ftl.full_table_name)
            AND con.contype = 'f'
        ),
        'enum_attributes', (
          SELECT COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'column_name', att.attname,
                'enum_type', typ.typname,
                'labels', (
                  SELECT array_agg(en.enumlabel ORDER BY en.enumsortorder)
                  FROM pg_enum en
                  WHERE en.enumtypid = typ.oid
                )
              )
            ),
            '[]'::jsonb
          )
          FROM pg_attribute att
          JOIN pg_type typ ON typ.oid = att.atttypid
          WHERE att.attrelid = to_regclass(ftl.full_table_name)
            AND typ.typtype = 'e'
        )
      )
    ELSE NULL END AS details
  FROM fixture_tables_list ftl
),

-- ------------------------------------------------------------------------------
-- 4. EXACT REHEARSAL FIXTURE COLLISION CHECKS (ZERO RECORD DISCLOSURE)
-- Tests whether any of our planned fixture IDs/slugs/emails already exist.
-- ------------------------------------------------------------------------------
planned_fixture_uuids AS (
  SELECT unnest(ARRAY[
    -- Tenants
    '10000000-0000-4000-8000-000000000001'::uuid,
    '20000000-0000-4000-8000-000000000002'::uuid,
    -- Auth Users
    'a0000000-0000-4000-8000-000000000001'::uuid,
    'b0000000-0000-4000-8000-000000000002'::uuid,
    -- Tenant Members
    'c0000000-0000-4000-8000-000000000001'::uuid,
    'c0000000-0000-4000-8000-000000000002'::uuid,
    -- Patients
    'e0000000-0000-4000-8000-000000000001'::uuid,
    'e0000000-0000-4000-8000-000000000002'::uuid,
    -- Treatment Plans & Items
    'f0000000-0000-4000-8000-000000000001'::uuid,
    'f0000000-0000-4000-8000-000000000011'::uuid,
    'f0000000-0000-4000-8000-000000000012'::uuid
  ]) AS test_uuid
),

planned_fixture_slugs AS (
  SELECT unnest(ARRAY[
    'test-alpha-rehearsal',
    'test-beta-rehearsal',
    'test-alpha-acceptance',
    'test-beta-acceptance',
    'test-alpha',
    'test-beta'
  ]) AS test_slug
),

planned_fixture_emails AS (
  SELECT unnest(ARRAY[
    'doctor.alpha@test.com',
    'doctor.beta@test.com'
  ]) AS test_email
),

planned_fixture_cedulas AS (
  SELECT unnest(ARRAY[
    '1711111111',
    '1722222222'
  ]) AS test_cedula
),

collision_checks AS (
  SELECT
    -- Tenant ID collisions
    (SELECT jsonb_agg(test_uuid) FROM planned_fixture_uuids WHERE EXISTS (SELECT 1 FROM public.tenants t WHERE t.id = test_uuid)) AS colliding_tenant_ids,
    -- Tenant Slug collisions
    (SELECT jsonb_agg(test_slug) FROM planned_fixture_slugs WHERE EXISTS (SELECT 1 FROM public.tenants t WHERE t.slug = test_slug)) AS colliding_tenant_slugs,
    -- Auth User ID collisions
    (SELECT jsonb_agg(test_uuid) FROM planned_fixture_uuids WHERE EXISTS (SELECT 1 FROM auth.users u WHERE u.id = test_uuid)) AS colliding_user_ids,
    -- Auth Email collisions
    (SELECT jsonb_agg(test_email) FROM planned_fixture_emails WHERE EXISTS (SELECT 1 FROM auth.users u WHERE u.email = test_email)) AS colliding_user_emails,
    -- Tenant Member ID collisions
    (SELECT jsonb_agg(test_uuid) FROM planned_fixture_uuids WHERE to_regclass('public.tenant_members') IS NOT NULL AND EXISTS (SELECT 1 FROM public.tenant_members tm WHERE tm.id = test_uuid)) AS colliding_member_ids,
    -- Patient ID collisions
    (SELECT jsonb_agg(test_uuid) FROM planned_fixture_uuids WHERE to_regclass('public.patients') IS NOT NULL AND EXISTS (SELECT 1 FROM public.patients p WHERE p.id = test_uuid)) AS colliding_patient_ids,
    -- Patient Cedula collisions
    (SELECT jsonb_agg(test_cedula) FROM planned_fixture_cedulas WHERE to_regclass('public.patients') IS NOT NULL AND EXISTS (SELECT 1 FROM public.patients p WHERE p.cedula = test_cedula)) AS colliding_patient_cedulas,
    -- Treatment Plan ID collisions (if exists)
    (SELECT jsonb_agg(test_uuid) FROM planned_fixture_uuids WHERE to_regclass('public.treatment_plans') IS NOT NULL AND EXISTS (SELECT 1 FROM public.treatment_plans tp WHERE tp.id = test_uuid)) AS colliding_plan_ids
),

-- ------------------------------------------------------------------------------
-- 5. MODULE HELPERS & FUNCTIONS TO BE DROPPED OR REPLACED
-- ------------------------------------------------------------------------------
module_helpers AS (
  SELECT
    jsonb_agg(
      jsonb_build_object(
        'name', p.proname,
        'schema', nsp.nspname,
        'oid', p.oid,
        'owner', r.rolname,
        'security_definer', p.prosecdef,
        'identity_arguments', pg_get_function_identity_arguments(p.oid),
        'dependent_triggers', (
          SELECT COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'trigger_name', trg.tgname,
                'table_name', cls.relname
              )
            ),
            '[]'::jsonb
          )
          FROM pg_trigger trg
          JOIN pg_class cls ON cls.oid = trg.tgrelid
          WHERE trg.tgfoid = p.oid
        )
      )
    ) AS existing_helpers
  FROM pg_proc p
  JOIN pg_namespace nsp ON nsp.oid = p.pronamespace
  JOIN pg_roles r ON r.oid = p.proowner
  WHERE nsp.nspname = 'public'
    AND p.proname IN (
      'evolve_treatment_items_atomic',
      'check_clinical_evolutions_coherence',
      'check_treatment_plan_coherence',
      'validate_treatment_plan_item_financials',
      'update_storage_bytes'
    )
)

-- ------------------------------------------------------------------------------
-- FINAL CONSOLIDATED JSON DOCUMENT
-- ------------------------------------------------------------------------------
SELECT jsonb_pretty(
  jsonb_build_object(
    'target_project_ref', 'hevqfjyimtjnxpxrxquy',
    'evaluated_at', NOW(),
    'tenants_metadata', (SELECT details FROM tenants_meta),
    'triggers_on_fixture_tables', (
      SELECT jsonb_object_agg(full_table_name, triggers)
      FROM triggers_on_fixture_tables
    ),
    'fixture_table_schemas', (
      SELECT jsonb_object_agg(full_table_name, details)
      FROM fixture_table_schema
      WHERE exists
    ),
    'fixture_collision_summary', (
      SELECT jsonb_build_object(
        'has_any_collision', (
          colliding_tenant_ids IS NOT NULL OR
          colliding_tenant_slugs IS NOT NULL OR
          colliding_user_ids IS NOT NULL OR
          colliding_user_emails IS NOT NULL OR
          colliding_member_ids IS NOT NULL OR
          colliding_patient_ids IS NOT NULL OR
          colliding_patient_cedulas IS NOT NULL OR
          colliding_plan_ids IS NOT NULL
        ),
        'details', jsonb_build_object(
          'colliding_tenant_ids', colliding_tenant_ids,
          'colliding_tenant_slugs', colliding_tenant_slugs,
          'colliding_user_ids', colliding_user_ids,
          'colliding_user_emails', colliding_user_emails,
          'colliding_member_ids', colliding_member_ids,
          'colliding_patient_ids', colliding_patient_ids,
          'colliding_patient_cedulas', colliding_patient_cedulas,
          'colliding_plan_ids', colliding_plan_ids
        )
      )
      FROM collision_checks
    ),
    'module_helpers_status', (SELECT COALESCE(existing_helpers, '[]'::jsonb) FROM module_helpers)
  )
) AS prerequisites_metadata;
