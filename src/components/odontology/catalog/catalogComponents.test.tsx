import React, { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { DentalProcedure } from '@/types/treatment'
import { ProcedureCatalogModal, ProcedureCatalogSelector } from './index'

const resina: DentalProcedure = {
  id: 'resina', tenant_id: null, code: 'RES-01',
  name: 'Obturación Resina Simple', category: 'operatoria',
  base_price: 35, estimated_duration_min: 30,
  requires_tooth: true, requires_surfaces: true,
  applies_to_sextant: false, applies_to_arch: false, is_active: true,
}
const cirugia: DentalProcedure = {
  ...resina, id: 'cirugia', tenant_id: 'tenant-123', code: 'CIR-01',
  name: 'Exodoncia Simple', category: 'cirugia', base_price: 40,
  requires_surfaces: false,
}
const inactive: DentalProcedure = {
  ...resina, id: 'inactive', code: 'RES-OLD', name: 'Prestación inactiva', is_active: false,
}
const procedures = [resina, cirugia, inactive]

afterEach(cleanup)

describe('ProcedureCatalogModal public presentation', () => {
  it('renders nothing while closed and shows supplied active procedures and prices when opened', () => {
    const props = { procedures, onClose: vi.fn(), onSelectProcedure: vi.fn() }
    const { container, rerender } = render(<ProcedureCatalogModal {...props} isOpen={false} />)
    expect(container.firstChild).toBeNull()
    rerender(<ProcedureCatalogModal {...props} isOpen />)
    expect(screen.getByRole('dialog', { name: 'Catálogo de Prestaciones Odontológicas' })).toBeInTheDocument()
    expect(screen.getByText('RES-01')).toBeInTheDocument()
    expect(screen.getByText(resina.name)).toBeInTheDocument()
    expect(screen.getByText('$35.00')).toBeInTheDocument()
    expect(screen.getAllByText('30m')).toHaveLength(2)
    expect(screen.getByText('CIR-01')).toBeInTheDocument()
    expect(screen.getByText('$40.00')).toBeInTheDocument()
    expect(screen.queryByText(inactive.name)).not.toBeInTheDocument()
    expect(props.onSelectProcedure).not.toHaveBeenCalled()
    expect(props.onClose).not.toHaveBeenCalled()
  })

  it('filters by search and category, and clears an empty search result', () => {
    render(<ProcedureCatalogModal isOpen procedures={procedures} onClose={vi.fn()} onSelectProcedure={vi.fn()} />)
    const input = screen.getByPlaceholderText(/Buscar por código/)
    fireEvent.change(input, { target: { value: 'RES-01' } })
    expect(screen.getByText(resina.name)).toBeInTheDocument()
    expect(screen.queryByText(cirugia.name)).not.toBeInTheDocument()
    fireEvent.change(input, { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cirugía' }))
    expect(screen.getByText(cirugia.name)).toBeInTheDocument()
    expect(screen.queryByText(resina.name)).not.toBeInTheDocument()
    fireEvent.change(input, { target: { value: 'no-match' } })
    expect(screen.getByText('No se encontraron prestaciones')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }))
    expect(input).toHaveValue('')
    expect(screen.getByText(resina.name)).toBeInTheDocument()
    expect(screen.getByText(cirugia.name)).toBeInTheDocument()
    expect(screen.queryByText(inactive.name)).not.toBeInTheDocument()
  })

  it('selects the exact supplied object once, then closes the controlled modal', () => {
    const onSelect = vi.fn()
    const onClose = vi.fn()
    function Harness() {
      const [open, setOpen] = useState(true)
      return <ProcedureCatalogModal isOpen={open} procedures={[resina]} onSelectProcedure={onSelect}
        onClose={() => { onClose(); setOpen(false) }} />
    }
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: 'Seleccionar' }))
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(resina)
    expect(onSelect.mock.calls[0][0]).toBe(resina)
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onSelect.mock.invocationCallOrder[0]).toBeLessThan(onClose.mock.invocationCallOrder[0])
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it.each(['button', 'escape'] as const)('closes via %s without selecting', (method) => {
    const onClose = vi.fn()
    const onSelect = vi.fn()
    render(<ProcedureCatalogModal isOpen procedures={procedures} onClose={onClose} onSelectProcedure={onSelect} />)
    if (method === 'button') fireEvent.click(screen.getByRole('button', { name: 'Cerrar modal' }))
    else fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onSelect).not.toHaveBeenCalled()
  })
})

