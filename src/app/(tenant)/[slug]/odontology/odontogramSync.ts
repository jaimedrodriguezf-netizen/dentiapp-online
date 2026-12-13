/**
 * Escritura por diferencia del odontograma (S6) y guard de registro cerrado (S8).
 *
 * Regla de negocio: el odontograma de un registro clinico no se destruye en
 * cada guardado. Solo se insertan las piezas nuevas, se actualizan las que
 * cambiaron (status o superficies) y se borran las que desaparecieron del
 * payload. Las piezas sin cambios no reciben ninguna escritura.
 *
 * La actualizacion y el borrado se hacen por `id` de la fila existente, no por
 * upsert sobre (dental_record_id, tooth_number). Asi la sincronizacion no
 * depende de que exista el indice unico: si la migracion 017 no pudo crearlo
 * porque habia duplicados, esta estrategia sigue preservando las filas que no
 * cambiaron. Cuando hay filas duplicadas para una misma pieza se actualiza la
 * primera y las demas se dejan intactas (nunca se borran datos clinicos).
 */

export const LOCKED_DENTAL_RECORD_ERROR =
  'La evaluación inicial está cerrada; registrá los cambios en una evolución'

export interface StoredToothRow {
  id: string
  tooth_number: number
  status: string | null
  surfaces?: Record<string, string> | null
}

export interface DesiredTooth {
  tooth_number: number
  status: string
  surfaces?: Record<string, string> | null
}

export interface ToothUpdate {
  id: string
  tooth_number: number
  status: string
  surfaces: Record<string, string> | null
}

export interface ToothWritePlan {
  toInsert: DesiredTooth[]
  toUpdate: ToothUpdate[]
  toDelete: string[]
  duplicateRows: number
}

/** Mensaje de bloqueo si el registro esta cerrado; null si se puede escribir. */
export function getDentalRecordLockError(status: string | null | undefined): string | null {
  return status === 'signed_locked' ? LOCKED_DENTAL_RECORD_ERROR : null
}

/** Normaliza superficies para comparar: {} y null son equivalentes, claves ordenadas. */
export function normalizeSurfaces(
  surfaces: Record<string, string> | null | undefined
): Record<string, string> | null {
  if (!surfaces || typeof surfaces !== 'object') return null

  const keys = Object.keys(surfaces).sort()
  if (keys.length === 0) return null

  const normalized: Record<string, string> = {}
  for (const key of keys) {
    normalized[key] = surfaces[key]
  }
  return normalized
}

function sameSurfaces(
  a: Record<string, string> | null | undefined,
  b: Record<string, string> | null | undefined
): boolean {
  return JSON.stringify(normalizeSurfaces(a)) === JSON.stringify(normalizeSurfaces(b))
}

/**
 * Calcula que escrituras hacen falta para pasar de `existing` a `desired`.
 * `desired` se deduplica por pieza (gana la ultima aparicion), igual que hacia
 * el insert anterior, para no chocar con la unicidad del odontograma.
 */
export function planOdontogramWrites(
  existing: StoredToothRow[],
  desired: DesiredTooth[]
): ToothWritePlan {
  const desiredByNumber = new Map<number, DesiredTooth>()
  for (const tooth of desired) {
    const toothNumber = Number(tooth.tooth_number)
    desiredByNumber.set(toothNumber, {
      tooth_number: toothNumber,
      status: tooth.status,
      surfaces: normalizeSurfaces(tooth.surfaces),
    })
  }

  const existingByNumber = new Map<number, StoredToothRow[]>()
  for (const row of existing) {
    const toothNumber = Number(row.tooth_number)
    const rows = existingByNumber.get(toothNumber)
    if (rows) {
      rows.push(row)
    } else {
      existingByNumber.set(toothNumber, [row])
    }
  }

  const toInsert: DesiredTooth[] = []
  const toUpdate: ToothUpdate[] = []
  const toDelete: string[] = []
  let duplicateRows = 0

  for (const [toothNumber, rows] of existingByNumber) {
    duplicateRows += rows.length - 1

    const desiredTooth = desiredByNumber.get(toothNumber)
    if (!desiredTooth) {
      // La pieza desaparecio del payload: se borran todas sus filas.
      for (const row of rows) {
        toDelete.push(row.id)
      }
      continue
    }

    // Filas duplicadas: se actualiza la primera y el resto queda intacto.
    const canonical = rows[0]
    if (canonical.status !== desiredTooth.status || !sameSurfaces(canonical.surfaces, desiredTooth.surfaces)) {
      toUpdate.push({
        id: canonical.id,
        tooth_number: toothNumber,
        status: desiredTooth.status,
        surfaces: normalizeSurfaces(desiredTooth.surfaces),
      })
    }
  }

  for (const [toothNumber, tooth] of desiredByNumber) {
    if (!existingByNumber.has(toothNumber)) {
      toInsert.push(tooth)
    }
  }

  return { toInsert, toUpdate, toDelete, duplicateRows }
}
