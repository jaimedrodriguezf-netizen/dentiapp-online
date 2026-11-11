'use client'

import React, { useState } from 'react'
import {
  X,
  Plus,
  Sparkles,
  Layers,
  Smile,
  CircleDot,
} from 'lucide-react'
import {
  DentalAreaType,
  ToothSurface,
  ProcedureCategory,
  TreatmentPlanItem,
  getInternalSurface,
} from '@/types/treatment'
import {
  computeItemPricing,
  CATEGORY_LABELS,
  formatCurrency,
} from './treatmentPlanHelpers'

// Catálogo base de procedimientos odontológicos frecuentes
const STANDARD_PROCEDURES: Array<{
  name: string
  category: ProcedureCategory
  price: number
  areaType: DentalAreaType
  requiresTooth: boolean
  requiresSurfaces: boolean
}> = [
  { name: 'Restauración Resina 1 Cara', category: 'operatoria', price: 35.0, areaType: 'surface', requiresTooth: true, requiresSurfaces: true },
  { name: 'Restauración Resina 2 Caras', category: 'operatoria', price: 45.0, areaType: 'surface', requiresTooth: true, requiresSurfaces: true },
  { name: 'Restauración Resina 3+ Caras', category: 'operatoria', price: 55.0, areaType: 'surface', requiresTooth: true, requiresSurfaces: true },
  { name: 'Endodoncia Unirradicular', category: 'endodoncia', price: 120.0, areaType: 'tooth', requiresTooth: true, requiresSurfaces: false },
  { name: 'Endodoncia Multirradicular', category: 'endodoncia', price: 180.0, areaType: 'tooth', requiresTooth: true, requiresSurfaces: false },
  { name: 'Profilaxis y Destartraje Ultrasonido', category: 'prevencion', price: 40.0, areaType: 'general', requiresTooth: false, requiresSurfaces: false },
  { name: 'Aplicación de Flúor Barniz', category: 'prevencion', price: 25.0, areaType: 'general', requiresTooth: false, requiresSurfaces: false },
  { name: 'Exodoncia Simple', category: 'cirugia', price: 40.0, areaType: 'tooth', requiresTooth: true, requiresSurfaces: false },
  { name: 'Exodoncia Tercer Molar Incluida', category: 'cirugia', price: 150.0, areaType: 'tooth', requiresTooth: true, requiresSurfaces: false },
  { name: 'Corona Cerámica Zirconio', category: 'protesis', price: 300.0, areaType: 'tooth', requiresTooth: true, requiresSurfaces: false },
  { name: 'Blanqueamiento Dental LED', category: 'operatoria', price: 160.0, areaType: 'arch', requiresTooth: false, requiresSurfaces: false },
  { name: 'Raspado y Alisado Radicular', category: 'periodoncia', price: 50.0, areaType: 'sextant', requiresTooth: false, requiresSurfaces: false },
  { name: 'Consulta Diagnóstico & Planificación', category: 'diagnostico', price: 20.0, areaType: 'general', requiresTooth: false, requiresSurfaces: false },
]

