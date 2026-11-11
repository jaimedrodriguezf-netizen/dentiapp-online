-- ==============================================================================
-- RECREATION DDL: Clean Treatment Module Recreation
-- Project: dentiapp-online (ref: hevqfjyimtjnxpxrxquy)
-- Strictly recreates ONLY:
--   1. public.dental_procedures (16 universal seeds with deterministic UUIDs)
--   2. public.treatment_plans (with consumed columns: total_cost, items, description, dentist_id)
--   3. public.treatment_plan_items (with robust financial calculation trigger)
--   4. public.clinical_evolutions (with comprehensive relational coherence trigger)
--   + RPC evolve_treatment_items_atomic (SECURITY INVOKER, btrim, structured response)
--
-- Safety: Uses RESTRICT on drops to fail closed if unexpected dependents exist.
-- Preserves tenants, patients, dental_records, users, files, and shared functions.
-- ==============================================================================

BEGIN;

-- ==============================================================================
-- STEP 1: GUARDED CLEANUP OF THE 4 MODULE TABLES
-- Drops are executed in reverse dependency order with RESTRICT.
-- ==============================================================================

-- Drop triggers if they exist
DROP TRIGGER IF EXISTS trg_storage_treatment_plans ON public.treatment_plans;
DROP TRIGGER IF EXISTS trg_check_clinical_evolutions_coherence ON public.clinical_evolutions;
DROP TRIGGER IF EXISTS trg_check_treatment_plan_coherence ON public.treatment_plans;
DROP TRIGGER IF EXISTS trg_validate_item_financials ON public.treatment_plan_items;

