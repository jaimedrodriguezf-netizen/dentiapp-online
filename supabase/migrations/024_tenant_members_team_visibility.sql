-- ============================================================================
-- 024: Visibilidad del equipo para admin y supervisor
-- ============================================================================
-- Medido en la base desplegada (2026-12-13): la unica policy de SELECT en
-- tenant_members era "Users can view their own memberships"
-- (USING user_id = auth.uid()). Efectos reales:
--
--   1. La pagina de equipo solo puede listar al propio usuario.
--   2. Una fila que el llamador no puede ver tampoco se puede actualizar ni
--      borrar: PostgreSQL aplica las policies de SELECT al escanear las filas
--      del UPDATE/DELETE. Con lo cual las policies de la 023 quedaban inertes
--      para cualquier fila ajena.
--
-- Se agrega la visibilidad del equipo completo para admin y supervisor del
-- tenant. El resto de los roles sigue viendo solo su propia fila.
-- ============================================================================

BEGIN;

DROP POLICY IF EXISTS "Admins and supervisors can view the team" ON public.tenant_members;
CREATE POLICY "Admins and supervisors can view the team"
  ON public.tenant_members
  FOR SELECT
  TO authenticated
  USING (public.current_role_in(tenant_id) IN ('admin', 'supervisor'));

COMMIT;

-- Verificacion esperada:
--   * admin del tenant ve todas las filas de su tenant
--   * doctor sigue viendo solo la propia
--   * admin puede actualizar la fila de otro miembro (la 023 ya lo permitia,
--     pero la visibilidad la bloqueaba antes de esta migracion)
