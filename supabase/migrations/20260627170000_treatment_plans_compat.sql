-- ==============================================================================
-- MIGRACIÓN ADITIVA DE COMPATIBILIDAD DE ESQUEMA: treatment_plans
-- Ref Remoto TEST: hevqfjyimtjnxpxrxquy (Post 20260627164606_treatment_plans_dentist_id.sql)
-- ==============================================================================
-- Objetivos Arquitectónicos:
-- 1. Preservar 100% de las columnas legacy existentes en producción/test:
--    (dental_record_id, description, total_cost, items JSONB, dentist_id).
--    Cero DROP COLUMN o RENAME COLUMN destructivo.
-- 2. Incorporar de forma aditiva e idempotente todas las columnas requeridas por
--    la arquitectura Dentalink de Dentiapp-online (subtotal, total_discount, total,
--    total_completed, total_paid, balance, progress_percent, specialty, doctor_id, doctor_name).
-- 3. Sincronizar bidireccionalmente campos legacy/modernos mediante trigger:
--    (total <-> total_cost, doctor_id <-> dentist_id) para garantizar interoperabilidad continua.
-- 4. Establecer restricción de unicidad compuesta (id, tenant_id) de forma segura.
-- 5. Crear tabla treatment_plan_items con FK compuesta (plan_id, tenant_id).
-- 6. Garantizar existencia del helper current_user_tenant_ids() y blindar RLS con WITH CHECK.
-- ==============================================================================

-- 1. Asegurar la existencia de la función helper de seguridad de tenants
CREATE OR REPLACE FUNCTION public.current_user_tenant_ids()
RETURNS UUID[]
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(array_agg(tenant_id), '{}'::UUID[])
  FROM public.tenant_members
  WHERE user_id = auth.uid();
$$;

COMMENT ON FUNCTION public.current_user_tenant_ids() IS
  'Devuelve ARRAY de tenant_ids del usuario actual. SECURITY DEFINER para evitar recursión RLS. STABLE para cachear por query.';

GRANT EXECUTE ON FUNCTION public.current_user_tenant_ids() TO authenticated, anon;

-- 2. Asegurar existencia de la tabla base treatment_plans (si es una instalación limpia)
CREATE TABLE IF NOT EXISTS public.treatment_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  dental_record_id UUID REFERENCES public.dental_records(id) ON DELETE SET NULL,
  name TEXT NOT NULL DEFAULT 'Plan Principal',
  description TEXT,
  total_cost NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'in_progress', 'completed', 'cancelled')),
  items JSONB DEFAULT '[]'::JSONB,
  dentist_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Incorporación aditiva de columnas legacy (por si fue creada sin ellas)
ALTER TABLE public.treatment_plans ADD COLUMN IF NOT EXISTS dental_record_id UUID REFERENCES public.dental_records(id) ON DELETE SET NULL;
ALTER TABLE public.treatment_plans ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE public.treatment_plans ADD COLUMN IF NOT EXISTS total_cost NUMERIC(10,2) NOT NULL DEFAULT 0.00;
ALTER TABLE public.treatment_plans ADD COLUMN IF NOT EXISTS items JSONB DEFAULT '[]'::JSONB;
ALTER TABLE public.treatment_plans ADD COLUMN IF NOT EXISTS dentist_id UUID;

-- 4. Incorporación aditiva de columnas del nuevo motor financiero y clínico
ALTER TABLE public.treatment_plans ADD COLUMN IF NOT EXISTS is_primary BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.treatment_plans ADD COLUMN IF NOT EXISTS specialty TEXT;
ALTER TABLE public.treatment_plans ADD COLUMN IF NOT EXISTS doctor_id UUID;
ALTER TABLE public.treatment_plans ADD COLUMN IF NOT EXISTS doctor_name TEXT;
ALTER TABLE public.treatment_plans ADD COLUMN IF NOT EXISTS subtotal NUMERIC(10,2) NOT NULL DEFAULT 0.00;
ALTER TABLE public.treatment_plans ADD COLUMN IF NOT EXISTS total_discount NUMERIC(10,2) NOT NULL DEFAULT 0.00;
ALTER TABLE public.treatment_plans ADD COLUMN IF NOT EXISTS total NUMERIC(10,2) NOT NULL DEFAULT 0.00;
ALTER TABLE public.treatment_plans ADD COLUMN IF NOT EXISTS total_completed NUMERIC(10,2) NOT NULL DEFAULT 0.00;
ALTER TABLE public.treatment_plans ADD COLUMN IF NOT EXISTS total_paid NUMERIC(10,2) NOT NULL DEFAULT 0.00;
ALTER TABLE public.treatment_plans ADD COLUMN IF NOT EXISTS balance NUMERIC(10,2) NOT NULL DEFAULT 0.00;
ALTER TABLE public.treatment_plans ADD COLUMN IF NOT EXISTS progress_percent INTEGER NOT NULL DEFAULT 0;

