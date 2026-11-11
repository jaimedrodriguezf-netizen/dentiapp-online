import {
  DentalProcedure,
  ProcedureCategory,
  ToothSurface,
  SextantId,
  ArchId,
} from '@/types/treatment'

export interface ProcedureFilterOptions {
  search?: string
  category?: ProcedureCategory | 'all'
  activeOnly?: boolean
  requiresTooth?: boolean
  requiresSurfaces?: boolean
  appliesToSextant?: boolean
  appliesToArch?: boolean
}

export interface ProcedureSelectionContext {
  toothNumber?: number | null
  surfaces?: ToothSurface[] | null
  sextant?: SextantId | null
  arch?: ArchId | null
}

export interface ProcedureValidationResult {
  isValid: boolean
  errors: string[]
}

/**
 * Identificadores UUID determinísticos y reales para las 16 prestaciones clínicas base del seed.
 * Permite a los módulos de Planes de Tratamiento y Presupuestos vincular ítems de forma consistente.
 */
export const SEED_PROCEDURE_IDS = {
  RES_01: 'd0000000-0000-4000-8000-000000000001',
  RES_02: 'd0000000-0000-4000-8000-000000000002',
  RES_03: 'd0000000-0000-4000-8000-000000000003',
  ENDO_01: 'd0000000-0000-4000-8000-000000000004',
  ENDO_02: 'd0000000-0000-4000-8000-000000000005',
  ENDO_03: 'd0000000-0000-4000-8000-000000000006',
  PREV_01: 'd0000000-0000-4000-8000-000000000007',
  PREV_02: 'd0000000-0000-4000-8000-000000000008',
  PREV_03: 'd0000000-0000-4000-8000-000000000009',
  CIR_01: 'd0000000-0000-4000-8000-000000000010',
  CIR_02: 'd0000000-0000-4000-8000-000000000011',
  PROT_01: 'd0000000-0000-4000-8000-000000000012',
  PROT_02: 'd0000000-0000-4000-8000-000000000013',
  PERIO_01: 'd0000000-0000-4000-8000-000000000014',
  DIAG_01: 'd0000000-0000-4000-8000-000000000015',
  ORTO_01: 'd0000000-0000-4000-8000-000000000016',
} as const

export type SeedProcedureKey = keyof typeof SEED_PROCEDURE_IDS

/**
 * Determina si una prestación es una plantilla global del sistema
 */
export function isGlobalProcedure(procedure: { tenant_id?: string | null }): boolean {
  return procedure.tenant_id === null || procedure.tenant_id === undefined
}

/**
 * Verifica si el usuario/tenant tiene permisos para mutar la prestación (no se pueden alterar plantillas globales)
 */
export function canMutateProcedure(procedure: { tenant_id?: string | null }): boolean {
  return !isGlobalProcedure(procedure)
}

export const PROCEDURE_CATEGORIES: { id: ProcedureCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'Todas' },
  { id: 'operatoria', label: 'Operatoria' },
  { id: 'endodoncia', label: 'Endodoncia' },
  { id: 'periodoncia', label: 'Periodoncia' },
  { id: 'cirugia', label: 'Cirugía' },
  { id: 'protesis', label: 'Prótesis' },
  { id: 'prevencion', label: 'Prevención' },
  { id: 'ortodoncia', label: 'Ortodoncia' },
  { id: 'odontopediatria', label: 'Odontopediatría' },
  { id: 'diagnostico', label: 'Diagnóstico' },
]

export function getCategoryLabel(category: ProcedureCategory | string): string {
  switch (category) {
    case 'operatoria':
      return 'Operatoria'
    case 'endodoncia':
      return 'Endodoncia'
    case 'periodoncia':
      return 'Periodoncia'
    case 'cirugia':
      return 'Cirugía'
    case 'protesis':
      return 'Prótesis'
    case 'ortodoncia':
      return 'Ortodoncia'
    case 'odontopediatria':
      return 'Odontopediatría'
    case 'prevencion':
      return 'Prevención'
    case 'diagnostico':
      return 'Diagnóstico'
    default:
      return category
  }
}

