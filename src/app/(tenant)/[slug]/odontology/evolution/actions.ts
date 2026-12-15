'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { ClinicalEvolution } from '@/types/treatment'
import { validateEvolutionInput } from '@/components/odontology/evolution/evolutionLogic'

export interface DoctorInput {
  id?: string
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

export interface PlanFinancialsResult {
  total_completed: number
  progress_percent: number
  status: string
}

export type EvolveTreatmentItemsResult =
  | {
      success: true
      evolution: ClinicalEvolution
      updatedItemIds: string[]
      planFinancials?: PlanFinancialsResult
    }
  | { success: false; error: string }

/**
 * Server Action: Marca los ítems de un plan como 'completed' con completed_at y completed_by (UUID),
 * inserta la evolución clínica y recalcula los totales financieros del plan de forma ATÓMICA
 * mediante el procedimiento almacenado en PostgreSQL 'evolve_treatment_items_atomic'.
 *
 * Rechaza ítems que no pertenezcan al plan, no pertenezcan al tenant o ya estén completados/cancelados,
 * garantizando cero estados huérfanos o inconsistencias por fallos parciales.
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
        doctor: arg4 || { name: 'Dr. Tratante' },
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
    } = options

    // Inicializar cliente Supabase
    const supabase = await createClient()

    // 1. Resolver usuario autenticado en el servidor para obtener su UUID inmutable
    const { data: authData, error: authError } = await supabase.auth.getUser()
    const user = authData?.user

    if (authError || !user) {
      return { success: false, error: 'Usuario no autenticado. Debe iniciar sesión para registrar evoluciones.' }
    }

    const authenticatedDoctorId = user.id

    // 2. Control estricto anti-suplantación: el doctorId provisto debe coincidir con el usuario autenticado
    const suppliedDoctorIds = [
      typeof doctor === 'object' && doctor !== null ? doctor.id : undefined,
      options.doctorId,
    ]
    if (suppliedDoctorIds.some(id => id && id !== authenticatedDoctorId)) {
      return { success: false, error: 'El identificador del odontólogo debe coincidir con el usuario autenticado.' }
    }

    // 3. Resolver nombre del profesional
    let resolvedDoctorName = ''
    if (typeof doctor === 'object' && doctor !== null && doctor.name) {
      resolvedDoctorName = doctor.name.trim()
    } else if (typeof doctor === 'string' && doctor.trim() !== '') {
      resolvedDoctorName = doctor.trim()
    } else if (options.doctorName && options.doctorName.trim() !== '') {
      resolvedDoctorName = options.doctorName.trim()
    } else {
      resolvedDoctorName = (user.user_metadata?.full_name as string) || 'Dr. Tratante'
    }

    // 4. Validaciones básicas de entrada
    const validation = validateEvolutionInput({
      planId,
      patientId: 'server-resolved', // El RPC resuelve patient_id directamente desde treatment_plans
      itemIds,
      notes,
      doctorId: authenticatedDoctorId,
      doctorName: resolvedDoctorName,
      date,
    })

    if (!validation.isValid) {
      const errorMsg = Object.values(validation.errors).join(', ')
      return { success: false, error: errorMsg }
    }

    // 5. Invocar procedimiento almacenado atómico en PostgreSQL
    const { data: rpcData, error: rpcError } = await supabase.rpc('evolve_treatment_items_atomic', {
      p_plan_id: planId,
      p_item_ids: itemIds,
      p_notes: notes.trim(),
      p_doctor_id: authenticatedDoctorId,
      p_doctor_name: resolvedDoctorName,
      p_date: date || null,
      p_complications: complications?.trim() || null,
      p_materials: materials?.trim() || null,
      p_signature: signature?.trim() || null,
    })

    if (rpcError) {
      console.error('Error en RPC evolve_treatment_items_atomic:', rpcError.message)
      return { success: false, error: rpcError.message }
    }

    if (!rpcData || !rpcData.success) {
      return { success: false, error: 'La transacción de evolución no pudo completarse.' }
    }

    // 6. Revalidar rutas en caché de Next.js si se proporciona el slug
    if (slug) {
      revalidatePath(`/${slug}/odontology`)
      revalidatePath(`/${slug}/odontology/treatments`)
    }

    return {
      success: true,
      evolution: rpcData.evolution as ClinicalEvolution,
      updatedItemIds: rpcData.updated_item_ids as string[],
      planFinancials: rpcData.plan_financials as PlanFinancialsResult,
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
  planId: string
): Promise<{ success: boolean; data: ClinicalEvolution[]; error?: string }> {
  try {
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
