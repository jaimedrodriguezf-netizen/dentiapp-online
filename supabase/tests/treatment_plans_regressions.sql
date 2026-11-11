-- ==============================================================================
-- SQL REGRESSION TESTS: Treatment Plans & Financial Budget Schema (015)
-- Compatible con dental_procedures (014) y clinical_evolutions (016)
-- ==============================================================================

BEGIN;

-- 1. Setup de fixtures aislados de prueba
DO $$
DECLARE
  v_tenant_a UUID := 'a0000000-0000-0000-0000-000000000001';
  v_tenant_b UUID := 'b0000000-0000-0000-0000-000000000002';
  v_patient_a UUID := 'a1000000-0000-0000-0000-000000000001';
  v_patient_b UUID := 'b1000000-0000-0000-0000-000000000002';
  v_plan_a UUID := 'a2000000-0000-0000-0000-000000000001';
BEGIN
  -- Insertar tenants
  INSERT INTO public.tenants (id, name, slug)
  VALUES 
    (v_tenant_a, 'Clínica A', 'clinica-a'),
    (v_tenant_b, 'Clínica B', 'clinica-b')
  ON CONFLICT (id) DO NOTHING;

  -- Insertar pacientes en sus respectivos tenants
  INSERT INTO public.patients (id, tenant_id, first_name, last_name, cedula)
  VALUES 
    (v_patient_a, v_tenant_a, 'Juan', 'Pérez', '1710000001'),
    (v_patient_b, v_tenant_b, 'María', 'López', '1720000002')
  ON CONFLICT (id) DO NOTHING;
END $$;

-- 2. REGRESIÓN: Restricciones CHECK numéricas no negativas
DO $$
DECLARE
  v_tenant_a UUID := 'a0000000-0000-0000-0000-000000000001';
  v_patient_a UUID := 'a1000000-0000-0000-0000-000000000001';
  v_error_caught BOOLEAN := false;
BEGIN
  BEGIN
    INSERT INTO public.treatment_plans (tenant_id, patient_id, name, subtotal, balance)
    VALUES (v_tenant_a, v_patient_a, 'Plan Inválido', -50.00, -10.00);
  EXCEPTION WHEN check_violation THEN
    v_error_caught := true;
  END;

  IF NOT v_error_caught THEN
    RAISE EXCEPTION 'REGRESSION DEFECT: treatment_plans permitió subtotal o balance negativo.';
  END IF;
END $$;

-- 3. REGRESIÓN: Restricción de clave foránea compuesta (plan_id, tenant_id)
-- Impide asociar un ítem a un plan de otro tenant
DO $$
DECLARE
  v_tenant_a UUID := 'a0000000-0000-0000-0000-000000000001';
  v_tenant_b UUID := 'b0000000-0000-0000-0000-000000000002';
  v_patient_a UUID := 'a1000000-0000-0000-0000-000000000001';
  v_plan_a UUID := 'a2000000-0000-0000-0000-000000000001';
  v_error_caught BOOLEAN := false;
BEGIN
  -- Insertar plan legítimo en Tenant A
  INSERT INTO public.treatment_plans (id, tenant_id, patient_id, name, status)
  VALUES (v_plan_a, v_tenant_a, v_patient_a, 'Plan Ortodoncia A', 'draft')
  ON CONFLICT (id) DO NOTHING;

  -- Intentar insertar un ítem con tenant_b que referencia el plan_a de tenant_a
  BEGIN
    INSERT INTO public.treatment_plan_items (
      plan_id, tenant_id, procedure_id, procedure_name, category, price, final_price
    ) VALUES (
      v_plan_a, v_tenant_b, 'd0000000-0000-4000-8000-000000000001', 'Obturación', 'operatoria', 35.00, 35.00
    );
  EXCEPTION WHEN foreign_key_violation THEN
    v_error_caught := true;
  END;

  IF NOT v_error_caught THEN
    RAISE EXCEPTION 'REGRESSION DEFECT: fk_treatment_plan_items_plan_tenant permitió cruce de tenant entre ítem y plan.';
  END IF;
END $$;

-- 4. REGRESIÓN: Descuento porcentual acotado [0, 100]
DO $$
DECLARE
  v_tenant_a UUID := 'a0000000-0000-0000-0000-000000000001';
  v_plan_a UUID := 'a2000000-0000-0000-0000-000000000001';
  v_error_caught BOOLEAN := false;
BEGIN
  BEGIN
    INSERT INTO public.treatment_plan_items (
      plan_id, tenant_id, procedure_id, procedure_name, category, price, discount_percent, final_price
    ) VALUES (
      v_plan_a, v_tenant_a, 'd0000000-0000-4000-8000-000000000001', 'Obturación', 'operatoria', 35.00, 150.00, 0.00
    );
  EXCEPTION WHEN check_violation THEN
    v_error_caught := true;
  END;

  IF NOT v_error_caught THEN
    RAISE EXCEPTION 'REGRESSION DEFECT: treatment_plan_items permitió descuento porcentual > 100%%.';
  END IF;
END $$;

ROLLBACK;
