-- ============================================================================
-- 019: Cerrar EXECUTE sobre funciones que anon hereda de PUBLIC
-- ============================================================================
-- La 018 revoco los privilegios directos de anon, pero Postgres concede EXECUTE
-- a PUBLIC (todos los roles) por defecto al crear cada funcion. anon hereda de
-- PUBLIC, asi que seguia pudiendo invocar 12 funciones del esquema, incluidas
-- book_appointment y record_booking_consent via /rest/v1/rpc.
--
-- Se revoca PUBLIC y se vuelve a conceder solo a los roles que la app usa con
-- sesion. Las funciones de trigger no las ejecuta nadie directamente.
-- ============================================================================

BEGIN;

-- 1. Ningun rol hereda EXECUTE por defecto.
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;

-- 2. La app llama sus RPC con sesion (authenticated) o con la service key.
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated, service_role;

-- 3. Las funciones de trigger solo corren como trigger: sin EXECUTE directo.
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prorettype = 'trigger'::regtype
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon, authenticated, PUBLIC', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;

COMMIT;

-- Verificacion esperada:
--   * has_function_privilege('anon', <cualquiera>, 'EXECUTE') -> false en public
--   * has_function_privilege('authenticated', 'public.book_appointment(...)', 'EXECUTE') -> true
--   * funciones de trigger: sin EXECUTE para anon ni authenticated
