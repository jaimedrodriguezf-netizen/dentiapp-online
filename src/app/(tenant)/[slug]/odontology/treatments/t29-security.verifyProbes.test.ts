import { beforeEach, describe, expect, it, vi } from 'vitest'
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

// Durable regression probes for T29: server actions security hardening.
// Covers S2 (catalog rules), S3 (plans/financials), S4-S5 (no direct completion),
// S7 (integration), S11 (single-constructor scope), S12 (cancelled excluded from progress).
const mocks = vi.hoisted(() => ({ getUser: vi.fn(), revalidatePath: vi.fn(), createClient: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.createClient }))
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }))

const U = 'b0000000-0000-4000-8000-000000000001'
const OTHER_U = 'b0000000-0000-4000-8000-000000000099'
const T = '11111111-1111-4111-8111-111111111111'
const OT = '22222222-2222-4222-8222-222222222222'
const P = '33333333-3333-4333-8333-333333333333'
const PB = '33333333-3333-4333-8333-333333333335'
const OP = '33333333-3333-4333-8333-333333333334'
const PLAN = '44444444-4444-4444-8444-444444444444'
const PLAN_B = '44444444-4444-4444-8444-444444444446'
const ITEM = '55555555-5555-4555-8555-555555555555'
const COMPLETED = '55555555-5555-4555-8555-555555555557'
const CANCELLED = '55555555-5555-4555-8555-555555555558'
const PROC = '66666666-6666-4666-8666-666666666666'
const GLOBAL_PROC = '66666666-6666-4666-8666-666666666667'
const FOREIGN_PROC = '66666666-6666-4666-8666-666666666668'
const INACTIVE_PROC = '66666666-6666-4666-8666-666666666669'

const CONTRADICTORY = 'El identificador del odontólogo debe coincidir con el usuario autenticado.'
const IMMUTABLE = 'La prestación ya está completada y no puede modificarse ni eliminarse.'
const COMPLETED_TARGET =
  'La finalización clínica directa de prestaciones está prohibida. La única vía autorizada de completitud es el RPC atómico de Evolución Clínica (Módulo S4 / Migración 016).'
const DELETE_BLOCKED =
  'No se puede eliminar el plan porque tiene prestaciones completadas o evoluciones clínicas registradas.'
const NO_CATALOG = 'Prestación no encontrada, inactiva o no disponible en el catálogo de este consultorio.'

type Row = Record<string, any>
interface Q { table: string; action: string; payload?: any; filters: [string, string, any][]; limit?: number; terminal?: string }
let tables: Record<string, Row[]>
let queries: Q[]
let failures: { table: string; action?: string; message: string }[]

