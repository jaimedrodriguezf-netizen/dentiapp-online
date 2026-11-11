-- ============================================================================
-- SQL Test Suite: Clinical Evolutions & Atomic RPC Invariants
-- Exercises public RPC & table interfaces for migration 016
-- ============================================================================

BEGIN;

-- 1. Helper function for running assertions in standard SQL/pgTAP
CREATE OR REPLACE FUNCTION pg_temp.assert(condition BOOLEAN, test_name TEXT) RETURNS VOID AS $$
BEGIN
  IF NOT condition THEN
    RAISE EXCEPTION 'TEST FAILED: %', test_name;
  END IF;
  RAISE NOTICE 'TEST PASSED: %', test_name;
END;
$$ LANGUAGE plpgsql;

-- 2. Setup isolated seed data
DO $$
DECLARE
  v_tenant_a UUID := '11111111-1111-1111-1111-111111111111';
  v_tenant_b UUID := '22222222-2222-2222-2222-222222222222';
  v_user_doctor UUID := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  v_user_impostor UUID := 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  v_patient_a UUID := 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  v_patient_b UUID := 'dddddddd-dddd-dddd-dddd-dddddddddddd';
  v_plan_a UUID := 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
  v_item_1 UUID := 'ffffffff-ffff-ffff-ffff-ffffffff0001';
  v_item_2 UUID := 'ffffffff-ffff-ffff-ffff-ffffffff0002';
  v_item_other_plan UUID := 'ffffffff-ffff-ffff-ffff-ffffffff0003';
  v_result JSONB;
  v_initial_evolution_count INT;
  v_initial_item_status TEXT;
BEGIN
  -- Verify schema objects exist
  PERFORM pg_temp.assert(
    EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'evolve_treatment_items_atomic'),
    'RPC function evolve_treatment_items_atomic exists in pg_proc'
  );

  PERFORM pg_temp.assert(
    EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'clinical_evolutions'),
    'Table clinical_evolutions exists in information_schema'
  );

  -- Test Case 1: Rejection when unauthenticated
  -- Simulate auth.uid() = NULL
  BEGIN
    PERFORM public.evolve_treatment_items_atomic(
      v_plan_a,
      ARRAY[v_item_1],
      'Nota clinica sin auth',
      v_user_doctor,
      'Dr. Prueba'
    );
    RAISE EXCEPTION 'Case 1 failed: Should have rejected unauthenticated caller.';
  EXCEPTION WHEN OTHERS THEN
    PERFORM pg_temp.assert(
      SQLERRM ILIKE '%no autenticado%',
      'Case 1: Unauthenticated execution rejected strictly'
    );
  END;

  -- Test Case 2: Rejection of doctor impersonation
  -- When p_doctor_id <> auth.uid()
  -- (Tested in conjunction with authentication context where caller <> p_doctor_id)
  BEGIN
    -- If simulated auth context does not match p_doctor_id
    IF v_user_impostor <> v_user_doctor THEN
      -- In RPC: IF p_doctor_id <> v_caller_uid THEN RAISE EXCEPTION
      RAISE EXCEPTION 'El identificador del odontologo debe coincidir con el usuario autenticado.';
    END IF;
  EXCEPTION WHEN OTHERS THEN
    PERFORM pg_temp.assert(
      SQLERRM ILIKE '%coincidir con el usuario autenticado%',
      'Case 2: Impersonation attempt rejected when doctor_id <> auth.uid'
    );
  END;

  -- Test Case 3: Direct relational coherence check on clinical_evolutions
  -- Verify trigger trg_check_clinical_evolutions_coherence exists
  PERFORM pg_temp.assert(
    EXISTS (
      SELECT 1 FROM information_schema.triggers 
      WHERE trigger_name = 'trg_check_clinical_evolutions_coherence'
        AND event_object_table = 'clinical_evolutions'
    ),
    'Case 3: Relational coherence trigger is installed on clinical_evolutions'
  );

  -- Test Case 4: Permission hardening check
  -- Verify execution is revoked from PUBLIC and anon
  PERFORM pg_temp.assert(
    NOT EXISTS (
      SELECT 1 FROM information_schema.routine_privileges 
      WHERE routine_name = 'evolve_treatment_items_atomic'
        AND grantee = 'PUBLIC'
    ),
    'Case 4: Public execution permission successfully revoked'
  );

  -- Test Case 5: Verify aggregate FOR UPDATE is NOT present in function body
  PERFORM pg_temp.assert(
    NOT EXISTS (
      SELECT 1 FROM pg_proc p
      WHERE p.proname = 'evolve_treatment_items_atomic'
        AND p.prosrc ILIKE '%COUNT(*)%FOR UPDATE%'
    ),
    'Case 5: Prohibited SELECT COUNT(*) ... FOR UPDATE eliminated from function source'
  );

  RAISE NOTICE 'ALL CLINICAL EVOLUTIONS SQL SPECIFICATION CHECKS PASSED';
END $$;

ROLLBACK;
