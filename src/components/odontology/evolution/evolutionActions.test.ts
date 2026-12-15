import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { evolveTreatmentItems, getPlanEvolutions } from '@/app/(tenant)/[slug]/odontology/evolution/actions'
import type { EvolveTreatmentItemsOptions } from '@/app/(tenant)/[slug]/odontology/evolution/actions'
import type { ClinicalEvolution } from '@/types/treatment'

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(), rpc: vi.fn(), from: vi.fn(), revalidatePath: vi.fn(),
  select: vi.fn(), eq: vi.fn(), order: vi.fn(), createClient: vi.fn(),
}))
vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.createClient }))
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }))

const doctorId = 'a0000000-0000-0000-0000-000000000001'
const options: EvolveTreatmentItemsOptions = {
  planId: 'plan', itemIds: ['item'], notes: ' Nota ', doctor: { id: doctorId, name: ' Dr. Test ' },
  date: '2026-01-02', complications: ' Ninguna ', materials: ' Composite ', signature: ' Firma ',
}
const evolution: ClinicalEvolution = {
  id: 'evolution', tenant_id: 'server-tenant', patient_id: 'server-patient', plan_id: 'plan',
  item_ids: ['item'], doctor_id: doctorId, doctor_name: 'Dr. Test', notes: 'Nota', date: '2026-01-02',
}
const financials = { total_completed: 50, progress_percent: 100, status: 'completed' }

beforeEach(() => {
  vi.resetAllMocks()
  mocks.createClient.mockResolvedValue({ auth: { getUser: mocks.getUser }, rpc: mocks.rpc, from: mocks.from })
  mocks.getUser.mockResolvedValue({ data: { user: { id: doctorId, user_metadata: { full_name: 'Dr. Metadata' } } }, error: null })
  mocks.rpc.mockResolvedValue({ data: { success: true, evolution, updated_item_ids: ['item'], plan_financials: financials }, error: null })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())

function expectNoMutation() {
  expect(mocks.rpc).not.toHaveBeenCalled()
  expect(mocks.from).not.toHaveBeenCalled()
  expect(mocks.revalidatePath).not.toHaveBeenCalled()
}

describe('authenticated atomic evolution action (S4-S5)', () => {
  it('invalidates exactly the odontology and preserved treatments routes after atomic success', async () => {
    expect(await evolveTreatmentItems({ ...options, slug: 'clinic' })).toEqual({
      success: true, evolution, updatedItemIds: ['item'], planFinancials: financials,
    })
    expect(mocks.revalidatePath.mock.calls).toEqual([
      ['/clinic/odontology'], ['/clinic/odontology/treatments'],
    ])
    expect(mocks.rpc).toHaveBeenCalledTimes(1)
    expect(mocks.from).not.toHaveBeenCalled()
  })

  it('uses one atomic RPC, authenticated UUID and server-resolved tenant/patient; returns the public envelope', async () => {
    const input = { ...options, tenantId: 'untrusted-tenant', patientId: 'untrusted-patient' }
    const before = structuredClone(input)
    expect(await evolveTreatmentItems(input)).toEqual({
      success: true, evolution, updatedItemIds: ['item'], planFinancials: financials,
    })
    expect(mocks.getUser).toHaveBeenCalledExactlyOnceWith()
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('evolve_treatment_items_atomic', {
      p_plan_id: 'plan', p_item_ids: ['item'], p_notes: 'Nota', p_doctor_id: doctorId,
      p_doctor_name: 'Dr. Test', p_date: '2026-01-02', p_complications: 'Ninguna',
      p_materials: 'Composite', p_signature: 'Firma',
    })
    expect(mocks.from).not.toHaveBeenCalled()
    expect(mocks.revalidatePath).not.toHaveBeenCalled()
    expect(input).toEqual(before)
  })

  it.each([
    { data: { user: null }, error: null },
    { data: { user: { id: doctorId } }, error: { message: 'JWT expired' } },
  ])('rejects unauthenticated/error sessions before any mutation (%#)', async auth => {
    mocks.getUser.mockResolvedValue(auth)
    expect(await evolveTreatmentItems(options)).toEqual({ success: false,
      error: 'Usuario no autenticado. Debe iniciar sesión para registrar evoluciones.' })
    expectNoMutation()
  })

  it.each([
    { doctor: { id: 'spoofed', name: 'Dr. Test' } },
    { doctor: 'Dr. Test', doctorId: 'spoofed' },
  ])('rejects supplied spoofed identity before any mutation (%#)', async doctor => {
    expect(await evolveTreatmentItems({ ...options, ...doctor })).toEqual({ success: false,
      error: 'El identificador del odontólogo debe coincidir con el usuario autenticado.' })
    expectNoMutation()
  })

  it('rejects a conflicting doctorId even when doctor.id matches the authenticated user', async () => {
    expect(await evolveTreatmentItems({ ...options, doctorId: 'different-doctor', slug: 'clinic' })).toEqual({
      success: false,
      error: 'El identificador del odontólogo debe coincidir con el usuario autenticado.',
    })
    expectNoMutation()
  })

  it.each([
    { doctor: 'Dr. Test', doctorId },
    { doctor: options.doctor, doctorId },
  ])('preserves matching legacy and combined doctor aliases (%#)', async doctor => {
    expect(await evolveTreatmentItems({ ...options, ...doctor })).toEqual({
      success: true, evolution, updatedItemIds: ['item'], planFinancials: financials,
    })
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('evolve_treatment_items_atomic', {
      p_plan_id: 'plan', p_item_ids: ['item'], p_notes: 'Nota', p_doctor_id: doctorId,
      p_doctor_name: 'Dr. Test', p_date: '2026-01-02', p_complications: 'Ninguna',
      p_materials: 'Composite', p_signature: 'Firma',
    })
    expect(mocks.from).not.toHaveBeenCalled()
    expect(mocks.revalidatePath).not.toHaveBeenCalled()
  })

  it.each([
    [{ notes: ' ' }, 'La nota clínica o descripción del procedimiento es obligatoria.'],
    [{ itemIds: [] }, 'Debe seleccionar al menos una prestación para evolucionar.'],
    [{ planId: '' }, 'El ID del plan de tratamiento es requerido.'],
    [{ date: 'invalid' }, 'La fecha ingresada no tiene un formato válido.'],
  ] satisfies [Partial<EvolveTreatmentItemsOptions>, string][])('rejects invalid clinical input (%#)', async (change, error) => {
    expect(await evolveTreatmentItems({ ...options, ...change })).toEqual({ success: false, error })
    expectNoMutation()
  })

  it('preserves positional invocation, string doctor and nullable optional RPC fields', async () => {
    expect((await evolveTreatmentItems('plan', ['item'], ' Nota ', ' Dr. Test ')).success).toBe(true)
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('evolve_treatment_items_atomic', {
      p_plan_id: 'plan', p_item_ids: ['item'], p_notes: 'Nota', p_doctor_id: doctorId,
      p_doctor_name: 'Dr. Test', p_date: null, p_complications: null, p_materials: null, p_signature: null,
    })
    expect(mocks.from).not.toHaveBeenCalled()
  })

  it.each([
    'Uno o mas items ya fueron completados o se encuentran cancelados.',
    'El plan no pertenece al tenant.',
    'La prestación pertenece a otro plan de tratamiento.',
    'Database connection lost',
  ])('propagates RPC guard/hard failure without optimistic success, direct writes or invalidation: %s', async error => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: error } })
    const before = structuredClone(options)
    expect(await evolveTreatmentItems({ ...options, slug: 'clinic' })).toEqual({ success: false, error })
    expect(mocks.rpc).toHaveBeenCalledTimes(1)
    expect(mocks.from).not.toHaveBeenCalled()
    expect(mocks.revalidatePath).not.toHaveBeenCalled()
    expect(options).toEqual(before)
  })

  it.each([null, { success: false }])('rejects unsuccessful transaction responses (%#)', async data => {
    mocks.rpc.mockResolvedValue({ data, error: null })
    expect(await evolveTreatmentItems({ ...options, slug: 'clinic' })).toEqual({
      success: false, error: 'La transacción de evolución no pudo completarse.',
    })
    expect(mocks.from).not.toHaveBeenCalled()
    expect(mocks.revalidatePath).not.toHaveBeenCalled()
  })

  it('returns thrown RPC failure without direct writes or invalidation', async () => {
    mocks.rpc.mockRejectedValue(new Error('Connection interrupted'))
    expect(await evolveTreatmentItems({ ...options, slug: 'clinic' })).toEqual({ success: false, error: 'Connection interrupted' })
    expect(mocks.rpc).toHaveBeenCalledTimes(1)
    expect(mocks.from).not.toHaveBeenCalled()
    expect(mocks.revalidatePath).not.toHaveBeenCalled()
  })
})

