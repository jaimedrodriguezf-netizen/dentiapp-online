import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type {
  ClinicalEvolution,
  TreatmentPlan,
  TreatmentPlanItem,
} from '@/types/treatment'
import type { DentalCatalogItem } from './treatmentPlanHelpers'
import { calculatePlanFinancials } from './treatmentPlanHelpers'
import {
  getTreatmentPlans,
  addPlanItem,
  updateItemStatus,
} from '@/app/(tenant)/[slug]/odontology/treatments/actions'
import {
  evolveTreatmentItems,
  getPlanEvolutions,
} from '@/app/(tenant)/[slug]/odontology/evolution/actions'
import TreatmentPlanWorkspace from './TreatmentPlanWorkspace'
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
  getTreatmentPlans: vi.fn(),
}))
vi.mock('@/app/(tenant)/[slug]/odontology/evolution/actions', () => ({
  evolveTreatmentItems: vi.fn(),
  getPlanEvolutions: vi.fn(),
}))

const SLUG = 'clinica-probe'
const PATIENT_ID = 'patient-probe'
const DOCTOR = { id: 'doctor-probe', name: 'Dra. Sonda' }
const RED = 'hsl(353, 98%, 41%)'
const BLUE = 'hsl(212, 70%, 50%)'
const GRAY = 'hsl(0, 0%, 90%)'

const mocked = {
  getTreatmentPlans: vi.mocked(getTreatmentPlans),
  addPlanItem: vi.mocked(addPlanItem),
  updateItemStatus: vi.mocked(updateItemStatus),
  evolveTreatmentItems: vi.mocked(evolveTreatmentItems),
  getPlanEvolutions: vi.mocked(getPlanEvolutions),
}

function item(overrides: Partial<TreatmentPlanItem> = {}): TreatmentPlanItem {
  return {
    id: 'item-1',
    plan_id: 'plan-primary',
    procedure_id: 'proc-1',
    procedure_name: 'Resina de sonda',
    category: 'operatoria',
    area_type: 'surface',
    tooth_number: 16,
    surfaces: ['O'],
    price: 100,
    discount_percent: 0,
    discount_amount: 0,
    final_price: 100,
    status: 'pending',
    ...overrides,
  }
}

function plan(
  overrides: Partial<TreatmentPlan> & { items?: TreatmentPlanItem[]; paid?: number } = {}
): TreatmentPlan {
  const { items = [], paid = 0, ...rest } = overrides
  return {
    id: 'plan-primary',
    tenant_id: 'tenant-probe',
    patient_id: PATIENT_ID,
    name: 'Plan Principal',
    status: 'in_progress',
    is_primary: true,
    items,
    ...calculatePlanFinancials(items, paid),
    ...rest,
  }
}

function evolution(overrides: Partial<ClinicalEvolution> = {}): ClinicalEvolution {
  return {
    id: 'evo-1',
    tenant_id: 'tenant-probe',
    plan_id: 'plan-primary',
    patient_id: PATIENT_ID,
    item_ids: ['item-1'],
    date: '2026-03-02',
    doctor_id: DOCTOR.id,
    doctor_name: DOCTOR.name,
    notes: 'Nota de sonda',
    ...overrides,
  }
}

function catalogProcedure(): DentalCatalogItem {
  return {
    id: 'proc-1',
    code: 'SONDA-01',
    name: 'Prestación de sonda',
    category: 'operatoria',
    base_price: 55,
    requires_tooth: true,
    requires_surfaces: true,
    applies_to_sextant: false,
    applies_to_arch: false,
    is_active: true,
  }
}

