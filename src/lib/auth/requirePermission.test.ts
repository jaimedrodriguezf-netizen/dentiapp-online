import { describe, it, expect, vi, beforeEach } from 'vitest'

type Row = Record<string, unknown>

const state: {
  user: { id: string } | null
  tenantId: string | null
  headerSlug: string | null
  members: Row[]
  permissions: Row[]
  touched: string[]
} = {
  user: null,
  tenantId: 'tenant-1',
  headerSlug: 'clinica',
  members: [],
  permissions: [],
  touched: [],
}

function matchFilters(rows: Row[], filters: Record<string, string>) {
  return rows.filter((row) => Object.entries(filters).every(([col, val]) => String(row[col]) === val))
}

function rowsFor(table: string): Row[] {
  if (table === 'tenant_members') return state.members
  if (table === 'role_permissions') return state.permissions
  return []
}

function makeClient() {
  return {
    auth: { getUser: async () => ({ data: { user: state.user } }) },
    from(table: string) {
      state.touched.push(table)
      const filters: Record<string, string> = {}

      const q = {
        select: () => q,
        eq: (col: string, val: string) => { filters[col] = val; return q },
        maybeSingle: async () => {
          const rows = matchFilters(rowsFor(table), filters)
          return { data: rows[0] ?? null, error: null }
        },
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

const { requirePermission, requirePermissionForCurrentTenant } = await import('./requirePermission')

function permission(role: string, key: string, isAllowed: boolean, tenantId = 'tenant-1'): Row {
  return { tenant_id: tenantId, role, permission_key: key, is_allowed: isAllowed }
}

beforeEach(() => {
  state.user = { id: 'user-1' }
  state.tenantId = 'tenant-1'
  state.headerSlug = 'clinica'
  state.members = [{ id: 'm1', user_id: 'user-1', tenant_id: 'tenant-1', role: 'doctor' }]
  state.permissions = []
  state.touched = []
})

describe('S14 — requirePermission resuelve sesión, membresía y matriz', () => {
  it('sin sesión devuelve 401 y no consulta la matriz', async () => {
    state.user = null
    expect(await requirePermission('clinica', 'view_odontology')).toEqual({ ok: false, status: 401 })
    expect(state.touched).not.toContain('role_permissions')
  })

  it('sin membresía en el tenant devuelve 403 y no consulta la matriz', async () => {
    state.members = []
    expect(await requirePermission('clinica', 'view_odontology')).toEqual({ ok: false, status: 403 })
    expect(state.touched).not.toContain('role_permissions')
  })

  it('sin tenant resoluble devuelve 403', async () => {
    state.tenantId = null
    expect(await requirePermission('clinica', 'view_odontology')).toEqual({ ok: false, status: 403 })
  })

  it('sin fila en role_permissions devuelve 403 (mismo default que el sidebar)', async () => {
    expect(await requirePermission('clinica', 'view_odontology')).toEqual({ ok: false, status: 403 })
    expect(state.touched).toContain('role_permissions')
  })

  it('con is_allowed = false devuelve 403', async () => {
    state.permissions = [permission('doctor', 'view_odontology', false)]
    expect(await requirePermission('clinica', 'view_odontology')).toEqual({ ok: false, status: 403 })
  })

  it('con is_allowed = true devuelve el contexto con tenant y rol del servidor', async () => {
    state.permissions = [permission('doctor', 'view_odontology', true)]
    const result = await requirePermission('clinica', 'view_odontology')
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.ctx.tenantId).toBe('tenant-1')
    expect(result.ctx.role).toBe('doctor')
    expect(result.ctx.userId).toBe('user-1')
  })

  it('una fila de otro tenant no autoriza', async () => {
    state.permissions = [permission('doctor', 'view_odontology', true, 'tenant-2')]
    expect(await requirePermission('clinica', 'view_odontology')).toEqual({ ok: false, status: 403 })
  })

  it('admin pasa sin fila en la matriz y no la consulta', async () => {
    state.members = [{ id: 'm1', user_id: 'user-1', tenant_id: 'tenant-1', role: 'admin' }]
    expect(await requirePermission('clinica', 'manage_team')).toEqual({
      ok: true,
      ctx: expect.objectContaining({ tenantId: 'tenant-1', role: 'admin' }),
    })
    expect(state.touched).not.toContain('role_permissions')
  })

  it('supervisor NO evita la matriz: sin fila queda denegado', async () => {
    // `supervisor` es un rol mas: solo `admin` (responsable del negocio) evita la
    // matriz. Antes el sidebar lo dejaba pasar y el servidor lo replicaba.
    state.members = [{ id: 'm1', user_id: 'user-1', tenant_id: 'tenant-1', role: 'supervisor' }]
    expect(await requirePermission('clinica', 'create_form033')).toEqual({ ok: false, status: 403 })
  })

  it('supervisor pasa cuando la matriz le concede el permiso', async () => {
    state.members = [{ id: 'm1', user_id: 'user-1', tenant_id: 'tenant-1', role: 'supervisor' }]
    state.permissions = [permission('supervisor', 'create_form033', true)]
    expect(await requirePermission('clinica', 'create_form033')).toEqual({
      ok: true,
      ctx: expect.objectContaining({ tenantId: 'tenant-1', role: 'supervisor' }),
    })
  })

  it('un rol desconocido en tenant_members devuelve 403', async () => {
    state.members = [{ id: 'm1', user_id: 'user-1', tenant_id: 'tenant-1', role: 'root' }]
    expect(await requirePermission('clinica', 'view_odontology')).toEqual({ ok: false, status: 403 })
  })
})

describe('S14 — requirePermissionForCurrentTenant usa el slug del proxy', () => {
  it('resuelve el tenant desde los headers inyectados por el proxy', async () => {
    state.permissions = [permission('doctor', 'view_odontogram', true)]
    const result = await requirePermissionForCurrentTenant('view_odontogram')
    expect(result.ok).toBe(true)
  })

  it('sin slug en los headers devuelve 403', async () => {
    state.headerSlug = null
    expect(await requirePermissionForCurrentTenant('view_odontogram')).toEqual({ ok: false, status: 403 })
  })
})
