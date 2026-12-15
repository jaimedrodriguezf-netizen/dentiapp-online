import { describe, expect, it } from 'vitest'
import { calculatePlanFinancials, type DentalProcedure } from '@/types/treatment'
import {
  canMutateProcedure,
  filterProcedures,
  isGlobalProcedure,
  SEED_PROCEDURE_IDS,
  validateProcedureRules,
} from './catalogHelpers'

// Representative fixtures from the preserved catalog suite; no UI or action imports.
const resin: DentalProcedure = {
  id: 'proc-1', tenant_id: 'tenant-123', code: 'RES-01',
  name: 'Obturación Resina Simple (1 cara)', category: 'operatoria',
  base_price: 35, estimated_duration_min: 30,
  requires_tooth: true, requires_surfaces: true,
  applies_to_sextant: false, applies_to_arch: false,
  description: 'Restauración estética directa con resina 1 cara', is_active: true,
}
const perio: DentalProcedure = {
  ...resin, id: 'proc-14', code: 'PERIO-01', category: 'periodoncia',
  name: 'Raspado y Alisado Radicular por Sextante',
  requires_tooth: false, requires_surfaces: false, applies_to_sextant: true,
}
const prophylaxis: DentalProcedure = {
  ...resin, id: 'proc-7', code: 'PREV-01', category: 'prevencion',
  name: 'Profilaxis Dental y Destartraje',
  requires_tooth: false, requires_surfaces: false, applies_to_arch: true,
}
const inactive: DentalProcedure = { ...prophylaxis, id: 'proc-16', is_active: false }
const procedures = [resin, perio, prophylaxis, inactive]

describe('catalog foundation integration', () => {
  it('filters active entries by default and can include inactive entries', () => {
    expect(filterProcedures(procedures)).toEqual([resin, perio, prophylaxis])
    expect(filterProcedures(procedures, { activeOnly: false })).toEqual(procedures)
  })

  it('combines category and normalized text search across catalog fields', () => {
    for (const search of [' RES-01 ', 'resina', 'estética', 'operatoria']) {
      expect(filterProcedures(procedures, { search, category: 'operatoria' })).toEqual([resin])
    }
    expect(filterProcedures(procedures, { search: 'RES-', category: 'periodoncia' })).toEqual([])
  })

  it('filters each clinical selection flag without changing the catalog', () => {
    const before = structuredClone(procedures)
    expect(filterProcedures(procedures, { requiresTooth: true })).toEqual([resin])
    expect(filterProcedures(procedures, { requiresSurfaces: true })).toEqual([resin])
    expect(filterProcedures(procedures, { appliesToSextant: true })).toEqual([perio])
    expect(filterProcedures(procedures, { appliesToArch: true })).toEqual([prophylaxis])
    expect(filterProcedures(procedures, { requiresTooth: false })).toEqual([perio, prophylaxis])
    expect(procedures).toEqual(before)
  })

  it('returns exact missing tooth and surface errors and accepts their selection', () => {
    const before = structuredClone(resin)
    expect(validateProcedureRules(resin)).toEqual({ isValid: false, errors: [
      'La prestación requiere seleccionar una pieza dental (FDI).',
      'La prestación requiere seleccionar al menos una cara anatómica (V, M, D, O, P o L).',
    ] })
    expect(validateProcedureRules(resin, { toothNumber: 16, surfaces: [] })).toEqual({
      isValid: false,
      errors: ['La prestación requiere seleccionar al menos una cara anatómica (V, M, D, O, P o L).'],
    })
    expect(validateProcedureRules(resin, { toothNumber: 16, surfaces: ['O', 'M'] }))
      .toEqual({ isValid: true, errors: [] })
    expect(resin).toEqual(before)
  })

  it('requires sextant or arch only for procedures declaring those rules', () => {
    expect(validateProcedureRules(perio)).toEqual({ isValid: false,
      errors: ['La prestación requiere indicar el sextante correspondiente (S1 a S6).'] })
    expect(validateProcedureRules(perio, { sextant: 'S1' })).toEqual({ isValid: true, errors: [] })
    expect(validateProcedureRules(prophylaxis)).toEqual({ isValid: false,
      errors: ['La prestación requiere indicar la arcada anatómica (Superior o Inferior).'] })
    expect(validateProcedureRules(prophylaxis, { arch: 'AS' })).toEqual({ isValid: true, errors: [] })
    expect(validateProcedureRules({ ...resin, requires_tooth: false, requires_surfaces: false }))
      .toEqual({ isValid: true, errors: [] })
  })

  it('marks global templates as non-mutable while retaining tenant procedures', () => {
    const global: DentalProcedure = { ...resin, tenant_id: null }
    expect(isGlobalProcedure(global)).toBe(true)
    expect(canMutateProcedure(global)).toBe(false)
    expect(isGlobalProcedure({})).toBe(true)
    expect(canMutateProcedure({})).toBe(false)
    expect(isGlobalProcedure(resin)).toBe(false)
    expect(canMutateProcedure(resin)).toBe(true)
  })

  it('exports the 16 deterministic seed identifiers in their preserved order', () => {
    const keys = ['RES_01', 'RES_02', 'RES_03', 'ENDO_01', 'ENDO_02', 'ENDO_03',
      'PREV_01', 'PREV_02', 'PREV_03', 'CIR_01', 'CIR_02', 'PROT_01', 'PROT_02',
      'PERIO_01', 'DIAG_01', 'ORTO_01']
    expect(SEED_PROCEDURE_IDS).toEqual(Object.fromEntries(keys.map((key, index) =>
      [key, `d0000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`])))
  })

  it('preserves the existing financial helper public result for an empty plan', () => {
    expect(calculatePlanFinancials([], 10)).toEqual({
      subtotal: 0, total_discount: 0, total: 0, total_completed: 0,
      total_paid: 10, balance: 0, progress_percent: 0,
    })
  })
})
