-- ============================================================================
-- Renumerada: 015_treatment_plans.sql -> 016_treatment_plans.sql
-- ============================================================================
-- El 014 ya lo ocupa `014_appointment_status_flow.sql`, aplicado en produccion.
-- Dos archivos con el mismo numero colisionan en
-- supabase_migrations.schema_migrations, donde `version` es clave primaria.
--
-- Esta migracion esta SUPERADA por `000_baseline.sql`: su esquema ya esta en
-- la base de produccion, asi que en entornos nuevos se marca como aplicada
-- (supabase migration repair --status applied) y NO se ejecuta. Se conserva
-- como registro historico del diseno del modulo.
-- ============================================================================

-- =====================================================
-- MIGRACIÓN 015: Planes de Tratamiento y Presupuesto Odontológico
-- Estilo arquitectónico Dentalink para Dentiapp-online
-- Con integridad referencial compuesta y RLS estricto por tenant
-- =====================================================

-- 1. Tabla: treatment_plans (Planes de Tratamiento y Presupuestos)
CREATE TABLE IF NOT EXISTS public.treatment_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Plan Principal',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'in_progress', 'completed', 'cancelled')),
  is_primary BOOLEAN NOT NULL DEFAULT false,
  specialty TEXT,
  doctor_id UUID,
  doctor_name TEXT,
  subtotal NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (subtotal >= 0),
  total_discount NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (total_discount >= 0),
  total NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (total >= 0),
  total_completed NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (total_completed >= 0),
  total_paid NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (total_paid >= 0),
  balance NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (balance >= 0),
  progress_percent INTEGER NOT NULL DEFAULT 0 CHECK (progress_percent >= 0 AND progress_percent <= 100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Restricción de unicidad compuesta para permitir FKs compuestas que garanticen coherencia de tenant
  CONSTRAINT uq_treatment_plans_id_tenant UNIQUE (id, tenant_id)
);

-- 2. Tabla: treatment_plan_items (Prestaciones y Canasta de Procedimientos)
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
  -- FK compuesta que garantiza que un ítem NUNCA pueda pertenecer a un tenant distinto a su plan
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

-- Índices de alto rendimiento para búsquedas y joins
CREATE INDEX IF NOT EXISTS idx_treatment_plans_tenant_patient 
  ON public.treatment_plans(tenant_id, patient_id);

CREATE INDEX IF NOT EXISTS idx_treatment_plan_items_plan_tenant 
  ON public.treatment_plan_items(plan_id, tenant_id);

CREATE INDEX IF NOT EXISTS idx_treatment_plan_items_status 
  ON public.treatment_plan_items(status);

-- 3. Habilitar RLS (Row Level Security)
ALTER TABLE public.treatment_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.treatment_plan_items ENABLE ROW LEVEL SECURITY;

-- 4. Políticas de Seguridad RLS usando la función optimizada current_user_tenant_ids()

-- treatment_plans policies
CREATE POLICY "Members can view treatment plans for their tenant"
  ON public.treatment_plans FOR SELECT
  USING (tenant_id = ANY(public.current_user_tenant_ids()));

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

CREATE POLICY "Members can delete treatment plans for their tenant"
  ON public.treatment_plans FOR DELETE
  USING (tenant_id = ANY(public.current_user_tenant_ids()));

-- treatment_plan_items policies
CREATE POLICY "Members can view treatment plan items for their tenant"
  ON public.treatment_plan_items FOR SELECT
  USING (tenant_id = ANY(public.current_user_tenant_ids()));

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

CREATE POLICY "Members can delete treatment plan items for their tenant"
  ON public.treatment_plan_items FOR DELETE
  USING (tenant_id = ANY(public.current_user_tenant_ids()));
