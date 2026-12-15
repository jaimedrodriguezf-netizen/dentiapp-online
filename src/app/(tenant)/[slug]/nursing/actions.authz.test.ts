import { describe, it, expect, vi, beforeEach } from 'vitest'

type Row = Record<string, unknown>

const state: {
  user: { id: string; email: string } | null
  tenantId: string | null
  members: Row[]
  permissions: Row[]
  patients: Row[]
  records: Row[]
  vitalSigns: Row[]
  stomatognathic: Row[]
  notes: Row[]
  inserts: Array<{ table: string; payload: Row }>
} = {
  user: null,
  tenantId: 'tenant-1',
  members: [],
  permissions: [],
  patients: [],
  records: [],
  vitalSigns: [],
  stomatognathic: [],
  notes: [],
  inserts: [],
}

function rowsFor(table: string): Row[] {
  switch (table) {
    case 'tenant_members': return state.members
    case 'role_permissions': return state.permissions
    case 'patients': return state.patients
    case 'dental_records': return state.records
    case 'vital_signs': return state.vitalSigns
    case 'stomatognathic_exam': return state.stomatognathic
    case 'nursing_notes': return state.notes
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
      const filters: Record<string, string> = {}
      let kind: 'select' | 'insert' | 'upsert' = 'select'
      let payload: Row | undefined

      const resolveOp = () => {
        if (kind === 'insert' || kind === 'upsert') {
          state.inserts.push({ table, payload: payload ?? {} })
          return { data: null, error: null }
        }
        return { data: matchFilters(rowsFor(table), filters), error: null }
      }

      const q = {
        select: () => q,
        insert: (next: Row) => { kind = 'insert'; payload = next; return q },
        upsert: (next: Row) => { kind = 'upsert'; payload = next; return q },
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
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

const {
  getPatient,
  getPatients,
  getVitalSigns,
  getStomatognathicExam,
  saveVitalSigns,
  saveStomatognathicExam,
  getNursingNotes,
  saveNursingNote,
} = await import('./actions')

beforeEach(() => {
  state.user = { id: 'user-1', email: 'nurse@denti.app' }
  state.tenantId = 'tenant-1'
  state.members = [{ id: 'm1', user_id: 'user-1', tenant_id: 'tenant-1', role: 'nurse' }]
  // S14: el rol nurse necesita sus permisos para operar el módulo.
  state.permissions = [
    { tenant_id: 'tenant-1', role: 'nurse', permission_key: 'view_nursing', is_allowed: true },
    { tenant_id: 'tenant-1', role: 'nurse', permission_key: 'record_vital_signs', is_allowed: true },
    { tenant_id: 'tenant-1', role: 'nurse', permission_key: 'nursing_notes', is_allowed: true },
  ]
  state.patients = [
    { id: 'patient-own', tenant_id: 'tenant-1', first_name: 'Ana', last_name: 'Propia', cedula: '1' },
    { id: 'patient-other', tenant_id: 'tenant-2', first_name: 'Beto', last_name: 'Ajena', cedula: '2' },
  ]
  state.records = [
    { id: 'record-own', tenant_id: 'tenant-1', patient_id: 'patient-own' },
    { id: 'record-other', tenant_id: 'tenant-2', patient_id: 'patient-other' },
    { id: 'record-victim', tenant_id: 'tenant-1', patient_id: 'patient-victim' },
  ]
  state.vitalSigns = []
  state.stomatognathic = []
  state.notes = []
  state.inserts = []
})

describe('S11 — enfermería exige sesión y pertenencia al tenant', () => {
  it('getPatient no devuelve un paciente de otro tenant', async () => {
    expect(await getPatient('clinica', 'patient-other')).toBeNull()
  })

  it('getPatient sigue devolviendo el paciente propio (comportamiento previo)', async () => {
    expect(await getPatient('clinica', 'patient-own')).toMatchObject({ id: 'patient-own', tenant_id: 'tenant-1' })
  })

  it('getPatient devuelve null sin sesión', async () => {
    state.user = null
    expect(await getPatient('clinica', 'patient-own')).toBeNull()
  })

  it('getPatient devuelve null si el usuario no pertenece al tenant', async () => {
    state.members = []
    expect(await getPatient('clinica', 'patient-own')).toBeNull()
  })

  it('getPatients resuelve el tenant por slug y no filtra por slug', async () => {
    const patients = await getPatients('clinica')
    expect(patients.map((p) => p.id)).toEqual(['patient-own'])
  })

  it('saveVitalSigns rechaza un paciente de otro tenant sin escribir', async () => {
    const res = await saveVitalSigns('clinica', 'patient-other', {
      heart_rate: '80', blood_pressure: '120/80', temperature: '36.5',
      oxygen_saturation: '98', respiratory_rate: '16', weight: '70', height: '170',
    })
    // El registro clínico se resuelve con .eq('tenant_id'): el paciente ajeno no
    // existe para este tenant, así que no hay destino donde escribir.
    expect(res).toEqual({ error: 'No se encontró historia clínica' })
    expect(state.inserts).toEqual([])
  })
})

describe('S11 — el payload del cliente no puede sobrescribir el registro destino', () => {
  it('saveVitalSigns ignora dental_record_id y claves ajenas del payload', async () => {
    const payload = {
      heart_rate: '80', blood_pressure: '120/80', temperature: '36.5',
      oxygen_saturation: '98', respiratory_rate: '16', weight: '70', height: '170',
      dental_record_id: 'record-victim',
      tenant_id: 'tenant-2',
    }
    const res = await saveVitalSigns(
      'clinica',
      'patient-own',
      payload as unknown as Parameters<typeof saveVitalSigns>[2]
    )
    expect(res).toEqual({ success: true })
    expect(state.inserts).toEqual([
      {
        table: 'vital_signs',
        payload: {
          dental_record_id: 'record-own',
          heart_rate: '80',
          blood_pressure: '120/80',
          temperature: '36.5',
          oxygen_saturation: '98',
          respiratory_rate: '16',
          weight: '70',
          height: '170',
        },
      },
    ])
  })

  it('saveStomatognathicExam ignora dental_record_id y claves ajenas del payload', async () => {
    const payload = {
      lips: 'normal', cheeks: null, maxilla: null, mandible: null, tongue: null,
      palate: null, floor_of_mouth: null, salivary_glands: null, tmj: null, lymph_nodes: null,
      dental_record_id: 'record-victim',
    }
    const res = await saveStomatognathicExam(
      'clinica',
      'patient-own',
      payload as unknown as Parameters<typeof saveStomatognathicExam>[2]
    )
    expect(res).toEqual({ success: true })
    const insert = state.inserts[0]
    expect(insert.table).toBe('stomatognathic_exam')
    expect(insert.payload.dental_record_id).toBe('record-own')
    expect(Object.keys(insert.payload).sort()).toEqual(
      ['cheeks', 'dental_record_id', 'floor_of_mouth', 'lips', 'lymph_nodes', 'mandible', 'maxilla', 'palate', 'salivary_glands', 'tmj', 'tongue', 'updated_at'].sort()
    )
  })
})

describe('S11 — lecturas de enfermería acotadas al tenant', () => {
  it('getVitalSigns de un paciente ajeno devuelve []', async () => {
    state.vitalSigns = [{ id: 'v1', dental_record_id: 'record-other', tenant_id: 'tenant-2' }]
    expect(await getVitalSigns('clinica', 'patient-other')).toEqual([])
  })

  it('getVitalSigns propio sigue devolviendo el historial (comportamiento previo)', async () => {
    state.vitalSigns = [{ id: 'v1', dental_record_id: 'record-own', tenant_id: 'tenant-1' }]
    expect(await getVitalSigns('clinica', 'patient-own')).toHaveLength(1)
  })

  it('getNursingNotes de un paciente ajeno devuelve []', async () => {
    state.notes = [{ id: 'n1', tenant_id: 'tenant-2', patient_id: 'patient-other', content: 'x' }]
    expect(await getNursingNotes('clinica', 'patient-other')).toEqual([])
  })

  it('getNursingNotes propio sigue devolviendo las notas (comportamiento previo)', async () => {
    state.notes = [{ id: 'n1', tenant_id: 'tenant-1', patient_id: 'patient-own', content: 'nota' }]
    expect(await getNursingNotes('clinica', 'patient-own')).toHaveLength(1)
  })

  it('getStomatognathicExam propio sigue devolviendo el examen guardado (comportamiento previo)', async () => {
    state.stomatognathic = [{ id: 'e1', tenant_id: 'tenant-1', dental_record_id: 'record-own', lips: 'normal' }]
    expect(await getStomatognathicExam('clinica', 'patient-own')).toMatchObject({ id: 'e1', lips: 'normal' })
  })

  it('saveNursingNote sin sesión devuelve error y no escribe', async () => {
    state.user = null
    expect(await saveNursingNote('clinica', 'patient-own', 'nota')).toEqual({ error: 'No autorizado' })
    expect(state.inserts).toEqual([])
  })

  it('saveNursingNote propio escribe tenant_id y patient_id del servidor', async () => {
    expect(await saveNursingNote('clinica', 'patient-own', 'nota')).toEqual({ success: true })
    expect(state.inserts).toEqual([
      { table: 'nursing_notes', payload: { tenant_id: 'tenant-1', patient_id: 'patient-own', content: 'nota', created_by: 'user-1' } },
    ])
  })
})
