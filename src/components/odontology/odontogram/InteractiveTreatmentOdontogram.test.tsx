import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { TreatmentPlanItem } from '@/types/treatment'
import Odontogram, { InteractiveTreatmentOdontogram, SextantArchSelector } from './index'

afterEach(cleanup)

const permanent = [
  18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28,
  48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38,
]
const temporary = [55, 54, 53, 52, 51, 61, 62, 63, 64, 65, 85, 84, 83, 82, 81, 71, 72, 73, 74, 75]

function visibleTeeth() {
  return screen.getAllByRole('button', { name: /^\d{2}$/ }).map(button => Number(button.textContent))
}

function selectedTeeth() {
  return screen.getAllByRole('button', { name: /^\d{2}$/ })
    .filter(button => button.classList.contains('bg-blue-600'))
    .map(button => Number(button.textContent))
}

function item(overrides: Partial<TreatmentPlanItem>): TreatmentPlanItem {
  return {
    id: 'item-1', plan_id: 'plan-1', procedure_id: 'proc-1',
    procedure_name: 'Resina', category: 'operatoria', area_type: 'surface',
    tooth_number: 16, surfaces: ['O'], price: 35000,
    discount_percent: 0, discount_amount: 0, final_price: 35000,
    status: 'pending', ...overrides,
  }
}

