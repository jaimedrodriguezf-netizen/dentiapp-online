import { describe, expect, it } from 'vitest'
import {
  DENTAL_COLORS, calculatePlanFinancials, getInternalSurface,
  type DentalProcedure, type TreatmentPlanItem, type ToothState,
} from '@/types/treatment'
import {
  ALL_FDI_TEETH, ALL_PERMANENT_TEETH, ALL_TEMPORARY_TEETH,
  getSurfacesForTooth, getSextantForTooth, getArchForTooth,
} from '@/components/odontology/odontogram/constants'
import { resolveToothStates, isToothInSelectedArea } from '@/components/odontology/odontogram/logic'
import {
  validateProcedureRules, filterProcedures, isGlobalProcedure, canMutateProcedure,
} from '@/components/odontology/catalog/catalogHelpers'
import {
  validateEvolutionInput, validateEvolutionBatchItems, applyEvolutionToItems,
  updateToothStatesFromEvolvedItems,
} from '@/components/odontology/evolution/evolutionLogic'
import {
  validateItemPricing, validateProcedureClinicalRules, computeItemPricing,
} from '@/components/odontology/treatment/treatmentPlanHelpers'

function item(overrides: Partial<TreatmentPlanItem> = {}): TreatmentPlanItem {
  return {
    id: 'item-1', plan_id: 'plan-1', procedure_id: 'proc-1', procedure_name: 'Resina',
    category: 'operatoria', area_type: 'surface', tooth_number: 16, surfaces: ['O'],
    price: 100, discount_percent: 10, discount_amount: 10, final_price: 90,
    status: 'pending', ...overrides,
  }
}
const procedure: DentalProcedure = {
  id: 'proc-1', tenant_id: null, code: 'RES-01', name: 'Resina', category: 'operatoria',
  base_price: 35, estimated_duration_min: 30, requires_tooth: true, requires_surfaces: true,
  applies_to_sextant: false, applies_to_arch: false, is_active: true,
}

describe('S1 own odontogram/FDI probes', () => {
  it('covers 32 permanent and 20 temporary FDI teeth and anatomy', () => {
    expect(ALL_PERMANENT_TEETH).toHaveLength(32)
    expect(ALL_TEMPORARY_TEETH).toHaveLength(20)
    expect(ALL_FDI_TEETH).toHaveLength(52)
    for (const tooth of [11, 48, 51, 85, 16, 46]) expect(ALL_FDI_TEETH).toContain(tooth)
    expect(getInternalSurface(1)).toBe('P')
    expect(getInternalSurface(2, true)).toBe('CP')
    expect(getInternalSurface(3)).toBe('L')
    expect(getInternalSurface(8, true)).toBe('CL')
    expect(getSurfacesForTooth(16)).toEqual(['V', 'M', 'D', 'O', 'P', 'CV', 'CP'])
    expect(getSurfacesForTooth(46)).toEqual(['V', 'M', 'D', 'O', 'L', 'CV', 'CL'])
    expect(getSextantForTooth(16)).toBe('S1')
    expect(getSextantForTooth(85)).toBe('S6')
    expect(getArchForTooth(11)).toBe('AS')
    expect(getArchForTooth(31)).toBe('AI')
  })

  it('selects tooth, sextant and arch areas and renders exact red/blue colors', () => {
    expect(isToothInSelectedArea(16, { areaType: 'tooth', toothNumber: 16 })).toBe(true)
    expect(isToothInSelectedArea(16, { areaType: 'sextant', areaValue: 'S1' })).toBe(true)
    expect(isToothInSelectedArea(16, { areaType: 'sextant', areaValue: 'S2' })).toBe(false)
    expect(isToothInSelectedArea(16, { areaType: 'arch', areaValue: 'AS' })).toBe(true)
    expect(isToothInSelectedArea(16, { areaType: 'arch', areaValue: 'AI' })).toBe(false)
    expect(DENTAL_COLORS.lesion).toBe('hsl(353, 98%, 41%)')
    expect(DENTAL_COLORS.pending).toBe('hsl(353, 98%, 41%)')
    expect(DENTAL_COLORS.completed).toBe('hsl(212, 70%, 50%)')
    const pending = resolveToothStates(16, [item()])
    expect(pending.surfaceColors.O).toBe('hsl(353, 98%, 41%)')
    expect(pending.generalState).toBe('pending')
    const completed = resolveToothStates(16, [item({ status: 'completed' })])
    expect(completed.surfaceColors.O).toBe('hsl(212, 70%, 50%)')
    expect(completed.generalState).toBe('completed')
    const cancelled = resolveToothStates(16, [item({ status: 'cancelled' })])
    expect(cancelled.surfaceColors.O).toBe(DENTAL_COLORS.neutral)
  })
})

