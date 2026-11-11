-- ==============================================================================
-- REGRESSION TEST SUITE: Treatment Plans Legacy Schema Compatibility
-- Validates:
-- 1. Legacy simulation table with pre-existing data (total_cost, items JSONB, dentist_id, description, dental_record_id).
-- 2. Additive migration execution without data loss or column destruction.
-- 3. Legacy write and read preservation (legacy INSERT and UPDATE continue to work).
-- 4. Automatic bidirectional synchronization: total <-> total_cost, doctor_id <-> dentist_id (membership resolution).
-- 5. New financial columns and constraints (non-negative checks, percentage bounds).
-- 6. Composite FK integrity on (plan_id, tenant_id) for treatment_plan_items.
-- 7. Preservation of legacy total_cost = 350 and items JSONB when relational items count is zero.
-- 8. RLS WITH CHECK protection under authenticated role preventing cross-tenant patient/plan reassignment on INSERT and UPDATE.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- FASE 1: Setup de Fixtures y Entorno de Prueba con UUIDs Distintos
-- Usuario (u...) vs Membresía (m...) vs Pacientes (p...) vs Tenants (t...)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_tenant_a UUID := 'a0000000-0000-0000-0000-000000000001';
  v_tenant_b UUID := 'b0000000-0000-0000-0000-000000000002';
  v_patient_a UUID := 'a1000000-0000-0000-0000-000000000001';
  v_patient_b UUID := 'b1000000-0000-0000-0000-000000000002';
  v_user_1 UUID := 'u00000000-0000-0000-0000-000000000001';
  v_member_1 UUID := 'm00000000-0000-0000-0000-000000000001';
  v_user_2 UUID := 'u00000000-0000-0000-0000-000000000002';
  v_member_2 UUID := 'm00000000-0000-0000-0000-000000000002';
BEGIN
  -- Insertar tenants de prueba si no existen
  INSERT INTO public.tenants (id, name, slug)
  VALUES 
    (v_tenant_a, 'Clínica Compat A', 'clinica-compat-a'),
    (v_tenant_b, 'Clínica Compat B', 'clinica-compat-b')
  ON CONFLICT (id) DO NOTHING;

  -- Insertar pacientes de prueba
  INSERT INTO public.patients (id, tenant_id, first_name, last_name, cedula)
  VALUES 
    (v_patient_a, v_tenant_a, 'Carlos', 'Mendoza', '1700000010'),
    (v_patient_b, v_tenant_b, 'Lucía', 'Gómez', '1700000020')
  ON CONFLICT (id) DO NOTHING;

  -- Insertar usuarios ficticios en auth.users si no existen
  INSERT INTO auth.users (id, email)
  VALUES 
    (v_user_1, 'doctor1@dentiapp.test'),
    (v_user_2, 'doctor2@dentiapp.test')
  ON CONFLICT (id) DO NOTHING;

  -- Insertar membresías de tenant con IDs distintos a los auth user IDs
  INSERT INTO public.tenant_members (id, tenant_id, user_id, role)
  VALUES 
    (v_member_1, v_tenant_a, v_user_1, 'dentist'),
    (v_member_2, v_tenant_a, v_user_2, 'dentist')
  ON CONFLICT (id) DO NOTHING;
END $$;

-- ------------------------------------------------------------------------------
-- FASE 2: Simulación de Tabla Legacy Preexistente
-- ------------------------------------------------------------------------------
CREATE TABLE test_sim_treatment_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  dental_record_id UUID,
  name TEXT NOT NULL,
  description TEXT,
  total_cost NUMERIC NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'in_progress', 'completed', 'cancelled')),
  items JSONB DEFAULT '[]'::JSONB,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  dentist_id UUID
);

-- Sembrar registros legacy antes de la migración aditiva
DO $$
DECLARE
  v_tenant_a UUID := 'a0000000-0000-0000-0000-000000000001';
  v_patient_a UUID := 'a1000000-0000-0000-0000-000000000001';
  v_member_1 UUID := 'm00000000-0000-0000-0000-000000000001';
  v_legacy_plan_id UUID := 'e0000000-0000-0000-0000-000000000001';
