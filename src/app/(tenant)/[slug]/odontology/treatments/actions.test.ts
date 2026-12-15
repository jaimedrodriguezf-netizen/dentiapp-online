import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import {
  getTreatmentPlans,
  createTreatmentPlan,
  addPlanItem,
  updateItemDiscount,
  updateItemStatus,
  deletePlanItem,
  deleteTreatmentPlan,
  setPrimaryPlan,
  recordPlanPayment,
} from '@/app/(tenant)/[slug]/odontology/treatments/actions'
import type { TreatmentPlanItemStatus } from '@/types/treatment'

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  revalidatePath: vi.fn(),
  createClient: vi.fn(),
}))

vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.createClient }))
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }))

const userId = 'a0000000-0000-0000-0000-000000000001'
const otherUserId = 'a0000000-0000-0000-0000-000000000099'
const tenantId = '11111111-1111-4111-8111-111111111111'
const otherTenantId = '22222222-2222-4222-8222-222222222222'
const patientId = '33333333-3333-4333-8333-333333333333'
const otherPatientId = '33333333-3333-4333-8333-333333333334'
const planId = '44444444-4444-4444-8444-444444444444'
const otherPlanId = '44444444-4444-4444-8444-444444444445'
const itemId = '55555555-5555-4555-8555-555555555555'
const otherItemId = '55555555-5555-4555-8555-555555555556'
const procedureId = '66666666-6666-4666-8666-666666666666'
const globalProcedureId = '66666666-6666-4666-8666-666666666667'
const otherProcedureId = '66666666-6666-4666-8666-666666666668'
const inactiveProcedureId = '66666666-6666-4666-8666-666666666669'

const CONTRADICTORY_DOCTOR_ERROR =
  'El identificador del odontólogo debe coincidir con el usuario autenticado.'
const COMPLETED_ITEM_IMMUTABLE_ERROR =
  'La prestación ya está completada y no puede modificarse ni eliminarse.'
const COMPLETED_TARGET_ERROR =
  'La finalización clínica directa de prestaciones está prohibida. La única vía autorizada de completitud es el RPC atómico de Evolución Clínica (Módulo S4 / Migración 016).'
const PLAN_DELETE_BLOCKED_ERROR =
  'No se puede eliminar el plan porque tiene prestaciones completadas o evoluciones clínicas registradas.'
const CATALOG_NOT_AVAILABLE_ERROR =
  'Prestación no encontrada, inactiva o no disponible en el catálogo de este consultorio.'
const PLAN_PATIENT_MISMATCH_ERROR =
  'El plan de tratamiento no pertenece al paciente especificado.'

type Row = Record<string, any>
type Filter = { method: string; args: any[] }

interface QueryLog {
  table: string
  action: 'select' | 'insert' | 'update' | 'delete'
  columns?: string
  payload?: any
  filters: Filter[]
  orders: Array<[string, any?]>
  limit?: number
  terminal?: 'single' | 'maybeSingle' | 'many'
}

interface FakeFailure {
  table: string
  action?: QueryLog['action']
  message: string
}

