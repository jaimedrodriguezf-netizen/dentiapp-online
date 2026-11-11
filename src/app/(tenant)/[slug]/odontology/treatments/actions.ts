'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { SupabaseClient } from '@supabase/supabase-js'
import {
  TreatmentPlan,
  TreatmentPlanItem,
  TreatmentPlanStatus,
  TreatmentPlanItemStatus,
  calculatePlanFinancials,
  ProcedureCategory,
  DentalAreaType,
  ToothSurface,
} from '@/types/treatment'

// Helper para validar membresía del usuario actual en el tenant filtrando por slug o tenant_id explícito
async function getTenantMembership(supabase: SupabaseClient, slug?: string, tenantIdHint?: string) {
  const { data: userData } = await supabase.auth.getUser()
  const user = userData?.user
  if (!user) throw new Error('Usuario no autenticado')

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
  return { tenantId: membership.tenant_id, userId: user.id }
}

/**
 * Recalcula y actualiza los campos financieros de un plan de tratamiento en la base de datos.
 */
async function syncPlanFinancials(supabase: SupabaseClient, planId: string, tenantId: string) {
  // Obtener plan actual para conocer total_paid
  const { data: plan, error: planErr } = await supabase
    .from('treatment_plans')
    .select('total_paid')
    .eq('id', planId)
    .eq('tenant_id', tenantId)
    .single()

  if (planErr || !plan) {
    throw new Error('Error al obtener el plan para recalcular totales: ' + (planErr?.message || 'No encontrado'))
  }

  // Obtener todos los items del plan
  const { data: items, error: itemsErr } = await supabase
    .from('treatment_plan_items')
    .select('*')
    .eq('plan_id', planId)
    .eq('tenant_id', tenantId)

  if (itemsErr) {
    throw new Error('Error al obtener los ítems del plan: ' + itemsErr.message)
  }

  const financials = calculatePlanFinancials(
    (items || []) as unknown as TreatmentPlanItem[],
    Number(plan.total_paid || 0)
  )

  const { error: updateErr } = await supabase
    .from('treatment_plans')
    .update({
      subtotal: financials.subtotal,
      total_discount: financials.total_discount,
      total: financials.total,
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
    return {
      ...p,
      subtotal: Number(p.subtotal),
      total_discount: Number(p.total_discount),
      total: Number(p.total),
      total_completed: Number(p.total_completed),
      total_paid: Number(p.total_paid),
      balance: Number(p.balance),
      progress_percent: Number(p.progress_percent),
      items: planItems,
    }
  })
}

/**
 * Crear un nuevo plan de tratamiento (Presupuesto).
 */
