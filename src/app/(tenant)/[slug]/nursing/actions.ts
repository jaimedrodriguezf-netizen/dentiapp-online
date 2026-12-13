import { revalidatePath } from 'next/cache'
import {
  permissionDeniedMessage,
  requirePermission,
  type PermissionContext,
  type PermissionKey,
} from '@/lib/auth/requirePermission'

interface VitalSignsData {
  heart_rate: string | null
  blood_pressure: string | null
  temperature: string | null
  oxygen_saturation: string | null
  respiratory_rate: string | null
  weight: string | null
  height: string | null
}

export interface StomatognathicExamData {
  lips: string | null
  cheeks: string | null
  maxilla: string | null
  mandible: string | null
  tongue: string | null
  palate: string | null
  floor_of_mouth: string | null
  salivary_glands: string | null
  tmj: string | null
  lymph_nodes: string | null
}

type SupabaseServerClient = PermissionContext['supabase']

interface TenantAccess {
  supabase: SupabaseServerClient
  tenantId: string
  userId: string
}

type TenantAccessResult = ({ ok: true } & TenantAccess) | { ok: false; status: 401 | 403 }

/**
 * S11: toda función de enfermería exige sesión, resuelve el tenant por slug en
 * el servidor y confirma que el usuario pertenece a ese tenant. Nunca se toma
 * el tenant del paciente ni del payload del cliente.
 *
 * S14: además exige el permiso del rol del llamador (matriz `role_permissions`)
 * antes de leer o escribir. La resolución de sesión, membresía y matriz vive en
 * `requirePermission`; acá solo se aplana al shape que usan estas actions.
 */
async function requireTenantAccess(
  slug: string,
  permissionKey: PermissionKey
): Promise<TenantAccessResult> {
  const access = await requirePermission(slug, permissionKey)
  if (!access.ok) return { ok: false, status: access.status }

  const { supabase, tenantId, userId } = access.ctx
  return { ok: true, supabase, tenantId, userId }
}

/** Historia clínica del paciente, siempre acotada al tenant de la sesión. */
async function findDentalRecordId(access: TenantAccess, patientId: string): Promise<string | null> {
  const { data: record } = await access.supabase
    .from('dental_records')
    .select('id')
    .eq('patient_id', patientId)
    .eq('tenant_id', access.tenantId)
    .single()

  return (record?.id as string | undefined) ?? null
}

/** Acepta la nota como texto o como FormData de la Server Action del formulario. */
function readNoteText(note: string | FormData): string {
  if (typeof note === 'string') return note.trim()
  const value = note.get('content') ?? note.get('note')
  return typeof value === 'string' ? value.trim() : ''
}

export async function getPatients(slug: string) {
  const access = await requireTenantAccess(slug, 'view_nursing')
  if (!access.ok) return []

  const { data } = await access.supabase
    .from('patients')
    .select('*')
    .eq('tenant_id', access.tenantId)
    .order('last_name', { ascending: true })
  return data || []
}

export async function getPatient(slug: string, patientId: string) {
  const access = await requireTenantAccess(slug, 'view_nursing')
  if (!access.ok) return null

  const { data } = await access.supabase
    .from('patients')
    .select('*')
    .eq('id', patientId)
    .eq('tenant_id', access.tenantId)
    .single()
  return data
}

export async function getVitalSigns(slug: string, patientId: string) {
  const access = await requireTenantAccess(slug, 'view_nursing')
  if (!access.ok) return []

  const recordId = await findDentalRecordId(access, patientId)
  if (!recordId) return []

  const { data } = await access.supabase
    .from('vital_signs')
    .select('*')
    .eq('dental_record_id', recordId)
    .eq('tenant_id', access.tenantId)
    .order('created_at', { ascending: false })
  return data || []
}

