'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { SupabaseClient } from '@supabase/supabase-js'
import { DentalProcedure, ProcedureCategory } from '@/types/treatment'
import { ActionResult } from '@/types/action'
import { actionSuccess, actionError } from '@/lib/actions/result'
import { getCachedTenantId } from '@/lib/tenant/getTenantId'

export interface ProcedureQueryOptions {
  category?: ProcedureCategory | 'all'
  search?: string
  activeOnly?: boolean
  limit?: number
}

export type CreateProcedureInput = Omit<DentalProcedure, 'id' | 'tenant_id' | 'created_at' | 'updated_at'>
export type UpdateProcedureInput = Partial<CreateProcedureInput>

function mapProcedureRow(row: Record<string, unknown>): DentalProcedure {
  return {
    id: String(row.id),
    tenant_id: row.tenant_id ? String(row.tenant_id) : null,
    code: String(row.code),
    name: String(row.name),
    category: row.category as ProcedureCategory,
    base_price: Number(row.base_price) || 0,
    estimated_duration_min: row.estimated_duration_min ? Number(row.estimated_duration_min) : 30,
    requires_tooth: Boolean(row.requires_tooth),
    requires_surfaces: Boolean(row.requires_surfaces),
    applies_to_sextant: Boolean(row.applies_to_sextant),
    applies_to_arch: Boolean(row.applies_to_arch),
    description: row.description ? String(row.description) : null,
    is_active: Boolean(row.is_active),
    created_at: row.created_at ? String(row.created_at) : undefined,
    updated_at: row.updated_at ? String(row.updated_at) : undefined,
  }
}

async function getTenantContext(supabase: SupabaseClient, slug: string) {
  const { data: userData } = await supabase.auth.getUser()
  const user = userData?.user
  if (!user) {
    throw new Error('Usuario no autenticado')
  }

  const tenantId = await getCachedTenantId(slug)
  if (!tenantId) {
    throw new Error('Tenant no encontrado')
  }

  const { data: membership } = await supabase
    .from('tenant_members')
    .select('tenant_id, role')
    .eq('tenant_id', tenantId)
    .eq('user_id', user.id)
    .single()

  if (!membership) {
    throw new Error('No tenés membresía para este tenant')
  }

  return { tenantId, user, role: membership.role }
}

/**
 * Consulta prestaciones del catálogo para el tenant o plantillas globales base.
 * Si el tenant tiene una versión propia con el mismo código, esta tiene precedencia sobre la global.
 */
export async function getDentalProcedures(
  slug: string,
  options: ProcedureQueryOptions = {}
): Promise<ActionResult<DentalProcedure[]>> {
  try {
    const supabase = await createClient()
    const { tenantId } = await getTenantContext(supabase, slug)

    const {
      category = 'all',
      search = '',
      activeOnly = true,
      limit = 100,
    } = options

    let query = supabase
      .from('dental_procedures')
      .select('*')
      .or(`tenant_id.eq.${tenantId},tenant_id.is.null`)

    if (activeOnly) {
      query = query.eq('is_active', true)
    }

    if (category && category !== 'all') {
      query = query.eq('category', category)
    }

    const cleanSearch = search.trim()
    if (cleanSearch) {
      query = query.or(`code.ilike.%${cleanSearch}%,name.ilike.%${cleanSearch}%,description.ilike.%${cleanSearch}%`)
    }

    const { data, error } = await query.limit(limit * 2)

    if (error) {
      return actionError(`Error al consultar catálogo: ${error.message}`)
    }

    // Deduplicación: si el tenant personalizó una prestación con el mismo código, prevalece la del tenant
    const proceduresMap = new Map<string, DentalProcedure>()
    const sortedRows = (data || []).sort((a, b) => {
      if (a.tenant_id === null && b.tenant_id !== null) return -1
      if (a.tenant_id !== null && b.tenant_id === null) return 1
      return 0
    })

    for (const row of sortedRows) {
      const proc = mapProcedureRow(row as Record<string, unknown>)
      proceduresMap.set(proc.code, proc)
    }

    const procedures = Array.from(proceduresMap.values())
      .sort((a, b) => {
        if (a.category !== b.category) return a.category.localeCompare(b.category)
        return a.code.localeCompare(b.code)
      })
      .slice(0, limit)

    return actionSuccess(procedures)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error inesperado al consultar prestaciones'
    return actionError(message)
  }
}

/**
 * Búsqueda optimizada para selector / typeahead en tiempo real
 */
export async function searchProcedures(
  slug: string,
  searchQuery: string,
  category?: ProcedureCategory | 'all'
): Promise<ActionResult<DentalProcedure[]>> {
  return getDentalProcedures(slug, {
    search: searchQuery,
    category: category || 'all',
    activeOnly: true,
    limit: 25,
  })
}

/**
 * Registra un nuevo procedimiento personalizado para el tenant
 */
