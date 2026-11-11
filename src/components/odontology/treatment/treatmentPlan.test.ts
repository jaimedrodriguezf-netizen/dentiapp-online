import { describe, it, expect } from 'vitest'
import {
  calculatePlanFinancials,
  getInternalSurface,
  TreatmentPlan,
  TreatmentPlanItem,
} from '@/types/treatment'
import {
  computeItemPricing,
  validateItemPricing,
  validateProcedureClinicalRules,
  formatItemAnatomy,
  getItemStatusBadge,
  formatCurrency,
} from './treatmentPlanHelpers'

describe('Treatment Plans, Financial Budget Engine & Review Defect Verifications (S3, T4)', () => {
  const mockItems: TreatmentPlanItem[] = [
    {
      id: 'item-1',
      plan_id: 'plan-1',
      procedure_id: 'RES-02',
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
      procedure_id: 'ENDO-03',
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
      procedure_id: 'PREV-01',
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

  describe('1. calculatePlanFinancials (Spec S3 Totals Engine)', () => {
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

    it('maneja un plan genuinamente vacío sin ítems sin errores', () => {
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

  describe('2. Defecto: Validación estricta de Aranceles y Descuentos (validateItemPricing)', () => {
    it('acepta y calcula descuento porcentual válido (0% a 100%)', () => {
      const res = validateItemPricing(100, 25)
      expect(res.valid).toBe(true)
      expect(res.price).toBe(100)
      expect(res.discount_percent).toBe(25)
      expect(res.discount_amount).toBe(25)
      expect(res.final_price).toBe(75)
    })

    it('acepta descuento por monto fijo válido', () => {
      const res = validateItemPricing(200, 0, 40)
      expect(res.valid).toBe(true)
      expect(res.price).toBe(200)
      expect(res.discount_amount).toBe(40)
      expect(res.discount_percent).toBe(20)
      expect(res.final_price).toBe(160)
    })

    it('RECHAZA arancel base negativo y no altera datos', () => {
      const res = validateItemPricing(-50, 10)
      expect(res.valid).toBe(false)
      expect(res.error).toContain('mayor o igual a 0')
    })

    it('RECHAZA porcentaje de descuento mayor a 100%', () => {
      const res = validateItemPricing(100, 120)
      expect(res.valid).toBe(false)
      expect(res.error).toContain('entre 0% y 100%')
    })

    it('RECHAZA porcentaje de descuento negativo', () => {
      const res = validateItemPricing(100, -15)
      expect(res.valid).toBe(false)
      expect(res.error).toContain('entre 0% y 100%')
    })

    it('RECHAZA monto de descuento mayor que el arancel base', () => {
      const res = validateItemPricing(80, 0, 95)
      expect(res.valid).toBe(false)
      expect(res.error).toContain('no puede ser mayor que el arancel base')
    })

    it('RECHAZA monto de descuento negativo', () => {
      const res = validateItemPricing(80, 0, -10)
      expect(res.valid).toBe(false)
      expect(res.error).toContain('no puede ser negativo')
    })
  })

  describe('3. Defecto: Reglas clínicas del catálogo y anatomía (validateProcedureClinicalRules)', () => {
    it('RECHAZA prestación que requiere diente si tooth_number es omitido', () => {
      const res = validateProcedureClinicalRules({
        requires_tooth: true,
        requires_surfaces: false,
        area_type: 'general',
        tooth_number: null,
      })
      expect(res.valid).toBe(false)
      expect(res.error).toContain('requiere especificar una pieza dental')
    })

    it('RECHAZA prestación que requiere caras si surfaces está vacío', () => {
      const res = validateProcedureClinicalRules({
        requires_tooth: true,
        requires_surfaces: true,
        area_type: 'surface',
        tooth_number: 16,
        surfaces: [],
      })
      expect(res.valid).toBe(false)
      expect(res.error).toContain('requiere seleccionar al menos una cara anatómica')
    })

    it('RECHAZA prestación por sextante si area_value no es un sextante válido (S1 a S6)', () => {
      const res = validateProcedureClinicalRules({
        area_type: 'sextant',
        area_value: 'INVALID',
      })
      expect(res.valid).toBe(false)
      expect(res.error).toContain('sextante válido')
    })

    it('RECHAZA prestación por arcada si area_value no es AS o AI', () => {
      const res = validateProcedureClinicalRules({
        area_type: 'arch',
        area_value: 'BOCA',
      })
      expect(res.valid).toBe(false)
      expect(res.error).toContain('arcada válida')
    })

    it('ACEPTA configuración anatómica válida con pieza y caras', () => {
      const res = validateProcedureClinicalRules({
        requires_tooth: true,
        requires_surfaces: true,
        area_type: 'surface',
        tooth_number: 21,
        surfaces: ['V', 'M'],
      })
      expect(res.valid).toBe(true)
      expect(res.error).toBeUndefined()
    })
  })

  describe('4. Topología Dental (getInternalSurface)', () => {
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

  describe('5. Defecto: Entorno vacío genuino vs datos ficticios', () => {
    it('un plan nuevo sin items inicia con contadores exactamente en cero', () => {
      const emptyPlan: TreatmentPlan = {
        id: 'plan-clean-1',
        tenant_id: 'tenant-1',
        patient_id: 'patient-1',
        name: 'Plan Principal',
        status: 'draft',
        is_primary: true,
        items: [],
        subtotal: 0,
        total_discount: 0,
        total: 0,
        total_completed: 0,
        total_paid: 0,
        balance: 0,
        progress_percent: 0,
      }

      const financials = calculatePlanFinancials(emptyPlan.items, emptyPlan.total_paid)
      expect(financials.subtotal).toBe(0)
      expect(financials.total).toBe(0)
      expect(financials.total_completed).toBe(0)
      expect(financials.balance).toBe(0)
      expect(financials.progress_percent).toBe(0)
    })
  })

  describe('6. Integración y formato (Dentalink Style)', () => {
    it('formatea descripción anatómica con caras', () => {
      const label = formatItemAnatomy({
        area_type: 'surface',
        tooth_number: 16,
        surfaces: ['V', 'O', 'M'],
      })
      expect(label).toBe('P. 16 (V, O, M)')
    })

    it('formatea sextantes y arcadas', () => {
      expect(formatItemAnatomy({ area_type: 'sextant', area_value: 'S1' })).toBe('S1 (Sup. Der. Post.)')
      expect(formatItemAnatomy({ area_type: 'arch', area_value: 'AS' })).toBe('Arcada Superior (AS)')
    })

    it('entrega badges para estados clínicos', () => {
      expect(getItemStatusBadge('pending').label).toBe('Pendiente')
      expect(getItemStatusBadge('completed').label).toBe('Realizado')
      expect(getItemStatusBadge('cancelled').label).toBe('Cancelado')
    })

    it('formatea moneda a formato financiero', () => {
      const formatted = formatCurrency(1250.5)
      expect(formatted).toContain('1')
      expect(formatted).toContain('250')
    })
  })
})
