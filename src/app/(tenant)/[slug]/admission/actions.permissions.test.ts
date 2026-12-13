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
vi.mock('next/navigation', () => ({
  redirect: () => { throw new Error('redirect') },
  headers: async () => new Map(),
}))

const {
  getPatients,
  createPatient,
  updatePatient,
  createAppointment,
  updateAppointmentStatus,
} = await import('./actions')

const APPOINTMENT_ID = '11111111-1111-4111-8111-111111111111'

function permission(role: string, key: string, isAllowed: boolean): Row {
  return { tenant_id: 'tenant-1', role, permission_key: key, is_allowed: isAllowed }
}

function patientForm(): FormData {
  const data = new FormData()
  data.set('first_name', 'Ana')
  data.set('last_name', 'Pérez')
  return data
}

beforeEach(() => {
  state.user = { id: 'user-1', email: 'reception@denti.app' }
  state.tenantId = 'tenant-1'
  state.tables = {
    tenant_members: [{ id: 'm1', user_id: 'user-1', tenant_id: 'tenant-1', role: 'receptionist' }],
    role_permissions: [
      permission('receptionist', 'view_patients', true),
      permission('receptionist', 'create_patient', true),
      permission('receptionist', 'edit_patient', true),
      permission('receptionist', 'view_appointments', true),
      permission('receptionist', 'create_appointment', true),
      permission('receptionist', 'manage_appointment_status', true),
    ],
    patients: [{ id: 'patient-1', tenant_id: 'tenant-1', first_name: 'Ana', last_name: 'Pérez' }],
    appointments: [{ id: APPOINTMENT_ID, tenant_id: 'tenant-1', status: 'scheduled' }],
  }
  state.writes = []
  state.reads = []
})

describe('S14 — admisión aplica el permiso de cada función', () => {
  it('createPatient sin create_patient recibe error y no escribe', async () => {
    state.tables.role_permissions = state.tables.role_permissions.filter((row) => row.permission_key !== 'create_patient')
    expect(await createPatient('clinica', patientForm())).toEqual({
      error: 'No tenés permiso para realizar esta acción',
    })
    expect(state.writes).toEqual([])
  })

  it('createPatient con create_patient escribe con el tenant del servidor', async () => {
    await expect(createPatient('clinica', patientForm())).rejects.toThrow('redirect')
    expect(state.writes).toEqual([
      { table: 'patients', kind: 'insert', payload: expect.objectContaining({ tenant_id: 'tenant-1', first_name: 'Ana' }) },
    ])
  })

  it('admin pasa aunque no haya fila en role_permissions', async () => {
    state.tables.tenant_members = [{ id: 'm1', user_id: 'user-1', tenant_id: 'tenant-1', role: 'admin' }]
    state.tables.role_permissions = []
    await expect(createPatient('clinica', patientForm())).rejects.toThrow('redirect')
    expect(state.writes).toHaveLength(1)
  })

  it('getPatients sin view_patients devuelve [] y no lee pacientes', async () => {
    state.tables.role_permissions = state.tables.role_permissions.filter((row) => row.permission_key !== 'view_patients')
    expect(await getPatients('clinica')).toEqual([])
    expect(state.reads).not.toContain('patients')
  })

  it('getPatients con view_patients sigue listando (comportamiento previo)', async () => {
    expect((await getPatients('clinica')).map((row) => row.id)).toEqual(['patient-1'])
  })

  it('updatePatient sin edit_patient no escribe', async () => {
    state.tables.role_permissions = state.tables.role_permissions.filter((row) => row.permission_key !== 'edit_patient')
    expect(await updatePatient('clinica', 'patient-1', patientForm())).toEqual({
      error: 'No tenés permiso para realizar esta acción',
    })
    expect(state.writes).toEqual([])
  })

  it('createAppointment sin create_appointment no escribe', async () => {
    state.tables.role_permissions = state.tables.role_permissions.filter((row) => row.permission_key !== 'create_appointment')
    const data = new FormData()
    data.set('patient_id', 'patient-1')
    data.set('date', '2026-01-05')
    data.set('time', '09:00')
    data.set('status', 'scheduled')
    expect(await createAppointment('clinica', data)).toEqual({
      error: 'No tenés permiso para realizar esta acción',
    })
    expect(state.writes).toEqual([])
  })

  it('updateAppointmentStatus sin manage_appointment_status no escribe', async () => {
    state.tables.role_permissions = state.tables.role_permissions.filter((row) => row.permission_key !== 'manage_appointment_status')
    const res = await updateAppointmentStatus('clinica', APPOINTMENT_ID, 'in_chair')
    expect(res).toEqual({ success: false, error: 'No tenés permiso para realizar esta acción', code: 'FORBIDDEN' })
    expect(state.writes).toEqual([])
    expect(state.tables.appointments[0].status).toBe('scheduled')
  })

  it('updateAppointmentStatus con el permiso sigue actualizando (comportamiento previo)', async () => {
    expect(await updateAppointmentStatus('clinica', APPOINTMENT_ID, 'in_chair')).toMatchObject({ success: true })
    expect(state.tables.appointments[0].status).toBe('in_chair')
  })

  it('sin sesión los writes devuelven error de sesión y no escriben', async () => {
    state.user = null
    expect(await createPatient('clinica', patientForm())).toEqual({ error: 'No autorizado' })
    expect(state.writes).toEqual([])
  })
})
