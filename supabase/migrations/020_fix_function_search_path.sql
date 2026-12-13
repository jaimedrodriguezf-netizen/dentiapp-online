-- ============================================================================
-- 020: Fijar search_path en las funciones SECURITY DEFINER
-- ============================================================================
-- Cierra el control `definer_fixed_search_path` de verify-security.sql.
--
-- Una funcion SECURITY DEFINER sin search_path fijo resuelve los nombres con el
-- search_path del llamador. Si un rol puede crear objetos en un esquema que
-- precede a public, puede colar una funcion o un operador con el mismo nombre y
-- ejecutarlo con los privilegios del dueno de la funcion.
--
-- Las firmas se resuelven desde el catalogo (oid::regprocedure) para no depender
-- del orden exacto de los argumentos.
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
      AND p.prosecdef
      AND p.proname IN ('book_appointment', 'add_tenant_member_by_email')
  LOOP
    EXECUTE format('ALTER FUNCTION %s SET search_path = public, pg_temp', r.sig);
    RAISE NOTICE '020: search_path fijado en %', r.proname;
    v_count := v_count + 1;
  END LOOP;
  IF v_count = 0 THEN
    RAISE WARNING '020: no se encontro ninguna funcion que fijar';
  END IF;
END $$;

COMMIT;

-- Verificacion: supabase/scripts/verify-security.sql debe devolver 8/8 PASS.
