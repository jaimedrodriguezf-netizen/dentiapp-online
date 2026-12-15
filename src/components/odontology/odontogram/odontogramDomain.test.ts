import { describe, expect, it } from 'vitest'
import {
  DENTAL_COLORS, getInternalSurface,
  type QuadrantNumber, type TreatmentPlanItem, type ToothSurface,
} from '@/types/treatment'
import {
  ALL_PERMANENT_TEETH, ALL_TEMPORARY_TEETH, ALL_FDI_TEETH,
  PERMANENT_QUADRANTS, TEMPORARY_QUADRANTS, SEXTANT_MAP, ARCH_MAP,
  getQuadrant, getSurfacesForTooth, getSextantForTooth, getArchForTooth,
  isTemporaryTooth, isUpperArch, isPatientRightSide,
} from './constants'
import { isToothInSelectedArea, isSurfaceSelected, resolveToothStates } from './logic'
import type { SelectedAreaPayload } from './types'

function item(overrides: Partial<TreatmentPlanItem> = {}): TreatmentPlanItem {
  return {
    id: 'item-1', plan_id: 'plan-1', procedure_id: 'proc-1',
    procedure_name: 'Resina', category: 'operatoria',
    area_type: 'surface', tooth_number: 16, surfaces: ['O'],
    price: 35000, discount_percent: 0, discount_amount: 0,
    final_price: 35000, status: 'pending', ...overrides,
  }
}

function colors(painted: Partial<Record<ToothSurface, string>> = {}) {
  return {
    V: DENTAL_COLORS.neutral, M: DENTAL_COLORS.neutral, D: DENTAL_COLORS.neutral,
    O: DENTAL_COLORS.neutral, P: DENTAL_COLORS.neutral, L: DENTAL_COLORS.neutral,
    CV: DENTAL_COLORS.neutral, CP: DENTAL_COLORS.neutral, CL: DENTAL_COLORS.neutral,
    ...painted,
  }
}

function state(surfaceColors = colors(), pending = false, completed = false, count = 0) {
  return {
    surfaceColors, generalState: pending ? 'pending' : completed ? 'completed' : undefined,
    hasPending: pending, hasCompleted: completed, hasLesion: false, itemsCount: count,
  }
}

describe('S1: FDI and anatomical topology', () => {
  it('exposes all 32 permanent and 20 temporary teeth in anatomical order', () => {
    expect(PERMANENT_QUADRANTS).toEqual({
      1: [18, 17, 16, 15, 14, 13, 12, 11], 2: [21, 22, 23, 24, 25, 26, 27, 28],
      3: [31, 32, 33, 34, 35, 36, 37, 38], 4: [48, 47, 46, 45, 44, 43, 42, 41],
    })
    expect(TEMPORARY_QUADRANTS).toEqual({
      5: [55, 54, 53, 52, 51], 6: [61, 62, 63, 64, 65],
      7: [71, 72, 73, 74, 75], 8: [85, 84, 83, 82, 81],
    })
    expect(ALL_PERMANENT_TEETH).toEqual(Object.values(PERMANENT_QUADRANTS).flat())
    expect(ALL_TEMPORARY_TEETH).toEqual(Object.values(TEMPORARY_QUADRANTS).flat())
    expect(ALL_PERMANENT_TEETH).toHaveLength(32)
    expect(ALL_TEMPORARY_TEETH).toHaveLength(20)
    expect(ALL_FDI_TEETH).toEqual([...ALL_PERMANENT_TEETH, ...ALL_TEMPORARY_TEETH])
    expect(new Set(ALL_FDI_TEETH).size).toBe(52)
  })

  it('uses Palatina/Lingual and cervical faces in all eight quadrants', () => {
    for (const tooth of ALL_FDI_TEETH) {
      const q = Math.floor(tooth / 10) as QuadrantNumber
      const upper = [1, 2, 5, 6].includes(q)
      expect(getQuadrant(tooth)).toBe(q)
      expect(isTemporaryTooth(tooth)).toBe(q >= 5)
      expect(isUpperArch(tooth)).toBe(upper)
      expect(isPatientRightSide(tooth)).toBe([1, 4, 5, 8].includes(q))
      expect(getArchForTooth(tooth)).toBe(upper ? 'AS' : 'AI')
      expect(getSurfacesForTooth(tooth)).toEqual([
        'V', 'M', 'D', 'O', upper ? 'P' : 'L', 'CV', upper ? 'CP' : 'CL',
      ])
    }
  })

  it('preserves the existing shared internal-surface helper contract', () => {
    for (const q of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const upper = [1, 2, 5, 6].includes(q)
      expect(getInternalSurface(q)).toBe(upper ? 'P' : 'L')
      expect(getInternalSurface(q, true)).toBe(upper ? 'CP' : 'CL')
    }
  })

  it('partitions all FDI teeth into six sextants and two arches', () => {
    expect(SEXTANT_MAP).toEqual({
      S1: [18, 17, 16, 15, 14, 55, 54],
      S2: [13, 12, 11, 21, 22, 23, 53, 52, 51, 61, 62, 63],
      S3: [24, 25, 26, 27, 28, 64, 65], S4: [34, 35, 36, 37, 38, 74, 75],
      S5: [43, 42, 41, 31, 32, 33, 83, 82, 81, 71, 72, 73],
      S6: [48, 47, 46, 45, 44, 85, 84],
    })
    expect(Object.values(SEXTANT_MAP).flat().sort()).toEqual([...ALL_FDI_TEETH].sort())
    expect(ARCH_MAP.AS).toEqual([...PERMANENT_QUADRANTS[1], ...PERMANENT_QUADRANTS[2], ...TEMPORARY_QUADRANTS[5], ...TEMPORARY_QUADRANTS[6]])
    expect(ARCH_MAP.AI).toEqual([...PERMANENT_QUADRANTS[3], ...PERMANENT_QUADRANTS[4], ...TEMPORARY_QUADRANTS[7], ...TEMPORARY_QUADRANTS[8]])
    for (const [sextant, teeth] of Object.entries(SEXTANT_MAP)) {
      for (const tooth of teeth) expect(getSextantForTooth(tooth)).toBe(sextant)
    }
  })
})

