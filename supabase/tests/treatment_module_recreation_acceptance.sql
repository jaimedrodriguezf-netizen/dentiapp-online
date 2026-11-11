-- ==============================================================================
-- ACCEPTANCE TEST MATRIX: Treatment Module Clean Recreation
-- Project: dentiapp-online (ref: hevqfjyimtjnxpxrxquy)
-- Strictly executed inside BEGIN ... ROLLBACK transaction block.
-- Zero permanent mutations. Evaluates real candidate tables, composite FKs, RLS, and RPC.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. SETUP TEST FIXTURES (Tenants, Users, Memberships, Patients)
-- Using strictly valid hex UUIDs and authentic patient schema
-- ------------------------------------------------------------------------------

-- Assert valid UUID parsing before any insertion
DO $$
BEGIN
  PERFORM '10000000-0000-4000-8000-000000000001'::uuid;
  PERFORM '20000000-0000-4000-8000-000000000002'::uuid;
  PERFORM 'a0000000-0000-4000-8000-000000000001'::uuid;
  PERFORM 'b0000000-0000-4000-8000-000000000002'::uuid;
  PERFORM 'c0000000-0000-4000-8000-000000000001'::uuid;
  PERFORM 'c0000000-0000-4000-8000-000000000002'::uuid;
  PERFORM 'e0000000-0000-4000-8000-000000000001'::uuid;
  PERFORM 'e0000000-0000-4000-8000-000000000002'::uuid;
  PERFORM 'f0000000-0000-4000-8000-000000000001'::uuid;
  PERFORM 'f0000000-0000-4000-8000-000000000011'::uuid;
  PERFORM 'f0000000-0000-4000-8000-000000000012'::uuid;
END $$;

-- Fictional Tenants
INSERT INTO public.tenants (id, name, slug) VALUES
  ('10000000-0000-4000-8000-000000000001', 'Clínica Dental Alpha', 'test-alpha-acceptance'),
  ('20000000-0000-4000-8000-000000000002', 'Clínica Dental Beta', 'test-beta-acceptance')
ON CONFLICT (id) DO NOTHING;

