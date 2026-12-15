import { describe, it, expect, vi, beforeEach } from 'vitest'

type Row = Record<string, unknown>

const state: {
  user: { id: string; email: string } | null
  tenantId: string | null
  tables: Record<string, Row[]>
  writes: Array<{ table: string; kind: 'insert' | 'update' | 'delete'; payload?: unknown }>
  reads: string[]
} = { user: null, tenantId: null, tables: {}, writes: [], reads: [] }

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
        upsert: (next: unknown) => { kind = 'insert'; payload = next; return q },
        update: (next: unknown) => { kind = 'update'; payload = next; return q },
        delete: () => { kind = 'delete'; return q },
        eq: (col: string, val: string) => { filters[col] = val; return q },
        order: () => q,
        single: async () => {
          const result = execute()
          const list = result.data as Row[] | null
          return { data: list?.[0] ?? null, error: null }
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
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

const {
  getPatients,
  getVitalSigns,
  saveVitalSigns,
  getNursingNotes,
  saveNursingNote,
  saveStomatognathicExam,
} = await import('./actions')

const VITALS = {
  heart_rate: '80',
  blood_pressure: '120/80',
  temperature: '36.5',
  oxygen_saturation: '98',
  respiratory_rate: '16',
  weight: '70',
  height: '170',
}

function permission(role: string, key: string, isAllowed: boolean): Row {
  return { tenant_id: 'tenant-1', role, permission_key: key, is_allowed: isAllowed }
}

beforeEach(() => {
  state.user = { id: 'user-1', email: 'nurse@denti.app' }
  state.tenantId = 'tenant-1'
  state.tables = {
    tenant_members: [{ id: 'm1', user_id: 'user-1', tenant_id: 'tenant-1', role: 'nurse' }],
    role_permissions: [
      permission('nurse', 'view_nursing', true),
      permission('nurse', 'record_vital_signs', true),
      permission('nurse', 'nursing_notes', true),
    ],
    patients: [{ id: 'patient-1', tenant_id: 'tenant-1', first_name: 'Ana', last_name: 'Propia' }],
    dental_records: [{ id: 'record-1', tenant_id: 'tenant-1', patient_id: 'patient-1' }],
    vital_signs: [],
    stomatognathic_exam: [],
    nursing_notes: [],
  }
  state.writes = []
  state.reads = []
})

describe('S14 — enfermería aplica view_nursing en las lecturas', () => {
  it('getPatients sin view_nursing devuelve [] y no lee pacientes', async () => {
    state.tables.role_permissions = state.tables.role_permissions.filter((row) => row.permission_key !== 'view_nursing')
    expect(await getPatients('clinica')).toEqual([])
    expect(state.reads).not.toContain('patients')
  })

  it('getPatients con view_nursing sigue listando pacientes (comportamiento previo)', async () => {
    expect((await getPatients('clinica')).map((row) => row.id)).toEqual(['patient-1'])
  })

  it('getVitalSigns sin view_nursing devuelve []', async () => {
    state.tables.role_permissions = state.tables.role_permissions.filter((row) => row.permission_key !== 'view_nursing')
    expect(await getVitalSigns('clinica', 'patient-1')).toEqual([])
    expect(state.reads).not.toContain('vital_signs')
  })
})

describe('S14 — saveVitalSigns exige record_vital_signs', () => {
  it('un rol sin el permiso recibe error y no escribe', async () => {
    state.tables.role_permissions = state.tables.role_permissions.filter((row) => row.permission_key !== 'record_vital_signs')
    expect(await saveVitalSigns('clinica', 'patient-1', VITALS)).toEqual({
      error: 'No tenés permiso para realizar esta acción',
    })
    expect(state.writes).toEqual([])
  })

  it('con el permiso escribe en el registro del servidor (comportamiento previo)', async () => {
    expect(await saveVitalSigns('clinica', 'patient-1', VITALS)).toEqual({ success: true })
    expect(state.writes).toEqual([
      {
        table: 'vital_signs',
        kind: 'insert',
        payload: expect.objectContaining({ dental_record_id: 'record-1' }),
      },
    ])
  })

  it('admin pasa aunque no haya fila en role_permissions', async () => {
    state.tables.tenant_members = [{ id: 'm1', user_id: 'user-1', tenant_id: 'tenant-1', role: 'admin' }]
    state.tables.role_permissions = []
    expect(await saveVitalSigns('clinica', 'patient-1', VITALS)).toEqual({ success: true })
  })
})

describe('S14 — las notas de enfermería exigen nursing_notes', () => {
  it('getNursingNotes sin el permiso devuelve [] y no lee las notas', async () => {
    state.tables.role_permissions = state.tables.role_permissions.filter((row) => row.permission_key !== 'nursing_notes')
    expect(await getNursingNotes('clinica', 'patient-1')).toEqual([])
    expect(state.reads).not.toContain('nursing_notes')
  })

  it('saveNursingNote sin el permiso devuelve error y no escribe', async () => {
    state.tables.role_permissions = state.tables.role_permissions.filter((row) => row.permission_key !== 'nursing_notes')
    expect(await saveNursingNote('clinica', 'patient-1', 'nota')).toEqual({
      error: 'No tenés permiso para realizar esta acción',
    })
    expect(state.writes).toEqual([])
  })

  it('saveNursingNote con el permiso sigue escribiendo (comportamiento previo)', async () => {
    expect(await saveNursingNote('clinica', 'patient-1', 'nota')).toEqual({ success: true })
    expect(state.writes).toEqual([
      {
        table: 'nursing_notes',
        kind: 'insert',
        payload: { tenant_id: 'tenant-1', patient_id: 'patient-1', content: 'nota', created_by: 'user-1' },
      },
    ])
  })
})

describe('S14 — el examen estomatognático exige acceso al módulo', () => {
  it('saveStomatognathicExam sin view_nursing no escribe', async () => {
    state.tables.role_permissions = state.tables.role_permissions.filter((row) => row.permission_key !== 'view_nursing')
    const res = await saveStomatognathicExam('clinica', 'patient-1', {
      lips: 'normal', cheeks: null, maxilla: null, mandible: null, tongue: null,
      palate: null, floor_of_mouth: null, salivary_glands: null, tmj: null, lymph_nodes: null,
    })
    expect(res).toEqual({ error: 'No tenés permiso para realizar esta acción' })
    expect(state.writes).toEqual([])
  })

  it('saveStomatognathicExam con view_nursing sigue escribiendo (comportamiento previo)', async () => {
    const res = await saveStomatognathicExam('clinica', 'patient-1', {
      lips: 'normal', cheeks: null, maxilla: null, mandible: null, tongue: null,
      palate: null, floor_of_mouth: null, salivary_glands: null, tmj: null, lymph_nodes: null,
    })
    expect(res).toEqual({ success: true })
    expect(state.writes[0].table).toBe('stomatognathic_exam')
  })
})
