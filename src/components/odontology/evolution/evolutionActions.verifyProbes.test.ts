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

const AUTH = 'a0000000-0000-4000-8000-000000000001'
const OTHER = 'b0000000-0000-4000-8000-000000000002'
const evolution: ClinicalEvolution = {
  id: 'evo-1', tenant_id: 'server-tenant', plan_id: 'plan-1', patient_id: 'server-patient',
  item_ids: ['item-1'], doctor_id: AUTH, doctor_name: 'Dra. Real', notes: 'Nota',
  date: '2026-03-01',
}
const base: EvolveTreatmentItemsOptions = {
  planId: 'plan-1', itemIds: ['item-1'], notes: 'Nota clínica',
  doctor: { id: AUTH, name: 'Dra. Real' }, date: '2026-03-01',
}
const rpcSuccess = { success: true, evolution, updated_item_ids: ['item-1'],
  plan_financials: { total_completed: 10, progress_percent: 100, status: 'completed' } }

function noDbCacheMutation() {
  expect(mocks.rpc).not.toHaveBeenCalled()
  expect(mocks.from).not.toHaveBeenCalled()
  expect(mocks.revalidatePath).not.toHaveBeenCalled()
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.createClient.mockResolvedValue({ auth: { getUser: mocks.getUser }, rpc: mocks.rpc, from: mocks.from })
  mocks.getUser.mockResolvedValue({ data: { user: { id: AUTH, user_metadata: { full_name: 'Dra. Metadata' } } }, error: null })
  mocks.rpc.mockResolvedValue({ data: rpcSuccess, error: null })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())