BEGIN
  INSERT INTO test_sim_treatment_plans (
    id, tenant_id, patient_id, name, description, total_cost, status, items, dentist_id
  ) VALUES (
    v_legacy_plan_id,
    v_tenant_a,
    v_patient_a,
    'Plan Ortodoncia Legacy Preexistente',
    'Descripción clínica histórica registrada por sistema anterior',
    350.00,
    'approved',
    '[{"procedure_name": "Brackets Metálicos", "cost": 300}, {"procedure_name": "Higiene", "cost": 50}]'::JSONB,
    v_member_1
  );
END $$;

-- ------------------------------------------------------------------------------
-- FASE 3: Aplicación de Modificaciones Aditivas de Compatibilidad
-- ------------------------------------------------------------------------------
-- 1. Agregar columnas nuevas
ALTER TABLE test_sim_treatment_plans ADD COLUMN IF NOT EXISTS is_primary BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE test_sim_treatment_plans ADD COLUMN IF NOT EXISTS specialty TEXT;
ALTER TABLE test_sim_treatment_plans ADD COLUMN IF NOT EXISTS doctor_id UUID;
ALTER TABLE test_sim_treatment_plans ADD COLUMN IF NOT EXISTS doctor_name TEXT;
ALTER TABLE test_sim_treatment_plans ADD COLUMN IF NOT EXISTS subtotal NUMERIC(10,2) NOT NULL DEFAULT 0.00;
ALTER TABLE test_sim_treatment_plans ADD COLUMN IF NOT EXISTS total_discount NUMERIC(10,2) NOT NULL DEFAULT 0.00;
ALTER TABLE test_sim_treatment_plans ADD COLUMN IF NOT EXISTS total NUMERIC(10,2) NOT NULL DEFAULT 0.00;
ALTER TABLE test_sim_treatment_plans ADD COLUMN IF NOT EXISTS total_completed NUMERIC(10,2) NOT NULL DEFAULT 0.00;
ALTER TABLE test_sim_treatment_plans ADD COLUMN IF NOT EXISTS total_paid NUMERIC(10,2) NOT NULL DEFAULT 0.00;
ALTER TABLE test_sim_treatment_plans ADD COLUMN IF NOT EXISTS balance NUMERIC(10,2) NOT NULL DEFAULT 0.00;
ALTER TABLE test_sim_treatment_plans ADD COLUMN IF NOT EXISTS progress_percent INTEGER NOT NULL DEFAULT 0;

-- 2. Restricciones CHECK
ALTER TABLE test_sim_treatment_plans ADD CONSTRAINT chk_test_subtotal CHECK (subtotal >= 0);
ALTER TABLE test_sim_treatment_plans ADD CONSTRAINT chk_test_total CHECK (total >= 0);
ALTER TABLE test_sim_treatment_plans ADD CONSTRAINT chk_test_balance CHECK (balance >= 0);
ALTER TABLE test_sim_treatment_plans ADD CONSTRAINT chk_test_progress CHECK (progress_percent >= 0 AND progress_percent <= 100);

-- 3. Restricción de unicidad compuesta (id, tenant_id)
ALTER TABLE test_sim_treatment_plans ADD CONSTRAINT uq_test_sim_id_tenant UNIQUE (id, tenant_id);

-- 4. Ejecutar sincronización inicial de datos preexistentes
UPDATE test_sim_treatment_plans
SET total = total_cost,
    subtotal = total_cost,
    balance = GREATEST(0, total_cost - COALESCE(total_paid, 0))
WHERE (total IS NULL OR total = 0) AND total_cost > 0;

-- Sincronizar doctor_id (auth user) resolviendo desde dentist_id (tenant_members)
UPDATE test_sim_treatment_plans tp
SET doctor_id = tm.user_id
FROM public.tenant_members tm
WHERE tp.doctor_id IS NULL AND tp.dentist_id IS NOT NULL AND tm.id = tp.dentist_id;

-- 5. Crear tabla de items con FK compuesta
CREATE TABLE test_sim_treatment_plan_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id UUID NOT NULL,
  tenant_id UUID NOT NULL,
  procedure_id TEXT NOT NULL,
  procedure_name TEXT NOT NULL,
  category TEXT NOT NULL,
  price NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (price >= 0),
  final_price NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (final_price >= 0),
  status TEXT NOT NULL DEFAULT 'pending',
  CONSTRAINT fk_test_items_plan_tenant 
    FOREIGN KEY (plan_id, tenant_id) 
    REFERENCES test_sim_treatment_plans(id, tenant_id) 
    ON DELETE CASCADE
);

