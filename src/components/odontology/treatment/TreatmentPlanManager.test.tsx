import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { TreatmentPlan, TreatmentPlanItem } from '@/types/treatment'
import type { DentalCatalogItem } from './treatmentPlanHelpers'
import { calculatePlanFinancials, formatCurrency } from './treatmentPlanHelpers'
import {
  createTreatmentPlan,
  addPlanItem,
  updateItemDiscount,
  updateItemStatus,
  deletePlanItem,
  deleteTreatmentPlan,
  setPrimaryPlan,
  recordPlanPayment,
} from '@/app/(tenant)/[slug]/odontology/treatments/actions'
import TreatmentPlanManager from './TreatmentPlanManager'

vi.mock('@/app/(tenant)/[slug]/odontology/treatments/actions', () => ({
  createTreatmentPlan: vi.fn(),
  addPlanItem: vi.fn(),
  updateItemDiscount: vi.fn(),
  updateItemStatus: vi.fn(),
  deletePlanItem: vi.fn(),
  deleteTreatmentPlan: vi.fn(),
  setPrimaryPlan: vi.fn(),
  recordPlanPayment: vi.fn(),
}))

const mockedActions = {
  createTreatmentPlan: vi.mocked(createTreatmentPlan),
  addPlanItem: vi.mocked(addPlanItem),
  updateItemDiscount: vi.mocked(updateItemDiscount),
  updateItemStatus: vi.mocked(updateItemStatus),
  deletePlanItem: vi.mocked(deletePlanItem),
  deleteTreatmentPlan: vi.mocked(deleteTreatmentPlan),
  setPrimaryPlan: vi.mocked(setPrimaryPlan),
  recordPlanPayment: vi.mocked(recordPlanPayment),
}

const SLUG = 'clinica-test'
const PATIENT_ID = 'patient-test'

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

function plan(
  overrides: Partial<TreatmentPlan> & { items?: TreatmentPlanItem[]; paid?: number } = {}
): TreatmentPlan {
  const { items = [], paid = 0, ...rest } = overrides
  return {
    id: 'plan-test', tenant_id: 'tenant-test', patient_id: PATIENT_ID,
    name: 'Plan de prueba', status: 'in_progress', is_primary: false, items,
    ...calculatePlanFinancials(items, paid),
    ...rest,
  }
}

function catalogProcedure(): DentalCatalogItem {
  return {
    id: 'proc-1', code: 'TEST-01', name: 'Prestación sintética', category: 'operatoria',
    base_price: 50, requires_tooth: true, requires_surfaces: true,
    applies_to_sextant: false, applies_to_arch: false, is_active: true,
  }
}