-- Drop functions / RPC
DROP FUNCTION IF EXISTS public.evolve_treatment_items_atomic(UUID, UUID[], TEXT, UUID, TEXT, DATE, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.check_clinical_evolutions_coherence();
DROP FUNCTION IF EXISTS public.check_treatment_plan_coherence();
DROP FUNCTION IF EXISTS public.validate_treatment_plan_item_financials();

-- Drop tables with RESTRICT (fails closed if unexpected external dependents exist)
DROP TABLE IF EXISTS public.clinical_evolutions RESTRICT;
DROP TABLE IF EXISTS public.treatment_plan_items RESTRICT;
DROP TABLE IF EXISTS public.treatment_plans RESTRICT;
DROP TABLE IF EXISTS public.dental_procedures RESTRICT;

-- ==============================================================================
-- STEP 2: TABLE 1 - dental_procedures (Catálogo Maestro de Prestaciones)
-- Source: feat/planes-tratamiento-catalogo (commit 3b786a4)
-- ==============================================================================

CREATE TABLE public.dental_procedures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
  code VARCHAR(50) NOT NULL,
  name VARCHAR(255) NOT NULL,
  category VARCHAR(50) NOT NULL,
  base_price NUMERIC(10, 2) NOT NULL DEFAULT 0.00 CHECK (base_price >= 0),
  estimated_duration_min INT DEFAULT 30 CHECK (estimated_duration_min > 0),
  requires_tooth BOOLEAN NOT NULL DEFAULT false,
  requires_surfaces BOOLEAN NOT NULL DEFAULT false,
  applies_to_sextant BOOLEAN NOT NULL DEFAULT false,
  applies_to_arch BOOLEAN NOT NULL DEFAULT false,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.dental_procedures IS 'Catálogo maestro de prestaciones y aranceles odontológicos con reglas clínicas';
COMMENT ON COLUMN public.dental_procedures.tenant_id IS 'Tenant dueño del procedimiento. NULL indica plantilla global base del sistema';

CREATE INDEX idx_dental_procedures_tenant_category ON public.dental_procedures(tenant_id, category);
CREATE INDEX idx_dental_procedures_tenant_active ON public.dental_procedures(tenant_id, is_active);
CREATE INDEX idx_dental_procedures_code ON public.dental_procedures(code);

ALTER TABLE public.dental_procedures ENABLE ROW LEVEL SECURITY;

-- Grants
GRANT SELECT, INSERT, UPDATE, DELETE ON public.dental_procedures TO authenticated;
GRANT SELECT ON public.dental_procedures TO anon;

-- RLS Policies
CREATE POLICY "Users can view procedures for their tenant or global templates"
  ON public.dental_procedures FOR SELECT
  TO authenticated
  USING (
    tenant_id IS NULL OR
    tenant_id IN (SELECT tm.tenant_id FROM public.tenant_members tm WHERE tm.user_id = auth.uid())
  );

CREATE POLICY "Users can insert procedures for their tenant"
  ON public.dental_procedures FOR INSERT
  TO authenticated
  WITH CHECK (
    tenant_id IS NOT NULL AND
    tenant_id IN (SELECT tm.tenant_id FROM public.tenant_members tm WHERE tm.user_id = auth.uid())
  );

CREATE POLICY "Users can update procedures for their tenant"
  ON public.dental_procedures FOR UPDATE
  TO authenticated
  USING (
    tenant_id IS NOT NULL AND
    tenant_id IN (SELECT tm.tenant_id FROM public.tenant_members tm WHERE tm.user_id = auth.uid())
  )
  WITH CHECK (
    tenant_id IS NOT NULL AND
    tenant_id IN (SELECT tm.tenant_id FROM public.tenant_members tm WHERE tm.user_id = auth.uid())
  );

CREATE POLICY "Users can delete procedures for their tenant"
  ON public.dental_procedures FOR DELETE
  TO authenticated
  USING (
    tenant_id IS NOT NULL AND
    tenant_id IN (SELECT tm.tenant_id FROM public.tenant_members tm WHERE tm.user_id = auth.uid())
  );

-- Seed de 16 prestaciones clínicas universales con UUIDs fijos y determinísticos
INSERT INTO public.dental_procedures (
  id, tenant_id, code, name, category, base_price, estimated_duration_min,
  requires_tooth, requires_surfaces, applies_to_sextant, applies_to_arch, description, is_active
) VALUES
  ('d0000000-0000-4000-8000-000000000001', NULL, 'RES-01', 'Obturación Resina Simple (1 cara)', 'operatoria', 35.00, 30, true, true, false, false, 'Restauración estética directa con resina 1 cara', true),
  ('d0000000-0000-4000-8000-000000000002', NULL, 'RES-02', 'Obturación Resina Compuesta (2 caras)', 'operatoria', 45.00, 40, true, true, false, false, 'Restauración estética directa con resina 2 caras', true),
  ('d0000000-0000-4000-8000-000000000003', NULL, 'RES-03', 'Obturación Resina Compleja (3 o más caras)', 'operatoria', 60.00, 50, true, true, false, false, 'Reconstrucción coronal con resina 3 o más caras', true),
  ('d0000000-0000-4000-8000-000000000004', NULL, 'ENDO-01', 'Endodoncia Unirradicular', 'endodoncia', 120.00, 60, true, false, false, false, 'Tratamiento de conducto en pieza anterior o premolar', true),
  ('d0000000-0000-4000-8000-000000000005', NULL, 'ENDO-02', 'Endodoncia Birradicular', 'endodoncia', 150.00, 60, true, false, false, false, 'Tratamiento de conducto en premolares o molares 2 conductos', true),
  ('d0000000-0000-4000-8000-000000000006', NULL, 'ENDO-03', 'Endodoncia Multirradicular', 'endodoncia', 190.00, 90, true, false, false, false, 'Tratamiento de conducto en molares 3 o más conductos', true),
  ('d0000000-0000-4000-8000-000000000007', NULL, 'PREV-01', 'Profilaxis Dental y Destartraje Ultrasonido', 'prevencion', 30.00, 30, false, false, false, true, 'Limpieza dental profesional completa con ultrasonido', true),
  ('d0000000-0000-4000-8000-000000000008', NULL, 'PREV-02', 'Aplicación Tópica de Flúor Barniz', 'prevencion', 25.00, 20, false, false, false, true, 'Fluorización tópica de alta concentración', true),
  ('d0000000-0000-4000-8000-000000000009', NULL, 'PREV-03', 'Sellante de Fosas y Fisuras', 'prevencion', 20.00, 20, true, true, false, false, 'Sellante en surcos y fisuras profundas de molares sanos', true),
  ('d0000000-0000-4000-8000-000000000010', NULL, 'CIR-01', 'Exodoncia Simple', 'cirugia', 40.00, 30, true, false, false, false, 'Extracción dental convencional no quirúrgica', true),
  ('d0000000-0000-4000-8000-000000000011', NULL, 'CIR-02', 'Exodoncia Quirúrgica / Tercer Molar', 'cirugia', 110.00, 60, true, false, false, false, 'Extracción quirúrgica de tercer molar o pieza retenida', true),
  ('d0000000-0000-4000-8000-000000000012', NULL, 'PROT-01', 'Corona Zirconio Monolítico', 'protesis', 280.00, 60, true, false, false, false, 'Prótesis fija unitaria en zirconio CAD/CAM', true),
  ('d0000000-0000-4000-8000-000000000013', NULL, 'PROT-02', 'Incrustación Estética Cerámica (Inlay / Onlay)', 'protesis', 180.00, 45, true, true, false, false, 'Restauración indirecta de disilicato de litio', true),
  ('d0000000-0000-4000-8000-000000000014', NULL, 'PERIO-01', 'Raspado y Alisado Radicular por Sextante', 'periodoncia', 45.00, 45, false, false, true, false, 'Tratamiento periodontal no quirúrgico por sextante', true),
  ('d0000000-0000-4000-8000-000000000015', NULL, 'DIAG-01', 'Evaluación y Diagnóstico Odontológico Integral', 'diagnostico', 20.00, 30, false, false, false, false, 'Examen clínico, odontograma y plan de tratamiento inicial', true),
  ('d0000000-0000-4000-8000-000000000016', NULL, 'ORTO-01', 'Instalación de Brackets Metálicos Bimaxilar', 'ortodoncia', 450.00, 90, false, false, false, true, 'Cementación fija de brackets metálicos superior e inferior', true)
ON CONFLICT (id) DO UPDATE SET
  code = EXCLUDED.code,
  name = EXCLUDED.name,
  category = EXCLUDED.category,
  base_price = EXCLUDED.base_price,
  estimated_duration_min = EXCLUDED.estimated_duration_min,
  requires_tooth = EXCLUDED.requires_tooth,
  requires_surfaces = EXCLUDED.requires_surfaces,
  applies_to_sextant = EXCLUDED.applies_to_sextant,
  applies_to_arch = EXCLUDED.applies_to_arch,
  description = EXCLUDED.description,
  is_active = EXCLUDED.is_active,
  updated_at = NOW();

-- ==============================================================================
-- STEP 3: TABLE 2 - treatment_plans (Planes de Tratamiento y Presupuesto)
-- Preserves modern financial columns and includes consumer-selected columns:
-- total_cost, items, description, dentist_id (tenant_members.id)
-- ==============================================================================

CREATE TABLE public.treatment_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Plan Principal',
  description TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'in_progress', 'completed', 'cancelled')),
  is_primary BOOLEAN NOT NULL DEFAULT false,
  specialty TEXT,
  doctor_id UUID,
  dentist_id UUID REFERENCES public.tenant_members(id) ON DELETE SET NULL,
  doctor_name TEXT,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  subtotal NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (subtotal >= 0),
  total_discount NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (total_discount >= 0),
  total NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (total >= 0),
  total_cost NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (total_cost >= 0),
  total_completed NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (total_completed >= 0),
  total_paid NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (total_paid >= 0),
  balance NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (balance >= 0),
  progress_percent INTEGER NOT NULL DEFAULT 0 CHECK (progress_percent >= 0 AND progress_percent <= 100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_treatment_plans_id_tenant UNIQUE (id, tenant_id)
);

