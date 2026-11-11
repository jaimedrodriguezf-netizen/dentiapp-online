'use client'

import React, { useState, useEffect } from 'react'
import {
  X,
  Plus,
  Sparkles,
  Layers,
  Smile,
  CircleDot,
  AlertCircle,
} from 'lucide-react'
import {
  DentalAreaType,
  ToothSurface,
  ProcedureCategory,
  getInternalSurface,
} from '@/types/treatment'
import {
  validateItemPricing,
  validateProcedureClinicalRules,
  DentalCatalogItem,
  CATEGORY_LABELS,
  formatCurrency,
} from './treatmentPlanHelpers'

// Procedimientos estándar del catálogo maestro (Migración 014) con sus UUIDs fijos y determinísticos
const DEFAULT_CATALOG_PROCEDURES: DentalCatalogItem[] = [
  {
    id: 'd0000000-0000-4000-8000-000000000001',
    code: 'RES-01',
    name: 'Obturación Resina Simple (1 cara)',
    category: 'operatoria',
    base_price: 35.0,
    requires_tooth: true,
    requires_surfaces: true,
    applies_to_sextant: false,
    applies_to_arch: false,
    is_active: true,
  },
  {
    id: 'd0000000-0000-4000-8000-000000000002',
    code: 'RES-02',
    name: 'Obturación Resina Compuesta (2 caras)',
    category: 'operatoria',
    base_price: 45.0,
    requires_tooth: true,
    requires_surfaces: true,
    applies_to_sextant: false,
    applies_to_arch: false,
    is_active: true,
  },
  {
    id: 'd0000000-0000-4000-8000-000000000003',
    code: 'RES-03',
    name: 'Obturación Resina Compleja (3 o más caras)',
    category: 'operatoria',
    base_price: 60.0,
    requires_tooth: true,
    requires_surfaces: true,
    applies_to_sextant: false,
    applies_to_arch: false,
    is_active: true,
  },
  {
    id: 'd0000000-0000-4000-8000-000000000004',
    code: 'ENDO-01',
    name: 'Endodoncia Unirradicular',
    category: 'endodoncia',
    base_price: 120.0,
    requires_tooth: true,
    requires_surfaces: false,
    applies_to_sextant: false,
    applies_to_arch: false,
    is_active: true,
  },
  {
    id: 'd0000000-0000-4000-8000-000000000006',
    code: 'ENDO-03',
    name: 'Endodoncia Multirradicular',
    category: 'endodoncia',
    base_price: 190.0,
    requires_tooth: true,
    requires_surfaces: false,
    applies_to_sextant: false,
    applies_to_arch: false,
    is_active: true,
  },
  {
    id: 'd0000000-0000-4000-8000-000000000007',
    code: 'PREV-01',
    name: 'Profilaxis Dental y Destartraje Ultrasonido',
    category: 'prevencion',
    base_price: 30.0,
    requires_tooth: false,
    requires_surfaces: false,
    applies_to_sextant: false,
    applies_to_arch: true,
    is_active: true,
  },
  {
    id: 'd0000000-0000-4000-8000-000000000008',
    code: 'PREV-02',
    name: 'Aplicación Tópica de Flúor Barniz',
    category: 'prevencion',
    base_price: 25.0,
    requires_tooth: false,
    requires_surfaces: false,
    applies_to_sextant: false,
    applies_to_arch: true,
    is_active: true,
  },
  {
    id: 'd0000000-0000-4000-8000-000000000010',
    code: 'CIR-01',
    name: 'Exodoncia Simple',
    category: 'cirugia',
    base_price: 40.0,
    requires_tooth: true,
    requires_surfaces: false,
    applies_to_sextant: false,
    applies_to_arch: false,
    is_active: true,
  },
  {
    id: 'd0000000-0000-4000-8000-000000000011',
    code: 'CIR-02',
    name: 'Exodoncia Quirúrgica / Tercer Molar',
    category: 'cirugia',
    base_price: 110.0,
    requires_tooth: true,
    requires_surfaces: false,
    applies_to_sextant: false,
    applies_to_arch: false,
    is_active: true,
  },
  {
    id: 'd0000000-0000-4000-8000-000000000012',
    code: 'PROT-01',
    name: 'Corona Zirconio Monolítico',
    category: 'protesis',
    base_price: 280.0,
    requires_tooth: true,
    requires_surfaces: false,
    applies_to_sextant: false,
    applies_to_arch: false,
    is_active: true,
  },
  {
    id: 'd0000000-0000-4000-8000-000000000014',
    code: 'PERIO-01',
    name: 'Raspado y Alisado Radicular por Sextante',
    category: 'periodoncia',
    base_price: 45.0,
    requires_tooth: false,
    requires_surfaces: false,
    applies_to_sextant: true,
    applies_to_arch: false,
    is_active: true,
  },
  {
    id: 'd0000000-0000-4000-8000-000000000015',
    code: 'DIAG-01',
    name: 'Evaluación y Diagnóstico Odontológico Integral',
    category: 'diagnostico',
    base_price: 20.0,
    requires_tooth: false,
    requires_surfaces: false,
    applies_to_sextant: false,
    applies_to_arch: false,
    is_active: true,
  },
]