describe('getPlanEvolutions public read contract', () => {
  beforeEach(() => {
    mocks.from.mockReturnValue({ select: mocks.select })
    mocks.select.mockReturnValue({ eq: mocks.eq })
    mocks.eq.mockReturnValue({ order: mocks.order })
    mocks.order.mockReturnValueOnce({ order: mocks.order })
  })

  it('reads plan history with stable descending date/creation ordering and unchanged envelope', async () => {
    mocks.order.mockResolvedValueOnce({ data: [evolution], error: null })
    expect(await getPlanEvolutions('plan')).toEqual({ success: true, data: [evolution] })
    expect(mocks.from).toHaveBeenCalledExactlyOnceWith('clinical_evolutions')
    expect(mocks.select).toHaveBeenCalledExactlyOnceWith('*')
    expect(mocks.eq).toHaveBeenCalledExactlyOnceWith('plan_id', 'plan')
    expect(mocks.order.mock.calls).toEqual([['date', { ascending: false }], ['created_at', { ascending: false }]])
    expect(mocks.rpc).not.toHaveBeenCalled()
    expect(mocks.revalidatePath).not.toHaveBeenCalled()
  })

  it('returns empty data with the exact database error', async () => {
    mocks.order.mockResolvedValueOnce({ data: null, error: { message: 'History denied' } })
    expect(await getPlanEvolutions('plan')).toEqual({ success: false, data: [], error: 'History denied' })
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('returns empty data on a thrown read failure', async () => {
    mocks.createClient.mockRejectedValue(new Error('Unavailable'))
    expect(await getPlanEvolutions('plan')).toEqual({ success: false, data: [], error: 'Unavailable' })
    expectNoMutation()
  })
})