CREATE INDEX idx_treatment_plans_tenant_patient ON public.treatment_plans(tenant_id, patient_id);
CREATE INDEX idx_treatment_plans_status ON public.treatment_plans(status);

ALTER TABLE public.treatment_plans ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.treatment_plans TO authenticated;

CREATE POLICY "Tenant members can view treatment plans"
  ON public.treatment_plans FOR SELECT
  TO authenticated
  USING (tenant_id IN (SELECT tm.tenant_id FROM public.tenant_members tm WHERE tm.user_id = auth.uid()));

CREATE POLICY "Tenant members can insert treatment plans"
  ON public.treatment_plans FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id IN (SELECT tm.tenant_id FROM public.tenant_members tm WHERE tm.user_id = auth.uid()));

CREATE POLICY "Tenant members can update treatment plans"
  ON public.treatment_plans FOR UPDATE
  TO authenticated
  USING (tenant_id IN (SELECT tm.tenant_id FROM public.tenant_members tm WHERE tm.user_id = auth.uid()))
  WITH CHECK (tenant_id IN (SELECT tm.tenant_id FROM public.tenant_members tm WHERE tm.user_id = auth.uid()));

CREATE POLICY "Tenant members can delete treatment plans"
  ON public.treatment_plans FOR DELETE
  TO authenticated
  USING (tenant_id IN (SELECT tm.tenant_id FROM public.tenant_members tm WHERE tm.user_id = auth.uid()));

