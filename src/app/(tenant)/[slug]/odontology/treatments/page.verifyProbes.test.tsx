import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { ClinicalEvolution, TreatmentPlan } from '@/types/treatment'
import { calculatePlanFinancials } from '@/components/odontology/treatment/treatmentPlanHelpers'

const h = vi.hoisted(() => ({
  props: [] as any[],
  createClient: vi.fn(),
  notFound: vi.fn(),
  getTreatmentPlans: vi.fn(),
  getPlanEvolutions: vi.fn(),
}))

vi.mock('@/lib/supabase/server', () => ({ createClient: h.createClient }))
vi.mock('next/navigation', () => ({ notFound: h.notFound }))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: any) =>
    React.createElement('a', { href: String(href), ...rest }, children),
}))
vi.mock('@/components/odontology/treatment/TreatmentPlanWorkspace', () => ({
  default: (p: any) => {
    h.props.push(p)
    return React.createElement('div', { 'data-testid': 'workspace' })
  },
}))
vi.mock('@/app/(tenant)/[slug]/odontology/treatments/actions', () => ({ getTreatmentPlans: h.getTreatmentPlans }))
vi.mock('@/app/(tenant)/[slug]/odontology/evolution/actions', () => ({ getPlanEvolutions: h.getPlanEvolutions }))

import Page from './page'

const NOT_FOUND = new Error('NEXT_NOT_FOUND')
const SLUG = 'clinica-uno'
const USER_ID = 'user-1'
const TENANT_ID = 'tenant-1'
const PATIENT_ID = 'patient-1'

function query(result: any, singleResult?: any) {
  const calls: any[] = []
  const q: any = { calls }
  for (const m of ['select', 'eq', 'is', 'order', 'limit', 'or']) {
    q[m] = vi.fn((...args: any[]) => {
      calls.push([m, ...args])
      if (m === 'or') throw new Error('unsafe interpolated .or() used')
      return q
    })
  }
  q.maybeSingle = vi.fn(() => { calls.push(['maybeSingle']); return Promise.resolve(result) })
  q.single = vi.fn(() => { calls.push(['single']); return Promise.resolve(singleResult ?? result) })
  q.then = (res: any, rej: any) => Promise.resolve(result).then(res, rej)
  return q
}

function setup(o: any = {}) {
  const user = 'user' in o ? o.user : { id: USER_ID, email: 'dra@example.com', user_metadata: { full_name: 'Dra. Uno' } }
  const membership = 'membership' in o ? o.membership : { tenant_id: TENANT_ID, tenants: { id: TENANT_ID, slug: SLUG } }
  const membershipQ = query({ data: membership, error: null })
  const patientsQ = query(o.recent ?? { data: [], error: null }, o.patientLookup ?? { data: null, error: null })
  const tenantQ = query(o.tenantCatalog ?? { data: [], error: null })
  const globalQ = query(o.globalCatalog ?? { data: [], error: null })
  let catalogIdx = 0
  const from = vi.fn((table: string) => {
    if (table === 'tenant_members') return membershipQ
    if (table === 'patients') return patientsQ
    if (table === 'dental_procedures') return catalogIdx++ === 0 ? tenantQ : globalQ
    throw new Error(`Unexpected table: ${table}`)
  })
  h.createClient.mockResolvedValue({ auth: { getUser: vi.fn().mockResolvedValue({ data: { user }, error: null }) }, from })
  return { from, membershipQ, patientsQ, tenantQ, globalQ }
}

const patientRow = { id: PATIENT_ID, first_name: 'Ana', last_name: 'Pérez', cedula: '12345678', phone: '555' }

function plan(over: Partial<TreatmentPlan> = {}): TreatmentPlan {
  return {
    id: 'plan-1', tenant_id: TENANT_ID, patient_id: PATIENT_ID, name: 'Plan Principal',
    status: 'in_progress', is_primary: true, items: [],
    ...calculatePlanFinancials([], 0), ...over,
  }
}

function evolution(over: Partial<ClinicalEvolution> = {}): ClinicalEvolution {
  return {
    id: 'evo-1', tenant_id: TENANT_ID, plan_id: 'plan-1', patient_id: PATIENT_ID,
    item_ids: ['item-1'], date: '2026-03-01', doctor_id: USER_ID, doctor_name: 'Dra. Uno',
    notes: 'Nota clínica', ...over,
  }
}

const run = (search: any = {}) =>
  Page({ params: Promise.resolve({ slug: SLUG }), searchParams: Promise.resolve(search) })

