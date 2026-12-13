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
vi.mock('next/navigation', () => ({ redirect: () => { throw new Error('redirect') } }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/audit/logger', () => ({ logAuditEvent: async () => {} }))

const {
  createDentalRecord,
  updateDentalRecord,
  savePrescriptions,
  getDentalRecords,
  getOdontogramTeeth,
} = await import('./actions')

function permission(role: string, key: string, isAllowed: boolean): Row {
  return { tenant_id: 'tenant-1', role, permission_key: key, is_allowed: isAllowed }
}

function formData(entries: Record<string, string> = {}): FormData {
  const data = new FormData()
  data.set('consultation_reason', 'Control')
  for (const [key, value] of Object.entries(entries)) data.set(key, value)
  return data
}

const PRESCRIPTION = {
  medication_name: 'Amoxicilina',
  dosage: '500 mg',
  frequency: 'c/8h',
  duration: '7 días',
  instructions: 'con comida',
  quantity: 21,
}

beforeEach(() => {
  state.user = { id: 'user-1', email: 'doctor@denti.app' }
  state.tenantId = 'tenant-1'
  state.tables = {
    tenant_members: [{ id: 'm1', user_id: 'user-1', tenant_id: 'tenant-1', role: 'doctor' }],
    role_permissions: [
      permission('doctor', 'view_odontology', true),
      permission('doctor', 'view_odontogram', true),
      permission('doctor', 'create_form033', true),
    ],
    dental_records: [{ id: 'record-1', tenant_id: 'tenant-1', patient_id: 'patient-1', status: 'open' }],
    odontogram_teeth: [{ id: 'tooth-1', dental_record_id: 'record-1', tenant_id: 'tenant-1', tooth_number: 11, status: 'caries' }],
    prescriptions: [{ id: 'rx-1', dental_record_id: 'record-1', tenant_id: 'tenant-1', medication_name: 'Previa' }],
  }
  state.writes = []
  state.reads = []
})

describe('S14 — createDentalRecord exige create_form033', () => {
  it('un rol sin el permiso recibe error y no escribe', async () => {
    state.tables.role_permissions = state.tables.role_permissions.filter((row) => row.permission_key !== 'create_form033')
    const res = await createDentalRecord('clinica', 'patient-1', formData())
    expect(res).toEqual({ error: 'No tenés permiso para realizar esta acción' })
    expect(state.writes).toEqual([])
  })

  it('un rol con el permiso escribe con el tenant del servidor', async () => {
    await expect(createDentalRecord('clinica', 'patient-1', formData())).rejects.toThrow('redirect')
    const insert = state.writes.find((write) => write.table === 'dental_records')
    expect(insert).toMatchObject({ kind: 'insert' })
    expect((insert?.payload as Row).tenant_id).toBe('tenant-1')
  })

  it('admin pasa aunque no haya fila en role_permissions', async () => {
    state.tables.tenant_members = [{ id: 'm1', user_id: 'user-1', tenant_id: 'tenant-1', role: 'admin' }]
    state.tables.role_permissions = []
    await expect(createDentalRecord('clinica', 'patient-1', formData())).rejects.toThrow('redirect')
    expect(state.writes.some((write) => write.table === 'dental_records')).toBe(true)
  })

  it('sin sesión recibe error y no escribe', async () => {
    state.user = null
    expect(await createDentalRecord('clinica', 'patient-1', formData())).toEqual({ error: 'No autorizado' })
    expect(state.writes).toEqual([])
  })
})

describe('S14 — updateDentalRecord exige create_form033', () => {
  it('un rol sin el permiso no escribe nada', async () => {
    state.tables.role_permissions = state.tables.role_permissions.filter((row) => row.permission_key !== 'create_form033')
    const before = JSON.stringify(state.tables.dental_records)
    const res = await updateDentalRecord(
      'clinica',
      'record-1',
      formData({ odontogram_teeth: JSON.stringify([{ tooth_number: 11, status: 'healthy' }]) })
    )
    expect(res).toEqual({ error: 'No tenés permiso para realizar esta acción' })
    expect(state.writes).toEqual([])
    expect(JSON.stringify(state.tables.dental_records)).toBe(before)
    expect(state.tables.odontogram_teeth[0].status).toBe('caries')
  })
})

describe('S14 — savePrescriptions exige create_form033', () => {
  it('sin el permiso no borra ni inserta recetas', async () => {
    state.tables.role_permissions = state.tables.role_permissions.filter((row) => row.permission_key !== 'create_form033')
    expect(await savePrescriptions('clinica', 'record-1', [PRESCRIPTION])).toEqual({
      error: 'No tenés permiso para realizar esta acción',
    })
    expect(state.writes).toEqual([])
    expect(state.tables.prescriptions).toHaveLength(1)
  })

  it('con el permiso reemplaza las recetas del registro (comportamiento previo)', async () => {
    expect(await savePrescriptions('clinica', 'record-1', [PRESCRIPTION])).toEqual({ success: true })
    expect(state.writes.map((write) => `${write.table}:${write.kind}`)).toEqual([
      'prescriptions:delete',
      'prescriptions:insert',
    ])
    expect(state.tables.prescriptions).toEqual([
      expect.objectContaining({ dental_record_id: 'record-1', tenant_id: 'tenant-1', medication_name: 'Amoxicilina' }),
    ])
  })
})

describe('S14 — lecturas de odontología exigen el permiso del módulo', () => {
  it('getDentalRecords sin view_odontology devuelve [] y no lee el registro', async () => {
    state.tables.role_permissions = state.tables.role_permissions.filter((row) => row.permission_key !== 'view_odontology')
    expect(await getDentalRecords('clinica', 'patient-1')).toEqual([])
    expect(state.reads).not.toContain('dental_records')
  })

  it('getDentalRecords con view_odontology sigue devolviendo los registros (comportamiento previo)', async () => {
    expect((await getDentalRecords('clinica', 'patient-1')).map((row) => row.id)).toEqual(['record-1'])
  })

  it('getOdontogramTeeth sin view_odontogram devuelve [] y no lee el odontograma', async () => {
    state.tables.role_permissions = state.tables.role_permissions.filter((row) => row.permission_key !== 'view_odontogram')
    expect(await getOdontogramTeeth('clinica', 'record-1')).toEqual([])
    expect(state.reads).not.toContain('odontogram_teeth')
  })
})
