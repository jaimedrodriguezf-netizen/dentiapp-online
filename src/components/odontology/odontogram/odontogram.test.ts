import { describe, it, expect, vi } from 'vitest'
import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import {
  TreatmentPlanItem,
  DENTAL_COLORS,
  getInternalSurface,
} from '@/types/treatment'
import {
  PERMANENT_QUADRANTS,
  TEMPORARY_QUADRANTS,
  ALL_PERMANENT_TEETH,
  ALL_TEMPORARY_TEETH,
  ALL_FDI_TEETH,
  SEXTANT_MAP,
  ARCH_MAP,
  getQuadrant,
  isUpperArch,
  isTemporaryTooth,
  isPatientRightSide,
  getSextantForTooth,
  getArchForTooth,
  getSurfacesForTooth,
} from './constants'
import {
  isToothInSelectedArea,
  isSurfaceSelected,
  resolveToothStates,
} from './logic'
import { TreatmentToothSVG } from './TreatmentToothSVG'
import { InteractiveTreatmentOdontogram } from './InteractiveTreatmentOdontogram'

describe('Odontograma FDI: Constantes y Topología Anatómica', () => {
  it('soporta la dentición permanente completa (32 piezas: 11 a 48 en notación FDI)', () => {
    expect(ALL_PERMANENT_TEETH).toHaveLength(32)

    // Q1: 18..11
    expect(PERMANENT_QUADRANTS[1]).toEqual([18, 17, 16, 15, 14, 13, 12, 11])
    // Q2: 21..28
    expect(PERMANENT_QUADRANTS[2]).toEqual([21, 22, 23, 24, 25, 26, 27, 28])
    // Q3: 31..38
    expect(PERMANENT_QUADRANTS[3]).toEqual([31, 32, 33, 34, 35, 36, 37, 38])
    // Q4: 48..41
    expect(PERMANENT_QUADRANTS[4]).toEqual([48, 47, 46, 45, 44, 43, 42, 41])

    ALL_PERMANENT_TEETH.forEach((tooth) => {
      expect(isTemporaryTooth(tooth)).toBe(false)
      const q = getQuadrant(tooth)
      expect([1, 2, 3, 4]).toContain(q)
    })
  })

  it('soporta la dentición temporal completa (20 piezas: 51 a 85 en notación FDI)', () => {
    expect(ALL_TEMPORARY_TEETH).toHaveLength(20)

    // Q5: 55..51
    expect(TEMPORARY_QUADRANTS[5]).toEqual([55, 54, 53, 52, 51])
    // Q6: 61..65
    expect(TEMPORARY_QUADRANTS[6]).toEqual([61, 62, 63, 64, 65])
    // Q7: 71..75
    expect(TEMPORARY_QUADRANTS[7]).toEqual([71, 72, 73, 74, 75])
    // Q8: 85..81
    expect(TEMPORARY_QUADRANTS[8]).toEqual([85, 84, 83, 82, 81])

    ALL_TEMPORARY_TEETH.forEach((tooth) => {
      expect(isTemporaryTooth(tooth)).toBe(true)
      const q = getQuadrant(tooth)
      expect([5, 6, 7, 8]).toContain(q)
    })

    expect(ALL_FDI_TEETH).toHaveLength(52)
  })

  it('distingue correctamente arcada superior (AS) e inferior (AI)', () => {
    // Superiores: Q1, Q2, Q5, Q6
    expect(isUpperArch(16)).toBe(true)
    expect(isUpperArch(21)).toBe(true)
    expect(isUpperArch(55)).toBe(true)
    expect(isUpperArch(63)).toBe(true)
    expect(getArchForTooth(16)).toBe('AS')
    expect(getArchForTooth(55)).toBe('AS')

    // Inferiores: Q3, Q4, Q7, Q8
    expect(isUpperArch(46)).toBe(false)
    expect(isUpperArch(31)).toBe(false)
    expect(isUpperArch(85)).toBe(false)
    expect(isUpperArch(72)).toBe(false)
    expect(getArchForTooth(46)).toBe('AI')
    expect(getArchForTooth(85)).toBe('AI')
  })

  it('distingue lado derecho e izquierdo del paciente', () => {
    // Cuadrantes 1, 4, 5, 8 están en el lado derecho del paciente (vista frontal izquierda)
    expect(isPatientRightSide(16)).toBe(true)
    expect(isPatientRightSide(46)).toBe(true)
    expect(isPatientRightSide(55)).toBe(true)
    expect(isPatientRightSide(84)).toBe(true)

    // Cuadrantes 2, 3, 6, 7 están en el lado izquierdo del paciente (vista frontal derecha)
    expect(isPatientRightSide(26)).toBe(false)
    expect(isPatientRightSide(36)).toBe(false)
    expect(isPatientRightSide(65)).toBe(false)
    expect(isPatientRightSide(74)).toBe(false)
  })

  it('asigna topología de caras anatómicas usando getInternalSurface() (Palatina en superior, Lingual en inferior)', () => {
    // Verificación de la función getInternalSurface
    expect(getInternalSurface(1)).toBe('P')
    expect(getInternalSurface(2)).toBe('P')
    expect(getInternalSurface(5)).toBe('P')
    expect(getInternalSurface(6)).toBe('P')

    expect(getInternalSurface(3)).toBe('L')
    expect(getInternalSurface(4)).toBe('L')
    expect(getInternalSurface(7)).toBe('L')
    expect(getInternalSurface(8)).toBe('L')

    // Cervicales
    expect(getInternalSurface(1, true)).toBe('CP')
    expect(getInternalSurface(2, true)).toBe('CP')
    expect(getInternalSurface(3, true)).toBe('CL')
    expect(getInternalSurface(4, true)).toBe('CL')

    // En piezas superiores (ej. 16 y 21)
    const upperSurfaces16 = getSurfacesForTooth(16)
    expect(upperSurfaces16).toContain('V')
    expect(upperSurfaces16).toContain('M')
    expect(upperSurfaces16).toContain('D')
    expect(upperSurfaces16).toContain('O')
    expect(upperSurfaces16).toContain('P')
    expect(upperSurfaces16).not.toContain('L')
    expect(upperSurfaces16).toContain('CV')
    expect(upperSurfaces16).toContain('CP')
    expect(upperSurfaces16).not.toContain('CL')

    // En piezas inferiores (ej. 46 y 31)
    const lowerSurfaces46 = getSurfacesForTooth(46)
    expect(lowerSurfaces46).toContain('V')
    expect(lowerSurfaces46).toContain('M')
    expect(lowerSurfaces46).toContain('D')
    expect(lowerSurfaces46).toContain('O')
    expect(lowerSurfaces46).toContain('L')
    expect(lowerSurfaces46).not.toContain('P')
    expect(lowerSurfaces46).toContain('CV')
    expect(lowerSurfaces46).toContain('CL')
    expect(lowerSurfaces46).not.toContain('CP')
  })

  it('mapea correctamente los 6 sextantes (S1 a S6) y las 2 arcadas (AS, AI)', () => {
    // S1: 18..14, 55, 54
    expect(SEXTANT_MAP.S1).toEqual([18, 17, 16, 15, 14, 55, 54])
    expect(getSextantForTooth(16)).toBe('S1')
    expect(getSextantForTooth(55)).toBe('S1')

    // S2: 13..23, 53..63
    expect(getSextantForTooth(11)).toBe('S2')
    expect(getSextantForTooth(21)).toBe('S2')
    expect(getSextantForTooth(51)).toBe('S2')

    // S3: 24..28, 64, 65
    expect(getSextantForTooth(26)).toBe('S3')
    expect(getSextantForTooth(65)).toBe('S3')

    // S4: 34..38, 74, 75
    expect(getSextantForTooth(36)).toBe('S4')
    expect(getSextantForTooth(74)).toBe('S4')

    // S5: 43..33, 83..73
    expect(getSextantForTooth(41)).toBe('S5')
    expect(getSextantForTooth(31)).toBe('S5')
    expect(getSextantForTooth(81)).toBe('S5')

    // S6: 48..44, 85, 84
    expect(getSextantForTooth(46)).toBe('S6')
    expect(getSextantForTooth(85)).toBe('S6')

    // Arcadas
    expect(ARCH_MAP.AS).toContain(16)
    expect(ARCH_MAP.AS).toContain(24)
    expect(ARCH_MAP.AS).toContain(55)
    expect(ARCH_MAP.AI).toContain(46)
    expect(ARCH_MAP.AI).toContain(36)
    expect(ARCH_MAP.AI).toContain(85)
  })
})

