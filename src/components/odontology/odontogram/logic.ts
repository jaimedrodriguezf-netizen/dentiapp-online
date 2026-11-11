import {
  ToothSurface,
  TreatmentPlanItem,
  ToothVisualState,
  DENTAL_COLORS,
  SextantId,
  ArchId,
} from '@/types/treatment'
import {
  getSurfacesForTooth,
  getSextantForTooth,
  getArchForTooth,
  SEXTANT_MAP,
  ARCH_MAP,
} from './constants'
import { SelectedAreaPayload, ToothResolvedStates } from './types'

/**
 * Determina si un diente específico está incluido en el área actualmente seleccionada.
 */
export function isToothInSelectedArea(
  toothNumber: number,
  selectedArea?: SelectedAreaPayload | null
): boolean {
  if (!selectedArea) return false

  switch (selectedArea.areaType) {
    case 'tooth':
    case 'surface':
      return selectedArea.toothNumber === toothNumber

    case 'sextant': {
      if (!selectedArea.areaValue) return false
      const sextantTeeth = SEXTANT_MAP[selectedArea.areaValue as SextantId]
      return Array.isArray(sextantTeeth) && sextantTeeth.includes(toothNumber)
    }

    case 'arch': {
      if (!selectedArea.areaValue) return false
      const archTeeth = ARCH_MAP[selectedArea.areaValue as ArchId]
      return Array.isArray(archTeeth) && archTeeth.includes(toothNumber)
    }

    case 'general':
      return true

    default:
      return false
  }
}

/**
 * Determina si una cara anatómica específica está seleccionada.
 */
export function isSurfaceSelected(
  toothNumber: number,
  surface: ToothSurface,
  selectedArea?: SelectedAreaPayload | null
): boolean {
  if (!selectedArea) return false

  if (selectedArea.areaType === 'surface') {
    if (selectedArea.toothNumber !== toothNumber) return false
    if (selectedArea.surface === surface) return true
    if (selectedArea.surfaces && selectedArea.surfaces.includes(surface)) return true
    return false
  }

  // Si está seleccionado el diente completo, sextante o arcada, toda la superficie está en el contexto
  return isToothInSelectedArea(toothNumber, selectedArea)
}

/**
 * Resuelve el color y estado de cada una de las caras de una pieza dental
 * a partir de los ítems del plan de tratamiento provistos.
 */
export function resolveToothStates(
  toothNumber: number,
  items: TreatmentPlanItem[] = []
): ToothResolvedStates {
  const surfaces = getSurfacesForTooth(toothNumber)
  const sextant = getSextantForTooth(toothNumber)
  const arch = getArchForTooth(toothNumber)

  // Filtrar ítems relevantes para este diente
  const relevantItems = items.filter((item) => {
    if (item.status === 'cancelled') return false

    if (item.area_type === 'surface' || item.area_type === 'tooth') {
      return item.tooth_number === toothNumber
    }

    if (item.area_type === 'sextant' && item.area_value) {
      return item.area_value === sextant
    }

    if (item.area_type === 'arch' && item.area_value) {
      return item.area_value === arch
    }

    if (item.area_type === 'general') {
      return true
    }

    return false
  })

  let hasPending = false
  let hasCompleted = false
  let hasLesion = false

  const surfaceColors: Record<ToothSurface, string> = {
    V: DENTAL_COLORS.neutral,
    M: DENTAL_COLORS.neutral,
    D: DENTAL_COLORS.neutral,
    O: DENTAL_COLORS.neutral,
    P: DENTAL_COLORS.neutral,
    L: DENTAL_COLORS.neutral,
    CV: DENTAL_COLORS.neutral,
    CP: DENTAL_COLORS.neutral,
    CL: DENTAL_COLORS.neutral,
  }

  // Evaluar cada cara
  for (const s of surfaces) {
    // 1. Buscar si hay ítems específicos para esta cara
    const surfaceSpecificItems = relevantItems.filter(
      (it) =>
        it.area_type === 'surface' &&
        Array.isArray(it.surfaces) &&
        it.surfaces.includes(s)
    )

    // 2. Si no hay específicos, buscar ítems que aplican al diente completo o área superior
    const broaderItems = relevantItems.filter(
      (it) => it.area_type === 'tooth' || it.area_type === 'sextant' || it.area_type === 'arch'
    )

    const candidateItems = surfaceSpecificItems.length > 0 ? surfaceSpecificItems : broaderItems

    if (candidateItems.length > 0) {
      // Priorizar: si alguno es pending -> pending (rojo), si sólo completed -> completed (azul)
      const pendingItem = candidateItems.find((it) => it.status === 'pending')
      const completedItem = candidateItems.find((it) => it.status === 'completed')

      if (pendingItem) {
        surfaceColors[s] = DENTAL_COLORS.pending // 'hsl(353, 98%, 41%)'
        hasPending = true
      } else if (completedItem) {
        surfaceColors[s] = DENTAL_COLORS.completed // 'hsl(212, 70%, 50%)'
        hasCompleted = true
      }
    }
  }

  // Chequear generalState
  let generalState: ToothVisualState | undefined = undefined
  if (hasPending) {
    generalState = 'pending'
  } else if (hasCompleted) {
    generalState = 'completed'
  }

  return {
    generalState,
    surfaceColors,
    hasPending,
    hasCompleted,
    hasLesion,
    itemsCount: relevantItems.length,
  }
}
