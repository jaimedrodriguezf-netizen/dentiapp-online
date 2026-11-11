import {
  TreatmentPlan,
  TreatmentPlanItem,
  ToothSurface,
  DentalAreaType,
  ProcedureCategory,
  TreatmentPlanItemStatus,
  calculatePlanFinancials,
  getInternalSurface,
} from '@/types/treatment'

export { calculatePlanFinancials, getInternalSurface }

/**
 * Contrato de integración clínica con el módulo de Evolución (S4 / Agente 4).
 * Permite delegar la ejecución clínica atómica y firma del procedimiento
 * sin saltarse el registro de evolución ni modificar estados de forma directa en el presupuesto.
 */
export interface TreatmentPlanEvolutionContract {
  onEvolveItem?: (item: TreatmentPlanItem, plan: TreatmentPlan) => void
}

/**
 * Representación del procedimiento dental proveniente del Catálogo Maestro (S2 / Migración 014).
 */
export interface DentalCatalogItem {
  id: string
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
}

/**
 * Valida límites y coherencia matemática de aranceles y descuentos.
 */
export function validateItemPricing(
  price: number,
  discountPercent = 0,
  customDiscountAmount?: number | null
): {
  valid: boolean
  error?: string
  price: number
  discount_percent: number
  discount_amount: number
  final_price: number
} {
  const basePrice = Number(price)
  if (isNaN(basePrice) || basePrice < 0) {
    return {
      valid: false,
      error: 'El arancel base debe ser un número mayor o igual a 0.',
      price: 0,
      discount_percent: 0,
      discount_amount: 0,
      final_price: 0,
    }
  }

  let effectiveAmount = 0
  let effectivePercent = 0

  if (customDiscountAmount !== undefined && customDiscountAmount !== null) {
    const customAmt = Number(customDiscountAmount)
    if (isNaN(customAmt) || customAmt < 0) {
      return {
        valid: false,
        error: 'El monto de descuento no puede ser negativo.',
        price: basePrice,
        discount_percent: 0,
        discount_amount: 0,
        final_price: basePrice,
      }
    }
    if (customAmt > basePrice) {
      return {
        valid: false,
        error: 'El monto de descuento no puede ser mayor que el arancel base.',
        price: basePrice,
        discount_percent: 0,
        discount_amount: 0,
        final_price: basePrice,
      }
    }
    effectiveAmount = customAmt
    effectivePercent = basePrice > 0 ? Math.round((effectiveAmount / basePrice) * 100) : 0
  } else {
    const pct = Number(discountPercent) || 0
    if (pct < 0 || pct > 100) {
      return {
        valid: false,
        error: 'El porcentaje de descuento debe estar entre 0% y 100%.',
        price: basePrice,
        discount_percent: 0,
        discount_amount: 0,
        final_price: basePrice,
      }
    }
    effectivePercent = pct
    effectiveAmount = Number(((basePrice * effectivePercent) / 100).toFixed(2))
  }

  const finalPrice = Math.max(0, Number((basePrice - effectiveAmount).toFixed(2)))

  return {
    valid: true,
    price: basePrice,
    discount_percent: effectivePercent,
    discount_amount: effectiveAmount,
    final_price: finalPrice,
  }
}

/**
 * Valida las reglas clínicas de una prestación contra su alcance anatómico (Spec S2).
 * Enforza semántica estricta del catálogo para prevenir reasignaciones inválidas
 * (ej. Profilaxis de arcada aplicada a un diente, o Endodoncia aplicada a una arcada).
 */
export function validateProcedureClinicalRules(rules: {
  requires_tooth?: boolean
  requires_surfaces?: boolean
  applies_to_sextant?: boolean
  applies_to_arch?: boolean
  area_type: DentalAreaType
  tooth_number?: number | null
  surfaces?: ToothSurface[] | null
  area_value?: string | null
}): { valid: boolean; error?: string } {
  // 1. Prestación exclusiva de arcada (ej. Profilaxis PREV-01, Fluorización PREV-02, Ortodoncia ORTO-01)
  if (rules.applies_to_arch && !rules.requires_tooth && !rules.applies_to_sextant) {
    if (rules.area_type !== 'arch') {
      return {
        valid: false,
        error: 'Esta prestación está configurada para aplicarse a una arcada completa (AS o AI), no a piezas individuales o sextantes.',
      }
    }
    if (!rules.area_value || !['AS', 'AI'].includes(rules.area_value)) {
      return {
        valid: false,
        error: 'Debe seleccionar una arcada válida (AS: Superior, AI: Inferior).',
      }
    }
    return { valid: true }
  }

  // 2. Prestación exclusiva de sextante (ej. Raspado y Alisado Radicular PERIO-01)
  if (rules.applies_to_sextant && !rules.requires_tooth && !rules.applies_to_arch) {
    if (rules.area_type !== 'sextant') {
      return {
        valid: false,
        error: 'Esta prestación está configurada para aplicarse por sextante clínico (S1 a S6), no a piezas individuales ni arcadas.',
      }
    }
    if (!rules.area_value || !['S1', 'S2', 'S3', 'S4', 'S5', 'S6'].includes(rules.area_value)) {
      return {
        valid: false,
        error: 'Debe seleccionar un sextante válido (S1 a S6).',
      }
    }
    return { valid: true }
  }

  // 3. Prestación que requiere pieza dental
  if (rules.requires_tooth) {
    if (rules.area_type !== 'tooth' && rules.area_type !== 'surface') {
      return {
        valid: false,
        error: 'Esta prestación requiere asociarse a un diente FDI específico y no puede aplicarse a arcada, sextante o boca general.',
      }
    }
    if (!rules.tooth_number) {
      return {
        valid: false,
        error: 'Esta prestación requiere especificar una pieza dental (notación FDI).',
      }
    }

    if (rules.requires_surfaces) {
      if (rules.area_type !== 'surface') {
        return {
          valid: false,
          error: 'Esta prestación requiere asociarse a superficies/caras dentales (área surface).',
        }
      }
      if (!rules.surfaces || rules.surfaces.length === 0) {
        return {
          valid: false,
          error: 'Esta prestación requiere seleccionar al menos una cara anatómica (V, M, D, O, P, L) en superficies/caras dentales.',
        }
      }
    }
    return { valid: true }
  }

  // 4. Prestación de alcance general (sin diente, sin arcada, sin sextante, ej. DIAG-01 Diagnóstico Integral)
  if (!rules.requires_tooth && !rules.applies_to_arch && !rules.applies_to_sextant) {
    if (rules.area_type !== 'general') {
      return {
        valid: false,
        error: 'Esta prestación es de alcance clínico general (boca completa).',
      }
    }
    return { valid: true }
  }

  // Si se seleccionó sextante pero la prestación no aplica a sextante
  if (rules.area_type === 'sextant' && !rules.applies_to_sextant) {
    return {
      valid: false,
      error: 'Esta prestación no aplica a sextantes clínicos.',
    }
  }

  // Si se seleccionó arcada pero la prestación no aplica a arcada
  if (rules.area_type === 'arch' && !rules.applies_to_arch) {
    return {
      valid: false,
      error: 'Esta prestación no aplica a arcadas dentales.',
    }
  }

  return { valid: true }
}

