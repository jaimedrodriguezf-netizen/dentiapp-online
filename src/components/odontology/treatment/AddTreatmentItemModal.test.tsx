import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { DentalCatalogItem } from './treatmentPlanHelpers'
import { CATEGORY_LABELS, formatCurrency } from './treatmentPlanHelpers'
import AddTreatmentItemModal from './AddTreatmentItemModal'

// Synthetic public-contract fixtures; never used as live patient or catalog data.
function procedure(
  overrides: Partial<DentalCatalogItem> & Pick<DentalCatalogItem, 'id'>
): DentalCatalogItem {
  return {
    code: 'TEST-01',
    name: 'Prestación sintética',
    category: 'operatoria',
    base_price: 50,
    requires_tooth: false,
    requires_surfaces: false,
    applies_to_sextant: false,
    applies_to_arch: false,
    is_active: true,
    ...overrides,
  }
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('AddTreatmentItemModal public presentation', () => {
  it('renders nothing while closed', () => {
    const { container } = render(
      <AddTreatmentItemModal isOpen={false} onClose={vi.fn()} onAddItem={vi.fn()} />
    )
    expect(container).toBeEmptyDOMElement()
    expect(screen.queryByText('Agregar Prestación al Presupuesto')).not.toBeInTheDocument()
  })

  it('renders the default open form with catalog procedure, surface area and base price', () => {
    render(<AddTreatmentItemModal isOpen onClose={vi.fn()} onAddItem={vi.fn()} />)
    expect(screen.getByText('Agregar Prestación al Presupuesto')).toBeInTheDocument()
    expect(screen.getByRole('option', {
      name: `[RES-01] Obturación Resina Simple (1 cara) — ${formatCurrency(35)} (${CATEGORY_LABELS.operatoria})`,
    })).toBeInTheDocument()
    expect(screen.getAllByRole('combobox')[0]).toHaveValue('d0000000-0000-4000-8000-000000000001')
    expect(screen.getByRole('button', { name: 'Pieza y Caras' })).toHaveClass('bg-blue-600')
    expect(screen.getByText(/Cara interna: Palatina \(P\)/)).toBeInTheDocument()
    expect(
      screen.getByTitle('El arancel base se define autoritativamente desde el catálogo maestro')
    ).toHaveValue(35)
  })

  it('switches area type and price for catalog procedures and renders category labels', () => {
    const catalog = [
      procedure({ id: 'surf', code: 'SURF', name: 'Caras', requires_tooth: true, requires_surfaces: true, base_price: 50 }),
      procedure({ id: 'tooth', code: 'TOOTH', name: 'Pieza', requires_tooth: true, base_price: 60 }),
      procedure({ id: 'sex', code: 'SEX', name: 'Sextante', applies_to_sextant: true, base_price: 70 }),
      procedure({ id: 'arch', code: 'ARCH', name: 'Arcada', applies_to_arch: true, base_price: 80 }),
      procedure({ id: 'gen', code: 'GEN', name: 'General', category: 'diagnostico', base_price: 90 }),
    ]
    render(<AddTreatmentItemModal isOpen onClose={vi.fn()} onAddItem={vi.fn()} catalogProcedures={catalog} />)
    expect(screen.getByRole('option', {
      name: `[SURF] Caras — ${formatCurrency(50)} (${CATEGORY_LABELS.operatoria})`,
    })).toBeInTheDocument()
    expect(screen.getByRole('option', {
      name: `[GEN] General — ${formatCurrency(90)} (${CATEGORY_LABELS.diagnostico})`,
    })).toBeInTheDocument()

    const procedureSelect = screen.getAllByRole('combobox')[0]
    const priceInput = () =>
      screen.getByTitle('El arancel base se define autoritativamente desde el catálogo maestro')

    fireEvent.change(procedureSelect, { target: { value: 'tooth' } })
    expect(screen.getByRole('button', { name: 'Pieza Completa' })).toHaveClass('bg-blue-600')
    expect(screen.getByText('Número de Pieza Dental (FDI)')).toBeInTheDocument()
    expect(priceInput()).toHaveValue(60)

    fireEvent.change(procedureSelect, { target: { value: 'sex' } })
    expect(screen.getByRole('button', { name: 'Sextante' })).toHaveClass('bg-blue-600')
    expect(screen.getByText('Seleccionar Sextante Clínico')).toBeInTheDocument()
    expect(priceInput()).toHaveValue(70)

    fireEvent.change(procedureSelect, { target: { value: 'arch' } })
    expect(screen.getByRole('button', { name: 'Arcada / General' })).toHaveClass('bg-blue-600')
    expect(screen.getByText('Seleccionar Arcada')).toBeInTheDocument()
    expect(priceInput()).toHaveValue(80)

    fireEvent.change(procedureSelect, { target: { value: 'gen' } })
    expect(screen.queryByText('Número de Pieza Dental (FDI)')).not.toBeInTheDocument()
    expect(screen.queryByText('Seleccionar Sextante Clínico')).not.toBeInTheDocument()
    expect(screen.queryByText('Seleccionar Arcada')).not.toBeInTheDocument()
    for (const label of ['Pieza y Caras', 'Pieza Completa', 'Sextante', 'Arcada / General']) {
      expect(screen.getByRole('button', { name: label })).not.toHaveClass('bg-blue-600')
    }
    expect(priceInput()).toHaveValue(90)

    fireEvent.change(procedureSelect, { target: { value: 'surf' } })
    expect(screen.getByRole('button', { name: 'Pieza y Caras' })).toHaveClass('bg-blue-600')
    expect(priceInput()).toHaveValue(50)
  })

  it('toggles surfaces, restricts FDI tooth choices and updates internal surface and cervical labels', () => {
    render(<AddTreatmentItemModal isOpen onClose={vi.fn()} onAddItem={vi.fn()} />)

    const vestibular = screen.getByRole('button', { name: 'Vestibular (V)' })
    const oclusal = screen.getByRole('button', { name: 'Oclusal / Incisal (O)' })
    expect(oclusal).toHaveClass('bg-blue-600')
    expect(vestibular).not.toHaveClass('bg-blue-600')
    fireEvent.click(vestibular)
    expect(vestibular).toHaveClass('bg-blue-600')
    expect(oclusal).toHaveClass('bg-blue-600')
    fireEvent.click(oclusal)
    expect(oclusal).not.toHaveClass('bg-blue-600')
    expect(vestibular).toHaveClass('bg-blue-600')

    const toothSelect = screen.getAllByRole('combobox')[1]
    const fdiValues = Array.from(toothSelect.querySelectorAll('option')).map((option) =>
      Number((option as HTMLOptionElement).value)
    )
    const expectedFdi = [
      18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28,
      48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38,
      55, 54, 53, 52, 51, 61, 62, 63, 64, 65, 85, 84, 83, 82, 81, 71, 72, 73, 74, 75,
    ]
    expect([...fdiValues].sort((a, b) => a - b)).toEqual([...expectedFdi].sort((a, b) => a - b))

    expect(screen.getByText(/Cara interna: Palatina \(P\)/)).toBeInTheDocument()
    fireEvent.change(toothSelect, { target: { value: '36' } })
    expect(screen.getByText(/Cara interna: Lingual \(L\)/)).toBeInTheDocument()
    fireEvent.change(toothSelect, { target: { value: '16' } })
    expect(screen.getByText(/Cara interna: Palatina \(P\)/)).toBeInTheDocument()
    fireEvent.change(toothSelect, { target: { value: '51' } })
    expect(screen.getByText(/Cara interna: Palatina \(P\)/)).toBeInTheDocument()
    fireEvent.change(toothSelect, { target: { value: '85' } })
    expect(screen.getByText(/Cara interna: Lingual \(L\)/)).toBeInTheDocument()

    const cervical = screen.getByRole('button', { name: 'Cervical (CV)' })
    expect(cervical).not.toHaveClass('bg-blue-600')
    fireEvent.click(cervical)
    expect(cervical).toHaveClass('bg-blue-600')
  })

  it('blocks submit with the exact clinical rule errors while validation fails', () => {
    const catalog = [
      procedure({ id: 'surf', code: 'S1', name: 'Surf', requires_tooth: true, requires_surfaces: true, base_price: 50 }),
      procedure({ id: 'tooth', code: 'T1', name: 'Tooth', requires_tooth: true, base_price: 60 }),
      procedure({ id: 'sex', code: 'SX', name: 'Sex', applies_to_sextant: true, base_price: 70 }),
      procedure({ id: 'arch', code: 'AR', name: 'Arch', applies_to_arch: true, base_price: 80 }),
    ]
    const onAddItem = vi.fn()
    render(
      <AddTreatmentItemModal isOpen onClose={vi.fn()} onAddItem={onAddItem} catalogProcedures={catalog} />
    )
    const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Agregar Prestación' }))

    fireEvent.click(screen.getByRole('button', { name: 'Oclusal / Incisal (O)' }))
    submit()
    expect(screen.getByText(
      'Esta prestación requiere seleccionar al menos una cara anatómica (V, M, D, O, P, L) en superficies/caras dentales.'
    )).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Pieza Completa' }))
    submit()
    expect(screen.getByText(
      'Esta prestación requiere asociarse a superficies/caras dentales (área surface).'
    )).toBeInTheDocument()

    const procedureSelect = screen.getAllByRole('combobox')[0]
    fireEvent.change(procedureSelect, { target: { value: 'tooth' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sextante' }))
    submit()
    expect(screen.getByText(
      'Esta prestación requiere asociarse a un diente FDI específico y no puede aplicarse a arcada, sextante o boca general.'
    )).toBeInTheDocument()

    fireEvent.change(procedureSelect, { target: { value: 'sex' } })
    fireEvent.click(screen.getByRole('button', { name: 'Arcada / General' }))
    submit()
    expect(screen.getByText(
      'Esta prestación está configurada para aplicarse por sextante clínico (S1 a S6), no a piezas individuales ni arcadas.'
    )).toBeInTheDocument()

    fireEvent.change(procedureSelect, { target: { value: 'arch' } })
    fireEvent.click(screen.getByRole('button', { name: 'Pieza Completa' }))
    submit()
    expect(screen.getByText(
      'Esta prestación está configurada para aplicarse a una arcada completa (AS o AI), no a piezas individuales o sextantes.'
    )).toBeInTheDocument()

    expect(onAddItem).not.toHaveBeenCalled()
  })

  it('submits the exact payload, awaits completion with loading state and clears prior errors', async () => {
    const catalog = [
      procedure({ id: 'surf', code: 'SURF', name: 'Resina sintética', base_price: 80, requires_tooth: true, requires_surfaces: true }),
      procedure({ id: 'arch', code: 'ARCH', name: 'Profilaxis sintética', category: 'prevencion', base_price: 30, applies_to_arch: true }),
    ]
    let finish!: () => void
    const onAddItem = vi.fn(() => new Promise<void>((resolve) => { finish = resolve }))
    const onClose = vi.fn()
    render(
      <AddTreatmentItemModal
        isOpen
        onClose={onClose}
        onAddItem={onAddItem}
        catalogProcedures={catalog}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Oclusal / Incisal (O)' }))
    fireEvent.click(screen.getByRole('button', { name: 'Agregar Prestación' }))
    const surfaceError = 'Esta prestación requiere seleccionar al menos una cara anatómica (V, M, D, O, P, L) en superficies/caras dentales.'
    expect(screen.getByText(surfaceError)).toBeInTheDocument()
    expect(onAddItem).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Oclusal / Incisal (O)' }))
    fireEvent.click(screen.getByRole('button', { name: 'Vestibular (V)' }))
    const spinbuttons = screen.getAllByRole('spinbutton')
    expect(spinbuttons[0]).toHaveValue(80)
    fireEvent.change(spinbuttons[1], { target: { value: '10' } })
    fireEvent.change(
      screen.getByPlaceholderText('Ej. Resina nanohíbrida 3M shade A2, aislamiento absoluto...'),
      { target: { value: '  Resina A2  ' } }
    )
    fireEvent.click(screen.getByRole('button', { name: 'Agregar Prestación' }))

    await waitFor(() => expect(onAddItem).toHaveBeenCalledTimes(1))
    expect(onAddItem).toHaveBeenNthCalledWith(1, {
      procedure_id: 'surf',
      procedure_name: 'Resina sintética',
      category: 'operatoria',
      tooth_number: 16,
      surfaces: ['O', 'V'],
      area_type: 'surface',
      area_value: null,
      price: 80,
      discount_percent: 10,
      discount_amount: 8,
      notes: 'Resina A2',
    })
    expect(screen.queryByText(surfaceError)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardando...' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled()

    finish()
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Agregar Prestación' })).toBeEnabled())

    const procedureSelect = screen.getAllByRole('combobox')[0]
    fireEvent.change(procedureSelect, { target: { value: 'arch' } })
    fireEvent.click(screen.getByRole('button', { name: 'Arcada Inferior (AI)' }))
    fireEvent.click(screen.getByRole('button', { name: 'Agregar Prestación' }))

    await waitFor(() => expect(onAddItem).toHaveBeenCalledTimes(2))
    expect(onAddItem).toHaveBeenNthCalledWith(2, {
      procedure_id: 'arch',
      procedure_name: 'Profilaxis sintética',
      category: 'prevencion',
      tooth_number: null,
      surfaces: null,
      area_type: 'arch',
      area_value: 'AI',
      price: 30,
      discount_percent: 10,
      discount_amount: 3,
      notes: 'Resina A2',
    })
    finish()
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(2))
  })

  it('calls onClose from close controls and prevents duplicate submit while submitting', async () => {
    let finish!: () => void
    const onAddItem = vi.fn(() => new Promise<void>((resolve) => { finish = resolve }))
    const onClose = vi.fn()
    render(<AddTreatmentItemModal isOpen onClose={onClose} onAddItem={onAddItem} />)

    const iconCloseButton = screen.getAllByRole('button').find(
      (button) => (button.textContent ?? '').trim() === ''
    )
    expect(iconCloseButton).toBeDefined()
    fireEvent.click(iconCloseButton!)
    expect(onClose).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onClose).toHaveBeenCalledTimes(2)

    fireEvent.click(screen.getByRole('button', { name: 'Agregar Prestación' }))
    await waitFor(() => expect(onAddItem).toHaveBeenCalledTimes(1))
    const saving = screen.getByRole('button', { name: 'Guardando...' })
    expect(saving).toBeDisabled()
    fireEvent.click(saving)
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onAddItem).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(2)

    finish()
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(3))
  })
})
