'use client'

import React, { useMemo } from 'react'
import {
  Calendar,
  Stethoscope,
  AlertTriangle,
  FileText,
  Layers,
  CheckCircle2,
  ShieldCheck,
} from 'lucide-react'
import { ClinicalEvolution, TreatmentPlanItem } from '@/types/treatment'

export interface EvolutionsHistoryListProps {
  evolutions: ClinicalEvolution[]
  items?: TreatmentPlanItem[]
  isLoading?: boolean
  emptyMessage?: string
  title?: string
}

export function EvolutionsHistoryList({
  evolutions,
  items = [],
  isLoading = false,
  emptyMessage = 'Aún no se registraron evoluciones clínicas para este plan de tratamiento.',
  title = 'Historial de Evoluciones Clínicas',
}: EvolutionsHistoryListProps) {
  // Mapa de items para enriquecer la visualización de las prestaciones
  const itemsMap = useMemo(() => {
    const map = new Map<string, TreatmentPlanItem>()
    items.forEach((item) => map.set(item.id, item))
    return map
  }, [items])

  // Ordenar evoluciones de más reciente a más antigua
  const sortedEvolutions = useMemo(() => {
    return [...evolutions].sort((a, b) => {
      const dateA = new Date(a.date || a.created_at || '').getTime()
      const dateB = new Date(b.date || b.created_at || '').getTime()
      return dateB - dateA
    })
  }, [evolutions])

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center p-8 space-y-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
        <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm text-slate-500 dark:text-slate-400">Cargando evoluciones clínicas...</p>
      </div>
    )
  }

  if (sortedEvolutions.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-8 text-center bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
        <div className="p-3 mb-3 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400">
          <FileText className="w-8 h-8" />
        </div>
        <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
          Sin evoluciones registradas
        </h4>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-sm">
          {emptyMessage}
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {title && (
        <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            {title}
          </h3>
          <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
            {sortedEvolutions.length} {sortedEvolutions.length === 1 ? 'atención' : 'atenciones'}
          </span>
        </div>
      )}

      <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-3 before:bottom-3 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-800">
        {sortedEvolutions.map((evo) => {
          // Resolver detalles de las prestaciones involucradas
          const associatedItems = (evo.item_ids || [])
            .map((id) => itemsMap.get(id))
            .filter((item): item is TreatmentPlanItem => item !== undefined)

          return (
            <div
              key={evo.id}
              className="relative bg-white dark:bg-slate-900 rounded-xl p-5 border border-slate-200 dark:border-slate-800 shadow-xs hover:border-blue-200 dark:hover:border-blue-900 transition-colors"
            >
              {/* Punto en la línea de tiempo */}
              <div className="absolute -left-[27px] top-5 w-3 h-3 rounded-full border-2 border-white dark:border-slate-900 bg-blue-600 dark:bg-blue-500" />

              {/* Cabecera: Fecha y Odontólogo */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-100 dark:border-slate-800/60">
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <span>{evo.date}</span>
                  </div>
                  <div className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md">
                    <Stethoscope className="w-3.5 h-3.5 text-slate-500" />
                    <span>{evo.doctor_name}</span>
                  </div>
                </div>

                {evo.signature && (
                  <div className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Firmado</span>
                  </div>
                )}
              </div>

              {/* Prestaciones evolucionadas */}
              <div className="mb-3">
                <span className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5 uppercase tracking-wider">
                  Prestaciones realizadas ({evo.item_ids?.length || 0})
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {associatedItems.length > 0 ? (
                    associatedItems.map((item) => (
                      <span
                        key={item.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-900 text-blue-800 dark:text-blue-300"
                      >
                        {item.tooth_number ? (
                          <strong className="font-bold text-blue-900 dark:text-blue-200">
                            P{item.tooth_number}
                            {item.surfaces && item.surfaces.length > 0 ? ` [${item.surfaces.join('')}]` : ''}
                          </strong>
                        ) : (
                          <strong className="font-bold">{item.area_value || 'General'}</strong>
                        )}
                        <span>•</span>
                        <span>{item.procedure_name}</span>
                      </span>
                    ))
                  ) : (
                    // Si no tenemos la lista de items completa, mostrar al menos los IDs
                    evo.item_ids?.map((itemId) => (
                      <span
                        key={itemId}
                        className="inline-flex items-center px-2 py-0.5 rounded text-xs bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                      >
                        Prestación #{itemId.slice(0, 8)}
                      </span>
                    ))
                  )}
                </div>
              </div>

              {/* Nota Clínica */}
              <div className="mb-3">
                <span className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1 uppercase tracking-wider">
                  Nota Clínica
                </span>
                <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-line leading-relaxed bg-slate-50/50 dark:bg-slate-800/30 p-3 rounded-lg border border-slate-100 dark:border-slate-800">
                  {evo.notes}
                </p>
              </div>

              {/* Complicaciones si las hubo */}
              {evo.complications && (
                <div className="mb-2 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-400 mb-1">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Complicaciones registradas</span>
                  </div>
                  <p className="text-amber-900 dark:text-amber-200">{evo.complications}</p>
                </div>
              )}

              {/* Materiales utilizados si se registraron */}
              {evo.materials && (
                <div className="flex items-start gap-1.5 text-xs text-slate-600 dark:text-slate-400 pt-1">
                  <Layers className="w-3.5 h-3.5 mt-0.5 shrink-0 text-slate-400" />
                  <div>
                    <span className="font-medium text-slate-700 dark:text-slate-300">Materiales: </span>
                    <span>{evo.materials}</span>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
