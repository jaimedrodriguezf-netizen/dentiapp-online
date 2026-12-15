import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type {
  ClinicalEvolution,
  TreatmentPlan,
  TreatmentPlanItem,
} from '@/types/treatment'
import type { DentalCatalogItem } from './treatmentPlanHelpers'
import { calculatePlanFinancials } from './treatmentPlanHelpers'
import {
  getTreatmentPlans,
  updateItemStatus,
} from '@/app/(tenant)/[slug]/odontology/treatments/actions'
import {
  evolveTreatmentItems,
  getPlanEvolutions,
} from '@/app/(tenant)/[slug]/odontology/evolution/actions'
import TreatmentPlanWorkspace from './TreatmentPlanWorkspace'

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

const SLUG = 'clinica-test'
const PATIENT_ID = 'patient-test'
const DOCTOR = { id: 'doctor-test', name: 'Dra. Prueba' }

const mockedTreatmentActions = {
  getTreatmentPlans: vi.mocked(getTreatmentPlans),
  updateItemStatus: vi.mocked(updateItemStatus),
}
const mockedEvolutionActions = {
  evolveTreatmentItems: vi.mocked(evolveTreatmentItems),
  getPlanEvolutions: vi.mocked(getPlanEvolutions),
}

// Synthetic public-contract fixtures; never used as live patient or catalog data.
function item(overrides: Partial<TreatmentPlanItem> = {}): TreatmentPlanItem {
  return {
    id: 'item-1',
    plan_id: 'plan-primary',
    procedure_id: 'proc-1',
    procedure_name: 'Resina compuesta de prueba',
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
    tenant_id: 'tenant-test',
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
    id: 'evolution-1',
    tenant_id: 'tenant-test',
    plan_id: 'plan-primary',
    patient_id: PATIENT_ID,
    item_ids: ['item-1'],
    date: '2026-02-15',
    doctor_id: DOCTOR.id,
    doctor_name: DOCTOR.name,
    notes: 'Nota clínica inicial de prueba',
    ...overrides,
  }
}

function catalogProcedure(): DentalCatalogItem {
  return {
    id: 'proc-1',
    code: 'TEST-01',
    name: 'Prestación sintética de catálogo',
    category: 'operatoria',
    base_price: 55,
    requires_tooth: true,
    requires_surfaces: true,
    applies_to_sextant: false,
    applies_to_arch: false,
    is_active: true,
  }
}

const fillEvolutionForm = (notes = '  Nota de evolución de prueba  ') => {
  fireEvent.change(screen.getByLabelText('Nota Clínica / Descripción del Procedimiento *'), {
    target: { value: notes },
  })
  fireEvent.change(screen.getByLabelText('Fecha de Atención *'), {
    target: { value: '2026-02-15' },
  })
}

const submitEvolution = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar Evolución' }))
}

