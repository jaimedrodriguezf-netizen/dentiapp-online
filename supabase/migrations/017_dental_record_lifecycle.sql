-- ============================================================================
-- 017: Ciclo de vida del registro clinico (cierre y vigencia) + congelamiento
--      del odontograma de la evaluacion inicial
-- ============================================================================
-- Estado de partida verificado en la base desplegada (2026-12-13):
--
--   `dental_records` no distingue una evaluacion inicial abierta de una cerrada,
--   no guarda quien la firmo ni su vigencia, y `odontogram_teeth` acepta
--   UPDATE/DELETE sin importar el estado del registro. La app borraba y
--   reinsertaba todas las piezas en cada guardado, destruyendo la historia
--   clinica (S6).
--
-- Decision del alcance (L4): F1 completo (T6+T7+T8). Esta migracion aporta las
-- columnas de ciclo de vida (S5, S8) y el trigger que rechaza escrituras sobre
-- el odontograma de un registro cerrado (S7). La escritura por diferencia vive
-- en `odontology/actions.ts` + `odontology/odontogramSync.ts`.
--
-- Esta migracion es aditiva: no borra ni reescribe filas existentes.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Columnas de ciclo de vida (S5)
-- ----------------------------------------------------------------------------
--   status              open | signed_locked
--   signed_at/by        cierre y firma de la evaluacion inicial
--   valid_from/until    vigencia del Formulario 033 (al vencer se abre uno nuevo)
--   is_initial_snapshot marca el odontograma congelado de la evaluacion inicial
-- ----------------------------------------------------------------------------
ALTER TABLE public.dental_records
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'open';

ALTER TABLE public.dental_records
  ADD COLUMN IF NOT EXISTS signed_at TIMESTAMPTZ;

ALTER TABLE public.dental_records
  ADD COLUMN IF NOT EXISTS signed_by UUID;

ALTER TABLE public.dental_records
  ADD COLUMN IF NOT EXISTS valid_from DATE;

ALTER TABLE public.dental_records
  ADD COLUMN IF NOT EXISTS valid_until DATE;

ALTER TABLE public.dental_records
  ADD COLUMN IF NOT EXISTS is_initial_snapshot BOOLEAN NOT NULL DEFAULT false;

-- Dominio cerrado del estado: se agrega como constraint nombrada para poder
-- detectarla (Postgres no soporta ADD CONSTRAINT IF NOT EXISTS).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'dental_records'
      AND c.conname = 'dental_records_status_check'
  ) THEN
    ALTER TABLE public.dental_records
      ADD CONSTRAINT dental_records_status_check
      CHECK (status IN ('open', 'signed_locked'));
  END IF;
END $$;

