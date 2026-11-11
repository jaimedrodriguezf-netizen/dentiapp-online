/**
 * Dentiapp Online - Clinical Evolution Domain Logic
 * Spec S4: Evolución clínica de prestaciones planificadas.
 */

import {
  ClinicalEvolution,
  TreatmentPlanItem,
  ToothState,
  ToothSurfaceState,
} from '@/types/treatment'

export interface EvolutionValidationResult {
  isValid: boolean
  errors: Record<string, string>
}

export interface CreateEvolutionParams {
  id?: string
  tenantId: string
  planId: string
  patientId: string
  itemIds: string[]
  date?: string
  doctorId: string
  doctorName: string
  notes: string
  complications?: string | null
  materials?: string | null
  signature?: string | null
}

/**
 * Valida los datos requeridos para registrar una evolución clínica.
 */
export function validateEvolutionInput(params: Partial<CreateEvolutionParams>): EvolutionValidationResult {
  const errors: Record<string, string> = {}

  if (!params.planId || params.planId.trim() === '') {
    errors.planId = 'El ID del plan de tratamiento es requerido.'
  }

  if (!params.patientId || params.patientId.trim() === '') {
    errors.patientId = 'El paciente es requerido.'
  }

  if (!params.itemIds || !Array.isArray(params.itemIds) || params.itemIds.length === 0) {
    errors.itemIds = 'Debe seleccionar al menos una prestación para evolucionar.'
  }

  if (!params.notes || params.notes.trim() === '') {
    errors.notes = 'La nota clínica o descripción del procedimiento es obligatoria.'
  }

  if (!params.doctorId || params.doctorId.trim() === '') {
    errors.doctorId = 'El identificador del odontólogo tratante es requerido.'
  }

  if (!params.doctorName || params.doctorName.trim() === '') {
    errors.doctorName = 'El nombre del odontólogo tratante es requerido.'
  }

  if (params.date) {
    const parsedDate = new Date(params.date)
    if (isNaN(parsedDate.getTime())) {
      errors.date = 'La fecha ingresada no tiene un formato válido.'
    }
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  }
}

/**
 * Crea una instancia tipada de ClinicalEvolution asegurando valores por defecto consistentes.
 */
export function createClinicalEvolutionObject(params: CreateEvolutionParams): ClinicalEvolution {
  const validation = validateEvolutionInput(params)
  if (!validation.isValid) {
    const firstError = Object.values(validation.errors)[0]
    throw new Error(`Validación de evolución fallida: ${firstError}`)
  }

  const currentDate = params.date || new Date().toISOString().split('T')[0]
  const id = params.id || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `evo_${Date.now()}`)

  return {
    id,
    tenant_id: params.tenantId,
    plan_id: params.planId,
    patient_id: params.patientId,
    item_ids: [...params.itemIds],
    date: currentDate,
    doctor_id: params.doctorId,
    doctor_name: params.doctorName.trim(),
    notes: params.notes.trim(),
    complications: params.complications?.trim() || null,
    materials: params.materials?.trim() || null,
    signature: params.signature?.trim() || null,
    created_at: new Date().toISOString(),
  }
}

/**
 * Valida de forma estricta que los ítems seleccionados para evolucionar existan en el plan,
 * pertenezcan al mismo y se encuentren en estado 'pending'.
 * Rechaza la operación si algún ítem ya fue completado, cancelado o no pertenece al plan.
 */
export function validateEvolutionBatchItems(
  items: TreatmentPlanItem[],
  targetItemIds: string[],
  planId?: string
): { isValid: boolean; error?: string } {
  if (!targetItemIds || targetItemIds.length === 0) {
    return { isValid: false, error: 'Debe seleccionar al menos una prestación para evolucionar.' }
  }

  const itemsMap = new Map<string, TreatmentPlanItem>()
  items.forEach((item) => itemsMap.set(item.id, item))

  for (const itemId of targetItemIds) {
    const item = itemsMap.get(itemId)
    if (!item) {
      return { isValid: false, error: `La prestación con id ${itemId} no fue encontrada en el plan.` }
    }

    if (planId && item.plan_id && item.plan_id !== planId) {
      return { isValid: false, error: `La prestación con id ${itemId} pertenece a otro plan de tratamiento.` }
    }

    if (item.status === 'completed') {
      return { isValid: false, error: `La prestación '${item.procedure_name}' ya fue completada previamente.` }
    }

    if (item.status === 'cancelled') {
      return { isValid: false, error: `La prestación '${item.procedure_name}' se encuentra cancelada.` }
    }
  }

  return { isValid: true }
}

/**
 * Actualiza el estado de los ítems de un plan marcando los evolucionados como 'completed'.
 */
export function applyEvolutionToItems(
  items: TreatmentPlanItem[],
  evolvedItemIds: string[],
  doctorIdentifier: string, // UUID o nombre del profesional
  completedDate?: string
): TreatmentPlanItem[] {
  const targetDate = completedDate || new Date().toISOString()
  const evolvedSet = new Set(evolvedItemIds)

  return items.map((item) => {
    if (evolvedSet.has(item.id)) {
      return {
        ...item,
        status: 'completed',
        completed_at: targetDate,
        completed_by: doctorIdentifier,
        updated_at: targetDate,
      }
    }
    return item
  })
}

/**
 * Actualiza la topología del Odontograma tras la evolución clínica,
 * marcando las piezas y caras trabajadas como 'completed' (color azul hsl(212, 70%, 50%)).
 */
export function updateToothStatesFromEvolvedItems(
  currentTeeth: ToothState[],
  evolvedItems: TreatmentPlanItem[]
): ToothState[] {
  const evolvedCompletedItems = evolvedItems.filter((i) => i.status === 'completed')
  if (evolvedCompletedItems.length === 0) return currentTeeth

  const teethMap = new Map<number, ToothState>()
  currentTeeth.forEach((t) => teethMap.set(t.tooth_number, { ...t, surfaces: [...t.surfaces] }))

  for (const item of evolvedCompletedItems) {
    if (!item.tooth_number) continue

    const tooth = teethMap.get(item.tooth_number)
    if (!tooth) continue

    // Si tiene caras anatómicas específicas
    if (item.surfaces && item.surfaces.length > 0) {
      const surfaceSet = new Set(item.surfaces)
      const updatedSurfaces: ToothSurfaceState[] = tooth.surfaces.map((s) => {
        if (surfaceSet.has(s.surface)) {
          return {
            ...s,
            state: 'completed',
            procedure_id: item.procedure_id,
            procedure_name: item.procedure_name,
          }
        }
        return s
      })

      // Agregar caras que no existían previamente
      for (const surface of item.surfaces) {
        if (!updatedSurfaces.some((s) => s.surface === surface)) {
          updatedSurfaces.push({
            surface,
            state: 'completed',
            procedure_id: item.procedure_id,
            procedure_name: item.procedure_name,
          })
        }
      }

      tooth.surfaces = updatedSurfaces
    } else {
      // Procedimiento a nivel de pieza completa (ej. extracción, corona, endodoncia)
      tooth.general_state = 'completed'
      tooth.surfaces = tooth.surfaces.map((s) => ({
        ...s,
        state: 'completed',
        procedure_id: item.procedure_id,
        procedure_name: item.procedure_name,
      }))
    }
  }

  return Array.from(teethMap.values())
}
