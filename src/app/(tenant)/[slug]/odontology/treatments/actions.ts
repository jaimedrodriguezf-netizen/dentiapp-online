'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { SupabaseClient } from '@supabase/supabase-js'
import {
  TreatmentPlan,
  TreatmentPlanItem,
  TreatmentPlanItemStatus,
  calculatePlanFinancials,
  ProcedureCategory,
  DentalAreaType,
  ToothSurface,
} from '@/types/treatment'
import {
  validateItemPricing,
  validateProcedureClinicalRules,
} from '@/components/odontology/treatment/treatmentPlanHelpers'

const CONTRADICTORY_DOCTOR_ERROR =
  'El identificador del odontólogo debe coincidir con el usuario autenticado.'
const COMPLETED_ITEM_IMMUTABLE_ERROR =
  'La prestación ya está completada y no puede modificarse ni eliminarse.'
const COMPLETED_TARGET_ERROR =
  'La finalización clínica directa de prestaciones está prohibida. La única vía autorizada de completitud es el RPC atómico de Evolución Clínica (Módulo S4 / Migración 016).'
const PLAN_DELETE_BLOCKED_ERROR =
  'No se puede eliminar el plan porque tiene prestaciones completadas o evoluciones clínicas registradas.'
const CATALOG_NOT_AVAILABLE_ERROR =
  'Prestación no encontrada, inactiva o no disponible en el catálogo de este consultorio.'
const PLAN_PATIENT_MISMATCH_ERROR =
  'El plan de tratamiento no pertenece al paciente especificado.'
const VALID_ITEM_STATUSES: TreatmentPlanItemStatus[] = ['pending', 'completed', 'cancelled']
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type DoctorUser = {
  email?: string | null
  user_metadata?: { full_name?: unknown } | null
}

function resolveDoctorName(
  clientDoctorName: string | null | undefined,
  user: DoctorUser
): string | null {
  const supplied = typeof clientDoctorName === 'string' ? clientDoctorName.trim() : ''
  if (supplied) return supplied

  const metadataFullName = user.user_metadata?.full_name
  if (typeof metadataFullName === 'string' && metadataFullName.trim() !== '') {
    return metadataFullName.trim()
  }

  if (typeof user.email === 'string' && user.email.trim() !== '') {
    return user.email.trim()
  }

  return null
}

// Helper para validar membresía del usuario actual en el tenant filtrando por slug o tenant_id explícito
async function getTenantMembership(supabase: SupabaseClient, slug?: string, tenantIdHint?: string) {
  const { data: userData, error: authError } = await supabase.auth.getUser()
  const user = userData?.user
  if (authError || !user) throw new Error('Usuario no autenticado')

  let query = supabase
    .from('tenant_members')
    .select('tenant_id, tenants!inner(id, slug)')
    .eq('user_id', user.id)

  if (slug) {
    query = query.eq('tenants.slug', slug)
  } else if (tenantIdHint) {
    query = query.eq('tenant_id', tenantIdHint)
  }

  const { data: membership, error } = await query.maybeSingle()

  if (error || !membership) {
    throw new Error('No tenés membresía para este tenant o consultorio')
  }
  return { tenantId: membership.tenant_id, userId: user.id, user }
}

/**
 * Valida de forma estricta que un paciente exista y pertenezca al tenant autenticado.
 */
async function assertPatientBelongsToTenant(
  supabase: SupabaseClient,
  patientId: string,
  tenantId: string
) {
  const { data: patient, error } = await supabase
    .from('patients')
    .select('id, tenant_id')
    .eq('id', patientId)
    .eq('tenant_id', tenantId)
    .maybeSingle()

  if (error || !patient) {
    throw new Error('El paciente especificado no pertenece a este consultorio o no existe.')
  }
  return patient
}

/**
 * Valida de forma estricta que un plan de tratamiento pertenezca al tenant autenticado.
 */
