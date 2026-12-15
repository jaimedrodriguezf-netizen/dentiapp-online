import {
  DentalAreaType,
  ToothSurface,
  TreatmentPlanItem,
  ToothVisualState,
  SextantId,
  ArchId,
} from '@/types/treatment'

export interface SelectedAreaPayload {
  areaType: DentalAreaType
  toothNumber?: number
  surface?: ToothSurface
  surfaces?: ToothSurface[]
  areaValue?: string | null // 'S1'..'S6', 'AS', 'AI', '16', etc.
  label?: string
}

export type DentitionMode = 'all' | 'permanent' | 'temporary'

export interface TreatmentToothSVGProps {
  toothNumber: number
  items?: TreatmentPlanItem[]
  selectedArea?: SelectedAreaPayload | null
  onSelectArea?: (payload: SelectedAreaPayload) => void
  readOnly?: boolean
  size?: number
  className?: string
}

export interface SextantArchSelectorProps {
  selectedArea?: SelectedAreaPayload | null
  onSelectArea?: (payload: SelectedAreaPayload) => void
  activeDentition: DentitionMode
  onDentitionChange: (mode: DentitionMode) => void
  readOnly?: boolean
  className?: string
}

export interface InteractiveTreatmentOdontogramProps {
  items?: TreatmentPlanItem[]
  selectedArea?: SelectedAreaPayload | null
  onSelectArea?: (payload: SelectedAreaPayload) => void
  dentitionMode?: DentitionMode
  readOnly?: boolean
  className?: string
}

export interface ToothResolvedStates {
  generalState?: ToothVisualState
  surfaceColors: Record<ToothSurface, string>
  hasPending: boolean
  hasCompleted: boolean
  hasLesion: boolean
  itemsCount: number
}
