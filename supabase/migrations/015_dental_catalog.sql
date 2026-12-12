-- ============================================================================
-- Renumerada: 014_dental_catalog.sql -> 015_dental_catalog.sql
-- ============================================================================
-- El 014 ya lo ocupa `014_appointment_status_flow.sql`, aplicado en produccion.
-- Dos archivos con el mismo numero colisionan en
-- supabase_migrations.schema_migrations, donde `version` es clave primaria.
--
-- Esta migracion esta SUPERADA por `000_baseline.sql`: su esquema ya esta en
-- la base de produccion, asi que en entornos nuevos se marca como aplicada
-- (supabase migration repair --status applied) y NO se ejecuta. Se conserva
-- como registro historico del diseno del modulo.
-- ============================================================================

-- ==========================================================
-- Migración 014: Catálogo Maestro de Prestaciones Odontológicas con Aranceles
-- Soporte para reglas clínicas (pieza, caras, sextante, arcada) y precios base
-- ==========================================================

CREATE TABLE IF NOT EXISTS dental_procedures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES tenants(id) ON DELETE CASCADE,
  code VARCHAR(50) NOT NULL,
  name VARCHAR(255) NOT NULL,
  category VARCHAR(50) NOT NULL,
  base_price NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  estimated_duration_min INT DEFAULT 30,
  requires_tooth BOOLEAN NOT NULL DEFAULT false,
  requires_surfaces BOOLEAN NOT NULL DEFAULT false,
  applies_to_sextant BOOLEAN NOT NULL DEFAULT false,
  applies_to_arch BOOLEAN NOT NULL DEFAULT false,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE dental_procedures IS 'Catálogo maestro de prestaciones y aranceles odontológicos con reglas clínicas';
COMMENT ON COLUMN dental_procedures.tenant_id IS 'Tenant dueño del procedimiento. NULL indica plantilla global base del sistema';
COMMENT ON COLUMN dental_procedures.code IS 'Código identificador clínico o arancelario (ej. RES-01, ENDO-01)';
COMMENT ON COLUMN dental_procedures.category IS 'Categoría o especialidad: operatoria, endodoncia, periodoncia, cirugia, protesis, ortodoncia, odontopediatria, prevencion, diagnostico';
COMMENT ON COLUMN dental_procedures.requires_tooth IS 'Indica si requiere asociarse a un diente FDI específico';
COMMENT ON COLUMN dental_procedures.requires_surfaces IS 'Indica si requiere asociarse a caras anatómicas (V, M, D, O, P, L)';
COMMENT ON COLUMN dental_procedures.applies_to_sextant IS 'Indica si aplica a un sextante completo (S1 a S6)';
COMMENT ON COLUMN dental_procedures.applies_to_arch IS 'Indica si aplica a una arcada completa (Superior/Inferior)';

-- Índices de consulta y rendimiento
CREATE INDEX IF NOT EXISTS idx_dental_procedures_tenant_category ON dental_procedures(tenant_id, category);
CREATE INDEX IF NOT EXISTS idx_dental_procedures_tenant_active ON dental_procedures(tenant_id, is_active);
CREATE INDEX IF NOT EXISTS idx_dental_procedures_code ON dental_procedures(code);

-- Habilitar Row Level Security (RLS)
ALTER TABLE dental_procedures ENABLE ROW LEVEL SECURITY;

-- Políticas RLS
-- Lectura: plantillas globales (tenant_id IS NULL) o procedimientos del propio tenant
CREATE POLICY "Users can view procedures for their tenant or global templates"
  ON dental_procedures FOR SELECT
  USING (
    tenant_id IS NULL OR
    tenant_id IN (SELECT tenant_id FROM tenant_members WHERE user_id = auth.uid())
  );

-- Inserción: solo para su tenant (prohíbe crear prestaciones globales con tenant_id IS NULL)
CREATE POLICY "Users can insert procedures for their tenant"
  ON dental_procedures FOR INSERT
  WITH CHECK (
    tenant_id IS NOT NULL AND
    tenant_id IN (SELECT tenant_id FROM tenant_members WHERE user_id = auth.uid())
  );

-- Actualización: solo procedimientos de su propio tenant (prohíbe alterar plantillas globales)
CREATE POLICY "Users can update procedures for their tenant"
  ON dental_procedures FOR UPDATE
  USING (
    tenant_id IS NOT NULL AND
    tenant_id IN (SELECT tenant_id FROM tenant_members WHERE user_id = auth.uid())
  )
  WITH CHECK (
    tenant_id IS NOT NULL AND
    tenant_id IN (SELECT tenant_id FROM tenant_members WHERE user_id = auth.uid())
  );

-- Eliminación: solo procedimientos de su propio tenant (prohíbe eliminar plantillas globales)
CREATE POLICY "Users can delete procedures for their tenant"
  ON dental_procedures FOR DELETE
  USING (
    tenant_id IS NOT NULL AND
    tenant_id IN (SELECT tenant_id FROM tenant_members WHERE user_id = auth.uid())
  );

-- ==========================================================
-- Seed Inicial de Prestaciones Odontológicas Comunes (~16 prestaciones)
-- Con UUIDs fijos y determinísticos (d0000000-0000-4000-8000-000000000001..16)
-- Con tenant_id = NULL para funcionar como catálogo base universal
-- ==========================================================