async function assertPlanBelongsToTenant(
  supabase: SupabaseClient,
  planId: string,
  tenantId: string
) {
  const { data: plan, error } = await supabase
    .from('treatment_plans')
    .select('id, tenant_id, total_paid, total, total_cost, patient_id, items, subtotal')
    .eq('id', planId)
    .eq('tenant_id', tenantId)
    .maybeSingle()

  if (error || !plan) {
    throw new Error('El plan de tratamiento no pertenece a este consultorio o no existe.')
  }
  return plan
}

/**
 * Resuelve la membresía del odontólogo autenticado dentro del tenant actual.
 */
async function resolveDentistId(supabase: SupabaseClient, userId: string, tenantId: string) {
  const { data: member, error } = await supabase
    .from('tenant_members')
    .select('id')
    .eq('user_id', userId)
    .eq('tenant_id', tenantId)
    .maybeSingle()

  if (error) {
    throw new Error('Error al resolver membresía del odontólogo: ' + error.message)
  }
  return member?.id || null
}

/**
 * Busca una prestación activa del catálogo permitiendo únicamente filas del tenant o globales.
 * Cada búsqueda usa filtros parametrizados .eq/.is sin interpolar la referencia del cliente.
 */
async function findActiveCatalogProcedure(
  supabase: SupabaseClient,
  procedureRef: string,
  tenantId: string
) {
  const lookups: Array<{ column: 'id' | 'code'; value: string }> = []
  if (UUID_PATTERN.test(procedureRef)) {
    lookups.push({ column: 'id', value: procedureRef })
  }
  lookups.push({ column: 'code', value: procedureRef })

  for (const lookup of lookups) {
    for (const scope of ['tenant', 'global'] as const) {
      const baseQuery = supabase
        .from('dental_procedures')
        .select('*')
        .eq(lookup.column, lookup.value)
        .eq('is_active', true)
      const scopedQuery =
        scope === 'tenant'
          ? baseQuery.eq('tenant_id', tenantId)
          : baseQuery.is('tenant_id', null)

      const { data: catalogProc, error } = await scopedQuery.maybeSingle()

      if (error) {
        throw new Error('Error al consultar el catálogo de prestaciones: ' + error.message)
      }

      if (catalogProc) {
        const rowTenantId = catalogProc.tenant_id ?? null
        if (
          catalogProc.is_active !== true ||
          (rowTenantId !== null && rowTenantId !== tenantId)
        ) {
          throw new Error(CATALOG_NOT_AVAILABLE_ERROR)
        }
        return catalogProc
      }
    }
  }

  throw new Error(CATALOG_NOT_AVAILABLE_ERROR)
}

/**
 * Recalcula y actualiza los campos financieros de un plan de tratamiento en la base de datos.
 */
async function syncPlanFinancials(supabase: SupabaseClient, planId: string, tenantId: string) {
  const plan = await assertPlanBelongsToTenant(supabase, planId, tenantId)

  // Obtener todos los items del plan pertenecientes al tenant
  const { data: items, error: itemsErr } = await supabase
    .from('treatment_plan_items')
    .select('*')
    .eq('plan_id', planId)
    .eq('tenant_id', tenantId)

  if (itemsErr) {
    throw new Error('Error al obtener los ítems del plan: ' + itemsErr.message)
  }

  const itemList = items || []

  // Preservación legacy: Si treatment_plan_items es 0, comprobar si el plan tiene total_cost > 0 o items JSONB no vacíos
  const legacyItemsCount = Array.isArray(plan.items) ? plan.items.length : 0
  const legacyTotalCost = Number(plan.total_cost || 0)
  const isLegacyPreserved = itemList.length === 0 && (legacyTotalCost > 0 || legacyItemsCount > 0)

  let financials: {
    subtotal: number
    total_discount: number
    total: number
    total_completed: number
    total_paid: number
    balance: number
    progress_percent: number
  }

  if (isLegacyPreserved) {
    const preservedTotal = Number(plan.total_cost || plan.total || 0)
    const preservedSubtotal = Number(plan.total_cost || plan.subtotal || 0)
    const paid = Number(plan.total_paid || 0)
    financials = {
      subtotal: preservedSubtotal,
      total_discount: 0,
      total: preservedTotal,
      total_completed: 0,
      total_paid: paid,
      balance: Math.max(0, preservedTotal - paid),
      progress_percent: 0,
    }
  } else {
    financials = calculatePlanFinancials(
      itemList as unknown as TreatmentPlanItem[],
      Number(plan.total_paid || 0)
    )
  }

  const { error: updateErr } = await supabase
    .from('treatment_plans')
    .update({
      subtotal: financials.subtotal,
      total_discount: financials.total_discount,
      total: financials.total,
      total_cost: financials.total,
      total_completed: financials.total_completed,
      balance: financials.balance,
      progress_percent: financials.progress_percent,
      updated_at: new Date().toISOString(),
    })
    .eq('id', planId)
    .eq('tenant_id', tenantId)

  if (updateErr) {
    throw new Error('Error al actualizar totales del plan: ' + updateErr.message)
  }

  return financials
}