beforeEach(() => {
  for (const mock of Object.values(mockedActions)) mock.mockReset()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('TreatmentPlanManager public presentation', () => {
  it('selects the primary or first plan and renders tabs, summary, table and manage states', () => {
    const primaryItem = item({ id: 'item-primary', plan_id: 'plan-primary', procedure_name: 'Prestación del plan principal' })
    const secondaryItem = item({ id: 'item-secondary', plan_id: 'plan-secondary', procedure_name: 'Prestación del plan alternativo' })
    const primaryPlan = plan({
      id: 'plan-primary', name: 'Plan Principal', is_primary: true, items: [primaryItem],
    })
    const secondaryPlan = plan({
      id: 'plan-secondary', name: 'Plan Alternativo', is_primary: false, items: [secondaryItem],
    })

    const { unmount } = render(
      <TreatmentPlanManager initialPlans={[secondaryPlan, primaryPlan]} patientId={PATIENT_ID} slug={SLUG} />
    )
    expect(screen.getByRole('button', { name: /Plan Principal/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Plan Alternativo/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Plan Principal/ }).textContent).toContain('Principal')
    expect(screen.getByText('Resumen Financiero del Plan')).toBeInTheDocument()
    expect(screen.getByText('Canasta de Prestaciones Presupuestadas')).toBeInTheDocument()
    expect(screen.getByText('Prestación del plan principal')).toBeInTheDocument()
    expect(screen.queryByText('Prestación del plan alternativo')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Nuevo Plan' })).toBeInTheDocument()
    expect(screen.getByTitle('Eliminar este plan')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Hacer Principal' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Plan Alternativo/ }))
    expect(screen.getByText('Prestación del plan alternativo')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hacer Principal' })).toBeInTheDocument()
    unmount()

    const firstPlan = plan({
      id: 'plan-first', name: 'Plan Primero', is_primary: false,
      items: [item({ id: 'item-first', plan_id: 'plan-first', procedure_name: 'Prestación del primer plan' })],
    })
    const secondPlan = plan({
      id: 'plan-second', name: 'Plan Segundo', is_primary: false,
      items: [item({ id: 'item-second', plan_id: 'plan-second', procedure_name: 'Prestación del segundo plan' })],
    })
    const firstRender = render(
      <TreatmentPlanManager initialPlans={[firstPlan, secondPlan]} patientId={PATIENT_ID} slug={SLUG} />
    )
    expect(screen.getByText('Prestación del primer plan')).toBeInTheDocument()
    expect(screen.queryByText('Prestación del segundo plan')).not.toBeInTheDocument()
    firstRender.unmount()

    const emptyPlansRender = render(
      <TreatmentPlanManager initialPlans={[]} patientId={PATIENT_ID} slug={SLUG} />
    )
    expect(screen.getByText('Sin Planes de Tratamiento')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Crear Primer Plan' })).toBeInTheDocument()
    emptyPlansRender.unmount()

    render(
      <TreatmentPlanManager
        initialPlans={[plan({ id: 'plan-empty', name: 'Plan Vacío', is_primary: true, items: [] })]}
        patientId={PATIENT_ID}
        slug={SLUG}
      />
    )
    expect(screen.getByText('No hay prestaciones en este plan')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Nuevo Plan' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Agregar Prestación' })).toBeInTheDocument()
  })

  it('creates a plan with trimmed name, specialty and primary flag, selects it, and surfaces rejection feedback', async () => {
    const basePlan = plan({
      id: 'plan-initial', name: 'Plan Inicial', is_primary: true,
      items: [item({ id: 'item-initial', plan_id: 'plan-initial' })],
    })
    const createdPlan = plan({
      id: 'plan-created', name: 'Ortodoncia', is_primary: true, specialty: 'Ortodoncia', items: [],
    })
    mockedActions.createTreatmentPlan
      .mockResolvedValueOnce(createdPlan)
      .mockRejectedValueOnce(new Error('No se pudo crear el plan'))

    render(<TreatmentPlanManager initialPlans={[basePlan]} patientId={PATIENT_ID} slug={SLUG} />)
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo Plan' }))
    expect(screen.getByText('Crear Nuevo Plan de Tratamiento')).toBeInTheDocument()
    fireEvent.change(screen.getByPlaceholderText('Ej. Plan Alternativo, Ortodoncia Invisible...'), {
      target: { value: '  Ortodoncia  ' },
    })
    fireEvent.change(screen.getByPlaceholderText('Ej. Rehabilitación Oral, Endodoncia...'), {
      target: { value: 'Ortodoncia' },
    })
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: 'Crear Plan' }))

    await waitFor(() => expect(mockedActions.createTreatmentPlan).toHaveBeenCalledExactlyOnceWith({
      slug: SLUG,
      patientId: PATIENT_ID,
      name: 'Ortodoncia',
      isPrimary: true,
      specialty: 'Ortodoncia',
    }))
    await waitFor(() => expect(screen.getByRole('button', { name: /Ortodoncia/ })).toBeInTheDocument())
    expect(screen.getByRole('button', { name: /Ortodoncia/ }).textContent).toContain('Principal')
    expect(screen.getByRole('button', { name: /Plan Inicial/ }).textContent).not.toContain('Principal')
    expect(screen.queryByText('Crear Nuevo Plan de Tratamiento')).not.toBeInTheDocument()
    expect(screen.getByText('Plan de tratamiento creado exitosamente')).toBeInTheDocument()
    expect(screen.getByText('No hay prestaciones en este plan')).toBeInTheDocument()
    expect(screen.queryByText('Resina compuesta de prueba')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Nuevo Plan' }))
    fireEvent.change(screen.getByPlaceholderText('Ej. Plan Alternativo, Ortodoncia Invisible...'), {
      target: { value: 'Plan Fallido' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Crear Plan' }))
    await waitFor(() => expect(mockedActions.createTreatmentPlan).toHaveBeenCalledTimes(2))
    expect(mockedActions.createTreatmentPlan).toHaveBeenNthCalledWith(2, {
      slug: SLUG,
      patientId: PATIENT_ID,
      name: 'Plan Fallido',
      isPrimary: false,
      specialty: null,
    })
    await waitFor(() => expect(screen.getAllByText('No se pudo crear el plan').length).toBeGreaterThan(0))
    expect(screen.queryByRole('button', { name: /Plan Fallido/ })).not.toBeInTheDocument()
  })

  it('rejects a blank plan name and uses the local preview fallback when slug is omitted', async () => {
    const basePlan = plan({
      id: 'plan-initial', name: 'Plan Inicial', is_primary: true,
      items: [item({ id: 'item-initial', plan_id: 'plan-initial' })],
    })
    const { unmount } = render(
      <TreatmentPlanManager initialPlans={[basePlan]} patientId={PATIENT_ID} slug={SLUG} />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo Plan' }))
    fireEvent.change(screen.getByPlaceholderText('Ej. Plan Alternativo, Ortodoncia Invisible...'), {
      target: { value: '   ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Crear Plan' }))
    expect(mockedActions.createTreatmentPlan).not.toHaveBeenCalled()
    expect(screen.getByText('Crear Nuevo Plan de Tratamiento')).toBeInTheDocument()
    unmount()

    vi.spyOn(Date, 'now').mockReturnValue(777)
    render(<TreatmentPlanManager initialPlans={[basePlan]} patientId={PATIENT_ID} />)
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo Plan' }))
    fireEvent.change(screen.getByPlaceholderText('Ej. Plan Alternativo, Ortodoncia Invisible...'), {
      target: { value: '  Plan Local  ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Crear Plan' }))
    await waitFor(() => expect(screen.getByRole('button', { name: /Plan Local/ })).toBeInTheDocument())
    expect(mockedActions.createTreatmentPlan).not.toHaveBeenCalled()
    expect(screen.getByText('No hay prestaciones en este plan')).toBeInTheDocument()
    expect(screen.queryByText('Resina compuesta de prueba')).not.toBeInTheDocument()
  })

  it('adds an item through the modal action, updates state and financials, and surfaces rejection feedback', async () => {
    const activePlan = plan({ id: 'plan-add', name: 'Plan Activo', is_primary: true, items: [] })
    const expectedPayload = {
      procedure_id: 'proc-1',
      procedure_name: 'Prestación sintética',
      category: 'operatoria' as const,
      tooth_number: 16,
      surfaces: ['O' as const],
      area_type: 'surface' as const,
      area_value: null,
      price: 50,
      discount_percent: 0,
      discount_amount: 0,
      notes: null,
    }
    const persistedItem = item({
      id: 'item-persisted', plan_id: 'plan-add', procedure_id: 'proc-1',
      procedure_name: 'Prestación sintética', category: 'operatoria', area_type: 'surface',
      tooth_number: 16, surfaces: ['O'], price: 50, discount_percent: 0, discount_amount: 0,
      final_price: 50, notes: null,
    })
    mockedActions.addPlanItem
      .mockResolvedValueOnce(persistedItem)
      .mockRejectedValueOnce(new Error('No se pudo agregar la prestación'))

    render(
      <TreatmentPlanManager
        initialPlans={[activePlan]}
        patientId={PATIENT_ID}
        slug={SLUG}
        catalogProcedures={[catalogProcedure()]}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Agregar Prestación' }))
    expect(screen.getByText('Agregar Prestación al Presupuesto')).toBeInTheDocument()
    const modal = screen.getByText('Agregar Prestación al Presupuesto').closest('.fixed') as HTMLElement
    fireEvent.click(within(modal).getByRole('button', { name: 'Agregar Prestación' }))

    await waitFor(() => expect(mockedActions.addPlanItem).toHaveBeenCalledExactlyOnceWith(
      'plan-add', expectedPayload, SLUG
    ))
    await waitFor(() => expect(screen.queryByText('Agregar Prestación al Presupuesto')).not.toBeInTheDocument())
    expect(screen.getByText('Prestación sintética')).toBeInTheDocument()
    expect(screen.getAllByText(formatCurrency(50)).length).toBeGreaterThan(0)
    expect(screen.getByText('Prestación agregada al presupuesto con éxito')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Agregar Prestación' }))
    const errorModal = screen.getByText('Agregar Prestación al Presupuesto').closest('.fixed') as HTMLElement
    fireEvent.click(within(errorModal).getByRole('button', { name: 'Agregar Prestación' }))
    await waitFor(() => expect(mockedActions.addPlanItem).toHaveBeenCalledTimes(2))
    expect(mockedActions.addPlanItem).toHaveBeenNthCalledWith(2, 'plan-add', expectedPayload, SLUG)
    await waitFor(() => expect(screen.getAllByText('No se pudo agregar la prestación').length).toBeGreaterThan(0))
    expect(screen.getByText('Agregar Prestación al Presupuesto')).toBeInTheDocument()
  })

  it('edits discounts, cancels/status and deletes items through slug actions with in-memory updates and error feedback', async () => {
    const baseItem = item({
      id: 'item-1', plan_id: 'plan-test', procedure_name: 'Prestación con descuento',
    })
    const activePlan = plan({ id: 'plan-test', name: 'Plan de prueba', is_primary: true, items: [baseItem] })
    const discountedItem = item({
      ...baseItem, discount_percent: 35, discount_amount: 42, final_price: 78,
    })
    const cancelledItem = item({
      ...discountedItem, status: 'cancelled', completed_at: null,
    })
    mockedActions.updateItemDiscount
      .mockRejectedValueOnce(new Error('No se pudo actualizar descuento'))
      .mockResolvedValueOnce(discountedItem)
    mockedActions.updateItemStatus
      .mockRejectedValueOnce(new Error('No se pudo cancelar'))
      .mockResolvedValueOnce(cancelledItem)
    mockedActions.deletePlanItem
      .mockRejectedValueOnce(new Error('No se pudo eliminar prestación'))
      .mockResolvedValueOnce({ success: true })
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)

    render(<TreatmentPlanManager initialPlans={[activePlan]} patientId={PATIENT_ID} slug={SLUG} />)

    fireEvent.click(screen.getByTitle('Hacer clic para editar descuento'))
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '35' } })
    fireEvent.click(screen.getByRole('button', { name: '✓' }))
    await waitFor(() => expect(mockedActions.updateItemDiscount).toHaveBeenCalledExactlyOnceWith(
      'item-1', 35, undefined, SLUG
    ))
    await waitFor(() => expect(screen.getAllByText('No se pudo actualizar descuento').length).toBeGreaterThan(0))
    expect(screen.getByText(`25% (-${formatCurrency(30)})`)).toBeInTheDocument()

    fireEvent.click(screen.getByTitle('Hacer clic para editar descuento'))
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '35' } })
    fireEvent.click(screen.getByRole('button', { name: '✓' }))
    await waitFor(() => expect(mockedActions.updateItemDiscount).toHaveBeenCalledTimes(2))
    expect(mockedActions.updateItemDiscount).toHaveBeenNthCalledWith(2, 'item-1', 35, undefined, SLUG)
    await waitFor(() => expect(screen.getByText(`35% (-${formatCurrency(42)})`)).toBeInTheDocument())
    expect(screen.getAllByText(formatCurrency(78)).length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(mockedActions.updateItemStatus).toHaveBeenCalledExactlyOnceWith(
      'item-1', 'cancelled', undefined, SLUG
    ))
    await waitFor(() => expect(screen.getAllByText('No se pudo cancelar').length).toBeGreaterThan(0))
    expect(screen.getByText('Pendiente')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(mockedActions.updateItemStatus).toHaveBeenCalledTimes(2))
    expect(mockedActions.updateItemStatus).toHaveBeenNthCalledWith(2, 'item-1', 'cancelled', undefined, SLUG)
    await waitFor(() => expect(screen.getByText('Cancelado')).toBeInTheDocument())

    fireEvent.click(screen.getByTitle('Eliminar prestación'))
    await waitFor(() => expect(mockedActions.deletePlanItem).toHaveBeenCalledExactlyOnceWith('item-1', SLUG))
    await waitFor(() => expect(screen.getAllByText('No se pudo eliminar prestación').length).toBeGreaterThan(0))
    expect(screen.getByText('Prestación con descuento')).toBeInTheDocument()

    fireEvent.click(screen.getByTitle('Eliminar prestación'))
    await waitFor(() => expect(mockedActions.deletePlanItem).toHaveBeenCalledTimes(2))
    expect(mockedActions.deletePlanItem).toHaveBeenNthCalledWith(2, 'item-1', SLUG)
    await waitFor(() => expect(screen.getByText('No hay prestaciones en este plan')).toBeInTheDocument())
    expect(screen.getByText('Prestación eliminada del plan')).toBeInTheDocument()
    expect(confirmSpy).toHaveBeenCalledTimes(2)
  })

  it('records payments with slug, updates paid and balance, and surfaces rejection feedback', async () => {
    const activePlan = plan({
      id: 'plan-pay', name: 'Plan Pago', is_primary: true,
      items: [item({ id: 'item-pay', plan_id: 'plan-pay' })], paid: 20,
    })
    mockedActions.recordPlanPayment
      .mockResolvedValueOnce({ total_paid: 50, balance: 40 })
      .mockRejectedValueOnce(new Error('Pago rechazado'))

    render(<TreatmentPlanManager initialPlans={[activePlan]} patientId={PATIENT_ID} slug={SLUG} />)
    expect(screen.getAllByText(formatCurrency(20)).length).toBeGreaterThan(0)
    expect(screen.getAllByText(formatCurrency(70)).length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: /Registrar Abono \/ Pago/ }))
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '50' } })
    fireEvent.click(screen.getByRole('button', { name: 'OK' }))
    await waitFor(() => expect(mockedActions.recordPlanPayment).toHaveBeenCalledExactlyOnceWith(
      'plan-pay', 50, SLUG
    ))
    await waitFor(() => expect(screen.getAllByText(formatCurrency(50)).length).toBeGreaterThan(0))
    expect(screen.getAllByText(formatCurrency(40)).length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: /Registrar Abono \/ Pago/ }))
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '80' } })
    fireEvent.click(screen.getByRole('button', { name: 'OK' }))
    await waitFor(() => expect(mockedActions.recordPlanPayment).toHaveBeenCalledTimes(2))
    expect(mockedActions.recordPlanPayment).toHaveBeenNthCalledWith(2, 'plan-pay', 80, SLUG)
    await waitFor(() => expect(screen.getAllByText('Pago rechazado').length).toBeGreaterThan(0))
    expect(screen.getAllByText(formatCurrency(50)).length).toBeGreaterThan(0)
    expect(screen.getAllByText(formatCurrency(40)).length).toBeGreaterThan(0)
  })

  it('sets primary and deletes plans through slug actions and disables mutating controls when read-only', async () => {
    const planA = plan({
      id: 'plan-a', name: 'Plan A', is_primary: true,
      items: [item({ id: 'item-a', plan_id: 'plan-a', procedure_name: 'Prestación plan A' })],
    })
    const planB = plan({
      id: 'plan-b', name: 'Plan B', is_primary: false,
      items: [item({ id: 'item-b', plan_id: 'plan-b', procedure_name: 'Prestación plan B' })],
    })
    mockedActions.setPrimaryPlan.mockResolvedValueOnce({ success: true })
    mockedActions.deleteTreatmentPlan.mockResolvedValueOnce({ success: true })
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)

    const { unmount } = render(
      <TreatmentPlanManager initialPlans={[planA, planB]} patientId={PATIENT_ID} slug={SLUG} />
    )
    fireEvent.click(screen.getByRole('button', { name: /Plan B/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Hacer Principal' }))
    await waitFor(() => expect(mockedActions.setPrimaryPlan).toHaveBeenCalledExactlyOnceWith(
      'plan-b', PATIENT_ID, SLUG
    ))
    await waitFor(() => expect(screen.getByRole('button', { name: /Plan B/ }).textContent).toContain('Principal'))
    expect(screen.getByRole('button', { name: /Plan A/ }).textContent).not.toContain('Principal')
    expect(screen.queryByRole('button', { name: 'Hacer Principal' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByTitle('Eliminar este plan'))
    expect(confirmSpy).toHaveBeenCalledExactlyOnceWith('¿Deseas eliminar este plan de tratamiento y todas sus prestaciones?')
    expect(mockedActions.deleteTreatmentPlan).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTitle('Eliminar este plan'))
    await waitFor(() => expect(mockedActions.deleteTreatmentPlan).toHaveBeenCalledExactlyOnceWith(
      'plan-b', SLUG
    ))
    await waitFor(() => expect(screen.queryByRole('button', { name: /Plan B/ })).not.toBeInTheDocument())
    expect(screen.getByText('Prestación plan A')).toBeInTheDocument()
    expect(screen.queryByText('Prestación plan B')).not.toBeInTheDocument()
    expect(screen.queryByTitle('Eliminar este plan')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hacer Principal' })).toBeInTheDocument()
    unmount()

    render(
      <TreatmentPlanManager
        initialPlans={[planA, planB]}
        patientId={PATIENT_ID}
        slug={SLUG}
        isReadOnly
      />
    )
    expect(screen.queryByRole('button', { name: 'Nuevo Plan' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Agregar Prestación' })).toBeDisabled()
    expect(screen.getByTitle('Hacer clic para editar descuento')).toBeDisabled()
    expect(screen.getByTitle('Opciones de estado')).toBeDisabled()
    expect(screen.getByTitle('Eliminar prestación')).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: /Plan B/ }))
    expect(screen.queryByRole('button', { name: 'Hacer Principal' })).not.toBeInTheDocument()
    expect(screen.queryByTitle('Eliminar este plan')).not.toBeInTheDocument()
  })

  it('forwards pending item evolution to onEvolveItem without completing the item itself', () => {
    const pendingItem = item({
      id: 'item-evolve', plan_id: 'plan-evolve', procedure_name: 'Prestación a evolucionar',
    })
    const activePlan = plan({
      id: 'plan-evolve', name: 'Plan Evolución', is_primary: true, items: [pendingItem],
    })
    const onEvolveItem = vi.fn()

    render(
      <TreatmentPlanManager
        initialPlans={[activePlan]}
        patientId={PATIENT_ID}
        slug={SLUG}
        onEvolveItem={onEvolveItem}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Evolucionar' }))
    expect(onEvolveItem).toHaveBeenCalledExactlyOnceWith(pendingItem, activePlan)
    expect(mockedActions.updateItemStatus).not.toHaveBeenCalled()
    expect(screen.getByText('Pendiente')).toBeInTheDocument()
    expect(screen.queryByText('Completado')).not.toBeInTheDocument()
  })

  it('notifies onActivePlanChange on initial active selection and when switching plans', () => {
    const primaryItem = item({ id: 'item-callback-primary', plan_id: 'plan-callback-primary' })
    const secondaryItem = item({ id: 'item-callback-secondary', plan_id: 'plan-callback-secondary' })
    const primaryPlan = plan({
      id: 'plan-callback-primary',
      name: 'Plan Callback Principal',
      is_primary: true,
      items: [primaryItem],
    })
    const secondaryPlan = plan({
      id: 'plan-callback-secondary',
      name: 'Plan Callback Alternativo',
      is_primary: false,
      items: [secondaryItem],
    })
    const onActivePlanChange = vi.fn()

    render(
      <TreatmentPlanManager
        initialPlans={[secondaryPlan, primaryPlan]}
        patientId={PATIENT_ID}
        slug={SLUG}
        onActivePlanChange={onActivePlanChange}
      />
    )

    expect(onActivePlanChange).toHaveBeenCalledTimes(1)
    expect(onActivePlanChange).toHaveBeenLastCalledWith(primaryPlan)

    fireEvent.click(screen.getByRole('button', { name: /Plan Callback Alternativo/ }))

    expect(onActivePlanChange).toHaveBeenCalledTimes(2)
    expect(onActivePlanChange).toHaveBeenLastCalledWith(secondaryPlan)
  })
})