function createFakeDb(initialTables: Record<string, Row[]>) {
  const tables = structuredClone(initialTables)
  const queries: QueryLog[] = []
  const failures: FakeFailure[] = []
  let sequence = 0

  function getValue(row: Row, column: string): any {
    if (column.includes('.')) {
      return column.split('.').reduce((value: any, key) => value?.[key], row)
    }
    return row[column]
  }

  function matches(row: Row, filters: Filter[]): boolean {
    return filters.every((filter) => {
      if (filter.method === 'eq') {
        const [column, value] = filter.args
        return getValue(row, column) === value
      }
      if (filter.method === 'in') {
        const [column, values] = filter.args
        return Array.isArray(values) && values.includes(getValue(row, column))
      }
      if (filter.method === 'is') {
        const [column, value] = filter.args
        return (getValue(row, column) ?? null) === value
      }
      if (filter.method === 'or') {
        const [expression] = filter.args
        return String(expression)
          .split(',')
          .some((clause) => {
            const [column, operator, ...rest] = clause.split('.')
            const value = rest.join('.')
            const actual = getValue(row, column)
            if (operator === 'is' && value === 'null') return actual === null || actual === undefined
            if (operator === 'eq') return String(actual) === value
            throw new Error(`Unsupported or clause in fake: ${clause}`)
          })
      }
      return true
    })
  }

  function execute(query: QueryLog): { data: any; error: { message: string } | null } {
    queries.push(query)

    const failureIndex = failures.findIndex(
      (failure) =>
        failure.table === query.table && (!failure.action || failure.action === query.action)
    )
    if (failureIndex >= 0) {
      const failure = failures.splice(failureIndex, 1)[0]
      return { data: null, error: { message: failure.message } }
    }

    const table = (tables[query.table] ??= [])

    if (query.action === 'select') {
      let rows = table.filter((row) => matches(row, query.filters)).map((row) => structuredClone(row))
      for (const [column, options] of [...query.orders].reverse()) {
        const direction = options?.ascending === false ? -1 : 1
        rows.sort((left, right) => {
          const leftValue = getValue(left, column)
          const rightValue = getValue(right, column)
          if (leftValue === rightValue) return 0
          return (leftValue < rightValue ? -1 : 1) * direction
        })
      }
      if (query.limit !== undefined) rows = rows.slice(0, query.limit)

      if (query.terminal === 'single' || query.terminal === 'maybeSingle') {
        if (rows.length === 0) {
          return query.terminal === 'single'
            ? { data: null, error: { message: 'No rows returned' } }
            : { data: null, error: null }
        }
        return { data: rows[0], error: null }
      }
      return { data: rows, error: null }
    }

    if (query.action === 'insert') {
      const payloads = Array.isArray(query.payload) ? query.payload : [query.payload]
      const inserted = payloads.map((payload: Row) => {
        const row = { id: `generated-${++sequence}`, ...structuredClone(payload) }
        table.push(row)
        return structuredClone(row)
      })
      if (query.terminal === 'single') return { data: inserted[0], error: null }
      if (query.terminal === 'maybeSingle') return { data: inserted[0] ?? null, error: null }
      return { data: inserted, error: null }
    }

    if (query.action === 'update') {
      const updated: Row[] = []
      for (const row of table) {
        if (matches(row, query.filters)) {
          Object.assign(row, structuredClone(query.payload))
          updated.push(structuredClone(row))
        }
      }
      if (query.terminal === 'single') {
        return updated[0]
          ? { data: updated[0], error: null }
          : { data: null, error: { message: 'No rows returned' } }
      }
      if (query.terminal === 'maybeSingle') return { data: updated[0] ?? null, error: null }
      return { data: updated, error: null }
    }

    if (query.action === 'delete') {
      tables[query.table] = table.filter((row) => !matches(row, query.filters))
      return { data: null, error: null }
    }

    throw new Error(`Unsupported action in fake: ${String(query.action)}`)
  }

  function from(table: string) {
    const query: QueryLog = {
      table,
      action: 'select',
      filters: [],
      orders: [],
    }
    let executed: Promise<{ data: any; error: { message: string } | null }> | null = null

    const run = (terminal?: QueryLog['terminal']) => {
      if (terminal) query.terminal = terminal
      if (!executed) executed = Promise.resolve(execute(query))
      return executed
    }

    const builder: any = {
      select(columns: string) {
        query.columns = columns
        return builder
      },
      eq(column: string, value: any) {
        query.filters.push({ method: 'eq', args: [column, value] })
        return builder
      },
      in(column: string, values: any[]) {
        query.filters.push({ method: 'in', args: [column, values] })
        return builder
      },
      is(column: string, value: any) {
        query.filters.push({ method: 'is', args: [column, value] })
        return builder
      },
      or(expression: string) {
        query.filters.push({ method: 'or', args: [expression] })
        return builder
      },
      order(column: string, options?: any) {
        query.orders.push([column, options])
        return builder
      },
      limit(count: number) {
        query.limit = count
        return builder
      },
      insert(payload: any) {
        query.action = 'insert'
        query.payload = payload
        return builder
      },
      update(payload: any) {
        query.action = 'update'
        query.payload = payload
        return builder
      },
      delete() {
        query.action = 'delete'
        return builder
      },
      maybeSingle() {
        query.terminal = 'maybeSingle'
        return run()
      },
      single() {
        query.terminal = 'single'
        return run()
      },
      then(onFulfilled?: any, onRejected?: any) {
        return run('many').then(onFulfilled, onRejected)
      },
    }

    return builder
  }

  return {
    tables,
    queries,
    failures,
    from,
    failOnce(table: string, action: QueryLog['action'] | undefined, message: string) {
      failures.push({ table, action, message })
    },
    queriesFor(table: string, action?: QueryLog['action']) {
      return queries.filter(
        (query) => query.table === table && (action === undefined || query.action === action)
      )
    },
    writes() {
      return queries.filter((query) => query.action !== 'select')
    },
  }
}

type FakeDb = ReturnType<typeof createFakeDb>

function seedTables(): Record<string, Row[]> {
  const basePlan = {
    description: null,
    specialty: null,
    status: 'draft',
    doctor_id: null,
    dentist_id: null,
    doctor_name: null,
    items: [],
    subtotal: 0,
    total_discount: 0,
    total: 0,
    total_cost: 0,
    total_completed: 0,
    total_paid: 0,
    balance: 0,
    progress_percent: 0,
    is_primary: true,
    created_at: '2026-01-01T00:00:00.000Z',
  }

  const baseItem = {
    procedure_name: 'Endodoncia',
    category: 'endodoncia',
    tooth_number: 16,
    surfaces: [],
    area_type: 'tooth',
    area_value: null,
    price: 50,
    discount_percent: 0,
    discount_amount: 0,
    final_price: 50,
    doctor_id: null,
    doctor_name: null,
    status: 'pending',
    notes: null,
    created_at: '2026-01-01T00:00:00.000Z',
  }

  return {
    tenant_members: [
      {
        id: 'member-1',
        tenant_id: tenantId,
        user_id: userId,
        tenants: { id: tenantId, slug: 'clinic' },
      },
    ],
    patients: [
      { id: patientId, tenant_id: tenantId },
      { id: otherPatientId, tenant_id: otherTenantId },
    ],
    treatment_plans: [
      { ...basePlan, id: planId, tenant_id: tenantId, patient_id: patientId, name: 'Plan Principal' },
      {
        ...basePlan,
        id: otherPlanId,
        tenant_id: otherTenantId,
        patient_id: otherPatientId,
        name: 'Plan Ajeno',
      },
    ],
    treatment_plan_items: [
      {
        ...baseItem,
        id: itemId,
        plan_id: planId,
        tenant_id: tenantId,
        procedure_id: procedureId,
      },
      {
        ...baseItem,
        id: otherItemId,
        plan_id: otherPlanId,
        tenant_id: otherTenantId,
        procedure_id: procedureId,
      },
    ],
    dental_procedures: [
      {
        id: procedureId,
        tenant_id: tenantId,
        code: 'ENDO-01',
        name: 'Endodoncia Tenant',
        category: 'endodoncia',
        base_price: 100,
        requires_tooth: true,
        requires_surfaces: false,
        applies_to_sextant: false,
        applies_to_arch: false,
        is_active: true,
      },
      {
        id: globalProcedureId,
        tenant_id: null,
        code: 'PREV-01',
        name: 'Profilaxis Global',
        category: 'prevencion',
        base_price: 40,
        requires_tooth: false,
        requires_surfaces: false,
        applies_to_sextant: false,
        applies_to_arch: true,
        is_active: true,
      },
      {
        id: otherProcedureId,
        tenant_id: otherTenantId,
        code: 'OTHER-01',
        name: 'Prestación Ajena',
        category: 'operatoria',
        base_price: 20,
        requires_tooth: false,
        requires_surfaces: false,
        applies_to_sextant: false,
        applies_to_arch: false,
        is_active: true,
      },
      {
        id: inactiveProcedureId,
        tenant_id: tenantId,
        code: 'INACTIVE-01',
        name: 'Prestación Inactiva',
        category: 'operatoria',
        base_price: 20,
        requires_tooth: false,
        requires_surfaces: false,
        applies_to_sextant: false,
        applies_to_arch: false,
        is_active: false,
      },
    ],
    clinical_evolutions: [],
  }
}