-- Trigger de coherencia relacional: rechaza planes cuyo paciente no pertenece al tenant
CREATE OR REPLACE FUNCTION public.check_treatment_plan_coherence()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_patient_tenant UUID;
BEGIN
  SELECT p.tenant_id INTO v_patient_tenant
  FROM public.patients p
  WHERE p.id = NEW.patient_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Incoherencia relacional: Paciente no encontrado.'
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF v_patient_tenant <> NEW.tenant_id THEN
    RAISE EXCEPTION 'Incoherencia relacional: El paciente no pertenece al tenant del plan.'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_check_treatment_plan_coherence
  BEFORE INSERT OR UPDATE ON public.treatment_plans
  FOR EACH ROW
  EXECUTE FUNCTION public.check_treatment_plan_coherence();

-- ==============================================================================
-- STEP 4: TABLE 3 - treatment_plan_items (Canasta y Prestaciones del Plan)
-- Source: feat/planes-tratamiento-presupuestos (branch tip 81a2bdc)
-- ==============================================================================

CREATE TABLE public.treatment_plan_items (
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
  CONSTRAINT fk_treatment_plan_items_plan_tenant
    FOREIGN KEY (plan_id, tenant_id)
    REFERENCES public.treatment_plans(id, tenant_id)
    ON DELETE CASCADE,
  CONSTRAINT fk_treatment_plan_items_tenant
    FOREIGN KEY (tenant_id)
    REFERENCES public.tenants(id)
    ON DELETE CASCADE
);

CREATE INDEX idx_treatment_plan_items_plan ON public.treatment_plan_items(plan_id);
CREATE INDEX idx_treatment_plan_items_tenant ON public.treatment_plan_items(tenant_id);
CREATE INDEX idx_treatment_plan_items_status ON public.treatment_plan_items(status);

ALTER TABLE public.treatment_plan_items ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.treatment_plan_items TO authenticated;

CREATE POLICY "Tenant members can view plan items"
  ON public.treatment_plan_items FOR SELECT
  TO authenticated
  USING (tenant_id IN (SELECT tm.tenant_id FROM public.tenant_members tm WHERE tm.user_id = auth.uid()));

CREATE POLICY "Tenant members can insert plan items"
  ON public.treatment_plan_items FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id IN (SELECT tm.tenant_id FROM public.tenant_members tm WHERE tm.user_id = auth.uid()));

CREATE POLICY "Tenant members can update plan items"
  ON public.treatment_plan_items FOR UPDATE
  TO authenticated
  USING (tenant_id IN (SELECT tm.tenant_id FROM public.tenant_members tm WHERE tm.user_id = auth.uid()))
  WITH CHECK (tenant_id IN (SELECT tm.tenant_id FROM public.tenant_members tm WHERE tm.user_id = auth.uid()));

CREATE POLICY "Tenant members can delete plan items"
  ON public.treatment_plan_items FOR DELETE
  TO authenticated
  USING (tenant_id IN (SELECT tm.tenant_id FROM public.tenant_members tm WHERE tm.user_id = auth.uid()));