describe('T22/T24 own action probes', () => {
  it('rejects every contradictory doctor alias combination before RPC/table/cache', async () => {
    const contradictory: Partial<EvolveTreatmentItemsOptions>[] = [
      { doctor: { id: OTHER, name: 'Dra. Real' } },
      { doctor: { id: OTHER, name: 'Dra. Real' }, doctorId: AUTH },
      { doctor: { id: AUTH, name: 'Dra. Real' }, doctorId: OTHER },
      { doctor: { id: OTHER, name: 'Dra. Real' }, doctorId: OTHER },
      { doctor: 'Dra. Real', doctorId: OTHER },
      { doctor: { id: 'spoof', name: 'Dra. Real' }, slug: 'clinic' },
    ]
    for (const patch of contradictory) {
      const input = { ...base, ...patch }
      const before = structuredClone(input)
      expect(await evolveTreatmentItems(input)).toEqual({
        success: false,
        error: 'El identificador del odontólogo debe coincidir con el usuario autenticado.',
      })
      noDbCacheMutation()
      expect(input).toEqual(before)
    }
  })

  it.each([
    { doctor: { id: AUTH, name: 'Dra. Real' } },
    { doctor: { id: AUTH, name: 'Dra. Real' }, doctorId: AUTH },
    { doctor: { id: undefined, name: 'Dra. Real' }, doctorId: AUTH },
    { doctor: 'Dra. Real', doctorId: AUTH },
    { doctor: { id: AUTH, name: 'Dra. Real' }, doctorId: '' },
  ])('accepts a single or matching doctor alias and drives RPC with authenticated UUID (%#)', async patch => {
    const result = await evolveTreatmentItems({ ...base, ...patch })
    expect(result.success).toBe(true)
    expect(mocks.rpc).toHaveBeenCalledTimes(1)
    expect(mocks.rpc.mock.calls[0][0]).toBe('evolve_treatment_items_atomic')
    expect(mocks.rpc.mock.calls[0][1]).toMatchObject({ p_doctor_id: AUTH, p_plan_id: 'plan-1', p_item_ids: ['item-1'] })
    expect(mocks.from).not.toHaveBeenCalled()
  })

  it('rejects positional spoof through arg5 doctorId and arg4 object id', async () => {
    expect(await evolveTreatmentItems('plan-1', ['item-1'], 'Nota', 'Dra. Real', { doctorId: OTHER })).toEqual({
      success: false,
      error: 'El identificador del odontólogo debe coincidir con el usuario autenticado.',
    })
    noDbCacheMutation()
    expect(await evolveTreatmentItems('plan-1', ['item-1'], 'Nota', { id: OTHER, name: 'Dra. Real' })).toEqual({
      success: false,
      error: 'El identificador del odontólogo debe coincidir con el usuario autenticado.',
    })
    noDbCacheMutation()
  })

  it('rejects unauthenticated or errored sessions before any DB/cache call', async () => {
    for (const auth of [
      { data: { user: null }, error: null },
      { data: { user: { id: AUTH } }, error: { message: 'JWT expired' } },
      { data: null, error: null },
    ]) {
      mocks.getUser.mockResolvedValueOnce(auth)
      expect(await evolveTreatmentItems(base)).toEqual({
        success: false,
        error: 'Usuario no autenticado. Debe iniciar sesión para registrar evoluciones.',
      })
      noDbCacheMutation()
    }
  })

  it('uses only one atomic RPC with exact payload and never touches tables or cache without slug', async () => {
    const input = { ...base, notes: '  Nota clínica  ', doctorName: 'Ignored', patientId: 'fake',
      tenantId: 'fake', complications: '  Ninguna ', materials: '  Resina ', signature: '  Firma  ' }
    const before = structuredClone(input)
    expect(await evolveTreatmentItems(input)).toEqual({
      success: true, evolution, updatedItemIds: ['item-1'], planFinancials: rpcSuccess.plan_financials,
    })
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('evolve_treatment_items_atomic', {
      p_plan_id: 'plan-1', p_item_ids: ['item-1'], p_notes: 'Nota clínica', p_doctor_id: AUTH,
      p_doctor_name: 'Dra. Real', p_date: '2026-03-01', p_complications: 'Ninguna',
      p_materials: 'Resina', p_signature: 'Firma',
    })
    expect(mocks.from).not.toHaveBeenCalled()
    expect(mocks.revalidatePath).not.toHaveBeenCalled()
    expect(input).toEqual(before)
  })

  it('invalidates only /slug/odontology and /slug/odontology/treatments on success', async () => {
    await evolveTreatmentItems({ ...base, slug: 'clinica' })
    expect(mocks.revalidatePath.mock.calls).toEqual([
      ['/clinica/odontology'], ['/clinica/odontology/treatments'],
    ])
    expect(mocks.revalidatePath.mock.calls.flat().join(',')).not.toContain('treatment-plans')
  })

  it('falls back to metadata name and null optional RPC params when omitted', async () => {
    await evolveTreatmentItems({ planId: 'plan-1', itemIds: ['item-1'], notes: 'Nota', doctor: '' })
    expect(mocks.rpc.mock.calls[0][1]).toMatchObject({
      p_doctor_name: 'Dra. Metadata', p_date: null, p_complications: null,
      p_materials: null, p_signature: null, p_doctor_id: AUTH,
    })
  })

  it.each([
    [{ notes: '   ' }, 'La nota clínica o descripción del procedimiento es obligatoria.'],
    [{ notes: '' }, 'La nota clínica o descripción del procedimiento es obligatoria.'],
    [{ itemIds: [] }, 'Debe seleccionar al menos una prestación para evolucionar.'],
    [{ itemIds: undefined as unknown as string[] }, 'Debe seleccionar al menos una prestación para evolucionar.'],
    [{ planId: '' }, 'El ID del plan de tratamiento es requerido.'],
    [{ date: 'not-a-date' }, 'La fecha ingresada no tiene un formato válido.'],
  ])('returns exact validation error without RPC/table/cache (%#)', async (patch, error) => {
    expect(await evolveTreatmentItems({ ...base, ...patch })).toEqual({ success: false, error })
    noDbCacheMutation()
  })

  it('propagates RPC/guard failures with no direct writes or invalidation', async () => {
    for (const message of [
      'No se permite suplantar la identidad de otro profesional.',
      'No tiene permisos en el tenant del plan de tratamiento.',
      'Uno o mas items no pertenecen al plan 1, al tenant, o son invalidos.',
      'Uno o mas items ya fueron realizados o cancelados previamente.',
    ]) {
      mocks.rpc.mockResolvedValueOnce({ data: null, error: { message } })
      expect(await evolveTreatmentItems({ ...base, slug: 'clinic' })).toEqual({ success: false, error: message })
      expect(mocks.from).not.toHaveBeenCalled()
      expect(mocks.revalidatePath).not.toHaveBeenCalled()
    }
  })

  it('rejects false/null RPC envelopes and thrown RPC errors without invalidation', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { success: false }, error: null })
    expect(await evolveTreatmentItems({ ...base, slug: 'clinic' })).toEqual({
      success: false, error: 'La transacción de evolución no pudo completarse.',
    })
    expect(mocks.from).not.toHaveBeenCalled()
    expect(mocks.revalidatePath).not.toHaveBeenCalled()
    mocks.rpc.mockRejectedValueOnce(new Error('timeout'))
    expect(await evolveTreatmentItems({ ...base, slug: 'clinic' })).toEqual({ success: false, error: 'timeout' })
    expect(mocks.from).not.toHaveBeenCalled()
    expect(mocks.revalidatePath).not.toHaveBeenCalled()
  })

  it('getPlanEvolutions is read-only and returns exact descending history envelope', async () => {
    mocks.from.mockReturnValue({ select: mocks.select })
    mocks.select.mockReturnValue({ eq: mocks.eq })
    mocks.eq.mockReturnValue({ order: mocks.order })
    mocks.order.mockReturnValueOnce({ order: mocks.order })
    mocks.order.mockResolvedValueOnce({ data: [evolution], error: null })
    expect(await getPlanEvolutions('plan-1')).toEqual({ success: true, data: [evolution] })
    expect(mocks.from).toHaveBeenCalledExactlyOnceWith('clinical_evolutions')
    expect(mocks.select).toHaveBeenCalledExactlyOnceWith('*')
    expect(mocks.eq).toHaveBeenCalledExactlyOnceWith('plan_id', 'plan-1')
    expect(mocks.order.mock.calls).toEqual([['date', { ascending: false }], ['created_at', { ascending: false }]])
    expect(mocks.rpc).not.toHaveBeenCalled()
    expect(mocks.revalidatePath).not.toHaveBeenCalled()
  })

  it('getPlanEvolutions returns empty data and exact DB/thrown error without mutation', async () => {
    mocks.from.mockReturnValue({ select: mocks.select })
    mocks.select.mockReturnValue({ eq: mocks.eq })
    mocks.eq.mockReturnValue({ order: mocks.order })
    mocks.order.mockReturnValueOnce({ order: mocks.order })
    mocks.order.mockResolvedValueOnce({ data: null, error: { message: 'denied' } })
    expect(await getPlanEvolutions('plan-1')).toEqual({ success: false, data: [], error: 'denied' })
    expect(mocks.rpc).not.toHaveBeenCalled()
    mocks.createClient.mockRejectedValueOnce(new Error('down'))
    expect(await getPlanEvolutions('plan-1')).toEqual({ success: false, data: [], error: 'down' })
    expect(mocks.rpc).not.toHaveBeenCalled()
    expect(mocks.revalidatePath).not.toHaveBeenCalled()
  })
})
