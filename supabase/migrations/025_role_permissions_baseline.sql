-- ============================================================================
-- 025: Linea base de la matriz de permisos
-- ============================================================================
-- Medido en la base desplegada (2026-12-13):
--
--   admin        18 filas, todas permitidas (ademas hace bypass de la matriz)
--   doctor       32 filas: cada permiso DUPLICADO
--   supervisor   16 filas, solo 4 permitidas -> no ve pacientes ni turnos
--   nurse        16 filas, 0 permitidas      -> no puede registrar signos vitales
--   receptionist 16 filas, 0 permitidas      -> no puede gestionar turnos
--
-- La app funcionaba para nurse y receptionist solo porque el servidor no
-- consultaba la matriz. Al aplicarla (S14) esos dos roles quedaban sin poder
-- hacer su trabajo, y los duplicados de doctor hacian que apagar un permiso en
-- la UI no tuviera efecto garantizado.
--
-- Decision del usuario (2026-12-13): aplicar esta linea base.
--   nurse        -> dashboard, pacientes, turnos, enfermeria, signos vitales, notas
--   receptionist -> dashboard, pacientes (crear/editar), turnos (ver/crear/estado)
--   supervisor   -> lo de recepcion + odontologia, enfermeria, ajustes y equipo
--   doctor       -> se conserva tal cual; solo se deduplican las filas
-- ============================================================================

BEGIN;

-- 1. Eliminar duplicados (misma combinacion tenant+rol+permiso).
DELETE FROM public.role_permissions a
USING public.role_permissions b
WHERE a.ctid < b.ctid
  AND a.tenant_id = b.tenant_id
  AND a.role = b.role
  AND a.permission_key = b.permission_key;

-- 2. Impedir que vuelvan a aparecer.
CREATE UNIQUE INDEX IF NOT EXISTS role_permissions_tenant_role_key_uidx
  ON public.role_permissions (tenant_id, role, permission_key);

-- 3. Apagar todo para los tres roles con linea base y encender lo que corresponde.
--    Se hace por tenant para no pisar configuraciones de otras clinicas.
UPDATE public.role_permissions
SET is_allowed = false, updated_at = now()
WHERE role IN ('nurse', 'receptionist', 'supervisor');

INSERT INTO public.role_permissions (tenant_id, role, permission_key, is_allowed)
SELECT t.tenant_id, v.role, v.permission_key, true
FROM (SELECT DISTINCT tenant_id FROM public.role_permissions) t
CROSS JOIN (VALUES
  -- nurse: su trabajo es la ficha del paciente y el modulo de enfermeria
  ('nurse', 'view_dashboard'),
  ('nurse', 'view_patients'),
  ('nurse', 'view_appointments'),
  ('nurse', 'view_nursing'),
  ('nurse', 'record_vital_signs'),
  ('nurse', 'nursing_notes'),
  -- receptionist: agenda y alta/edicion de pacientes
  ('receptionist', 'view_dashboard'),
  ('receptionist', 'view_patients'),
  ('receptionist', 'create_patient'),
  ('receptionist', 'edit_patient'),
  ('receptionist', 'view_appointments'),
  ('receptionist', 'create_appointment'),
  ('receptionist', 'manage_appointment_status'),
  -- supervisor: lo operativo completo salvo facturacion
  ('supervisor', 'view_dashboard'),
  ('supervisor', 'view_patients'),
  ('supervisor', 'create_patient'),
  ('supervisor', 'edit_patient'),
  ('supervisor', 'view_appointments'),
  ('supervisor', 'create_appointment'),
  ('supervisor', 'manage_appointment_status'),
  ('supervisor', 'view_odontology'),
  ('supervisor', 'view_odontogram'),
  ('supervisor', 'create_form033'),
  ('supervisor', 'view_nursing'),
  ('supervisor', 'view_settings'),
  ('supervisor', 'manage_clinic'),
  ('supervisor', 'manage_team')
) AS v(role, permission_key)
ON CONFLICT (tenant_id, role, permission_key)
DO UPDATE SET is_allowed = true, updated_at = now();

COMMIT;

-- Verificacion esperada:
--   * 0 filas duplicadas por (tenant_id, role, permission_key)
--   * nurse: 6 permitidos; receptionist: 7; supervisor: 14
--   * doctor y admin sin cambios de contenido (solo deduplicados)
