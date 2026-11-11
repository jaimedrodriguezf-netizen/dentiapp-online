'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { SupabaseClient } from '@supabase/supabase-js'
import { ClinicalEvolution } from '@/types/treatment'
import { createClinicalEvolutionObject, validateEvolutionInput } from '@/components/odontology/evolution/evolutionLogic'

export interface DoctorInput {
  id: string
  name: string
}

export interface EvolveTreatmentItemsOptions {
  planId: string
  itemIds: string[]
  notes: string
  doctor: DoctorInput | string
  doctorId?: string
  doctorName?: string
  patientId?: string
  date?: string
  complications?: string | null
  materials?: string | null
  signature?: string | null
  slug?: string
  tenantId?: string
}

export type EvolveTreatmentItemsResult =
  | { success: true; evolution: ClinicalEvolution; updatedItemIds: string[] }
  | { success: false; error: string }

// Obtiene o valida el tenant_id actual del usuario
async function resolveTenantId(supabase: SupabaseClient, providedTenantId?: string): Promise<string> {
  if (providedTenantId) return providedTenantId

  const { data: userData } = await supabase.auth.getUser()
  const user = userData?.user

  if (user) {
    const { data: membership } = await supabase
      .from('tenant_members')
      .select('tenant_id')
      .eq('user_id', user.id)
      .single()

    if (membership?.tenant_id) {
      return membership.tenant_id
    }
  }

  throw new Error('No se pudo determinar el tenant activo para la operación clínica.')
}

/**
 * Server Action: Marca los ítems de un plan de tratamiento como 'completed' con completed_at
 * y registra la evolución clínica en la base de datos.
 *
 * Admite tanto llamada por objeto como por argumentos posicionales:
 * evolveTreatmentItems({ planId, itemIds, notes, doctor, ... })
 * evolveTreatmentItems(planId, itemIds, notes, doctor, options)
 */