function fillEvolution(notes = 'Nota clínica de sonda') {
  fireEvent.change(screen.getByLabelText('Nota Clínica / Descripción del Procedimiento *'), {
    target: { value: notes },
  })
  fireEvent.change(screen.getByLabelText('Fecha de Atención *'), {
    target: { value: '2026-03-02' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar Evolución' }))
}

beforeEach(() => {
  for (const mock of Object.values(mocked)) mock.mockReset()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('T31 workspace integration probes', () => {
  it('opens the evolution modal for the clicked item with doctor identity and never calls updateItemStatus', () => {
    const pending = item()
    render(
      <TreatmentPlanWorkspace
        patientId={PATIENT_ID}
        slug={SLUG}
        initialPlans={[plan({ items: [pending] })]}
        initialEvolutions={[]}
        catalogProcedures={[catalogProcedure()]}
        currentDoctor={DOCTOR}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Evolucionar' }))
    expect(screen.getByRole('dialog', { name: 'Evolución Clínica de Prestaciones' })).toBeInTheDocument()
    expect(screen.getByText('Pieza 16')).toBeInTheDocument()
    expect(screen.getByText('[O]')).toBeInTheDocument()
    expect(screen.getByLabelText('Odontólogo Tratante *')).toHaveValue(DOCTOR.name)
    expect(mocked.evolveTreatmentItems).not.toHaveBeenCalled()
    expect(mocked.updateItemStatus).not.toHaveBeenCalled()
  })

  it('evolves through evolveTreatmentItems, refreshes plans and evolutions, closes modal and shows completed blue', async () => {
    const pending = item()
    const completed = item({
      status: 'completed',
      completed_at: '2026-03-02T10:00:00.000Z',
      completed_by: DOCTOR.id,
    })
    const createdEvolution = evolution({ id: 'evo-created', notes: 'Evolución registrada' })

    mocked.evolveTreatmentItems.mockResolvedValue({
      success: true,
      evolution: createdEvolution,
      updatedItemIds: [pending.id],
    })
    mocked.getTreatmentPlans.mockResolvedValue([plan({ items: [completed] })])
    mocked.getPlanEvolutions.mockResolvedValue({ success: true, data: [createdEvolution] })

    render(
      <TreatmentPlanWorkspace
        patientId={PATIENT_ID}
        slug={SLUG}
        initialPlans={[plan({ items: [pending] })]}
        initialEvolutions={[]}
        catalogProcedures={[catalogProcedure()]}
        currentDoctor={DOCTOR}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Evolucionar' }))
    fillEvolution()

    await waitFor(() =>
      expect(mocked.evolveTreatmentItems).toHaveBeenCalledExactlyOnceWith({
        planId: 'plan-primary',
        patientId: PATIENT_ID,
        itemIds: [pending.id],
        notes: 'Nota clínica de sonda',
        doctor: DOCTOR,
        date: '2026-03-02',
        complications: null,
        materials: null,
        slug: SLUG,
      })
    )
    await waitFor(() =>
      expect(mocked.getTreatmentPlans).toHaveBeenCalledExactlyOnceWith(PATIENT_ID, SLUG)
    )
    await waitFor(() =>
      expect(mocked.getPlanEvolutions).toHaveBeenCalledExactlyOnceWith('plan-primary')
    )
    await waitFor(() => {
      expect(screen.getByTestId('tooth-16-surface-O')).toHaveAttribute('fill', BLUE)
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getAllByText('Realizado').length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: 'Evolucionar' })).not.toBeInTheDocument()
    expect(screen.getByText('Evolución registrada')).toBeInTheDocument()
    expect(mocked.updateItemStatus).not.toHaveBeenCalled()
  })

  it('keeps the item pending and modal open with error, without refresh, when evolution fails', async () => {
    const pending = item()
    mocked.evolveTreatmentItems.mockResolvedValue({
      success: false,
      error: 'Fallo clínico de sonda',
    })

    render(
      <TreatmentPlanWorkspace
        patientId={PATIENT_ID}
        slug={SLUG}
        initialPlans={[plan({ items: [pending] })]}
        initialEvolutions={[]}
        catalogProcedures={[catalogProcedure()]}
        currentDoctor={DOCTOR}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Evolucionar' }))
    fillEvolution()

    expect(await screen.findByText('Fallo clínico de sonda')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(mocked.getTreatmentPlans).not.toHaveBeenCalled()
    expect(mocked.getPlanEvolutions).not.toHaveBeenCalled()
    expect(mocked.updateItemStatus).not.toHaveBeenCalled()
    expect(screen.getByTestId('tooth-16-surface-O')).toHaveAttribute('fill', RED)
    expect(screen.getByText('Pendiente')).toBeInTheDocument()
  })

  it('surfaces both refresh errors after a successful evolution', async () => {
    const pending = item()
    const createdEvolution = evolution({ id: 'evo-created' })
    mocked.evolveTreatmentItems.mockResolvedValue({
      success: true,
      evolution: createdEvolution,
      updatedItemIds: [pending.id],
    })
    mocked.getTreatmentPlans.mockRejectedValue(new Error('Planes no recargados'))
    mocked.getPlanEvolutions.mockResolvedValue({
      success: false,
      data: [],
      error: 'Evoluciones no recargadas',
    })

    render(
      <TreatmentPlanWorkspace
        patientId={PATIENT_ID}
        slug={SLUG}
        initialPlans={[plan({ items: [pending] })]}
        initialEvolutions={[]}
        catalogProcedures={[]}
        currentDoctor={DOCTOR}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Evolucionar' }))
    fillEvolution()

    expect(await screen.findByText('Planes no recargados')).toBeInTheDocument()
    expect(screen.getByText('Evoluciones no recargadas')).toBeInTheDocument()
  })

  it('switches odontogram and evolutions when the active plan changes', async () => {
    const primaryItem = item()
    const secondaryItem = item({
      id: 'item-secondary',
      plan_id: 'plan-secondary',
      procedure_name: 'Resina alternativa de sonda',
      tooth_number: 21,
    })
    const secondaryEvolution = evolution({
      id: 'evo-secondary',
      plan_id: 'plan-secondary',
      item_ids: ['item-secondary'],
      notes: 'Nota del plan alternativo',
    })
    mocked.getPlanEvolutions.mockResolvedValue({ success: true, data: [secondaryEvolution] })

    render(
      <TreatmentPlanWorkspace
        patientId={PATIENT_ID}
        slug={SLUG}
        initialPlans={[
          plan({ items: [primaryItem] }),
          plan({
            id: 'plan-secondary',
            name: 'Plan Alternativo',
            is_primary: false,
            items: [secondaryItem],
          }),
        ]}
        initialEvolutions={[evolution()]}
        catalogProcedures={[catalogProcedure()]}
        currentDoctor={DOCTOR}
      />
    )

    expect(screen.getByTestId('tooth-16-surface-O')).toHaveAttribute('fill', RED)
    expect(screen.getByTestId('tooth-21-surface-O')).toHaveAttribute('fill', GRAY)
    fireEvent.click(screen.getByRole('button', { name: /Plan Alternativo/ }))

    await waitFor(() =>
      expect(mocked.getPlanEvolutions).toHaveBeenCalledExactlyOnceWith('plan-secondary')
    )
    expect(await screen.findByText('Nota del plan alternativo')).toBeInTheDocument()
    expect(screen.getByTestId('tooth-16-surface-O')).toHaveAttribute('fill', GRAY)
    expect(screen.getByTestId('tooth-21-surface-O')).toHaveAttribute('fill', RED)
    expect(screen.queryByText('Nota de sonda')).not.toBeInTheDocument()
  })

  it('shows a refresh error instead of leaving stale data when plan switch evolution loading fails', async () => {
    const primaryItem = item()
    const secondaryItem = item({
      id: 'item-secondary',
      plan_id: 'plan-secondary',
      procedure_name: 'Resina alternativa de sonda',
      tooth_number: 21,
    })
    mocked.getPlanEvolutions.mockResolvedValue({
      success: false,
      data: [],
      error: 'Historial alternativo caído',
    })

    render(
      <TreatmentPlanWorkspace
        patientId={PATIENT_ID}
        slug={SLUG}
        initialPlans={[
          plan({ items: [primaryItem] }),
          plan({
            id: 'plan-secondary',
            name: 'Plan Alternativo',
            is_primary: false,
            items: [secondaryItem],
          }),
        ]}
        initialEvolutions={[evolution()]}
        catalogProcedures={[]}
        currentDoctor={DOCTOR}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: /Plan Alternativo/ }))
    expect(await screen.findByText('Historial alternativo caído')).toBeInTheDocument()
  })

  it('passes catalog procedures to the add-item modal', () => {
    render(
      <TreatmentPlanWorkspace
        patientId={PATIENT_ID}
        slug={SLUG}
        initialPlans={[plan({ items: [] })]}
        initialEvolutions={[]}
        catalogProcedures={[catalogProcedure()]}
        currentDoctor={DOCTOR}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Agregar Prestación' }))
    expect(
      screen.getByRole('option', { name: /\[SONDA-01\] Prestación de sonda/ })
    ).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /\[RES-01\]/ })).not.toBeInTheDocument()
  })

  it('updates the odontogram immediately when a pending item is added through the manager', async () => {
    const activePlan = plan({ id: 'plan-add', name: 'Plan Activo', is_primary: true, items: [] })
    const persisted = item({
      id: 'item-added',
      plan_id: 'plan-add',
      procedure_name: 'Prestación de sonda',
      tooth_number: 16,
      surfaces: ['O'],
      price: 55,
      final_price: 55,
    })
    mocked.addPlanItem.mockResolvedValue(persisted)

    render(
      <TreatmentPlanWorkspace
        patientId={PATIENT_ID}
        slug={SLUG}
        initialPlans={[activePlan]}
        initialEvolutions={[]}
        catalogProcedures={[catalogProcedure()]}
        currentDoctor={DOCTOR}
      />
    )

    expect(screen.getByTestId('tooth-16-surface-O')).toHaveAttribute('fill', GRAY)
    fireEvent.click(screen.getByRole('button', { name: 'Agregar Prestación' }))
    const modal = screen.getByText('Agregar Prestación al Presupuesto').closest('.fixed') as HTMLElement
    fireEvent.click(within(modal).getByRole('button', { name: 'Agregar Prestación' }))

    await waitFor(() =>
      expect(mocked.addPlanItem).toHaveBeenCalledExactlyOnceWith(
        'plan-add',
        {
          procedure_id: 'proc-1',
          procedure_name: 'Prestación de sonda',
          category: 'operatoria',
          tooth_number: 16,
          surfaces: ['O'],
          area_type: 'surface',
          area_value: null,
          price: 55,
          discount_percent: 0,
          discount_amount: 0,
          notes: null,
        },
        SLUG
      )
    )
    await waitFor(() => expect(screen.getByText('Prestación de sonda')).toBeInTheDocument())
    await waitFor(
      () => expect(screen.getByTestId('tooth-16-surface-O')).toHaveAttribute('fill', RED),
      { timeout: 1000 }
    )
  })

  it('keeps a non-primary plan active and shows its completed blue item after evolution refresh', async () => {
    const primaryPending = item({ id: 'item-primary', plan_id: 'plan-primary', procedure_name: 'Prestación primaria única' })
    const secondaryPending = item({
      id: 'item-secondary',
      plan_id: 'plan-secondary',
      procedure_name: 'Prestación secundaria única',
      tooth_number: 21,
    })
    const secondaryCompleted = item({
      ...secondaryPending,
      status: 'completed',
      completed_at: '2026-03-02T10:00:00.000Z',
      completed_by: DOCTOR.id,
    })
    const secondaryEvolution = evolution({
      id: 'evo-secondary-created',
      plan_id: 'plan-secondary',
      item_ids: [secondaryPending.id],
      notes: 'Secundaria evolucionada',
    })
    const primaryPlan = plan({
      id: 'plan-primary',
      name: 'Plan Principal',
      is_primary: true,
      items: [primaryPending],
    })
    const secondaryPlan = plan({
      id: 'plan-secondary',
      name: 'Plan Alternativo',
      is_primary: false,
      items: [secondaryPending],
    })
    const refreshedPrimary = plan({
      id: 'plan-primary',
      name: 'Plan Principal',
      is_primary: true,
      items: [primaryPending],
    })
    const refreshedSecondary = plan({
      id: 'plan-secondary',
      name: 'Plan Alternativo',
      is_primary: false,
      items: [secondaryCompleted],
    })

    mocked.getPlanEvolutions.mockImplementation(async (planId: string) =>
      planId === 'plan-secondary'
        ? { success: true, data: [secondaryEvolution] }
        : { success: true, data: [evolution({ id: 'evo-primary', notes: 'Nota primaria' })] }
    )
    mocked.evolveTreatmentItems.mockResolvedValue({
      success: true,
      evolution: secondaryEvolution,
      updatedItemIds: [secondaryPending.id],
    })
    mocked.getTreatmentPlans.mockResolvedValue([refreshedPrimary, refreshedSecondary])

    render(
      <TreatmentPlanWorkspace
        patientId={PATIENT_ID}
        slug={SLUG}
        initialPlans={[primaryPlan, secondaryPlan]}
        initialEvolutions={[evolution({ id: 'evo-primary', notes: 'Nota primaria' })]}
        catalogProcedures={[catalogProcedure()]}
        currentDoctor={DOCTOR}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: /Plan Alternativo/ }))
    await waitFor(() =>
      expect(mocked.getPlanEvolutions).toHaveBeenCalledExactlyOnceWith('plan-secondary')
    )
    expect(screen.getAllByText('Prestación secundaria única').length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: 'Evolucionar' }))
    fillEvolution('Secundaria realizada')

    await waitFor(() =>
      expect(mocked.evolveTreatmentItems).toHaveBeenCalledTimes(1)
    )
    await waitFor(() =>
      expect(mocked.getTreatmentPlans).toHaveBeenCalledExactlyOnceWith(PATIENT_ID, SLUG)
    )
    await waitFor(() => {
      expect(screen.getByTestId('tooth-21-surface-O')).toHaveAttribute('fill', BLUE)
    }, { timeout: 1000 })
    expect(screen.queryAllByText('Prestación primaria única')).toHaveLength(0)
    expect(screen.getAllByText('Prestación secundaria única').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Secundaria evolucionada').length).toBeGreaterThan(0)
  })
})

describe('T31 manager optional callback probes (S3/S5/S11)', () => {
  it('works unchanged when onActivePlanChange is omitted', () => {
    const primary = plan({
      items: [item({ id: 'item-primary', plan_id: 'plan-primary', procedure_name: 'Prestación primaria única' })],
    })
    const secondary = plan({
      id: 'plan-secondary', name: 'Plan Alternativo', is_primary: false,
      items: [item({ id: 'item-secondary', plan_id: 'plan-secondary', procedure_name: 'Prestación alternativa única' })],
    })
    render(<TreatmentPlanManager initialPlans={[primary, secondary]} patientId={PATIENT_ID} slug={SLUG} />)
    expect(screen.getAllByText('Prestación primaria única').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: /Plan Alternativo/ }))
    expect(screen.getAllByText('Prestación alternativa única').length).toBeGreaterThan(0)
    expect(screen.queryAllByText('Prestación primaria única')).toHaveLength(0)
  })

  it('invokes onActivePlanChange on initial selection and active plan id changes only', () => {
    const primary = plan({
      items: [item({ id: 'item-primary', plan_id: 'plan-primary', procedure_name: 'Prestación primaria única' })],
    })
    const secondary = plan({
      id: 'plan-secondary', name: 'Plan Alternativo', is_primary: false,
      items: [item({ id: 'item-secondary', plan_id: 'plan-secondary', procedure_name: 'Prestación alternativa única' })],
    })
    const onActivePlanChange = vi.fn()
    render(
      <TreatmentPlanManager
        initialPlans={[primary, secondary]}
        patientId={PATIENT_ID}
        slug={SLUG}
        onActivePlanChange={onActivePlanChange}
      />
    )
    expect(onActivePlanChange).toHaveBeenCalledTimes(1)
    expect(onActivePlanChange).toHaveBeenLastCalledWith(primary)
    fireEvent.click(screen.getByRole('button', { name: /Plan Principal/ }))
    expect(onActivePlanChange).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: /Plan Alternativo/ }))
    expect(onActivePlanChange).toHaveBeenCalledTimes(2)
    expect(onActivePlanChange).toHaveBeenLastCalledWith(secondary)
  })
})

describe('S12 financial denominator probe', () => {
  it('excludes cancelled items from progress while preserving all financial amounts', () => {
    const completed = (id: string) => item({ id, status: 'completed', price: 100, discount_amount: 0, final_price: 100 })
    const cancelled = item({ id: 'item-cancelled', status: 'cancelled', price: 50, discount_amount: 0, final_price: 50 })
    expect(calculatePlanFinancials([completed('c1'), completed('c2'), completed('c3'), cancelled], 250)).toEqual({
      subtotal: 350,
      total_discount: 0,
      total: 350,
      total_completed: 300,
      total_paid: 250,
      balance: 100,
      progress_percent: 100,
    })
    expect(calculatePlanFinancials([cancelled]).progress_percent).toBe(0)
    expect(calculatePlanFinancials([]).progress_percent).toBe(0)
  })
})