-- 6. Trigger de sincronización de compatibilidad
CREATE OR REPLACE FUNCTION test_sync_compat_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_relational_count INTEGER;
  v_member_id UUID;
  v_user_id UUID;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    SELECT COUNT(*) INTO v_relational_count
    FROM test_sim_treatment_plan_items
    WHERE plan_id = NEW.id AND tenant_id = NEW.tenant_id;
  ELSE
    v_relational_count := 0;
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
    -- Preservación legacy: si no hay items relacionales pero había legacy total_cost > 0 o items JSONB
    IF v_relational_count = 0 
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

  IF NEW.total IS NULL THEN NEW.total := COALESCE(NEW.total_cost, 0); END IF;
  IF NEW.total_cost IS NULL THEN NEW.total_cost := COALESCE(NEW.total, 0); END IF;

  -- Sincronización de facultativo: doctor_id (auth.users) <-> dentist_id (tenant_members)
  IF NEW.doctor_id IS NOT NULL AND (NEW.dentist_id IS NULL OR (TG_OP = 'UPDATE' AND NEW.doctor_id IS DISTINCT FROM OLD.doctor_id)) THEN
    SELECT tm.id INTO v_member_id
    FROM public.tenant_members tm
    WHERE tm.user_id = NEW.doctor_id AND tm.tenant_id = NEW.tenant_id
    LIMIT 1;
    IF v_member_id IS NOT NULL THEN
      NEW.dentist_id := v_member_id;
    END IF;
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

CREATE TRIGGER trg_test_sim_sync
  BEFORE INSERT OR UPDATE ON test_sim_treatment_plans
  FOR EACH ROW
  EXECUTE FUNCTION test_sync_compat_fields();

-- ------------------------------------------------------------------------------
-- FASE 4: Aserciones de Validación y Pruebas de Regresión
-- ------------------------------------------------------------------------------

-- REGRESIÓN 1: Preservación de datos preexistentes de columnas legacy y resolución correcta
DO $$
DECLARE
  v_legacy_plan_id UUID := 'e0000000-0000-0000-0000-000000000001';
  v_member_1 UUID := 'm00000000-0000-0000-0000-000000000001';
  v_user_1 UUID := 'u00000000-0000-0000-0000-000000000001';
  v_rec RECORD;
BEGIN
  SELECT * INTO v_rec FROM test_sim_treatment_plans WHERE id = v_legacy_plan_id;

  IF v_rec.description <> 'Descripción clínica histórica registrada por sistema anterior' THEN
    RAISE EXCEPTION 'REGRESSION: La columna legacy description fue alterada o perdida.';
  END IF;

  IF v_rec.total_cost <> 350.00 THEN
    RAISE EXCEPTION 'REGRESSION: La columna legacy total_cost fue alterada o perdida.';
  END IF;

  IF v_rec.total <> 350.00 THEN
    RAISE EXCEPTION 'REGRESSION: La nueva columna total no fue sincronizada con total_cost.';
  END IF;

  IF v_rec.balance <> 350.00 THEN
    RAISE EXCEPTION 'REGRESSION: El campo balance no fue calculado a partir de total_cost.';
  END IF;

  IF v_rec.dentist_id <> v_member_1 THEN
    RAISE EXCEPTION 'REGRESSION: La columna legacy dentist_id fue alterada.';
  END IF;

  -- Verifica que doctor_id adoptó el user_id de tenant_members, NO el id de membresía
  IF v_rec.doctor_id <> v_user_1 THEN
    RAISE EXCEPTION 'REGRESSION: La nueva columna doctor_id no adoptó el user_id correspondiente a dentist_id.';
  END IF;

  IF jsonb_array_length(v_rec.items) <> 2 THEN
    RAISE EXCEPTION 'REGRESSION: El contenido JSONB de la columna legacy items fue truncado o perdido.';
  END IF;
END $$;