export function getCategoryBadgeClasses(category: ProcedureCategory | string): string {
  switch (category) {
    case 'operatoria':
      return 'bg-blue-50 text-blue-700 border-blue-200'
    case 'endodoncia':
      return 'bg-purple-50 text-purple-700 border-purple-200'
    case 'periodoncia':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200'
    case 'cirugia':
      return 'bg-rose-50 text-rose-700 border-rose-200'
    case 'protesis':
      return 'bg-amber-50 text-amber-700 border-amber-200'
    case 'ortodoncia':
      return 'bg-indigo-50 text-indigo-700 border-indigo-200'
    case 'odontopediatria':
      return 'bg-teal-50 text-teal-700 border-teal-200'
    case 'prevencion':
      return 'bg-green-50 text-green-700 border-green-200'
    case 'diagnostico':
      return 'bg-sky-50 text-sky-700 border-sky-200'
    default:
      return 'bg-gray-50 text-gray-700 border-gray-200'
  }
}

export function formatPrice(amount: number): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0
  return `$${safeAmount.toFixed(2)}`
}

/**
 * Filtra prestaciones en memoria según criterios de búsqueda y reglas clínicas
 */
export function filterProcedures(
  procedures: DentalProcedure[],
  options: ProcedureFilterOptions = {}
): DentalProcedure[] {
  const {
    search = '',
    category = 'all',
    activeOnly = true,
    requiresTooth,
    requiresSurfaces,
    appliesToSextant,
    appliesToArch,
  } = options

  const cleanSearch = search.trim().toLowerCase()

  return procedures.filter((proc) => {
    if (activeOnly && !proc.is_active) {
      return false
    }

    if (category !== 'all' && proc.category !== category) {
      return false
    }

    if (requiresTooth !== undefined && proc.requires_tooth !== requiresTooth) {
      return false
    }

    if (requiresSurfaces !== undefined && proc.requires_surfaces !== requiresSurfaces) {
      return false
    }

    if (appliesToSextant !== undefined && proc.applies_to_sextant !== appliesToSextant) {
      return false
    }

    if (appliesToArch !== undefined && proc.applies_to_arch !== appliesToArch) {
      return false
    }

    if (cleanSearch) {
      const matchCode = proc.code.toLowerCase().includes(cleanSearch)
      const matchName = proc.name.toLowerCase().includes(cleanSearch)
      const matchDesc = proc.description ? proc.description.toLowerCase().includes(cleanSearch) : false
      const matchCat = proc.category.toLowerCase().includes(cleanSearch)

      if (!matchCode && !matchName && !matchDesc && !matchCat) {
        return false
      }
    }

    return true
  })
}

/**
 * Valida que la selección anatómica cumpla con los requisitos clínicos de la prestación
 */
export function validateProcedureRules(
  procedure: DentalProcedure,
  context: ProcedureSelectionContext = {}
): ProcedureValidationResult {
  const errors: string[] = []

  if (procedure.requires_tooth && !context.toothNumber) {
    errors.push('La prestación requiere seleccionar una pieza dental (FDI).')
  }

  if (procedure.requires_surfaces && (!context.surfaces || context.surfaces.length === 0)) {
    errors.push('La prestación requiere seleccionar al menos una cara anatómica (V, M, D, O, P o L).')
  }

  if (procedure.applies_to_sextant && !context.sextant) {
    errors.push('La prestación requiere indicar el sextante correspondiente (S1 a S6).')
  }

  if (procedure.applies_to_arch && !context.arch) {
    errors.push('La prestación requiere indicar la arcada anatómica (Superior o Inferior).')
  }

  return {
    isValid: errors.length === 0,
    errors,
  }
}