export async function evolveTreatmentItems(
  arg1: string | EvolveTreatmentItemsOptions,
  arg2?: string[],
  arg3?: string,
  arg4?: DoctorInput | string,
  arg5?: Partial<EvolveTreatmentItemsOptions>
): Promise<EvolveTreatmentItemsResult> {
  try {
    let options: EvolveTreatmentItemsOptions

    if (typeof arg1 === 'object' && arg1 !== null) {
      options = arg1
    } else {
      options = {
        planId: arg1,
        itemIds: arg2 || [],
        notes: arg3 || '',
        doctor: arg4 || { id: '', name: '' },
        ...arg5,
      }
    }

    const {
      planId,
      itemIds,
      notes,
      doctor,
      date,
      complications,
      materials,
      signature,
      slug,
      tenantId: explicitTenantId,
    } = options

    let doctorId = options.doctorId || ''
    let doctorName = options.doctorName || ''

    if (typeof doctor === 'object' && doctor !== null) {
      doctorId = doctor.id || doctorId
      doctorName = doctor.name || doctorName
    } else if (typeof doctor === 'string') {
      doctorName = doctor
    }

    let patientId = options.patientId || ''

    // Inicializar cliente Supabase
    const supabase = await createClient()

    // Validar y resolver doctorId como UUID válido requerido por Postgres
    const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    if (!doctorId || !UUID_REGEX.test(doctorId)) {
      const { data: authData } = await supabase.auth.getUser()
      if (authData?.user?.id && UUID_REGEX.test(authData.user.id)) {
        doctorId = authData.user.id
      }
    }

    // Si patientId o tenantId no vinieron, intentar resolverlos del plan
    let tenantId = explicitTenantId
    if (!tenantId || !patientId) {
      try {
        const { data: planData } = await supabase
          .from('treatment_plans')
          .select('id, tenant_id, patient_id')
          .eq('id', planId)
          .single()

        if (planData) {
          if (!tenantId && planData.tenant_id) tenantId = planData.tenant_id
          if (!patientId && planData.patient_id) patientId = planData.patient_id
        }
      } catch {
        // En caso de que la tabla aún no esté disponible o plan mock
      }
    }

    if (!tenantId) {
      tenantId = await resolveTenantId(supabase, explicitTenantId)
    }

    if (!patientId) {
      // Fallback seguro si no se pudo resolver desde el plan
      patientId = 'patient_unspecified'
    }

    // Validar parámetros
    const validation = validateEvolutionInput({
      planId,
      patientId,
      itemIds,
      notes,
      doctorId,
      doctorName,
      date,
    })

    if (!validation.isValid) {
      const errorMsg = Object.values(validation.errors).join(', ')
      return { success: false, error: errorMsg }
    }

    const currentDate = date || new Date().toISOString().split('T')[0]
    const completedAt = new Date().toISOString()

    // 1. Marcar los ítems como 'completed' con completed_at y completed_by
    const { error: itemsUpdateError } = await supabase
      .from('treatment_plan_items')
      .update({
        status: 'completed',
        completed_at: completedAt,
        completed_by: doctorName,
        updated_at: completedAt,
      })
      .in('id', itemIds)
      .eq('plan_id', planId)

    if (itemsUpdateError) {
      console.error('Error al actualizar items del plan:', itemsUpdateError)
      return {
        success: false,
        error: `Error al marcar items como completados: ${itemsUpdateError.message}`,
      }
    }

    // 2. Construir e insertar el registro de evolución clínica
    const evolutionObj = createClinicalEvolutionObject({
      tenantId,
      planId,
      patientId,
      itemIds,
      date: currentDate,
      doctorId,
      doctorName,
      notes,
      complications,
      materials,
      signature,
    })

    const { data: insertedEvolution, error: evolutionInsertError } = await supabase
      .from('clinical_evolutions')
      .insert({
        id: evolutionObj.id,
        tenant_id: evolutionObj.tenant_id,
        plan_id: evolutionObj.plan_id,
        patient_id: evolutionObj.patient_id,
        item_ids: evolutionObj.item_ids,
        date: evolutionObj.date,
        doctor_id: evolutionObj.doctor_id,
        doctor_name: evolutionObj.doctor_name,
        notes: evolutionObj.notes,
        complications: evolutionObj.complications,
        materials: evolutionObj.materials,
        signature: evolutionObj.signature,
      })
      .select()
      .single()

    if (evolutionInsertError) {
      console.error('Error al insertar evolución clínica:', evolutionInsertError)
      return { success: false, error: `Error en base de datos: ${evolutionInsertError.message}` }
    }

    // 3. Revalidar cache en Next.js si se especificó el slug de la clínica
    if (slug) {
      revalidatePath(`/${slug}/odontology`)
      revalidatePath(`/${slug}/odontology/treatment-plans`)
    }

    return {
      success: true,
      evolution: insertedEvolution || evolutionObj,
      updatedItemIds: itemIds,
    }
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Error inesperado al evolucionar prestaciones'
    console.error('evolveTreatmentItems error:', errorMsg)
    return { success: false, error: errorMsg }
  }
}

/**
 * Obtiene el historial de evoluciones clínicas de un plan de tratamiento específico.
 */
export async function getPlanEvolutions(
  planId: string,
  slug?: string
): Promise<{ success: boolean; data: ClinicalEvolution[]; error?: string }> {
  try {
    if (slug) {
      revalidatePath(`/${slug}/odontology`)
    }
    const supabase = await createClient()

    const { data, error } = await supabase
      .from('clinical_evolutions')
      .select('*')
      .eq('plan_id', planId)
      .order('date', { ascending: false })
      .order('created_at', { ascending: false })

    if (error) {
      return { success: false, data: [], error: error.message }
    }

    return { success: true, data: data as ClinicalEvolution[] }
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Error al obtener evoluciones'
    return { success: false, data: [], error: errorMsg }
  }
}
