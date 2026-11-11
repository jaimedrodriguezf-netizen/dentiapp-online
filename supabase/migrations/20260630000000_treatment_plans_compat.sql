-- ==============================================================================
-- MIGRACIÓN ADITIVA DE COMPATIBILIDAD DE ESQUEMA: treatment_plans
-- Ref Remoto TEST: hevqfjyimtjnxpxrxquy
-- Timestamp ordenado posterior a: 20260629212709
-- ==============================================================================
-- Objetivos Arquitectónicos:
-- 1. Preservar 100% de las columnas legacy existentes en producción/test:
--    (dental_record_id, description, total_cost, items JSONB, dentist_id).
--    Cero DROP COLUMN o RENAME COLUMN destructivo.
-- 2. Incorporar de forma aditiva e idempotente todas las columnas requeridas por
--    la arquitectura Dentalink de Dentiapp-online (subtotal, total_discount, total,
--    total_completed, total_paid, balance, progress_percent, specialty, doctor_id, doctor_name).
-- 3. Sincronizar bidireccionalmente campos legacy/modernos mediante trigger:
--    - total <-> total_cost: preserva montos legacy si no hay prestaciones relacionales.
--    - doctor_id (auth.users.id) <-> dentist_id (tenant_members.id): resuelve IDs entre tablas.
-- 4. Establecer restricción de unicidad compuesta (id, tenant_id) de forma 100% idempotente.
-- 5. Crear tabla treatment_plan_items con FK compuesta (plan_id, tenant_id) de forma idempotente.
-- 6. Garantizar existencia de current_user_tenant_ids() sin otorgar permisos a anon.
-- 7. RLS estricto con WITH CHECK evitando reasignaciones de tenant cruzadas en INSERT y UPDATE.
-- ==============================================================================

-- 1. Asegurar la existencia de la función helper de seguridad de tenants
-- NO se otorga permisos al rol anon para evitar accesos indebidos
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

REVOKE EXECUTE ON FUNCTION public.current_user_tenant_ids() FROM anon;
GRANT EXECUTE ON FUNCTION public.current_user_tenant_ids() TO authenticated;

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

-- 5. Restricciones CHECK numéricas no negativas y rango de porcentaje (idempotente)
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

-- 7. Backfill y sincronización inicial de datos preexistentes
-- Sincronizar importes respetando valores legacy
UPDATE public.treatment_plans
SET total = total_cost,
    subtotal = CASE WHEN subtotal = 0 THEN total_cost ELSE subtotal END,
    balance = GREATEST(0, total_cost - COALESCE(total_paid, 0))
WHERE (total IS NULL OR total = 0) AND total_cost > 0;

UPDATE public.treatment_plans
SET total_cost = total
WHERE (total_cost IS NULL OR total_cost = 0) AND total > 0;

-- Sincronizar doctor_id desde dentist_id (tenant_members.user_id)
UPDATE public.treatment_plans tp
SET doctor_id = tm.user_id
FROM public.tenant_members tm
WHERE tp.doctor_id IS NULL 
  AND tp.dentist_id IS NOT NULL 
  AND tm.id = tp.dentist_id;

-- Sincronizar dentist_id desde doctor_id (tenant_members.id donde user_id y tenant_id coinciden)
UPDATE public.treatment_plans tp
SET dentist_id = tm.id
FROM public.tenant_members tm
WHERE tp.dentist_id IS NULL 
  AND tp.doctor_id IS NOT NULL 
  AND tm.user_id = tp.doctor_id 
  AND tm.tenant_id = tp.tenant_id;

-- 8. Función y trigger de sincronización automática de compatibilidad
CREATE OR REPLACE FUNCTION public.sync_treatment_plans_compat_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_relational_items_count INTEGER;
  v_member_id UUID;
  v_user_id UUID;
BEGIN
  -- Verificar si el plan ya tiene prestaciones relacionales en treatment_plan_items
  IF TG_OP = 'UPDATE' THEN
    SELECT COUNT(*) INTO v_relational_items_count
    FROM public.treatment_plan_items
    WHERE plan_id = NEW.id AND tenant_id = NEW.tenant_id;
  ELSE
    v_relational_items_count := 0;
  END IF;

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
    -- Si no hay items relacionales pero existen montos legacy o JSON items, preservar montos si se intenta poner en 0
    IF v_relational_items_count = 0 
       AND (OLD.total_cost > 0 OR (OLD.items IS NOT NULL AND jsonb_array_length(CASE WHEN jsonb_typeof(OLD.items) = 'array' THEN OLD.items ELSE '[]'::jsonb END) > 0))
       AND NEW.total = 0 AND NEW.total_cost = 0 AND OLD.total_cost > 0 THEN
      NEW.total := OLD.total_cost;
      NEW.total_cost := OLD.total_cost;
      NEW.subtotal := COALESCE(OLD.subtotal, OLD.total_cost);
      NEW.balance := GREATEST(0, OLD.total_cost - COALESCE(NEW.total_paid, 0));
    ELSIF NEW.total IS DISTINCT FROM OLD.total AND NEW.total_cost IS NOT DISTINCT FROM OLD.total_cost THEN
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

  -- Sincronización de facultativo: doctor_id (auth.users) <-> dentist_id (tenant_members)
  -- Resolver dentist_id desde doctor_id (consultando tenant_members por user_id + tenant_id)
  IF NEW.doctor_id IS NOT NULL AND (NEW.dentist_id IS NULL OR (TG_OP = 'UPDATE' AND NEW.doctor_id IS DISTINCT FROM OLD.doctor_id)) THEN
    SELECT tm.id INTO v_member_id
    FROM public.tenant_members tm
    WHERE tm.user_id = NEW.doctor_id AND tm.tenant_id = NEW.tenant_id
    LIMIT 1;
    IF v_member_id IS NOT NULL THEN
      NEW.dentist_id := v_member_id;
    END IF;
  -- Resolver doctor_id desde dentist_id (consultando tenant_members por id)
  ELSIF NEW.dentist_id IS NOT NULL AND (NEW.doctor_id IS NULL OR (TG_OP = 'UPDATE' AND NEW.dentist_id IS DISTINCT FROM OLD.dentist_id)) THEN
    SELECT tm.user_id INTO v_user_id
    FROM public.tenant_members tm
    WHERE tm.id = NEW.dentist_id
    LIMIT 1;
    IF v_user_id IS NOT NULL THEN
      NEW.doctor_id := v_user_id;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.sync_treatment_plans_compat_fields() IS
  'Trigger de compatibilidad: sincroniza bidireccionalmente total <-> total_cost (preservando legacy) y doctor_id (auth) <-> dentist_id (membership).';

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
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Asegurar FK compuesta de forma idempotente
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'fk_treatment_plan_items_plan_tenant' 
      AND conrelid = 'public.treatment_plan_items'::regclass
  ) THEN
    ALTER TABLE public.treatment_plan_items
      ADD CONSTRAINT fk_treatment_plan_items_plan_tenant
      FOREIGN KEY (plan_id, tenant_id)
      REFERENCES public.treatment_plans(id, tenant_id)
      ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'fk_treatment_plan_items_tenant' 
      AND conrelid = 'public.treatment_plan_items'::regclass
  ) THEN
    ALTER TABLE public.treatment_plan_items
      ADD CONSTRAINT fk_treatment_plan_items_tenant
      FOREIGN KEY (tenant_id)
      REFERENCES public.tenants(id)
      ON DELETE CASCADE;
  END IF;
END $$;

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
-- Idempotente: DROP POLICY IF EXISTS antes de CREATE POLICY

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
