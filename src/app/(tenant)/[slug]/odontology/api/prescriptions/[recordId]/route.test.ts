import { describe, it, expect, vi, beforeEach } from 'vitest'

type Row = Record<string, unknown>

const state: {
  user: { id: string; email: string } | null
  tenantId: string | null
  members: Row[]
  permissions: Row[]
  records: Row[]
  prescriptions: Row[]
  tables: string[]
  writes: Array<{ table: string; kind: 'delete' | 'insert'; payload?: unknown }>
} = {
  user: null,
  tenantId: 'tenant-1',
  members: [],
  permissions: [],
  records: [],
  prescriptions: [],
  tables: [],
  writes: [],
}

function rowsFor(table: string): Row[] {
  switch (table) {
    case 'tenant_members': return state.members
    case 'role_permissions': return state.permissions
    case 'dental_records': return state.records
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
vi.mock('@/lib/tenant/getTenantId', () => ({ getCachedTenantId: async () => state.tenantId }))

const { GET, POST } = await import('./route')

function context(slug = 'clinica', recordId = 'record-1') {
  return { params: Promise.resolve({ slug, recordId }) }
}

function post(items: unknown[]) {
  return new Request('http://localhost/x', { method: 'POST', body: JSON.stringify({ items }) })
}

const ITEM = {
  medication_name: 'Amoxicilina',
  dosage: '500 mg',
  frequency: 'c/8h',
  duration: '7 días',
  instructions: 'con comida',
  quantity: 21,
}

beforeEach(() => {
  state.user = { id: 'user-1', email: 'dentist@denti.app' }
  state.tenantId = 'tenant-1'
  state.members = [{ id: 'm1', user_id: 'user-1', tenant_id: 'tenant-1', role: 'doctor' }]
  state.permissions = [
    { tenant_id: 'tenant-1', role: 'doctor', permission_key: 'view_odontology', is_allowed: true },
    { tenant_id: 'tenant-1', role: 'doctor', permission_key: 'create_form033', is_allowed: true },
  ]
  state.records = [{ id: 'record-1', tenant_id: 'tenant-1', status: 'open' }]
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
    const res = await POST(post([]), context())
    expect(res.status).toBe(403)
    expect(state.writes).toEqual([])
  })

  it('POST con membresía sigue guardando las recetas (comportamiento previo)', async () => {
    const res = await POST(post([ITEM]), context())
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ success: true })
    expect(state.writes.map((w) => w.kind)).toEqual(['delete', 'insert'])
    expect(state.writes[1].payload).toEqual([
      expect.objectContaining({ dental_record_id: 'record-1', tenant_id: 'tenant-1', medication_name: 'Amoxicilina' }),
    ])
  })
})

describe('S14/S15 — permiso del llamador en el Route Handler de recetas', () => {
  it('GET sin view_odontology devuelve 403 y no lee recetas', async () => {
    state.permissions = state.permissions.filter((p) => p.permission_key !== 'view_odontology')
    const res = await GET(new Request('http://localhost/x'), context())
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'No autorizado' })
    expect(state.tables).not.toContain('prescriptions')
  })

  it('POST sin create_form033 devuelve 403 y no escribe', async () => {
    state.permissions = state.permissions.filter((p) => p.permission_key !== 'create_form033')
    const res = await POST(post([ITEM]), context())
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'No autorizado' })
    expect(state.writes).toEqual([])
    expect(state.tables).not.toContain('prescriptions')
  })

  it('POST de un admin sin filas en role_permissions escribe (bypass de admin)', async () => {
    state.members = [{ id: 'm1', user_id: 'user-1', tenant_id: 'tenant-1', role: 'admin' }]
    state.permissions = []
    const res = await POST(post([ITEM]), context())
    expect(res.status).toBe(200)
    expect(state.writes.map((w) => w.kind)).toEqual(['delete', 'insert'])
  })

  it('POST sobre un registro signed_locked devuelve 409 y no escribe nada', async () => {
    state.records = [{ id: 'record-1', tenant_id: 'tenant-1', status: 'signed_locked' }]
    const res = await POST(post([ITEM]), context())
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({
      error: 'La evaluación inicial está cerrada; registrá los cambios en una evolución',
    })
    expect(state.writes).toEqual([])
    expect(state.tables).not.toContain('prescriptions')
  })

  it('POST sin registro clínico devuelve 404 y no escribe', async () => {
    const res = await POST(post([ITEM]), context('clinica', 'record-inexistente'))
    expect(res.status).toBe(404)
    expect(state.writes).toEqual([])
  })

  it('POST sobre un registro open del tenant escribe (camino permitido)', async () => {
    const res = await POST(post([ITEM]), context())
    expect(res.status).toBe(200)
    expect(state.writes.every((w) => w.table === 'prescriptions')).toBe(true)
  })
})
