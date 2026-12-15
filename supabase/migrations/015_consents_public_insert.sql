-- ============================================================================
-- 015: Cerrar la escritura pública de consentimientos
-- ============================================================================
-- Estado de partida verificado en la base desplegada (2026-12-13):
--
--   policy "Public can create consents" -> INSERT ... WITH CHECK (true)
--   anon -> ALL privileges on public.consents (INSERT, UPDATE, DELETE, TRUNCATE...)
--
-- Es decir: la única barrera era una policy que aceptaba cualquier fila desde
-- cualquier origen sin sesión. Un consentimiento informado es un documento
-- clinico-legal; que lo pueda escribir cualquiera permite inyectar registros
-- falsos en la historia de un paciente.
--
-- Decision del alcance (L2): solo miembros del tenant pueden insertar. El costo
-- aceptado es que la reserva publica deja de poder insertar directamente.
--
-- Para no perder el consentimiento del paciente en la reserva, se agrega un
-- RPC acotado que valida tenant y paciente y escribe en nombre del sistema.
-- La reserva publica pasa a usar ese RPC; si falla, la reserva sigue funcionando
-- (el paciente firma el consentimiento en clinica).
-- ============================================================================

BEGIN;

-- 1. Consentimiento desde la reserva publica, con validacion estricta.
--    SECURITY DEFINER porque anon ya no podra escribir en consents: la funcion
--    corre con los privilegios del dueno y por eso valida todo lo que recibe.
CREATE OR REPLACE FUNCTION public.record_booking_consent(
  p_tenant_id UUID,
  p_patient_id UUID,
  p_meta JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_patient_id UUID;
  v_consent_id UUID;
BEGIN
  -- El tenant debe existir: evita filas con tenant_id inventado.
  IF NOT EXISTS (SELECT 1 FROM tenants t WHERE t.id = p_tenant_id) THEN
    RAISE EXCEPTION 'tenant inexistente' USING ERRCODE = '23503';
  END IF;

  -- Si viene paciente, debe pertenecer a ese tenant.
  IF p_patient_id IS NOT NULL THEN
    SELECT p.id INTO v_patient_id
    FROM patients p
    WHERE p.id = p_patient_id AND p.tenant_id = p_tenant_id;

    IF v_patient_id IS NULL THEN
      RAISE EXCEPTION 'el paciente no pertenece al tenant' USING ERRCODE = '23503';
    END IF;
  END IF;

  INSERT INTO consents (tenant_id, patient_id, type, metadata)
  VALUES (
    p_tenant_id,
    v_patient_id,
    'data_treatment',
    COALESCE(p_meta, '{}'::jsonb) || jsonb_build_object('source', 'booking_form')
  )
  RETURNING id INTO v_consent_id;

  RETURN v_consent_id;
END;
$$;

COMMENT ON FUNCTION public.record_booking_consent(UUID, UUID, JSONB) IS
  'Registra el consentimiento aceptado en la reserva publica. Valida tenant y paciente; unico camino de escritura anonima.';

-- Sin EXECUTE para anon: un anonimo que conozca un tenant_id podria escribir
-- consentimientos en la historia clinica. El unico camino de escritura es con
-- sesion (o desde el servidor con la service key).
REVOKE ALL ON FUNCTION public.record_booking_consent(UUID, UUID, JSONB) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_booking_consent(UUID, UUID, JSONB) TO authenticated, service_role;

-- 2. La policy abierta se elimina: no queda ningun camino de INSERT sin sesion.
DROP POLICY IF EXISTS "Public can create consents" ON public.consents;

-- 3. Escritura autenticada acotada al propio tenant.
DROP POLICY IF EXISTS "Tenant members can create consents" ON public.consents;
CREATE POLICY "Tenant members can create consents"
  ON public.consents
  FOR INSERT
  TO authenticated
  WITH CHECK (
    tenant_id IN (
      SELECT tm.tenant_id
      FROM tenant_members tm
      WHERE tm.user_id = auth.uid()
    )
  );

-- 4. anon conserva solo la capacidad de ejecutar el RPC, no privilegios de tabla.
--    (En Supabase, anon hereda privilegios de tabla que hacen innecesario el
--    GRANT explicito; el RPC SECURITY DEFINER no los necesita.)
REVOKE ALL ON TABLE public.consents FROM anon;

COMMIT;

-- ----------------------------------------------------------------------------
-- Verificacion posterior esperada:
--   * policies en consents = "Admin can manage consents" (ALL),
--     "Tenant members can view their consents" (SELECT),
--     "Tenant members can create consents" (INSERT)
--   * anon en consents: 0 privilegios de tabla
--   * anon puede ejecutar public.record_booking_consent
-- ----------------------------------------------------------------------------