-- Firma: traza del usuario que cerro la evaluacion inicial. ON DELETE SET NULL
-- para no bloquear el borrado de una cuenta de auth.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'dental_records'
      AND c.conname = 'dental_records_signed_by_fkey'
  ) THEN
    ALTER TABLE public.dental_records
      ADD CONSTRAINT dental_records_signed_by_fkey
      FOREIGN KEY (signed_by) REFERENCES auth.users(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_dental_records_tenant_status
  ON public.dental_records (tenant_id, status);

COMMENT ON COLUMN public.dental_records.status IS
  'Estado del registro: open (editable) | signed_locked (evaluacion inicial cerrada, odontograma congelado)';
COMMENT ON COLUMN public.dental_records.is_initial_snapshot IS
  'true en el odontograma congelado de la evaluacion inicial (Formulario 033)';

-- ----------------------------------------------------------------------------
-- 2. Congelamiento del odontograma de un registro cerrado (S7, S8)
-- ----------------------------------------------------------------------------
-- El trigger cubre INSERT/UPDATE/DELETE porque las tres escrituras cambian la
-- foto clinica: un INSERT tardio en un registro cerrado tambien falsea la
-- evaluacion inicial.
--
-- Nota sobre ON DELETE CASCADE: al borrar un `dental_records` las filas hijas
-- se borran despues de la fila padre, por lo que la busqueda del registro no
-- encuentra nada y la eliminacion del registro completo sigue funcionando.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reject_locked_odontogram_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_record_id UUID;
  v_status TEXT;
BEGIN
  -- En UPDATE hay que validar el origen Y el destino: mover la fila fuera de un
  -- registro firmado (cambiando dental_record_id) tambien altera ese odontograma.
  IF TG_OP = 'UPDATE' THEN
    SELECT dr.status INTO v_status
    FROM public.dental_records dr
    WHERE dr.id = OLD.dental_record_id;

    IF v_status = 'signed_locked' THEN
      RAISE EXCEPTION
        'La evaluación inicial está cerrada: el odontograma del registro % no admite cambios. Registrá los cambios en una evolución.',
        OLD.dental_record_id
        USING ERRCODE = '42501';
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    v_record_id := OLD.dental_record_id;
  ELSE
    v_record_id := NEW.dental_record_id;
  END IF;

  IF TG_OP <> 'UPDATE' THEN
    SELECT dr.status INTO v_status
    FROM public.dental_records dr
    WHERE dr.id = v_record_id;
  ELSE
    SELECT dr.status INTO v_status
    FROM public.dental_records dr
    WHERE dr.id = NEW.dental_record_id;
  END IF;

  IF v_status = 'signed_locked' THEN
    RAISE EXCEPTION
      'La evaluación inicial está cerrada: el odontograma del registro % no admite cambios. Registrá los cambios en una evolución.',
      coalesce(v_record_id, NEW.dental_record_id)
      USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.reject_locked_odontogram_write() IS
  'Trigger: rechaza INSERT/UPDATE/DELETE sobre odontogram_teeth de un dental_records con status = signed_locked. ERRCODE 42501.';

DROP TRIGGER IF EXISTS reject_locked_odontogram_write_trigger ON public.odontogram_teeth;
CREATE TRIGGER reject_locked_odontogram_write_trigger
  BEFORE INSERT OR UPDATE OR DELETE ON public.odontogram_teeth
  FOR EACH ROW
  EXECUTE FUNCTION public.reject_locked_odontogram_write();

-- ----------------------------------------------------------------------------
-- 3. Unicidad (dental_record_id, tooth_number) para escritura por diferencia
-- ----------------------------------------------------------------------------
-- La app necesita identificar una pieza por (registro, numero) al actualizar en
-- lugar de borrar+insertar. El baseline ya declara la constraint
-- `odontogram_teeth_record_tooth_unique`; si la base desplegada la tiene, aqui
-- no se crea un indice redundante.
--
-- Si los datos actuales tuvieran duplicados NO se borra ni se modifica ninguna
-- fila: el indice queda fuera, se emite un WARNING y la app usa su estrategia
-- alternativa (actualizar y borrar por `id` de la fila existente), que preserva
-- las filas sin cambios y no depende del indice.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_has_uniqueness BOOLEAN;
  v_duplicate_groups BIGINT;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'odontogram_teeth'
      AND c.contype = 'u'
      AND c.conname = 'odontogram_teeth_record_tooth_unique'
  ) OR EXISTS (
    SELECT 1
    FROM pg_class i
    JOIN pg_namespace n ON n.oid = i.relnamespace
    WHERE n.nspname = 'public'
      AND i.relname = 'odontogram_teeth_record_tooth_uidx'
  ) INTO v_has_uniqueness;

  IF v_has_uniqueness THEN
    RAISE NOTICE '017: odontogram_teeth ya tiene unicidad (dental_record_id, tooth_number); no se crea indice nuevo';
    RETURN;
  END IF;

  SELECT count(*) INTO v_duplicate_groups
  FROM (
    SELECT 1
    FROM public.odontogram_teeth
    GROUP BY dental_record_id, tooth_number
    HAVING count(*) > 1
  ) d;

  IF v_duplicate_groups > 0 THEN
    RAISE WARNING
      '017: odontogram_teeth tiene % pares (dental_record_id, tooth_number) duplicados; el indice unico NO se crea y las filas duplicadas se conservan tal cual',
      v_duplicate_groups;
  ELSE
    CREATE UNIQUE INDEX IF NOT EXISTS odontogram_teeth_record_tooth_uidx
      ON public.odontogram_teeth (dental_record_id, tooth_number);
  END IF;
END $$;

COMMIT;

-- ----------------------------------------------------------------------------
-- Verificacion posterior esperada (T9, requiere autorizacion aparte):
--   * dental_records: status/signed_at/signed_by/valid_from/valid_until/
--     is_initial_snapshot + constraint dental_records_status_check
--   * UPDATE dental_records SET status = 'otro' -> error 23514
--   * con un registro en signed_locked:
--       UPDATE/DELETE/INSERT en odontogram_teeth -> error 42501
--   * con un registro en open: escrituras siguen permitidas
--   * indice unico presente, salvo que existan duplicados (WARNING en el log)
-- ----------------------------------------------------------------------------
