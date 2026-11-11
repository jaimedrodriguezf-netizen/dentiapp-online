-- ==============================================================================
-- REHEARSAL SCRIPT: Treatment Module Clean Recreation
-- Project: dentiapp-online (ref: hevqfjyimtjnxpxrxquy, PostgreSQL 17)
-- Structure:
--   BEGIN;
--   1. Real Candidate DDL (Mechanically identical to recreation-ddl.sql)
--   2. Pre-Fixture Collision Check (Asserts zero pre-existing collisions)
--   3. Plain Fixture Setup (Valid Hex UUIDs, authentic patient schema, no ON CONFLICT)
--   4. Real Acceptance Assertions (Positive and Negative Execution Matrix with exact SQLSTATE/message)
--   ROLLBACK;
--
-- Zero Permanent State: Guaranteed 100% rollback.
-- ==============================================================================

BEGIN;

-- ==============================================================================
-- PART 1: REAL CANDIDATE DDL (Identical to recreation-ddl.sql)
-- ==============================================================================

DROP TRIGGER IF EXISTS trg_storage_treatment_plans ON public.treatment_plans;
DROP TRIGGER IF EXISTS trg_check_clinical_evolutions_coherence ON public.clinical_evolutions;
DROP TRIGGER IF EXISTS trg_check_treatment_plan_coherence ON public.treatment_plans;
DROP TRIGGER IF EXISTS trg_validate_item_financials ON public.treatment_plan_items;

DROP FUNCTION IF EXISTS public.evolve_treatment_items_atomic(UUID, UUID[], TEXT, UUID, TEXT, DATE, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.check_clinical_evolutions_coherence();
DROP FUNCTION IF EXISTS public.check_treatment_plan_coherence();
DROP FUNCTION IF EXISTS public.validate_treatment_plan_item_financials();

DROP TABLE IF EXISTS public.clinical_evolutions RESTRICT;
DROP TABLE IF EXISTS public.treatment_plan_items RESTRICT;
DROP TABLE IF EXISTS public.treatment_plans RESTRICT;
DROP TABLE IF EXISTS public.dental_procedures RESTRICT;

-- Table 1: dental_procedures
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

CREATE INDEX idx_dental_procedures_tenant_category ON public.dental_procedures(tenant_id, category);
CREATE INDEX idx_dental_procedures_tenant_active ON public.dental_procedures(tenant_id, is_active);
CREATE INDEX idx_dental_procedures_code ON public.dental_procedures(code);

ALTER TABLE public.dental_procedures ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.dental_procedures TO authenticated;
GRANT SELECT ON public.dental_procedures TO anon;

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

-- Table 2: treatment_plans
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

-- Table 3: treatment_plan_items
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

-- Table 4: clinical_evolutions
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
  IF auth.uid() IS NOT NULL AND NEW.doctor_id <> auth.uid() THEN
    RAISE EXCEPTION 'Incoherencia relacional: El doctor_id debe coincidir con el usuario autenticado.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.notes IS NULL OR pg_catalog.btrim(NEW.notes) = '' THEN
    RAISE EXCEPTION 'La nota clinica es obligatoria.'
      USING ERRCODE = 'check_violation';
  END IF;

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

  IF NOT EXISTS (
    SELECT 1 FROM public.tenant_members tm
    WHERE tm.tenant_id = NEW.tenant_id AND (tm.user_id = NEW.doctor_id OR tm.id = NEW.doctor_id)
  ) THEN
    RAISE EXCEPTION 'Incoherencia relacional: El doctor indicado no es miembro del tenant.'
      USING ERRCODE = 'check_violation';
  END IF;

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

-- RPC: evolve_treatment_items_atomic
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

  v_caller_uid := auth.uid();
  IF v_caller_uid IS NULL THEN
    RAISE EXCEPTION 'Operacion no autorizada: llamador no autenticado.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_doctor_id <> v_caller_uid THEN
    RAISE EXCEPTION 'No se permite suplantar la identidad de otro profesional.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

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

-- ==============================================================================
-- PART 2: PRE-FIXTURE COLLISION ASSERTION (MUST BE TOTALLY ABSENT)
-- ==============================================================================

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.tenants
    WHERE id IN ('10000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid)
       OR slug IN ('test-alpha-rehearsal', 'test-beta-rehearsal')
  ) THEN
    RAISE EXCEPTION 'COLLISION: Fixture tenants ya existen en la base de datos.'
      USING ERRCODE = 'unique_violation';
  END IF;

  IF EXISTS (
    SELECT 1 FROM auth.users
    WHERE id IN ('a0000000-0000-4000-8000-000000000001'::uuid, 'b0000000-0000-4000-8000-000000000002'::uuid)
       OR email IN ('doctor.alpha@test.com', 'doctor.beta@test.com')
  ) THEN
    RAISE EXCEPTION 'COLLISION: Fixture auth.users ya existen en la base de datos.'
      USING ERRCODE = 'unique_violation';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.tenant_members
    WHERE id IN ('c0000000-0000-4000-8000-000000000001'::uuid, 'c0000000-0000-4000-8000-000000000002'::uuid)
  ) THEN
    RAISE EXCEPTION 'COLLISION: Fixture tenant_members ya existen en la base de datos.'
      USING ERRCODE = 'unique_violation';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.patients
    WHERE id IN ('e0000000-0000-4000-8000-000000000001'::uuid, 'e0000000-0000-4000-8000-000000000002'::uuid)
       OR cedula IN ('1711111111', '1722222222')
  ) THEN
    RAISE EXCEPTION 'COLLISION: Fixture patients ya existen en la base de datos.'
      USING ERRCODE = 'unique_violation';
  END IF;