/**
 * Calcula aranceles, descuentos y precio final de una prestación dental.
 */
export function computeItemPricing(
  price: number,
  discountPercent = 0,
  customDiscountAmount?: number | null
): {
  price: number
  discount_percent: number
  discount_amount: number
  final_price: number
} {
  const result = validateItemPricing(price, discountPercent, customDiscountAmount)
  return {
    price: result.price,
    discount_percent: result.discount_percent,
    discount_amount: result.discount_amount,
    final_price: result.final_price,
  }
}

/**
 * Retorna la descripción anatómica de la prestación para la tabla estilo Dentalink.
 */
export function formatItemAnatomy(item: Pick<TreatmentPlanItem, 'area_type' | 'tooth_number' | 'surfaces' | 'area_value'>): string {
  switch (item.area_type) {
    case 'tooth':
    case 'surface': {
      if (!item.tooth_number) return 'Pieza no especificada'
      const surfacesStr = item.surfaces && item.surfaces.length > 0 ? ` (${item.surfaces.join(', ')})` : ''
      return `P. ${item.tooth_number}${surfacesStr}`
    }
    case 'sextant': {
      const sextantMap: Record<string, string> = {
        S1: 'S1 (Sup. Der. Post.)',
        S2: 'S2 (Sup. Anterior)',
        S3: 'S3 (Sup. Izq. Post.)',
        S4: 'S4 (Inf. Izq. Post.)',
        S5: 'S5 (Inf. Anterior)',
        S6: 'S6 (Inf. Der. Post.)',
      }
      return sextantMap[item.area_value || ''] || `Sextante ${item.area_value || ''}`
    }
    case 'arch': {
      if (item.area_value === 'AS') return 'Arcada Superior (AS)'
      if (item.area_value === 'AI') return 'Arcada Inferior (AI)'
      return `Arcada ${item.area_value || ''}`
    }
    case 'general':
    default:
      return 'Boca completa / General'
  }
}

/**
 * Etiquetas legibles para categorías odontológicas.
 */
export const CATEGORY_LABELS: Record<ProcedureCategory, string> = {
  operatoria: 'Operatoria Dental',
  endodoncia: 'Endodoncia',
  periodoncia: 'Periodoncia',
  cirugia: 'Cirugía Oral',
  protesis: 'Prótesis & Rehabilitación',
  ortodoncia: 'Ortodoncia',
  odontopediatria: 'Odontopediatría',
  prevencion: 'Prevención & Profilaxis',
  diagnostico: 'Diagnóstico & Examen',
}

/**
 * Colores y estilos para el badge de estado de prestación.
 */
export function getItemStatusBadge(status: TreatmentPlanItemStatus): {
  label: string
  bgClass: string
  textClass: string
  borderClass: string
} {
  switch (status) {
    case 'completed':
      return {
        label: 'Realizado',
        bgClass: 'bg-blue-50 text-blue-700 border-blue-200',
        textClass: 'text-blue-700',
        borderClass: 'border-blue-200',
      }
    case 'pending':
      return {
        label: 'Pendiente',
        bgClass: 'bg-red-50 text-red-700 border-red-200',
        textClass: 'text-red-700',
        borderClass: 'border-red-200',
      }
    case 'cancelled':
      return {
        label: 'Cancelado',
        bgClass: 'bg-gray-100 text-gray-500 border-gray-200',
        textClass: 'text-gray-500',
        borderClass: 'border-gray-200',
      }
  }
}

/**
 * Formateador de moneda en formato estándar financiero.
 */
export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('es-EC', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
  }).format(amount)
}