-- REGRESIÓN 2: Escritura legacy (INSERT solo con columnas antiguas) y resolución de dentist_id a doctor_id
DO $$
DECLARE
  v_tenant_a UUID := 'a0000000-0000-0000-0000-000000000001';
  v_patient_a UUID := 'a1000000-0000-0000-0000-000000000001';
  v_member_2 UUID := 'm00000000-0000-0000-0000-000000000002';
  v_user_2 UUID := 'u00000000-0000-0000-0000-000000000002';
  v_new_plan_id UUID := 'e0000000-0000-0000-0000-000000000002';
  v_rec RECORD;
BEGIN
  -- Insert emitido por un cliente legacy que desconoce las columnas nuevas
  INSERT INTO test_sim_treatment_plans (
    id, tenant_id, patient_id, name, description, total_cost, dentist_id, items
  ) VALUES (
    v_new_plan_id, v_tenant_a, v_patient_a, 'Plan Exclusivo Legacy', 'Notas cliente viejo', 180.00, v_member_2, '[]'::JSONB
  );

  SELECT * INTO v_rec FROM test_sim_treatment_plans WHERE id = v_new_plan_id;

  IF v_rec.total <> 180.00 THEN
    RAISE EXCEPTION 'REGRESSION: El trigger no sincronizó NEW.total desde NEW.total_cost en INSERT legacy.';
  END IF;

  IF v_rec.doctor_id <> v_user_2 THEN
    RAISE EXCEPTION 'REGRESSION: El trigger no sincronizó NEW.doctor_id desde tenant_members.user_id.';
  END IF;
END $$;

-- REGRESIÓN 3: Actualización legacy (UPDATE de total_cost sincroniza total)
DO $$
DECLARE
  v_plan_id UUID := 'e0000000-0000-0000-0000-000000000002';
  v_new_total NUMERIC;
BEGIN
  -- UPDATE legacy
  UPDATE test_sim_treatment_plans
  SET total_cost = 275.50
  WHERE id = v_plan_id;

  SELECT total INTO v_new_total FROM test_sim_treatment_plans WHERE id = v_plan_id;

  IF v_new_total <> 275.50 THEN
    RAISE EXCEPTION 'REGRESSION: Actualización de total_cost no se propagó a total.';
  END IF;
END $$;

-- REGRESIÓN 4: Actualización moderna (UPDATE de total sincroniza total_cost)
DO $$
DECLARE
  v_plan_id UUID := 'e0000000-0000-0000-0000-000000000002';
  v_legacy_cost NUMERIC;
BEGIN
  -- UPDATE moderno
  UPDATE test_sim_treatment_plans
  SET total = 420.00
  WHERE id = v_plan_id;

  SELECT total_cost INTO v_legacy_cost FROM test_sim_treatment_plans WHERE id = v_plan_id;

  IF v_legacy_cost <> 420.00 THEN
    RAISE EXCEPTION 'REGRESSION: Actualización de total no se propagó a total_cost legacy.';
  END IF;
END $$;

-- REGRESIÓN 5: Preservación de legacy total_cost = 350 + items JSONB sin items relacionales
DO $$
DECLARE
  v_plan_id UUID := 'e0000000-0000-0000-0000-000000000001';
  v_rec RECORD;
BEGIN
  -- Simular intento de syncPlanFinancials poniendo total = 0 cuando no hay items relacionales
  UPDATE test_sim_treatment_plans
  SET total = 0, total_cost = 0
  WHERE id = v_plan_id;

  SELECT * INTO v_rec FROM test_sim_treatment_plans WHERE id = v_plan_id;

  -- El trigger de compatibilidad debe preservar el monto legacy de 350.00
  IF v_rec.total_cost <> 350.00 OR v_rec.total <> 350.00 THEN
    RAISE EXCEPTION 'REGRESSION: El plan legacy perdió su total_cost de 350 al no tener items relacionales. Valor: %', v_rec.total_cost;
  END IF;
END $$;

-- REGRESIÓN 6: Integridad referencial compuesta (plan_id, tenant_id) en treatment_plan_items
-- Exactamente 7 columnas y 7 valores en el INSERT (incluyendo category)
-- Excepción capturada específicamente como foreign_key_violation (sin WHEN OTHERS)
DO $$
DECLARE
  v_tenant_a UUID := 'a0000000-0000-0000-0000-000000000001';
  v_tenant_b UUID := 'b0000000-0000-0000-0000-000000000002';
  v_plan_id UUID := 'e0000000-0000-0000-0000-000000000001';
  v_error_caught BOOLEAN := false;