describe('Odontograma FDI: Lógica de Selección y Resolución de Colores', () => {
  it('evalúa pertenencia de un diente en selecciones por diente, sextante y arcada', () => {
    // Selección por diente
    expect(isToothInSelectedArea(16, { areaType: 'tooth', toothNumber: 16 })).toBe(true)
    expect(isToothInSelectedArea(17, { areaType: 'tooth', toothNumber: 16 })).toBe(false)

    // Selección por cara
    expect(isToothInSelectedArea(16, { areaType: 'surface', toothNumber: 16, surface: 'O' })).toBe(true)
    expect(isToothInSelectedArea(26, { areaType: 'surface', toothNumber: 16, surface: 'O' })).toBe(false)

    // Selección por sextante
    expect(isToothInSelectedArea(16, { areaType: 'sextant', areaValue: 'S1' })).toBe(true)
    expect(isToothInSelectedArea(26, { areaType: 'sextant', areaValue: 'S1' })).toBe(false)
    expect(isToothInSelectedArea(26, { areaType: 'sextant', areaValue: 'S3' })).toBe(true)

    // Selección por arcada
    expect(isToothInSelectedArea(16, { areaType: 'arch', areaValue: 'AS' })).toBe(true)
    expect(isToothInSelectedArea(46, { areaType: 'arch', areaValue: 'AS' })).toBe(false)
    expect(isToothInSelectedArea(46, { areaType: 'arch', areaValue: 'AI' })).toBe(true)
  })

  it('evalúa selección de caras específicas', () => {
    const area = { areaType: 'surface' as const, toothNumber: 16, surface: 'O' as const }
    expect(isSurfaceSelected(16, 'O', area)).toBe(true)
    expect(isSurfaceSelected(16, 'V', area)).toBe(false)
    expect(isSurfaceSelected(26, 'O', area)).toBe(false)
  })

  it('resuelve colores usando DENTAL_COLORS: pending (rojo hsl(353, 98%, 41%)), completed (azul hsl(212, 70%, 50%))', () => {
    const items: TreatmentPlanItem[] = [
      {
        id: 'item-1',
        plan_id: 'plan-1',
        procedure_id: 'proc-caries',
        procedure_name: 'Resina 1 superficie Oclusal',
        category: 'operatoria',
        tooth_number: 16,
        surfaces: ['O'],
        area_type: 'surface',
        price: 35000,
        discount_percent: 0,
        discount_amount: 0,
        final_price: 35000,
        status: 'pending',
      },
      {
        id: 'item-2',
        plan_id: 'plan-1',
        procedure_id: 'proc-endo',
        procedure_name: 'Endodoncia Unirradicular',
        category: 'endodoncia',
        tooth_number: 21,
        area_type: 'tooth',
        price: 120000,
        discount_percent: 0,
        discount_amount: 0,
        final_price: 120000,
        status: 'completed',
      },
    ]

    // Diente 16: cara Oclusal debe estar en rojo (pending), otras caras en neutral
    const states16 = resolveToothStates(16, items)
    expect(states16.surfaceColors.O).toBe(DENTAL_COLORS.pending)
    expect(states16.surfaceColors.O).toBe('hsl(353, 98%, 41%)')
    expect(states16.surfaceColors.V).toBe(DENTAL_COLORS.neutral)
    expect(states16.surfaceColors.M).toBe(DENTAL_COLORS.neutral)
    expect(states16.hasPending).toBe(true)
    expect(states16.hasCompleted).toBe(false)

    // Diente 21: procedimiento a nivel diente completo completado -> azul
    const states21 = resolveToothStates(21, items)
    expect(states21.surfaceColors.V).toBe(DENTAL_COLORS.completed)
    expect(states21.surfaceColors.V).toBe('hsl(212, 70%, 50%)')
    expect(states21.surfaceColors.O).toBe(DENTAL_COLORS.completed)
    expect(states21.hasCompleted).toBe(true)

    // Diente 46 sin tratamientos -> neutral
    const states46 = resolveToothStates(46, items)
    expect(states46.surfaceColors.O).toBe(DENTAL_COLORS.neutral)
    expect(states46.hasPending).toBe(false)
    expect(states46.hasCompleted).toBe(false)
  })

  it('propaga color de tratamientos a nivel de sextante o arcada', () => {
    const sextantItem: TreatmentPlanItem = {
      id: 'item-destartraje',
      plan_id: 'plan-1',
      procedure_id: 'proc-destartraje',
      procedure_name: 'Destartraje por Sextante',
      category: 'periodoncia',
      area_type: 'sextant',
      area_value: 'S1',
      price: 25000,
      discount_percent: 0,
      discount_amount: 0,
      final_price: 25000,
      status: 'pending',
    }

    // Pieza 16 pertenece a S1 -> debe teñirse de rojo (pending)
    const states16 = resolveToothStates(16, [sextantItem])
    expect(states16.surfaceColors.V).toBe(DENTAL_COLORS.pending)
    expect(states16.hasPending).toBe(true)

    // Pieza 26 pertenece a S3 -> no debe ser afectada
    const states26 = resolveToothStates(26, [sextantItem])
    expect(states26.surfaceColors.V).toBe(DENTAL_COLORS.neutral)
    expect(states26.hasPending).toBe(false)
  })
})

