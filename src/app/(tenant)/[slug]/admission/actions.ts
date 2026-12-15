'use server'

import { redirect } from 'next/navigation'
import { actionSuccess, actionError } from '@/lib/actions/result'
import { permissionDeniedMessage, requirePermission } from '@/lib/auth/requirePermission'
import { validatePatientInput, validateAppointmentInput } from '@/lib/validation/patient'
import {
  APPOINTMENT_STATUSES,
  appointmentStatusSchema,
  canTransition,
  updateAppointmentStatusInput,
} from '@/lib/commands/appointments'
import type { ActionResult } from '@/types/action'

/**
 * S14: cada action de admisión exige el permiso de su operación antes de leer o
 * escribir. El `tenant_id` sale siempre de `requirePermission` (servidor), no
 * de un parámetro del cliente.
 */

export async function getPatients(slug: string) {
  const access = await requirePermission(slug, 'view_patients')
  if (!access.ok) return []

  const { supabase, tenantId } = access.ctx
  const { data: patients } = await supabase
    .from('patients')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })

  return patients ?? []
}

export async function createPatient(slug: string, formData: FormData) {
  const access = await requirePermission(slug, 'create_patient')
  if (!access.ok) return { error: permissionDeniedMessage(access.status) }

  const rawInput = Object.fromEntries(formData.entries())
  const validation = validatePatientInput(rawInput)
  if (!validation.success) {
    return { error: validation.error }
  }

  const { supabase, tenantId } = access.ctx
  const { error } = await supabase.from('patients').insert({
    tenant_id: tenantId,
    ...validation.data,
  })

  if (error) return { error: error.message }

  redirect(`/${slug}/admission/patients`)
}

export async function getPatient(slug: string, patientId: string) {
  const access = await requirePermission(slug, 'view_patients')
  if (!access.ok) return null

  const { supabase, tenantId } = access.ctx
  const { data: patient } = await supabase
    .from('patients')
    .select('*')
    .eq('id', patientId)
    .eq('tenant_id', tenantId)
    .single()

  return patient
}

export async function updatePatient(slug: string, patientId: string, formData: FormData) {
  const access = await requirePermission(slug, 'edit_patient')
  if (!access.ok) return { error: permissionDeniedMessage(access.status) }

  const rawInput = Object.fromEntries(formData.entries())
  const validation = validatePatientInput(rawInput)
  if (!validation.success) {
    return { error: validation.error }
  }

  const { supabase, tenantId } = access.ctx
  const { error } = await supabase
    .from('patients')
    .update(validation.data)
    .eq('id', patientId)
    .eq('tenant_id', tenantId)

  if (error) return { error: error.message }

  redirect(`/${slug}/admission/patients/${patientId}`)
}

export async function getAppointments(slug: string, date?: string) {
  const access = await requirePermission(slug, 'view_appointments')
  if (!access.ok) return []

  const { supabase, tenantId } = access.ctx
  let query = supabase
    .from('appointments')
    .select('*, patients(first_name, last_name, phone)')
    .eq('tenant_id', tenantId)
    .order('date', { ascending: true })
    .order('time', { ascending: true })

  if (date) {
    query = query.eq('date', date)
  }

  const { data: appointments } = await query
  return appointments ?? []
}

export async function createAppointment(slug: string, formData: FormData) {
  const access = await requirePermission(slug, 'create_appointment')
  if (!access.ok) return { error: permissionDeniedMessage(access.status) }

  const rawInput = Object.fromEntries(formData.entries())
  const validation = validateAppointmentInput(rawInput)
  if (!validation.success) {
    return { error: validation.error }
  }

  const { supabase, tenantId } = access.ctx
  const { error } = await supabase.from('appointments').insert({
    tenant_id: tenantId,
    ...validation.data,
  })

  if (error) return { error: error.message }

  redirect(`/${slug}/admission/appointments`)
}

export async function updateAppointmentStatus(slug: string, appointmentId: string, status: string): Promise<ActionResult> {
  const access = await requirePermission(slug, 'manage_appointment_status')
  if (!access.ok) {
    return actionError(
      permissionDeniedMessage(access.status),
      access.status === 401 ? 'UNAUTHENTICATED' : 'FORBIDDEN',
    )
  }

  const parsed = updateAppointmentStatusInput.safeParse({ appointmentId, status })
  if (!parsed.success) {
    return actionError(
      `Estado de turno inválido: "${status}". Permitidos: ${APPOINTMENT_STATUSES.join(', ')}`,
      'INVALID_STATUS',
    )
  }

  const { supabase, tenantId } = access.ctx

  // Se lee el estado actual antes de escribir: sin esto cualquier salto llegaba
  // a la base y recién ahí fallaba por enum inválido, sin mensaje útil.
  const { data: current, error: readError } = await supabase
    .from('appointments')
    .select('status')
    .eq('id', parsed.data.appointmentId)
    .eq('tenant_id', tenantId)
    .maybeSingle()

  if (readError) return actionError(readError.message, 'DB_ERROR')
  if (!current) return actionError('Turno no encontrado', 'NOT_FOUND')

  const from = appointmentStatusSchema.safeParse(current.status)
  if (!from.success) {
    return actionError(`Estado actual desconocido: ${current.status}`, 'INVALID_STATUS')
  }

  if (!canTransition(from.data, parsed.data.status)) {
    return actionError(
      `Transición no permitida: ${from.data} -> ${parsed.data.status}`,
      'INVALID_TRANSITION',
    )
  }

  const { error } = await supabase
    .from('appointments')
    .update({ status: parsed.data.status })
    .eq('id', parsed.data.appointmentId)
    .eq('tenant_id', tenantId)

  if (error) return actionError(error.message, 'DB_ERROR')

  return actionSuccess(undefined, 'Estado de turno actualizado')
}
