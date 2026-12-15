/**
 * Dentiapp Online - Dental Treatment Plans, Odontogram & Financial Engine
 * Based on Dentalink architecture reverse-engineering.
 */

// ==========================================
// 1. ODONTOGRAM & ANATOMICAL TOPOLOGY TYPES
// ==========================================

export type QuadrantNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8

export type ToothSurface =
  | 'V' // Vestibular (Universal)
  | 'M' // Mesial (Universal)
  | 'D' // Distal (Universal)
  | 'O' // Oclusal / Incisal (Universal)
  | 'P' // Palatina (Arcada superior: cuadrantes 1, 2, 5, 6)
  | 'L' // Lingual (Arcada inferior: cuadrantes 3, 4, 7, 8)
  | 'CV' // Cervical Vestibular
  | 'CP' // Cervical Palatina
  | 'CL' // Cervical Lingual

export type DentalAreaType = 'tooth' | 'surface' | 'sextant' | 'arch' | 'general'
export type SextantId = 'S1' | 'S2' | 'S3' | 'S4' | 'S5' | 'S6'
export type ArchId = 'AS' | 'AI' // Arcada Superior / Arcada Inferior

export type ToothVisualState = 'lesion' | 'pending' | 'completed' | 'absent' | 'restoration'

export interface ToothSurfaceState {
  surface: ToothSurface
  state: ToothVisualState
  procedure_id?: string
  procedure_name?: string
}

export interface ToothState {
  tooth_number: number // Notación FDI (ej. 16, 21, 55, 84)
  quadrant: QuadrantNumber
  is_temporary: boolean
  surfaces: ToothSurfaceState[]
  general_state?: ToothVisualState
}

export const DENTAL_COLORS = {
  lesion: 'hsl(353, 98%, 41%)', // Rojo patología inicial
  pending: 'hsl(353, 98%, 41%)', // Rojo tratamiento planificado sin ejecutar
  completed: 'hsl(212, 70%, 50%)', // Azul tratamiento realizado
  restoration: 'hsl(212, 70%, 50%)', // Azul restauración existente
  absent: 'hsl(0, 0%, 20%)', // Negro/gris pieza ausente
  neutral: 'hsl(0, 0%, 90%)', // Gris base sin afección
} as const

// ==========================================
// 2. DENTAL PROCEDURE CATALOG TYPES
// ==========================================

export type ProcedureCategory =
  | 'operatoria'
  | 'endodoncia'
  | 'periodoncia'
  | 'cirugia'
  | 'protesis'
  | 'ortodoncia'
  | 'odontopediatria'
  | 'prevencion'
  | 'diagnostico'

export interface DentalProcedure {
  id: string
  tenant_id: string | null
  code: string
  name: string
  category: ProcedureCategory
  base_price: number
  estimated_duration_min?: number
  requires_tooth: boolean
  requires_surfaces: boolean
  applies_to_sextant: boolean
  applies_to_arch: boolean
  description?: string | null
  is_active: boolean
  created_at?: string
  updated_at?: string
}

// ==========================================
// 3. TREATMENT PLAN & BUDGETING TYPES
// ==========================================

export type TreatmentPlanStatus =
  | 'draft'
  | 'approved'
  | 'in_progress'
  | 'completed'
  | 'cancelled'

export type TreatmentPlanItemStatus = 'pending' | 'completed' | 'cancelled'

export interface TreatmentPlanItem {
  id: string
  plan_id: string
  procedure_id: string
  procedure_name: string
  category: ProcedureCategory
  tooth_number?: number | null // FDI (ej. 16)
  surfaces?: ToothSurface[] | null
  area_type: DentalAreaType
  area_value?: string | null // "S1", "AS", etc.
  price: number
  discount_percent: number
  discount_amount: number
  final_price: number
  doctor_id?: string | null
  doctor_name?: string | null
  status: TreatmentPlanItemStatus
  completed_at?: string | null
  completed_by?: string | null
  notes?: string | null
  created_at?: string
  updated_at?: string
}

export interface TreatmentPlan {
  id: string
  tenant_id: string
  patient_id: string
  name: string // ej. "Plan Principal", "Presupuesto Alternativo"
  status: TreatmentPlanStatus
  is_primary: boolean
  specialty?: string | null
  doctor_id?: string | null
  doctor_name?: string | null
  items: TreatmentPlanItem[]
  subtotal: number
  total_discount: number
  total: number
  total_completed: number
  total_paid: number
  balance: number
  progress_percent: number
  created_at?: string
  updated_at?: string
}

// ==========================================
// 4. CLINICAL EVOLUTION TYPES
// ==========================================

export interface ClinicalEvolution {
  id: string
  tenant_id: string
  plan_id: string
  patient_id: string
  item_ids: string[] // Prestaciones marcadas como realizadas en esta sesión
  date: string
  doctor_id: string
  doctor_name: string
  notes: string
  complications?: string | null
  materials?: string | null
  signature?: string | null
  created_at?: string
}

// ==========================================
// 5. DOMAIN HELPER UTILITIES
// ==========================================

/**
 * Retorna la cara interna anatómica correcta según el cuadrante:
 * Cuadrantes 1, 2, 5, 6 (Maxilar Superior) -> Palatina (P / CP)
 * Cuadrantes 3, 4, 7, 8 (Mandíbula Inferior) -> Lingual (L / CL)
 */
export function getInternalSurface(quadrant: number, cervical = false): ToothSurface {
  const isUpper = [1, 2, 5, 6].includes(quadrant)
  if (cervical) {
    return isUpper ? 'CP' : 'CL'
  }
  return isUpper ? 'P' : 'L'
}

/**
 * Calcula los totales consolidados de un plan de tratamiento en base a sus ítems.
 */
export function calculatePlanFinancials(items: TreatmentPlanItem[], totalPaid = 0) {
  const subtotal = items.reduce((sum, item) => sum + (item.price || 0), 0)
  const total_discount = items.reduce((sum, item) => sum + (item.discount_amount || 0), 0)
  const total = items.reduce((sum, item) => sum + (item.final_price || 0), 0)
  const total_completed = items
    .filter((item) => item.status === 'completed')
    .reduce((sum, item) => sum + (item.final_price || 0), 0)

  const balance = Math.max(0, total - totalPaid)
  const totalItems = items.filter((item) => item.status !== 'cancelled').length
  const completedItems = items.filter((item) => item.status === 'completed').length
  const progress_percent = totalItems > 0 ? Math.round((completedItems / totalItems) * 100) : 0

  return {
    subtotal,
    total_discount,
    total,
    total_completed,
    total_paid: totalPaid,
    balance,
    progress_percent,
  }
}
