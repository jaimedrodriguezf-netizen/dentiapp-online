import { describe, it, expect, vi, beforeEach } from 'vitest'

type Row = { id: string; tenant_id: string; status: string }
const db: {
  rows: Row[]
  updates: Array<{ id: string; status: string }>
  user: { id: string } | null
  role: string
  permissionAllowed: boolean
} = { rows: [], updates: [], user: { id: 'user-1' }, role: 'doctor', permissionAllowed: true }

function makeClient() {
  const filters: Record<string, string> = {}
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

      if (table !== 'appointments') throw new Error(`unexpected table ${table}`)
      return {
        select(_c: string) {
          const q = {
            eq(col: string, val: string) { filters[col] = val; return q },
            maybeSingle: async () => {
              const row = db.rows.find((r) => r.id === filters.id && r.tenant_id === filters.tenant_id)
              return { data: row ? { status: row.status } : null, error: null }
            },
          }
          return q
        },
        update(payload: { status: string }) {
          const apply = () => {
            const row = db.rows.find((r) => r.id === filters.id && r.tenant_id === filters.tenant_id)
            if (row) { row.status = payload.status; db.updates.push({ id: row.id, status: payload.status }) }
            return { error: null }
          }
          const chain: Record<string, unknown> = {}
          chain.eq = (col: string, val: string) => { filters[col] = val; return chain }
          ;(chain as { then: unknown }).then = (res: (v: unknown) => unknown) => Promise.resolve(apply()).then(res)
          return chain
        },
      }
    },
  }
}

vi.mock('@/lib/supabase/server', () => ({ createClient: async () => makeClient() }))
vi.mock('@/lib/tenant/getTenantId', () => ({ getCachedTenantId: async () => 'tenant-1' }))
vi.mock('next/navigation', () => ({ redirect: () => { throw new Error('redirect') }, headers: async () => new Map() }))

const { updateAppointmentStatus } = await import('./actions')
const id1 = '11111111-1111-4111-8111-111111111111'
const uuid2 = '22222222-2222-4222-8222-222222222222'

beforeEach(() => {
  db.user = { id: 'user-1' }
  db.role = 'doctor'
  db.permissionAllowed = true
  db.rows = [{ id: id1, tenant_id: 'tenant-1', status: 'scheduled' }]
  db.updates = []
})

describe('updateAppointmentStatus (action real)', () => {
  it('Iniciar: scheduled -> in_chair escribe in_chair', async () => {
    expect(await updateAppointmentStatus('clinica', id1, 'in_chair')).toMatchObject({ success: true })
    expect(db.rows[0].status).toBe('in_chair')
  })
  it('Iniciar: confirmed -> in_chair escribe in_chair', async () => {
    db.rows[0].status = 'confirmed'
    expect(await updateAppointmentStatus('clinica', id1, 'in_chair')).toMatchObject({ success: true })
    expect(db.updates).toEqual([{ id: id1, status: 'in_chair' }])
  })
  it('Completar: in_chair -> completed', async () => {
    db.rows[0].status = 'in_chair'
    expect(await updateAppointmentStatus('clinica', id1, 'completed')).toMatchObject({ success: true })
    expect(db.rows[0].status).toBe('completed')
  })
  it('ruta canónica waiting_room -> in_chair', async () => {
    db.rows[0].status = 'waiting_room'
    expect(await updateAppointmentStatus('clinica', id1, 'in_chair')).toMatchObject({ success: true })
  })
  it('cancelar desde los 4 no terminales', async () => {
    for (const st of ['scheduled', 'confirmed', 'waiting_room', 'in_chair']) {
      db.rows[0].status = st
      expect(await updateAppointmentStatus('clinica', id1, 'cancelled'), st).toMatchObject({ success: true })
    }
  })
  it('rechaza in_progress sin escribir (fila byte-identical)', async () => {
    const before = JSON.stringify(db.rows)
    expect(await updateAppointmentStatus('clinica', id1, 'in_progress')).toMatchObject({ success: false, code: 'INVALID_STATUS' })
    expect(JSON.stringify(db.rows)).toBe(before)
  })
  it('rechaza completed -> scheduled con mensaje exacto y sin escribir', async () => {
    db.rows[0].status = 'completed'
    const before = JSON.stringify(db.rows)
    const res = await updateAppointmentStatus('clinica', id1, 'scheduled')
    expect(res).toMatchObject({ success: false, code: 'INVALID_TRANSITION' })
    expect(res.success === false && res.error).toBe('Transición no permitida: completed -> scheduled')
    expect(JSON.stringify(db.rows)).toBe(before)
  })
  it('NOT_FOUND por id inexistente y por tenant ajeno', async () => {
    expect(await updateAppointmentStatus('clinica', uuid2, 'cancelled')).toMatchObject({ success: false, code: 'NOT_FOUND' })
    db.rows[0].tenant_id = 'other'
    expect(await updateAppointmentStatus('clinica', id1, 'cancelled')).toMatchObject({ success: false, code: 'NOT_FOUND' })
    expect(db.updates).toEqual([])
  })
  it('estado almacenado desconocido: INVALID_STATUS, sin crash', async () => {
    db.rows[0].status = 'legacy_weird'
    const res = await updateAppointmentStatus('clinica', id1, 'cancelled')
    expect(res).toMatchObject({ success: false, code: 'INVALID_STATUS' })
    expect(res.success === false && res.error).toBe('Estado actual desconocido: legacy_weird')
  })
  it('rescheduleAppointment (settings) escribe scheduled sin pasar por el mapa', async () => {
    // Documental: la acción de reprogramación no consulta el mapa; no hay forma
    // de que el guard la rechace. Se verifica sólo que el mapa no la cubre.
    const { canTransition } = await import('@/lib/commands/appointments')
    expect(canTransition('confirmed', 'scheduled')).toBe(false)
  })
})