/**
 * Obtener todos los planes de tratamiento de un paciente con sus ítems.
 * Verifica estrictamente la pertenencia del paciente al tenant.
 */
export async function getTreatmentPlans(patientId: string, slug?: string): Promise<TreatmentPlan[]> {
  const supabase = await createClient()
  let tenantIdHint: string | undefined

  if (!slug) {
    const { data: pData } = await supabase
      .from('patients')
      .select('tenant_id')
      .eq('id', patientId)
      .maybeSingle()
    tenantIdHint = pData?.tenant_id
  }

  const { tenantId } = await getTenantMembership(supabase, slug, tenantIdHint)

  // Validación de coherencia de tenant sobre el paciente antes de leer
  await assertPatientBelongsToTenant(supabase, patientId, tenantId)

  const { data: plans, error: plansErr } = await supabase
    .from('treatment_plans')
    .select('*')
    .eq('patient_id', patientId)
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: true })

  if (plansErr) {
    throw new Error('Error al cargar planes de tratamiento: ' + plansErr.message)
  }

  if (!plans || plans.length === 0) {
    return []
  }

  const planIds = plans.map((p) => p.id)
  const { data: items, error: itemsErr } = await supabase
    .from('treatment_plan_items')
    .select('*')
    .in('plan_id', planIds)
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: true })

  if (itemsErr) {
    throw new Error('Error al cargar prestaciones de los planes: ' + itemsErr.message)
  }

  // Resolver user_id para aquellos planes donde doctor_id es null pero dentist_id existe
  const dentistIdsToResolve = Array.from(
    new Set(
      plans
        .filter((p) => !p.doctor_id && p.dentist_id)
        .map((p) => p.dentist_id as string)
    )
  )

  const dentistToUserMap: Record<string, string> = {}
  if (dentistIdsToResolve.length > 0) {
    const { data: members } = await supabase
      .from('tenant_members')
      .select('id, user_id')
      .in('id', dentistIdsToResolve)
      .eq('tenant_id', tenantId)
    if (members) {
      members.forEach((m) => {
        if (m.user_id) {
          dentistToUserMap[m.id] = m.user_id
        }
      })
    }
  }

  const itemsByPlan: Record<string, TreatmentPlanItem[]> = {}
  ;(items || []).forEach((item) => {
    if (!itemsByPlan[item.plan_id]) {
      itemsByPlan[item.plan_id] = []
    }
    itemsByPlan[item.plan_id].push({
      ...item,
      price: Number(item.price),
      discount_percent: Number(item.discount_percent),
      discount_amount: Number(item.discount_amount),
      final_price: Number(item.final_price),
    })
  })

  return plans.map((p) => {
    const planItems = itemsByPlan[p.id] || []
    const resolvedDoctorId = p.doctor_id || (p.dentist_id ? dentistToUserMap[p.dentist_id] : null) || null
    return {
      ...p,
      description: p.description ?? null,
      subtotal: Number(p.subtotal ?? p.total_cost ?? 0),
      total_discount: Number(p.total_discount ?? 0),
      total: Number(p.total ?? p.total_cost ?? 0),
      total_cost: Number(p.total_cost ?? p.total ?? 0),
      total_completed: Number(p.total_completed ?? 0),
      total_paid: Number(p.total_paid ?? 0),
      balance: Number(p.balance ?? (Number(p.total ?? p.total_cost ?? 0) - Number(p.total_paid ?? 0))),
      progress_percent: Number(p.progress_percent ?? 0),
      doctor_id: resolvedDoctorId,
      items: planItems,
    }
  })
}