describe('InteractiveTreatmentOdontogram: S1 composite presentation', () => {
  it('preserves named/default exports and switches all 32 permanent and 20 temporary teeth through controls', () => {
    expect(Odontogram).toBe(InteractiveTreatmentOdontogram)
    expect(SextantArchSelector).toBeTypeOf('function')
    render(<Odontogram className="consumer-class" />)
    expect(screen.getByTestId('interactive-treatment-odontogram')).toHaveClass('consumer-class')
    expect(visibleTeeth()).toEqual([
      ...permanent.slice(0, 16), ...temporary, ...permanent.slice(16),
    ])
    fireEvent.click(screen.getByRole('button', { name: 'Permanente' }))
    expect(visibleTeeth()).toEqual(permanent)
    expect(screen.queryByTestId('quadrant-row-temporary-upper')).toBeNull()
    expect(screen.queryByTestId('quadrant-row-temporary-lower')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Temporal' }))
    expect(visibleTeeth()).toEqual(temporary)
    expect(screen.queryByTestId('quadrant-row-permanent-upper')).toBeNull()
    expect(screen.queryByTestId('quadrant-row-permanent-lower')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Completa (Mixta)' }))
    expect(visibleTeeth()).toHaveLength(52)
  })

  it.each(['permanent', 'temporary'] as const)('honors initial %s dentitionMode', dentitionMode => {
    render(<Odontogram dentitionMode={dentitionMode} />)
    expect(visibleTeeth()).toEqual(dentitionMode === 'permanent' ? permanent : temporary)
  })

  it('propagates exact anatomical surface/tooth payloads and clears uncontrolled selection', () => {
    const onSelectArea = vi.fn()
    render(<Odontogram onSelectArea={onSelectArea} />)
    for (const [toothNumber, surface] of [[16, 'P'], [46, 'CL']] as const) {
      fireEvent.click(screen.getByTestId(`tooth-${toothNumber}-surface-${surface}`))
      expect(onSelectArea).toHaveBeenLastCalledWith({
        areaType: 'surface', toothNumber, surface, surfaces: [surface],
        areaValue: `${toothNumber}-${surface}`, label: `Pieza ${toothNumber} - Cara ${surface}`,
      })
      expect(screen.getByTestId('selected-area-badge')).toHaveTextContent(`Pieza ${toothNumber} - Cara ${surface}`)
      expect(screen.getByTestId(`tooth-${toothNumber}-surface-${surface}`)).toHaveAttribute('data-selected', 'true')
    }
    fireEvent.click(screen.getByRole('button', { name: '46' }))
    expect(onSelectArea).toHaveBeenLastCalledWith({
      areaType: 'tooth', toothNumber: 46, surfaces: ['V', 'M', 'D', 'O', 'L', 'CV', 'CL'],
      areaValue: '46', label: 'Pieza dental 46',
    })
    expect(selectedTeeth()).toEqual([46])
    fireEvent.click(screen.getByRole('button', { name: '✕' }))
    expect(onSelectArea).toHaveBeenLastCalledWith({ areaType: 'general', areaValue: null, label: 'Boca completa' })
    expect(onSelectArea).toHaveBeenCalledTimes(4)
    expect(screen.queryByTestId('selected-area-badge')).toBeNull()
    expect(screen.getByText('Ninguna pieza o área seleccionada')).toBeInTheDocument()
    expect(selectedTeeth()).toEqual([])
  })

  it.each([
    ['AS', 'Arcada Superior (AS)', 'Arcada Superior (Maxilar)', [...permanent.slice(0, 16), ...temporary.slice(0, 10)]],
    ['AI', 'Arcada Inferior (AI)', 'Arcada Inferior (Mandibular)', [...temporary.slice(10), ...permanent.slice(16)]],
  ] as const)('selects arch %s through the real selector and highlights its teeth', (areaValue, name, label, teeth) => {
    const onSelectArea = vi.fn()
    render(<Odontogram onSelectArea={onSelectArea} />)
    fireEvent.click(screen.getByRole('button', { name }))
    expect(onSelectArea).toHaveBeenCalledExactlyOnceWith({ areaType: 'arch', areaValue, label })
    expect(screen.getByTestId('selected-area-badge')).toHaveTextContent(label)
    expect(selectedTeeth()).toEqual(teeth)
  })

  it.each([
    ['S1', 'Sextante 1 (Sup. Post. Derecho)', [18, 17, 16, 15, 14, 55, 54]],
    ['S2', 'Sextante 2 (Sup. Anterior)', [13, 12, 11, 21, 22, 23, 53, 52, 51, 61, 62, 63]],
    ['S3', 'Sextante 3 (Sup. Post. Izquierdo)', [24, 25, 26, 27, 28, 64, 65]],
    ['S4', 'Sextante 4 (Inf. Post. Izquierdo)', [74, 75, 34, 35, 36, 37, 38]],
    ['S5', 'Sextante 5 (Inf. Anterior)', [83, 82, 81, 71, 72, 73, 43, 42, 41, 31, 32, 33]],
    ['S6', 'Sextante 6 (Inf. Post. Derecho)', [85, 84, 48, 47, 46, 45, 44]],
  ] as const)('selects sextant %s with exact callback and composite highlighting', (areaValue, label, teeth) => {
    const onSelectArea = vi.fn()
    render(<Odontogram onSelectArea={onSelectArea} />)
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${areaValue}`) }))
    expect(onSelectArea).toHaveBeenCalledExactlyOnceWith({ areaType: 'sextant', areaValue, label })
    expect(screen.getByTestId('selected-area-badge')).toHaveTextContent(label)
    expect(selectedTeeth()).toEqual(teeth)
  })

  it('keeps controlled selection until the parent updates it, including clear requests', () => {
    const onSelectArea = vi.fn()
    const selectedArea = { areaType: 'tooth' as const, toothNumber: 16, areaValue: '16', label: 'Pieza dental 16' }
    const before = structuredClone(selectedArea)
    const { rerender } = render(<Odontogram selectedArea={selectedArea} onSelectArea={onSelectArea} />)
    fireEvent.click(screen.getByRole('button', { name: 'Arcada Inferior (AI)' }))
    expect(onSelectArea).toHaveBeenLastCalledWith({ areaType: 'arch', areaValue: 'AI', label: 'Arcada Inferior (Mandibular)' })
    expect(screen.getByTestId('selected-area-badge')).toHaveTextContent('Pieza dental 16')
    expect(selectedTeeth()).toEqual([16])
    fireEvent.click(screen.getByRole('button', { name: '✕' }))
    expect(onSelectArea).toHaveBeenLastCalledWith({ areaType: 'general', areaValue: null, label: 'Boca completa' })
    expect(onSelectArea).toHaveBeenCalledTimes(2)
    expect(screen.getByTestId('selected-area-badge')).toHaveTextContent('Pieza dental 16')
    expect(selectedArea).toEqual(before)
    rerender(<Odontogram selectedArea={null} onSelectArea={onSelectArea} />)
    expect(screen.queryByTestId('selected-area-badge')).toBeNull()
    expect(selectedTeeth()).toEqual([])
  })

  it('passes item colors through to real tooth paths and reflects completed props without mutating items', () => {
    const items = [item({}), item({ id: 'item-2', tooth_number: 21, area_type: 'tooth', surfaces: null, status: 'completed' })]
    const before = structuredClone(items)
    const { rerender } = render(<Odontogram items={items} />)
    expect(screen.getByTestId('tooth-16-surface-O')).toHaveAttribute('fill', 'hsl(353, 98%, 41%)')
    expect(screen.getByTestId('tooth-21-surface-V')).toHaveAttribute('fill', 'hsl(212, 70%, 50%)')
    expect(screen.getByTestId('legend-color-pending')).toHaveStyle({ backgroundColor: 'hsl(353, 98%, 41%)' })
    expect(screen.getByTestId('legend-color-completed')).toHaveStyle({ backgroundColor: 'hsl(212, 70%, 50%)' })
    rerender(<Odontogram items={items.map(value => ({ ...value, status: 'completed' }))} />)
    expect(screen.getByTestId('tooth-16-surface-O')).toHaveAttribute('fill', 'hsl(212, 70%, 50%)')
    expect(items).toEqual(before)
  })

  it('suppresses read-only selection mutation while keeping viewing filters usable', () => {
    const onSelectArea = vi.fn()
    const selectedArea = { areaType: 'tooth' as const, toothNumber: 16, areaValue: '16', label: 'Pieza dental 16' }
    const items = [item({})]
    const before = structuredClone({ selectedArea, items })
    render(<Odontogram readOnly selectedArea={selectedArea} items={items} onSelectArea={onSelectArea} />)
    for (const button of screen.getAllByRole('button').filter(button => /^(Arcada |S[1-6]|\d{2}$)/.test(button.textContent || ''))) {
      expect(button).toBeDisabled()
      fireEvent.click(button)
    }
    fireEvent.click(screen.getByTestId('tooth-46-surface-CL'))
    expect(onSelectArea).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: '✕' })).toBeNull()
    expect(screen.getByTestId('selected-area-badge')).toHaveTextContent('Pieza dental 16')
    expect(selectedTeeth()).toEqual([16])
    expect(screen.getByTestId('tooth-16-surface-O')).toHaveAttribute('fill', 'hsl(353, 98%, 41%)')
    fireEvent.click(screen.getByRole('button', { name: 'Temporal' }))
    expect(visibleTeeth()).toEqual(temporary)
    expect(onSelectArea).not.toHaveBeenCalled()
    expect({ selectedArea, items }).toEqual(before)
  })
})
