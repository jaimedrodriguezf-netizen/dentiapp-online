'use client'

import React, { useState } from 'react'
import { X, Stethoscope, AlertTriangle, CheckCircle, Loader2, Layers, AlertCircle } from 'lucide-react'
import { TreatmentPlanItem, ClinicalEvolution } from '@/types/treatment'
import { evolveTreatmentItems } from '@/app/(tenant)/[slug]/odontology/evolution/actions'

export interface EvolveItemModalProps {
  isOpen: boolean
  onClose: () => void
  planId: string
  patientId: string
  items: TreatmentPlanItem[]
  currentDoctor?: {
    id: string
    name: string
  }
  slug?: string
  onConfirm?: (evolutionData: {
    planId: string
    patientId: string
    itemIds: string[]
    date: string
    notes: string
    complications?: string
    materials?: string
    doctor: { id: string; name: string }
  }) => Promise<void> | void
  onSuccess?: (evolution: ClinicalEvolution) => void
}

export function EvolveItemModal({
  isOpen,
  onClose,
  planId,
  patientId,
  items,
  currentDoctor,
  slug,
  onConfirm,
  onSuccess,
}: EvolveItemModalProps) {
  const [date, setDate] = useState<string>(() => new Date().toISOString().split('T')[0])
  const [doctorName, setDoctorName] = useState<string>(() => currentDoctor?.name || 'Dr. Tratante')
  const [doctorId] = useState<string>(() => currentDoctor?.id || '')
  const [notes, setNotes] = useState<string>('')
  const [complications, setComplications] = useState<string>('')
  const [materials, setMaterials] = useState<string>('')
  const [showComplications, setShowComplications] = useState<boolean>(false)
  const [showMaterials, setShowMaterials] = useState<boolean>(false)
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)

  if (!isOpen) return null

  const handleClose = () => {
    setError(null)
    setNotes('')
    setComplications('')
    setMaterials('')
    setShowComplications(false)
    setShowMaterials(false)
    onClose()
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (items.length === 0) {
      setError('No hay prestaciones seleccionadas para evolucionar.')
      return
    }

    if (!notes.trim()) {
      setError('Por favor ingresá la nota clínica o descripción del procedimiento.')
      return
    }

    if (!doctorName.trim()) {
      setError('Por favor ingresá el nombre del odontólogo tratante.')
      return
    }

    setIsSubmitting(true)

    try {
      const itemIds = items.map((i) => i.id)
      const effectiveDoctorId = doctorId || currentDoctor?.id || ''

      if (onConfirm) {
        await onConfirm({
          planId,
          patientId,
          itemIds,
          date,
          notes: notes.trim(),
          complications: complications.trim() || undefined,
          materials: materials.trim() || undefined,
          doctor: { id: effectiveDoctorId, name: doctorName.trim() },
        })
      } else {
        // Invocar Server Action
        const result = await evolveTreatmentItems({
          planId,
          patientId,
          itemIds,
          notes: notes.trim(),
          doctor: { id: effectiveDoctorId, name: doctorName.trim() },
          date,
          complications: complications.trim() || null,
          materials: materials.trim() || null,
          slug,
        })

        if (!result.success) {
          throw new Error(result.error)
        }

        if (onSuccess && result.evolution) {
          onSuccess(result.evolution)
        }
      }

      handleClose()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al registrar la evolución clínica'
      setError(msg)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="evolve-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs overflow-y-auto"
    >
      <div className="relative w-full max-w-2xl bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden my-8">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400">
              <Stethoscope className="w-5 h-5" />
            </div>
            <div>
              <h3 id="evolve-modal-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Evolución Clínica de Prestaciones
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Registrar procedimiento realizado y actualizar odontograma
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded-lg transition-colors"
            aria-label="Cerrar modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {error && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-sm">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Prestaciones seleccionadas */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Prestaciones a Realizar ({items.length})
            </label>
            <div className="max-h-40 overflow-y-auto space-y-2 pr-1">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 text-sm"
                >
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center justify-center px-2 py-0.5 text-xs font-bold rounded bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
                      {item.tooth_number ? `Pieza ${item.tooth_number}` : item.area_value || 'General'}
                    </span>
                    {item.surfaces && item.surfaces.length > 0 && (
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        [{item.surfaces.join(', ')}]
                      </span>
                    )}
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {item.procedure_name}
                    </span>
                  </div>
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                    ${item.final_price?.toLocaleString() || '0'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Fecha y Odontólogo */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="evolution-date"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Fecha de Atención *
              </label>
              <div className="relative">
                <input
                  id="evolution-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="evolution-doctor"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Odontólogo Tratante *
              </label>
              <input
                id="evolution-doctor"
                type="text"
                value={doctorName}
                onChange={(e) => setDoctorName(e.target.value)}
                placeholder="Nombre del Odontólogo"
                required
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Nota clínica */}
          <div>
            <label
              htmlFor="evolution-notes"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
            >
              Nota Clínica / Descripción del Procedimiento *
            </label>
            <textarea
              id="evolution-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Describí los detalles de la atención: técnica empleada, aislamiento, anestésico, tolerancia del paciente..."
              required
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Complicaciones opcionales */}
          <div>
            {!showComplications ? (
              <button
                type="button"
                onClick={() => setShowComplications(true)}
                className="text-xs text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1 font-medium"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                + Agregar Complicaciones o Incidentes
              </button>
            ) : (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="evolution-complications"
                    className="block text-xs font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Complicaciones o Incidentes (Opcional)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setShowComplications(false)
                      setComplications('')
                    }}
                    className="text-xs text-slate-400 hover:text-slate-600"
                  >
                    Cancelar
                  </button>
                </div>
                <textarea
                  id="evolution-complications"
                  rows={2}
                  value={complications}
                  onChange={(e) => setComplications(e.target.value)}
                  placeholder="Hemorragia, fractura de instrumental, reacción a anestesia..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-amber-300 dark:border-amber-900/50 bg-amber-50/30 dark:bg-amber-950/20 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-amber-500"
                />
              </div>
            )}
          </div>

          {/* Materiales opcionales */}
          <div>
            {!showMaterials ? (
              <button
                type="button"
                onClick={() => setShowMaterials(true)}
                className="text-xs text-slate-600 dark:text-slate-400 hover:underline flex items-center gap-1 font-medium"
              >
                <Layers className="w-3.5 h-3.5" />
                + Registrar Materiales e Insumos
              </button>
            ) : (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="evolution-materials"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    Materiales e Insumos Utilizados (Opcional)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setShowMaterials(false)
                      setMaterials('')
                    }}
                    className="text-xs text-slate-400 hover:text-slate-600"
                  >
                    Cancelar
                  </button>
                </div>
                <input
                  id="evolution-materials"
                  type="text"
                  value={materials}
                  onChange={(e) => setMaterials(e.target.value)}
                  placeholder="ej. Composite Filtek Z250, Anestesia Lidocaína 2%, Ácido Grabador..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>
            )}
          </div>

          {/* Footer de Acciones */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={handleClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-sm font-medium rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting || items.length === 0}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white shadow-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Guardando evolución...
                </>
              ) : (
                <>
                  <CheckCircle className="w-4 h-4" />
                  Confirmar Evolución
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