/**
 * Crear un nuevo plan de tratamiento (Presupuesto).
 * Valida de antemano la coherencia paciente-tenant.
 */
export async function createTreatmentPlan(data: {
  slug?: string
  patientId: string
  name: string
  description?: string | null
  isPrimary?: boolean
  specialty?: string | null
  doctorId?: string | null
  doctorName?: string | null
}): Promise<TreatmentPlan> {
  const supabase = await createClient()
  let tenantIdHint: string | undefined

  if (!data.slug) {
    const { data: pData } = await supabase
      .from('patients')
      .select('tenant_id')
      .eq('id', data.patientId)
      .maybeSingle()
    tenantIdHint = pData?.tenant_id
  }

  const { tenantId, userId, user } = await getTenantMembership(supabase, data.slug, tenantIdHint)

  if (!data.patientId) throw new Error('El paciente es obligatorio')
  if (!data.name || data.name.trim() === '') throw new Error('El nombre del plan es obligatorio')

  if (data.doctorId && data.doctorId !== userId) {
    throw new Error(CONTRADICTORY_DOCTOR_ERROR)
  }

  // Validación estricta: el paciente debe pertenecer al tenant autenticado
  await assertPatientBelongsToTenant(supabase, data.patientId, tenantId)

  // El odontólogo siempre es el usuario autenticado; resolver su membresía dentro del tenant
  const resolvedDentistId = await resolveDentistId(supabase, userId, tenantId)
  const resolvedDoctorName = resolveDoctorName(data.doctorName, user)

  // Si se marca como principal, desmarcar los demás planes del paciente
  if (data.isPrimary) {
    const { error: resetError } = await supabase
      .from('treatment_plans')
      .update({ is_primary: false })
      .eq('patient_id', data.patientId)
      .eq('tenant_id', tenantId)

    if (resetError) {
      throw new Error('Error al desmarcar plan principal: ' + resetError.message)
    }
  }

  const newPlanPayload = {
    tenant_id: tenantId,
    patient_id: data.patientId,
    name: data.name.trim(),
    description: data.description || null,
    is_primary: !!data.isPrimary,
    specialty: data.specialty || null,
    doctor_id: userId,
    dentist_id: resolvedDentistId,
    doctor_name: resolvedDoctorName,
    status: 'draft',
    items: [],
    subtotal: 0,
    total_discount: 0,
    total: 0,
    total_cost: 0,
    total_completed: 0,
    total_paid: 0,
    balance: 0,
    progress_percent: 0,
  }

  const { data: createdPlan, error } = await supabase
    .from('treatment_plans')
    .insert(newPlanPayload)
    .select()
    .single()

  if (error || !createdPlan) {
    throw new Error('Error al crear plan de tratamiento: ' + (error?.message || 'Error desconocido'))
  }

  if (data.slug) {
    revalidatePath(`/${data.slug}/odontology/treatments`)
  }

  return {
    ...createdPlan,
    items: [],
  }
}

/**
 * Agregar una prestación a un plan existente con validación server-authoritative del catálogo.
 * Valida pertenencia del plan antes de insertar y verifica reglas clínicas y precios.
 */