beforeEach(() => {
  for (const mock of [
    ...Object.values(mockedTreatmentActions),
    ...Object.values(mockedEvolutionActions),
  ]) {
    mock.mockReset()
  }
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('TreatmentPlanWorkspace integration presentation', () => {
  it('renders manager plan data, active plan odontogram items and initial evolution history', () => {
    const pendingItem = item()
    const primaryPlan = plan({ items: [pendingItem] })
    const secondaryPlan = plan({
      id: 'plan-secondary',
      name: 'Plan Alternativo',
      is_primary: false,
      items: [item({ id: 'item-secondary', plan_id: 'plan-secondary', tooth_number: 21 })],
    })
    const initialEvolution = evolution()

    render(
      <TreatmentPlanWorkspace
        patientId={PATIENT_ID}
        slug={SLUG}
        initialPlans={[secondaryPlan, primaryPlan]}
        initialEvolutions={[initialEvolution]}
        catalogProcedures={[catalogProcedure()]}
        currentDoctor={DOCTOR}
      />
    )

    expect(screen.getByRole('button', { name: /Plan Principal/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Plan Alternativo/ })).toBeInTheDocument()
    expect(screen.getByText('Resumen Financiero del Plan')).toBeInTheDocument()
    expect(screen.getByText('Canasta de Prestaciones Presupuestadas')).toBeInTheDocument()
    expect(screen.getAllByText(pendingItem.procedure_name).length).toBeGreaterThan(0)
    expect(screen.getByTestId('tooth-16-surface-O')).toHaveAttribute('fill', 'hsl(353, 98%, 41%)')
    expect(screen.getByTestId('tooth-21-surface-O')).toHaveAttribute('fill', 'hsl(0, 0%, 90%)')
    expect(screen.getByText(initialEvolution.notes)).toBeInTheDocument()
    expect(screen.getByText('Historial de Evoluciones Clínicas')).toBeInTheDocument()
    expect(mockedEvolutionActions.getPlanEvolutions).not.toHaveBeenCalled()
  })

  it('opens EvolveItemModal for the clicked pending item without calling updateItemStatus', () => {
    const pendingItem = item()
    const activePlan = plan({ items: [pendingItem] })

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

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Evolucionar' }))

    const dialog = screen.getByRole('dialog', { name: 'Evolución Clínica de Prestaciones' })
    expect(dialog).toBeInTheDocument()
    expect(screen.getByText('Prestaciones a Realizar (1)')).toBeInTheDocument()
    expect(screen.getByText(pendingItem.procedure_name, { selector: '.font-medium' })).toBeInTheDocument()
    expect(screen.getByText('Pieza 16')).toBeInTheDocument()
    expect(screen.getByText('[O]')).toBeInTheDocument()
    expect(screen.getByLabelText('Odontólogo Tratante *')).toHaveValue(DOCTOR.name)
    expect(mockedTreatmentActions.updateItemStatus).not.toHaveBeenCalled()
  })

  it('submits evolution through evolveTreatmentItems, refreshes plans and evolutions, and reflects completed status in odontogram, table and history', async () => {
    const pendingItem = item()
    const activePlan = plan({ items: [pendingItem] })
    const completedItem = item({
      status: 'completed',
      completed_at: '2026-02-15T12:00:00.000Z',
      completed_by: DOCTOR.id,
    })
    const refreshedPlan = plan({ items: [completedItem] })
    const createdEvolution = evolution({
      id: 'evolution-created',
      notes: 'Nota de evolución registrada',
    })

    mockedEvolutionActions.evolveTreatmentItems.mockResolvedValue({
      success: true,
      evolution: createdEvolution,
      updatedItemIds: [pendingItem.id],
    })
    mockedTreatmentActions.getTreatmentPlans.mockResolvedValue([refreshedPlan])
    mockedEvolutionActions.getPlanEvolutions.mockResolvedValue({
      success: true,
      data: [createdEvolution],
    })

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

    fireEvent.click(screen.getByRole('button', { name: 'Evolucionar' }))
    fillEvolutionForm()
    submitEvolution()

    await waitFor(() => expect(mockedEvolutionActions.evolveTreatmentItems).toHaveBeenCalledExactlyOnceWith({
      planId: activePlan.id,
      patientId: PATIENT_ID,
      itemIds: [pendingItem.id],
      notes: 'Nota de evolución de prueba',
      doctor: DOCTOR,
      date: '2026-02-15',
      complications: null,
      materials: null,
      slug: SLUG,
    }))
    await waitFor(() => expect(mockedTreatmentActions.getTreatmentPlans).toHaveBeenCalledExactlyOnceWith(
      PATIENT_ID,
      SLUG
    ))
    await waitFor(() => expect(mockedEvolutionActions.getPlanEvolutions).toHaveBeenCalledExactlyOnceWith(
      activePlan.id
    ))

    await waitFor(() => {
      expect(screen.getByTestId('tooth-16-surface-O')).toHaveAttribute('fill', 'hsl(212, 70%, 50%)')
    })
    expect(screen.getAllByText('Realizado').length).toBeGreaterThan(0)
    expect(screen.queryByText('Pendiente')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Evolucionar' })).not.toBeInTheDocument()
    expect(screen.getByText(createdEvolution.notes)).toBeInTheDocument()
    expect(mockedTreatmentActions.updateItemStatus).not.toHaveBeenCalled()
  })

  it('shows the modal error and does not refresh or complete when evolution fails', async () => {
    const pendingItem = item()
    const activePlan = plan({ items: [pendingItem] })

    mockedEvolutionActions.evolveTreatmentItems.mockResolvedValue({
      success: false,
      error: 'No se pudo registrar la evolución de prueba',
    })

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

    fireEvent.click(screen.getByRole('button', { name: 'Evolucionar' }))
    fillEvolutionForm()
    submitEvolution()

    expect(await screen.findByText('No se pudo registrar la evolución de prueba')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(mockedTreatmentActions.getTreatmentPlans).not.toHaveBeenCalled()
    expect(mockedEvolutionActions.getPlanEvolutions).not.toHaveBeenCalled()
    expect(mockedTreatmentActions.updateItemStatus).not.toHaveBeenCalled()
    expect(screen.getByTestId('tooth-16-surface-O')).toHaveAttribute('fill', 'hsl(353, 98%, 41%)')
    expect(screen.getByText('Pendiente')).toBeInTheDocument()
  })

  it('switches the odontogram items and loads that plan evolutions when the active plan changes', async () => {
    const primaryItem = item()
    const secondaryItem = item({
      id: 'item-secondary',
      plan_id: 'plan-secondary',
      procedure_name: 'Resina del plan alternativo',
      tooth_number: 21,
    })
    const primaryPlan = plan({ items: [primaryItem] })
    const secondaryPlan = plan({
      id: 'plan-secondary',
      name: 'Plan Alternativo',
      is_primary: false,
      items: [secondaryItem],
    })
    const secondaryEvolution = evolution({
      id: 'evolution-secondary',
      plan_id: 'plan-secondary',
      item_ids: [secondaryItem.id],
      notes: 'Nota de evolución del plan alternativo',
    })

    mockedEvolutionActions.getPlanEvolutions.mockResolvedValue({
      success: true,
      data: [secondaryEvolution],
    })

    render(
      <TreatmentPlanWorkspace
        patientId={PATIENT_ID}
        slug={SLUG}
        initialPlans={[primaryPlan, secondaryPlan]}
        initialEvolutions={[evolution()]}
        catalogProcedures={[catalogProcedure()]}
        currentDoctor={DOCTOR}
      />
    )

    expect(screen.getByTestId('tooth-16-surface-O')).toHaveAttribute('fill', 'hsl(353, 98%, 41%)')
    expect(screen.getByTestId('tooth-21-surface-O')).toHaveAttribute('fill', 'hsl(0, 0%, 90%)')

    fireEvent.click(screen.getByRole('button', { name: /Plan Alternativo/ }))

    await waitFor(() => expect(mockedEvolutionActions.getPlanEvolutions).toHaveBeenCalledExactlyOnceWith(
      'plan-secondary'
    ))
    await waitFor(() => expect(screen.getByText('Nota de evolución del plan alternativo')).toBeInTheDocument())
    expect(screen.getAllByText(secondaryItem.procedure_name).length).toBeGreaterThan(0)
    expect(screen.getByTestId('tooth-16-surface-O')).toHaveAttribute('fill', 'hsl(0, 0%, 90%)')
    expect(screen.getByTestId('tooth-21-surface-O')).toHaveAttribute('fill', 'hsl(353, 98%, 41%)')
    expect(screen.queryByText('Nota clínica inicial de prueba')).not.toBeInTheDocument()
  })

  it('surfaces refresh errors after a successful evolution instead of swallowing them', async () => {
    const pendingItem = item()
    const activePlan = plan({ items: [pendingItem] })
    const createdEvolution = evolution({ id: 'evolution-created', notes: 'Nota de evolución registrada' })

    mockedEvolutionActions.evolveTreatmentItems.mockResolvedValue({
      success: true,
      evolution: createdEvolution,
      updatedItemIds: [pendingItem.id],
    })
    mockedTreatmentActions.getTreatmentPlans.mockRejectedValue(
      new Error('No se pudieron recargar los planes de prueba')
    )
    mockedEvolutionActions.getPlanEvolutions.mockResolvedValue({
      success: false,
      data: [],
      error: 'No se pudieron recargar las evoluciones de prueba',
    })

    render(
      <TreatmentPlanWorkspace
        patientId={PATIENT_ID}
        slug={SLUG}
        initialPlans={[activePlan]}
        initialEvolutions={[]}
        catalogProcedures={[]}
        currentDoctor={DOCTOR}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Evolucionar' }))
    fillEvolutionForm()
    submitEvolution()

    expect(await screen.findByText('No se pudieron recargar los planes de prueba')).toBeInTheDocument()
    expect(screen.getByText('No se pudieron recargar las evoluciones de prueba')).toBeInTheDocument()
  })

  it('passes catalog procedures through to the manager add-item modal', () => {
    const activePlan = plan({ items: [] })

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

    fireEvent.click(screen.getByRole('button', { name: 'Agregar Prestación' }))

    expect(screen.getByRole('option', {
      name: /\[TEST-01\] Prestación sintética de catálogo/,
    })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /\[RES-01\]/ })).not.toBeInTheDocument()
  })
})