describe('S2 own catalog probes', () => {
  it('enforces clinical selection rules and global template mutability', () => {
    expect(validateProcedureRules(procedure)).toEqual({ isValid: false, errors: [
      'La prestación requiere seleccionar una pieza dental (FDI).',
      'La prestación requiere seleccionar al menos una cara anatómica (V, M, D, O, P o L).',
    ] })
    expect(validateProcedureRules(procedure, { toothNumber: 16, surfaces: ['O'] })).toEqual({ isValid: true, errors: [] })
    expect(validateProcedureRules({ ...procedure, requires_tooth: false, requires_surfaces: false, applies_to_sextant: true }))
      .toEqual({ isValid: false, errors: ['La prestación requiere indicar el sextante correspondiente (S1 a S6).'] })
    expect(validateProcedureRules({ ...procedure, requires_tooth: false, requires_surfaces: false, applies_to_arch: true }, { arch: 'AI' }))
      .toEqual({ isValid: true, errors: [] })
    expect(isGlobalProcedure(procedure)).toBe(true)
    expect(canMutateProcedure(procedure)).toBe(false)
    expect(canMutateProcedure({ ...procedure, tenant_id: 'tenant-1' })).toBe(true)
    expect(filterProcedures([procedure, { ...procedure, id: 'p2', is_active: false }])).toHaveLength(1)
    expect(validateProcedureClinicalRules({ applies_to_arch: true, area_type: 'arch', area_value: 'AS' })).toEqual({ valid: true })
    expect(validateProcedureClinicalRules({ applies_to_sextant: true, area_type: 'sextant', area_value: 'S6' })).toEqual({ valid: true })
    expect(validateProcedureClinicalRules({ requires_tooth: true, requires_surfaces: true, area_type: 'surface', tooth_number: 16, surfaces: ['O'] })).toEqual({ valid: true })
  })
})

describe('S3/S12 own financial probes', () => {
  it('3 completed + 1 cancelled gives 100% and preserves all amounts', () => {
    const items = [
      item({ id: '1', status: 'completed' }), item({ id: '2', status: 'completed' }),
      item({ id: '3', status: 'completed' }), item({ id: '4', status: 'cancelled' }),
    ]
    const before = structuredClone(items)
    expect(calculatePlanFinancials(items, 50)).toEqual({
      subtotal: 400, total_discount: 40, total: 360, total_completed: 270,
      total_paid: 50, balance: 310, progress_percent: 100,
    })
    expect(items).toEqual(before)
    expect(calculatePlanFinancials([item({ status: 'cancelled' })], 0).progress_percent).toBe(0)
    expect(calculatePlanFinancials([], 0).progress_percent).toBe(0)
  })

  it('validates pricing boundaries and preserves amounts for mixed states', () => {
    expect(validateItemPricing(-1).valid).toBe(false)
    expect(validateItemPricing(100, 101).valid).toBe(false)
    expect(validateItemPricing(100, 0, 101).valid).toBe(false)
    expect(computeItemPricing(100, 25)).toEqual({ price: 100, discount_percent: 25, discount_amount: 25, final_price: 75 })
    expect(computeItemPricing(100, 0, 40)).toEqual({ price: 100, discount_percent: 40, discount_amount: 40, final_price: 60 })
    expect(calculatePlanFinancials([item({ status: 'completed' }), item({ id: '2', status: 'pending' })], 40)).toEqual({
      subtotal: 200, total_discount: 20, total: 180, total_completed: 90,
      total_paid: 40, balance: 140, progress_percent: 50,
    })
  })
})

describe('S4/S5 own evolution and interop probes', () => {
  it('validates exact clinical inputs and rejects completed/cancelled/foreign items', () => {
    expect(validateEvolutionInput({}).isValid).toBe(false)
    expect(validateEvolutionInput({
      planId: 'plan-1', patientId: 'patient-1', itemIds: ['item-1'],
      doctorId: 'doc-1', doctorName: 'Dra', notes: 'Nota', date: '2026-03-01',
    })).toEqual({ isValid: true, errors: {} })
    expect(validateEvolutionInput({
      planId: 'plan-1', patientId: 'patient-1', itemIds: ['item-1'],
      doctorId: 'doc-1', doctorName: 'Dra', notes: 'Nota', date: 'bad',
    }).errors.date).toBe('La fecha ingresada no tiene un formato válido.')
    expect(validateEvolutionBatchItems([item()], [], 'plan-1').isValid).toBe(false)
    expect(validateEvolutionBatchItems([item()], ['missing'], 'plan-1').isValid).toBe(false)
    expect(validateEvolutionBatchItems([item({ plan_id: 'other' })], ['item-1'], 'plan-1').isValid).toBe(false)
    expect(validateEvolutionBatchItems([item({ status: 'completed' })], ['item-1'], 'plan-1').isValid).toBe(false)
    expect(validateEvolutionBatchItems([item({ status: 'cancelled' })], ['item-1'], 'plan-1').isValid).toBe(false)
    expect(validateEvolutionBatchItems([item()], ['item-1'], 'plan-1').isValid).toBe(true)
  })

  it('completion flows from selected item to odontogram blue and live financials', () => {
    const items = [item(), item({ id: 'item-2', tooth_number: 21 })]
    const before = structuredClone(items)
    const evolved = applyEvolutionToItems(items, ['item-1'], 'doc-uuid', '2026-03-01')
    expect(evolved[0]).toMatchObject({
      status: 'completed', completed_by: 'doc-uuid', completed_at: '2026-03-01',
    })
    expect(evolved[1]).toBe(items[1])
    expect(items).toEqual(before)
    expect(resolveToothStates(16, evolved).surfaceColors.O).toBe('hsl(212, 70%, 50%)')
    expect(calculatePlanFinancials(evolved).total_completed).toBe(90)
    expect(calculatePlanFinancials(evolved).progress_percent).toBe(50)
    const teeth: ToothState[] = [{ tooth_number: 16, quadrant: 1, is_temporary: false,
      surfaces: [{ surface: 'O', state: 'pending' }, { surface: 'M', state: 'lesion' }] }]
    const teethBefore = structuredClone(teeth)
    const updated = updateToothStatesFromEvolvedItems(teeth, evolved)
    expect(updated[0].surfaces).toEqual([
      { surface: 'O', state: 'completed', procedure_id: 'proc-1', procedure_name: 'Resina' },
      { surface: 'M', state: 'lesion' },
    ])
    expect(teeth).toEqual(teethBefore)
  })
})