export async function createDentalProcedure(
  slug: string,
  input: CreateProcedureInput
): Promise<ActionResult<DentalProcedure>> {
  try {
    const supabase = await createClient()
    const { tenantId } = await getTenantContext(supabase, slug)

    if (!input.code?.trim()) {
      return actionError('El código del procedimiento es obligatorio')
    }
    if (!input.name?.trim()) {
      return actionError('El nombre del procedimiento es obligatorio')
    }
    if (!input.category) {
      return actionError('La categoría es obligatoria')
    }

    const basePrice = Number(input.base_price)
    if (isNaN(basePrice) || basePrice < 0) {
      return actionError('El arancel base debe ser un número mayor o igual a 0')
    }

    const payload = {
      tenant_id: tenantId,
      code: input.code.trim().toUpperCase(),
      name: input.name.trim(),
      category: input.category,
      base_price: basePrice,
      estimated_duration_min: input.estimated_duration_min ? Math.max(5, Number(input.estimated_duration_min)) : 30,
      requires_tooth: Boolean(input.requires_tooth),
      requires_surfaces: Boolean(input.requires_surfaces),
      applies_to_sextant: Boolean(input.applies_to_sextant),
      applies_to_arch: Boolean(input.applies_to_arch),
      description: input.description?.trim() || null,
      is_active: input.is_active !== undefined ? Boolean(input.is_active) : true,
    }

    const { data, error } = await supabase
      .from('dental_procedures')
      .insert(payload)
      .select()
      .single()

    if (error) {
      return actionError(`Error al crear procedimiento: ${error.message}`)
    }

    revalidatePath(`/${slug}/odontology/catalog`)
    return actionSuccess(mapProcedureRow(data as Record<string, unknown>), 'Procedimiento creado exitosamente')
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error inesperado al crear procedimiento'
    return actionError(message)
  }
}

/**
 * Actualiza un procedimiento existente perteneciente al tenant.
 * Prohíbe terminantemente modificar plantillas globales base (tenant_id IS NULL).
 */
export async function updateDentalProcedure(
  slug: string,
  procedureId: string,
  input: UpdateProcedureInput
): Promise<ActionResult<DentalProcedure>> {
  try {
    const supabase = await createClient()
    const { tenantId } = await getTenantContext(supabase, slug)

    // Verificar existencia y pertenencia al tenant
    const { data: existing, error: fetchError } = await supabase
      .from('dental_procedures')
      .select('id, tenant_id')
      .eq('id', procedureId)
      .maybeSingle()

    if (fetchError || !existing) {
      return actionError('Prestación no encontrada')
    }

    if (!existing.tenant_id) {
      return actionError('No se pueden modificar las prestaciones globales base del sistema')
    }

    if (existing.tenant_id !== tenantId) {
      return actionError('No tenés permisos para modificar esta prestación')
    }

    const updatePayload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    }

    if (input.code !== undefined) updatePayload.code = input.code.trim().toUpperCase()
    if (input.name !== undefined) updatePayload.name = input.name.trim()
    if (input.category !== undefined) updatePayload.category = input.category
    if (input.base_price !== undefined) {
      const price = Number(input.base_price)
      if (isNaN(price) || price < 0) return actionError('El arancel debe ser mayor o igual a 0')
      updatePayload.base_price = price
    }
    if (input.estimated_duration_min !== undefined) {
      updatePayload.estimated_duration_min = Math.max(5, Number(input.estimated_duration_min))
    }
    if (input.requires_tooth !== undefined) updatePayload.requires_tooth = Boolean(input.requires_tooth)
    if (input.requires_surfaces !== undefined) updatePayload.requires_surfaces = Boolean(input.requires_surfaces)
    if (input.applies_to_sextant !== undefined) updatePayload.applies_to_sextant = Boolean(input.applies_to_sextant)
    if (input.applies_to_arch !== undefined) updatePayload.applies_to_arch = Boolean(input.applies_to_arch)
    if (input.description !== undefined) updatePayload.description = input.description?.trim() || null
    if (input.is_active !== undefined) updatePayload.is_active = Boolean(input.is_active)

    const { data, error } = await supabase
      .from('dental_procedures')
      .update(updatePayload)
      .eq('id', procedureId)
      .eq('tenant_id', tenantId)
      .select()
      .single()

    if (error) {
      return actionError(`Error al actualizar procedimiento: ${error.message}`)
    }

    revalidatePath(`/${slug}/odontology/catalog`)
    return actionSuccess(mapProcedureRow(data as Record<string, unknown>), 'Procedimiento actualizado exitosamente')
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error inesperado al actualizar procedimiento'
    return actionError(message)
  }
}

/**
 * Habilita o deshabilita una prestación del catálogo perteneciente al tenant.
 * Prohíbe alterar estado de plantillas globales base.
 */
export async function toggleDentalProcedureStatus(
  slug: string,
  procedureId: string,
  isActive: boolean
): Promise<ActionResult<{ id: string; is_active: boolean }>> {
  try {
    const supabase = await createClient()
    const { tenantId } = await getTenantContext(supabase, slug)

    const { data: existing, error: fetchError } = await supabase
      .from('dental_procedures')
      .select('id, tenant_id')
      .eq('id', procedureId)
      .maybeSingle()

    if (fetchError || !existing) {
      return actionError('Prestación no encontrada')
    }

    if (!existing.tenant_id) {
      return actionError('No se pueden modificar las prestaciones globales base del sistema')
    }

    if (existing.tenant_id !== tenantId) {
      return actionError('No tenés permisos para modificar esta prestación')
    }

    const { error } = await supabase
      .from('dental_procedures')
      .update({ is_active: isActive, updated_at: new Date().toISOString() })
      .eq('id', procedureId)
      .eq('tenant_id', tenantId)

    if (error) {
      return actionError(`Error al cambiar estado: ${error.message}`)
    }

    revalidatePath(`/${slug}/odontology/catalog`)
    return actionSuccess({ id: procedureId, is_active: isActive }, 'Estado actualizado')
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error inesperado al cambiar estado'
    return actionError(message)
  }
}