BEGIN
  -- Insert legítimo en el mismo tenant: 7 columnas, 7 valores
  INSERT INTO test_sim_treatment_plan_items (
    plan_id, tenant_id, procedure_id, procedure_name, category, price, final_price
  ) VALUES (
    v_plan_id, v_tenant_a, 'proc-01', 'Profilaxis', 'prevencion', 40.00, 40.00
  );

  -- Intento ilegítimo de asociar ítem con tenant_b a un plan de tenant_a
  BEGIN
    INSERT INTO test_sim_treatment_plan_items (
      plan_id, tenant_id, procedure_id, procedure_name, category, price, final_price
    ) VALUES (
      v_plan_id, v_tenant_b, 'proc-02', 'Restauración', 'operatoria', 60.00, 60.00
    );
  EXCEPTION WHEN foreign_key_violation THEN
    v_error_caught := true;
  END;

  IF NOT v_error_caught THEN
    RAISE EXCEPTION 'REGRESSION: La FK compuesta permitió insertar un ítem con tenant cruzado respecto a su plan.';
  END IF;
END $$;

-- REGRESIÓN 7: RLS WITH CHECK con SET LOCAL ROLE authenticated
-- Valida que la migración real en public.treatment_plans impida paciente cruzado en INSERT y UPDATE
-- Sin WHEN OTHERS: atrapa únicamente insufficient_privilege o check_violation
DO $$
DECLARE
  v_tenant_a UUID := 'a0000000-0000-0000-0000-000000000001';
  v_tenant_b UUID := 'b0000000-0000-0000-0000-000000000002';
  v_patient_a UUID := 'a1000000-0000-0000-0000-000000000001';
  v_patient_b UUID := 'b1000000-0000-0000-0000-000000000002';
  v_user_1 UUID := 'u00000000-0000-0000-0000-000000000001';
  v_plan_test UUID := 'e0000000-0000-0000-0000-000000000003';
  v_insert_rejected BOOLEAN := false;
  v_update_rejected BOOLEAN := false;
BEGIN
  -- Insertar plan legítimo en Tenant A como superusuario/postgres
  INSERT INTO public.treatment_plans (
    id, tenant_id, patient_id, name, status, total
  ) VALUES (
    v_plan_test, v_tenant_a, v_patient_a, 'Plan Legítimo', 'draft', 100.00
  ) ON CONFLICT (id) DO NOTHING;

  -- Cambiar contexto a usuario autenticado de Tenant A
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub": "u00000000-0000-0000-0000-000000000001", "role": "authenticated"}', true);

  -- 1. Test INSERT con paciente de otro tenant (debe ser rechazado por WITH CHECK)
  BEGIN
    INSERT INTO public.treatment_plans (
      id, tenant_id, patient_id, name, status, total
    ) VALUES (
      'e0000000-0000-0000-0000-000000000004', v_tenant_a, v_patient_b, 'Plan Violación Tenant', 'draft', 100.00
    );
  EXCEPTION 
    WHEN check_violation OR insufficient_privilege THEN
      v_insert_rejected := true;
  END;

  -- 2. Test UPDATE intentando reasignar paciente a otro tenant (debe ser rechazado por WITH CHECK)
  BEGIN
    UPDATE public.treatment_plans
    SET patient_id = v_patient_b
    WHERE id = v_plan_test;
  EXCEPTION 
    WHEN check_violation OR insufficient_privilege THEN
      v_update_rejected := true;
  END;

  -- Restaurar permisos
  RESET ROLE;

  IF NOT v_insert_rejected THEN
    RAISE EXCEPTION 'REGRESSION: RLS WITH CHECK permitió INSERT de plan con paciente de tenant ajeno.';
  END IF;

  IF NOT v_update_rejected THEN
    RAISE EXCEPTION 'REGRESSION: RLS WITH CHECK permitió UPDATE reasignando paciente a tenant ajeno.';
  END IF;
END $$;

ROLLBACK;
