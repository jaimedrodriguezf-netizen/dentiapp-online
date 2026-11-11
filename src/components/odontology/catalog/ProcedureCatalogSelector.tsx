'use client'

import { useState, useRef, useEffect, useMemo } from 'react'
import { DentalProcedure, ProcedureCategory } from '@/types/treatment'
import {
  filterProcedures,
  formatPrice,
  getCategoryBadgeClasses,
  getCategoryLabel,
  ProcedureSelectionContext,
  ProcedureValidationResult,
  validateProcedureRules,
} from './catalogHelpers'
import ProcedureCatalogModal from './ProcedureCatalogModal'
import {
  Search,
  X,
  Layers,
  AlertCircle,
  Clock,
} from 'lucide-react'

export interface ProcedureCatalogSelectorProps {
  procedures: DentalProcedure[]
  selectedProcedure?: DentalProcedure | null
  selectedProcedureId?: string | null
  onSelectProcedure: (procedure: DentalProcedure) => void
  onClearProcedure?: () => void
  selectionContext?: ProcedureSelectionContext
  onValidationChange?: (result: ProcedureValidationResult) => void
  disabled?: boolean
  placeholder?: string
  filterCategory?: ProcedureCategory | 'all'
}

export default function ProcedureCatalogSelector({
  procedures,
  selectedProcedure: selectedProcedureProp,
  selectedProcedureId,
  onSelectProcedure,
  onClearProcedure,
  selectionContext,
  onValidationChange,
  disabled = false,
  placeholder = 'Buscar o seleccionar prestación...',
  filterCategory = 'all',
}: ProcedureCatalogSelectorProps) {
  const [query, setQuery] = useState('')
  const [isOpenDropdown, setIsOpenDropdown] = useState(false)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  const effectiveSelectedProcedure = useMemo(() => {
    if (selectedProcedureProp !== undefined) return selectedProcedureProp
    if (!selectedProcedureId) return null
    return procedures.find((p) => p.id === selectedProcedureId) || null
  }, [selectedProcedureProp, selectedProcedureId, procedures])

  // Filtrado de resultados rápidos en el dropdown
  const filteredQuickList = useMemo(() => {
    return filterProcedures(procedures, {
      search: query,
      category: filterCategory,
      activeOnly: true,
    }).slice(0, 8)
  }, [procedures, query, filterCategory])

  // Cerrar dropdown al hacer click afuera
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpenDropdown(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const validation = useMemo(() => {
    if (!effectiveSelectedProcedure || !selectionContext) return null
    return validateProcedureRules(effectiveSelectedProcedure, selectionContext)
  }, [effectiveSelectedProcedure, selectionContext])

  useEffect(() => {
    if (validation && onValidationChange) {
      onValidationChange(validation)
    }
  }, [validation, onValidationChange])

  return (
    <div ref={containerRef} className="relative w-full">
      {effectiveSelectedProcedure ? (
        <div className="flex items-center justify-between gap-3 p-3 bg-blue-50/50 border border-blue-200 rounded-xl transition-all">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-0.5">
              <span className="font-mono text-xs font-bold text-blue-900 bg-blue-100 px-2 py-0.5 rounded">
                {effectiveSelectedProcedure.code}
              </span>
              <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${getCategoryBadgeClasses(effectiveSelectedProcedure.category)}`}>
                {getCategoryLabel(effectiveSelectedProcedure.category)}
              </span>
              {effectiveSelectedProcedure.estimated_duration_min && (
                <span className="text-[11px] text-slate-500 flex items-center gap-0.5">
                  <Clock className="w-3 h-3" /> {effectiveSelectedProcedure.estimated_duration_min}m
                </span>
              )}
            </div>

            <p className="text-sm font-bold text-slate-800 truncate">
              {effectiveSelectedProcedure.name}
            </p>

            {validation && !validation.isValid && (
              <p className="text-xs text-amber-600 flex items-center gap-1 mt-1 font-medium">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                {validation.errors[0]}
              </p>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="text-base font-extrabold text-blue-950">
              {formatPrice(effectiveSelectedProcedure.base_price)}
            </span>

            {!disabled && (
              <button
                type="button"
                onClick={() => {
                  if (onClearProcedure) onClearProcedure()
                  setQuery('')
                }}
                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-blue-100/60 rounded-lg transition-colors cursor-pointer"
                title="Cambiar prestación"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              disabled={disabled}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setIsOpenDropdown(true)
              }}
              onFocus={() => setIsOpenDropdown(true)}
              placeholder={placeholder}
              className="w-full pl-9 pr-8 py-2 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all text-slate-800 disabled:bg-slate-50 disabled:text-slate-400"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={disabled}
            onClick={() => setIsModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-700 rounded-xl text-xs font-semibold transition-colors shrink-0 cursor-pointer disabled:opacity-50"
            title="Abrir catálogo completo"
          >
            <Layers className="w-4 h-4 text-slate-500" />
            <span className="hidden sm:inline">Catálogo</span>
          </button>
        </div>
      )}

      {/* Dropdown Typeahead Rápido */}
      {isOpenDropdown && !effectiveSelectedProcedure && (
        <div className="absolute top-full left-0 right-0 mt-1 z-40 bg-white rounded-xl shadow-xl border border-slate-200 max-h-64 overflow-y-auto divide-y divide-slate-100">
          {filteredQuickList.length === 0 ? (
            <div className="p-3 text-center text-xs text-slate-500">
              No se encontraron coincidencias para &quot;{query}&quot;
              <button
                type="button"
                onClick={() => {
                  setIsOpenDropdown(false)
                  setIsModalOpen(true)
                }}
                className="block mx-auto mt-2 text-blue-600 hover:underline font-semibold cursor-pointer"
              >
                Ver todo el catálogo
              </button>
            </div>
          ) : (
            <>
              {filteredQuickList.map((proc) => (
                <button
                  key={proc.id}
                  type="button"
                  onClick={() => {
                    onSelectProcedure(proc)
                    setIsOpenDropdown(false)
                    setQuery('')
                  }}
                  className="w-full text-left p-2.5 hover:bg-slate-50 flex items-center justify-between gap-2 transition-colors cursor-pointer group"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <span className="font-mono text-[11px] font-bold text-slate-700 bg-slate-100 px-1.5 py-0.2 rounded">
                        {proc.code}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {getCategoryLabel(proc.category)}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-slate-800 truncate group-hover:text-blue-600">
                      {proc.name}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-xs font-bold text-slate-900 block">
                      {formatPrice(proc.base_price)}
                    </span>
                  </div>
                </button>
              ))}
              <div className="p-2 bg-slate-50 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setIsOpenDropdown(false)
                    setIsModalOpen(true)
                  }}
                  className="text-xs text-blue-600 hover:text-blue-800 font-semibold cursor-pointer"
                >
                  Explorar catálogo completo ({procedures.length} prestaciones) →
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Modal Completo */}
      <ProcedureCatalogModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        procedures={procedures}
        selectionContext={selectionContext}
        onSelectProcedure={(proc) => {
          onSelectProcedure(proc)
          setQuery('')
        }}
      />
    </div>
  )
}
