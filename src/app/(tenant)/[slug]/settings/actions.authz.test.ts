import { describe, it, expect, vi, beforeEach } from 'vitest'

// Estado compartido del cliente Supabase falso
type MemberRow = { id: string; user_id: string; tenant_id: string; role: string }
type Mutation = {
  table: string
  kind: 'update' | 'delete' | 'insert'
  payload?: Record<string, unknown>
  filters: Record<string, string>
}

const state: {
  user: { id: string; email: string } | null
  tenant: { id: string; slug: string; plan: string } | null
  members: MemberRow[]
  mutations: Mutation[]
  tables: string[]
} = { user: null, tenant: null, members: [], mutations: [], tables: [] }

function matchFilters(rows: Record<string, unknown>[], filters: Record<string, string>) {
  return rows.filter((row) => Object.entries(filters).every(([col, val]) => String(row[col]) === val))
}

function rowsFor(table: string): Record<string, unknown>[] {
  if (table === 'tenant_members') return state.members as unknown as Record<string, unknown>[]
  if (table === 'tenants') return state.tenant ? [state.tenant] : []
  return []
}

function makeClient() {
  return {
    auth: {
      getUser: async () => ({ data: { user: state.user } }),
    },
    from(table: string) {
      state.tables.push(table)
      const filters: Record<string, string> = {}
      let kind: Mutation['kind'] | 'select' = 'select'
      let payload: Record<string, unknown> | undefined

      const resolveOp = () => {
        if (kind === 'update') {
          for (const row of matchFilters(rowsFor(table), filters)) Object.assign(row, payload)
          state.mutations.push({ table, kind, payload, filters: { ...filters } })
          return { data: null, error: null }
        }
        if (kind === 'delete') {
          if (table === 'tenant_members') {
            state.members = state.members.filter((m) => !matchFilters([m], filters).length)
          }
          state.mutations.push({ table, kind, filters: { ...filters } })
          return { data: null, error: null }
        }
        if (kind === 'insert') {
          state.mutations.push({ table, kind, payload, filters: { ...filters } })
          return { data: null, error: null }
        }
        return { data: matchFilters(rowsFor(table), filters), error: null }
      }

      const q = {
        select: () => q,
        update: (next: Record<string, unknown>) => { kind = 'update'; payload = next; return q },
        delete: () => { kind = 'delete'; return q },
        insert: (next: Record<string, unknown>) => { kind = 'insert'; payload = next; return q },
        upsert: (next: Record<string, unknown>) => { kind = 'insert'; payload = next; return q },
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
vi.mock('next/headers', () => ({ headers: async () => ({ get: () => null }) }))
vi.mock('next/navigation', () => ({
  redirect: () => { throw new Error('redirect') },
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

const {
  updateMemberRole,
  removeMember,
  getTeamMembers,
  getRolePermissions,
  updateOperatingHours,
} = await import('./actions')

const CALLER = 'member-supervisor'
const CALLER_ADMIN = 'member-admin'
const TARGET = 'member-target'
const OTHER_TENANT_TARGET = 'member-other-tenant'

function fd(role: string): FormData {
  const data = new FormData()
  data.set('role', role)
  return data
}

beforeEach(() => {
  state.user = { id: 'user-caller', email: 'caller@denti.app' }
  state.tenant = { id: 'tenant-1', slug: 'clinica', plan: 'business' }
  state.members = [
    { id: CALLER, user_id: 'user-caller', tenant_id: 'tenant-1', role: 'supervisor' },
    { id: CALLER_ADMIN, user_id: 'user-admin', tenant_id: 'tenant-1', role: 'admin' },
    { id: TARGET, user_id: 'user-target', tenant_id: 'tenant-1', role: 'doctor' },
    { id: OTHER_TENANT_TARGET, user_id: 'user-other', tenant_id: 'tenant-2', role: 'doctor' },
  ]
  state.mutations = []
  state.tables = []
})

describe('S10 — updateMemberRole: lista blanca, auto-ascenso y tenant', () => {
  it('rechaza un rol fuera de la lista blanca sin escribir', async () => {
    const res = await updateMemberRole('clinica', TARGET, fd('root'))
    expect(res).toEqual({ error: 'Rol inválido' })
    expect(state.mutations).toEqual([])
    expect(state.members.find((m) => m.id === TARGET)?.role).toBe('doctor')
  })

  it('rechaza que el llamador modifique su propia fila', async () => {
    const res = await updateMemberRole('clinica', CALLER, fd('admin'))
    expect(res).toEqual({ error: 'No podés modificar tu propio rol' })
    expect(state.mutations).toEqual([])
    expect(state.members.find((m) => m.id === CALLER)?.role).toBe('supervisor')
  })

  it('un supervisor no puede ascender a admin', async () => {
    const res = await updateMemberRole('clinica', TARGET, fd('admin'))
    expect(res).toEqual({ error: 'Solo un administrador puede asignar el rol de administrador' })
    expect(state.mutations).toEqual([])
  })

  it('filtra la mutación por el tenant del servidor', async () => {
    await expect(updateMemberRole('clinica', TARGET, fd('nurse'))).rejects.toThrow('redirect')
    expect(state.mutations).toEqual([
      { table: 'tenant_members', kind: 'update', payload: { role: 'nurse' }, filters: { id: TARGET, tenant_id: 'tenant-1' } },
    ])
    expect(state.members.find((m) => m.id === TARGET)?.role).toBe('nurse')
  })

  it('un admin sí puede asignar admin a otro miembro', async () => {
    state.user = { id: 'user-admin', email: 'admin@denti.app' }
    await expect(updateMemberRole('clinica', TARGET, fd('admin'))).rejects.toThrow('redirect')
    expect(state.members.find((m) => m.id === TARGET)?.role).toBe('admin')
  })
})

describe('S10 — removeMember: tenant, auto-borrado y rol del destino', () => {
  it('rechaza que el llamador se elimine a sí mismo', async () => {
    const res = await removeMember('clinica', CALLER)
    expect(res).toEqual({ error: 'No podés eliminarte a vos mismo' })
    expect(state.mutations).toEqual([])
    expect(state.members.some((m) => m.id === CALLER)).toBe(true)
  })

  it('filtra el delete por el tenant del servidor y no borra filas de otro tenant', async () => {
    await expect(removeMember('clinica', TARGET)).rejects.toThrow('redirect')
    expect(state.mutations).toEqual([
      { table: 'tenant_members', kind: 'delete', filters: { id: TARGET, tenant_id: 'tenant-1' } },
    ])
    expect(state.members.some((m) => m.id === TARGET)).toBe(false)
    expect(state.members.some((m) => m.id === OTHER_TENANT_TARGET)).toBe(true)
  })

  it('un supervisor no puede eliminar a un administrador', async () => {
    const res = await removeMember('clinica', CALLER_ADMIN)
    expect(res).toEqual({ error: 'Solo un administrador puede gestionar a otro administrador' })
    expect(state.mutations).toEqual([])
  })
})

describe('S12 — sesión y rol en las Server Actions de settings', () => {
  it('getRolePermissions devuelve [] sin sesión y no consulta permisos', async () => {
    state.user = null
    expect(await getRolePermissions('clinica')).toEqual([])
    expect(state.tables).not.toContain('role_permissions')
  })

  it('getTeamMembers exige rol admin o supervisor', async () => {
    state.members[0].role = 'doctor'
    expect(await getTeamMembers('clinica')).toEqual([])
  })

  it('getTeamMembers sigue funcionando para un supervisor', async () => {
    const members = await getTeamMembers('clinica')
    expect(members.map((m) => m.id).sort()).toEqual([CALLER, CALLER_ADMIN, TARGET].sort())
  })

  it('getRolePermissions con sesión sigue consultando los permisos del tenant (comportamiento previo)', async () => {
    expect(await getRolePermissions('clinica')).toEqual([])
    expect(state.tables).toContain('role_permissions')
  })

  it('updateOperatingHours sigue guardando las horas para un admin (comportamiento previo)', async () => {
    state.user = { id: 'user-admin', email: 'admin@denti.app' }
    const hours = new FormData()
    hours.set('day_1_open', 'true')
    hours.set('day_1_open_time', '08:00')
    hours.set('day_1_close_time', '18:00')
    expect(await updateOperatingHours('clinica', hours)).toEqual({ success: true })
    expect(state.mutations.map((m) => m.kind)).toEqual(['delete', 'insert'])
    expect(state.mutations.every((m) => m.table === 'operating_hours')).toBe(true)
  })

  it('updateOperatingHours exige rol admin y no toca operating_hours', async () => {
    const res = await updateOperatingHours('clinica', new FormData())
    expect(res).toEqual({ error: 'No autorizado' })
    expect(state.tables).not.toContain('operating_hours')
  })
})