-- Trigger para validar consistencia matemática de precios y descuentos en items
CREATE OR REPLACE FUNCTION public.validate_treatment_plan_item_financials()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.price < 0 THEN
    RAISE EXCEPTION 'El precio no puede ser negativo: %', NEW.price
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.discount_percent < 0 OR NEW.discount_percent > 100 THEN
    RAISE EXCEPTION 'discount_percent debe estar entre 0 y 100: %', NEW.discount_percent
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.discount_amount < 0 THEN
    RAISE EXCEPTION 'discount_amount no puede ser negativo: %', NEW.discount_amount
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.discount_amount > NEW.price THEN
    RAISE EXCEPTION 'discount_amount (%) no puede exceder el precio (%)', NEW.discount_amount, NEW.price
      USING ERRCODE = 'check_violation';
  END IF;

  -- Precedencia y consistencia de descuento:
  IF NEW.discount_amount > 0 THEN
    IF NEW.discount_percent > 0 THEN
      IF ROUND(NEW.price * NEW.discount_percent / 100.0, 2) <> NEW.discount_amount THEN
        IF TG_OP = 'UPDATE' AND NEW.discount_percent <> OLD.discount_percent THEN
          NEW.discount_amount := ROUND(NEW.price * NEW.discount_percent / 100.0, 2);
        ELSE
          IF NEW.price > 0 THEN
            NEW.discount_percent := ROUND(NEW.discount_amount / NEW.price * 100.0, 2);
          END IF;
        END IF;
      END IF;
    ELSE
      IF NEW.price > 0 THEN
        NEW.discount_percent := ROUND(NEW.discount_amount / NEW.price * 100.0, 2);
      END IF;
    END IF;
  ELSIF NEW.discount_percent > 0 THEN
    NEW.discount_amount := ROUND(NEW.price * NEW.discount_percent / 100.0, 2);
  END IF;

  NEW.final_price := ROUND(NEW.price - NEW.discount_amount, 2);
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_validate_item_financials
  BEFORE INSERT OR UPDATE ON public.treatment_plan_items
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_treatment_plan_item_financials();

-- ==============================================================================
-- STEP 5: TABLE 4 - clinical_evolutions (Evoluciones Clínicas Odontológicas)
-- Source: feat/planes-tratamiento-evolucion (commit b378423)
-- ==============================================================================

CREATE TABLE public.clinical_evolutions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  plan_id UUID NOT NULL,
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  item_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  doctor_id UUID NOT NULL,
  doctor_name TEXT NOT NULL,
  notes TEXT NOT NULL,
  complications TEXT,
  materials TEXT,
  signature TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_clinical_evolutions_plan_tenant
    FOREIGN KEY (plan_id, tenant_id)
    REFERENCES public.treatment_plans(id, tenant_id)
    ON DELETE CASCADE
);

CREATE INDEX idx_clinical_evolutions_plan ON public.clinical_evolutions(plan_id);
CREATE INDEX idx_clinical_evolutions_patient ON public.clinical_evolutions(patient_id);
CREATE INDEX idx_clinical_evolutions_tenant ON public.clinical_evolutions(tenant_id);

ALTER TABLE public.clinical_evolutions ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.clinical_evolutions TO authenticated;

CREATE POLICY "Tenant members can view clinical evolutions"
  ON public.clinical_evolutions FOR SELECT
  TO authenticated
  USING (tenant_id IN (SELECT tm.tenant_id FROM public.tenant_members tm WHERE tm.user_id = auth.uid()));

CREATE POLICY "Tenant members can insert clinical evolutions"
  ON public.clinical_evolutions FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id IN (SELECT tm.tenant_id FROM public.tenant_members tm WHERE tm.user_id = auth.uid()));

CREATE POLICY "Tenant members can update clinical evolutions"
  ON public.clinical_evolutions FOR UPDATE
  TO authenticated
  USING (tenant_id IN (SELECT tm.tenant_id FROM public.tenant_members tm WHERE tm.user_id = auth.uid()))
  WITH CHECK (tenant_id IN (SELECT tm.tenant_id FROM public.tenant_members tm WHERE tm.user_id = auth.uid()));

CREATE POLICY "Tenant members can delete clinical evolutions"
  ON public.clinical_evolutions FOR DELETE
  TO authenticated
  USING (tenant_id IN (SELECT tm.tenant_id FROM public.tenant_members tm WHERE tm.user_id = auth.uid()));

