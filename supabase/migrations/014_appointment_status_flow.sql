-- ============================================================================
-- 014: Estados de agenda sobre el modelo real (text + CHECK)
-- ============================================================================
-- Producción NO tiene el enum `public.appointment_status`: `appointments.status`
-- es `text` con el CHECK `appointments_status_check` (snapshot de producción,
-- 6 valores: scheduled, confirmed, in_progress, completed, cancelled, no_show).
--
-- Esta migración alinea ese CHECK con el flujo operativo de la app
-- (`APPOINTMENT_STATUSES`): traduce `in_progress` a `in_chair` (mismo concepto:
-- "en atención") y agrega `waiting_room`. Resultado: 7 valores.
--
-- ORDEN IMPORTANTE — el CHECK viejo NO admite 'in_chair', por lo que la
-- traducción no puede correr antes de soltar la constraint:
--   1) guardia: la columna debe ser text (no enum)
--   2) DROP CONSTRAINT IF EXISTS appointments_status_check
--   3) UPDATE in_progress -> in_chair   (traducción fiel, no descarte)
--   4) ADD CONSTRAINT con los 7 valores  (valida las filas ya traducidas)
-- Si el UPDATE se hiciera antes del DROP, PostgreSQL lo rechazaría con
-- "violates check constraint appointments_status_check".
--
-- Idempotente: DROP IF EXISTS + UPDATE acotado + ADD. Seguro de re-ejecutar.
-- No usa ALTER TYPE en ninguna forma.
-- ============================================================================

-- 1. Guardia: modelo esperado (text + CHECK), no un enum.
DO $$
DECLARE
  v_udt   text;
  v_count integer;
BEGIN
  SELECT c.udt_name INTO v_udt
  FROM information_schema.columns c
  WHERE c.table_schema = 'public'
    AND c.table_name   = 'appointments'
    AND c.column_name  = 'status';

  IF v_udt IS NULL THEN
    RAISE EXCEPTION '014: no existe public.appointments.status; aplicá antes la baseline 000.';
  END IF;

  IF v_udt <> 'text' THEN
    RAISE EXCEPTION
      '014: se esperaba appointments.status de tipo text (modelo text+CHECK real) y es "%". Abortando sin tocar nada: esta migración no convierte enums.',
      v_udt;
  END IF;

  SELECT count(*) INTO v_count
  FROM public.appointments
  WHERE status = 'in_progress';

  RAISE NOTICE '014: turnos con in_progress que se traducirán a in_chair: %', v_count;
END $$;

-- 2. Soltar el CHECK viejo (idempotente).
ALTER TABLE public.appointments
  DROP CONSTRAINT IF EXISTS appointments_status_check;

-- 3. Traducir el estado zombie al equivalente real.
--    Queda registrado: los turnos pasan a 'in_chair' de forma irreversible
--    (no hay forma de distinguirlos después de este UPDATE).
UPDATE public.appointments
   SET status = 'in_chair'
 WHERE status = 'in_progress';

-- 3b. Falla temprano y con mensaje claro si quedó algún estado desconocido.
DO $$
DECLARE
  v_bad integer;
BEGIN
  SELECT count(*) INTO v_bad
  FROM public.appointments
  WHERE status <> ALL (ARRAY[
    'scheduled', 'confirmed', 'waiting_room', 'in_chair',
    'completed', 'cancelled', 'no_show'
  ]);

  IF v_bad > 0 THEN
    RAISE EXCEPTION
      '014: % turno(s) con estados fuera de los 7 esperados; corregilos y reaplicá. La tabla quedó sin CHECK hasta que esta migración termine.',
      v_bad;
  END IF;
END $$;

-- 4. CHECK nuevo con los 7 valores del flujo operativo.
ALTER TABLE public.appointments
  ADD CONSTRAINT appointments_status_check
  CHECK (status = ANY (ARRAY[
    'scheduled'::text,
    'confirmed'::text,
    'waiting_room'::text,
    'in_chair'::text,
    'completed'::text,
    'cancelled'::text,
    'no_show'::text
  ]));