describe('TreatmentToothSVG: Renderizado y eventos de cara', () => {
  it('renderiza las 5 caras y cuellos cervicales para una pieza superior (16)', () => {
    const onSelectArea = vi.fn()
    render(
      React.createElement(TreatmentToothSVG, {
        toothNumber: 16,
        onSelectArea,
      })
    )

    // Verificar caras en el DOM
    expect(screen.getByTestId('tooth-16-surface-V')).toBeInTheDocument()
    expect(screen.getByTestId('tooth-16-surface-M')).toBeInTheDocument()
    expect(screen.getByTestId('tooth-16-surface-D')).toBeInTheDocument()
    expect(screen.getByTestId('tooth-16-surface-O')).toBeInTheDocument()
    expect(screen.getByTestId('tooth-16-surface-P')).toBeInTheDocument() // Palatina
    expect(screen.getByTestId('tooth-16-surface-CV')).toBeInTheDocument()
    expect(screen.getByTestId('tooth-16-surface-CP')).toBeInTheDocument()

    // Clic en cara Oclusal
    fireEvent.click(screen.getByTestId('tooth-16-surface-O'))
    expect(onSelectArea).toHaveBeenCalledWith(
      expect.objectContaining({
        areaType: 'surface',
        toothNumber: 16,
        surface: 'O',
      })
    )

    // Clic en número de diente para seleccionar pieza completa
    fireEvent.click(screen.getByTestId('tooth-16-number'))
    expect(onSelectArea).toHaveBeenCalledWith(
      expect.objectContaining({
        areaType: 'tooth',
        toothNumber: 16,
      })
    )
  })

  it('renderiza cara Lingual (L) y cuello CL en pieza inferior (46)', () => {
    render(React.createElement(TreatmentToothSVG, { toothNumber: 46 }))

    expect(screen.getByTestId('tooth-46-surface-L')).toBeInTheDocument()
    expect(screen.getByTestId('tooth-46-surface-CL')).toBeInTheDocument()
    expect(screen.queryByTestId('tooth-46-surface-P')).toBeNull()
    expect(screen.queryByTestId('tooth-46-surface-CP')).toBeNull()
  })

  it('aplica el color rojo de pending y azul de completed en los paths SVG correspondientes', () => {
    const items: TreatmentPlanItem[] = [
      {
        id: 'it-1',
        plan_id: 'p1',
        procedure_id: 'pr-caries',
        procedure_name: 'Caries Oclusal',
        category: 'operatoria',
        tooth_number: 16,
        surfaces: ['O'],
        area_type: 'surface',
        price: 30000,
        discount_percent: 0,
        discount_amount: 0,
        final_price: 30000,
        status: 'pending',
      },
      {
        id: 'it-2',
        plan_id: 'p1',
        procedure_id: 'pr-resina',
        procedure_name: 'Resina Vestibular',
        category: 'operatoria',
        tooth_number: 16,
        surfaces: ['V'],
        area_type: 'surface',
        price: 30000,
        discount_percent: 0,
        discount_amount: 0,
        final_price: 30000,
        status: 'completed',
      },
    ]

    render(React.createElement(TreatmentToothSVG, { toothNumber: 16, items }))

    const surfaceO = screen.getByTestId('tooth-16-surface-O')
    const surfaceV = screen.getByTestId('tooth-16-surface-V')
    const surfaceM = screen.getByTestId('tooth-16-surface-M')

    expect(surfaceO).toHaveAttribute('fill', DENTAL_COLORS.pending)
    expect(surfaceV).toHaveAttribute('fill', DENTAL_COLORS.completed)
    expect(surfaceM).toHaveAttribute('fill', DENTAL_COLORS.neutral)
  })
})

