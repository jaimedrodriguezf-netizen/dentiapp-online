'use server'

import { revalidatePath } from 'next/cache'
import {
  permissionDeniedMessage,
  requirePermission,
  requirePermissionForCurrentTenant,
} from '@/lib/auth/requirePermission'
import { PeriodontogramData, PeriodontogramRecord } from '@/types/periodontogram'

// Guardar o actualizar un periodontograma
export async function savePeriodontogram(
  slug: string,
  patientId: string,
  dentalRecordId: string | null,
  examinationDate: string,
  notes: string | null,
  data: PeriodontogramData,
  periodontogramId?: string
) {
  // S14: escribir el periodontograma es escritura clínica del Formulario 033,
  // el único permiso de escritura del módulo de odontología.
  const access = await requirePermission(slug, 'create_form033')
  if (!access.ok) throw new Error(permissionDeniedMessage(access.status))

  const { supabase, tenantId } = access.ctx

  // Validaciones clínicas básicas en el servidor
  if (!patientId) throw new Error('El paciente es obligatorio')
  if (!examinationDate) throw new Error('La fecha de examen es obligatoria')

  // Validar rangos numéricos de los puntos periodontales para prevenir corrupción
  Object.values(data.teeth).forEach((tooth) => {
    if (tooth.isMissing) return
    const pointGroups = [tooth.vestibular, tooth.lingual]
    pointGroups.forEach((group) => {
      const points = [group.distal, group.middle, group.mesial]
      points.forEach((pt) => {
        if (pt.margin !== null && (pt.margin < -10 || pt.margin > 10)) {
          throw new Error('El margen gingival debe estar entre -10 y 10 mm')
        }
        if (pt.depth !== null && (pt.depth < 0 || pt.depth > 15)) {
          throw new Error('La profundidad de sondaje debe estar entre 0 y 15 mm')
        }
      })
    })
  })

  const payload = {
    tenant_id: tenantId,
    patient_id: patientId,
    dental_record_id: dentalRecordId || null,
    examination_date: examinationDate,
    notes: notes || '',
    data: data as unknown as Record<string, unknown>,
    updated_at: new Date().toISOString()
  }

  let query
  if (periodontogramId) {
    query = supabase
      .from('periodontograms')
      .update(payload)
      .eq('id', periodontogramId)
      .eq('tenant_id', tenantId)
  } else {
    query = supabase
      .from('periodontograms')
      .insert({
        ...payload,
        created_at: new Date().toISOString()
      })
  }

  const { data: record, error } = await query.select().single()

  if (error) {
    console.error('Error saving periodontogram:', error)
    throw new Error(`Error al guardar el periodontograma: ${error.message}`)
  }

  revalidatePath(`/${slug}/odontology/periodontogram`)
  return record as unknown as PeriodontogramRecord
}

// Obtener periodontogramas de un paciente
export async function getPeriodontogramsByPatient(patientId: string) {
  // S14: lectura del odontograma; la firma no recibe slug, así que el tenant
  // se resuelve con el header que inyecta el proxy.
  const access = await requirePermissionForCurrentTenant('view_odontogram')
  if (!access.ok) return []

  const { supabase, tenantId } = access.ctx

  const { data, error } = await supabase
    .from('periodontograms')
    .select('*')
    .eq('patient_id', patientId)
    .eq('tenant_id', tenantId)
    .order('examination_date', { ascending: false })

  if (error) {
    console.error('Error fetching periodontograms:', error)
    return []
  }

  return (data || []) as unknown as PeriodontogramRecord[]
}

// Eliminar un periodontograma
export async function deletePeriodontogram(slug: string, id: string) {
  // S14: borrar el periodontograma es una escritura clínica del Formulario 033.
  const access = await requirePermission(slug, 'create_form033')
  if (!access.ok) throw new Error(permissionDeniedMessage(access.status))

  const { supabase, tenantId } = access.ctx

  const { error } = await supabase
    .from('periodontograms')
    .delete()
    .eq('id', id)
    .eq('tenant_id', tenantId)

  if (error) {
    console.error('Error deleting periodontogram:', error)
    throw new Error(`Error al eliminar el periodontograma: ${error.message}`)
  }

  revalidatePath(`/${slug}/odontology/periodontogram`)
  return true
}