function fakeFrom(table: string) {
  const q: Q = { table, action: 'select', filters: [] }
  const val = (r: Row, col: string) => (col.includes('.') ? col.split('.').reduce((v: any, k) => v?.[k], r) : r[col])
  const match = (r: Row) => q.filters.every(([m, c, v]) => {
    if (m === 'eq') return val(r, c) === v
    if (m === 'in') return Array.isArray(v) && v.includes(val(r, c))
    if (m === 'is') return (val(r, c) ?? null) === v
    if (m === 'or') throw new Error('OR_FILTER_FORBIDDEN')
    return true
  })
  const run = (): { data: any; error: { message: string } | null } => {
    queries.push(q)
    const fi = failures.findIndex((f) => f.table === table && (!f.action || f.action === q.action))
    if (fi >= 0) return { data: null, error: { message: failures.splice(fi, 1)[0].message } }
    const t = (tables[table] ??= [])
    if (q.action === 'select') {
      const rows = t.filter(match).map((r) => structuredClone(r))
      if (q.terminal === 'single') return rows.length === 1 ? { data: rows[0], error: null } : { data: null, error: { message: 'No rows' } }
      if (q.terminal === 'maybeSingle') return rows.length === 1 ? { data: rows[0], error: null } : rows.length === 0 ? { data: null, error: null } : { data: null, error: { message: 'Multiple rows' } }
      return { data: q.limit !== undefined ? rows.slice(0, q.limit) : rows, error: null }
    }
    if (q.action === 'insert') {
      const row = { id: `gen-${t.length + 1}`, ...structuredClone(q.payload) }
      t.push(row)
      return q.terminal ? { data: structuredClone(row), error: null } : { data: [row], error: null }
    }
    if (q.action === 'update') {
      const updated: Row[] = []
      for (const r of t) if (match(r)) { Object.assign(r, structuredClone(q.payload)); updated.push(structuredClone(r)) }
      if (q.terminal === 'single') return updated.length === 1 ? { data: updated[0], error: null } : { data: null, error: { message: 'No rows' } }
      return { data: updated, error: null }
    }
    tables[table] = t.filter((r) => !match(r))
    return { data: null, error: null }
  }
  let p: Promise<any> | null = null
  const b: any = {
    select(c?: string) { (q as any).columns = c; return b },
    eq(c: string, v: any) { q.filters.push(['eq', c, v]); return b },
    in(c: string, v: any[]) { q.filters.push(['in', c, v]); return b },
    is(c: string, v: any) { q.filters.push(['is', c, v]); return b },
    or(expr: string) { q.filters.push(['or', 'expr', expr]); return b },
    order() { return b },
    limit(n: number) { q.limit = n; return b },
    insert(payload: any) { q.action = 'insert'; q.payload = payload; return b },
    update(payload: any) { q.action = 'update'; q.payload = payload; return b },
    delete() { q.action = 'delete'; return b },
    single() { q.terminal = 'single'; p ??= Promise.resolve(run()); return p },
    maybeSingle() { q.terminal = 'maybeSingle'; p ??= Promise.resolve(run()); return p },
    then(ok?: any, err?: any) { q.terminal ??= 'many'; p ??= Promise.resolve(run()); return p.then(ok, err) },
  }
  return b
}
const writes = () => queries.filter((q) => q.action !== 'select')
function expectNoWrite() {
  expect(writes()).toEqual([])
  expect(mocks.revalidatePath).not.toHaveBeenCalled()
}
const planRow = (id: string, tenant: string, patient: string, primary = false): Row => ({
  id, tenant_id: tenant, patient_id: patient, name: id, status: 'draft', is_primary: primary,
  description: null, specialty: null, doctor_id: null, dentist_id: null, doctor_name: null, items: [],
  subtotal: 0, total_discount: 0, total: 0, total_cost: 0, total_completed: 0, total_paid: 0,
  balance: 0, progress_percent: 0, created_at: '2026-01-01T00:00:00.000Z',
})
const itemRow = (id: string, plan: string, tenant: string, status: string, price: number): Row => ({
  id, plan_id: plan, tenant_id: tenant, procedure_id: PROC, procedure_name: 'Endodoncia',
  category: 'endodoncia', tooth_number: 16, surfaces: [], area_type: 'tooth', area_value: null,
  price, discount_percent: 0, discount_amount: 0, final_price: price, doctor_id: null,
  doctor_name: null, status, notes: null, created_at: '2026-01-01T00:00:00.000Z',
})

beforeEach(() => {
  vi.resetAllMocks()
  queries = []
  failures = []
  tables = {
    tenant_members: [
      { id: 'member-1', tenant_id: T, user_id: U, tenants: { id: T, slug: 'clinic' } },
      { id: 'member-other', tenant_id: OT, user_id: U, tenants: { id: OT, slug: 'other' } },
    ],
    patients: [{ id: P, tenant_id: T }, { id: PB, tenant_id: T }, { id: OP, tenant_id: OT }],
    treatment_plans: [planRow(PLAN, T, P, true), planRow(PLAN_B, T, PB, true), planRow('44444444-4444-4444-8444-444444444445', OT, OP, true)],
    treatment_plan_items: [itemRow(ITEM, PLAN, T, 'pending', 50), itemRow('55555555-5555-4555-8555-555555555556', '44444444-4444-4444-8444-444444444445', OT, 'pending', 50)],
    dental_procedures: [
      { id: PROC, tenant_id: T, code: 'ENDO-01', name: 'Endodoncia Tenant', category: 'endodoncia', base_price: 100, requires_tooth: true, requires_surfaces: false, applies_to_sextant: false, applies_to_arch: false, is_active: true },
      { id: GLOBAL_PROC, tenant_id: null, code: 'PREV-01', name: 'Profilaxis Global', category: 'prevencion', base_price: 40, requires_tooth: false, requires_surfaces: false, applies_to_sextant: false, applies_to_arch: true, is_active: true },
      { id: FOREIGN_PROC, tenant_id: OT, code: 'FOREIGN-01', name: 'Ajena', category: 'operatoria', base_price: 20, requires_tooth: false, requires_surfaces: false, applies_to_sextant: false, applies_to_arch: false, is_active: true },
      { id: INACTIVE_PROC, tenant_id: T, code: 'INACTIVE-01', name: 'Inactiva', category: 'operatoria', base_price: 20, requires_tooth: false, requires_surfaces: false, applies_to_sextant: false, applies_to_arch: false, is_active: false },
    ],
    clinical_evolutions: [],
  }
  mocks.getUser.mockResolvedValue({ data: { user: { id: U, email: 'doc@clinic.test', user_metadata: { full_name: 'Dr. Meta' } } }, error: null })
  mocks.createClient.mockResolvedValue({ auth: { getUser: mocks.getUser }, from: fakeFrom })
})

