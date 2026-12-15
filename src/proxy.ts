import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

/**
 * PROXY DE SEGURIDAD PARA DENTIAPP ONLINE
 * --------------------------------------
 * Este archivo centraliza TODA la seguridad de rutas del proyecto.
 */

interface TenantProxyInfo {
  id: string
  name: string
  slug: string
  plan: 'free' | 'standard' | 'business'
}

interface MembershipProxyInfo {
  role: 'admin' | 'supervisor' | 'doctor' | 'nurse' | 'receptionist'
  tenant_id: string
  tenants: TenantProxyInfo
}

export async function proxy(request: NextRequest) {
  const url = request.nextUrl.clone()
  const path = url.pathname
  const pathSegments = path.split('/').filter(Boolean)

  let supabaseResponse = NextResponse.next({
    request,
  })

  // Rutas publicas: SOLO la entrada de la aplicacion. La arquitectura es cerrada:
  // todo lo demas exige sesion, y todo lo que cuelga de un slug exige ademas
  // pertenencia al tenant.
  const PUBLIC_PATHS = new Set(['/', '/login', '/register'])
  const isOAuthCallback = path.startsWith('/auth/')
  const isTenantLogin = pathSegments.length === 2 && pathSegments[1].toLowerCase() === 'login'
  const isPublicRoute = PUBLIC_PATHS.has(path) || isOAuthCallback || isTenantLogin

  // Modulos conocidos del tenant. Esta lista NO autoriza: solo decide que se
  // puede gatear por plan/rol. La autorizacion la da el deny por defecto.
  const tenantModules = ['dashboard', 'admission', 'nursing', 'odontology', 'settings']

  // Cualquier ruta de dos o mas segmentos es una ruta de tenant (salvo el login
  // de la clinica y el callback de OAuth, que ya son publicas).
  const isTenantRoute = pathSegments.length >= 2 && !isTenantLogin && !isOAuthCallback

  // Check if a Supabase auth cookie exists to determine if session refresh is needed
  const hasAuthCookie = request.cookies.getAll().some(cookie => 
    cookie.name.includes('auth-token') || cookie.name.startsWith('sb-')
  )

  // Sin cookie no hay sesion que refrescar: ruta cerrada -> al login, sin gastar red.
  if (!isPublicRoute && !hasAuthCookie) {
    return NextResponse.redirect(new URL('/login', request.url))
  }

  // Early return for public routes to avoid slow Supabase API calls
  if (isPublicRoute && !hasAuthCookie) {
    return supabaseResponse
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const supabaseKey = (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)!

  const supabase = createServerClient(
    supabaseUrl,
    supabaseKey,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({
            request,
          })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // 1. Verificar Sesion contra el servidor.
  //    getSession() solo parsea la cookie: una cookie manipulada o revocada seguiria
  //    sirviendo para decidir acceso. En una arquitectura cerrada se valida con
  //    getUser(), que consulta el servidor de auth.
  const { data: { user } } = await supabase.auth.getUser()

  // 2. Deny por defecto: sin sesion no se entra a nada que no sea publico.
  //    No se distingue entre ruta existente e inexistente a proposito: un anonimo
  //    no debe poder enumerar el arbol de rutas de la aplicacion.
  if (!user && !isPublicRoute) {
    return NextResponse.redirect(new URL('/login', request.url))
  }

  if (user && (path === '/login' || path === '/register' || path === '/dashboard')) {
    const { data: membershipRaw } = await supabase
      .from('tenant_members')
      .select('tenants(slug)')
      .eq('user_id', user.id)
      .limit(1)
      .maybeSingle()
    
    if (membershipRaw && membershipRaw.tenants) {
      const tenantsVal = membershipRaw.tenants
      const firstTenant = Array.isArray(tenantsVal) ? tenantsVal[0] : tenantsVal
      if (firstTenant && typeof firstTenant === 'object' && 'slug' in firstTenant) {
        const slug = String((firstTenant as { slug: string }).slug || '')
        return NextResponse.redirect(new URL(`/${slug}/dashboard`, request.url))
      }
    }
  }

  // 3. PROTECCIÓN DE RUTAS DEL TENANT (/[slug]/...)
  if (pathSegments.length >= 2) {
    const slug = pathSegments[0]
    const tenantModule = pathSegments[1]?.toLowerCase()
    const subPage = pathSegments[2]?.toLowerCase()

    if (isTenantRoute) {
      if (!user) {
        return NextResponse.redirect(new URL(`/login`, request.url))
      }

      // 4. Verificar Membresía, Rol y Plan
      const { data: membershipRaw } = await supabase
        .from('tenant_members')
        .select('role, tenant_id, tenants(id, name, slug, plan)')
        .eq('user_id', user.id)
        .eq('tenants.slug', slug)
        .maybeSingle()

      if (!membershipRaw) {
        return NextResponse.redirect(new URL(`/login`, request.url))
      }

      const rawTenants = membershipRaw.tenants
      const firstTenant = Array.isArray(rawTenants) ? rawTenants[0] : rawTenants
      if (!firstTenant || typeof firstTenant !== 'object') {
        return NextResponse.redirect(new URL(`/login`, request.url))
      }

      const tObj = firstTenant as {
        id?: string
        name?: string
        slug?: string
        plan?: string
        logo_url?: string | null
        phone?: string | null
        address?: string | null
      }
      const tenants: TenantProxyInfo = {
        id: String(tObj.id || ''),
        name: String(tObj.name || ''),
        slug: String(tObj.slug || ''),
        plan: (tObj.plan as TenantProxyInfo['plan']) || 'free'
      }

      const role = membershipRaw.role as MembershipProxyInfo['role']
      const plan = tenants.plan

      // 5. Gating de módulos por plan + role (admin bypasea todo)
      if (role !== 'admin') {
        // A. RESTRICCIÓN DE ENFERMERÍA (Exclusivo Plan Business)
        if (tenantModule === 'nursing' && plan !== 'business') {
          return NextResponse.redirect(new URL(`/${slug}/dashboard`, request.url))
        }

        // B. RESTRICCIÓN DE CONFIGURACIÓN SENSIBLE (Permisos y Equipo)
        if (tenantModule === 'settings' && (subPage === 'permissions' || subPage === 'team')) {
          if (plan !== 'business' || role !== 'supervisor') {
            return NextResponse.redirect(new URL(`/${slug}/dashboard`, request.url))
          }
        }

        // C. RESTRICCIÓN DE PLAN STANDARD (Uso personal)
        if (plan === 'standard' && tenantModule === 'admission') {
          // El Doctor TAMBIÉN necesita entrar a admisión para ver sus pacientes y turnos
          if (role !== 'supervisor' && role !== 'doctor') {
            return NextResponse.redirect(new URL(`/${slug}/dashboard`, request.url))
          }
        }
      }

      // 6. Pasar info de tenant al request para que el layout NO re-haga la query
      //    La RLS en role_permissions y otras queries valida igual contra auth.uid()
      //    así que un user no puede impersonar otro tenant aunque manipule headers.
      const requestHeaders = new Headers(request.headers)
      requestHeaders.set('x-tenant-id', tenants.id)
      requestHeaders.set('x-tenant-slug', tenants.slug)
      requestHeaders.set('x-tenant-name', tenants.name)
      requestHeaders.set('x-tenant-role', role)
      requestHeaders.set('x-tenant-plan', plan)
      requestHeaders.set('x-tenant-logo-url', tObj.logo_url || '')
      requestHeaders.set('x-tenant-phone', tObj.phone || '')
      requestHeaders.set('x-tenant-address', tObj.address || '')
      return NextResponse.next({ request: { headers: requestHeaders } })
    }
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
}
