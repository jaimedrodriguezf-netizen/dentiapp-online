-- Migración: Tabla de Evoluciones Clínicas Odontológicas
-- Registra la ejecución y evolución de prestaciones de planes de tratamiento.

CREATE TABLE IF NOT EXISTS clinical_evolutions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  plan_id UUID NOT NULL,
  patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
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
ALTER TABLE clinical_evolutions ENABLE ROW LEVEL SECURITY;

-- Políticas RLS basadas en pertenencia al tenant
CREATE POLICY "Users can view clinical_evolutions for their tenant" 
  ON clinical_evolutions FOR SELECT 
  USING (tenant_id IN (SELECT tenant_id FROM tenant_members WHERE user_id = auth.uid()));

CREATE POLICY "Users can insert clinical_evolutions for their tenant" 
  ON clinical_evolutions FOR INSERT 
  WITH CHECK (tenant_id IN (SELECT tenant_id FROM tenant_members WHERE user_id = auth.uid()));

CREATE POLICY "Users can update clinical_evolutions for their tenant" 
  ON clinical_evolutions FOR UPDATE 
  USING (tenant_id IN (SELECT tenant_id FROM tenant_members WHERE user_id = auth.uid()))
  WITH CHECK (tenant_id IN (SELECT tenant_id FROM tenant_members WHERE user_id = auth.uid()));

CREATE POLICY "Users can delete clinical_evolutions for their tenant" 
  ON clinical_evolutions FOR DELETE 
  USING (tenant_id IN (SELECT tenant_id FROM tenant_members WHERE user_id = auth.uid()));

-- Índices de consulta frecuente
CREATE INDEX IF NOT EXISTS idx_clinical_evolutions_tenant_id ON clinical_evolutions(tenant_id);
CREATE INDEX IF NOT EXISTS idx_clinical_evolutions_plan_id ON clinical_evolutions(plan_id);
CREATE INDEX IF NOT EXISTS idx_clinical_evolutions_patient_id ON clinical_evolutions(patient_id);
CREATE INDEX IF NOT EXISTS idx_clinical_evolutions_date ON clinical_evolutions(date DESC);