export async function addPlanItem(
  planId: string,
  itemData: {
    procedure_id: string
    procedure_name?: string
    category?: ProcedureCategory
    tooth_number?: number | null
    surfaces?: ToothSurface[] | null
    area_type: DentalAreaType
    area_value?: string | null
    price?: number
    discount_percent?: number
    discount_amount?: number
    doctor_id?: string | null
    doctor_name?: string | null
    notes?: string | null
  },
  slug?: string
): Promise<TreatmentPlanItem> {
  const supabase = await createClient()
  let tenantIdHint: string | undefined

  if (!slug) {
    const { data: planData } = await supabase
      .from('treatment_plans')
      .select('tenant_id')
      .eq('id', planId)
      .maybeSingle()
    tenantIdHint = planData?.tenant_id
  }

  const { tenantId, userId, user } = await getTenantMembership(supabase, slug, tenantIdHint)

  if (!planId) throw new Error('El ID del plan es obligatorio')
  if (!itemData.procedure_id) throw new Error('El ID del procedimiento o prestación es obligatorio')

  if (itemData.doctor_id && itemData.doctor_id !== userId) {
    throw new Error(CONTRADICTORY_DOCTOR_ERROR)
  }

  // 1. VERIFICAR PERTENENCIA DEL PLAN ANTES DE CUALQUIER INSERCIÓN
  await assertPlanBelongsToTenant(supabase, planId, tenantId)

  // 2. CONSULTA SERVER-AUTHORITATIVE AL CATÁLOGO MAESTRO (Migración 014)
  // Fail-closed estricto: el procedimiento DEBE existir, estar activo y pertenecer al tenant o catálogo global
  const catalogProc = await findActiveCatalogProcedure(
    supabase,
    itemData.procedure_id,
    tenantId
  )

  // Se adoptan estrictamente los valores del catálogo (fail closed contra manipulaciones de cliente)
  const procedureId = catalogProc.id // UUID real persistido
  const procedureName = catalogProc.name
  const category = catalogProc.category as ProcedureCategory
  const authoritativeBasePrice = Number(catalogProc.base_price) // Arancel base del servidor (sin override de cliente)

  // Validar reglas clínicas del catálogo (Spec S2)
  const ruleValidation = validateProcedureClinicalRules({
    requires_tooth: catalogProc.requires_tooth,
    requires_surfaces: catalogProc.requires_surfaces,
    applies_to_sextant: catalogProc.applies_to_sextant,
    applies_to_arch: catalogProc.applies_to_arch,
    area_type: itemData.area_type,
    tooth_number: itemData.tooth_number,
    surfaces: itemData.surfaces,
    area_value: itemData.area_value,
  })

  if (!ruleValidation.valid) {
    throw new Error(`Regla clínica infringida: ${ruleValidation.error}`)
  }

  // 3. VALIDACIÓN ESTRICTA DE PRECIOS Y DESCUENTOS SOBRE EL ARANCEL DEL SERVIDOR
  const pricing = validateItemPricing(
    authoritativeBasePrice,
    itemData.discount_percent,
    itemData.discount_amount
  )
  if (!pricing.valid) {
    throw new Error(`Error en arancel/descuento: ${pricing.error}`)
  }

  // El odontólogo siempre es el usuario autenticado; nunca se persiste un id ajeno
  const resolvedDoctorName = resolveDoctorName(itemData.doctor_name, user)

  // 4. INSERCIÓN DE LA PRESTACIÓN CON TENANT COHERENTE Y UUID REAL DEL CATÁLOGO
  const payload = {
    plan_id: planId,
    tenant_id: tenantId,
    procedure_id: procedureId,
    procedure_name: procedureName,
    category: category,
    tooth_number: itemData.tooth_number || null,
    surfaces: itemData.surfaces || [],
    area_type: itemData.area_type || 'general',
    area_value: itemData.area_value || null,
    price: pricing.price,
    discount_percent: pricing.discount_percent,
    discount_amount: pricing.discount_amount,
    final_price: pricing.final_price,
    doctor_id: userId,
    doctor_name: resolvedDoctorName,
    status: 'pending',
    notes: itemData.notes || null,
  }

  const { data: createdItem, error } = await supabase
    .from('treatment_plan_items')
    .insert(payload)
    .select()
    .single()

  if (error || !createdItem) {
    throw new Error('Error al agregar prestación al plan: ' + (error?.message || 'Error desconocido'))
  }

  // 5. SINCRONIZAR TOTALES CONSOLIDADOS DEL PLAN
  await syncPlanFinancials(supabase, planId, tenantId)

  if (slug) {
    revalidatePath(`/${slug}/odontology/treatments`)
  }

  return {
    ...createdItem,
    price: Number(createdItem.price),
    discount_percent: Number(createdItem.discount_percent),
    discount_amount: Number(createdItem.discount_amount),
    final_price: Number(createdItem.final_price),
  }
}

