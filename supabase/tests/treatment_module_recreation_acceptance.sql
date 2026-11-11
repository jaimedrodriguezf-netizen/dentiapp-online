-- ==============================================================================
-- ACCEPTANCE TEST MATRIX: Treatment Module Clean Recreation
-- Project: dentiapp-online (ref: hevqfjyimtjnxpxrxquy, PostgreSQL 17)
-- Strictly executed inside BEGIN ... ROLLBACK transaction block.
-- Zero permanent mutations. Evaluates real candidate tables, composite FKs, RLS, and RPC.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. PRE-FIXTURE COLLISION ASSERTION
-- ------------------------------------------------------------------------------

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.tenants
    WHERE id IN ('10000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000002'::uuid)
       OR slug IN ('test-alpha-acceptance', 'test-beta-acceptance')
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

-- ------------------------------------------------------------------------------
-- 2. PLAIN FIXTURES SETUP (NO ON CONFLICT SILENT REUSE)
-- ------------------------------------------------------------------------------

INSERT INTO public.tenants (id, name, slug) VALUES
  ('10000000-0000-4000-8000-000000000001', 'Clínica Dental Alpha', 'test-alpha-acceptance'),
  ('20000000-0000-4000-8000-000000000002', 'Clínica Dental Beta', 'test-beta-acceptance');

