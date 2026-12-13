-- ============================================================================
-- 021: Retirar los RPC de reserva publica que quedaron muertos
-- ============================================================================
-- La landing por clinica y la reserva publica se eliminaron (commit 26fc54d),
-- asi que book_appointment y record_booking_consent ya no tienen llamador.
--
-- Pero la 019 les concedio EXECUTE a `authenticated` por la via del grant masivo
-- a todas las funciones del esquema. Eso los dejo alcanzables por /rest/v1/rpc
-- desde cualquier cuenta con sesion: book_appointment acepta p_tenant_id como
-- parametro y no verifica pertenencia, asi que un usuario de una clinica podia
-- crear pacientes y turnos en otra. Con la arquitectura cerrada, el usuario
-- autenticado es la amenaza relevante, no el anonimo.
--
-- Se revoca sin borrar: si la reserva publica vuelve, se rediseña con un token
-- de reserva y validacion de origen. Las firmas se resuelven desde el catalogo
-- para no depender del orden de los argumentos.
-- ============================================================================

BEGIN;

DO $$
DECLARE
  r RECORD;
  v_count INT := 0;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig, p.proname
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prokind = 'f'
      AND p.proname IN ('book_appointment', 'record_booking_consent')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon, authenticated, PUBLIC', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
    RAISE NOTICE '021: EXECUTE restringido a service_role en %', r.proname;
    v_count := v_count + 1;
  END LOOP;
  IF v_count = 0 THEN
    RAISE WARNING '021: no se encontro ninguna funcion que revocar';
  END IF;
END $$;

COMMIT;

-- Verificacion: ninguna de las dos debe ser ejecutable por anon ni authenticated.