const validItem = { procedure_id: PROC, procedure_name: 'FAKE', category: 'cirugia' as const, tooth_number: 16, surfaces: [], area_type: 'tooth' as const, area_value: null, price: 1, discount_percent: 10 }

describe('T29 durable security probes', () => {
  it('S2/S11: rejects injected catalog reference without .or() and fails closed', async () => {
    for (const ref of ['x),tenant_id.is.null', INACTIVE_PROC, FOREIGN_PROC, 'FOREIGN-01', 'MISSING']) {
      queries = []
      await expect(addPlanItem(PLAN, { ...validItem, procedure_id: ref }, 'clinic')).rejects.toThrow(NO_CATALOG)
      expectNoWrite()
      expect(queries.some((q) => q.filters.some((f) => f[0] === 'or'))).toBe(false)
    }
    expect(writes()).toEqual([])
  })

  it('S2/S3: overrides client name/category/price from catalog and syncs financials', async () => {
    const created = await addPlanItem(PLAN, validItem, 'clinic')
    const insert = queries.find((q) => q.table === 'treatment_plan_items' && q.action === 'insert')!
    expect(insert.payload).toMatchObject({ procedure_id: PROC, procedure_name: 'Endodoncia Tenant', category: 'endodoncia', price: 100, discount_percent: 10, discount_amount: 10, final_price: 90, doctor_id: U, tenant_id: T, status: 'pending' })
    expect(created.final_price).toBe(90)
    const planUpdate = queries.find((q) => q.table === 'treatment_plans' && q.action === 'update')!
    expect(planUpdate.payload).toMatchObject({ subtotal: 150, total: 140, total_cost: 140, balance: 140 })
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/clinic/odontology/treatments')
  })

  it('S2/S3: rejects clinical rule and pricing violations with zero writes', async () => {
    await expect(addPlanItem(PLAN, { ...validItem, area_type: 'arch', area_value: 'AS' }, 'clinic')).rejects.toThrow(/^Regla clínica infringida: /)
    expectNoWrite()
    await expect(addPlanItem(PLAN, { ...validItem, discount_percent: 101 }, 'clinic')).rejects.toThrow(/^Error en arancel\/descuento: /)
    expectNoWrite()
  })

  it('S3/S7/S11: rejects contradictory doctor identifiers before writes and stores authenticated UUID', async () => {
    await expect(createTreatmentPlan({ slug: 'clinic', patientId: P, name: 'Nuevo', isPrimary: true, doctorId: OTHER_U })).rejects.toThrow(CONTRADICTORY)
    expectNoWrite()
    await expect(addPlanItem(PLAN, { ...validItem, doctor_id: OTHER_U }, 'clinic')).rejects.toThrow(CONTRADICTORY)
    expectNoWrite()
    queries = []
    await createTreatmentPlan({ slug: 'clinic', patientId: P, name: 'Nuevo', doctorId: U })
    expect(queries.find((q) => q.table === 'treatment_plans' && q.action === 'insert')!.payload).toMatchObject({ doctor_id: U, dentist_id: 'member-1', tenant_id: T })
    queries = []
    await addPlanItem(PLAN, { ...validItem, doctor_id: U }, 'clinic')
    expect(queries.find((q) => q.table === 'treatment_plan_items' && q.action === 'insert')!.payload.doctor_id).toBe(U)
  })

  it('S4/S5/S11: rejects invalid status, direct completed target and completed edits with zero writes', async () => {
    await expect(updateItemStatus(ITEM, 'bogus' as any, undefined, 'clinic')).rejects.toThrow('Estado de prestación inválido.')
    expectNoWrite()
    await expect(updateItemStatus(ITEM, 'completed', undefined, 'clinic')).rejects.toThrow(COMPLETED_TARGET)
    expectNoWrite()
    tables.treatment_plan_items.push(itemRow(COMPLETED, PLAN, T, 'completed', 20))
    for (const s of ['pending', 'cancelled'] as const) {
      await expect(updateItemStatus(COMPLETED, s, { notes: 'edit' }, 'clinic')).rejects.toThrow(IMMUTABLE)
      expectNoWrite()
    }
  })

  it('S3/S4/S12: allows cancel transition, syncs totals and keeps cancelled out of progress denominator', async () => {
    tables.treatment_plan_items.push(itemRow(COMPLETED, PLAN, T, 'completed', 20), itemRow(CANCELLED, PLAN, T, 'cancelled', 30))
    await updateItemStatus(ITEM, 'pending', undefined, 'clinic')
    const planUpdate = queries.find((q) => q.table === 'treatment_plans' && q.action === 'update')!
    expect(planUpdate.payload).toMatchObject({ subtotal: 100, total: 100, total_completed: 20, balance: 100, progress_percent: 50 })
  })

  it('S3/S11: discount and item deletion refuse completed items with zero writes', async () => {
    tables.treatment_plan_items.push(itemRow(COMPLETED, PLAN, T, 'completed', 20))
    await expect(updateItemDiscount(COMPLETED, 10, undefined, 'clinic')).rejects.toThrow(IMMUTABLE)
    expectNoWrite()
    await expect(deletePlanItem(COMPLETED, 'clinic')).rejects.toThrow(IMMUTABLE)
    expectNoWrite()
    queries = []
    await deletePlanItem(ITEM, 'clinic')
    expect(queries.find((q) => q.action === 'delete')!.filters).toEqual([['eq', 'id', ITEM], ['eq', 'tenant_id', T]])
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/clinic/odontology/treatments')
  })

  it('S3/S4/S11: plan deletion blocked by completed items or evolutions, clean plan deletes scoped', async () => {
    tables.treatment_plan_items.push(itemRow(COMPLETED, PLAN, T, 'completed', 20))
    await expect(deleteTreatmentPlan(PLAN, 'clinic')).rejects.toThrow(DELETE_BLOCKED)
    expectNoWrite()
    tables.treatment_plan_items = tables.treatment_plan_items.filter((r) => r.id !== COMPLETED)
    tables.clinical_evolutions.push({ id: 'evo-1', tenant_id: T, plan_id: PLAN, patient_id: P })
    await expect(deleteTreatmentPlan(PLAN, 'clinic')).rejects.toThrow(DELETE_BLOCKED)
    expectNoWrite()
    queries = []
    tables.clinical_evolutions = []
    await expect(deleteTreatmentPlan(PLAN, 'clinic')).resolves.toEqual({ success: true })
    expect(queries.find((q) => q.action === 'delete')!.filters).toEqual([['eq', 'id', PLAN], ['eq', 'tenant_id', T]])
  })

  it('S3/S7/S11: setPrimaryPlan refuses mismatched plan/patient in same tenant with zero writes', async () => {
    await expect(setPrimaryPlan(PLAN, PB, 'clinic')).rejects.toThrow()
    expectNoWrite()
  })

  it('S3/S7/S11: setPrimaryPlan and recordPlanPayment propagate failures without cache invalidation', async () => {
    failures.push({ table: 'treatment_plans', action: 'update', message: 'reset fail' })
    await expect(setPrimaryPlan(PLAN, P, 'clinic')).rejects.toThrow('Error al desmarcar plan principal: reset fail')
    expect(mocks.revalidatePath).not.toHaveBeenCalled()
    queries = []
    failures.push({ table: 'treatment_plans', action: 'update', message: 'pay fail' })
    await expect(recordPlanPayment(PLAN, 20, 'clinic')).rejects.toThrow('Error al registrar pago: pay fail')
    expect(mocks.revalidatePath).not.toHaveBeenCalled()
    queries = []
    await expect(recordPlanPayment(PLAN, 20, 'clinic')).resolves.toEqual({ total_paid: 20, balance: 30 })
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/clinic/odontology/treatments')
  })
})