-- 5. Restricciones CHECK numéricas no negativas y rango de porcentaje
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_treatment_plans_subtotal' AND conrelid = 'public.treatment_plans'::regclass) THEN
    ALTER TABLE public.treatment_plans ADD CONSTRAINT chk_treatment_plans_subtotal CHECK (subtotal >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_treatment_plans_total_discount' AND conrelid = 'public.treatment_plans'::regclass) THEN
    ALTER TABLE public.treatment_plans ADD CONSTRAINT chk_treatment_plans_total_discount CHECK (total_discount >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_treatment_plans_total' AND conrelid = 'public.treatment_plans'::regclass) THEN
    ALTER TABLE public.treatment_plans ADD CONSTRAINT chk_treatment_plans_total CHECK (total >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_treatment_plans_total_completed' AND conrelid = 'public.treatment_plans'::regclass) THEN
    ALTER TABLE public.treatment_plans ADD CONSTRAINT chk_treatment_plans_total_completed CHECK (total_completed >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_treatment_plans_total_paid' AND conrelid = 'public.treatment_plans'::regclass) THEN
    ALTER TABLE public.treatment_plans ADD CONSTRAINT chk_treatment_plans_total_paid CHECK (total_paid >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_treatment_plans_balance' AND conrelid = 'public.treatment_plans'::regclass) THEN
    ALTER TABLE public.treatment_plans ADD CONSTRAINT chk_treatment_plans_balance CHECK (balance >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_treatment_plans_progress_percent' AND conrelid = 'public.treatment_plans'::regclass) THEN
    ALTER TABLE public.treatment_plans ADD CONSTRAINT chk_treatment_plans_progress_percent CHECK (progress_percent >= 0 AND progress_percent <= 100);
  END IF;
END $$;

-- 6. Restricción de unicidad compuesta (id, tenant_id) para habilitar FK compuesta segura
DO $$ 
BEGIN 
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'uq_treatment_plans_id_tenant' 
      AND conrelid = 'public.treatment_plans'::regclass
  ) THEN 
    ALTER TABLE public.treatment_plans 
      ADD CONSTRAINT uq_treatment_plans_id_tenant UNIQUE (id, tenant_id); 
  END IF; 
END $$;

-- 7. Backfill y sincronización de datos preexistentes
UPDATE public.treatment_plans
SET total = total_cost,
    balance = GREATEST(0, total_cost - COALESCE(total_paid, 0))
WHERE (total IS NULL OR total = 0) AND total_cost > 0;

UPDATE public.treatment_plans
SET doctor_id = dentist_id
WHERE doctor_id IS NULL AND dentist_id IS NOT NULL;

UPDATE public.treatment_plans
SET total_cost = total
WHERE (total_cost IS NULL OR total_cost = 0) AND total > 0;

UPDATE public.treatment_plans
SET dentist_id = doctor_id
WHERE dentist_id IS NULL AND doctor_id IS NOT NULL;

-- 8. Función y trigger de sincronización automática de compatibilidad
CREATE OR REPLACE FUNCTION public.sync_treatment_plans_compat_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  -- Sincronización de importes (total <-> total_cost)
  IF TG_OP = 'INSERT' THEN
    IF NEW.total IS NOT NULL AND NEW.total > 0 AND (NEW.total_cost IS NULL OR NEW.total_cost = 0) THEN
      NEW.total_cost := NEW.total;
    ELSIF NEW.total_cost IS NOT NULL AND NEW.total_cost > 0 AND (NEW.total IS NULL OR NEW.total = 0) THEN
      NEW.total := NEW.total_cost;
    ELSIF NEW.total IS NOT NULL AND (NEW.total_cost IS NULL OR NEW.total_cost = 0) THEN
      NEW.total_cost := NEW.total;
    ELSIF NEW.total_cost IS NOT NULL AND (NEW.total IS NULL OR NEW.total = 0) THEN
      NEW.total := NEW.total_cost;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.total IS DISTINCT FROM OLD.total AND NEW.total_cost IS NOT DISTINCT FROM OLD.total_cost THEN
      NEW.total_cost := NEW.total;
    ELSIF NEW.total_cost IS DISTINCT FROM OLD.total_cost AND NEW.total IS NOT DISTINCT FROM OLD.total THEN
      NEW.total := NEW.total_cost;
    END IF;
  END IF;

  -- Fallbacks para consistencia
  IF NEW.total IS NULL THEN
    NEW.total := COALESCE(NEW.total_cost, 0);
  END IF;
  IF NEW.total_cost IS NULL THEN
    NEW.total_cost := COALESCE(NEW.total, 0);
  END IF;

  -- Sincronización de identificador de facultativo (doctor_id <-> dentist_id)
  IF TG_OP = 'INSERT' THEN
    IF NEW.doctor_id IS NOT NULL AND NEW.dentist_id IS NULL THEN
      NEW.dentist_id := NEW.doctor_id;
    ELSIF NEW.dentist_id IS NOT NULL AND NEW.doctor_id IS NULL THEN
      NEW.doctor_id := NEW.dentist_id;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.doctor_id IS DISTINCT FROM OLD.doctor_id AND NEW.dentist_id IS NOT DISTINCT FROM OLD.dentist_id THEN
      NEW.dentist_id := NEW.doctor_id;
    ELSIF NEW.dentist_id IS DISTINCT FROM OLD.dentist_id AND NEW.doctor_id IS NOT DISTINCT FROM OLD.doctor_id THEN
      NEW.doctor_id := NEW.dentist_id;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.sync_treatment_plans_compat_fields() IS
  'Trigger de compatibilidad: mantiene bidireccionalmente sincronizados total_cost con total y dentist_id con doctor_id.';

DROP TRIGGER IF EXISTS trg_sync_treatment_plans_compat ON public.treatment_plans;
CREATE TRIGGER trg_sync_treatment_plans_compat
  BEFORE INSERT OR UPDATE ON public.treatment_plans
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_treatment_plans_compat_fields();

-- 9. Creación de la canasta de prestaciones: treatment_plan_items
CREATE TABLE IF NOT EXISTS public.treatment_plan_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id UUID NOT NULL,
  tenant_id UUID NOT NULL,
  procedure_id TEXT NOT NULL,
  procedure_name TEXT NOT NULL,
  category TEXT NOT NULL,
  tooth_number INTEGER,
  surfaces TEXT[] DEFAULT '{}',
  area_type TEXT NOT NULL DEFAULT 'general' CHECK (area_type IN ('tooth', 'surface', 'sextant', 'arch', 'general')),
  area_value TEXT,
  price NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (price >= 0),
  discount_percent NUMERIC(5,2) NOT NULL DEFAULT 0.00 CHECK (discount_percent >= 0 AND discount_percent <= 100),
  discount_amount NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (discount_amount >= 0),
  final_price NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (final_price >= 0),
  doctor_id UUID,
  doctor_name TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'cancelled')),
  completed_at TIMESTAMPTZ,
  completed_by UUID,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- FK compuesta que garantiza que un ítem nunca pertenezca a un tenant distinto a su plan
  CONSTRAINT fk_treatment_plan_items_plan_tenant 
    FOREIGN KEY (plan_id, tenant_id) 
    REFERENCES public.treatment_plans(id, tenant_id) 
    ON DELETE CASCADE,
  -- FK simple a tenants
  CONSTRAINT fk_treatment_plan_items_tenant 
    FOREIGN KEY (tenant_id) 
    REFERENCES public.tenants(id) 
    ON DELETE CASCADE
);

-- 10. Índices de rendimiento
CREATE INDEX IF NOT EXISTS idx_treatment_plans_tenant_patient 
  ON public.treatment_plans(tenant_id, patient_id);

CREATE INDEX IF NOT EXISTS idx_treatment_plan_items_plan_tenant 
  ON public.treatment_plan_items(plan_id, tenant_id);

CREATE INDEX IF NOT EXISTS idx_treatment_plan_items_status 
  ON public.treatment_plan_items(status);

-- 11. Habilitación de RLS (Row Level Security)
ALTER TABLE public.treatment_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.treatment_plan_items ENABLE ROW LEVEL SECURITY;

-- 12. Políticas de Seguridad RLS con control estricto de pertenencia y WITH CHECK

-- treatment_plans policies
DROP POLICY IF EXISTS "Members can view treatment plans for their tenant" ON public.treatment_plans;
CREATE POLICY "Members can view treatment plans for their tenant"
  ON public.treatment_plans FOR SELECT
  USING (tenant_id = ANY(public.current_user_tenant_ids()));

DROP POLICY IF EXISTS "Members can insert treatment plans for their tenant" ON public.treatment_plans;
CREATE POLICY "Members can insert treatment plans for their tenant"
  ON public.treatment_plans FOR INSERT
  WITH CHECK (
    tenant_id = ANY(public.current_user_tenant_ids())
    AND EXISTS (
      SELECT 1 FROM public.patients p
      WHERE p.id = patient_id
        AND p.tenant_id = treatment_plans.tenant_id
    )
  );

DROP POLICY IF EXISTS "Members can update treatment plans for their tenant" ON public.treatment_plans;
CREATE POLICY "Members can update treatment plans for their tenant"
  ON public.treatment_plans FOR UPDATE
  USING (tenant_id = ANY(public.current_user_tenant_ids()))
  WITH CHECK (
    tenant_id = ANY(public.current_user_tenant_ids())
    AND EXISTS (
      SELECT 1 FROM public.patients p
      WHERE p.id = patient_id
        AND p.tenant_id = treatment_plans.tenant_id
    )
  );

DROP POLICY IF EXISTS "Members can delete treatment plans for their tenant" ON public.treatment_plans;
CREATE POLICY "Members can delete treatment plans for their tenant"
  ON public.treatment_plans FOR DELETE
  USING (tenant_id = ANY(public.current_user_tenant_ids()));

-- treatment_plan_items policies
DROP POLICY IF EXISTS "Members can view treatment plan items for their tenant" ON public.treatment_plan_items;
CREATE POLICY "Members can view treatment plan items for their tenant"
  ON public.treatment_plan_items FOR SELECT
  USING (tenant_id = ANY(public.current_user_tenant_ids()));

DROP POLICY IF EXISTS "Members can insert treatment plan items for their tenant" ON public.treatment_plan_items;
CREATE POLICY "Members can insert treatment plan items for their tenant"
  ON public.treatment_plan_items FOR INSERT
  WITH CHECK (
    tenant_id = ANY(public.current_user_tenant_ids())
    AND EXISTS (
      SELECT 1 FROM public.treatment_plans tp
      WHERE tp.id = plan_id
        AND tp.tenant_id = treatment_plan_items.tenant_id
    )
  );

DROP POLICY IF EXISTS "Members can update treatment plan items for their tenant" ON public.treatment_plan_items;
CREATE POLICY "Members can update treatment plan items for their tenant"
  ON public.treatment_plan_items FOR UPDATE
  USING (tenant_id = ANY(public.current_user_tenant_ids()))
  WITH CHECK (
    tenant_id = ANY(public.current_user_tenant_ids())
    AND EXISTS (
      SELECT 1 FROM public.treatment_plans tp
      WHERE tp.id = plan_id
        AND tp.tenant_id = treatment_plan_items.tenant_id
    )
  );

DROP POLICY IF EXISTS "Members can delete treatment plan items for their tenant" ON public.treatment_plan_items;
CREATE POLICY "Members can delete treatment plan items for their tenant"
  ON public.treatment_plan_items FOR DELETE
  USING (tenant_id = ANY(public.current_user_tenant_ids()));
