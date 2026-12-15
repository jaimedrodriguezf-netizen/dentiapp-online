import { describe, expect, it, vi, afterEach } from 'vitest'
import {
  validateEvolutionInput,
  validateEvolutionBatchItems,
  createClinicalEvolutionObject,
  applyEvolutionToItems,
  updateToothStatesFromEvolvedItems,
} from './evolutionLogic'
import { DENTAL_COLORS, type TreatmentPlanItem, type ToothState } from '@/types/treatment'

const params = {
  id: 'evolution', tenantId: 'tenant', planId: 'plan', patientId: 'patient',
  itemIds: ['item'], doctorId: 'doctor', doctorName: ' Dr. Test ', notes: ' Nota ',
}
const item: TreatmentPlanItem = {
  id: 'item', plan_id: 'plan', procedure_id: 'procedure', procedure_name: 'Resina',
  category: 'operatoria', area_type: 'surface', tooth_number: 16, surfaces: ['O', 'D'],
  price: 50, discount_percent: 0, discount_amount: 0, final_price: 50, status: 'pending',
}

afterEach(() => vi.useRealTimers())

describe('evolution domain (S4-S5)', () => {
  it('requires the exact clinical fields and validates dates', () => {
    expect(validateEvolutionInput({})).toEqual({ isValid: false, errors: {
      planId: 'El ID del plan de tratamiento es requerido.',
      patientId: 'El paciente es requerido.',
      itemIds: 'Debe seleccionar al menos una prestación para evolucionar.',
      notes: 'La nota clínica o descripción del procedimiento es obligatoria.',
      doctorId: 'El identificador del odontólogo tratante es requerido.',
      doctorName: 'El nombre del odontólogo tratante es requerido.',
    } })
    expect(validateEvolutionInput({ ...params, date: 'invalid' })).toEqual({
      isValid: false, errors: { date: 'La fecha ingresada no tiene un formato válido.' },
    })
    expect(validateEvolutionInput({ ...params, notes: ' ' }).errors.notes)
      .toBe('La nota clínica o descripción del procedimiento es obligatoria.')
    expect(validateEvolutionInput({ ...params, date: '2026-01-02' })).toEqual({ isValid: true, errors: {} })
  })

  it('creates a normalized independent record with deterministic defaults', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-02T12:00:00Z'))
    const result = createClinicalEvolutionObject({ ...params, materials: ' Composite ', signature: ' ', complications: ' Ninguna ' })
    expect(result).toEqual({
      id: 'evolution', tenant_id: 'tenant', plan_id: 'plan', patient_id: 'patient',
      item_ids: ['item'], date: '2026-01-02', doctor_id: 'doctor', doctor_name: 'Dr. Test',
      notes: 'Nota', materials: 'Composite', signature: null, complications: 'Ninguna',
      created_at: '2026-01-02T12:00:00.000Z',
    })
    expect(result.item_ids).not.toBe(params.itemIds)
    expect(() => createClinicalEvolutionObject({ ...params, planId: '' }))
      .toThrow('Validación de evolución fallida: El ID del plan de tratamiento es requerido.')
    expect(createClinicalEvolutionObject({ ...params, date: '2026-01-01' }).date).toBe('2026-01-01')
  })

  it.each([
    [[], [], 'Debe seleccionar al menos una prestación para evolucionar.'],
    [[], ['missing'], 'La prestación con id missing no fue encontrada en el plan.'],
    [[{ ...item, plan_id: 'other' }], ['item'], 'La prestación con id item pertenece a otro plan de tratamiento.'],
    [[{ ...item, status: 'completed' as const }], ['item'], "La prestación 'Resina' ya fue completada previamente."],
    [[{ ...item, status: 'cancelled' as const }], ['item'], "La prestación 'Resina' se encuentra cancelada."],
  ])('rejects invalid batches without changing items (%#)', (items, ids, error) => {
    const before = structuredClone(items)
    expect(validateEvolutionBatchItems(items, ids, 'plan')).toEqual({ isValid: false, error })
    expect(items).toEqual(before)
  })

  it('completes only selected pending items and preserves financial inputs', () => {
    const items = [item, { ...item, id: 'untouched' }]
    const before = structuredClone(items)
    expect(validateEvolutionBatchItems(items, ['item'], 'plan')).toEqual({ isValid: true })
    const updated = applyEvolutionToItems(items, ['item'], 'doctor', '2026-01-02')
    expect(updated).toEqual([
      { ...item, status: 'completed', completed_at: '2026-01-02', completed_by: 'doctor', updated_at: '2026-01-02' },
      items[1],
    ])
    expect(updated[1]).toBe(items[1])
    expect(items).toEqual(before)
  })

  it('updates worked faces, adds missing faces and preserves unrelated lesions without mutation', () => {
    const teeth: ToothState[] = [{ tooth_number: 16, quadrant: 1, is_temporary: false,
      surfaces: [{ surface: 'O', state: 'pending' }, { surface: 'M', state: 'lesion' }] }]
    const before = structuredClone(teeth)
    expect(updateToothStatesFromEvolvedItems(teeth, [item])).toBe(teeth)
    const updated = updateToothStatesFromEvolvedItems(teeth, [{ ...item, status: 'completed' }])
    expect(updated[0].surfaces).toEqual([
      { surface: 'O', state: 'completed', procedure_id: 'procedure', procedure_name: 'Resina' },
      { surface: 'M', state: 'lesion' },
      { surface: 'D', state: 'completed', procedure_id: 'procedure', procedure_name: 'Resina' },
    ])
    expect(DENTAL_COLORS.completed).toBe('hsl(212, 70%, 50%)')
    expect(teeth).toEqual(before)
    const whole = updateToothStatesFromEvolvedItems(teeth, [{ ...item, surfaces: [], status: 'completed' }])
    expect(whole[0].general_state).toBe('completed')
    expect(whole[0].surfaces.every(surface => surface.state === 'completed')).toBe(true)
  })
})
