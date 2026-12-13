import { describe, it, expect, vi, beforeEach } from 'vitest'

type Row = Record<string, unknown>

const state: {
  user: { id: string; email: string } | null
  tenantId: string | null
  headerSlug: string | null
  tables: Record<string, Row[]>
  writes: Array<{ table: string; kind: 'insert' | 'update' | 'delete'; payload?: unknown }>
  reads: string[]
} = { user: null, tenantId: null, headerSlug: 'clinica', tables: {}, writes: [], reads: [] }

function tableRows(name: string): Row[] {
  state.tables[name] ??= []
  return state.tables[name]
}

function matchFilters(rows: Row[], filters: Record<string, string>) {
  return rows.filter((row) => Object.entries(filters).every(([col, val]) => String(row[col]) === val))
}

function makeClient() {
  return {
    auth: { getUser: async () => ({ data: { user: state.user } }) },
    from(table: string) {
      const rows = tableRows(table)
      const filters: Record<string, string> = {}
      let kind: 'select' | 'insert' | 'update' | 'delete' = 'select'
      let payload: unknown

      const execute = () => {
        if (kind === 'insert') {
          const incoming = (Array.isArray(payload) ? payload : [payload]) as Row[]
          const created = incoming.map((row, index) => ({ id: `${table}-${rows.length + index + 1}`, ...row }))
          rows.push(...created)
          state.writes.push({ table, kind, payload })
          return { data: created, error: null }
        }
        if (kind === 'update') {
          matchFilters(rows, filters).forEach((row) => Object.assign(row, payload as Row))
          state.writes.push({ table, kind, payload })
          return { data: null, error: null }
        }
        if (kind === 'delete') {
          state.tables[table] = rows.filter((row) => !matchFilters([row], filters).length)
          state.writes.push({ table, kind })
          return { data: null, error: null }
        }
        state.reads.push(table)
        return { data: matchFilters(rows, filters), error: null }
      }

      const q = {
        select: () => q,
        insert: (next: unknown) => { kind = 'insert'; payload = next; return q },
        update: (next: unknown) => { kind = 'update'; payload = next; return q },
        delete: () => { kind = 'delete'; return q },
        eq: (col: string, val: string) => { filters[col] = val; return q },
        order: () => q,
        single: async () => {
          const result = execute()
          const list = result.data as Row[] | null
          return { data: list?.[0] ?? { id: 'created-perio' }, error: null }
        },
        maybeSingle: async () => {
          const result = execute()
          const list = result.data as Row[] | null
          return { data: list?.[0] ?? null, error: null }
        },
        then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) =>
          Promise.resolve(execute()).then(res, rej),
      }
      return q
    },
  }
}

vi.mock('@/lib/supabase/server', () => ({ createClient: async () => makeClient() }))
vi.mock('@/lib/tenant/getTenantId', () => ({ getCachedTenantId: async () => state.tenantId }))
vi.mock('next/headers', () => ({
  headers: async () => ({
    get: (name: string) => (name === 'x-tenant-slug' ? state.headerSlug : null),
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

const { savePeriodontogram, getPeriodontogramsByPatient, deletePeriodontogram } = await import('./actions')

const point = { margin: 0, depth: 2, nic: null, bleeding: false, plaque: false, suppuration: false }
const DATA = {
  teeth: {
    '18': {
      id: '18',
      isMissing: false,
      mobility: null,
      furcation: null,
      vestibular: { distal: point, middle: point, mesial: point },
      lingual: { distal: point, middle: point, mesial: point },
    },
  },
}

function permission(role: string, key: string, isAllowed: boolean): Row {
  return { tenant_id: 'tenant-1', role, permission_key: key, is_allowed: isAllowed }
}

beforeEach(() => {
  state.user = { id: 'user-1', email: 'dentist@denti.app' }
  state.tenantId = 'tenant-1'
  state.headerSlug = 'clinica'
  state.tables = {
    tenant_members: [{ id: 'm1', user_id: 'user-1', tenant_id: 'tenant-1', role: 'doctor' }],
    role_permissions: [
      permission('doctor', 'view_odontogram', true),
      permission('doctor', 'create_form033', true),
    ],
    periodontograms: [{ id: 'perio-1', tenant_id: 'tenant-1', patient_id: 'patient-1', examination_date: '2026-01-05' }],
  }
  state.writes = []
  state.reads = []
})

describe('S14 — periodontograma aplica el permiso del módulo', () => {
  it('savePeriodontogram sin create_form033 lanza error y no escribe', async () => {
    state.tables.role_permissions = state.tables.role_permissions.filter((row) => row.permission_key !== 'create_form033')
    await expect(
      savePeriodontogram('clinica', 'patient-1', 'record-1', '2026-01-05', null, DATA as never)
    ).rejects.toThrow('No tenés permiso para realizar esta acción')
    expect(state.writes).toEqual([])
  })

  it('savePeriodontogram con el permiso guarda (comportamiento previo)', async () => {
    const saved = await savePeriodontogram('clinica', 'patient-1', 'record-1', '2026-01-05', null, DATA as never)
    expect(saved).toBeTruthy()
    expect(state.writes[0]).toMatchObject({ table: 'periodontograms', kind: 'insert' })
  })

  it('getPeriodontogramsByPatient sin view_odontogram devuelve [] y no lee', async () => {
    state.tables.role_permissions = state.tables.role_permissions.filter((row) => row.permission_key !== 'view_odontogram')
    expect(await getPeriodontogramsByPatient('patient-1')).toEqual([])
    expect(state.reads).not.toContain('periodontograms')
  })

  it('getPeriodontogramsByPatient con permiso sigue devolviendo los registros (comportamiento previo)', async () => {
    expect((await getPeriodontogramsByPatient('patient-1')).map((row) => row.id)).toEqual(['perio-1'])
  })

  it('deletePeriodontogram sin create_form033 lanza error y no borra', async () => {
    state.tables.role_permissions = state.tables.role_permissions.filter((row) => row.permission_key !== 'create_form033')
    await expect(deletePeriodontogram('clinica', 'perio-1')).rejects.toThrow('No tenés permiso para realizar esta acción')
    expect(state.writes).toEqual([])
    expect(state.tables.periodontograms).toHaveLength(1)
  })
})
