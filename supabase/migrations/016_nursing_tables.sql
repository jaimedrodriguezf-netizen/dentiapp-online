-- ============================================================================
-- 016: Tablas del modulo de enfermeria (signos vitales y examen estomatognatico)
-- ============================================================================
-- Estado de partida verificado en la base desplegada (2026-12-13):
--   `nursing/actions.ts` escribe en `vital_signs` y `stomatognathic_exam`,
--   y ninguna de las dos existe como tabla. El modulo esta roto en runtime:
--   toda toma de signos vitales falla al guardar.
--
-- Decision del alcance (L3): crear las dos tablas manteniendo el diseno actual
-- del modulo. `vital_signs` guarda historial (varias tomas por registro) y
-- `stomatognathic_exam` es una sola fila por registro (upsert por dental_record_id).
--
-- Nota de spec: S10 y S11 del Bloque 1 piden `vital_signs` y `stomatognathic_exam`
-- como JSONB tipado. Las columnas JSONB ya existen en `dental_records` y se
-- conservan; estas tablas agregan el historial que el JSONB no puede guardar.
-- ============================================================================

BEGIN;

-- 1. tenant_id siempre coherente con el registro clinico al que pertenece la
--    fila. La app no lo envia y no hace falta que lo haga: se deriva aqui para
--    que RLS nunca dependa de que el llamador acierte con el tenant.
CREATE OR REPLACE FUNCTION public.set_tenant_from_dental_record()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant UUID;
BEGIN
  SELECT dr.tenant_id INTO v_tenant
  FROM dental_records dr
  WHERE dr.id = NEW.dental_record_id;

  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'dental_record inexistente: no se puede derivar el tenant'
      USING ERRCODE = '23503';
  END IF;

  NEW.tenant_id := v_tenant;
  RETURN NEW;
END;
$$;

-- 2. Signos vitales: historial de tomas.
CREATE TABLE IF NOT EXISTS public.vital_signs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  dental_record_id  UUID NOT NULL REFERENCES public.dental_records(id) ON DELETE CASCADE,
  heart_rate        TEXT,
  blood_pressure    TEXT,
  temperature       TEXT,
  oxygen_saturation TEXT,
  respiratory_rate  TEXT,
  weight            TEXT,
  height            TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vital_signs_record
  ON public.vital_signs (dental_record_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vital_signs_tenant
  ON public.vital_signs (tenant_id);

-- 3. Examen estomatognatico: una fila por registro clinico.
CREATE TABLE IF NOT EXISTS public.stomatognathic_exam (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  dental_record_id UUID NOT NULL UNIQUE REFERENCES public.dental_records(id) ON DELETE CASCADE,
  lips             TEXT,
  cheeks           TEXT,
  maxilla          TEXT,
  mandible         TEXT,
  tongue           TEXT,
  palate           TEXT,
  floor_of_mouth   TEXT,
  salivary_glands  TEXT,
  tmj              TEXT,
  lymph_nodes      TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stomatognathic_exam_tenant
  ON public.stomatognathic_exam (tenant_id);

-- 4. Derivacion del tenant en cada escritura.
DROP TRIGGER IF EXISTS trg_vital_signs_tenant ON public.vital_signs;
CREATE TRIGGER trg_vital_signs_tenant
  BEFORE INSERT OR UPDATE ON public.vital_signs
  FOR EACH ROW EXECUTE FUNCTION public.set_tenant_from_dental_record();

DROP TRIGGER IF EXISTS trg_stomatognathic_exam_tenant ON public.stomatognathic_exam;
CREATE TRIGGER trg_stomatognathic_exam_tenant
  BEFORE INSERT OR UPDATE ON public.stomatognathic_exam
  FOR EACH ROW EXECUTE FUNCTION public.set_tenant_from_dental_record();

-- 5. RLS por membresia al tenant (S3 del Bloque 1).
ALTER TABLE public.vital_signs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stomatognathic_exam ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Tenant members can read vital signs" ON public.vital_signs;
CREATE POLICY "Tenant members can read vital signs"
  ON public.vital_signs FOR SELECT TO authenticated
  USING (tenant_id IN (SELECT tm.tenant_id FROM tenant_members tm WHERE tm.user_id = auth.uid()));

DROP POLICY IF EXISTS "Tenant members can write vital signs" ON public.vital_signs;
CREATE POLICY "Tenant members can write vital signs"
  ON public.vital_signs FOR ALL TO authenticated
  USING (tenant_id IN (SELECT tm.tenant_id FROM tenant_members tm WHERE tm.user_id = auth.uid()))
  WITH CHECK (tenant_id IN (SELECT tm.tenant_id FROM tenant_members tm WHERE tm.user_id = auth.uid()));

DROP POLICY IF EXISTS "Tenant members can read stomatognathic exam" ON public.stomatognathic_exam;
CREATE POLICY "Tenant members can read stomatognathic exam"
  ON public.stomatognathic_exam FOR SELECT TO authenticated
  USING (tenant_id IN (SELECT tm.tenant_id FROM tenant_members tm WHERE tm.user_id = auth.uid()));

DROP POLICY IF EXISTS "Tenant members can write stomatognathic exam" ON public.stomatognathic_exam;
CREATE POLICY "Tenant members can write stomatognathic exam"
  ON public.stomatognathic_exam FOR ALL TO authenticated
  USING (tenant_id IN (SELECT tm.tenant_id FROM tenant_members tm WHERE tm.user_id = auth.uid()))
  WITH CHECK (tenant_id IN (SELECT tm.tenant_id FROM tenant_members tm WHERE tm.user_id = auth.uid()));

-- 6. Privilegios: solo usuarios autenticados; RLS sigue filtrando por tenant.
REVOKE ALL ON TABLE public.vital_signs FROM anon;
REVOKE ALL ON TABLE public.stomatognathic_exam FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.vital_signs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.stomatognathic_exam TO authenticated;

COMMIT;

-- ----------------------------------------------------------------------------
-- Verificacion posterior esperada:
--   * dos tablas con RLS activo y dos policies cada una
--   * insert en vital_signs sin tenant_id -> se completa solo por trigger
--   * insert con dental_record_id inexistente -> error 23503
--   * anon sin privilegios en ambas tablas
-- ----------------------------------------------------------------------------