-- Trigger de coherencia relacional para evoluciones:
-- Valida paciente, plan, pertenencia de doctor y propiedad de item_ids
CREATE OR REPLACE FUNCTION public.check_clinical_evolutions_coherence()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_patient_tenant UUID;
  v_plan_tenant UUID;
  v_plan_patient UUID;
  v_invalid_item_count INT;
BEGIN
  -- 1. Validar que doctor_id coincida con auth.uid() en contextos interactivos
  IF auth.uid() IS NOT NULL AND NEW.doctor_id <> auth.uid() THEN
    RAISE EXCEPTION 'Incoherencia relacional: El doctor_id debe coincidir con el usuario autenticado.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- 2. Validar notas clínicas no vacías
  IF NEW.notes IS NULL OR pg_catalog.btrim(NEW.notes) = '' THEN
    RAISE EXCEPTION 'La nota clinica es obligatoria.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- 3. Validar paciente
  SELECT p.tenant_id INTO v_patient_tenant
  FROM public.patients p
  WHERE p.id = NEW.patient_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Incoherencia relacional: Paciente no encontrado.'
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF v_patient_tenant <> NEW.tenant_id THEN
    RAISE EXCEPTION 'Incoherencia relacional: El paciente no pertenece al tenant de la evolucion.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- 4. Validar plan
  SELECT tp.tenant_id, tp.patient_id INTO v_plan_tenant, v_plan_patient
  FROM public.treatment_plans tp
  WHERE tp.id = NEW.plan_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Incoherencia relacional: Plan de tratamiento no encontrado.'
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF v_plan_tenant <> NEW.tenant_id THEN
    RAISE EXCEPTION 'Incoherencia relacional: El plan de tratamiento no pertenece al tenant de la evolucion.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_plan_patient <> NEW.patient_id THEN
    RAISE EXCEPTION 'Incoherencia relacional: El plan de tratamiento no pertenece al paciente indicado.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- 5. Validar que el doctor sea miembro activo del tenant
  IF NOT EXISTS (
    SELECT 1 FROM public.tenant_members tm
    WHERE tm.tenant_id = NEW.tenant_id AND (tm.user_id = NEW.doctor_id OR tm.id = NEW.doctor_id)
  ) THEN
    RAISE EXCEPTION 'Incoherencia relacional: El doctor indicado no es miembro del tenant.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- 6. Validar que todos los item_ids pertenezcan al plan y tenant indicados
  IF NEW.item_ids IS NOT NULL AND jsonb_typeof(NEW.item_ids) = 'array' AND jsonb_array_length(NEW.item_ids) > 0 THEN
    SELECT COUNT(*) INTO v_invalid_item_count
    FROM jsonb_array_elements_text(NEW.item_ids) AS item_elem
    WHERE NOT EXISTS (
      SELECT 1 FROM public.treatment_plan_items tpi
      WHERE tpi.id = item_elem::uuid
        AND tpi.plan_id = NEW.plan_id
        AND tpi.tenant_id = NEW.tenant_id
    );

    IF v_invalid_item_count > 0 THEN
      RAISE EXCEPTION 'Incoherencia relacional: Uno o mas item_ids no pertenecen al plan o tenant especificado.'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_check_clinical_evolutions_coherence
  BEFORE INSERT OR UPDATE ON public.clinical_evolutions
  FOR EACH ROW
  EXECUTE FUNCTION public.check_clinical_evolutions_coherence();

