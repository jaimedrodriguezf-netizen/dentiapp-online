import { describe, it, expect } from 'vitest'
import {
  calculatePlanFinancials,
  getInternalSurface,
  TreatmentPlanItem,
} from '@/types/treatment'
import {
  computeItemPricing,
  formatItemAnatomy,
  getItemStatusBadge,
  formatCurrency,
} from './treatmentPlanHelpers'

describe('Treatment Plans & Financial Calculations Engine', () => {
  const mockItems: TreatmentPlanItem[] = [
    {
      id: 'item-1',
      plan_id: 'plan-1',
      procedure_id: 'proc-restoration',
      procedure_name: 'Restauración Resina Compuesta 2 Caras',
      category: 'operatoria',
      tooth_number: 16,
      surfaces: ['O', 'M'],
      area_type: 'surface',
      price: 50.0,
      discount_percent: 10,
      discount_amount: 5.0,
      final_price: 45.0,
      status: 'completed',
    },
    {
      id: 'item-2',
      plan_id: 'plan-1',
      procedure_id: 'proc-endo',
      procedure_name: 'Endodoncia Molar Unirradicular/Multirradicular',
      category: 'endodoncia',
      tooth_number: 16,
      surfaces: [],
      area_type: 'tooth',
      price: 180.0,
      discount_percent: 0,
      discount_amount: 0,
      final_price: 180.0,
      status: 'pending',
    },
    {
      id: 'item-3',
      plan_id: 'plan-1',
      procedure_id: 'proc-prophy',
      procedure_name: 'Profilaxis y Destartraje Ultrasonido',
      category: 'prevencion',
      area_type: 'arch',
      area_value: 'AS',
      price: 40.0,
      discount_percent: 50,
      discount_amount: 20.0,
      final_price: 20.0,
      status: 'pending',
    },
  ]

  describe('1. calculatePlanFinancials (Spec S3)', () => {
    it('calcula exactamente subtotal, descuentos, total, total realizado y saldo', () => {
      // Subtotal = 50 + 180 + 40 = 270
      // Descuentos = 5 + 0 + 20 = 25
      // Total = 45 + 180 + 20 = 245
      // Realizado = 45 (solo item-1 está completed)
      // Pagado = 50
      // Saldo = 245 - 50 = 195
      // Progreso = 1 de 3 = 33%
      const financials = calculatePlanFinancials(mockItems, 50)

      expect(financials.subtotal).toBe(270.0)
      expect(financials.total_discount).toBe(25.0)
      expect(financials.total).toBe(245.0)
      expect(financials.total_completed).toBe(45.0)
      expect(financials.total_paid).toBe(50.0)
      expect(financials.balance).toBe(195.0)
      expect(financials.progress_percent).toBe(33)
    })

    it('maneja un plan vacío sin ítems sin errores', () => {
      const financials = calculatePlanFinancials([], 0)

      expect(financials.subtotal).toBe(0)
      expect(financials.total_discount).toBe(0)
      expect(financials.total).toBe(0)
      expect(financials.total_completed).toBe(0)
      expect(financials.total_paid).toBe(0)
      expect(financials.balance).toBe(0)
      expect(financials.progress_percent).toBe(0)
    })

    it('no permite saldo negativo cuando el pago supera el total presupuestado', () => {
      // Total = 245, Pagado = 300 -> Saldo debe ser 0, nunca negativo
      const financials = calculatePlanFinancials(mockItems, 300)

      expect(financials.total).toBe(245.0)
      expect(financials.total_paid).toBe(300)
      expect(financials.balance).toBe(0)
    })

    it('actualiza total_completed y progress_percent al completar todas las prestaciones', () => {
      const completedItems: TreatmentPlanItem[] = mockItems.map((item) => ({
        ...item,
        status: 'completed',
      }))

      const financials = calculatePlanFinancials(completedItems, 245)

      expect(financials.total_completed).toBe(245.0)
      expect(financials.progress_percent).toBe(100)
      expect(financials.balance).toBe(0)
    })
  })

  describe('2. computeItemPricing (Aranceles y Descuentos)', () => {
    it('calcula descuento porcentual correctamente', () => {
      const pricing = computeItemPricing(100, 20)
      expect(pricing.price).toBe(100)
      expect(pricing.discount_percent).toBe(20)
      expect(pricing.discount_amount).toBe(20)
      expect(pricing.final_price).toBe(80)
    })

    it('calcula descuento por monto personalizado y deriva el porcentaje', () => {
      const pricing = computeItemPricing(200, 0, 50)
      expect(pricing.price).toBe(200)
      expect(pricing.discount_amount).toBe(50)
      expect(pricing.discount_percent).toBe(25) // 50 / 200 = 25%
      expect(pricing.final_price).toBe(150)
    })

    it('limita el descuento para que el precio final no sea negativo', () => {
      const pricing = computeItemPricing(50, 150) // 150% de descuento
      expect(pricing.discount_percent).toBe(100)
      expect(pricing.discount_amount).toBe(50)
      expect(pricing.final_price).toBe(0)
    })

    it('previene montos de descuento mayores que el precio base', () => {
      const pricing = computeItemPricing(75, 0, 100) // Descuento de $100 en precio de $75
      expect(pricing.discount_amount).toBe(75)
      expect(pricing.final_price).toBe(0)
    })
  })

  describe('3. Topología Dental y getInternalSurface', () => {
    it('retorna Palatina (P) para cuadrantes superiores (1, 2, 5, 6)', () => {
      expect(getInternalSurface(1)).toBe('P')
      expect(getInternalSurface(2)).toBe('P')
      expect(getInternalSurface(5)).toBe('P')
      expect(getInternalSurface(6)).toBe('P')
    })

    it('retorna Lingual (L) para cuadrantes inferiores (3, 4, 7, 8)', () => {
      expect(getInternalSurface(3)).toBe('L')
      expect(getInternalSurface(4)).toBe('L')
      expect(getInternalSurface(7)).toBe('L')
      expect(getInternalSurface(8)).toBe('L')
    })

    it('retorna Cervical Palatina (CP) o Cervical Lingual (CL) cuando cervical=true', () => {
      expect(getInternalSurface(1, true)).toBe('CP')
      expect(getInternalSurface(4, true)).toBe('CL')
    })
  })

  describe('4. formatItemAnatomy (Estilo Dentalink)', () => {
    it('formatea pieza y caras anatómicas', () => {
      const label = formatItemAnatomy({
        area_type: 'surface',
        tooth_number: 16,
        surfaces: ['V', 'O', 'M'],
      })
      expect(label).toBe('P. 16 (V, O, M)')
    })

    it('formatea sextantes clínicos', () => {
      expect(formatItemAnatomy({ area_type: 'sextant', area_value: 'S1' })).toBe('S1 (Sup. Der. Post.)')
      expect(formatItemAnatomy({ area_type: 'sextant', area_value: 'S5' })).toBe('S5 (Inf. Anterior)')
    })

    it('formatea arcadas dentales', () => {
      expect(formatItemAnatomy({ area_type: 'arch', area_value: 'AS' })).toBe('Arcada Superior (AS)')
      expect(formatItemAnatomy({ area_type: 'arch', area_value: 'AI' })).toBe('Arcada Inferior (AI)')
    })

    it('formatea boca general', () => {
      expect(formatItemAnatomy({ area_type: 'general' })).toBe('Boca completa / General')
    })
  })

  describe('5. UI Helper Utilities (Badges y Moneda)', () => {
    it('entrega estilos y etiquetas correctas para cada estado de prestación', () => {
      const pending = getItemStatusBadge('pending')
      expect(pending.label).toBe('Pendiente')
      expect(pending.bgClass).toContain('red')

      const completed = getItemStatusBadge('completed')
      expect(completed.label).toBe('Realizado')
      expect(completed.bgClass).toContain('blue')

      const cancelled = getItemStatusBadge('cancelled')
      expect(cancelled.label).toBe('Cancelado')
    })

    it('formatea números a formato de moneda con símbolo', () => {
      const formatted = formatCurrency(1250.5)
      expect(formatted).toContain('1')
      expect(formatted).toContain('250')
    })
  })
})