/**
 * Actualizar descuento de una prestación.
 */
export async function updateItemDiscount(
  itemId: string,
  discountPercent: number,
  customDiscountAmount?: number | null,
  slug?: string
): Promise<TreatmentPlanItem> {
  const supabase = await createClient()
  let tenantIdHint: string | undefined

  if (!slug) {
    const { data: itemData } = await supabase
      .from('treatment_plan_items')
      .select('tenant_id')
      .eq('id', itemId)
      .maybeSingle()
    tenantIdHint = itemData?.tenant_id
  }

  const { tenantId } = await getTenantMembership(supabase, slug, tenantIdHint)

  const { data: item, error: itemErr } = await supabase
    .from('treatment_plan_items')
    .select('*')
    .eq('id', itemId)
    .eq('tenant_id', tenantId)
    .maybeSingle()

  if (itemErr || !item) {
    throw new Error('Prestación no encontrada o no pertenece a este consultorio.')
  }

  if (item.status === 'completed') {
    throw new Error(COMPLETED_ITEM_IMMUTABLE_ERROR)
  }

  const pricing = validateItemPricing(Number(item.price), discountPercent, customDiscountAmount)
  if (!pricing.valid) {
    throw new Error(`Descuento inválido: ${pricing.error}`)
  }

  const { data: updatedItem, error: updateErr } = await supabase
    .from('treatment_plan_items')
    .update({
      discount_percent: pricing.discount_percent,
      discount_amount: pricing.discount_amount,
      final_price: pricing.final_price,
      updated_at: new Date().toISOString(),
    })
    .eq('id', itemId)
    .eq('tenant_id', tenantId)
    .select()
    .single()

  if (updateErr || !updatedItem) {
    throw new Error('Error al actualizar descuento: ' + (updateErr?.message || 'Error desconocido'))
  }

  // Sincronizar totales del plan
  await syncPlanFinancials(supabase, item.plan_id, tenantId)

  if (slug) {
    revalidatePath(`/${slug}/odontology/treatments`)
  }

  return {
    ...updatedItem,
    price: Number(updatedItem.price),
    discount_percent: Number(updatedItem.discount_percent),
    discount_amount: Number(updatedItem.discount_amount),
    final_price: Number(updatedItem.final_price),
  }
}

/**
 * Actualizar el estado de una prestación.
 * Regla de integración: la transición a 'completed' está restringida al flujo de Evolución Clínica (S4).
 */