export async function createTreatmentPlan(data: {
  slug?: string
  patientId: string
  name: string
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

  const { tenantId } = await getTenantMembership(supabase, data.slug, tenantIdHint)

  if (!data.patientId) throw new Error('El paciente es obligatorio')
  if (!data.name || data.name.trim() === '') throw new Error('El nombre del plan es obligatorio')

  // Si se marca como principal, desmarcar los demás planes del paciente
  if (data.isPrimary) {
    await supabase
      .from('treatment_plans')
      .update({ is_primary: false })
      .eq('patient_id', data.patientId)
      .eq('tenant_id', tenantId)
  }

  const newPlanPayload = {
    tenant_id: tenantId,
    patient_id: data.patientId,
    name: data.name.trim(),
    is_primary: !!data.isPrimary,
    specialty: data.specialty || null,
    doctor_id: data.doctorId || null,
    doctor_name: data.doctorName || null,
    status: 'draft',
    subtotal: 0,
    total_discount: 0,
    total: 0,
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
 * Agregar una prestación (ítem) a un plan de tratamiento existente.
 */
export async function addPlanItem(
  planId: string,
  itemData: {
    procedure_id: string
    procedure_name: string
    category: ProcedureCategory
    tooth_number?: number | null
    surfaces?: ToothSurface[] | null
    area_type: DentalAreaType
    area_value?: string | null
    price: number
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

  const { tenantId } = await getTenantMembership(supabase, slug, tenantIdHint)

  if (!planId) throw new Error('El ID del plan es obligatorio')
  if (!itemData.procedure_name) throw new Error('El nombre de la prestación es obligatorio')

  const basePrice = Math.max(0, Number(itemData.price || 0))
  let discountPercent = Math.max(0, Number(itemData.discount_percent || 0))
  let discountAmount = Math.max(0, Number(itemData.discount_amount || 0))

  if (itemData.discount_amount !== undefined && itemData.discount_amount !== null) {
    discountAmount = Math.min(basePrice, Math.max(0, Number(itemData.discount_amount)))
    discountPercent = basePrice > 0 ? Math.round((discountAmount / basePrice) * 100) : 0
  } else if (discountPercent > 0) {
    discountPercent = Math.min(100, discountPercent)
    discountAmount = Number(((basePrice * discountPercent) / 100).toFixed(2))
  }

  const finalPrice = Math.max(0, Number((basePrice - discountAmount).toFixed(2)))

  const payload = {
    plan_id: planId,
    tenant_id: tenantId,
    procedure_id: itemData.procedure_id,
    procedure_name: itemData.procedure_name,
    category: itemData.category,
    tooth_number: itemData.tooth_number || null,
    surfaces: itemData.surfaces || [],
    area_type: itemData.area_type || 'general',
    area_value: itemData.area_value || null,
    price: basePrice,
    discount_percent: discountPercent,
    discount_amount: discountAmount,
    final_price: finalPrice,
    doctor_id: itemData.doctor_id || null,
    doctor_name: itemData.doctor_name || null,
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

  // Recalcular totales consolidados del plan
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
 * Actualizar descuento de una prestación (por porcentaje o monto fijo en dólares/pesos).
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

  // Obtener el item actual para saber su precio base y plan_id
  const { data: item, error: itemErr } = await supabase
    .from('treatment_plan_items')
    .select('*')
    .eq('id', itemId)
    .eq('tenant_id', tenantId)
    .single()

  if (itemErr || !item) {
    throw new Error('Prestación no encontrada')
  }

  const basePrice = Number(item.price)
  let effectivePercent = 0
  let effectiveAmount = 0

  if (customDiscountAmount !== undefined && customDiscountAmount !== null) {
    effectiveAmount = Math.min(basePrice, Math.max(0, Number(customDiscountAmount)))
    effectivePercent = basePrice > 0 ? Math.round((effectiveAmount / basePrice) * 100) : 0
  } else {
    effectivePercent = Math.min(100, Math.max(0, Number(discountPercent || 0)))
    effectiveAmount = Number(((basePrice * effectivePercent) / 100).toFixed(2))
  }

  const finalPrice = Math.max(0, Number((basePrice - effectiveAmount).toFixed(2)))

  const { data: updatedItem, error: updateErr } = await supabase
    .from('treatment_plan_items')
    .update({
      discount_percent: effectivePercent,
      discount_amount: effectiveAmount,
      final_price: finalPrice,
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
 * Actualizar el estado de una prestación (ej. pending -> completed al realizar la sesión clínica).
 */
export async function updateItemStatus(
  itemId: string,
  status: TreatmentPlanItemStatus,
  metadata?: {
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

  const { tenantId, userId } = await getTenantMembership(supabase, slug, tenantIdHint)

  const { data: item, error: itemErr } = await supabase
    .from('treatment_plan_items')
    .select('*')
    .eq('id', itemId)
    .eq('tenant_id', tenantId)
    .single()

  if (itemErr || !item) {
    throw new Error('Prestación no encontrada')
  }

  const isCompleted = status === 'completed'
  const updatePayload: Record<string, unknown> = {
    status,
    updated_at: new Date().toISOString(),
  }

  if (isCompleted) {
    updatePayload.completed_at = new Date().toISOString()
    updatePayload.completed_by = metadata?.completedBy || userId
    if (metadata?.doctorId) updatePayload.doctor_id = metadata.doctorId
    if (metadata?.doctorName) updatePayload.doctor_name = metadata.doctorName
  } else {
    updatePayload.completed_at = null
    updatePayload.completed_by = null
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
    .select('plan_id')
    .eq('id', itemId)
    .eq('tenant_id', tenantId)
    .single()

  if (itemErr || !item) {
    throw new Error('Prestación no encontrada')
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

  // Desmarcar todos los demás planes
  await supabase
    .from('treatment_plans')
    .update({ is_primary: false })
    .eq('patient_id', patientId)
    .eq('tenant_id', tenantId)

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

  const validPaid = Math.max(0, Number(totalPaid || 0))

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
