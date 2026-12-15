import { describe, it, expect, vi, beforeEach } from 'vitest'

type RecordRow = { id: string; tenant_id: string; status: string }
type ToothRow = {
  id: string
  dental_record_id: string
  tenant_id: string
  tooth_number: number
  status: string
  surfaces: Record<string, string> | null
}

const db: {
  records: RecordRow[]
  teeth: ToothRow[]
  calls: string[]
  nextId: number
  user: { id: string } | null
  role: string
  permissionAllowed: boolean
} = {
  records: [],
  teeth: [],
  calls: [],
  nextId: 1,
  user: { id: 'user-1' },
  role: 'doctor',
  permissionAllowed: true,
}

function makeClient() {
  return {
    auth: { getUser: async () => ({ data: { user: db.user } }) },
    from(table: string) {
      if (table === 'tenant_members') {
        const membershipQuery = {
          select: () => membershipQuery,
          eq: () => membershipQuery,
          maybeSingle: async () => ({ data: { role: db.role }, error: null }),
        }
        return membershipQuery
      }

      if (table === 'role_permissions') {
        const permissionQuery = {
          select: () => permissionQuery,
          eq: () => permissionQuery,
          maybeSingle: async () => (
            { data: db.permissionAllowed ? { is_allowed: true } : null, error: null }
          ),
        }
        return permissionQuery
      }

      const state: {
        op: 'select' | 'insert' | 'update' | 'delete'
        payload?: unknown
        filters: Array<[string, unknown]>
      } = { op: 'select', filters: [] }

      const matches = (row: Record<string, unknown>) =>
        state.filters.every(([column, value]) => row[column] === value)

      const execute = () => {
        if (table === 'dental_records') {
          if (state.op === 'select') {
            return { data: db.records.filter(matches).map((r) => ({ ...r })), error: null }
          }
          if (state.op === 'update') {
            db.records.filter(matches).forEach((r) => Object.assign(r, state.payload))
            db.calls.push('update:dental_records')
            return { data: null, error: null }
          }
        }

        if (table === 'odontogram_teeth') {
          if (state.op === 'select') {
            return { data: db.teeth.filter(matches).map((t) => ({ ...t })), error: null }
          }
          if (state.op === 'insert') {
            for (const row of state.payload as Array<Omit<ToothRow, 'id'>>) {
              db.teeth.push({ id: `new-${db.nextId++}`, ...row })
              db.calls.push('insert:tooth')
            }
            return { data: null, error: null }
          }
          if (state.op === 'update') {
            db.teeth.filter(matches).forEach((t) => Object.assign(t, state.payload))
            db.calls.push('update:tooth')
            return { data: null, error: null }
          }
          if (state.op === 'delete') {
            db.teeth = db.teeth.filter((t) => !matches(t))
            db.calls.push('delete:tooth')
            return { data: null, error: null }
          }
        }

        throw new Error(`unexpected query: ${table}.${state.op}`)
      }

      const query: Record<string, any> = {
        select: () => {
          state.op = 'select'
          return query
        },
        insert: (rows: unknown) => {
          state.op = 'insert'
          state.payload = rows
          return query
        },
        update: (payload: unknown) => {
          state.op = 'update'
          state.payload = payload
          return query
        },
        delete: () => {
          state.op = 'delete'
          return query
        },
        eq: (column: string, value: unknown) => {
          state.filters.push([column, value])
          return query
        },
        maybeSingle: async () => {
          const result = execute()
          const rows = result.data as unknown[] | null
          return { data: rows?.[0] ?? null, error: result.error }
        },
        then: (onFulfilled?: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) =>
          Promise.resolve(execute()).then(onFulfilled, onRejected),
      }

      return query
    },
  }
}

vi.mock('@/lib/supabase/server', () => ({ createClient: async () => makeClient() }))
vi.mock('@/lib/tenant/getTenantId', () => ({ getCachedTenantId: async () => 'tenant-1' }))
vi.mock('next/navigation', () => ({ redirect: () => {}, headers: async () => new Map() }))
vi.mock('@/lib/audit/logger', () => ({ logAuditEvent: async () => {} }))

const { updateDentalRecord } = await import('./actions')

function makeFormData(teeth: unknown) {
  const formData = new FormData()
  formData.set('odontogram_teeth', typeof teeth === 'string' ? teeth : JSON.stringify(teeth))
  return formData
}

const toothOps = () => db.calls.filter((call) => call !== 'update:dental_records')