-- ==============================================================================
-- STEP 6: RPC evolve_treatment_items_atomic
-- Source: feat/planes-tratamiento-evolucion (commit b378423)
-- Identical body between permanent and rehearsal candidate DDL.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.evolve_treatment_items_atomic(
  p_plan_id UUID,
  p_item_ids UUID[],
  p_notes TEXT,
  p_doctor_id UUID,
  p_doctor_name TEXT,
  p_date DATE DEFAULT CURRENT_DATE,
  p_complications TEXT DEFAULT NULL,
  p_materials TEXT DEFAULT NULL,
  p_signature TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, auth, pg_catalog
AS $$
DECLARE
  v_tenant_id UUID;
  v_patient_id UUID;
  v_caller_uid UUID;
  v_item_count INTEGER;
  v_total_items INTEGER;
  v_completed_items INTEGER;
  v_total_completed NUMERIC(10,2);
  v_progress_percent INTEGER;
  v_new_plan_status TEXT;
  v_current_plan_status TEXT;
  v_evolution_id UUID;
  v_result JSONB;
BEGIN
  -- 1. Validaciones básicas de parámetros
  IF p_plan_id IS NULL THEN
    RAISE EXCEPTION 'p_plan_id es requerido.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_item_ids IS NULL OR array_length(p_item_ids, 1) IS NULL OR array_length(p_item_ids, 1) = 0 THEN
    RAISE EXCEPTION 'Debe seleccionar al menos una prestacion para evolucionar.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_notes IS NULL OR pg_catalog.btrim(p_notes) = '' THEN
    RAISE EXCEPTION 'La nota clinica es obligatoria.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_doctor_id IS NULL THEN
    RAISE EXCEPTION 'El identificador UUID del odontologo es requerido.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF p_doctor_name IS NULL OR pg_catalog.btrim(p_doctor_name) = '' THEN
    RAISE EXCEPTION 'El nombre del odontologo es requerido.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- 2. Validar identidad del llamador autenticado
  v_caller_uid := auth.uid();
  IF v_caller_uid IS NULL THEN
    RAISE EXCEPTION 'Operacion no autorizada: llamador no autenticado.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_doctor_id <> v_caller_uid THEN
    RAISE EXCEPTION 'No se permite suplantar la identidad de otro profesional.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- 3. Bloquear el plan de tratamiento para evitar condiciones concurrentes
  SELECT tp.tenant_id, tp.patient_id, tp.status
  INTO v_tenant_id, v_patient_id, v_current_plan_status
  FROM public.treatment_plans tp
  WHERE tp.id = p_plan_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Plan de tratamiento % no encontrado o inaccesible.', p_plan_id
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF v_current_plan_status = 'cancelled' THEN
    RAISE EXCEPTION 'No se pueden evolucionar prestaciones de un plan de tratamiento cancelado.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.tenant_members tm
    WHERE tm.tenant_id = v_tenant_id AND tm.user_id = v_caller_uid
  ) THEN
    RAISE EXCEPTION 'No tiene permisos en el tenant del plan de tratamiento.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- 4. Bloquear y validar ítems
  PERFORM 1
  FROM public.treatment_plan_items tpi
  WHERE tpi.id = ANY(p_item_ids)
  FOR UPDATE;

  SELECT COUNT(*)
  INTO v_item_count
  FROM public.treatment_plan_items tpi
  WHERE tpi.id = ANY(p_item_ids)
    AND tpi.plan_id = p_plan_id
    AND tpi.tenant_id = v_tenant_id;

  IF v_item_count <> array_length(p_item_ids, 1) THEN
    RAISE EXCEPTION 'Uno o mas items no pertenecen al plan %, al tenant, o son invalidos.', p_plan_id
      USING ERRCODE = 'check_violation';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.treatment_plan_items tpi
    WHERE tpi.id = ANY(p_item_ids) AND tpi.status <> 'pending'
  ) THEN
    RAISE EXCEPTION 'Uno o mas items ya fueron realizados o cancelados previamente.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- 5. Actualizar el estado de los items a completed
  UPDATE public.treatment_plan_items
  SET
    status = 'completed',
    completed_at = pg_catalog.now(),
    completed_by = v_caller_uid,
    doctor_id = p_doctor_id,
    doctor_name = pg_catalog.btrim(p_doctor_name),
    updated_at = pg_catalog.now()
  WHERE id = ANY(p_item_ids)
    AND plan_id = p_plan_id
    AND tenant_id = v_tenant_id;

  -- 6. Recalcular totales y progreso financiero del plan
  SELECT
    COALESCE(SUM(final_price) FILTER (WHERE status = 'completed'), 0.00),
    COUNT(*) FILTER (WHERE status <> 'cancelled'),
    COUNT(*) FILTER (WHERE status = 'completed')
  INTO
    v_total_completed,
    v_total_items,
    v_completed_items
  FROM public.treatment_plan_items
  WHERE plan_id = p_plan_id
    AND tenant_id = v_tenant_id;

  IF v_total_items > 0 THEN
    v_progress_percent := ROUND((v_completed_items::numeric / v_total_items::numeric) * 100);
  ELSE
    v_progress_percent := 0;
  END IF;

  IF v_completed_items = v_total_items AND v_total_items > 0 THEN
    v_new_plan_status := 'completed';
  ELSIF v_current_plan_status = 'draft' THEN
    v_new_plan_status := 'in_progress';
  ELSE
    v_new_plan_status := v_current_plan_status;
  END IF;

  UPDATE public.treatment_plans
  SET
    total_completed = v_total_completed,
    total_cost = total,
    progress_percent = v_progress_percent,
    status = v_new_plan_status,
    updated_at = pg_catalog.now()
  WHERE id = p_plan_id
    AND tenant_id = v_tenant_id;

  -- 7. Insertar registro de evolución clínica
  INSERT INTO public.clinical_evolutions (
    tenant_id,
    plan_id,
    patient_id,
    item_ids,
    date,
    doctor_id,
    doctor_name,
    notes,
    complications,
    materials,
    signature,
    created_at,
    updated_at
  ) VALUES (
    v_tenant_id,
    p_plan_id,
    v_patient_id,
    pg_catalog.to_jsonb(p_item_ids),
    COALESCE(p_date, CURRENT_DATE),
    p_doctor_id,
    pg_catalog.btrim(p_doctor_name),
    pg_catalog.btrim(p_notes),
    CASE WHEN p_complications IS NOT NULL THEN pg_catalog.btrim(p_complications) ELSE NULL END,
    CASE WHEN p_materials IS NOT NULL THEN pg_catalog.btrim(p_materials) ELSE NULL END,
    CASE WHEN p_signature IS NOT NULL THEN pg_catalog.btrim(p_signature) ELSE NULL END,
    pg_catalog.now(),
    pg_catalog.now()
  )
  RETURNING id INTO v_evolution_id;

  -- 8. Respuesta estructurada
  v_result := jsonb_build_object(
    'success', true,
    'evolution', jsonb_build_object(
      'id', v_evolution_id,
      'tenant_id', v_tenant_id,
      'plan_id', p_plan_id,
      'patient_id', v_patient_id,
      'item_ids', pg_catalog.to_jsonb(p_item_ids),
      'date', COALESCE(p_date, CURRENT_DATE),
      'doctor_id', p_doctor_id,
      'doctor_name', pg_catalog.btrim(p_doctor_name),
      'notes', pg_catalog.btrim(p_notes),
      'complications', pg_catalog.btrim(p_complications),
      'materials', pg_catalog.btrim(p_materials),
      'signature', pg_catalog.btrim(p_signature),
      'created_at', pg_catalog.now()
    ),
    'updated_item_ids', pg_catalog.to_jsonb(p_item_ids),
    'plan_financials', jsonb_build_object(
      'total_completed', v_total_completed,
      'progress_percent', v_progress_percent,
      'status', v_new_plan_status
    )
  );

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.evolve_treatment_items_atomic(UUID, UUID[], TEXT, UUID, TEXT, DATE, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.evolve_treatment_items_atomic(UUID, UUID[], TEXT, UUID, TEXT, DATE, TEXT, TEXT, TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION public.evolve_treatment_items_atomic(UUID, UUID[], TEXT, UUID, TEXT, DATE, TEXT, TEXT, TEXT) TO authenticated;

-- ==============================================================================
-- STEP 7: SHARED STORAGE TRIGGER RESTORATION (IF FUNCTION EXISTS)
-- ==============================================================================

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'update_storage_bytes'
  ) THEN
    CREATE TRIGGER trg_storage_treatment_plans
      AFTER INSERT OR UPDATE OR DELETE ON public.treatment_plans
      FOR EACH ROW
      EXECUTE FUNCTION public.update_storage_bytes();
  END IF;
END $$;

COMMIT;
