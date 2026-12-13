import { describe, it, expect, vi, beforeEach } from 'vitest'

type Row = Record<string, unknown>

const state: {
  user: { id: string; email: string } | null
  tenantId: string | null
  members: Row[]
  prescriptions: Row[]
  tables: string[]
  writes: Array<{ table: string; kind: 'delete' | 'insert'; payload?: unknown }>
} = {
  user: null,
  tenantId: 'tenant-1',
  members: [],
  prescriptions: [],
  tables: [],
  writes: [],
}

function rowsFor(table: string): Row[] {
  switch (table) {
    case 'tenant_members': return state.members
    case 'prescriptions': return state.prescriptions
    default: return []
  }
}

function matchFilters(rows: Row[], filters: Record<string, string>) {
  return rows.filter((row) => Object.entries(filters).every(([col, val]) => String(row[col]) === val))
}

function makeClient() {
  return {
    auth: { getUser: async () => ({ data: { user: state.user } }) },
    from(table: string) {
      state.tables.push(table)
      const filters: Record<string, string> = {}
      let kind: 'select' | 'delete' | 'insert' = 'select'
      let payload: unknown

      const resolveOp = () => {
        if (kind === 'delete' || kind === 'insert') {
          state.writes.push({ table, kind, payload })
          return { data: null, error: null }
        }
        return { data: matchFilters(rowsFor(table), filters), error: null }
      }

      const q = {
        select: () => q,
        delete: () => { kind = 'delete'; return q },
        insert: (next: unknown) => { kind = 'insert'; payload = next; return q },
        eq: (col: string, val: string) => { filters[col] = val; return q },
        order: () => q,
        single: async () => {
          if (kind !== 'select') return resolveOp()
          const rows = matchFilters(rowsFor(table), filters)
          return { data: rows[0] ?? null, error: rows[0] ? null : { message: 'not found' } }
        },
        maybeSingle: async () => {
          if (kind !== 'select') return resolveOp()
          const rows = matchFilters(rowsFor(table), filters)
          return { data: rows[0] ?? null, error: null }
        },
        then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) =>
          Promise.resolve(resolveOp()).then(res, rej),
      }
      return q
    },
  }
}

vi.mock('@/lib/supabase/server', () => ({ createClient: async () => makeClient() }))
vi.mock('../../../actions', () => ({ getTenantId: async () => state.tenantId }))

const { GET, POST } = await import('./route')

function context(slug = 'clinica', recordId = 'record-1') {
  return { params: Promise.resolve({ slug, recordId }) }
}

beforeEach(() => {
  state.user = { id: 'user-1', email: 'dentist@denti.app' }
  state.tenantId = 'tenant-1'
  state.members = [{ id: 'm1', user_id: 'user-1', tenant_id: 'tenant-1', role: 'doctor' }]
  state.prescriptions = [
    { id: 'rx-1', tenant_id: 'tenant-1', dental_record_id: 'record-1', medication_name: 'Ibuprofeno' },
    { id: 'rx-2', tenant_id: 'tenant-2', dental_record_id: 'record-1', medication_name: 'Ajena' },
  ]
  state.tables = []
  state.writes = []
})

describe('S12 — Route Handler de recetas exige sesión y membresía', () => {
  it('GET sin sesión devuelve 401 sin consultar recetas', async () => {
    state.user = null
    const res = await GET(new Request('http://localhost/x'), context())
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'No autorizado' })
    expect(state.tables).not.toContain('prescriptions')
  })

  it('GET sin membresía en el tenant devuelve 403 sin consultar recetas', async () => {
    state.members = []
    const res = await GET(new Request('http://localhost/x'), context())
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'No autorizado' })
    expect(state.tables).not.toContain('prescriptions')
  })

  it('GET con membresía devuelve sólo las recetas del tenant (comportamiento previo)', async () => {
    const res = await GET(new Request('http://localhost/x'), context())
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual([
      { id: 'rx-1', tenant_id: 'tenant-1', dental_record_id: 'record-1', medication_name: 'Ibuprofeno' },
    ])
  })

  it('POST sin membresía devuelve 403 y no escribe', async () => {
    state.members = []
    const res = await POST(
      new Request('http://localhost/x', { method: 'POST', body: JSON.stringify({ items: [] }) }),
      context()
    )
    expect(res.status).toBe(403)
    expect(state.writes).toEqual([])
  })

  it('POST con membresía sigue guardando las recetas (comportamiento previo)', async () => {
    const res = await POST(
      new Request('http://localhost/x', {
        method: 'POST',
        body: JSON.stringify({
          items: [{
            medication_name: 'Amoxicilina', dosage: '500 mg', frequency: 'c/8h',
            duration: '7 días', instructions: 'con comida', quantity: 21,
          }],
        }),
      }),
      context()
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ success: true })
    expect(state.writes.map((w) => w.kind)).toEqual(['delete', 'insert'])
    expect(state.writes[1].payload).toEqual([
      expect.objectContaining({ dental_record_id: 'record-1', tenant_id: 'tenant-1', medication_name: 'Amoxicilina' }),
    ])
  })
})