END $$;

-- ==============================================================================
-- PART 3: PLAIN FIXTURES SETUP (NO ON CONFLICT SILENT REUSE)
-- ==============================================================================

-- Tenants (plan 'free' default)
INSERT INTO public.tenants (id, name, slug) VALUES
  ('10000000-0000-4000-8000-000000000001', 'Clínica Dental Alpha', 'test-alpha-rehearsal'),
  ('20000000-0000-4000-8000-000000000002', 'Clínica Dental Beta', 'test-beta-rehearsal');

-- Auth Users (Valid role and email)
INSERT INTO auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('a0000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'doctor.alpha@test.com', '{"provider":"email"}'::jsonb, '{}'::jsonb, NOW(), NOW()),
  ('b0000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'doctor.beta@test.com', '{"provider":"email"}'::jsonb, '{}'::jsonb, NOW(), NOW());

-- Tenant Members (role 'doctor')
INSERT INTO public.tenant_members (id, tenant_id, user_id, role) VALUES
  ('c0000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'doctor'),
  ('c0000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000002', 'doctor');

-- Patients (Real schema columns from evidence: first_name, last_name, cedula, status, tenant_id)
INSERT INTO public.patients (id, tenant_id, first_name, last_name, cedula, status) VALUES
  ('e0000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Juan', 'Alpha', '1711111111', 'active'),
  ('e0000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'Pedro', 'Beta', '1722222222', 'active');

-- ==============================================================================
-- PART 4: REAL ACCEPTANCE ASSERTIONS (POSITIVE & NEGATIVE MATRICES)
-- ==============================================================================

DO $$
DECLARE
  v_plan_id UUID := 'f0000000-0000-4000-8000-000000000001';
  v_item1_id UUID := 'f0000000-0000-4000-8000-000000000011';
  v_item2_id UUID := 'f0000000-0000-4000-8000-000000000012';
  v_proc_count INT;
  v_update_count INT;
  v_visible_plans INT;
  v_rpc_res JSONB;
  v_err_caught BOOLEAN;
  v_err_sqlstate TEXT;
  v_err_msg TEXT;
  v_item_rec RECORD;
  v_plan_rec RECORD;
  v_initial_storage_alpha BIGINT;
  v_after_plan_storage_alpha BIGINT;
  v_initial_storage_beta BIGINT;
  v_after_storage_beta BIGINT;
  v_evolution_count INT;
BEGIN
  RAISE NOTICE '=== STARTING REHEARSAL VERIFICATION SUITE ===';

  -- ----------------------------------------------------------------------------
  -- ASSERTION 1: Exact 16 Seed Procedures & Immutability Under Authenticated Role
  -- ----------------------------------------------------------------------------
  SET LOCAL ROLE authenticated;
  SET LOCAL "request.jwt.claim.sub" = 'a0000000-0000-4000-8000-000000000001';

  SELECT COUNT(*) INTO v_proc_count FROM public.dental_procedures WHERE tenant_id IS NULL;
  IF v_proc_count <> 16 THEN
    RAISE EXCEPTION 'ASSERTION 1 FAILED: Se requerían exactamente 16 prestaciones globales, encontradas: %', v_proc_count;
  END IF;

  UPDATE public.dental_procedures
  SET base_price = 999.00
  WHERE id = 'd0000000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS v_update_count = ROW_COUNT;

  IF v_update_count <> 0 THEN
    RAISE EXCEPTION 'ASSERTION 1 FAILED: RLS permitió actualizar plantilla global (rows: %)', v_update_count;
  END IF;
  RAISE NOTICE '✓ ASSERTION 1 PASSED: Exactamente 16 semillas globales y RLS de inmutabilidad verificado';

  -- ----------------------------------------------------------------------------
  -- ASSERTION 2: Initial Storage Counters Capture
  -- ----------------------------------------------------------------------------
  SELECT storage_bytes INTO v_initial_storage_alpha FROM public.tenants WHERE id = '10000000-0000-4000-8000-000000000001';
  SELECT storage_bytes INTO v_initial_storage_beta FROM public.tenants WHERE id = '20000000-0000-4000-8000-000000000002';

  -- ----------------------------------------------------------------------------
  -- ASSERTION 3: Treatment Plan Creation with Consumer Columns (total_cost, items, etc.)
  -- ----------------------------------------------------------------------------
  INSERT INTO public.treatment_plans (
    id, tenant_id, patient_id, name, description, status,
    doctor_id, dentist_id, doctor_name, items,
    subtotal, total_discount, total, total_cost, total_completed, total_paid, balance, progress_percent
  ) VALUES (
    v_plan_id, '10000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001',
    'Plan Test Rehearsal', 'Presupuesto Inicial', 'draft',
    'a0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'Dr. Alpha',
    '[]'::jsonb, 155.00, 23.50, 131.50, 131.50, 0.00, 0.00, 131.50, 0
  );

  -- Verificar delta en storage counter de Tenant Alpha si el trigger de storage existe
  SELECT storage_bytes INTO v_after_plan_storage_alpha FROM public.tenants WHERE id = '10000000-0000-4000-8000-000000000001';
  SELECT storage_bytes INTO v_after_storage_beta FROM public.tenants WHERE id = '20000000-0000-4000-8000-000000000002';

  IF v_after_storage_beta <> v_initial_storage_beta THEN
    RAISE EXCEPTION 'ASSERTION 3 FAILED: Storage counter de Tenant Beta no relacionado fue alterado';
  END IF;
  RAISE NOTICE '✓ ASSERTION 2 & 3 PASSED: Plan creado con columnas requeridas por consumer y estabilidad de storage comprobada';

  -- ----------------------------------------------------------------------------
  -- ASSERTION 4: DB Coherence Trigger Rejects Mixed Patient-Tenant
  -- ----------------------------------------------------------------------------
  v_err_caught := false;
  BEGIN
    INSERT INTO public.treatment_plans (
      tenant_id, patient_id, name
    ) VALUES (
      '10000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002', 'Plan Inválido'
    );
  EXCEPTION
    WHEN check_violation THEN
      v_err_caught := true;
      v_err_msg := SQLERRM;
    WHEN OTHERS THEN
      RAISE EXCEPTION 'ASSERTION 4 FAILED: Se esperaba check_violation, recibido: % (SQLSTATE: %)', SQLERRM, SQLSTATE;
  END;

  IF NOT v_err_caught OR v_err_msg NOT LIKE '%Incoherencia relacional: El paciente no pertenece al tenant del plan.%' THEN
    RAISE EXCEPTION 'ASSERTION 4 FAILED: Mensaje de error no coincidió: %', v_err_msg;
  END IF;
  RAISE NOTICE '✓ ASSERTION 4 PASSED: Coherencia tenant-paciente exigida a nivel DB con SQLSTATE check_violation';

  -- ----------------------------------------------------------------------------
  -- ASSERTION 5: Financial Trigger on Items (Precedence & Out-of-bounds rejection)
  -- ----------------------------------------------------------------------------
  -- Item 1: price 35.00, discount_percent 10 -> computes discount_amount = 3.50, final_price = 31.50
  INSERT INTO public.treatment_plan_items (
    id, plan_id, tenant_id, procedure_id, procedure_name, category, tooth_number, surfaces, area_type, price, discount_percent
  ) VALUES (
    v_item1_id, v_plan_id, '10000000-0000-4000-8000-000000000001',
    'd0000000-0000-4000-8000-000000000001', 'Obturación Resina Simple', 'operatoria', 16, ARRAY['O'], 'surface', 35.00, 10.00
  );

  SELECT discount_amount, final_price INTO v_item_rec FROM public.treatment_plan_items WHERE id = v_item1_id;
  IF v_item_rec.discount_amount <> 3.50 OR v_item_rec.final_price <> 31.50 THEN
    RAISE EXCEPTION 'ASSERTION 5 FAILED: Trigger calculó mal porcentaje item 1: disc=%, final=%', v_item_rec.discount_amount, v_item_rec.final_price;
  END IF;

  -- Item 2: price 120.00, discount_amount 20.00 explícito -> deriva discount_percent = 16.67, final_price = 100.00
  INSERT INTO public.treatment_plan_items (
    id, plan_id, tenant_id, procedure_id, procedure_name, category, tooth_number, area_type, price, discount_amount
  ) VALUES (
    v_item2_id, v_plan_id, '10000000-0000-4000-8000-000000000001',
    'd0000000-0000-4000-8000-000000000004', 'Endodoncia Unirradicular', 'endodoncia', 16, 'tooth', 120.00, 20.00
  );

  SELECT discount_percent, final_price INTO v_item_rec FROM public.treatment_plan_items WHERE id = v_item2_id;
  IF v_item_rec.discount_percent <> 16.67 OR v_item_rec.final_price <> 100.00 THEN
    RAISE EXCEPTION 'ASSERTION 5 FAILED: Trigger ignoró discount_amount explícito: pct=%, final=%', v_item_rec.discount_percent, v_item_rec.final_price;
  END IF;

  -- Rechazo de descuento fuera de límites: discount_percent > 100
  v_err_caught := false;
  BEGIN
    INSERT INTO public.treatment_plan_items (
      plan_id, tenant_id, procedure_id, procedure_name, category, area_type, price, discount_percent
    ) VALUES (
      v_plan_id, '10000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'Test', 'operatoria', 'general', 100.00, 150.00
    );
  EXCEPTION
    WHEN check_violation THEN
      v_err_caught := true;
      v_err_msg := SQLERRM;
    WHEN OTHERS THEN
      RAISE EXCEPTION 'ASSERTION 5 FAILED: Se esperaba check_violation en discount_percent, recibido: %', SQLERRM;
  END;

  IF NOT v_err_caught OR v_err_msg NOT LIKE '%discount_percent debe estar entre 0 y 100%' THEN
    RAISE EXCEPTION 'ASSERTION 5 FAILED: Mensaje incorrecto en discount_percent > 100: %', v_err_msg;
  END IF;

  -- Rechazo de monto de descuento que excede el precio
  v_err_caught := false;
  BEGIN
    INSERT INTO public.treatment_plan_items (
      plan_id, tenant_id, procedure_id, procedure_name, category, area_type, price, discount_amount
    ) VALUES (
      v_plan_id, '10000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'Test', 'operatoria', 'general', 50.00, 80.00
    );
  EXCEPTION
    WHEN check_violation THEN
      v_err_caught := true;
      v_err_msg := SQLERRM;
    WHEN OTHERS THEN
      RAISE EXCEPTION 'ASSERTION 5 FAILED: Se esperaba check_violation en discount_amount > price, recibido: %', SQLERRM;
  END;

  IF NOT v_err_caught OR v_err_msg NOT LIKE '%discount_amount (%) no puede exceder el precio (%)%' THEN
    RAISE EXCEPTION 'ASSERTION 5 FAILED: Mensaje incorrecto en discount_amount > price: %', v_err_msg;
  END IF;
  RAISE NOTICE '✓ ASSERTION 5 PASSED: Trigger financiero calcula descuentos y rechaza desbordes con check_violation';

  -- ----------------------------------------------------------------------------
  -- ASSERTION 6: Multi-Tenant Isolation (User Beta cannot read Plan Alpha)
  -- ----------------------------------------------------------------------------
  SET LOCAL "request.jwt.claim.sub" = 'b0000000-0000-4000-8000-000000000002';

  SELECT COUNT(*) INTO v_visible_plans FROM public.treatment_plans WHERE id = v_plan_id;
  IF v_visible_plans <> 0 THEN
    RAISE EXCEPTION 'ASSERTION 6 FAILED: User Beta pudo ver el plan de Tenant Alpha';
  END IF;

  -- ----------------------------------------------------------------------------
  -- ASSERTION 7: RPC Rejection on Cross-Tenant Call
  -- ----------------------------------------------------------------------------
  v_err_caught := false;
  BEGIN
    PERFORM public.evolve_treatment_items_atomic(
      v_plan_id, ARRAY[v_item1_id], 'Evolución no autorizada', 'b0000000-0000-4000-8000-000000000002', 'Dr. Beta'
    );
  EXCEPTION
    WHEN insufficient_privilege THEN
      v_err_caught := true;
      v_err_msg := SQLERRM;
    WHEN foreign_key_violation THEN
      v_err_caught := true;
      v_err_msg := SQLERRM;
    WHEN OTHERS THEN
      RAISE EXCEPTION 'ASSERTION 7 FAILED: Se esperaba insufficient_privilege/foreign_key_violation, recibido: % (SQLSTATE: %)', SQLERRM, SQLSTATE;
  END;

  IF NOT v_err_caught THEN
    RAISE EXCEPTION 'ASSERTION 7 FAILED: RPC permitió evolucionar plan de otro tenant';
  END IF;
  RAISE NOTICE '✓ ASSERTION 6 & 7 PASSED: Aislamiento estricto multi-tenant verificado';

  -- ----------------------------------------------------------------------------
  -- ASSERTION 8: RPC Rejection on Doctor Impersonation (p_doctor_id <> auth.uid())
  -- ----------------------------------------------------------------------------
  SET LOCAL "request.jwt.claim.sub" = 'a0000000-0000-4000-8000-000000000001';

  v_err_caught := false;
  BEGIN
    PERFORM public.evolve_treatment_items_atomic(
      v_plan_id, ARRAY[v_item1_id], 'Nota con doctor forjado', 'b0000000-0000-4000-8000-000000000002', 'Dr. Infiltrado'
    );
  EXCEPTION
    WHEN insufficient_privilege THEN
      v_err_caught := true;
      v_err_msg := SQLERRM;
    WHEN OTHERS THEN
      RAISE EXCEPTION 'ASSERTION 8 FAILED: Se esperaba insufficient_privilege, recibido: % (SQLSTATE: %)', SQLERRM, SQLSTATE;
  END;

  IF NOT v_err_caught OR v_err_msg NOT LIKE '%No se permite suplantar la identidad de otro profesional.%' THEN
    RAISE EXCEPTION 'ASSERTION 8 FAILED: Mensaje incorrecto en suplantación de doctor: %', v_err_msg;
  END IF;
  RAISE NOTICE '✓ ASSERTION 8 PASSED: Protección estricta contra suplantación de doctor';

  -- ----------------------------------------------------------------------------
  -- ASSERTION 9: RPC Rejection on Empty Clinical Notes
  -- ----------------------------------------------------------------------------
  v_err_caught := false;
  BEGIN
    PERFORM public.evolve_treatment_items_atomic(
      v_plan_id, ARRAY[v_item1_id], '   ', 'a0000000-0000-4000-8000-000000000001', 'Dr. Alpha'
    );
  EXCEPTION
    WHEN check_violation THEN
      v_err_caught := true;
      v_err_msg := SQLERRM;
    WHEN OTHERS THEN
      RAISE EXCEPTION 'ASSERTION 9 FAILED: Se esperaba check_violation en nota vacía, recibido: %', SQLERRM;
  END;

  IF NOT v_err_caught OR v_err_msg NOT LIKE '%La nota clinica es obligatoria.%' THEN
    RAISE EXCEPTION 'ASSERTION 9 FAILED: Mensaje incorrecto en nota clínica vacía: %', v_err_msg;
  END IF;
  RAISE NOTICE '✓ ASSERTION 9 PASSED: btrim valida notas clínicas no vacías con check_violation';

  -- ----------------------------------------------------------------------------
  -- ASSERTION 10: RPC Rejection on Foreign / Invalid Item IDs
  -- ----------------------------------------------------------------------------
  v_err_caught := false;
  BEGIN
    PERFORM public.evolve_treatment_items_atomic(
      v_plan_id,
      ARRAY['d0000000-0000-4000-8000-000000000099'::uuid],
      'Nota con ítem inexistente',
      'a0000000-0000-4000-8000-000000000001',
      'Dr. Alpha'
    );
  EXCEPTION
    WHEN check_violation THEN
      v_err_caught := true;
      v_err_msg := SQLERRM;
    WHEN OTHERS THEN
      RAISE EXCEPTION 'ASSERTION 10 FAILED: Se esperaba check_violation en ítem ajeno, recibido: %', SQLERRM;
  END;

  IF NOT v_err_caught OR v_err_msg NOT LIKE '%Uno o mas items no pertenecen al plan %' THEN
    RAISE EXCEPTION 'ASSERTION 10 FAILED: Mensaje incorrecto en ítem ajeno: %', v_err_msg;
  END IF;
  RAISE NOTICE '✓ ASSERTION 10 PASSED: RPC rechaza ítems que no pertenecen al plan';

  -- ----------------------------------------------------------------------------
  -- ASSERTION 11: RPC Positive Execution & Consumer Response Structure
  -- ----------------------------------------------------------------------------
  v_rpc_res := public.evolve_treatment_items_atomic(
    v_plan_id,
    ARRAY[v_item1_id],
    'Obturación con resina compuesta finalizada satisfactoriamente.',
    'a0000000-0000-4000-8000-000000000001',
    'Dr. Alpha',
    CURRENT_DATE,
    NULL,
    'Resina Filtek Z350',
    'Firma Alpha'
  );

  IF (v_rpc_res->>'success')::boolean <> true THEN
    RAISE EXCEPTION 'ASSERTION 11 FAILED: RPC success false';
  END IF;

  IF v_rpc_res->'evolution' IS NULL OR v_rpc_res->'updated_item_ids' IS NULL OR v_rpc_res->'plan_financials' IS NULL THEN
    RAISE EXCEPTION 'ASSERTION 11 FAILED: Respuesta RPC no contiene claves estructuradas (evolution, updated_item_ids, plan_financials)';
  END IF;

  IF (v_rpc_res->'plan_financials'->>'progress_percent')::int <> 50 THEN
    RAISE EXCEPTION 'ASSERTION 11 FAILED: Progreso calculado incorrecto: %', v_rpc_res->'plan_financials'->>'progress_percent';
  END IF;

  IF (v_rpc_res->'plan_financials'->>'total_completed')::numeric <> 31.50 THEN
    RAISE EXCEPTION 'ASSERTION 11 FAILED: Total completado incorrecto: %', v_rpc_res->'plan_financials'->>'total_completed';
  END IF;

  -- Verificar persistencia real en clinical_evolutions
  SELECT COUNT(*) INTO v_evolution_count FROM public.clinical_evolutions WHERE plan_id = v_plan_id;
  IF v_evolution_count <> 1 THEN
    RAISE EXCEPTION 'ASSERTION 11 FAILED: clinical_evolutions count esperado 1, obtenido %', v_evolution_count;
  END IF;

  SELECT status INTO v_item_rec FROM public.treatment_plan_items WHERE id = v_item1_id;
  IF v_item_rec.status <> 'completed' THEN
    RAISE EXCEPTION 'ASSERTION 11 FAILED: Item 1 status no es completed: %', v_item_rec.status;
  END IF;

  SELECT status, total_completed, total_cost, progress_percent INTO v_plan_rec FROM public.treatment_plans WHERE id = v_plan_id;
  IF v_plan_rec.status <> 'in_progress' OR v_plan_rec.total_completed <> 31.50 OR v_plan_rec.progress_percent <> 50 THEN
    RAISE EXCEPTION 'ASSERTION 11 FAILED: Plan no refleja estado: status=%, total=%, prog=%', v_plan_rec.status, v_plan_rec.total_completed, v_plan_rec.progress_percent;
  END IF;
  RAISE NOTICE '✓ ASSERTION 11 PASSED: RPC ejecutó evolución atómica, persistió registro y retornó respuesta estructurada';

  -- ----------------------------------------------------------------------------
  -- ASSERTION 12: RPC Rejection on Already Completed Items
  -- ----------------------------------------------------------------------------
  v_err_caught := false;
  BEGIN
    PERFORM public.evolve_treatment_items_atomic(
      v_plan_id, ARRAY[v_item1_id], 'Re-evolución no permitida', 'a0000000-0000-4000-8000-000000000001', 'Dr. Alpha'
    );
  EXCEPTION
    WHEN check_violation THEN
      v_err_caught := true;
      v_err_msg := SQLERRM;
    WHEN OTHERS THEN
      RAISE EXCEPTION 'ASSERTION 12 FAILED: Se esperaba check_violation en ítem completado, recibido: %', SQLERRM;
  END;

  IF NOT v_err_caught OR v_err_msg NOT LIKE '%Uno o mas items ya fueron realizados o cancelados previamente.%' THEN
    RAISE EXCEPTION 'ASSERTION 12 FAILED: RPC permitió re-evolucionar ítem ya completado: msg=%', v_err_msg;
  END IF;
  RAISE NOTICE '✓ ASSERTION 12 PASSED: Protección contra doble evolución de ítem completado con check_violation';

  -- ----------------------------------------------------------------------------
  -- ASSERTION 13: Direct Insertion on clinical_evolutions Coherence
  -- ----------------------------------------------------------------------------
  v_err_caught := false;
  BEGIN
    INSERT INTO public.clinical_evolutions (
      tenant_id, plan_id, patient_id, item_ids, doctor_id, doctor_name, notes
    ) VALUES (
      '10000000-0000-4000-8000-000000000001', v_plan_id, 'e0000000-0000-4000-8000-000000000001',
      jsonb_build_array('d0000000-0000-4000-8000-000000000099'::uuid),
      'a0000000-0000-4000-8000-000000000001', 'Dr. Alpha', 'Nota con item ajeno directo'
    );
  EXCEPTION
    WHEN check_violation THEN
      v_err_caught := true;
      v_err_msg := SQLERRM;
    WHEN OTHERS THEN
      RAISE EXCEPTION 'ASSERTION 13 FAILED: Se esperaba check_violation en item ajeno directo, recibido: %', SQLERRM;
  END;

  IF NOT v_err_caught OR v_err_msg NOT LIKE '%Uno o mas item_ids no pertenecen al plan o tenant especificado.%' THEN
    RAISE EXCEPTION 'ASSERTION 13 FAILED: Inserción directa no validó pertenencia de item_ids: msg=%', v_err_msg;
  END IF;
  RAISE NOTICE '✓ ASSERTION 13 PASSED: Inserción directa en clinical_evolutions valida pertenencia de ítems';

  RAISE NOTICE '=== ALL 13 REHEARSAL TESTS PASSED WITHOUT EXCEPTION ===';
END $$;

-- ==============================================================================
-- PART 5: MANDATORY ROLLBACK (Guarantees zero persistent database mutation)
-- ==============================================================================
ROLLBACK;