-- Fictional Auth Users in auth.users
INSERT INTO auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('a0000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'doctor.alpha@test.com', '{"provider":"email"}'::jsonb, '{}'::jsonb, NOW(), NOW()),
  ('b0000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'doctor.beta@test.com', '{"provider":"email"}'::jsonb, '{}'::jsonb, NOW(), NOW())
ON CONFLICT (id) DO NOTHING;

-- Fictional Tenant Memberships with role 'doctor'
INSERT INTO public.tenant_members (id, tenant_id, user_id, role) VALUES
  ('c0000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'doctor'),
  ('c0000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000002', 'doctor')
ON CONFLICT (id) DO NOTHING;

-- Fictional Patients (Real schema: first_name, last_name, cedula, status, tenant_id)
INSERT INTO public.patients (id, tenant_id, first_name, last_name, cedula, status) VALUES
  ('e0000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Juan', 'Alpha', '1711111111', 'active'),
  ('e0000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'Pedro', 'Beta', '1722222222', 'active')
ON CONFLICT (id) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 2. TEST SUITE AS AUTHENTICATED ROLES
-- ------------------------------------------------------------------------------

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
  v_err_msg TEXT;
  v_item_rec RECORD;
  v_plan_rec RECORD;
BEGIN
  RAISE NOTICE '=== STARTING TREATMENT MODULE ACCEPTANCE MATRIX ===';

  -- ----------------------------------------------------------------------------
  -- TEST 1: Global Procedures Visibility & Immutability (Tenant Alpha)
  -- ----------------------------------------------------------------------------
  SET LOCAL ROLE authenticated;
  SET LOCAL "request.jwt.claim.sub" = 'a0000000-0000-4000-8000-000000000001';

  SELECT COUNT(*) INTO v_proc_count FROM public.dental_procedures WHERE tenant_id IS NULL;
  IF v_proc_count < 16 THEN
    RAISE EXCEPTION 'TEST 1 FAILED: Se esperaban al menos 16 prestaciones globales, encontradas: %', v_proc_count;
  END IF;

  UPDATE public.dental_procedures
  SET base_price = 999.00
  WHERE id = 'd0000000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS v_update_count = ROW_COUNT;

  IF v_update_count <> 0 THEN
    RAISE EXCEPTION 'TEST 1 FAILED: RLS permitió actualizar plantilla global (filas modificadas: %)', v_update_count;
  END IF;
  RAISE NOTICE '✓ TEST 1 PASSED: Catálogo global visible y protegido contra escrituras no autorizadas';

  -- ----------------------------------------------------------------------------
  -- TEST 2: Treatment Plan and Item Creation (Preserves Consumer Columns total_cost, items, etc.)
  -- ----------------------------------------------------------------------------
  INSERT INTO public.treatment_plans (
    id, tenant_id, patient_id, name, description, status,
    doctor_id, dentist_id, doctor_name, items,
    subtotal, total_discount, total, total_cost, total_completed, total_paid, balance, progress_percent
  ) VALUES (
    v_plan_id, '10000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001',
    'Plan Test Alpha', 'Descripción del tratamiento', 'draft',
    'a0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'Dr. Alpha',
    '[]'::jsonb, 155.00, 3.50, 151.50, 151.50, 0.00, 0.00, 151.50, 0
  );

  -- Coherence trigger assertion: inserting a plan with Patient B in Tenant A MUST FAIL
  v_err_caught := false;
  BEGIN
    INSERT INTO public.treatment_plans (
      tenant_id, patient_id, name
    ) VALUES (
      '10000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002', 'Plan Incoherente'
    );
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
    v_err_msg := SQLERRM;
  END;

  IF NOT v_err_caught OR v_err_msg NOT LIKE '%Incoherencia relacional: El paciente no pertenece al tenant del plan.%' THEN
    RAISE EXCEPTION 'TEST 2 FAILED: Trigger de coherencia no bloqueó paciente de otro tenant: msg=%', v_err_msg;
  END IF;

  -- Item 1: Obturación con 10% descuento -> trigger calcula discount_amount = 3.50, final_price = 31.50
  INSERT INTO public.treatment_plan_items (
    id, plan_id, tenant_id, procedure_id, procedure_name, category, tooth_number, surfaces, area_type, price, discount_percent
  ) VALUES (
    v_item1_id, v_plan_id, '10000000-0000-4000-8000-000000000001',
    'd0000000-0000-4000-8000-000000000001', 'Obturación Resina Simple', 'operatoria', 16, ARRAY['O'], 'surface', 35.00, 10.00
  );

  -- Item 2: Endodoncia sin descuento
  INSERT INTO public.treatment_plan_items (
    id, plan_id, tenant_id, procedure_id, procedure_name, category, tooth_number, area_type, price, discount_percent
  ) VALUES (
    v_item2_id, v_plan_id, '10000000-0000-4000-8000-000000000001',
    'd0000000-0000-4000-8000-000000000004', 'Endodoncia Unirradicular', 'endodoncia', 16, 'tooth', 120.00, 0.00
  );

  SELECT discount_amount, final_price INTO v_item_rec FROM public.treatment_plan_items WHERE id = v_item1_id;
  IF v_item_rec.discount_amount <> 3.50 OR v_item_rec.final_price <> 31.50 THEN
    RAISE EXCEPTION 'TEST 2 FAILED: Trigger financiero calculó mal: discount=%, final=%', v_item_rec.discount_amount, v_item_rec.final_price;
  END IF;
  RAISE NOTICE '✓ TEST 2 PASSED: Plan e ítems creados con coherencia y cálculo trigger verificado';

  -- ----------------------------------------------------------------------------
  -- TEST 3: Cross-Tenant Isolation (User Beta cannot read or mutate Plan Alpha)
  -- ----------------------------------------------------------------------------
  SET LOCAL "request.jwt.claim.sub" = 'b0000000-0000-4000-8000-000000000002';

  SELECT COUNT(*) INTO v_visible_plans FROM public.treatment_plans WHERE id = v_plan_id;
  IF v_visible_plans <> 0 THEN
    RAISE EXCEPTION 'TEST 3 FAILED: User Beta pudo ver el plan de Tenant Alpha';
  END IF;

  v_err_caught := false;
  BEGIN
    INSERT INTO public.treatment_plan_items (
      plan_id, tenant_id, procedure_id, procedure_name, category, area_type, price
    ) VALUES (
      v_plan_id, '20000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000001', 'Cross Item', 'operatoria', 'general', 50.00
    );
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
  END;

  IF NOT v_err_caught THEN
    RAISE EXCEPTION 'TEST 3 FAILED: FK compuesta permitió mezclar tenant_id de item y plan';
  END IF;
  RAISE NOTICE '✓ TEST 3 PASSED: Aislamiento estricto multi-tenant verificado';

  -- ----------------------------------------------------------------------------
  -- TEST 4: RPC Negative Case - Cross-Tenant Evolution Call Rejection
  -- ----------------------------------------------------------------------------
  v_err_caught := false;
  BEGIN
    PERFORM public.evolve_treatment_items_atomic(
      v_plan_id, ARRAY[v_item1_id], 'Nota maliciosa', 'b0000000-0000-4000-8000-000000000002', 'Dr. Beta'
    );
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
  END;

  IF NOT v_err_caught THEN
    RAISE EXCEPTION 'TEST 4 FAILED: RPC permitió evolucionar plan de otro tenant';
  END IF;
  RAISE NOTICE '✓ TEST 4 PASSED: RPC rechaza llamadas cruzadas entre tenants';

  -- ----------------------------------------------------------------------------
  -- TEST 5: RPC Negative Case - Tampered Doctor ID Rejection (Impersonation check)
  -- ----------------------------------------------------------------------------
  SET LOCAL "request.jwt.claim.sub" = 'a0000000-0000-4000-8000-000000000001';

  v_err_caught := false;
  BEGIN
    PERFORM public.evolve_treatment_items_atomic(
      v_plan_id, ARRAY[v_item1_id], 'Nota con doctor adulterado', 'b0000000-0000-4000-8000-000000000002', 'Dr. Infiltrado'
    );
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
    v_err_msg := SQLERRM;
  END;

  IF NOT v_err_caught OR v_err_msg NOT LIKE '%No se permite suplantar la identidad de otro profesional.%' THEN
    RAISE EXCEPTION 'TEST 5 FAILED: RPC permitió doctor que no coincide con auth.uid: msg=%', v_err_msg;
  END IF;
  RAISE NOTICE '✓ TEST 5 PASSED: RPC valida coincidencia estricta con auth.uid()';

  -- ----------------------------------------------------------------------------
  -- TEST 6: RPC Negative Case - Empty Notes Rejection
  -- ----------------------------------------------------------------------------
  v_err_caught := false;
  BEGIN
    PERFORM public.evolve_treatment_items_atomic(
      v_plan_id, ARRAY[v_item1_id], '   ', 'a0000000-0000-4000-8000-000000000001', 'Dr. Alpha'
    );
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
    v_err_msg := SQLERRM;
  END;

  IF NOT v_err_caught OR v_err_msg NOT LIKE '%La nota clinica es obligatoria.%' THEN
    RAISE EXCEPTION 'TEST 6 FAILED: RPC permitió notas clínicas en blanco: msg=%', v_err_msg;
  END IF;
  RAISE NOTICE '✓ TEST 6 PASSED: RPC valida notas clínicas no vacías con btrim';

  -- ----------------------------------------------------------------------------
  -- TEST 7: RPC Positive Case - Atomic Evolution & Structured Response
  -- ----------------------------------------------------------------------------
  v_rpc_res := public.evolve_treatment_items_atomic(
    v_plan_id,
    ARRAY[v_item1_id],
    'Obturación con resina fotocurable realizada conforme a protocolo.',
    'a0000000-0000-4000-8000-000000000001',
    'Dr. Alpha',
    CURRENT_DATE,
    NULL,
    'Resina Filtek Z350',
    'Firma Alpha'
  );

  IF (v_rpc_res->>'success')::boolean <> true THEN
    RAISE EXCEPTION 'TEST 7 FAILED: RPC retornó success false';
  END IF;

  -- Validar respuesta estructurada requerida por consumer actions.ts
  IF v_rpc_res->'evolution' IS NULL OR v_rpc_res->'updated_item_ids' IS NULL OR v_rpc_res->'plan_financials' IS NULL THEN
    RAISE EXCEPTION 'TEST 7 FAILED: Respuesta RPC no contiene la estructura requerida (evolution, updated_item_ids, plan_financials)';
  END IF;

  IF (v_rpc_res->'plan_financials'->>'progress_percent')::int <> 50 THEN
    RAISE EXCEPTION 'TEST 7 FAILED: Progreso calculado esperado 50%%, obtenido %', v_rpc_res->'plan_financials'->>'progress_percent';
  END IF;

  IF (v_rpc_res->'plan_financials'->>'total_completed')::numeric <> 31.50 THEN
    RAISE EXCEPTION 'TEST 7 FAILED: Total completado esperado 31.50, obtenido %', v_rpc_res->'plan_financials'->>'total_completed';
  END IF;

  -- Verificar estado del ítem y del plan
  SELECT status INTO v_item_rec FROM public.treatment_plan_items WHERE id = v_item1_id;
  IF v_item_rec.status <> 'completed' THEN
    RAISE EXCEPTION 'TEST 7 FAILED: Item 1 status no pasó a completed: %', v_item_rec.status;
  END IF;

  SELECT status, total_completed, progress_percent INTO v_plan_rec FROM public.treatment_plans WHERE id = v_plan_id;
  IF v_plan_rec.status <> 'in_progress' OR v_plan_rec.total_completed <> 31.50 OR v_plan_rec.progress_percent <> 50 THEN
    RAISE EXCEPTION 'TEST 7 FAILED: Estado del plan no refleja evolución: status=%, completed=%, prog=%', v_plan_rec.status, v_plan_rec.total_completed, v_plan_rec.progress_percent;
  END IF;
  RAISE NOTICE '✓ TEST 7 PASSED: Evolución atómica ejecutada y respuesta estructurada validada';

  -- ----------------------------------------------------------------------------
  -- TEST 8: RPC Negative Case - Re-evolving Completed Item Rejection
  -- ----------------------------------------------------------------------------
  v_err_caught := false;
  BEGIN
    PERFORM public.evolve_treatment_items_atomic(
      v_plan_id, ARRAY[v_item1_id], 'Segunda evolución no permitida', 'a0000000-0000-4000-8000-000000000001', 'Dr. Alpha'
    );
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
    v_err_msg := SQLERRM;
  END;

  IF NOT v_err_caught OR v_err_msg NOT LIKE '%Uno o mas items ya fueron realizados o cancelados previamente.%' THEN
    RAISE EXCEPTION 'TEST 8 FAILED: RPC permitió re-evolucionar un ítem ya completado: msg=%', v_err_msg;
  END IF;
  RAISE NOTICE '✓ TEST 8 PASSED: Protección contra doble evolución de ítem completado';

  RAISE NOTICE '=== ALL 8 ACCEPTANCE TESTS PASSED SUCCESSFULLY IN TRANSACTION ===';
END $$;

ROLLBACK;