export async function updateItemStatus(
  itemId: string,
  status: TreatmentPlanItemStatus,
  metadata?: {
    evolution_id?: string | null
    completedBy?: string | null
    doctorId?: string | null
    doctorName?: string | null
    notes?: string | null
  },
  slug?: string
): Promise<TreatmentPlanItem> {
  const supabase = await createClient()
  let tenantIdHint: string | undefined

  if (!slug) {
    const { data: itemData } = await supabase
      .from('treatment_plan_items')
      .select('tenant_id')
      .eq('id', itemId)
      .maybeSingle()
    tenantIdHint = itemData?.tenant_id
  }

  const { tenantId } = await getTenantMembership(supabase, slug, tenantIdHint)

  if (!VALID_ITEM_STATUSES.includes(status)) {
    throw new Error('Estado de prestación inválido.')
  }

  const { data: item, error: itemErr } = await supabase
    .from('treatment_plan_items')
    .select('*')
    .eq('id', itemId)
    .eq('tenant_id', tenantId)
    .maybeSingle()

  if (itemErr || !item) {
    throw new Error('Prestación no encontrada o no pertenece a este consultorio.')
  }

  // Protección del flujo de evolución clínica: prohibir completamente transicionar a completed
  // La completitud clínica de prestaciones es potestad exclusiva del RPC atómico de Evolución Clínica (Módulo S4 / Migración 016)
  if (status === 'completed') {
    throw new Error(COMPLETED_TARGET_ERROR)
  }

  // Una prestación ya completada es inmutable: no admite cambios de estado ni de metadatos
  if (item.status === 'completed') {
    throw new Error(COMPLETED_ITEM_IMMUTABLE_ERROR)
  }

  const updatePayload: Record<string, unknown> = {
    status,
    completed_at: null,
    completed_by: null,
    updated_at: new Date().toISOString(),
  }

  if (metadata?.notes !== undefined) {
    updatePayload.notes = metadata.notes
  }

  const { data: updatedItem, error: updateErr } = await supabase
    .from('treatment_plan_items')
    .update(updatePayload)
    .eq('id', itemId)
    .eq('tenant_id', tenantId)
    .select()
    .single()

  if (updateErr || !updatedItem) {
    throw new Error('Error al actualizar estado de la prestación: ' + (updateErr?.message || 'Error desconocido'))
  }

  // Sincronizar totales del plan
  await syncPlanFinancials(supabase, item.plan_id, tenantId)

  if (slug) {
    revalidatePath(`/${slug}/odontology/treatments`)
  }

  return {
    ...updatedItem,
    price: Number(updatedItem.price),
    discount_percent: Number(updatedItem.discount_percent),
    discount_amount: Number(updatedItem.discount_amount),
    final_price: Number(updatedItem.final_price),
  }
}

/**
 * Eliminar una prestación de un plan de tratamiento.
 */
export async function deletePlanItem(itemId: string, slug?: string): Promise<{ success: boolean }> {
  const supabase = await createClient()
  let tenantIdHint: string | undefined

  if (!slug) {
    const { data: itemData } = await supabase
      .from('treatment_plan_items')
      .select('tenant_id')
      .eq('id', itemId)
      .maybeSingle()
    tenantIdHint = itemData?.tenant_id
  }

  const { tenantId } = await getTenantMembership(supabase, slug, tenantIdHint)

  const { data: item, error: itemErr } = await supabase
    .from('treatment_plan_items')
    .select('plan_id, status')
    .eq('id', itemId)
    .eq('tenant_id', tenantId)
    .maybeSingle()

  if (itemErr || !item) {
    throw new Error('Prestación no encontrada o no pertenece a este consultorio.')
  }

  if (item.status === 'completed') {
    throw new Error(COMPLETED_ITEM_IMMUTABLE_ERROR)
  }

  const planId = item.plan_id

  const { error: deleteErr } = await supabase
    .from('treatment_plan_items')
    .delete()
    .eq('id', itemId)
    .eq('tenant_id', tenantId)

  if (deleteErr) {
    throw new Error('Error al eliminar prestación: ' + deleteErr.message)
  }

  // Sincronizar totales del plan
  await syncPlanFinancials(supabase, planId, tenantId)

  if (slug) {
    revalidatePath(`/${slug}/odontology/treatments`)
  }

  return { success: true }
}

/**
 * Eliminar un plan de tratamiento completo y sus prestaciones asociadas.
 * Rechaza la eliminación si existen prestaciones completadas o evoluciones clínicas para preservar historial.
 */