describe('S1: tooth, surface, sextant and arch selection', () => {
  it('selects exactly the teeth and faces in each requested area', () => {
    const areas: SelectedAreaPayload[] = [
      { areaType: 'tooth', toothNumber: 16 },
      { areaType: 'surface', toothNumber: 16, surface: 'O', surfaces: ['V', 'CV'] },
      ...Object.keys(SEXTANT_MAP).map(areaValue => ({ areaType: 'sextant' as const, areaValue })),
      ...Object.keys(ARCH_MAP).map(areaValue => ({ areaType: 'arch' as const, areaValue })),
    ]
    for (const area of areas) {
      for (const tooth of ALL_FDI_TEETH) {
        const included = area.areaType === 'sextant'
          ? getSextantForTooth(tooth) === area.areaValue
          : area.areaType === 'arch' ? getArchForTooth(tooth) === area.areaValue : tooth === 16
        expect(isToothInSelectedArea(tooth, area)).toBe(included)
        for (const surface of getSurfacesForTooth(tooth)) {
          expect(isSurfaceSelected(tooth, surface, area)).toBe(
            included && (area.areaType !== 'surface' || ['O', 'V', 'CV'].includes(surface))
          )
        }
      }
    }
    expect(isToothInSelectedArea(16)).toBe(false)
    expect(isSurfaceSelected(16, 'O', null)).toBe(false)
  })
})

describe('S1/S5: item-derived colors', () => {
  it('derives exact red/blue states and recomputes completion without mutating items', () => {
    expect(DENTAL_COLORS.pending).toBe('hsl(353, 98%, 41%)')
    expect(DENTAL_COLORS.lesion).toBe(DENTAL_COLORS.pending)
    expect(DENTAL_COLORS.completed).toBe('hsl(212, 70%, 50%)')
    const pending = [item()]
    const before = structuredClone(pending)
    expect(resolveToothStates(16, pending)).toEqual(state(colors({ O: DENTAL_COLORS.pending }), true, false, 1))
    expect(resolveToothStates(16, [item({ status: 'completed' })])).toEqual(state(colors({ O: DENTAL_COLORS.completed }), false, true, 1))
    expect(resolveToothStates(46, pending)).toEqual(state())
    expect(resolveToothStates(16)).toEqual(state())
    expect(pending).toEqual(before)
  })

  it('propagates whole-tooth, sextant and arch colors only to matching anatomy', () => {
    const areas: Partial<TreatmentPlanItem>[] = [
      { area_type: 'tooth', tooth_number: 21 },
      { area_type: 'sextant', area_value: 'S1' },
      { area_type: 'arch', area_value: 'AI' },
    ]
    for (const area of areas) {
      for (const tooth of ALL_FDI_TEETH) {
        const included = area.area_type === 'tooth' ? tooth === 21
          : area.area_type === 'sextant' ? getSextantForTooth(tooth) === 'S1' : getArchForTooth(tooth) === 'AI'
        const painted = Object.fromEntries(getSurfacesForTooth(tooth).map(s => [s, DENTAL_COLORS.completed]))
        expect(resolveToothStates(tooth, [item({ ...area, status: 'completed' })])).toEqual(
          included ? state(colors(painted), false, true, 1) : state()
        )
      }
    }
  })
})