function addCompletedItem(db: FakeDb, id = '55555555-5555-4555-8555-555555555557') {
  db.tables.treatment_plan_items.push({
    id,
    plan_id: planId,
    tenant_id: tenantId,
    procedure_id: procedureId,
    procedure_name: 'Endodoncia',
    category: 'endodoncia',
    tooth_number: 16,
    surfaces: [],
    area_type: 'tooth',
    area_value: null,
    price: 50,
    discount_percent: 0,
    discount_amount: 0,
    final_price: 50,
    doctor_id: null,
    doctor_name: null,
    status: 'completed',
    notes: null,
    completed_at: '2026-01-02T00:00:00.000Z',
    completed_by: userId,
    created_at: '2026-01-01T00:00:00.000Z',
  })
  return id
}

let db: FakeDb

const validItemInput = {
  procedure_id: procedureId,
  procedure_name: 'Nombre manipulado cliente',
  category: 'cirugia' as const,
  tooth_number: 16,
  surfaces: [],
  area_type: 'tooth' as const,
  area_value: null,
  price: 1,
  discount_percent: 10,
  doctor_id: undefined as string | undefined,
  doctor_name: undefined as string | undefined,
  notes: 'Nota de prestación',
}

beforeEach(() => {
  vi.resetAllMocks()
  db = createFakeDb(seedTables())
  mocks.getUser.mockResolvedValue({
    data: {
      user: {
        id: userId,
        email: 'doc@clinic.test',
        user_metadata: { full_name: 'Dr. Metadata' },
      },
    },
    error: null,
  })
  mocks.createClient.mockResolvedValue({
    auth: { getUser: mocks.getUser },
    from: (table: string) => db.from(table),
  })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => vi.restoreAllMocks())

function expectNoWrites() {
  expect(db.writes()).toEqual([])
  expect(mocks.revalidatePath).not.toHaveBeenCalled()
}

function expectNoCache() {
  expect(mocks.revalidatePath).not.toHaveBeenCalled()
}

describe('treatment plan actions auth, membership and tenant ownership guards', () => {
  const actionCases: Array<[string, () => Promise<unknown>]> = [
    ['getTreatmentPlans', () => getTreatmentPlans(patientId, 'clinic')],
    [
      'createTreatmentPlan',
      () => createTreatmentPlan({ slug: 'clinic', patientId, name: 'Plan Nuevo' }),
    ],
    ['addPlanItem', () => addPlanItem(planId, validItemInput, 'clinic')],
    ['updateItemDiscount', () => updateItemDiscount(itemId, 10, undefined, 'clinic')],
    ['updateItemStatus', () => updateItemStatus(itemId, 'cancelled', undefined, 'clinic')],
    ['deletePlanItem', () => deletePlanItem(itemId, 'clinic')],
    ['deleteTreatmentPlan', () => deleteTreatmentPlan(planId, 'clinic')],
    ['setPrimaryPlan', () => setPrimaryPlan(planId, patientId, 'clinic')],
    ['recordPlanPayment', () => recordPlanPayment(planId, 10, 'clinic')],
  ]

  it.each(actionCases)(
    'rejects unauthenticated %s before any write or cache invalidation',
    async (_name, invoke) => {
      mocks.getUser.mockResolvedValue({ data: { user: null }, error: null })
      await expect(invoke()).rejects.toThrow('Usuario no autenticado')
      expectNoWrites()
    }
  )

  it.each(actionCases)(
    'rejects %s without tenant membership before any write or cache invalidation',
    async (_name, invoke) => {
      db.tables.tenant_members = []
      await expect(invoke()).rejects.toThrow('No tenés membresía para este tenant o consultorio')
      expectNoWrites()
    }
  )

  it.each<[string, () => Promise<unknown>]>([
    ['getTreatmentPlans', () => getTreatmentPlans(otherPatientId, 'clinic')],
    [
      'createTreatmentPlan',
      () => createTreatmentPlan({ slug: 'clinic', patientId: otherPatientId, name: 'Plan Nuevo' }),
    ],
    ['setPrimaryPlan', () => setPrimaryPlan(planId, otherPatientId, 'clinic')],
  ])('rejects cross-tenant patient access in %s with zero writes', async (_name, invoke) => {
    await expect(invoke()).rejects.toThrow(
      'El paciente especificado no pertenece a este consultorio o no existe.'
    )
    expectNoWrites()
  })

  it.each<[string, () => Promise<unknown>, string]>([
    [
      'addPlanItem',
      () => addPlanItem(otherPlanId, validItemInput, 'clinic'),
      'El plan de tratamiento no pertenece a este consultorio o no existe.',
    ],
    [
      'updateItemDiscount',
      () => updateItemDiscount(otherItemId, 10, undefined, 'clinic'),
      'Prestación no encontrada o no pertenece a este consultorio.',
    ],
    [
      'updateItemStatus',
      () => updateItemStatus(otherItemId, 'cancelled', undefined, 'clinic'),
      'Prestación no encontrada o no pertenece a este consultorio.',
    ],
    [
      'deletePlanItem',
      () => deletePlanItem(otherItemId, 'clinic'),
      'Prestación no encontrada o no pertenece a este consultorio.',
    ],
    [
      'deleteTreatmentPlan',
      () => deleteTreatmentPlan(otherPlanId, 'clinic'),
      'El plan de tratamiento no pertenece a este consultorio o no existe.',
    ],
    [
      'setPrimaryPlan',
      () => setPrimaryPlan(otherPlanId, patientId, 'clinic'),
      'El plan de tratamiento no pertenece a este consultorio o no existe.',
    ],
    [
      'recordPlanPayment',
      () => recordPlanPayment(otherPlanId, 10, 'clinic'),
      'El plan de tratamiento no pertenece a este consultorio o no existe.',
    ],
  ])('rejects cross-tenant plan/item access in %s with zero writes', async (_name, invoke, error) => {
    await expect(invoke()).rejects.toThrow(error)
    expectNoWrites()
  })
})

describe('getTreatmentPlans ownership and query shape', () => {
  it('returns tenant-owned plans with numeric financial/item fields and only read queries', async () => {
    const plans = await getTreatmentPlans(patientId, 'clinic')

    expect(plans).toHaveLength(1)
    expect(plans[0]).toMatchObject({
      id: planId,
      tenant_id: tenantId,
      patient_id: patientId,
      name: 'Plan Principal',
      doctor_id: null,
      subtotal: 0,
      total_discount: 0,
      total: 0,
      total_completed: 0,
      total_paid: 0,
      balance: 0,
      progress_percent: 0,
    })
    expect(plans[0].items).toHaveLength(1)
    expect(plans[0].items[0]).toMatchObject({
      id: itemId,
      price: 50,
      discount_percent: 0,
      discount_amount: 0,
      final_price: 50,
    })

    const membershipQuery = db.queriesFor('tenant_members')[0]
    expect(membershipQuery.columns).toBe('tenant_id, tenants!inner(id, slug)')
    expect(membershipQuery.filters).toEqual([
      { method: 'eq', args: ['user_id', userId] },
      { method: 'eq', args: ['tenants.slug', 'clinic'] },
    ])

    const patientQuery = db.queriesFor('patients')[0]
    expect(patientQuery.filters).toEqual([
      { method: 'eq', args: ['id', patientId] },
      { method: 'eq', args: ['tenant_id', tenantId] },
    ])

    const plansQuery = db.queriesFor('treatment_plans')[0]
    expect(plansQuery.columns).toBe('*')
    expect(plansQuery.filters).toEqual([
      { method: 'eq', args: ['patient_id', patientId] },
      { method: 'eq', args: ['tenant_id', tenantId] },
    ])
    expect(plansQuery.orders).toEqual([['created_at', { ascending: true }]])

    const itemsQuery = db.queriesFor('treatment_plan_items')[0]
    expect(itemsQuery.columns).toBe('*')
    expect(itemsQuery.filters).toEqual([
      { method: 'in', args: ['plan_id', [planId]] },
      { method: 'eq', args: ['tenant_id', tenantId] },
    ])
    expect(itemsQuery.orders).toEqual([['created_at', { ascending: true }]])

    expect(db.writes()).toEqual([])
    expectNoCache()
  })
})

describe('createTreatmentPlan security and behavior', () => {
  it('rejects missing patient name or blank plan name before any write', async () => {
    await expect(
      createTreatmentPlan({ slug: 'clinic', patientId: '', name: 'Plan Nuevo' })
    ).rejects.toThrow('El paciente es obligatorio')
    expectNoWrites()

    await expect(
      createTreatmentPlan({ slug: 'clinic', patientId, name: '   ' })
    ).rejects.toThrow('El nombre del plan es obligatorio')
    expectNoWrites()
  })

  it('stores the authenticated doctor UUID, resolves tenant-scoped dentist_id and accepts a matching doctorId', async () => {
    const result = await createTreatmentPlan({
      slug: 'clinic',
      patientId,
      name: '  Plan Nuevo  ',
      description: 'Descripción',
      isPrimary: false,
      specialty: 'operatoria',
      doctorId: userId,
      doctorName: '  Dra. Clienta  ',
    })

    const doctorMemberQuery = db.queriesFor('tenant_members')[1]
    expect(doctorMemberQuery.filters).toEqual([
      { method: 'eq', args: ['user_id', userId] },
      { method: 'eq', args: ['tenant_id', tenantId] },
    ])

    const insertQuery = db.queriesFor('treatment_plans', 'insert')[0]
    expect(insertQuery.payload).toEqual({
      tenant_id: tenantId,
      patient_id: patientId,
      name: 'Plan Nuevo',
      description: 'Descripción',
      is_primary: false,
      specialty: 'operatoria',
      doctor_id: userId,
      dentist_id: 'member-1',
      doctor_name: 'Dra. Clienta',
      status: 'draft',
      items: [],
      subtotal: 0,
      total_discount: 0,
      total: 0,
      total_cost: 0,
      total_completed: 0,
      total_paid: 0,
      balance: 0,
      progress_percent: 0,
    })
    expect(insertQuery.payload.doctor_id).not.toBe(otherUserId)
    expect(result).toMatchObject({
      name: 'Plan Nuevo',
      tenant_id: tenantId,
      patient_id: patientId,
      doctor_id: userId,
      dentist_id: 'member-1',
      doctor_name: 'Dra. Clienta',
      items: [],
    })
    expect(mocks.revalidatePath.mock.calls).toEqual([['/clinic/odontology/treatments']])
  })

  it('falls back to user metadata full_name and email for doctor display name', async () => {
    await createTreatmentPlan({ slug: 'clinic', patientId, name: 'Plan Metadata' })
    expect(db.queriesFor('treatment_plans', 'insert')[0].payload.doctor_name).toBe('Dr. Metadata')

    db = createFakeDb(seedTables())
    mocks.getUser.mockResolvedValue({
      data: { user: { id: userId, email: 'fallback@clinic.test', user_metadata: {} } },
      error: null,
    })
    await createTreatmentPlan({ slug: 'clinic', patientId, name: 'Plan Email' })
    expect(db.queriesFor('treatment_plans', 'insert')[0].payload.doctor_name).toBe(
      'fallback@clinic.test'
    )
  })

  it('rejects a contradictory client doctorId before any DB write', async () => {
    await expect(
      createTreatmentPlan({
        slug: 'clinic',
        patientId,
        name: 'Plan Suplantado',
        doctorId: otherUserId,
        doctorName: 'Dr. Falso',
      })
    ).rejects.toThrow(CONTRADICTORY_DOCTOR_ERROR)
    expectNoWrites()
  })

  it('resets other primary plans before inserting and fails closed if the reset update fails', async () => {
    await createTreatmentPlan({
      slug: 'clinic',
      patientId,
      name: 'Plan Principal',
      isPrimary: true,
    })

    const resetQuery = db.queriesFor('treatment_plans', 'update')[0]
    expect(resetQuery.payload).toEqual({ is_primary: false })
    expect(resetQuery.filters).toEqual([
      { method: 'eq', args: ['patient_id', patientId] },
      { method: 'eq', args: ['tenant_id', tenantId] },
    ])
    const resetIndex = db.queries.indexOf(resetQuery)
    const insertIndex = db.queries.indexOf(db.queriesFor('treatment_plans', 'insert')[0])
    expect(resetIndex).toBeGreaterThanOrEqual(0)
    expect(insertIndex).toBeGreaterThan(resetIndex)
    expect(db.queriesFor('treatment_plans', 'insert')[0].payload.is_primary).toBe(true)

    db = createFakeDb(seedTables())
    mocks.revalidatePath.mockClear()
    db.failOnce('treatment_plans', 'update', 'Reset denied')
    await expect(
      createTreatmentPlan({ slug: 'clinic', patientId, name: 'Plan Fallido', isPrimary: true })
    ).rejects.toThrow('Error al desmarcar plan principal: Reset denied')
    expect(db.queriesFor('treatment_plans', 'insert')).toHaveLength(0)
    expectNoCache()
  })

  it('revalidates only when slug is provided', async () => {
    await createTreatmentPlan({ slug: 'clinic', patientId, name: 'Plan Con Slug' })
    expect(mocks.revalidatePath.mock.calls).toEqual([['/clinic/odontology/treatments']])

    vi.resetAllMocks()
    db = createFakeDb(seedTables())
    mocks.getUser.mockResolvedValue({
      data: { user: { id: userId, email: 'doc@clinic.test', user_metadata: { full_name: 'Dr. Metadata' } } },
      error: null,
    })
    mocks.createClient.mockResolvedValue({
      auth: { getUser: mocks.getUser },
      from: (table: string) => db.from(table),
    })
    await createTreatmentPlan({ patientId, name: 'Plan Sin Slug' })
    expectNoCache()
  })
})

describe('addPlanItem catalog lookup, hardening and financial sync', () => {
  it('inserts catalog-authoritative values, exact payload, syncs plan financials and revalidates', async () => {
    const created = await addPlanItem(planId, validItemInput, 'clinic')

    const insertQuery = db.queriesFor('treatment_plan_items', 'insert')[0]
    expect(insertQuery.payload).toEqual({
      plan_id: planId,
      tenant_id: tenantId,
      procedure_id: procedureId,
      procedure_name: 'Endodoncia Tenant',
      category: 'endodoncia',
      tooth_number: 16,
      surfaces: [],
      area_type: 'tooth',
      area_value: null,
      price: 100,
      discount_percent: 10,
      discount_amount: 10,
      final_price: 90,
      doctor_id: userId,
      doctor_name: 'Dr. Metadata',
      status: 'pending',
      notes: 'Nota de prestación',
    })

    const catalogQueries = db.queriesFor('dental_procedures')
    expect(catalogQueries.length).toBeGreaterThan(0)
    expect(catalogQueries[0].filters).toEqual([
      { method: 'eq', args: ['id', procedureId] },
      { method: 'eq', args: ['is_active', true] },
      { method: 'eq', args: ['tenant_id', tenantId] },
    ])
    expect(
      db.queries.flatMap((query) => query.filters).filter((filter) => filter.method === 'or')
    ).toEqual([])

    const planUpdate = db.queriesFor('treatment_plans', 'update')[0]
    expect(planUpdate.payload).toEqual({
      subtotal: 150,
      total_discount: 10,
      total: 140,
      total_cost: 140,
      total_completed: 0,
      balance: 140,
      progress_percent: 0,
      updated_at: expect.any(String),
    })
    expect(planUpdate.filters).toEqual([
      { method: 'eq', args: ['id', planId] },
      { method: 'eq', args: ['tenant_id', tenantId] },
    ])

    expect(created).toMatchObject({
      procedure_id: procedureId,
      procedure_name: 'Endodoncia Tenant',
      category: 'endodoncia',
      price: 100,
      discount_percent: 10,
      discount_amount: 10,
      final_price: 90,
      doctor_id: userId,
      doctor_name: 'Dr. Metadata',
      status: 'pending',
    })
    expect(mocks.revalidatePath.mock.calls).toEqual([['/clinic/odontology/treatments']])
  })

  it('looks up by code with parameterized .eq and resolves global active catalog rows without interpolation', async () => {
    const globalItem = {
      procedure_id: 'PREV-01',
      area_type: 'arch' as const,
      area_value: 'AS',
      discount_percent: 0,
    }
    const created = await addPlanItem(planId, globalItem, 'clinic')

    expect(created).toMatchObject({
      procedure_id: globalProcedureId,
      procedure_name: 'Profilaxis Global',
      category: 'prevencion',
      price: 40,
      area_type: 'arch',
      area_value: 'AS',
    })

    const catalogQueries = db.queriesFor('dental_procedures')
    expect(catalogQueries.some((query) =>
      query.filters.some(
        (filter) =>
          filter.method === 'eq' &&
          filter.args[0] === 'code' &&
          filter.args[1] === 'PREV-01'
      )
    )).toBe(true)
    expect(catalogQueries.some((query) =>
      query.filters.some(
        (filter) =>
          filter.method === 'eq' &&
          filter.args[0] === 'id' &&
          filter.args[1] === 'PREV-01'
      )
    )).toBe(false)
    expect(catalogQueries.some((query) =>
      query.filters.some(
        (filter) =>
          filter.method === 'is' &&
          filter.args[0] === 'tenant_id' &&
          filter.args[1] === null
      )
    )).toBe(true)
    expect(
      db.queries.flatMap((query) => query.filters).filter((filter) => filter.method === 'or')
    ).toEqual([])
  })

  it('never interpolates a malicious procedure reference into a PostgREST filter and fails closed', async () => {
    const malicious = 'PREV-01,id.eq.other-tenant'
    await expect(
      addPlanItem(
        planId,
        { procedure_id: malicious, area_type: 'general', discount_percent: 0 },
        'clinic'
      )
    ).rejects.toThrow(CATALOG_NOT_AVAILABLE_ERROR)
    expectNoWrites()

    const catalogQueries = db.queriesFor('dental_procedures')
    const serialized = JSON.stringify(catalogQueries.map((query) => query.filters))
    expect(serialized).toContain(malicious)
    expect(
      db.queries.flatMap((query) => query.filters).filter((filter) => filter.method === 'or')
    ).toEqual([])
    for (const query of catalogQueries) {
      for (const filter of query.filters) {
        if (filter.method === 'eq') {
          expect(['code', 'is_active', 'tenant_id', 'id']).toContain(filter.args[0])
        }
      }
    }
  })

  it.each([
    [
      'other-tenant procedure id',
      otherProcedureId,
      { area_type: 'general' as const },
    ],
    [
      'other-tenant procedure code',
      'OTHER-01',
      { area_type: 'general' as const },
    ],
    [
      'inactive procedure id',
      inactiveProcedureId,
      { area_type: 'general' as const },
    ],
    [
      'inactive procedure code',
      'INACTIVE-01',
      { area_type: 'general' as const },
    ],
  ])('fails closed for %s before any write', async (_label, procedureRef, extra) => {
    await expect(
      addPlanItem(
        planId,
        { procedure_id: procedureRef, discount_percent: 0, ...extra },
        'clinic'
      )
    ).rejects.toThrow(CATALOG_NOT_AVAILABLE_ERROR)
    expectNoWrites()
  })

  it('accepts tenant-owned and global active catalog rows', async () => {
    const tenantCreated = await addPlanItem(planId, validItemInput, 'clinic')
    expect(tenantCreated.procedure_id).toBe(procedureId)

    db = createFakeDb(seedTables())
    mocks.createClient.mockResolvedValue({
      auth: { getUser: mocks.getUser },
      from: (table: string) => db.from(table),
    })
    const globalCreated = await addPlanItem(
      planId,
      { procedure_id: globalProcedureId, area_type: 'arch', area_value: 'AI', discount_percent: 0 },
      'clinic'
    )
    expect(globalCreated.procedure_id).toBe(globalProcedureId)
  })

  it.each([
    [
      'clinical rule',
      {
        procedure_id: globalProcedureId,
        area_type: 'tooth' as const,
        tooth_number: 16,
        discount_percent: 0,
      },
      'Regla clínica infringida: Esta prestación está configurada para aplicarse a una arcada completa (AS o AI), no a piezas individuales o sextantes.',
    ],
    [
      'percent pricing rule',
      {
        procedure_id: procedureId,
        tooth_number: 16,
        area_type: 'tooth' as const,
        discount_percent: 150,
      },
      'Error en arancel/descuento: El porcentaje de descuento debe estar entre 0% y 100%.',
    ],
    [
      'custom amount pricing rule',
      {
        procedure_id: procedureId,
        tooth_number: 16,
        area_type: 'tooth' as const,
        discount_percent: 0,
        discount_amount: 200,
      },
      'Error en arancel/descuento: El monto de descuento no puede ser mayor que el arancel base.',
    ],
  ])('rejects %s before any write', async (_label, itemData, error) => {
    await expect(addPlanItem(planId, itemData, 'clinic')).rejects.toThrow(error)
    expectNoWrites()
  })

  it('rejects a contradictory client doctor_id before any write and stores auth UUID when matching', async () => {
    await expect(
      addPlanItem(
        planId,
        { ...validItemInput, doctor_id: otherUserId, doctor_name: 'Dr. Falso' },
        'clinic'
      )
    ).rejects.toThrow(CONTRADICTORY_DOCTOR_ERROR)
    expectNoWrites()

    await addPlanItem(
      planId,
      { ...validItemInput, doctor_id: userId, doctor_name: '  Dra. Ítem  ' },
      'clinic'
    )
    expect(db.queriesFor('treatment_plan_items', 'insert')[0].payload).toMatchObject({
      doctor_id: userId,
      doctor_name: 'Dra. Ítem',
    })
  })

  it('resolves doctor display name from email when metadata full_name is absent', async () => {
    mocks.getUser.mockResolvedValue({
      data: { user: { id: userId, email: 'item@clinic.test', user_metadata: {} } },
      error: null,
    })
    await addPlanItem(planId, validItemInput, 'clinic')
    expect(db.queriesFor('treatment_plan_items', 'insert')[0].payload.doctor_name).toBe(
      'item@clinic.test'
    )
  })
})

describe('updateItemDiscount validation, completed guard and sync', () => {
  it.each([
    [
      150,
      undefined,
      'Descuento inválido: El porcentaje de descuento debe estar entre 0% y 100%.',
    ],
    [
      0,
      -5,
      'Descuento inválido: El monto de descuento no puede ser negativo.',
    ],
    [
      0,
      60,
      'Descuento inválido: El monto de descuento no puede ser mayor que el arancel base.',
    ],
  ] satisfies Array<[number, number | undefined, string]>)(
    'rejects percent/custom amounts before any write (%#)',
    async (percent, custom, error) => {
      await expect(
        updateItemDiscount(itemId, percent, custom, 'clinic')
      ).rejects.toThrow(error)
      expectNoWrites()
    }
  )

  it('rejects completed items before any write or cache invalidation', async () => {
    const completedId = addCompletedItem(db)
    await expect(updateItemDiscount(completedId, 10, undefined, 'clinic')).rejects.toThrow(
      COMPLETED_ITEM_IMMUTABLE_ERROR
    )
    expectNoWrites()
  })

  it('updates discount, syncs plan financials and revalidates', async () => {
    const updated = await updateItemDiscount(itemId, 20, undefined, 'clinic')

    const itemUpdate = db.queriesFor('treatment_plan_items', 'update')[0]
    expect(itemUpdate.payload).toEqual({
      discount_percent: 20,
      discount_amount: 10,
      final_price: 40,
      updated_at: expect.any(String),
    })
    expect(itemUpdate.filters).toEqual([
      { method: 'eq', args: ['id', itemId] },
      { method: 'eq', args: ['tenant_id', tenantId] },
    ])

    const planUpdate = db.queriesFor('treatment_plans', 'update')[0]
    expect(planUpdate.payload).toEqual({
      subtotal: 50,
      total_discount: 10,
      total: 40,
      total_cost: 40,
      total_completed: 0,
      balance: 40,
      progress_percent: 0,
      updated_at: expect.any(String),
    })
    expect(updated).toMatchObject({
      id: itemId,
      price: 50,
      discount_percent: 20,
      discount_amount: 10,
      final_price: 40,
    })
    expect(mocks.revalidatePath.mock.calls).toEqual([['/clinic/odontology/treatments']])
  })
})

describe('updateItemStatus enum, completed immutability and metadata sync', () => {
  it('rejects invalid runtime status values before any write', async () => {
    await expect(
      updateItemStatus(itemId, 'bogus' as TreatmentPlanItemStatus, undefined, 'clinic')
    ).rejects.toThrow('Estado de prestación inválido.')
    expectNoWrites()
  })

  it('rejects direct transition to completed with the exact branch error', async () => {
    await expect(
      updateItemStatus(itemId, 'completed', undefined, 'clinic')
    ).rejects.toThrow(COMPLETED_TARGET_ERROR)
    expectNoWrites()
  })

  it.each<[TreatmentPlanItemStatus, Record<string, unknown> | undefined]>([
    ['pending', undefined],
    ['cancelled', undefined],
    ['pending', { notes: 'Intento de nota' }],
    ['cancelled', { notes: 'Intento de nota', doctorId: otherUserId }],
  ])(
    'rejects transitions and metadata edits on already-completed items before any write (%#)',
    async (status, metadata) => {
      const completedId = addCompletedItem(db)
      await expect(
        updateItemStatus(completedId, status, metadata, 'clinic')
      ).rejects.toThrow(COMPLETED_ITEM_IMMUTABLE_ERROR)
      expectNoWrites()
    }
  )

  it('updates status and notes metadata, ignores spoofed doctor metadata, syncs plan and revalidates', async () => {
    const updated = await updateItemStatus(
      itemId,
      'cancelled',
      {
        notes: 'Nota clínica',
        doctorId: otherUserId,
        doctorName: 'Dr. Falso',
        completedBy: otherUserId,
        evolution_id: 'fake-evolution',
      },
      'clinic'
    )

    const itemUpdate = db.queriesFor('treatment_plan_items', 'update')[0]
    expect(itemUpdate.payload).toEqual({
      status: 'cancelled',
      completed_at: null,
      completed_by: null,
      updated_at: expect.any(String),
      notes: 'Nota clínica',
    })
    expect(itemUpdate.payload).not.toHaveProperty('doctor_id')
    expect(itemUpdate.payload).not.toHaveProperty('doctor_name')
    expect(itemUpdate.payload).not.toHaveProperty('evolution_id')

    const planUpdate = db.queriesFor('treatment_plans', 'update')[0]
    expect(planUpdate.payload).toEqual({
      subtotal: 50,
      total_discount: 0,
      total: 50,
      total_cost: 50,
      total_completed: 0,
      balance: 50,
      progress_percent: 0,
      updated_at: expect.any(String),
    })
    expect(updated).toMatchObject({ id: itemId, status: 'cancelled', notes: 'Nota clínica' })
    expect(mocks.revalidatePath.mock.calls).toEqual([['/clinic/odontology/treatments']])
  })

  it('preserves status transitions without metadata notes payload', async () => {
    await updateItemStatus(itemId, 'cancelled', undefined, 'clinic')
    const itemUpdate = db.queriesFor('treatment_plan_items', 'update')[0]
    expect(itemUpdate.payload).not.toHaveProperty('notes')
    expect(itemUpdate.payload).toMatchObject({
      status: 'cancelled',
      completed_at: null,
      completed_by: null,
    })
  })
})

describe('deletePlanItem completed guard and success flow', () => {
  it('rejects completed items before any delete or sync write', async () => {
    const completedId = addCompletedItem(db)
    await expect(deletePlanItem(completedId, 'clinic')).rejects.toThrow(
      COMPLETED_ITEM_IMMUTABLE_ERROR
    )
    expectNoWrites()
  })

  it('deletes a pending tenant-owned item, syncs financials and revalidates', async () => {
    const result = await deletePlanItem(itemId, 'clinic')
    expect(result).toEqual({ success: true })

    const deleteQuery = db.queriesFor('treatment_plan_items', 'delete')[0]
    expect(deleteQuery.filters).toEqual([
      { method: 'eq', args: ['id', itemId] },
      { method: 'eq', args: ['tenant_id', tenantId] },
    ])
    const planUpdate = db.queriesFor('treatment_plans', 'update')[0]
    expect(planUpdate.payload).toEqual({
      subtotal: 0,
      total_discount: 0,
      total: 0,
      total_cost: 0,
      total_completed: 0,
      balance: 0,
      progress_percent: 0,
      updated_at: expect.any(String),
    })
    expect(db.queries.indexOf(deleteQuery)).toBeLessThan(db.queries.indexOf(planUpdate))
    expect(mocks.revalidatePath.mock.calls).toEqual([['/clinic/odontology/treatments']])
  })
})

describe('deleteTreatmentPlan clinical history guards', () => {
  it('rejects plans with completed items using one clear Spanish error and zero deletes', async () => {
    addCompletedItem(db)
    await expect(deleteTreatmentPlan(planId, 'clinic')).rejects.toThrow(PLAN_DELETE_BLOCKED_ERROR)
    expectNoWrites()
    expect(db.queriesFor('treatment_plans', 'delete')).toHaveLength(0)
  })

  it('rejects plans with existing clinical evolutions using the same error and zero deletes', async () => {
    db.tables.clinical_evolutions.push({
      id: 'evolution-1',
      plan_id: planId,
      tenant_id: tenantId,
      patient_id: patientId,
    })
    await expect(deleteTreatmentPlan(planId, 'clinic')).rejects.toThrow(PLAN_DELETE_BLOCKED_ERROR)
    expectNoWrites()
    expect(db.queriesFor('treatment_plans', 'delete')).toHaveLength(0)
  })

  it('deletes a plan without completed items or evolutions and revalidates', async () => {
    db.tables.clinical_evolutions.push({
      id: 'other-evolution',
      plan_id: otherPlanId,
      tenant_id: otherTenantId,
      patient_id: otherPatientId,
    })
    const result = await deleteTreatmentPlan(planId, 'clinic')
    expect(result).toEqual({ success: true })

    const deleteQuery = db.queriesFor('treatment_plans', 'delete')[0]
    expect(deleteQuery.filters).toEqual([
      { method: 'eq', args: ['id', planId] },
      { method: 'eq', args: ['tenant_id', tenantId] },
    ])
    expect(mocks.revalidatePath.mock.calls).toEqual([['/clinic/odontology/treatments']])
  })
})

describe('setPrimaryPlan ownership, two-step update and errors', () => {
  it('unsets other plans then sets the selected plan as primary and revalidates', async () => {
    const result = await setPrimaryPlan(planId, patientId, 'clinic')
    expect(result).toEqual({ success: true })

    const updates = db.queriesFor('treatment_plans', 'update')
    expect(updates).toHaveLength(2)
    expect(updates[0].payload).toEqual({ is_primary: false })
    expect(updates[0].filters).toEqual([
      { method: 'eq', args: ['patient_id', patientId] },
      { method: 'eq', args: ['tenant_id', tenantId] },
    ])
    expect(updates[1].payload).toEqual({
      is_primary: true,
      updated_at: expect.any(String),
    })
    expect(updates[1].filters).toEqual([
      { method: 'eq', args: ['id', planId] },
      { method: 'eq', args: ['tenant_id', tenantId] },
    ])
    expect(mocks.revalidatePath.mock.calls).toEqual([['/clinic/odontology/treatments']])
  })

  it('rejects a plan that belongs to a different patient of the same tenant with zero writes', async () => {
    const sameTenantOtherPatientId = '33333333-3333-4333-8333-333333333339'
    db.tables.patients.push({ id: sameTenantOtherPatientId, tenant_id: tenantId })
    await expect(setPrimaryPlan(planId, sameTenantOtherPatientId, 'clinic')).rejects.toThrow(
      PLAN_PATIENT_MISMATCH_ERROR
    )
    expectNoWrites()
  })

  it('fails closed when the primary reset update returns an error', async () => {
    db.failOnce('treatment_plans', 'update', 'Reset denied')
    await expect(setPrimaryPlan(planId, patientId, 'clinic')).rejects.toThrow(
      'Error al desmarcar plan principal: Reset denied'
    )
    expect(db.queriesFor('treatment_plans', 'update')).toHaveLength(1)
    expectNoCache()
  })
})

describe('recordPlanPayment clamp, sync, revalidation and error propagation', () => {
  it('clamps negative payments to zero, syncs financials and revalidates', async () => {
    const result = await recordPlanPayment(planId, -50, 'clinic')
    expect(result).toEqual({ balance: 50, total_paid: 0 })

    const paymentUpdate = db.queriesFor('treatment_plans', 'update')[0]
    expect(paymentUpdate.payload).toEqual({
      total_paid: 0,
      updated_at: expect.any(String),
    })
    expect(paymentUpdate.filters).toEqual([
      { method: 'eq', args: ['id', planId] },
      { method: 'eq', args: ['tenant_id', tenantId] },
    ])

    const syncUpdate = db.queriesFor('treatment_plans', 'update')[1]
    expect(syncUpdate.payload).toEqual({
      subtotal: 50,
      total_discount: 0,
      total: 50,
      total_cost: 50,
      total_completed: 0,
      balance: 50,
      progress_percent: 0,
      updated_at: expect.any(String),
    })
    expect(mocks.revalidatePath.mock.calls).toEqual([['/clinic/odontology/treatments']])
  })

  it('stores positive payments and returns the recalculated balance', async () => {
    const result = await recordPlanPayment(planId, 20, 'clinic')
    expect(result).toEqual({ balance: 30, total_paid: 20 })
    expect(db.queriesFor('treatment_plans', 'update')[0].payload).toMatchObject({ total_paid: 20 })
  })

  it('propagates payment update errors without syncing or revalidating', async () => {
    db.failOnce('treatment_plans', 'update', 'Payment denied')
    await expect(recordPlanPayment(planId, 20, 'clinic')).rejects.toThrow(
      'Error al registrar pago: Payment denied'
    )
    expect(db.queriesFor('treatment_plans', 'update')).toHaveLength(1)
    expectNoCache()
  })

  it('propagates sync read errors after the payment update without invalidation', async () => {
    db.failOnce('treatment_plan_items', 'select', 'Items unavailable')
    await expect(recordPlanPayment(planId, 20, 'clinic')).rejects.toThrow(
      'Error al obtener los ítems del plan: Items unavailable'
    )
    const updates = db.queriesFor('treatment_plans', 'update')
    expect(updates).toHaveLength(1)
    expect(updates[0].payload).toMatchObject({ total_paid: 20 })
    expectNoCache()
  })
})
