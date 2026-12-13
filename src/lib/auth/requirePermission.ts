import { headers } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { getCachedTenantId } from '@/lib/tenant/getTenantId'
import type { UserRole } from '@/types/clinic'

/**
 * S14: la matriz `role_permissions` se aplica en el servidor.
 *
 * Hasta ahora la matriz solo se leía en el layout del tenant y se consumía en
 * el sidebar, así que un rol sin un permiso podía escribir la URL a mano y
 * operar igual. Este módulo es el único punto donde el servidor resuelve
 * sesión + membresía + permiso, y devuelve el `tenant_id` y el rol ya
 * resueltos para que las actions no los vuelvan a pedir ni los acepten del
 * cliente.
 *
 * Semántica: idéntica a `DashboardSidebar.hasPermission`
 * (src/components/dashboard/DashboardSidebar.tsx):
 *
 *   if (role === 'admin') return true
 *   if (role === 'supervisor') return true
 *   return permissions[item.permissionKey] === true
 *
 * Es decir: `admin` y `supervisor` no consultan la matriz, y para el resto
 * **no tener fila equivale a no tener el permiso** (el sidebar compara con
 * `=== true` y la pantalla de permisos con `?? false`). Si esta semántica
 * cambiara en la UI, este módulo tiene que cambiar con ella: UI y servidor no
 * pueden divergir.
 */

/** Permisos existentes en `role_permissions` (settings/permissions/page.tsx). */
export const PERMISSION_KEYS = [
  'create_appointment',
  'create_form033',
  'create_patient',
  'edit_patient',
  'manage_appointment_status',
  'manage_clinic',
  'manage_subscription',
  'manage_team',
  'nursing_notes',
  'record_vital_signs',
  'view_appointments',
  'view_dashboard',
  'view_nursing',
  'view_odontogram',
  'view_odontology',
  'view_patients',
  'view_settings',
] as const

export type PermissionKey = (typeof PERMISSION_KEYS)[number]

/** Roles que no consultan la matriz.
 *  Solo `admin`: es el responsable del negocio. `supervisor` es un rol mas y se
 *  rige por la matriz igual que doctor, nurse y receptionist. Mantener esta
 *  lista alineada con `DashboardSidebar.hasPermission`. */
const MATRIX_BYPASS_ROLES: readonly UserRole[] = ['admin']

const KNOWN_ROLES: readonly UserRole[] = ['admin', 'supervisor', 'doctor', 'nurse', 'receptionist']

/** Mensaje para el llamador sin sesión. No revela detalles internos. */
export const UNAUTHENTICATED_ERROR = 'No autorizado'

/** Mensaje para el llamador autenticado sin el permiso pedido. */
export const FORBIDDEN_ERROR = 'No tenés permiso para realizar esta acción'

export function permissionDeniedMessage(status: 401 | 403): string {
  return status === 401 ? UNAUTHENTICATED_ERROR : FORBIDDEN_ERROR
}

function isKnownRole(value: unknown): value is UserRole {
  return typeof value === 'string' && (KNOWN_ROLES as readonly string[]).includes(value)
}

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

export interface PermissionContext {
  userId: string
  tenantId: string
  role: UserRole
  supabase: SupabaseServerClient
}

export type RequirePermissionResult =
  | { ok: true; ctx: PermissionContext }
  | { ok: false; status: 401 | 403 }

/**
 * Resuelve sesión, membresía al tenant del `slug` y permiso del rol.
 * El `tenant_id` y el rol salen siempre del servidor (`tenant_members`).
 */
export async function requirePermission(
  slug: string,
  permissionKey: PermissionKey,
): Promise<RequirePermissionResult> {
  const supabase = await createClient()

  // getUser (no getSession): valida el token contra Supabase Auth.
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false, status: 401 }

  const tenantId = await getCachedTenantId(slug)
  if (!tenantId) return { ok: false, status: 403 }

  const { data: membership } = await supabase
    .from('tenant_members')
    .select('role')
    .eq('user_id', user.id)
    .eq('tenant_id', tenantId)
    .maybeSingle()

  const role = membership?.role
  if (!isKnownRole(role)) return { ok: false, status: 403 }

  const ctx: PermissionContext = { userId: user.id, tenantId, role, supabase }
  if (MATRIX_BYPASS_ROLES.includes(role)) return { ok: true, ctx }

  const { data: permission } = await supabase
    .from('role_permissions')
    .select('is_allowed')
    .eq('tenant_id', tenantId)
    .eq('role', role)
    .eq('permission_key', permissionKey)
    .maybeSingle()

  // Sin fila = sin permiso, igual que el sidebar.
  if (permission?.is_allowed !== true) return { ok: false, status: 403 }

  return { ok: true, ctx }
}

/**
 * Variante para actions que no reciben `slug` en su firma. El slug lo inyecta
 * el proxy tras validar la sesión y reescribe cualquier valor del cliente; si
 * no está, no hay tenant y se rechaza.
 */
export async function requirePermissionForCurrentTenant(
  permissionKey: PermissionKey,
): Promise<RequirePermissionResult> {
  let slug: string | null = null
  try {
    const headersList = await headers()
    slug = headersList.get('x-tenant-slug')
  } catch {
    // headers() puede fallar fuera del contexto de una petición HTTP
    slug = null
  }

  if (!slug) return { ok: false, status: 403 }
  return requirePermission(slug, permissionKey)
}