interface AddTreatmentItemModalProps {
  isOpen: boolean
  onClose: () => void
  catalogProcedures?: DentalCatalogItem[]
  onAddItem: (itemData: {
    procedure_id: string
    procedure_name: string
    category: ProcedureCategory
    tooth_number?: number | null
    surfaces?: ToothSurface[] | null
    area_type: DentalAreaType
    area_value?: string | null
    price: number
    discount_percent?: number
    discount_amount?: number
    notes?: string | null
  }) => Promise<void> | void
}

export default function AddTreatmentItemModal({
  isOpen,
  onClose,
  catalogProcedures = DEFAULT_CATALOG_PROCEDURES,
  onAddItem,
}: AddTreatmentItemModalProps) {
  const [selectedProcedureId, setSelectedProcedureId] = useState<string>(
    catalogProcedures[0]?.id || 'd0000000-0000-4000-8000-000000000001'
  )
  const [areaType, setAreaType] = useState<DentalAreaType>('surface')
  const [selectedTooth, setSelectedTooth] = useState<number>(16)
  const [selectedSurfaces, setSelectedSurfaces] = useState<ToothSurface[]>(['O'])
  const [selectedSextant, setSelectedSextant] = useState<string>('S1')
  const [selectedArch, setSelectedArch] = useState<string>('AS')

  const [price, setPrice] = useState<number>(35.0)
  const [discountPercent, setDiscountPercent] = useState<number>(0)
  const [notes, setNotes] = useState<string>('')
  const [validationError, setValidationError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const activeProcedure = catalogProcedures.find((p) => p.id === selectedProcedureId) || catalogProcedures[0]

  useEffect(() => {
    if (activeProcedure) {
      setPrice(activeProcedure.base_price)
      if (activeProcedure.requires_surfaces) {
        setAreaType('surface')
      } else if (activeProcedure.requires_tooth) {
        setAreaType('tooth')
      } else if (activeProcedure.applies_to_sextant) {
        setAreaType('sextant')
      } else if (activeProcedure.applies_to_arch) {
        setAreaType('arch')
      } else {
        setAreaType('general')
      }
    }
  }, [activeProcedure?.id])

  if (!isOpen) return null

  const quadrant = Math.floor(selectedTooth / 10)
  const internalSurface = getInternalSurface(quadrant)

  const toggleSurface = (surf: ToothSurface) => {
    if (selectedSurfaces.includes(surf)) {
      setSelectedSurfaces(selectedSurfaces.filter((s) => s !== surf))
    } else {
      setSelectedSurfaces([...selectedSurfaces, surf])
    }
  }

  const pricingValidation = validateItemPricing(price, discountPercent)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setValidationError(null)

    if (!activeProcedure) return

    let areaValue: string | null = null
    let toothNum: number | null = null
    let surfacesToSave: ToothSurface[] | null = null

    if (areaType === 'tooth' || areaType === 'surface') {
      toothNum = selectedTooth
      surfacesToSave = areaType === 'surface' ? selectedSurfaces : null
    } else if (areaType === 'sextant') {
      areaValue = selectedSextant
    } else if (areaType === 'arch') {
      areaValue = selectedArch
    }

    // Validación de reglas clínicas antes de enviar
    const rulesCheck = validateProcedureClinicalRules({
      requires_tooth: activeProcedure.requires_tooth,
      requires_surfaces: activeProcedure.requires_surfaces,
      applies_to_sextant: activeProcedure.applies_to_sextant,
      applies_to_arch: activeProcedure.applies_to_arch,
      area_type: areaType,
      tooth_number: toothNum,
      surfaces: surfacesToSave,
      area_value: areaValue,
    })

    if (!rulesCheck.valid) {
      setValidationError(rulesCheck.error || 'Configuración anatómica inválida')
      return
    }

    if (!pricingValidation.valid) {
      setValidationError(pricingValidation.error || 'Valores de arancel/descuento inválidos')
      return
    }

    setIsSubmitting(true)
    try {
      await onAddItem({
        procedure_id: activeProcedure.id,
        procedure_name: activeProcedure.name,
        category: activeProcedure.category,
        tooth_number: toothNum,
        surfaces: surfacesToSave,
        area_type: areaType,
        area_value: areaValue,
        price: pricingValidation.price,
        discount_percent: pricingValidation.discount_percent,
        discount_amount: pricingValidation.discount_amount,
        notes: notes.trim() || null,
      })

      onClose()
    } catch (err: unknown) {
      setValidationError(err instanceof Error ? err.message : 'Error al agregar prestación')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/40 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white rounded-3xl border border-gray-100 shadow-2xl w-full max-w-xl overflow-hidden animate-in zoom-in-95">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-gray-100 bg-gray-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center font-black">
              <Plus className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-black text-gray-900 tracking-tight">
                Agregar Prestación al Presupuesto
              </h3>
              <p className="text-xs text-gray-500">Catálogo oficial con validación clínica</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-gray-400 hover:text-gray-700 hover:bg-gray-200/50 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {validationError && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}

          {/* 1. Selección de Prestación desde el Catálogo */}
          <div>
            <label className="block text-xs font-black uppercase tracking-wider text-gray-700 mb-1">
              Prestación Odontológica (Catálogo Maestro)
            </label>
            <select
              value={selectedProcedureId}
              onChange={(e) => setSelectedProcedureId(e.target.value)}
              className="w-full px-3 py-2 text-xs font-bold border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 bg-white"
            >
              {catalogProcedures.map((p) => (
                <option key={p.id} value={p.id}>
                  [{p.code}] {p.name} — {formatCurrency(p.base_price)} ({CATEGORY_LABELS[p.category] || p.category})
                </option>
              ))}
            </select>
          </div>

          {/* 2. Alcance Anatómico */}
          <div>
            <label className="block text-xs font-black uppercase tracking-wider text-gray-700 mb-2">
              Alcance Anatómico Clínico
            </label>
            <div className="grid grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => setAreaType('surface')}
                className={`py-2 px-3 rounded-xl text-xs font-bold border transition flex flex-col items-center gap-1 ${
                  areaType === 'surface'
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                }`}
              >
                <CircleDot className="w-4 h-4" />
                Pieza y Caras
              </button>
              <button
                type="button"
                onClick={() => setAreaType('tooth')}
                className={`py-2 px-3 rounded-xl text-xs font-bold border transition flex flex-col items-center gap-1 ${
                  areaType === 'tooth'
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                }`}
              >
                <Smile className="w-4 h-4" />
                Pieza Completa
              </button>
              <button
                type="button"
                onClick={() => setAreaType('sextant')}
                className={`py-2 px-3 rounded-xl text-xs font-bold border transition flex flex-col items-center gap-1 ${
                  areaType === 'sextant'
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                }`}
              >
                <Layers className="w-4 h-4" />
                Sextante
              </button>
              <button
                type="button"
                onClick={() => setAreaType('arch')}
                className={`py-2 px-3 rounded-xl text-xs font-bold border transition flex flex-col items-center gap-1 ${
                  areaType === 'arch'
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                }`}
              >
                <Sparkles className="w-4 h-4" />
                Arcada / General
              </button>
            </div>
          </div>

          {/* 3. Selección Anatómica Detallada */}
          {(areaType === 'surface' || areaType === 'tooth') && (
            <div className="bg-blue-50/40 p-4 rounded-2xl border border-blue-100 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-black text-blue-900">Número de Pieza Dental (FDI)</label>
                <select
                  value={selectedTooth}
                  onChange={(e) => setSelectedTooth(parseInt(e.target.value, 10))}
                  className="px-3 py-1 text-xs font-bold bg-white border border-blue-200 rounded-xl focus:ring-2 focus:ring-blue-500"
                >
                  <optgroup label="Permanentes - Maxilar Superior">
                    {[18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28].map((t) => (
                      <option key={t} value={t}>
                        Pieza {t}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Permanentes - Mandíbula Inferior">
                    {[48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38].map((t) => (
                      <option key={t} value={t}>
                        Pieza {t}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Temporales (Niños)">
                    {[55, 54, 53, 52, 51, 61, 62, 63, 64, 65, 85, 84, 83, 82, 81, 71, 72, 73, 74, 75].map((t) => (
                      <option key={t} value={t}>
                        Pieza {t} (Temp)
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>

              {areaType === 'surface' && (
                <div>
                  <div className="text-[11px] font-bold text-blue-800 mb-1.5">
                    Caras Anatómicas (Cara interna: {internalSurface === 'P' ? 'Palatina (P)' : 'Lingual (L)'})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(['V', 'M', 'D', 'O', internalSurface, 'CV'] as ToothSurface[]).map((surf) => {
                      const isSelected = selectedSurfaces.includes(surf)
                      const labels: Record<string, string> = {
                        V: 'Vestibular (V)',
                        M: 'Mesial (M)',
                        D: 'Distal (D)',
                        O: 'Oclusal / Incisal (O)',
                        P: 'Palatina (P)',
                        L: 'Lingual (L)',
                        CV: 'Cervical (CV)',
                      }
                      return (
                        <button
                          key={surf}
                          type="button"
                          onClick={() => toggleSurface(surf)}
                          className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition ${
                            isSelected
                              ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                              : 'bg-white text-gray-700 border-gray-200 hover:border-blue-400'
                          }`}
                        >
                          {labels[surf] || surf}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {areaType === 'sextant' && (
            <div className="bg-gray-50 p-3 rounded-2xl border border-gray-100">
              <label className="text-xs font-bold text-gray-700 block mb-2">Seleccionar Sextante Clínico</label>
              <div className="grid grid-cols-3 gap-2 text-xs">
                {[
                  { id: 'S1', label: 'S1 (Sup. Der.)' },
                  { id: 'S2', label: 'S2 (Sup. Ant.)' },
                  { id: 'S3', label: 'S3 (Sup. Izq.)' },
                  { id: 'S6', label: 'S6 (Inf. Der.)' },
                  { id: 'S5', label: 'S5 (Inf. Ant.)' },
                  { id: 'S4', label: 'S4 (Inf. Izq.)' },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSelectedSextant(s.id)}
                    className={`p-2 rounded-xl border text-center font-bold ${
                      selectedSextant === s.id
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-gray-700 border-gray-200'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {areaType === 'arch' && (
            <div className="bg-gray-50 p-3 rounded-2xl border border-gray-100">
              <label className="text-xs font-bold text-gray-700 block mb-2">Seleccionar Arcada</label>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setSelectedArch('AS')}
                  className={`p-2.5 rounded-xl border text-center font-bold ${
                    selectedArch === 'AS'
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-gray-700 border-gray-200'
                  }`}
                >
                  Arcada Superior (AS)
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedArch('AI')}
                  className={`p-2.5 rounded-xl border text-center font-bold ${
                    selectedArch === 'AI'
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-gray-700 border-gray-200'
                  }`}
                >
                  Arcada Inferior (AI)
                </button>
              </div>
            </div>
          )}

          {/* 4. Arancel Base (Autoritativo del Catálogo) y Descuento */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-black uppercase tracking-wider text-gray-700 mb-1">
                Arancel Base ($) <span className="text-[10px] text-gray-400 font-normal">(Catálogo)</span>
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                readOnly
                value={price}
                className="w-full px-3 py-2 text-xs font-black border border-gray-200 rounded-xl bg-gray-100 text-gray-700 cursor-not-allowed"
                title="El arancel base se define autoritativamente desde el catálogo maestro"
              />
            </div>

            <div>
              <label className="block text-xs font-black uppercase tracking-wider text-gray-700 mb-1">
                Descuento (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                value={discountPercent}
                onChange={(e) => setDiscountPercent(parseFloat(e.target.value) || 0)}
                className="w-full px-3 py-2 text-xs font-black border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Preview Financiero */}
          <div className="p-3 bg-gray-50 rounded-xl border border-gray-100 flex items-center justify-between text-xs">
            <span className="text-gray-500">
              Arancel: <span className="font-bold text-gray-700">{formatCurrency(pricingValidation.price)}</span>
              {pricingValidation.discount_amount > 0 && (
                <span className="text-amber-600 ml-2 font-medium">
                  (-{formatCurrency(pricingValidation.discount_amount)})
                </span>
              )}
            </span>
            <span className="font-black text-gray-900 text-sm">
              Total: {formatCurrency(pricingValidation.final_price)}
            </span>
          </div>

          {/* Notas */}
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Notas Clínicas (Opcional)</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Resina nanohíbrida 3M shade A2, aislamiento absoluto..."
              className="w-full px-3 py-2 text-xs border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Botones */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-bold text-gray-600 hover:bg-gray-100 rounded-xl transition"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 text-xs font-black bg-blue-600 hover:bg-blue-700 text-white rounded-xl shadow-md shadow-blue-100 transition"
            >
              {isSubmitting ? 'Guardando...' : 'Agregar Prestación'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
