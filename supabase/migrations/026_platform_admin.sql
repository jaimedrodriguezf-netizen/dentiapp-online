-- ============================================================================
-- 026: Superadmin de plataforma (administrador de todos los tenants)
-- ============================================================================
-- Definicion del usuario: `admin` es el responsable de una clinica, `supervisor`
-- es un rol mas, y el superadmin administra TODOS los tenants.
--
-- La tabla `platform_admins` ya existia con RLS activo y SIN policies: nadie
-- podia leerla desde la app, asi que el rol no estaba implementado en ninguna
-- parte del codigo.
--
-- Diseno elegido: el superadmin NO recibe privilegios transversales en RLS.
-- Entra a una clinica creando una membresia real de administrador, que se puede
-- revocar, y cada entrada y salida queda en audit_logs. Asi no hay que abrir
-- cada policy del esquema a `is_platform_admin()` —que seria una superficie
-- enorme y dificil de auditar— y el acceso queda acotado y con rastro.
-- ============================================================================

BEGIN;

-- 1. La app necesita saber si el usuario es superadmin: puede leer su propia fila.
DROP POLICY IF EXISTS "Platform admins can read their own record" ON public.platform_admins;
CREATE POLICY "Platform admins can read their own record"
  ON public.platform_admins
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- 2. Helper de verificacion (evita recursion y sirve para las funciones).
CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (SELECT 1 FROM platform_admins WHERE user_id = auth.uid());
$$;

COMMENT ON FUNCTION public.is_platform_admin() IS
  'Indica si el usuario autenticado es superadmin de plataforma.';

REVOKE ALL ON FUNCTION public.is_platform_admin() FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO authenticated, service_role;

-- 3. Entrar a una clinica como administrador (queda auditado).
CREATE OR REPLACE FUNCTION public.platform_admin_enter_tenant(p_tenant_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_slug TEXT;
  v_email TEXT;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501';
  END IF;

  SELECT slug INTO v_slug FROM tenants WHERE id = p_tenant_id;
  IF v_slug IS NULL THEN
    RAISE EXCEPTION 'Clínica no encontrada' USING ERRCODE = '23503';
  END IF;

  INSERT INTO tenant_members (tenant_id, user_id, role)
  VALUES (p_tenant_id, v_uid, 'admin')
  ON CONFLICT DO NOTHING;

  SELECT email INTO v_email FROM auth.users WHERE id = v_uid;

  INSERT INTO audit_logs (tenant_id, user_id, user_email, action, resource_type, resource_id, details)
  VALUES (p_tenant_id, v_uid, coalesce(v_email, 'desconocido'), 'platform_admin_enter', 'tenant', p_tenant_id::text,
          jsonb_build_object('slug', v_slug));
END;
$$;

-- 4. Salir de la clinica (revoca la membresia que creo la entrada).
CREATE OR REPLACE FUNCTION public.platform_admin_leave_tenant(p_tenant_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_email TEXT;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501';
  END IF;

  SELECT email INTO v_email FROM auth.users WHERE id = v_uid;

  DELETE FROM tenant_members
  WHERE tenant_id = p_tenant_id AND user_id = v_uid;

  INSERT INTO audit_logs (tenant_id, user_id, user_email, action, resource_type, resource_id, details)
  VALUES (p_tenant_id, v_uid, coalesce(v_email, 'desconocido'), 'platform_admin_leave', 'tenant', p_tenant_id::text, '{}'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.platform_admin_enter_tenant(UUID) FROM anon, PUBLIC;
REVOKE ALL ON FUNCTION public.platform_admin_leave_tenant(UUID) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.platform_admin_enter_tenant(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.platform_admin_leave_tenant(UUID) TO authenticated;

COMMIT;

-- Verificacion esperada:
--   * un usuario que no esta en platform_admins -> 42501 en enter/leave
--   * un superadmin -> queda como admin del tenant y con fila en audit_logs
--   * al salir, la membresia desaparece