interface AddTreatmentItemModalProps {
  isOpen: boolean
  onClose: () => void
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
  onAddItem,
}: AddTreatmentItemModalProps) {
  const [areaType, setAreaType] = useState<DentalAreaType>('surface')
  const [selectedTooth, setSelectedTooth] = useState<number>(16)
  const [selectedSurfaces, setSelectedSurfaces] = useState<ToothSurface[]>(['O'])
  const [selectedSextant, setSelectedSextant] = useState<string>('S1')
  const [selectedArch, setSelectedArch] = useState<string>('AS')

  const [procedureName, setProcedureName] = useState('Restauración Resina 1 Cara')
  const [category, setCategory] = useState<ProcedureCategory>('operatoria')
  const [price, setPrice] = useState<number>(35.0)
  const [discountPercent, setDiscountPercent] = useState<number>(0)
  const [notes, setNotes] = useState<string>('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  if (!isOpen) return null

  // Calcular cuadrante según notación FDI
  const quadrant = Math.floor(selectedTooth / 10)
  const internalSurface = getInternalSurface(quadrant)

  const handleSelectPredefinedProcedure = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const proc = STANDARD_PROCEDURES.find((p) => p.name === e.target.value)
    if (proc) {
      setProcedureName(proc.name)
      setCategory(proc.category)
      setPrice(proc.price)
      setAreaType(proc.areaType)
    }
  }

  const toggleSurface = (surf: ToothSurface) => {
    if (selectedSurfaces.includes(surf)) {
      setSelectedSurfaces(selectedSurfaces.filter((s) => s !== surf))
    } else {
      setSelectedSurfaces([...selectedSurfaces, surf])
    }
  }

  const pricing = computeItemPricing(price, discountPercent)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!procedureName.trim()) return

    setIsSubmitting(true)
    try {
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

      await onAddItem({
        procedure_id: `proc-${Date.now()}`,
        procedure_name: procedureName.trim(),
        category,
        tooth_number: toothNum,
        surfaces: surfacesToSave,
        area_type: areaType,
        area_value: areaValue,
        price: pricing.price,
        discount_percent: pricing.discount_percent,
        discount_amount: pricing.discount_amount,
        notes: notes.trim() || null,
      })

      onClose()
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
              <p className="text-xs text-gray-500">Vincular a piezas, caras o área clínica</p>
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
          {/* 1. Selector de Tipo de Área */}
          <div>
            <label className="block text-xs font-black uppercase tracking-wider text-gray-700 mb-2">
              Alcance Anatómico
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
                Arcada / Boca
              </button>
            </div>
          </div>

          {/* 2. Configuración Anatómica según selección */}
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
                    Caras Anatómicas Afectadas (Cara interna: {internalSurface === 'P' ? 'Palatina' : 'Lingual'})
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

          {/* 3. Selección de Prestación / Procedimiento */}
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-black uppercase tracking-wider text-gray-700 mb-1">
                Plantilla Rápida de Prestación
              </label>
              <select
                onChange={handleSelectPredefinedProcedure}
                className="w-full px-3 py-2 text-xs font-medium border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 bg-white"
              >
                <option value="">-- Seleccionar prestación frecuente --</option>
                {STANDARD_PROCEDURES.map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.name} (${p.price.toFixed(2)}) - {p.category}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-black uppercase tracking-wider text-gray-700 mb-1">
                  Nombre de la Prestación
                </label>
                <input
                  type="text"
                  required
                  value={procedureName}
                  onChange={(e) => setProcedureName(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-bold border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-black uppercase tracking-wider text-gray-700 mb-1">
                  Especialidad / Categoría
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ProcedureCategory)}
                  className="w-full px-3 py-2 text-xs font-bold border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 bg-white"
                >
                  {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 4. Arancel Base y Descuento */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-black uppercase tracking-wider text-gray-700 mb-1">
                  Arancel Base ($)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={price}
                  onChange={(e) => setPrice(parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-2 text-xs font-black border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500"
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

            {/* Preview de Precios */}
            <div className="p-3 bg-gray-50 rounded-xl border border-gray-100 flex items-center justify-between text-xs">
              <span className="text-gray-500">
                Precio Base: <span className="font-bold text-gray-700">{formatCurrency(pricing.price)}</span>
                {pricing.discount_amount > 0 && (
                  <span className="text-amber-600 ml-2 font-medium">
                    (Desc. {pricing.discount_percent}%: -{formatCurrency(pricing.discount_amount)})
                  </span>
                )}
              </span>
              <span className="font-black text-gray-900 text-sm">
                Total: {formatCurrency(pricing.final_price)}
              </span>
            </div>

            {/* Notas opcionales */}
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
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-bold text-gray-600 hover:text-gray-800 hover:bg-gray-100 rounded-xl transition"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 text-xs font-black bg-blue-600 hover:bg-blue-700 text-white rounded-xl shadow-md shadow-blue-100 transition flex items-center gap-1.5"
            >
              {isSubmitting ? 'Guardando...' : 'Agregar Prestación'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
