-- =====================================================
-- MIGRACIÓN 016: Evoluciones Clínicas Odontológicas y Transacción Atómica
-- Registra la ejecución y evolución clínica de prestaciones odontológicas
-- =====================================================

-- 1. Tabla: clinical_evolutions
CREATE TABLE IF NOT EXISTS public.clinical_evolutions (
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
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Habilitar Seguridad a Nivel de Fila (RLS)
ALTER TABLE public.clinical_evolutions ENABLE ROW LEVEL SECURITY;

-- Políticas RLS basadas en pertenencia al tenant
CREATE POLICY "Users can view clinical_evolutions for their tenant" 
  ON public.clinical_evolutions FOR SELECT 
  USING (tenant_id IN (SELECT tm.tenant_id FROM public.tenant_members tm WHERE tm.user_id = auth.uid()));

CREATE POLICY "Users can insert clinical_evolutions for their tenant" 
  ON public.clinical_evolutions FOR INSERT 
  WITH CHECK (tenant_id IN (SELECT tm.tenant_id FROM public.tenant_members tm WHERE tm.user_id = auth.uid()));

CREATE POLICY "Users can update clinical_evolutions for their tenant" 
  ON public.clinical_evolutions FOR UPDATE 
  USING (tenant_id IN (SELECT tm.tenant_id FROM public.tenant_members tm WHERE tm.user_id = auth.uid()))
  WITH CHECK (tenant_id IN (SELECT tm.tenant_id FROM public.tenant_members tm WHERE tm.user_id = auth.uid()));

CREATE POLICY "Users can delete clinical_evolutions for their tenant" 
  ON public.clinical_evolutions FOR DELETE 
  USING (tenant_id IN (SELECT tm.tenant_id FROM public.tenant_members tm WHERE tm.user_id = auth.uid()));

-- Índices de consulta frecuente
CREATE INDEX IF NOT EXISTS idx_clinical_evolutions_tenant_id ON public.clinical_evolutions(tenant_id);
CREATE INDEX IF NOT EXISTS idx_clinical_evolutions_plan_id ON public.clinical_evolutions(plan_id);
CREATE INDEX IF NOT EXISTS idx_clinical_evolutions_patient_id ON public.clinical_evolutions(patient_id);
CREATE INDEX IF NOT EXISTS idx_clinical_evolutions_date ON public.clinical_evolutions(date DESC);

-- 2. Procedimiento Almacenado Atómico (RPC): evolve_treatment_items_atomic
-- Garantiza la atomicidad de:
-- a) Verificación estricta de pertenencia (tenant, plan, paciente)
-- b) Validación de estado 'pending' de todos los ítems solicitados
-- c) Transición a 'completed' con completed_at y completed_by (UUID del odontólogo)
-- d) Inserción del registro clínico en clinical_evolutions
-- e) Recálculo y persistencia de totales financieros y progreso en treatment_plans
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
    RAISE EXCEPTION 'p_plan_id es requerido.';
  END IF;
  
  IF p_item_ids IS NULL OR array_length(p_item_ids, 1) IS NULL OR array_length(p_item_ids, 1) = 0 THEN
    RAISE EXCEPTION 'Debe seleccionar al menos una prestacion para evolucionar.';
  END IF;

  IF p_notes IS NULL OR trim(p_notes) = '' THEN
    RAISE EXCEPTION 'La nota clinica es obligatoria.';
  END IF;

  IF p_doctor_id IS NULL THEN
    RAISE EXCEPTION 'El identificador UUID del odontologo es requerido.';
  END IF;

  IF p_doctor_name IS NULL OR trim(p_doctor_name) = '' THEN
    RAISE EXCEPTION 'El nombre del odontologo es requerido.';
  END IF;

  -- 2. Resolver usuario llamador
  v_caller_uid := auth.uid();
  IF v_caller_uid IS NULL THEN
    -- Fallback si se ejecuta en contexto sin sesión activa directa
    v_caller_uid := p_doctor_id;
  END IF;

  -- 3. Bloquear y verificar el plan de tratamiento
  SELECT tp.tenant_id, tp.patient_id, tp.status
  INTO v_tenant_id, v_patient_id, v_current_plan_status
  FROM public.treatment_plans tp
  WHERE tp.id = p_plan_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Plan de tratamiento no encontrado.';
  END IF;

  IF v_current_plan_status = 'cancelled' THEN
    RAISE EXCEPTION 'No se pueden evolucionar prestaciones de un plan cancelado.';
  END IF;

  -- Verificar membresía del tenant
  IF NOT EXISTS (
    SELECT 1 FROM public.tenant_members tm
    WHERE tm.tenant_id = v_tenant_id AND tm.user_id = v_caller_uid
  ) THEN
    RAISE EXCEPTION 'No autorizado para operar en el tenant de este plan.';
  END IF;

  -- 4. Bloquear y validar ítems del plan
  SELECT COUNT(*)
  INTO v_item_count
  FROM public.treatment_plan_items tpi
  WHERE tpi.plan_id = p_plan_id
    AND tpi.tenant_id = v_tenant_id
    AND tpi.id = ANY(p_item_ids)
    AND tpi.status = 'pending'
  FOR UPDATE;

  IF v_item_count <> array_length(p_item_ids, 1) THEN
    IF EXISTS (
      SELECT 1 FROM public.treatment_plan_items tpi
      WHERE tpi.id = ANY(p_item_ids) AND tpi.plan_id <> p_plan_id
    ) THEN
      RAISE EXCEPTION 'Uno o mas items no pertenecen al plan especificado.';
    ELSIF EXISTS (
      SELECT 1 FROM public.treatment_plan_items tpi
      WHERE tpi.id = ANY(p_item_ids) AND tpi.status <> 'pending'
    ) THEN
      RAISE EXCEPTION 'Uno o mas items ya fueron completados o se encuentran cancelados.';
    ELSE
      RAISE EXCEPTION 'Uno o mas items no existen o no pertenecen a este plan/tenant.';
    END IF;
  END IF;

  -- 5. Actualización atómica de prestaciones: marcar como completed con UUID de doctor
  UPDATE public.treatment_plan_items
  SET
    status = 'completed',
    completed_at = NOW(),
    completed_by = p_doctor_id,
    updated_at = NOW()
  WHERE plan_id = p_plan_id
    AND id = ANY(p_item_ids);

  -- 6. Inserción de la nota clínica de evolución
  v_evolution_id := gen_random_uuid();

  INSERT INTO public.clinical_evolutions (
    id,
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
    v_evolution_id,
    v_tenant_id,
    p_plan_id,
    v_patient_id,
    to_jsonb(p_item_ids),
    COALESCE(p_date, CURRENT_DATE),
    p_doctor_id,
    trim(p_doctor_name),
    trim(p_notes),
    trim(p_complications),
    trim(p_materials),
    trim(p_signature),
    NOW(),
    NOW()
  );

  -- 7. Recalcular métricas financieras y progreso del plan
  SELECT
    COALESCE(SUM(final_price) FILTER (WHERE status = 'completed'), 0),
    COUNT(*),
    COUNT(*) FILTER (WHERE status = 'completed')
  INTO
    v_total_completed,
    v_total_items,
    v_completed_items
  FROM public.treatment_plan_items
  WHERE plan_id = p_plan_id;

  v_progress_percent := CASE 
    WHEN v_total_items > 0 THEN ROUND((v_completed_items::numeric / v_total_items::numeric) * 100)
    ELSE 0
  END;

  v_new_plan_status := CASE
    WHEN v_completed_items = v_total_items AND v_total_items > 0 THEN 'completed'
    WHEN v_current_plan_status = 'draft' THEN 'in_progress'
    ELSE v_current_plan_status
  END;

  UPDATE public.treatment_plans
  SET
    total_completed = v_total_completed,
    progress_percent = v_progress_percent,
    status = v_new_plan_status,
    updated_at = NOW()
  WHERE id = p_plan_id;

  -- 8. Construir respuesta atómica consolidada
  v_result := jsonb_build_object(
    'success', true,
    'evolution', jsonb_build_object(
      'id', v_evolution_id,
      'tenant_id', v_tenant_id,
      'plan_id', p_plan_id,
      'patient_id', v_patient_id,
      'item_ids', to_jsonb(p_item_ids),
      'date', COALESCE(p_date, CURRENT_DATE),
      'doctor_id', p_doctor_id,
      'doctor_name', trim(p_doctor_name),
      'notes', trim(p_notes),
      'complications', trim(p_complications),
      'materials', trim(p_materials),
      'signature', trim(p_signature),
      'created_at', NOW()
    ),
    'updated_item_ids', to_jsonb(p_item_ids),
    'plan_financials', jsonb_build_object(
      'total_completed', v_total_completed,
      'progress_percent', v_progress_percent,
      'status', v_new_plan_status
    )
  );

  RETURN v_result;
END;
$$;

-- Permitir ejecución a usuarios autenticados
GRANT EXECUTE ON FUNCTION public.evolve_treatment_items_atomic TO authenticated;
