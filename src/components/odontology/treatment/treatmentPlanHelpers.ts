import {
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
  const basePrice = Math.max(0, Number(price) || 0)
  let effectiveAmount = 0
  let effectivePercent = 0

  if (customDiscountAmount !== undefined && customDiscountAmount !== null) {
    effectiveAmount = Math.min(basePrice, Math.max(0, Number(customDiscountAmount)))
    effectivePercent = basePrice > 0 ? Math.round((effectiveAmount / basePrice) * 100) : 0
  } else {
    effectivePercent = Math.min(100, Math.max(0, Number(discountPercent) || 0))
    effectiveAmount = Number(((basePrice * effectivePercent) / 100).toFixed(2))
  }

  const finalPrice = Math.max(0, Number((basePrice - effectiveAmount).toFixed(2)))

  return {
    price: basePrice,
    discount_percent: effectivePercent,
    discount_amount: effectiveAmount,
    final_price: finalPrice,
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
