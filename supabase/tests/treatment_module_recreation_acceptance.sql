-- ==============================================================================
-- ACCEPTANCE TEST MATRIX: Treatment Module Clean Recreation
-- Project: dentiapp-online (ref: hevqfjyimtjnxpxrxquy)
-- Strictly executed inside BEGIN ... ROLLBACK transaction block.
-- Zero permanent mutations. Evaluates real tables, composite FKs, RLS, and RPC.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. SETUP TEST FIXTURES (Tenants, Users, Memberships, Patients)
-- ------------------------------------------------------------------------------

-- Fictional Tenants
INSERT INTO public.tenants (id, name, slug) VALUES
  ('t0000000-0000-4000-8000-000000000001', 'Clínica Dental Alpha', 'test-alpha'),
  ('t0000000-0000-4000-8000-000000000002', 'Clínica Dental Beta', 'test-beta')
ON CONFLICT (id) DO NOTHING;

-- Fictional Auth Users in auth.users
INSERT INTO auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('u0000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'doctor.alpha@test.com', '{"provider":"email"}'::jsonb, '{}'::jsonb, NOW(), NOW()),
  ('u0000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'doctor.beta@test.com', '{"provider":"email"}'::jsonb, '{}'::jsonb, NOW(), NOW())
ON CONFLICT (id) DO NOTHING;

-- Fictional Tenant Memberships with role 'doctor'
INSERT INTO public.tenant_members (id, tenant_id, user_id, role) VALUES
  ('m0000000-0000-4000-8000-000000000001', 't0000000-0000-4000-8000-000000000001', 'u0000000-0000-4000-8000-000000000001', 'doctor'),
  ('m0000000-0000-4000-8000-000000000002', 't0000000-0000-4000-8000-000000000002', 'u0000000-0000-4000-8000-000000000002', 'doctor')
ON CONFLICT (id) DO NOTHING;

-- Fictional Patients
INSERT INTO public.patients (id, tenant_id, first_name, last_name, document_type, document_number) VALUES
  ('p0000000-0000-4000-8000-000000000001', 't0000000-0000-4000-8000-000000000001', 'Juan', 'Alpha', 'CI', '11111111'),
  ('p0000000-0000-4000-8000-000000000002', 't0000000-0000-4000-8000-000000000002', 'Pedro', 'Beta', 'CI', '22222222')
ON CONFLICT (id) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 2. TEST SUITE AS ANONYMOUS / AUTHENTICATED ROLES
-- ------------------------------------------------------------------------------

DO $$
DECLARE
  v_plan_id UUID := '11111111-1111-4000-8000-000000000001';
  v_item1_id UUID := '22222222-2222-4000-8000-000000000001';
  v_item2_id UUID := '22222222-2222-4000-8000-000000000002';
  v_proc_count INT;
  v_update_count INT;
  v_visible_plans INT;
  v_rpc_res JSONB;
  v_err_caught BOOLEAN;
  v_item_rec RECORD;
  v_plan_rec RECORD;
BEGIN
  RAISE NOTICE '=== STARTING TREATMENT MODULE ACCEPTANCE MATRIX ===';

  -- ----------------------------------------------------------------------------
  -- TEST 1: Global Procedures Visibility & Immutability (Tenant Alpha)
  -- ----------------------------------------------------------------------------
  SET LOCAL ROLE authenticated;
  SET LOCAL "request.jwt.claim.sub" = 'u0000000-0000-4000-8000-000000000001';

  SELECT COUNT(*) INTO v_proc_count FROM public.dental_procedures WHERE tenant_id IS NULL;
  IF v_proc_count < 16 THEN
    RAISE EXCEPTION 'TEST 1 FAILED: Se esperaban al menos 16 prestaciones globales, encontradas: %', v_proc_count;
  END IF;

  -- Intentar modificar plantilla global como usuario autenticado (debe fallar / 0 rows)
  UPDATE public.dental_procedures
  SET base_price = 999.00
  WHERE id = 'd0000000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS v_update_count = ROW_COUNT;

  IF v_update_count <> 0 THEN
    RAISE EXCEPTION 'TEST 1 FAILED: RLS permitió actualizar plantilla global (filas modificadas: %)', v_update_count;
  END IF;
  RAISE NOTICE '✓ TEST 1 PASSED: Catálogo global visible y protegido contra escrituras no autorizadas';

  -- ----------------------------------------------------------------------------
  -- TEST 2: Treatment Plan and Item Creation with Financial Trigger (Tenant Alpha)
  -- ----------------------------------------------------------------------------
  INSERT INTO public.treatment_plans (
    id, tenant_id, patient_id, name, status, doctor_id, doctor_name, subtotal, total, balance
  ) VALUES (
    v_plan_id, 't0000000-0000-4000-8000-000000000001', 'p0000000-0000-4000-8000-000000000001',
    'Plan Test Alpha', 'approved', 'u0000000-0000-4000-8000-000000000001', 'Dr. Alpha', 155.00, 151.50, 151.50
  );

  -- Item 1: Obturación con 10% descuento
  INSERT INTO public.treatment_plan_items (
    id, plan_id, tenant_id, procedure_id, procedure_name, category, tooth_number, surfaces, area_type, price, discount_percent
  ) VALUES (
    v_item1_id, v_plan_id, 't0000000-0000-4000-8000-000000000001',
    'd0000000-0000-4000-8000-000000000001', 'Obturación Resina Simple', 'operatoria', 16, ARRAY['O'], 'surface', 35.00, 10.00
  );

  -- Item 2: Endodoncia sin descuento
  INSERT INTO public.treatment_plan_items (
    id, plan_id, tenant_id, procedure_id, procedure_name, category, tooth_number, area_type, price, discount_percent
  ) VALUES (
    v_item2_id, v_plan_id, 't0000000-0000-4000-8000-000000000001',
    'd0000000-0000-4000-8000-000000000004', 'Endodoncia Unirradicular', 'endodoncia', 16, 'tooth', 120.00, 0.00
  );

  -- Validar cálculo de trigger en Item 1
  SELECT discount_amount, final_price INTO v_item_rec FROM public.treatment_plan_items WHERE id = v_item1_id;
  IF v_item_rec.discount_amount <> 3.50 OR v_item_rec.final_price <> 31.50 THEN
    RAISE EXCEPTION 'TEST 2 FAILED: Trigger financiero calculó mal: discount=%, final=%', v_item_rec.discount_amount, v_item_rec.final_price;
  END IF;
  RAISE NOTICE '✓ TEST 2 PASSED: Plan e ítems creados con coherencia y cálculo trigger verificado';

  -- ----------------------------------------------------------------------------
  -- TEST 3: Cross-Tenant Isolation (User Beta cannot read or mutate Plan Alpha)
  -- ----------------------------------------------------------------------------
  SET LOCAL "request.jwt.claim.sub" = 'u0000000-0000-4000-8000-000000000002';

  SELECT COUNT(*) INTO v_visible_plans FROM public.treatment_plans WHERE id = v_plan_id;
  IF v_visible_plans <> 0 THEN
    RAISE EXCEPTION 'TEST 3 FAILED: User Beta pudo ver el plan de Tenant Alpha';
  END IF;

  -- Intentar insertar item en plan de Tenant Alpha como Tenant Beta (debe violar FK compuesta y RLS)
  v_err_caught := false;
  BEGIN
    INSERT INTO public.treatment_plan_items (
      plan_id, tenant_id, procedure_id, procedure_name, category, area_type, price
    ) VALUES (
      v_plan_id, 't0000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000001', 'Cross Item', 'operatoria', 'general', 50.00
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
      v_plan_id, ARRAY[v_item1_id], 'Nota maliciosa', 'u0000000-0000-4000-8000-000000000002', 'Dr. Beta'
    );
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
  END;

  IF NOT v_err_caught THEN
    RAISE EXCEPTION 'TEST 4 FAILED: RPC permitió evolucionar plan de otro tenant';
  END IF;
  RAISE NOTICE '✓ TEST 4 PASSED: RPC rechaza llamadas cruzadas entre tenants';

  -- ----------------------------------------------------------------------------
  -- TEST 5: RPC Negative Case - Tampered Doctor ID Rejection
  -- ----------------------------------------------------------------------------
  SET LOCAL "request.jwt.claim.sub" = 'u0000000-0000-4000-8000-000000000001';

  v_err_caught := false;
  BEGIN
    PERFORM public.evolve_treatment_items_atomic(
      v_plan_id, ARRAY[v_item1_id], 'Nota con doctor adulterado', 'u0000000-0000-4000-8000-000000000002', 'Dr. Infiltrado'
    );
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
  END;

  IF NOT v_err_caught THEN
    RAISE EXCEPTION 'TEST 5 FAILED: RPC permitió doctor que no pertenece al tenant';
  END IF;
  RAISE NOTICE '✓ TEST 5 PASSED: RPC valida membresía del profesional en el tenant';

  -- ----------------------------------------------------------------------------
  -- TEST 6: RPC Negative Case - Empty Notes Rejection
  -- ----------------------------------------------------------------------------
  v_err_caught := false;
  BEGIN
    PERFORM public.evolve_treatment_items_atomic(
      v_plan_id, ARRAY[v_item1_id], '   ', 'u0000000-0000-4000-8000-000000000001', 'Dr. Alpha'
    );
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
  END;

  IF NOT v_err_caught THEN
    RAISE EXCEPTION 'TEST 6 FAILED: RPC permitió notas clínicas en blanco';
  END IF;
  RAISE NOTICE '✓ TEST 6 PASSED: RPC valida notas clínicas no vacías con btrim';

  -- ----------------------------------------------------------------------------
  -- TEST 7: RPC Positive Case - Atomic Evolution Execution
  -- ----------------------------------------------------------------------------
  v_rpc_res := public.evolve_treatment_items_atomic(
    v_plan_id,
    ARRAY[v_item1_id],
    'Obturación con resina fotocurable realizada conforme a protocolo.',
    'u0000000-0000-4000-8000-000000000001',
    'Dr. Alpha',
    CURRENT_DATE,
    NULL,
    'Resina Filtek Z350',
    'Firma Alpha'
  );

  IF (v_rpc_res->>'success')::boolean <> true THEN
    RAISE EXCEPTION 'TEST 7 FAILED: RPC retornó success false';
  END IF;

  IF (v_rpc_res->>'progress_percent')::int <> 50 THEN
    RAISE EXCEPTION 'TEST 7 FAILED: Progreso calculado esperado 50%%, obtenido %', v_rpc_res->>'progress_percent';
  END IF;

  IF (v_rpc_res->>'total_completed')::numeric <> 31.50 THEN
    RAISE EXCEPTION 'TEST 7 FAILED: Total completado esperado 31.50, obtenido %', v_rpc_res->>'total_completed';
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
  RAISE NOTICE '✓ TEST 7 PASSED: Evolución atómica ejecutada y plan actualizado correctamente';

  -- ----------------------------------------------------------------------------
  -- TEST 8: RPC Negative Case - Re-evolving Completed Item Rejection
  -- ----------------------------------------------------------------------------
  v_err_caught := false;
  BEGIN
    PERFORM public.evolve_treatment_items_atomic(
      v_plan_id, ARRAY[v_item1_id], 'Segunda evolución no permitida', 'u0000000-0000-4000-8000-000000000001', 'Dr. Alpha'
    );
  EXCEPTION WHEN OTHERS THEN
    v_err_caught := true;
  END;

  IF NOT v_err_caught THEN
    RAISE EXCEPTION 'TEST 8 FAILED: RPC permitió re-evolucionar un ítem ya completado';
  END IF;
  RAISE NOTICE '✓ TEST 8 PASSED: Protección contra doble evolución de ítem completado';

  RAISE NOTICE '=== ALL 8 ACCEPTANCE TESTS PASSED SUCCESSFULLY IN TRANSACTION ===';
END $$;

-- Rollback obligatorio para asegurar cero artefactos residuales en base de datos
ROLLBACK;
