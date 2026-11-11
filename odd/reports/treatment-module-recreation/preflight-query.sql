-- ==============================================================================
-- PREFLIGHT METADATA QUERY: Treatment Module Clean Recreation
-- Strictly Read-Only. Returns a single JSONB summary document.
-- Fixed: Trigger timing decoder (BEFORE / INSTEAD_OF / AFTER)
-- Fixed: PUBLIC role representation (polroles = '{0}')
-- Safe to run via Supabase MCP execute_sql.
-- ==============================================================================

WITH target_tables AS (
  SELECT unnest(ARRAY[
    'treatment_plans',
    'treatment_plan_items',
    'dental_procedures',
    'clinical_evolutions'
  ]) AS table_name
),

-- 1. Table existence and exact counts (safely evaluated dynamically)
table_summary AS (
  SELECT
    tt.table_name,
    (to_regclass('public.' || quote_ident(tt.table_name)) IS NOT NULL) AS exists,
    CASE
      WHEN to_regclass('public.' || quote_ident(tt.table_name)) IS NOT NULL THEN
        COALESCE(
          (xpath('/row/cnt/text()', query_to_xml(format('SELECT count(*) as cnt FROM public.%I', tt.table_name), false, true, '')))[1]::text::bigint,
          0
        )
      ELSE NULL
    END AS exact_row_count,
    CASE
      WHEN to_regclass('public.' || quote_ident(tt.table_name)) IS NOT NULL THEN
        (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = to_regclass('public.' || quote_ident(tt.table_name)))
      ELSE NULL
    END AS rls_enabled
  FROM target_tables tt
),

-- 2. Columns definition for existing target tables
columns_summary AS (
  SELECT
    c.table_name,
    jsonb_agg(
      jsonb_build_object(
        'column_name', c.column_name,
        'data_type', c.data_type,
        'udt_name', c.udt_name,
        'is_nullable', c.is_nullable,
        'column_default', c.column_default
      ) ORDER BY c.ordinal_position
    ) AS columns
  FROM information_schema.columns c
  WHERE c.table_schema = 'public'
    AND c.table_name IN (SELECT table_name FROM target_tables)
  GROUP BY c.table_name
),

-- 3. Inbound and Outbound Foreign Keys
fks_summary AS (
  SELECT
    jsonb_agg(
      jsonb_build_object(
        'constraint_name', con.conname,
        'source_table', src.relname,
        'source_columns', (
          SELECT array_agg(att.attname ORDER BY u.ord)
          FROM unnest(con.conkey) WITH ORDINALITY AS u(attnum, ord)
          JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = u.attnum
        ),
        'target_table', tgt.relname,
        'target_columns', (
          SELECT array_agg(att.attname ORDER BY u.ord)
          FROM unnest(con.confkey) WITH ORDINALITY AS u(attnum, ord)
          JOIN pg_attribute att ON att.attrelid = con.confrelid AND att.attnum = u.attnum
        ),
        'on_delete', con.confdeltype,
        'on_update', con.confupdtype
      )
    ) AS foreign_keys
  FROM pg_constraint con
  JOIN pg_class src ON src.oid = con.conrelid
  JOIN pg_namespace nsp_src ON nsp_src.oid = src.relnamespace AND nsp_src.nspname = 'public'
  JOIN pg_class tgt ON tgt.oid = con.confrelid
  JOIN pg_namespace nsp_tgt ON nsp_tgt.oid = tgt.relnamespace AND nsp_tgt.nspname = 'public'
  WHERE con.contype = 'f'
    AND (src.relname IN (SELECT table_name FROM target_tables) OR tgt.relname IN (SELECT table_name FROM target_tables))
),

-- 4. Dependent Triggers on target tables (Timing decoder corrected)
triggers_summary AS (
  SELECT
    jsonb_agg(
      jsonb_build_object(
        'trigger_name', trg.tgname,
        'table_name', cls.relname,
        'function_name', proc.proname,
        'function_schema', nsp_p.nspname,
        'timing', CASE
          WHEN (trg.tgtype & 2) != 0 THEN 'BEFORE'
          WHEN (trg.tgtype & 64) != 0 THEN 'INSTEAD_OF'
          ELSE 'AFTER'
        END,
        'events', ARRAY[
          CASE WHEN (trg.tgtype & 4) != 0 THEN 'INSERT' END,
          CASE WHEN (trg.tgtype & 8) != 0 THEN 'DELETE' END,
          CASE WHEN (trg.tgtype & 16) != 0 THEN 'UPDATE' END
        ]
      )
    ) AS triggers
  FROM pg_trigger trg
  JOIN pg_class cls ON cls.oid = trg.tgrelid
  JOIN pg_namespace nsp_c ON nsp_c.oid = cls.relnamespace AND nsp_c.nspname = 'public'
  JOIN pg_proc proc ON proc.oid = trg.tgfoid
  JOIN pg_namespace nsp_p ON nsp_p.oid = proc.pronamespace
  WHERE cls.relname IN (SELECT table_name FROM target_tables)
    AND NOT trg.tgisinternal
),