export async function saveVitalSigns(
  slug: string,
  patientId: string,
  data: VitalSignsData
) {
  const access = await requireTenantAccess(slug, 'record_vital_signs')
  if (!access.ok) return { error: permissionDeniedMessage(access.status) }

  const recordId = await findDentalRecordId(access, patientId)
  if (!recordId) return { error: 'No se encontró historia clínica' }

  // Mapeo explícito: el payload del cliente no puede elegir el registro destino
  // ni inyectar columnas que no sean las de VitalSignsData.
  const { error } = await access.supabase
    .from('vital_signs')
    .insert({
      dental_record_id: recordId,
      heart_rate: data.heart_rate ?? null,
      blood_pressure: data.blood_pressure ?? null,
      temperature: data.temperature ?? null,
      oxygen_saturation: data.oxygen_saturation ?? null,
      respiratory_rate: data.respiratory_rate ?? null,
      weight: data.weight ?? null,
      height: data.height ?? null,
    })

  if (error) return { error: error.message }

  revalidatePath(`/${slug}/nursing/vital-signs/${patientId}`)
  return { success: true }
}

export async function getStomatognathicExam(slug: string, patientId: string) {
  const access = await requireTenantAccess(slug, 'view_nursing')
  if (!access.ok) return null

  const recordId = await findDentalRecordId(access, patientId)
  if (!recordId) return null

  const { data } = await access.supabase
    .from('stomatognathic_exam')
    .select('*')
    .eq('dental_record_id', recordId)
    .eq('tenant_id', access.tenantId)
    .maybeSingle()
  return data
}

export async function saveStomatognathicExam(
  slug: string,
  patientId: string,
  data: StomatognathicExamData
) {
  // El examen estomatognático no tiene permiso propio en la matriz: se exige el
  // permiso de acceso al módulo de enfermería (view_nursing) en lugar de
  // inventar una clave nueva.
  const access = await requireTenantAccess(slug, 'view_nursing')
  if (!access.ok) return { error: permissionDeniedMessage(access.status) }

  const recordId = await findDentalRecordId(access, patientId)
  if (!recordId) return { error: 'No se encontró historia clínica' }

  // Mapeo explícito: nunca spread del payload sobre el registro destino.
  const { error } = await access.supabase
    .from('stomatognathic_exam')
    .upsert({
      dental_record_id: recordId,
      lips: data.lips ?? null,
      cheeks: data.cheeks ?? null,
      maxilla: data.maxilla ?? null,
      mandible: data.mandible ?? null,
      tongue: data.tongue ?? null,
      palate: data.palate ?? null,
      floor_of_mouth: data.floor_of_mouth ?? null,
      salivary_glands: data.salivary_glands ?? null,
      tmj: data.tmj ?? null,
      lymph_nodes: data.lymph_nodes ?? null,
      updated_at: new Date().toISOString()
    }, {
      onConflict: 'dental_record_id'
    })

  if (error) return { error: error.message }

  revalidatePath(`/${slug}/nursing/stomatognathic-exam/${patientId}`)
  return { success: true }
}

export async function getNursingNotes(slug: string, patientId: string) {
  const access = await requireTenantAccess(slug, 'nursing_notes')
  if (!access.ok) return []

  const { data } = await access.supabase
    .from('nursing_notes')
    .select('*')
    .eq('tenant_id', access.tenantId)
    .eq('patient_id', patientId)
    .order('created_at', { ascending: false })
  return data || []
}

export async function saveNursingNote(
  slug: string,
  patientId: string,
  note: string | FormData
) {
  const access = await requireTenantAccess(slug, 'nursing_notes')
  if (!access.ok) return { error: permissionDeniedMessage(access.status) }

  const content = readNoteText(note)
  if (!content) return { error: 'La nota no puede estar vacía' }

  const { error } = await access.supabase
    .from('nursing_notes')
    .insert({
      tenant_id: access.tenantId,
      patient_id: patientId,
      content,
      created_by: access.userId,
    })

  if (error) return { error: error.message }

  revalidatePath(`/${slug}/nursing/notes/${patientId}`)
  return { success: true }
}
