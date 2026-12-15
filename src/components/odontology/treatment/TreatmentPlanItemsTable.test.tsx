import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { TreatmentPlan, TreatmentPlanItem } from '@/types/treatment'
import { calculatePlanFinancials, formatCurrency } from './treatmentPlanHelpers'
import TreatmentPlanItemsTable from './TreatmentPlanItemsTable'

// Synthetic public-contract fixtures; never used as live patient or catalog data.
function item(overrides: Partial<TreatmentPlanItem> = {}): TreatmentPlanItem {
  return {
    id: 'item-1', plan_id: 'plan-test', procedure_id: 'procedure-test',
    procedure_name: 'Resina compuesta de prueba', category: 'operatoria',
    area_type: 'surface', tooth_number: 16, surfaces: ['O', 'M'],
    price: 120, discount_percent: 25, discount_amount: 30, final_price: 90,
    status: 'pending', notes: 'Nota clínica sintética', ...overrides,
  }
}
function plan(items: TreatmentPlanItem[] = [item()]): TreatmentPlan {
  return {
    id: 'plan-test', tenant_id: 'tenant-test', patient_id: 'patient-test',
    name: 'Plan de prueba', status: 'in_progress', is_primary: true, items,
    ...calculatePlanFinancials(items),
  }
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('TreatmentPlanItemsTable public presentation', () => {
  it('renders the empty state and both add actions, disabling them when disabled', () => {
    const onOpenAddItemModal = vi.fn()
    const emptyPlan = plan([])
    const { rerender } = render(
      <TreatmentPlanItemsTable plan={emptyPlan} items={[]}
        onOpenAddItemModal={onOpenAddItemModal} onUpdateDiscount={vi.fn()}
        onUpdateStatus={vi.fn()} onDeleteItem={vi.fn()} />
    )
    expect(screen.getByText('No hay prestaciones en este plan')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Agregar Prestación' }))
    fireEvent.click(screen.getByRole('button', { name: '+ Agregar la primera prestación' }))
    expect(onOpenAddItemModal).toHaveBeenCalledTimes(2)
    rerender(
      <TreatmentPlanItemsTable plan={emptyPlan} items={[]} disabled
        onOpenAddItemModal={onOpenAddItemModal} onUpdateDiscount={vi.fn()}
        onUpdateStatus={vi.fn()} onDeleteItem={vi.fn()} />
    )
    expect(screen.getByRole('button', { name: 'Agregar Prestación' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '+ Agregar la primera prestación' })).toBeDisabled()
  })

  it('renders populated row fields without mutating props', () => {
    const targetItem = item()
    const inputPlan = plan([targetItem])
    const beforePlan = structuredClone(inputPlan)
    const beforeItems = structuredClone([targetItem])
    render(
      <TreatmentPlanItemsTable plan={inputPlan} items={[targetItem]}
        onOpenAddItemModal={vi.fn()} onUpdateDiscount={vi.fn()}
        onUpdateStatus={vi.fn()} onDeleteItem={vi.fn()} />
    )
    expect(screen.getByText('P. 16 (O, M)')).toBeInTheDocument()
    expect(screen.getByText('Resina compuesta de prueba')).toBeInTheDocument()
    expect(screen.getByText('Nota clínica sintética')).toBeInTheDocument()
    expect(screen.getByText('Operatoria Dental')).toBeInTheDocument()
    expect(screen.getByText(formatCurrency(120))).toBeInTheDocument()
    expect(screen.getByText(formatCurrency(90))).toBeInTheDocument()
    expect(screen.getByText('Pendiente')).toBeInTheDocument()
    expect(inputPlan).toEqual(beforePlan)
    expect([targetItem]).toEqual(beforeItems)
  })

  it('edits discounts by percent and amount, cancels without callback, and disables completed items', async () => {
    const onUpdateDiscount = vi.fn()
    const props = {
      plan: plan(),
      onOpenAddItemModal: vi.fn(),
      onUpdateDiscount,
      onUpdateStatus: vi.fn(),
      onDeleteItem: vi.fn(),
    }
    const { unmount } = render(<TreatmentPlanItemsTable {...props} items={[item()]} />)

    const discountButton = () => screen.getByTitle('Hacer clic para editar descuento')
    fireEvent.click(discountButton())
    expect(screen.getByRole('spinbutton')).toHaveValue(25)
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '35' } })
    fireEvent.click(screen.getByRole('button', { name: '✓' }))
    await waitFor(() => expect(onUpdateDiscount).toHaveBeenCalledExactlyOnceWith('item-1', 35))
    await waitFor(() => expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument())

    fireEvent.click(discountButton())
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'amount' } })
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: '✓' }))
    await waitFor(() => expect(onUpdateDiscount).toHaveBeenCalledTimes(2))
    expect(onUpdateDiscount).toHaveBeenLastCalledWith('item-1', 0, 40)
    await waitFor(() => expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument())

    fireEvent.click(discountButton())
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '55' } })
    fireEvent.click(screen.getByRole('button', { name: '✕' }))
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument()
    expect(onUpdateDiscount).toHaveBeenCalledTimes(2)

    unmount()
    render(
      <TreatmentPlanItemsTable {...props} plan={plan([item({ status: 'completed' })])}
        items={[item({ status: 'completed' })]} />
    )
    expect(discountButton()).toBeDisabled()
  })

  it('cancels and reactivates through the status menu and blocks deleting completed items', async () => {
    const items = [
      item({ id: 'pending-1' }),
      item({ id: 'cancelled-1', status: 'cancelled' }),
      item({ id: 'completed-1', status: 'completed' }),
    ]
    const onUpdateStatus = vi.fn()
    render(
      <TreatmentPlanItemsTable plan={plan(items)} items={items}
        onOpenAddItemModal={vi.fn()} onUpdateDiscount={vi.fn()}
        onUpdateStatus={onUpdateStatus} onDeleteItem={vi.fn()} />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(onUpdateStatus).toHaveBeenNthCalledWith(1, 'pending-1', 'cancelled'))
    fireEvent.click(screen.getByRole('button', { name: 'Reactivar' }))
    await waitFor(() => expect(onUpdateStatus).toHaveBeenNthCalledWith(2, 'cancelled-1', 'pending'))
    expect(onUpdateStatus).toHaveBeenCalledTimes(2)
    const blockedDelete = screen.getByTitle('No se puede eliminar una prestación ya realizada')
    expect(blockedDelete).toBeDisabled()
  })

  it('delegates pending completion to the evolution callback without a direct status-to-completed action', () => {
    const pendingItem = item({ id: 'pending-1' })
    const inputPlan = plan([pendingItem])
    const onEvolveItem = vi.fn()
    const onUpdateStatus = vi.fn()
    const props = {
      plan: inputPlan, items: [pendingItem], onOpenAddItemModal: vi.fn(),
      onUpdateDiscount: vi.fn(), onUpdateStatus, onDeleteItem: vi.fn(),
    }
    const { rerender } = render(<TreatmentPlanItemsTable {...props} onEvolveItem={onEvolveItem} />)
    fireEvent.click(screen.getByRole('button', { name: 'Evolucionar' }))
    expect(onEvolveItem).toHaveBeenCalledExactlyOnceWith(pendingItem, inputPlan)
    expect(onUpdateStatus).not.toHaveBeenCalled()
    const buttonTexts = screen.getAllByRole('button').map((button) => button.textContent ?? '')
    expect(buttonTexts.some((text) => /realizad|complet/i.test(text))).toBe(false)
    rerender(<TreatmentPlanItemsTable {...props} />)
    expect(screen.queryByRole('button', { name: 'Evolucionar' })).not.toBeInTheDocument()
  })

  it('confirms deletion through window.confirm before calling onDeleteItem', async () => {
    const onDeleteItem = vi.fn()
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    render(
      <TreatmentPlanItemsTable plan={plan()} items={[item()]}
        onOpenAddItemModal={vi.fn()} onUpdateDiscount={vi.fn()}
        onUpdateStatus={vi.fn()} onDeleteItem={onDeleteItem} />
    )
    fireEvent.click(screen.getByTitle('Eliminar prestación'))
    expect(confirmSpy).toHaveBeenCalledExactlyOnceWith('¿Deseas eliminar esta prestación del plan?')
    expect(onDeleteItem).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTitle('Eliminar prestación'))
    await waitFor(() => expect(onDeleteItem).toHaveBeenCalledExactlyOnceWith('item-1'))
    expect(confirmSpy).toHaveBeenCalledTimes(2)
  })
})
