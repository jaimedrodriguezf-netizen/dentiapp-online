-- ============================================================================
-- 014: Estados de agenda — alinear el enum con el flujo operativo real
-- ============================================================================
-- Contexto: la UI envía `in_progress` (AppointmentActions.tsx) y el flujo
-- objetivo exige `waiting_room` e `in_chair`. El enum solo conocía
-- scheduled|confirmed|completed|cancelled|no_show, así que el update fallaba
-- con "invalid input value for enum".
--
-- Decisión de diseño: se AGREGAN `waiting_room` e `in_chair`. NO se eliminan
-- `confirmed` ni `no_show`, porque existen filas históricas con esos valores y
-- eliminarlos del enum es destructivo sin aportar nada. El resultado es un
-- superconjunto compatible con el flujo objetivo.
--
-- Idempotente: seguro de re-ejecutar.
-- ============================================================================

ALTER TYPE public.appointment_status ADD VALUE IF NOT EXISTS 'waiting_room';
ALTER TYPE public.appointment_status ADD VALUE IF NOT EXISTS 'in_chair';

COMMENT ON TYPE public.appointment_status IS
  'Estados de turno. scheduled -> waiting_room -> in_chair -> completed. '
  'confirmed y no_show se conservan por compatibilidad con datos históricos.';