INSERT INTO auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('a0000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'doctor.alpha@test.com', '{"provider":"email"}'::jsonb, '{}'::jsonb, NOW(), NOW()),
  ('b0000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'doctor.beta@test.com', '{"provider":"email"}'::jsonb, '{}'::jsonb, NOW(), NOW());

INSERT INTO public.tenant_members (id, tenant_id, user_id, role) VALUES
  ('c0000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'doctor'),
  ('c0000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000002', 'doctor');

INSERT INTO public.patients (id, tenant_id, first_name, last_name, cedula, status) VALUES
  ('e0000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Juan', 'Alpha', '1711111111', 'active'),
  ('e0000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'Pedro', 'Beta', '1722222222', 'active');

-- ------------------------------------------------------------------------------
-- 3. ACCEPTANCE TEST ASSERTIONS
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
  v_evolution_count INT;
BEGIN
  RAISE NOTICE '=== STARTING POST-APPLY ACCEPTANCE MATRIX ===';

  -- TEST 1: Exact 16 Seed Procedures & Immutability
  SET LOCAL ROLE authenticated;
  SET LOCAL "request.jwt.claim.sub" = 'a0000000-0000-4000-8000-000000000001';

  SELECT COUNT(*) INTO v_proc_count FROM public.dental_procedures WHERE tenant_id IS NULL;
  IF v_proc_count <> 16 THEN
    RAISE EXCEPTION 'TEST 1 FAILED: Se requerían exactamente 16 prestaciones globales, encontradas: %', v_proc_count;
  END IF;

  UPDATE public.dental_procedures
  SET base_price = 999.00
  WHERE id = 'd0000000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS v_update_count = ROW_COUNT;

  IF v_update_count <> 0 THEN
    RAISE EXCEPTION 'TEST 1 FAILED: RLS permitió actualizar plantilla global (filas modificadas: %)', v_update_count;
  END IF;
  RAISE NOTICE '✓ TEST 1 PASSED: Exactamente 16 semillas globales y RLS inmutable verificado';

  -- TEST 2: Treatment Plan Creation (Consumer Columns total_cost, items, etc.)
  INSERT INTO public.treatment_plans (
    id, tenant_id, patient_id, name, description, status,
    doctor_id, dentist_id, doctor_name, items,
    subtotal, total_discount, total, total_cost, total_completed, total_paid, balance, progress_percent
  ) VALUES (
    v_plan_id, '10000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001',
    'Plan Test Alpha', 'Descripción del tratamiento', 'draft',
    'a0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'Dr. Alpha',
    '[]'::jsonb, 155.00, 23.50, 131.50, 131.50, 0.00, 0.00, 131.50, 0
  );

  -- TEST 3: DB Coherence Trigger Rejects Mixed Patient-Tenant
  v_err_caught := false;
  BEGIN
    INSERT INTO public.treatment_plans (
      tenant_id, patient_id, name
    ) VALUES (
      '10000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002', 'Plan Incoherente'
    );
  EXCEPTION
    WHEN check_violation THEN
      v_err_caught := true;
      v_err_msg := SQLERRM;
    WHEN OTHERS THEN
      RAISE EXCEPTION 'TEST 3 FAILED: Se esperaba check_violation, recibido: %', SQLERRM;
  END;

  IF NOT v_err_caught OR v_err_msg NOT LIKE '%Incoherencia relacional: El paciente no pertenece al tenant del plan.%' THEN
    RAISE EXCEPTION 'TEST 3 FAILED: Mensaje incorrecto: %', v_err_msg;
  END IF;

  -- TEST 4: Item Insert & Financial Calculation Trigger
  INSERT INTO public.treatment_plan_items (
    id, plan_id, tenant_id, procedure_id, procedure_name, category, tooth_number, surfaces, area_type, price, discount_percent
  ) VALUES (
    v_item1_id, v_plan_id, '10000000-0000-4000-8000-000000000001',
    'd0000000-0000-4000-8000-000000000001', 'Obturación Resina Simple', 'operatoria', 16, ARRAY['O'], 'surface', 35.00, 10.00
  );

  SELECT discount_amount, final_price INTO v_item_rec FROM public.treatment_plan_items WHERE id = v_item1_id;
  IF v_item_rec.discount_amount <> 3.50 OR v_item_rec.final_price <> 31.50 THEN
    RAISE EXCEPTION 'TEST 4 FAILED: Cálculo trigger item 1 incorrecto: disc=%, final=%', v_item_rec.discount_amount, v_item_rec.final_price;
  END IF;

  INSERT INTO public.treatment_plan_items (
    id, plan_id, tenant_id, procedure_id, procedure_name, category, tooth_number, area_type, price, discount_amount
  ) VALUES (
    v_item2_id, v_plan_id, '10000000-0000-4000-8000-000000000001',
    'd0000000-0000-4000-8000-000000000004', 'Endodoncia Unirradicular', 'endodoncia', 16, 'tooth', 120.00, 20.00
  );

  SELECT discount_percent, final_price INTO v_item_rec FROM public.treatment_plan_items WHERE id = v_item2_id;
  IF v_item_rec.discount_percent <> 16.67 OR v_item_rec.final_price <> 100.00 THEN
    RAISE EXCEPTION 'TEST 4 FAILED: Trigger ignoró discount_amount explícito: pct=%, final=%', v_item_rec.discount_percent, v_item_rec.final_price;
  END IF;
  RAISE NOTICE '✓ TEST 2, 3 & 4 PASSED: Plan e ítems verificados con cálculo de descuento y coherencia DB';

  -- TEST 5: Multi-Tenant Isolation
  SET LOCAL "request.jwt.claim.sub" = 'b0000000-0000-4000-8000-000000000002';

  SELECT COUNT(*) INTO v_visible_plans FROM public.treatment_plans WHERE id = v_plan_id;
  IF v_visible_plans <> 0 THEN
    RAISE EXCEPTION 'TEST 5 FAILED: User Beta pudo ver el plan de Tenant Alpha';
  END IF;

  -- TEST 6: RPC Rejection on Cross-Tenant Call
  v_err_caught := false;
  BEGIN
    PERFORM public.evolve_treatment_items_atomic(
      v_plan_id, ARRAY[v_item1_id], 'Nota maliciosa', 'b0000000-0000-4000-8000-000000000002', 'Dr. Beta'
    );
  EXCEPTION
    WHEN insufficient_privilege THEN
      v_err_caught := true;
    WHEN foreign_key_violation THEN
      v_err_caught := true;
    WHEN OTHERS THEN
      RAISE EXCEPTION 'TEST 6 FAILED: Se esperaba insufficient_privilege/foreign_key_violation, recibido: %', SQLERRM;
  END;

  IF NOT v_err_caught THEN
    RAISE EXCEPTION 'TEST 6 FAILED: RPC permitió evolucionar plan de otro tenant';
  END IF;

  -- TEST 7: RPC Rejection on Doctor Impersonation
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
      RAISE EXCEPTION 'TEST 7 FAILED: Se esperaba insufficient_privilege, recibido: %', SQLERRM;
  END;

  IF NOT v_err_caught OR v_err_msg NOT LIKE '%No se permite suplantar la identidad de otro profesional.%' THEN
    RAISE EXCEPTION 'TEST 7 FAILED: Mensaje incorrecto: %', v_err_msg;
  END IF;

  -- TEST 8: RPC Positive Execution & Consumer Response Structure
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
    RAISE EXCEPTION 'TEST 8 FAILED: RPC retornó success false';
  END IF;

  IF v_rpc_res->'evolution' IS NULL OR v_rpc_res->'updated_item_ids' IS NULL OR v_rpc_res->'plan_financials' IS NULL THEN
    RAISE EXCEPTION 'TEST 8 FAILED: Respuesta RPC no contiene la estructura requerida (evolution, updated_item_ids, plan_financials)';
  END IF;

  IF (v_rpc_res->'plan_financials'->>'progress_percent')::int <> 50 THEN
    RAISE EXCEPTION 'TEST 8 FAILED: Progreso calculado esperado 50%%, obtenido %', v_rpc_res->'plan_financials'->>'progress_percent';
  END IF;

  IF (v_rpc_res->'plan_financials'->>'total_completed')::numeric <> 31.50 THEN
    RAISE EXCEPTION 'TEST 8 FAILED: Total completado esperado 31.50, obtenido %', v_rpc_res->'plan_financials'->>'total_completed';
  END IF;

  SELECT COUNT(*) INTO v_evolution_count FROM public.clinical_evolutions WHERE plan_id = v_plan_id;
  IF v_evolution_count <> 1 THEN
    RAISE EXCEPTION 'TEST 8 FAILED: clinical_evolutions count esperado 1, obtenido %', v_evolution_count;
  END IF;

  SELECT status INTO v_item_rec FROM public.treatment_plan_items WHERE id = v_item1_id;
  IF v_item_rec.status <> 'completed' THEN
    RAISE EXCEPTION 'TEST 8 FAILED: Item 1 status no pasó a completed: %', v_item_rec.status;
  END IF;

  SELECT status, total_completed, total_cost, progress_percent INTO v_plan_rec FROM public.treatment_plans WHERE id = v_plan_id;
  IF v_plan_rec.status <> 'in_progress' OR v_plan_rec.total_completed <> 31.50 OR v_plan_rec.progress_percent <> 50 THEN
    RAISE EXCEPTION 'TEST 8 FAILED: Estado del plan no refleja evolución: status=%, completed=%, prog=%', v_plan_rec.status, v_plan_rec.total_completed, v_plan_rec.progress_percent;
  END IF;

  -- TEST 9: RPC Rejection on Completed Items
  v_err_caught := false;
  BEGIN
    PERFORM public.evolve_treatment_items_atomic(
      v_plan_id, ARRAY[v_item1_id], 'Segunda evolución no permitida', 'a0000000-0000-4000-8000-000000000001', 'Dr. Alpha'
    );
  EXCEPTION
    WHEN check_violation THEN
      v_err_caught := true;
      v_err_msg := SQLERRM;
    WHEN OTHERS THEN
      RAISE EXCEPTION 'TEST 9 FAILED: Se esperaba check_violation, recibido: %', SQLERRM;
  END;

  IF NOT v_err_caught OR v_err_msg NOT LIKE '%Uno o mas items ya fueron realizados o cancelados previamente.%' THEN
    RAISE EXCEPTION 'TEST 9 FAILED: Mensaje incorrecto: %', v_err_msg;
  END IF;
  RAISE NOTICE '✓ TEST 8 & 9 PASSED: Evolución atómica, persistencia y rechazo de doble evolución validados';

  RAISE NOTICE '=== ALL ACCEPTANCE TESTS PASSED SUCCESSFULLY IN TRANSACTION ===';
END $$;

ROLLBACK;