beforeEach(() => {
  db.user = { id: 'user-1' }
  db.role = 'doctor'
  db.permissionAllowed = true
  db.records = [{ id: 'rec-1', tenant_id: 'tenant-1', status: 'open' }]
  db.teeth = [
    { id: 'tooth-1', dental_record_id: 'rec-1', tenant_id: 'tenant-1', tooth_number: 11, status: 'caries', surfaces: null },
    { id: 'tooth-2', dental_record_id: 'rec-1', tenant_id: 'tenant-1', tooth_number: 12, status: 'healthy', surfaces: { oclusal: 'filling' } },
  ]
  db.calls = []
  db.nextId = 1
})

describe('updateDentalRecord: inmutabilidad del odontograma', () => {
  it('un guardado sobre un registro open no borra ni reescribe los dientes sin cambios', async () => {
    const before = JSON.stringify(db.teeth)

    const result = await updateDentalRecord(
      'clinica',
      'rec-1',
      makeFormData([
        { tooth_number: 11, status: 'caries' },
        { tooth_number: 12, status: 'healthy', surfaces: { oclusal: 'filling' } },
      ])
    )

    expect(result).toBeUndefined()
    expect(toothOps()).toEqual([])
    expect(JSON.stringify(db.teeth)).toBe(before)
  })

  it('un guardado sobre un registro signed_locked devuelve error y no escribe nada', async () => {
    db.records[0].status = 'signed_locked'
    const recordsBefore = JSON.stringify(db.records)
    const teethBefore = JSON.stringify(db.teeth)

    const result = await updateDentalRecord(
      'clinica',
      'rec-1',
      makeFormData([{ tooth_number: 11, status: 'healthy' }])
    )

    expect(result).toEqual({
      error: 'La evaluación inicial está cerrada; registrá los cambios en una evolución',
    })
    expect(db.calls).toEqual([])
    expect(JSON.stringify(db.records)).toBe(recordsBefore)
    expect(JSON.stringify(db.teeth)).toBe(teethBefore)
  })

  it('borra las piezas que desaparecen del payload y conserva las demas', async () => {
    const result = await updateDentalRecord(
      'clinica',
      'rec-1',
      makeFormData([{ tooth_number: 11, status: 'caries' }])
    )

    expect(result).toBeUndefined()
    expect(db.teeth.map((tooth) => tooth.tooth_number)).toEqual([11])
    expect(db.teeth[0].id).toBe('tooth-1')
    expect(db.calls).toEqual(['update:dental_records', 'delete:tooth'])
  })

  it('actualiza por id la pieza modificada sin borrarla ni reinsertarla', async () => {
    const result = await updateDentalRecord(
      'clinica',
      'rec-1',
      makeFormData([
        { tooth_number: 11, status: 'filling' },
        { tooth_number: 12, status: 'healthy', surfaces: { oclusal: 'filling' } },
      ])
    )

    expect(result).toBeUndefined()
    expect(db.calls).toEqual(['update:dental_records', 'update:tooth'])
    expect(db.teeth.find((tooth) => tooth.tooth_number === 11)).toMatchObject({
      id: 'tooth-1',
      status: 'filling',
    })
    expect(db.teeth).toHaveLength(2)
  })

  it('inserta la pieza nueva sin tocar las existentes', async () => {
    const result = await updateDentalRecord(
      'clinica',
      'rec-1',
      makeFormData([
        { tooth_number: 11, status: 'caries' },
        { tooth_number: 12, status: 'healthy', surfaces: { oclusal: 'filling' } },
        { tooth_number: 13, status: 'healthy' },
      ])
    )

    expect(result).toBeUndefined()
    expect(db.calls).toEqual(['update:dental_records', 'insert:tooth'])
    expect(db.teeth).toHaveLength(3)
    expect(db.teeth.filter((tooth) => tooth.tooth_number === 13)).toHaveLength(1)
  })

  it('no toca el odontograma si el formulario no trae el campo', async () => {
    const teetBefore = JSON.stringify(db.teeth)

    const result = await updateDentalRecord('clinica', 'rec-1', new FormData())

    expect(result).toBeUndefined()
    expect(toothOps()).toEqual([])
    expect(JSON.stringify(db.teeth)).toBe(teetBefore)
  })

  it('un payload ilegible conserva las piezas existentes en lugar de vaciarlas', async () => {
    const before = JSON.stringify(db.teeth)

    const result = await updateDentalRecord('clinica', 'rec-1', makeFormData('{no-es-json'))

    expect(result).toBeUndefined()
    expect(db.calls).toEqual(['update:dental_records'])
    expect(JSON.stringify(db.teeth)).toBe(before)
  })
})