-- 5. Dependent Views (objects that depend on target tables)
views_summary AS (
  SELECT
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'dependent_view', dep_cls.relname,
          'dependent_schema', dep_nsp.nspname,
          'target_table', tgt_cls.relname
        )
      ),
      '[]'::jsonb
    ) AS dependent_views
  FROM pg_depend dep
  JOIN pg_rewrite rw ON rw.oid = dep.objid
  JOIN pg_class dep_cls ON dep_cls.oid = rw.ev_class
  JOIN pg_namespace dep_nsp ON dep_nsp.oid = dep_cls.relnamespace
  JOIN pg_class tgt_cls ON tgt_cls.oid = dep.refobjid
  JOIN pg_namespace tgt_nsp ON tgt_nsp.oid = tgt_cls.relnamespace
  WHERE tgt_nsp.nspname = 'public'
    AND tgt_cls.relname IN (SELECT table_name FROM target_tables)
    AND dep_cls.relname NOT IN (SELECT table_name FROM target_tables)
    AND dep_cls.relkind IN ('v', 'm')
),

-- 6. RLS Policies on target tables (PUBLIC role oid 0 decoded correctly)
policies_summary AS (
  SELECT
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'table_name', cls.relname,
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
    ) AS rls_policies
  FROM pg_policy pol
  JOIN pg_class cls ON cls.oid = pol.polrelid
  JOIN pg_namespace nsp ON nsp.oid = cls.relnamespace AND nsp.nspname = 'public'
  WHERE cls.relname IN (SELECT table_name FROM target_tables)
),

-- 7. Effective Table Grants for anon, authenticated, service_role
grants_summary AS (
  SELECT
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'table_name', tt.table_name,
          'role', r.rolname,
          'select', has_table_privilege(r.rolname, 'public.' || quote_ident(tt.table_name), 'SELECT'),
          'insert', has_table_privilege(r.rolname, 'public.' || quote_ident(tt.table_name), 'INSERT'),
          'update', has_table_privilege(r.rolname, 'public.' || quote_ident(tt.table_name), 'UPDATE'),
          'delete', has_table_privilege(r.rolname, 'public.' || quote_ident(tt.table_name), 'DELETE')
        )
      ),
      '[]'::jsonb
    ) AS grants
  FROM target_tables tt
  CROSS JOIN (
    SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role')
  ) r
  WHERE to_regclass('public.' || quote_ident(tt.table_name)) IS NOT NULL
),

-- 8. Shared Functions definitions: update_storage_bytes, current_user_tenant_ids, evolve_treatment_items_atomic
shared_functions_summary AS (
  SELECT
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'function_name', p.proname,
          'schema', n.nspname,
          'security_definer', p.prosecdef,
          'language', l.lanname,
          'source_signature', pg_get_function_identity_arguments(p.oid),
          'definition', pg_get_functiondef(p.oid)
        )
      ),
      '[]'::jsonb
    ) AS shared_functions
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  JOIN pg_language l ON l.oid = p.prolang
  WHERE n.nspname = 'public'
    AND p.proname IN ('update_storage_bytes', 'current_user_tenant_ids', 'evolve_treatment_items_atomic')
)

SELECT jsonb_pretty(
  jsonb_build_object(
    'target_project_ref', 'hevqfjyimtjnxpxrxquy',
    'evaluated_at', NOW(),
    'tables', (
      SELECT jsonb_object_agg(
        ts.table_name,
        jsonb_build_object(
          'exists', ts.exists,
          'exact_row_count', ts.exact_row_count,
          'rls_enabled', ts.rls_enabled,
          'columns', COALESCE(cs.columns, '[]'::jsonb)
        )
      )
      FROM table_summary ts
      LEFT JOIN columns_summary cs ON cs.table_name = ts.table_name
    ),
    'foreign_keys', (SELECT COALESCE(foreign_keys, '[]'::jsonb) FROM fks_summary),
    'triggers', (SELECT COALESCE(triggers, '[]'::jsonb) FROM triggers_summary),
    'dependent_views', (SELECT dependent_views FROM views_summary),
    'rls_policies', (SELECT rls_policies FROM policies_summary),
    'grants', (SELECT grants FROM grants_summary),
    'shared_functions', (SELECT shared_functions FROM shared_functions_summary)
  )
) AS preflight_result;
