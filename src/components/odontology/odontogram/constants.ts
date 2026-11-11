import {
  QuadrantNumber,
  ToothSurface,
  SextantId,
  ArchId,
  getInternalSurface,
} from '@/types/treatment'

// ==========================================
// 1. DENTICIÓN FDI (PERMANENTE Y TEMPORAL)
// ==========================================

export const PERMANENT_QUADRANTS: Record<1 | 2 | 3 | 4, number[]> = {
  1: [18, 17, 16, 15, 14, 13, 12, 11], // Superior derecho
  2: [21, 22, 23, 24, 25, 26, 27, 28], // Superior izquierdo
  3: [31, 32, 33, 34, 35, 36, 37, 38], // Inferior izquierdo
  4: [48, 47, 46, 45, 44, 43, 42, 41], // Inferior derecho
}

export const TEMPORARY_QUADRANTS: Record<5 | 6 | 7 | 8, number[]> = {
  5: [55, 54, 53, 52, 51], // Superior derecho temporal
  6: [61, 62, 63, 64, 65], // Superior izquierdo temporal
  7: [71, 72, 73, 74, 75], // Inferior izquierdo temporal
  8: [85, 84, 83, 82, 81], // Inferior derecho temporal
}

export const ALL_PERMANENT_TEETH: number[] = [
  ...PERMANENT_QUADRANTS[1],
  ...PERMANENT_QUADRANTS[2],
  ...PERMANENT_QUADRANTS[3],
  ...PERMANENT_QUADRANTS[4],
]

export const ALL_TEMPORARY_TEETH: number[] = [
  ...TEMPORARY_QUADRANTS[5],
  ...TEMPORARY_QUADRANTS[6],
  ...TEMPORARY_QUADRANTS[7],
  ...TEMPORARY_QUADRANTS[8],
]

export const ALL_FDI_TEETH: number[] = [...ALL_PERMANENT_TEETH, ...ALL_TEMPORARY_TEETH]

// ==========================================
// 2. MAPEO DE SEXTANTES Y ARCADAS
// ==========================================

export const SEXTANT_MAP: Record<SextantId, number[]> = {
  S1: [18, 17, 16, 15, 14, 55, 54], // Superior posterior derecho
  S2: [13, 12, 11, 21, 22, 23, 53, 52, 51, 61, 62, 63], // Superior anterior
  S3: [24, 25, 26, 27, 28, 64, 65], // Superior posterior izquierdo
  S4: [34, 35, 36, 37, 38, 74, 75], // Inferior posterior izquierdo
  S5: [43, 42, 41, 31, 32, 33, 83, 82, 81, 71, 72, 73], // Inferior anterior
  S6: [48, 47, 46, 45, 44, 85, 84], // Inferior posterior derecho
}

export const ARCH_MAP: Record<ArchId, number[]> = {
  AS: [
    ...PERMANENT_QUADRANTS[1],
    ...PERMANENT_QUADRANTS[2],
    ...TEMPORARY_QUADRANTS[5],
    ...TEMPORARY_QUADRANTS[6],
  ],
  AI: [
    ...PERMANENT_QUADRANTS[3],
    ...PERMANENT_QUADRANTS[4],
    ...TEMPORARY_QUADRANTS[7],
    ...TEMPORARY_QUADRANTS[8],
  ],
}

// ==========================================
// 3. IDENTIFICADORES Y METADATOS CLÍNICOS
// ==========================================

export const SEXTANT_LABELS: Record<SextantId, string> = {
  S1: 'Sextante 1 (Sup. Post. Derecho)',
  S2: 'Sextante 2 (Sup. Anterior)',
  S3: 'Sextante 3 (Sup. Post. Izquierdo)',
  S4: 'Sextante 4 (Inf. Post. Izquierdo)',
  S5: 'Sextante 5 (Inf. Anterior)',
  S6: 'Sextante 6 (Inf. Post. Derecho)',
}

export const ARCH_LABELS: Record<ArchId, string> = {
  AS: 'Arcada Superior (Maxilar)',
  AI: 'Arcada Inferior (Mandibular)',
}

// ==========================================
// 4. HELPERS DE TOPOLOGÍA DENTAL
// ==========================================

export function getQuadrant(toothNumber: number): QuadrantNumber {
  const quadrantDigit = Math.floor(toothNumber / 10)
  if (quadrantDigit >= 1 && quadrantDigit <= 8) {
    return quadrantDigit as QuadrantNumber
  }
  throw new Error(`Número de diente FDI inválido: ${toothNumber}`)
}

export function isUpperArch(toothNumber: number): boolean {
  const q = getQuadrant(toothNumber)
  return [1, 2, 5, 6].includes(q)
}

export function isTemporaryTooth(toothNumber: number): boolean {
  const q = getQuadrant(toothNumber)
  return [5, 6, 7, 8].includes(q)
}

export function isPatientRightSide(toothNumber: number): boolean {
  const q = getQuadrant(toothNumber)
  // Cuadrantes 1, 4, 5, 8 están en el lado derecho del paciente (izq. del observador)
  return [1, 4, 5, 8].includes(q)
}

export function getSextantForTooth(toothNumber: number): SextantId | null {
  for (const [sextantId, teeth] of Object.entries(SEXTANT_MAP) as [SextantId, number[]][]) {
    if (teeth.includes(toothNumber)) {
      return sextantId
    }
  }
  return null
}

export function getArchForTooth(toothNumber: number): ArchId {
  return isUpperArch(toothNumber) ? 'AS' : 'AI'
}

/**
 * Retorna la topología completa de caras para un diente dado según su cuadrante:
 * V, M, D, O, P (en superior) o L (en inferior),
 * y los cuellos cervicales: CV y CP (en superior) o CL (en inferior).
 */
export function getSurfacesForTooth(toothNumber: number): ToothSurface[] {
  const q = getQuadrant(toothNumber)
  const internal = getInternalSurface(q, false) // 'P' o 'L'
  const cervicalInternal = getInternalSurface(q, true) // 'CP' o 'CL'

  return ['V', 'M', 'D', 'O', internal, 'CV', cervicalInternal]
}