export async function deleteTreatmentPlan(planId: string, slug?: string): Promise<{ success: boolean }> {
  const supabase = await createClient()
  let tenantIdHint: string | undefined

  if (!slug) {
    const { data: planData } = await supabase
      .from('treatment_plans')
      .select('tenant_id')
      .eq('id', planId)
      .maybeSingle()
    tenantIdHint = planData?.tenant_id
  }

  const { tenantId } = await getTenantMembership(supabase, slug, tenantIdHint)

  await assertPlanBelongsToTenant(supabase, planId, tenantId)

  const { data: completedItems, error: completedErr } = await supabase
    .from('treatment_plan_items')
    .select('id')
    .eq('plan_id', planId)
    .eq('tenant_id', tenantId)
    .eq('status', 'completed')
    .limit(1)

  if (completedErr) {
    throw new Error('Error al verificar prestaciones del plan: ' + completedErr.message)
  }
  if (completedItems && completedItems.length > 0) {
    throw new Error(PLAN_DELETE_BLOCKED_ERROR)
  }

  const { data: evolutions, error: evolutionsErr } = await supabase
    .from('clinical_evolutions')
    .select('id')
    .eq('plan_id', planId)
    .eq('tenant_id', tenantId)
    .limit(1)

  if (evolutionsErr) {
    throw new Error('Error al verificar evoluciones clínicas del plan: ' + evolutionsErr.message)
  }
  if (evolutions && evolutions.length > 0) {
    throw new Error(PLAN_DELETE_BLOCKED_ERROR)
  }

  const { error: deleteErr } = await supabase
    .from('treatment_plans')
    .delete()
    .eq('id', planId)
    .eq('tenant_id', tenantId)

  if (deleteErr) {
    throw new Error('Error al eliminar plan de tratamiento: ' + deleteErr.message)
  }

  if (slug) {
    revalidatePath(`/${slug}/odontology/treatments`)
  }

  return { success: true }
}

/**
 * Establecer un plan como principal para el paciente.
 */
export async function setPrimaryPlan(planId: string, patientId: string, slug?: string): Promise<{ success: boolean }> {
  const supabase = await createClient()
  let tenantIdHint: string | undefined

  if (!slug) {
    const { data: planData } = await supabase
      .from('treatment_plans')
      .select('tenant_id')
      .eq('id', planId)
      .maybeSingle()
    tenantIdHint = planData?.tenant_id
  }

  const { tenantId } = await getTenantMembership(supabase, slug, tenantIdHint)

  const plan = await assertPlanBelongsToTenant(supabase, planId, tenantId)
  await assertPatientBelongsToTenant(supabase, patientId, tenantId)

  if (plan.patient_id !== patientId) {
    throw new Error(PLAN_PATIENT_MISMATCH_ERROR)
  }

  // Desmarcar todos los demás planes
  const { error: resetErr } = await supabase
    .from('treatment_plans')
    .update({ is_primary: false })
    .eq('patient_id', patientId)
    .eq('tenant_id', tenantId)

  if (resetErr) {
    throw new Error('Error al desmarcar plan principal: ' + resetErr.message)
  }

  // Marcar el seleccionado como principal
  const { error } = await supabase
    .from('treatment_plans')
    .update({ is_primary: true, updated_at: new Date().toISOString() })
    .eq('id', planId)
    .eq('tenant_id', tenantId)

  if (error) {
    throw new Error('Error al establecer plan principal: ' + error.message)
  }

  if (slug) {
    revalidatePath(`/${slug}/odontology/treatments`)
  }

  return { success: true }
}

/**
 * Registrar o actualizar un pago en el plan de tratamiento y recalcular el saldo.
 */
export async function recordPlanPayment(
  planId: string,
  totalPaid: number,
  slug?: string
): Promise<{ balance: number; total_paid: number }> {
  const supabase = await createClient()
  let tenantIdHint: string | undefined

  if (!slug) {
    const { data: planData } = await supabase
      .from('treatment_plans')
      .select('tenant_id')
      .eq('id', planId)
      .maybeSingle()
    tenantIdHint = planData?.tenant_id
  }

  const { tenantId } = await getTenantMembership(supabase, slug, tenantIdHint)

  await assertPlanBelongsToTenant(supabase, planId, tenantId)

  const parsedPaid = Number(totalPaid)
  const validPaid = Number.isFinite(parsedPaid) ? Math.max(0, parsedPaid) : 0

  const { error } = await supabase
    .from('treatment_plans')
    .update({
      total_paid: validPaid,
      updated_at: new Date().toISOString(),
    })
    .eq('id', planId)
    .eq('tenant_id', tenantId)

  if (error) {
    throw new Error('Error al registrar pago: ' + error.message)
  }

  const financials = await syncPlanFinancials(supabase, planId, tenantId)

  if (slug) {
    revalidatePath(`/${slug}/odontology/treatments`)
  }

  return {
    balance: financials.balance,
    total_paid: financials.total_paid,
  }
}