beforeEach(() => {
  h.props.length = 0
  vi.clearAllMocks()
  h.notFound.mockImplementation(() => { throw NOT_FOUND })
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('T31 page guards and data wiring (S2-S5, S7, S11)', () => {
  it('returns notFound for unauthenticated, non-member and foreign-patient requests', async () => {
    let sb = setup({ user: null })
    await expect(run({ patientId: PATIENT_ID })).rejects.toBe(NOT_FOUND)
    expect(h.notFound).toHaveBeenCalledTimes(1)
    expect(sb.from).not.toHaveBeenCalled()

    h.notFound.mockClear()
    sb = setup({ membership: null })
    await expect(run({ patientId: PATIENT_ID })).rejects.toBe(NOT_FOUND)
    expect(sb.membershipQ.calls).toEqual([
      ['select', 'tenant_id, tenants!inner(id, slug)'], ['eq', 'user_id', USER_ID],
      ['eq', 'tenants.slug', SLUG], ['maybeSingle'],
    ])

    h.notFound.mockClear()
    sb = setup({ patientLookup: { data: null, error: { message: 'no rows' } } })
    await expect(run({ patientId: PATIENT_ID })).rejects.toBe(NOT_FOUND)
    expect(sb.patientsQ.calls).toEqual([
      ['select', 'id, first_name, last_name, cedula, phone'], ['eq', 'id', PATIENT_ID],
      ['eq', 'tenant_id', TENANT_ID], ['single'],
    ])
    expect(h.getTreatmentPlans).not.toHaveBeenCalled()
  })

  it('loads plans by slug, initial primary evolutions, deduped active tenant/global catalog and doctor identity', async () => {
    const secondary = plan({ id: 'plan-secondary', name: 'Plan Alternativo', is_primary: false })
    const primary = plan({ id: 'plan-primary', name: 'Plan Principal', is_primary: true })
    const initialEvo = evolution({ id: 'evo-initial', plan_id: 'plan-primary' })
    h.getTreatmentPlans.mockResolvedValue([secondary, primary])
    h.getPlanEvolutions.mockResolvedValue({ success: true, data: [initialEvo] })
    const row = {
      requires_tooth: false, requires_surfaces: false, applies_to_sextant: false,
      applies_to_arch: false, description: null, is_active: true, estimated_duration_min: null,
    }
    const sb = setup({
      patientLookup: { data: patientRow, error: null },
      tenantCatalog: { data: [
        { ...row, id: 't1', tenant_id: TENANT_ID, code: 'RES-01', name: 'Resina Local', category: 'operatoria', base_price: '75.5', estimated_duration_min: '45', requires_tooth: true, requires_surfaces: true },
        { ...row, id: 't2', tenant_id: TENANT_ID, code: 'DUP-01', name: 'Local Gana', category: 'operatoria', base_price: 10 },
        { ...row, id: 't3', tenant_id: TENANT_ID, code: 'OFF-01', name: 'Local Inactiva', category: 'operatoria', base_price: 20, is_active: false },
        { ...row, id: 't4', tenant_id: 'other-tenant', code: 'FOREIGN', name: 'Otro Tenant', category: 'operatoria', base_price: 30 },
      ], error: null },
      globalCatalog: { data: [
        { ...row, id: 'g1', tenant_id: null, code: 'RES-01', name: 'Global Duplicada', category: 'operatoria', base_price: 50 },
        { ...row, id: 'g2', tenant_id: null, code: 'DUP-01', name: 'Global Pierde', category: 'operatoria', base_price: 15 },
        { ...row, id: 'g3', tenant_id: null, code: 'FLU-01', name: 'Flúor Global', category: 'prevencion', base_price: '25', applies_to_arch: true, description: 'Barniz' },
        { ...row, id: 'g4', tenant_id: null, code: 'OFF-G', name: 'Global Inactiva', category: 'prevencion', base_price: 5, is_active: false },
      ], error: null },
    })
    render(await run({ patientId: PATIENT_ID }))

    expect(h.getTreatmentPlans).toHaveBeenCalledExactlyOnceWith(PATIENT_ID, SLUG)
    expect(h.getPlanEvolutions).toHaveBeenCalledExactlyOnceWith('plan-primary')
    expect(sb.tenantQ.calls).toEqual([
      ['select', '*'], ['eq', 'is_active', true], ['eq', 'tenant_id', TENANT_ID], ['order', 'name', { ascending: true }],
    ])
    expect(sb.globalQ.calls).toEqual([
      ['select', '*'], ['eq', 'is_active', true], ['is', 'tenant_id', null], ['order', 'name', { ascending: true }],
    ])
    expect(sb.tenantQ.calls.some((c: any[]) => c[0] === 'or')).toBe(false)
    expect(sb.globalQ.calls.some((c: any[]) => c[0] === 'or')).toBe(false)
    expect(h.props).toHaveLength(1)
    const p = h.props[0]
    expect(p).toMatchObject({
      patientId: PATIENT_ID, slug: SLUG, initialPlans: [secondary, primary],
      initialEvolutions: [initialEvo], currentDoctor: { id: USER_ID, name: 'Dra. Uno' },
    })
    expect(p.catalogProcedures).toEqual([
      { id: 't1', code: 'RES-01', name: 'Resina Local', category: 'operatoria', base_price: 75.5, estimated_duration_min: 45, requires_tooth: true, requires_surfaces: true, applies_to_sextant: false, applies_to_arch: false, description: null, is_active: true },
      { id: 't2', code: 'DUP-01', name: 'Local Gana', category: 'operatoria', base_price: 10, estimated_duration_min: undefined, requires_tooth: false, requires_surfaces: false, applies_to_sextant: false, applies_to_arch: false, description: null, is_active: true },
      { id: 'g3', code: 'FLU-01', name: 'Flúor Global', category: 'prevencion', base_price: 25, estimated_duration_min: undefined, requires_tooth: false, requires_surfaces: false, applies_to_sextant: false, applies_to_arch: true, description: 'Barniz', is_active: true },
    ])
    expect(screen.getByTestId('workspace')).toBeInTheDocument()
    expect(screen.getByText('Ana Pérez')).toBeInTheDocument()
  })

  it('surfaces plan and catalog load errors and does not render the workspace', async () => {
    h.getTreatmentPlans.mockRejectedValue(new Error('Planes caídos'))
    let sb = setup({ patientLookup: { data: patientRow, error: null } })
    render(await run({ patientId: PATIENT_ID }))
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudieron cargar los datos del plan de tratamiento')
    expect(screen.getByText('Planes caídos')).toBeInTheDocument()
    expect(screen.queryByTestId('workspace')).not.toBeInTheDocument()
    expect(h.getPlanEvolutions).not.toHaveBeenCalled()
    expect(sb.tenantQ.calls).toEqual([])

    cleanup()
    h.getTreatmentPlans.mockReset().mockResolvedValue([plan()])
    sb = setup({
      patientLookup: { data: patientRow, error: null },
      globalCatalog: { data: null, error: { message: 'catálogo caído' } },
    })
    render(await run({ patientId: PATIENT_ID }))
    expect(screen.getByRole('alert')).toHaveTextContent('Error al cargar el catálogo de prestaciones: catálogo caído')
    expect(screen.queryByTestId('workspace')).not.toBeInTheDocument()
    expect(h.getPlanEvolutions).not.toHaveBeenCalled()
    expect(sb.globalQ.calls).toContainEqual(['eq', 'is_active', true])
  })

  it('uses email and generic doctor fallbacks and surfaces initial evolution load failures', async () => {
    h.getTreatmentPlans.mockResolvedValue([plan()])
    h.getPlanEvolutions.mockResolvedValue({ success: true, data: [] })
    setup({ user: { id: USER_ID, email: 'doc@example.com', user_metadata: {} }, patientLookup: { data: patientRow, error: null } })
    render(await run({ patientId: PATIENT_ID }))
    expect(h.props[0].currentDoctor).toEqual({ id: USER_ID, name: 'doc@example.com' })

    cleanup()
    h.props.length = 0
    setup({ user: { id: USER_ID, email: '', user_metadata: {} }, patientLookup: { data: patientRow, error: null } })
    render(await run({ patientId: PATIENT_ID }))
    expect(h.props[0].currentDoctor).toEqual({ id: USER_ID, name: 'Dr. Tratante' })

    cleanup()
    h.props.length = 0
    h.getPlanEvolutions.mockResolvedValue({ success: false, data: [], error: 'Historial caído' })
    setup({ patientLookup: { data: patientRow, error: null } })
    render(await run({ patientId: PATIENT_ID }))
    expect(screen.getByRole('alert')).toHaveTextContent('Historial caído')
  })

  it('lists recent tenant patients as treatment links and renders the empty state', async () => {
    const sb = setup({
      recent: { data: [
        { id: 'p-1', first_name: 'Ana', last_name: 'Uno', cedula: '111', phone: null },
        { id: 'p-2', first_name: 'Beto', last_name: 'Dos', cedula: null, phone: null },
      ], error: null },
    })
    render(await run())
    expect(sb.patientsQ.calls).toEqual([
      ['select', 'id, first_name, last_name, cedula, phone'], ['eq', 'tenant_id', TENANT_ID],
      ['order', 'created_at', { ascending: false }], ['limit', 20],
    ])
    expect(screen.getByRole('link', { name: /Ana Uno/ })).toHaveAttribute('href', `/${SLUG}/odontology/treatments?patientId=p-1`)
    expect(screen.getByRole('link', { name: /Beto Dos/ })).toHaveAttribute('href', `/${SLUG}/odontology/treatments?patientId=p-2`)
    expect(h.getTreatmentPlans).not.toHaveBeenCalled()

    cleanup()
    setup({ recent: { data: [], error: null } })
    render(await run())
    expect(screen.getByText('No se encontraron pacientes registrados en este consultorio.')).toBeInTheDocument()
  })
})
