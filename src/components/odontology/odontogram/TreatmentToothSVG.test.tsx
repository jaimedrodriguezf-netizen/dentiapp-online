import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { DENTAL_COLORS, type TreatmentPlanItem } from '@/types/treatment'
import { TreatmentToothSVG } from './TreatmentToothSVG'

afterEach(cleanup)

function item(overrides: Partial<TreatmentPlanItem>): TreatmentPlanItem {
  return {
    id: 'item-1', plan_id: 'plan-1', procedure_id: 'proc-1',
    procedure_name: 'Resina', category: 'operatoria', area_type: 'surface',
    tooth_number: 16, surfaces: ['O'], price: 35000,
    discount_percent: 0, discount_amount: 0, final_price: 35000,
    status: 'pending', ...overrides,
  }
}

describe('TreatmentToothSVG: S1 anatomical rendering and interaction', () => {
  it.each([
    { tooth: 16, faces: ['CV', 'V', 'D', 'O', 'M', 'P', 'CP'], absent: ['L', 'CL'] },
    { tooth: 46, faces: ['CL', 'L', 'D', 'O', 'M', 'V', 'CV'], absent: ['P', 'CP'] },
  ])('renders anatomical paths and cervical bands for FDI $tooth', ({ tooth, faces, absent }) => {
    render(<TreatmentToothSVG toothNumber={tooth} />)
    const svg = screen.getByTestId(`tooth-svg-${tooth}`)
    const paths = Array.from(svg.querySelectorAll('path'))
    expect(paths.map(path => path.getAttribute('data-surface'))).toEqual(faces)
    expect(paths.map(path => path.getAttribute('d'))).toEqual([
      'M 26 12 L 74 12 L 70 20 L 30 20 Z',
      'M 24 23 L 76 23 L 64 42 L 36 42 Z',
      'M 24 23 L 36 42 L 36 68 L 24 87 Z',
      'M 36 42 L 64 42 L 64 68 L 36 68 Z',
      'M 76 23 L 64 42 L 64 68 L 76 87 Z',
      'M 36 68 L 64 68 L 76 87 L 24 87 Z',
      'M 30 90 L 70 90 L 74 98 L 26 98 Z',
    ])
    for (const path of paths) {
      expect(path).toHaveAttribute('fill', DENTAL_COLORS.neutral)
      expect(path).toHaveAttribute('data-selected', 'false')
      expect(path.querySelector('title')).toHaveTextContent(`Pieza ${tooth}`)
    }
    for (const face of absent) {
      expect(screen.queryByTestId(`tooth-${tooth}-surface-${face}`)).toBeNull()
    }
    for (const face of [faces[0], faces[6]]) {
      expect(screen.getByTestId(`tooth-${tooth}-surface-${face}`)).toHaveAttribute('stroke-dasharray', '2,2')
    }
  })

  it('renders exact pending red and completed blue, including cervicals, from item props', () => {
    const items = [item({ surfaces: ['O', 'CV'] }), item({ id: 'item-2', surfaces: ['V', 'CP'], status: 'completed' })]
    const before = structuredClone(items)
    const { rerender } = render(<TreatmentToothSVG toothNumber={16} items={items} />)
    for (const face of ['O', 'CV']) {
      expect(screen.getByTestId(`tooth-16-surface-${face}`)).toHaveAttribute('fill', 'hsl(353, 98%, 41%)')
    }
    for (const face of ['V', 'CP']) {
      expect(screen.getByTestId(`tooth-16-surface-${face}`)).toHaveAttribute('fill', 'hsl(212, 70%, 50%)')
    }
    expect(screen.getByTestId('tooth-16-surface-M')).toHaveAttribute('fill', DENTAL_COLORS.neutral)
    rerender(<TreatmentToothSVG toothNumber={16} items={items.map(value => ({ ...value, status: 'completed' }))} />)
    for (const face of ['O', 'CV', 'V', 'CP']) {
      expect(screen.getByTestId(`tooth-16-surface-${face}`)).toHaveAttribute('fill', 'hsl(212, 70%, 50%)')
    }
    expect(items).toEqual(before)
  })

  it('emits exact surface, cervical and whole-tooth selections without bubbling', () => {
    const onSelectArea = vi.fn()
    const onOuterClick = vi.fn()
    render(<div onClick={onOuterClick}><TreatmentToothSVG toothNumber={16} onSelectArea={onSelectArea} /></div>)
    for (const surface of ['O', 'CP']) {
      fireEvent.click(screen.getByTestId(`tooth-16-surface-${surface}`))
      expect(onSelectArea).toHaveBeenLastCalledWith({
        areaType: 'surface', toothNumber: 16, surface, surfaces: [surface],
        areaValue: `16-${surface}`, label: `Pieza 16 - Cara ${surface}`,
      })
    }
    fireEvent.click(screen.getByRole('button', { name: '16' }))
    expect(onSelectArea).toHaveBeenLastCalledWith({
      areaType: 'tooth', toothNumber: 16, surfaces: ['V', 'M', 'D', 'O', 'P', 'CV', 'CP'],
      areaValue: '16', label: 'Pieza dental 16',
    })
    expect(onSelectArea).toHaveBeenCalledTimes(3)
    expect(onOuterClick).not.toHaveBeenCalled()
  })

  it('preserves controlled selection and read-only rendering while suppressing callbacks', () => {
    const onSelectArea = vi.fn()
    render(<TreatmentToothSVG toothNumber={46} readOnly onSelectArea={onSelectArea}
      selectedArea={{ areaType: 'surface', toothNumber: 46, surface: 'CL' }}
      items={[item({ tooth_number: 46, surfaces: ['CL'], status: 'completed' })]} />)
    const cervical = screen.getByTestId('tooth-46-surface-CL')
    expect(cervical).toHaveAttribute('data-selected', 'true')
    expect(cervical).toHaveAttribute('stroke', '#2563eb')
    expect(cervical).toHaveAttribute('fill', 'hsl(212, 70%, 50%)')
    expect(screen.getByTestId('tooth-46-surface-O')).toHaveAttribute('data-selected', 'false')
    const button = screen.getByRole('button', { name: '46' })
    expect(button).toBeDisabled()
    fireEvent.click(button)
    fireEvent.click(screen.getByTestId('tooth-46-surface-O'))
    fireEvent.click(cervical)
    expect(onSelectArea).not.toHaveBeenCalled()
    expect(cervical).toHaveAttribute('data-selected', 'true')
  })
})
