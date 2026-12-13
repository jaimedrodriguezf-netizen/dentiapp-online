-- ============================================================================
-- 022: Cerrar la auto-inscripcion en tenant_members y validar el rol asignable
-- ============================================================================
-- Estado de partida medido en la base desplegada (2026-12-13):
--
--   policy "Users can insert their own memberships" -> INSERT, WITH CHECK
--     (user_id = auth.uid())
--   triggers sobre tenant_members: ninguno
--
-- Es decir: cualquier cuenta registrada podia insertar una fila propia con el
-- tenant_id y el role que quisiera. Con `role = 'admin'` sobre otra clinica,
-- todas las policies del tipo `tenant_id IN (SELECT tenant_id FROM tenant_members
-- WHERE user_id = auth.uid())` le abren patients, dental_records, prescriptions y
-- audit_logs de esa clinica directamente por PostgREST, sin pasar por la app.
-- El proxy tampoco lo frena: su unica fuente de membresia es esta misma tabla.
--
-- En una arquitectura cerrada, este era el agujero principal: la puerta estaba
-- cerrada pero el registro de socios lo escribia el propio socio.
--
-- Ademas se endurece add_tenant_member_by_email, que validaba al llamador pero
-- insertaba p_role sin lista blanca, permitiendo a un supervisor crear admins.
-- ============================================================================

BEGIN;

-- 1. Helpers que consultan tenant_members sin RLS (evita recursion de policies).
CREATE OR REPLACE FUNCTION public.tenant_has_members(p_tenant_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (SELECT 1 FROM tenant_members WHERE tenant_id = p_tenant_id);
$$;

COMMENT ON FUNCTION public.tenant_has_members(UUID) IS
  'Indica si un tenant ya tiene algun miembro. Se usa en la policy de alta inicial: solo se puede entrar como admin a una clinica sin miembros.';

GRANT EXECUTE ON FUNCTION public.tenant_has_members(UUID) TO authenticated;

-- 2. Reemplazar la policy abierta.
--    Regla: un usuario puede insertar SU propia fila solo si
--      (a) el rol es admin (nadie entra a una clinica ajena con otro rol), y
--      (b) la clinica no tiene ningun miembro todavia (alta inicial).
--    Una clinica con miembros solo admite altas por add_tenant_member_by_email,
--    que si valida al llamador.
DROP POLICY IF EXISTS "Users can insert their own memberships" ON public.tenant_members;

DROP POLICY IF EXISTS "Users can create the first membership of an empty clinic" ON public.tenant_members;
CREATE POLICY "Users can create the first membership of an empty clinic"
  ON public.tenant_members
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND role = 'admin'
    AND NOT public.tenant_has_members(tenant_id)
  );

-- 3. add_tenant_member_by_email: lista blanca de roles y regla de quien asigna.
CREATE OR REPLACE FUNCTION public.add_tenant_member_by_email(p_slug text, p_email text, p_role text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tenant_id UUID;
  v_user_id UUID;
  v_caller_role TEXT;
BEGIN
  -- 1. Rol solicitado valido (lista blanca).
  IF p_role NOT IN ('admin', 'supervisor', 'doctor', 'nurse', 'receptionist') THEN
    RAISE EXCEPTION 'Rol inválido: %', p_role;
  END IF;

  -- 2. Obtener ID del tenant por el slug
  SELECT id INTO v_tenant_id FROM tenants WHERE slug = p_slug;
  IF v_tenant_id IS NULL THEN
    RAISE EXCEPTION 'Clínica no encontrada';
  END IF;

  -- 3. Verificar que el usuario que llama sea admin o supervisor en este tenant
  SELECT role INTO v_caller_role
  FROM tenant_members
  WHERE tenant_id = v_tenant_id AND user_id = auth.uid();

  IF v_caller_role IS NULL OR v_caller_role NOT IN ('admin', 'supervisor') THEN
    RAISE EXCEPTION 'No tienes autorización para gestionar el equipo de esta clínica';
  END IF;

  -- 4. Solo un admin crea admins.
  IF p_role = 'admin' AND v_caller_role <> 'admin' THEN
    RAISE EXCEPTION 'Solo un administrador puede asignar el rol de administrador';
  END IF;

  -- 5. Buscar el ID del usuario en auth.users por su email
  SELECT id INTO v_user_id FROM auth.users WHERE email = p_email;
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'El usuario con el correo % no está registrado en DentiApp Online', p_email;
  END IF;

  -- 6. Verificar si el usuario ya es miembro de la clínica
  IF EXISTS (
    SELECT 1 FROM tenant_members
    WHERE tenant_id = v_tenant_id AND user_id = v_user_id
  ) THEN
    RAISE EXCEPTION 'El usuario ya pertenece a esta clínica';
  END IF;

  -- 7. Insertar al nuevo miembro
  INSERT INTO tenant_members (tenant_id, user_id, role)
  VALUES (v_tenant_id, v_user_id, p_role);
END;
$function$;

-- Reafirmar los grants tras el CREATE OR REPLACE.
REVOKE ALL ON FUNCTION public.add_tenant_member_by_email(TEXT, TEXT, TEXT) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.add_tenant_member_by_email(TEXT, TEXT, TEXT) TO authenticated, service_role;

COMMIT;

-- ----------------------------------------------------------------------------
-- Verificacion esperada:
--   * como usuario autenticado, insertar una membresia en una clinica que ya
--     tiene miembros -> RLS la rechaza (42501)
--   * como usuario autenticado, insertar role <> 'admin' en una clinica vacia
--     -> rechazada
--   * como usuario autenticado, insertar role='admin' en su clinica recien
--     creada (sin miembros) -> permitida
--   * add_tenant_member_by_email con p_role invalido -> excepcion
-- ----------------------------------------------------------------------------