describe('ProcedureCatalogSelector public events', () => {
  it.each(['id', 'object'] as const)('shows a selected procedure supplied by %s and calls clear', (mode) => {
    const onClear = vi.fn()
    const onSelect = vi.fn()
    render(<ProcedureCatalogSelector procedures={procedures} onSelectProcedure={onSelect}
      onClearProcedure={onClear} {...(mode === 'id'
        ? { selectedProcedureId: resina.id }
        : { selectedProcedure: resina })} />)
    expect(screen.getByText('RES-01')).toBeInTheDocument()
    expect(screen.getByText(resina.name)).toBeInTheDocument()
    expect(screen.getByText('$35.00')).toBeInTheDocument()
    fireEvent.click(screen.getByTitle('Cambiar prestación'))
    expect(onClear).toHaveBeenCalledExactlyOnceWith()
    expect(onSelect).not.toHaveBeenCalled()
    // Selection is controlled: a clear callback does not change the supplied prop.
    expect(screen.getByText(resina.name)).toBeInTheDocument()
  })

  it('filters the quick list by category and search, selects once and clears the query', () => {
    const onSelect = vi.fn()
    render(<ProcedureCatalogSelector procedures={procedures} onSelectProcedure={onSelect}
      filterCategory="operatoria" placeholder="Elegir prestación clínica..." />)
    const input = screen.getByPlaceholderText('Elegir prestación clínica...')
    fireEvent.focus(input)
    expect(screen.getByText(resina.name)).toBeInTheDocument()
    expect(screen.queryByText(cirugia.name)).not.toBeInTheDocument()
    expect(screen.queryByText(inactive.name)).not.toBeInTheDocument()
    fireEvent.change(input, { target: { value: 'no-match' } })
    expect(screen.queryByText(resina.name)).not.toBeInTheDocument()
    expect(onSelect).not.toHaveBeenCalled()
    fireEvent.change(input, { target: { value: 'RES-01' } })
    fireEvent.click(screen.getByRole('button', { name: /RES-01.*Obturación/ }))
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(resina)
    expect(onSelect.mock.calls[0][0]).toBe(resina)
    expect(input).toHaveValue('')
    expect(screen.queryByText(resina.name)).not.toBeInTheDocument()
  })

  it('opens the full modal and forwards selection while closing it', () => {
    const onSelect = vi.fn()
    render(<ProcedureCatalogSelector procedures={[resina]} onSelectProcedure={onSelect} />)
    fireEvent.click(screen.getByTitle('Abrir catálogo completo'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Seleccionar' }))
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(resina)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('reports exact validation errors and revalidates when anatomical context changes', () => {
    const onValidationChange = vi.fn()
    const props = { procedures, selectedProcedure: resina, onSelectProcedure: vi.fn(), onValidationChange }
    const toothError = 'La prestación requiere seleccionar una pieza dental (FDI).'
    const surfaceError = 'La prestación requiere seleccionar al menos una cara anatómica (V, M, D, O, P o L).'
    const { rerender } = render(<ProcedureCatalogSelector {...props} selectionContext={{ toothNumber: null }} />)
    expect(onValidationChange).toHaveBeenNthCalledWith(1, { isValid: false, errors: [toothError, surfaceError] })
    expect(screen.getByText(toothError)).toBeInTheDocument()
    rerender(<ProcedureCatalogSelector {...props} selectionContext={{ toothNumber: 16, surfaces: [] }} />)
    expect(onValidationChange).toHaveBeenNthCalledWith(2, { isValid: false, errors: [surfaceError] })
    expect(screen.queryByText(toothError)).not.toBeInTheDocument()
    expect(screen.getByText(surfaceError)).toBeInTheDocument()
    rerender(<ProcedureCatalogSelector {...props} selectionContext={{ toothNumber: 16, surfaces: ['O'] }} />)
    expect(onValidationChange).toHaveBeenNthCalledWith(3, { isValid: true, errors: [] })
    expect(onValidationChange).toHaveBeenCalledTimes(3)
    expect(screen.queryByText(surfaceError)).not.toBeInTheDocument()
    expect(props.onSelectProcedure).not.toHaveBeenCalled()
  })

  it('disables empty selection controls and hides clear for a selected disabled procedure', () => {
    const onSelect = vi.fn()
    const onClear = vi.fn()
    const props = { procedures, onSelectProcedure: onSelect, onClearProcedure: onClear, disabled: true }
    const { rerender } = render(<ProcedureCatalogSelector {...props} />)
    expect(screen.getByRole('textbox')).toBeDisabled()
    expect(screen.getByTitle('Abrir catálogo completo')).toBeDisabled()
    fireEvent.click(screen.getByTitle('Abrir catálogo completo'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    rerender(<ProcedureCatalogSelector {...props} selectedProcedure={resina} />)
    expect(screen.getByText(resina.name)).toBeInTheDocument()
    expect(screen.queryByTitle('Cambiar prestación')).not.toBeInTheDocument()
    expect(onSelect).not.toHaveBeenCalled()
    expect(onClear).not.toHaveBeenCalled()
  })
})
