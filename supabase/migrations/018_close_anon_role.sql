-- ============================================================================
-- 018: Cerrar el rol anon por completo en el esquema public
-- ============================================================================
-- Decision de alcance (L3 del documento de revision): no hay enlaces publicos.
-- La landing por tenant, la reserva y el consentimiento publico no se difunden,
-- asi que la superficie anonima no tiene consumidor real.
--
-- Estado de partida verificado (2026-12-13): `anon` conserva los 7 privilegios de
-- tabla en practicamente todo el esquema (patients, dental_records, audit_logs,
-- clinical_evolutions, odontogram_teeth, ...). RLS era la unica barrera, y varias
-- policies tienen rol `public`, es decir: aplican tambien a anon. Funcionaban solo
-- porque `auth.uid()` es NULL para anon. Una policy equivocada en cualquier tabla
-- futura la habria dejado abierta.
--
-- Ademas, la anon key viaja en el bundle de cualquier pagina publica (/login, /),
-- asi que la API REST queda alcanzable sin necesidad de enlaces. Cerrar el rol es
-- lo que convierte "RLS es la unica barrera" en "la puerta no existe".
--
-- Estrategia: NO se borran policies. Se les quita anon con ALTER POLICY ... TO
-- authenticated, de modo que los usuarios con sesion conservan exactamente el
-- comportamiento actual. Despues se revocan los privilegios de tabla y de
-- funcion del rol anon.
-- ============================================================================

BEGIN;

-- 1. Toda policy que hoy aplica a `public` pasa a aplicarse solo a `authenticated`.
DO $$
DECLARE
  r RECORD;
  v_count INT := 0;
BEGIN
  FOR r IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND 'public' = ANY (roles)
  LOOP
    EXECUTE format('ALTER POLICY %I ON %I.%I TO authenticated',
                   r.policyname, r.schemaname, r.tablename);
    v_count := v_count + 1;
  END LOOP;
  RAISE NOTICE '018: % policies reasignadas de public a authenticated', v_count;
END $$;

-- 2. La lectura publica de horarios de atencion existia solo para la landing.
--    Se elimina: su equivalente para miembros del tenant ya existe.
DROP POLICY IF EXISTS "Public can view operating hours" ON public.operating_hours;

-- 3. Sin privilegios de tabla ni de secuencia para anon.
--    (USAGE sobre el esquema se conserva: no habilita nada por si solo y lo usa
--    PostgREST para responder con un error claro en vez de uno de permisos.)
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;

-- 4. Sin privilegios para invocar funciones del esquema.
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon;

-- 5. Las funciones de trigger no las ejecuta nadie directamente. Se quitan a
--    anon y a authenticated para que no aparezcan como RPC en /rest/v1/rpc.
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig, p.proname
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prorettype = 'trigger'::regtype
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon, authenticated', r.sig);
  END LOOP;
END $$;

COMMIT;

-- ----------------------------------------------------------------------------
-- Verificacion posterior esperada:
--   * has_table_privilege('anon', 'public.tenants', 'SELECT') -> false
--   * has_table_privilege('authenticated', 'public.patients', 'SELECT') -> true
--   * pg_policies en public: ninguna policy con rol `public` o `anon`
--   * la app autenticada sigue funcionando (mismas policies, solo sin anon)
--
-- Efecto aceptado: /[slug] (landing por tenant), la reserva publica y el
-- consentimiento publico dejan de funcionar. Si en el futuro se retoma la
-- reserva, hay que redisenar el acceso publico con endpoints acotados, no
-- reabriendo el rol anon.
-- ----------------------------------------------------------------------------