INSERT INTO dental_procedures (
  id,
  tenant_id,
  code,
  name,
  category,
  base_price,
  estimated_duration_min,
  requires_tooth,
  requires_surfaces,
  applies_to_sextant,
  applies_to_arch,
  description,
  is_active
) VALUES
  (
    'd0000000-0000-4000-8000-000000000001',
    NULL,
    'RES-01',
    'Obturación Resina Simple (1 cara)',
    'operatoria',
    35.00,
    30,
    true,
    true,
    false,
    false,
    'Restauración estética directa con resina compuesta fotocurable en una sola superficie dental.',
    true
  ),
  (
    'd0000000-0000-4000-8000-000000000002',
    NULL,
    'RES-02',
    'Obturación Resina Compuesta (2 caras)',
    'operatoria',
    45.00,
    40,
    true,
    true,
    false,
    false,
    'Restauración estética directa con resina en dos superficies contiguas (ej. ocluso-mesial o ocluso-distal).',
    true
  ),
  (
    'd0000000-0000-4000-8000-000000000003',
    NULL,
    'RES-03',
    'Obturación Resina Compleja (3 o más caras)',
    'operatoria',
    60.00,
    50,
    true,
    true,
    false,
    false,
    'Reconstrucción coronal con resina compuesta que abarca 3 o más superficies dentarias.',
    true
  ),
  (
    'd0000000-0000-4000-8000-000000000004',
    NULL,
    'ENDO-01',
    'Endodoncia Unirradicular',
    'endodoncia',
    120.00,
    60,
    true,
    false,
    false,
    false,
    'Tratamiento de conducto radicular en piezas anteriores o premolares de un solo conducto.',
    true
  ),
  (
    'd0000000-0000-4000-8000-000000000005',
    NULL,
    'ENDO-02',
    'Endodoncia Birradicular',
    'endodoncia',
    150.00,
    60,
    true,
    false,
    false,
    false,
    'Tratamiento de conducto radicular en premolares o molares de dos conductos.',
    true
  ),
  (
    'd0000000-0000-4000-8000-000000000006',
    NULL,
    'ENDO-03',
    'Endodoncia Multirradicular',
    'endodoncia',
    190.00,
    90,
    true,
    false,
    false,
    false,
    'Tratamiento de conducto radicular en molares de tres o más conductos.',
    true
  ),
  (
    'd0000000-0000-4000-8000-000000000007',
    NULL,
    'PREV-01',
    'Profilaxis Dental y Destartraje Ultrasonido',
    'prevencion',
    30.00,
    30,
    false,
    false,
    false,
    true,
    'Limpieza dental profesional completa con ultrasonido, eliminación de cálculo supragingival y pulido coronario.',
    true
  ),
  (
    'd0000000-0000-4000-8000-000000000008',
    NULL,
    'PREV-02',
    'Aplicación Tópica de Flúor Barniz',
    'prevencion',
    25.00,
    20,
    false,
    false,
    false,
    true,
    'Fluorización tópica de alta concentración para remineralización y prevención de caries.',
    true
  ),
  (
    'd0000000-0000-4000-8000-000000000009',
    NULL,
    'PREV-03',
    'Sellante de Fosas y Fisuras',
    'prevencion',
    20.00,
    20,
    true,
    true,
    false,
    false,
    'Protección preventiva en surcos y fisuras profundas de molares sanos con resina fluida.',
    true
  ),
  (
    'd0000000-0000-4000-8000-000000000010',
    NULL,
    'CIR-01',
    'Exodoncia Simple',
    'cirugia',
    40.00,
    30,
    true,
    false,
    false,
    false,
    'Extracción dental convencional no quirúrgica bajo anestesia local.',
    true
  ),
  (
    'd0000000-0000-4000-8000-000000000011',
    NULL,
    'CIR-02',
    'Exodoncia Quirúrgica / Tercer Molar',
    'cirugia',
    110.00,
    60,
    true,
    false,
    false,
    false,
    'Extracción quirúrgica de pieza incluida, semi-incluida o tercer molar con osteotomía y sutura.',
    true
  ),
  (
    'd0000000-0000-4000-8000-000000000012',
    NULL,
    'PROT-01',
    'Corona Zirconio Monolítico',
    'protesis',
    280.00,
    60,
    true,
    false,
    false,
    false,
    'Prótesis fija unitaria en zirconio translúcido de alta resistencia CAD/CAM.',
    true
  ),
  (
    'd0000000-0000-4000-8000-000000000013',
    NULL,
    'PROT-02',
    'Incrustación Estética Cerámica (Inlay / Onlay)',
    'protesis',
    180.00,
    45,
    true,
    true,
    false,
    false,
    'Restauración indirecta de disilicato de litio o cerámica pura para sectores posteriores.',
    true
  ),
  (
    'd0000000-0000-4000-8000-000000000014',
    NULL,
    'PERIO-01',
    'Raspado y Alisado Radicular por Sextante',
    'periodoncia',
    45.00,
    45,
    false,
    false,
    true,
    false,
    'Tratamiento periodontal no quirúrgico de bolsa periodontal por sextante anatómico.',
    true
  ),
  (
    'd0000000-0000-4000-8000-000000000015',
    NULL,
    'DIAG-01',
    'Evaluación y Diagnóstico Odontológico Integral',
    'diagnostico',
    20.00,
    30,
    false,
    false,
    false,
    false,
    'Examen clínico bucal inicial, registro de odontograma, ficha diagnóstica y plan de tratamiento.',
    true
  ),
  (
    'd0000000-0000-4000-8000-000000000016',
    NULL,
    'ORTO-01',
    'Instalación de Brackets Metálicos Bimaxilar',
    'ortodoncia',
    450.00,
    90,
    false,
    false,
    false,
    true,
    'Cementación directa de aparatología fija metálica en arcada superior e inferior.',
    true
  )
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
