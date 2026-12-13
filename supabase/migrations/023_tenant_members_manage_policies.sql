-- ============================================================================
-- 023: Politicas de gestion de equipo en tenant_members
-- ============================================================================
-- Estado medido en la base desplegada (2026-12-13): tenant_members solo tenia
-- policies de SELECT e INSERT. Sin UPDATE ni DELETE, updateMemberRole y
-- removeMember afectaban 0 filas sin devolver error: la gestion de equipo de la
-- app era un no-op silencioso.
--
-- Se agregan las dos policies que faltan, con el mismo criterio que ya aplica
-- settings/actions.ts:
--   * admin     -> gestiona a cualquiera
--   * supervisor -> gestiona a miembros que NO son admin (no crea, no degrada
--                   ni expulsa admins)
--
-- La consulta del rol del llamador va por una funcion SECURITY DEFINER para no
-- disparar la recursion de policies sobre la propia tabla.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.current_role_in(p_tenant_id UUID)
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT role FROM tenant_members
  WHERE tenant_id = p_tenant_id AND user_id = auth.uid()
  LIMIT 1;
$$;

COMMENT ON FUNCTION public.current_role_in(UUID) IS
  'Rol del usuario autenticado en el tenant indicado, o NULL si no es miembro. Bypassa RLS para evitar recursion.';

GRANT EXECUTE ON FUNCTION public.current_role_in(UUID) TO authenticated;

DROP POLICY IF EXISTS "Admins and supervisors can update members" ON public.tenant_members;
CREATE POLICY "Admins and supervisors can update members"
  ON public.tenant_members
  FOR UPDATE
  TO authenticated
  USING (
    public.current_role_in(tenant_id) = 'admin'
    OR (public.current_role_in(tenant_id) = 'supervisor' AND role <> 'admin')
  )
  WITH CHECK (
    public.current_role_in(tenant_id) = 'admin'
    OR (public.current_role_in(tenant_id) = 'supervisor' AND role <> 'admin')
  );

DROP POLICY IF EXISTS "Admins and supervisors can delete members" ON public.tenant_members;
CREATE POLICY "Admins and supervisors can delete members"
  ON public.tenant_members
  FOR DELETE
  TO authenticated
  USING (
    public.current_role_in(tenant_id) = 'admin'
    OR (public.current_role_in(tenant_id) = 'supervisor' AND role <> 'admin')
  );

COMMIT;

-- Verificacion esperada:
--   * admin del tenant actualiza la fila de un doctor -> 1 fila
--   * usuario que no es miembro -> 0 filas
--   * supervisor intentando tocar una fila de admin -> 0 filas