describe('InteractiveTreatmentOdontogram: Integración de Componente', () => {
  it('renderiza arcadas superiores e inferiores y la leyenda de colores', () => {
    render(React.createElement(InteractiveTreatmentOdontogram))

    expect(screen.getByTestId('interactive-treatment-odontogram')).toBeInTheDocument()
    expect(screen.getByTestId('legend-color-pending')).toBeInTheDocument()
    expect(screen.getByTestId('legend-color-completed')).toBeInTheDocument()
    expect(screen.getByTestId('legend-color-neutral')).toBeInTheDocument()

    // Filas de cuadrantes
    expect(screen.getByTestId('quadrant-row-permanent-upper')).toBeInTheDocument()
    expect(screen.getByTestId('quadrant-row-temporary-upper')).toBeInTheDocument()
    expect(screen.getByTestId('quadrant-row-temporary-lower')).toBeInTheDocument()
    expect(screen.getByTestId('quadrant-row-permanent-lower')).toBeInTheDocument()
  })

  it('permite seleccionar por Arcada (AS y AI)', () => {
    const onSelectArea = vi.fn()
    render(React.createElement(InteractiveTreatmentOdontogram, { onSelectArea }))

    // Click en Arcada Superior
    fireEvent.click(screen.getByTestId('select-arch-AS'))
    expect(onSelectArea).toHaveBeenCalledWith(
      expect.objectContaining({
        areaType: 'arch',
        areaValue: 'AS',
      })
    )

    // Click en Arcada Inferior
    fireEvent.click(screen.getByTestId('select-arch-AI'))
    expect(onSelectArea).toHaveBeenCalledWith(
      expect.objectContaining({
        areaType: 'arch',
        areaValue: 'AI',
      })
    )
  })

  it('permite seleccionar por Sextante (S1 a S6)', () => {
    const onSelectArea = vi.fn()
    render(React.createElement(InteractiveTreatmentOdontogram, { onSelectArea }))

    const sextants = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6'] as const
    for (const s of sextants) {
      fireEvent.click(screen.getByTestId(`select-sextant-${s}`))
      expect(onSelectArea).toHaveBeenCalledWith(
        expect.objectContaining({
          areaType: 'sextant',
          areaValue: s,
        })
      )
    }
  })

  it('permite alternar el filtro de dentición entre completa, permanente y temporal', () => {
    render(React.createElement(InteractiveTreatmentOdontogram))

    // Inicialmente modo 'all' muestra ambas
    expect(screen.getByTestId('quadrant-row-permanent-upper')).toBeInTheDocument()
    expect(screen.getByTestId('quadrant-row-temporary-upper')).toBeInTheDocument()

    // Cambiar a permanente
    fireEvent.click(screen.getByTestId('dentition-permanent'))
    expect(screen.getByTestId('quadrant-row-permanent-upper')).toBeInTheDocument()
    expect(screen.queryByTestId('quadrant-row-temporary-upper')).toBeNull()

    // Cambiar a temporal
    fireEvent.click(screen.getByTestId('dentition-temporary'))
    expect(screen.queryByTestId('quadrant-row-permanent-upper')).toBeNull()
    expect(screen.getByTestId('quadrant-row-temporary-upper')).toBeInTheDocument()
  })

  it('muestra el badge con el área seleccionada y permite limpiarla', () => {
    const onSelectArea = vi.fn()
    render(
      React.createElement(InteractiveTreatmentOdontogram, {
        onSelectArea,
        selectedArea: {
          areaType: 'tooth',
          toothNumber: 16,
          areaValue: '16',
          label: 'Pieza dental 16',
        },
      })
    )

    expect(screen.getByTestId('selected-area-badge')).toHaveTextContent('Pieza dental 16')

    // Click en botón para limpiar selección
    fireEvent.click(screen.getByTestId('clear-selection-btn'))
    expect(onSelectArea).toHaveBeenCalledWith(
      expect.objectContaining({
        areaType: 'general',
      })
    )
  })
})
