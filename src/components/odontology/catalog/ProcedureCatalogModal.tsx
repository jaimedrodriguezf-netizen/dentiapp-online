'use client'

import { useState, useMemo, useEffect, useRef, useCallback } from 'react'
import {
  DentalProcedure,
  ProcedureCategory,
} from '@/types/treatment'
import {
  filterProcedures,
  formatPrice,
  getCategoryBadgeClasses,
  getCategoryLabel,
  PROCEDURE_CATEGORIES,
  ProcedureSelectionContext,
  validateProcedureRules,
} from './catalogHelpers'
import {
  Search,
  X,
  Clock,
  Check,
  AlertCircle,
  Filter,
} from 'lucide-react'

export interface ProcedureCatalogModalProps {
  isOpen: boolean
  onClose: () => void
  onSelectProcedure: (procedure: DentalProcedure) => void
  procedures?: DentalProcedure[]
  selectionContext?: ProcedureSelectionContext
  title?: string
  filterCategory?: ProcedureCategory | 'all'
}

export default function ProcedureCatalogModal({
  isOpen,
  onClose,
  onSelectProcedure,
  procedures = [],
  selectionContext,
  title = 'Catálogo de Prestaciones Odontológicas',
  filterCategory = 'all',
}: ProcedureCatalogModalProps) {
  const [search, setSearch] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<ProcedureCategory | 'all'>(filterCategory)
  const [ruleFilter, setRuleFilter] = useState<'all' | 'tooth' | 'surfaces' | 'sextant' | 'arch'>('all')
  const searchInputRef = useRef<HTMLInputElement>(null)

  // Enfocar input al abrir
  useEffect(() => {
    if (!isOpen) return
    const timer = setTimeout(() => {
      searchInputRef.current?.focus()
    }, 50)
    return () => clearTimeout(timer)
  }, [isOpen])

  const handleClose = useCallback(() => {
    setSearch('')
    setSelectedCategory(filterCategory)
    setRuleFilter('all')
    onClose()
  }, [onClose, filterCategory])

  // Cerrar con Escape
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && isOpen) {
        handleClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, handleClose])

  // Filtrado reactivo en memoria
  const filteredList = useMemo(() => {
    return filterProcedures(procedures, {
      search,
      category: selectedCategory,
      activeOnly: true,
      requiresTooth: ruleFilter === 'tooth' ? true : undefined,
      requiresSurfaces: ruleFilter === 'surfaces' ? true : undefined,
      appliesToSextant: ruleFilter === 'sextant' ? true : undefined,
      appliesToArch: ruleFilter === 'arch' ? true : undefined,
    })
  }, [procedures, search, selectedCategory, ruleFilter])

  if (!isOpen) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="catalog-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose()
      }}
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
          <div>
            <h2 id="catalog-modal-title" className="text-xl font-bold text-slate-800 tracking-tight">
              {title}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Seleccioná un procedimiento clínico con arancel para el plan de tratamiento
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Cerrar modal"
            className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Barra de Búsqueda y Filtros */}
        <div className="p-4 border-b border-slate-100 bg-white space-y-3">
          <div className="relative">
            <Search className="w-5 h-5 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              ref={searchInputRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por código (ej. RES-01), nombre o descripción..."
              className="w-full pl-10 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all text-slate-800"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Categorías (Pills) */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs scrollbar-thin">
            {PROCEDURE_CATEGORIES.map((cat) => {
              const isSelected = selectedCategory === cat.id
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`px-3 py-1.5 rounded-lg font-medium whitespace-nowrap transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {cat.label}
                </button>
              )
            })}
          </div>

          {/* Filtros Clínicos rápidos */}
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-slate-600">
            <span className="flex items-center gap-1 font-semibold text-slate-400 mr-1">
              <Filter className="w-3.5 h-3.5" /> Requisito:
            </span>
            <button
              type="button"
              onClick={() => setRuleFilter('all')}
              className={`px-2.5 py-1 rounded-md border text-xs cursor-pointer ${
                ruleFilter === 'all'
                  ? 'border-blue-500 bg-blue-50 text-blue-700 font-semibold'
                  : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              Todos
            </button>
            <button
              type="button"
              onClick={() => setRuleFilter('tooth')}
              className={`px-2.5 py-1 rounded-md border text-xs cursor-pointer ${
                ruleFilter === 'tooth'
                  ? 'border-blue-500 bg-blue-50 text-blue-700 font-semibold'
                  : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              🦷 Requiere Diente
            </button>
            <button
              type="button"
              onClick={() => setRuleFilter('surfaces')}
              className={`px-2.5 py-1 rounded-md border text-xs cursor-pointer ${
                ruleFilter === 'surfaces'
                  ? 'border-blue-500 bg-blue-50 text-blue-700 font-semibold'
                  : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              📐 Requiere Caras
            </button>
            <button
              type="button"
              onClick={() => setRuleFilter('sextant')}
              className={`px-2.5 py-1 rounded-md border text-xs cursor-pointer ${
                ruleFilter === 'sextant'
                  ? 'border-blue-500 bg-blue-50 text-blue-700 font-semibold'
                  : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              Sextante
            </button>
            <button
              type="button"
              onClick={() => setRuleFilter('arch')}
              className={`px-2.5 py-1 rounded-md border text-xs cursor-pointer ${
                ruleFilter === 'arch'
                  ? 'border-blue-500 bg-blue-50 text-blue-700 font-semibold'
                  : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              Arcada
            </button>

            <span className="ml-auto text-slate-400">
              {filteredList.length} {filteredList.length === 1 ? 'prestación' : 'prestaciones'}
            </span>
          </div>
        </div>

        {/* Lista de Procedimientos */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5 divide-y divide-slate-100">
          {filteredList.length === 0 ? (
            <div className="text-center py-12">
              <AlertCircle className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-700">No se encontraron prestaciones</p>
              <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                Probá ajustando los términos de búsqueda o seleccionando otra categoría clínica.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearch('')
                  setSelectedCategory('all')
                  setRuleFilter('all')
                }}
                className="mt-4 px-3 py-1.5 text-xs text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg font-medium cursor-pointer"
              >
                Limpiar filtros
              </button>
            </div>
          ) : (
            filteredList.map((proc) => {
              const badgeClass = getCategoryBadgeClasses(proc.category)
              const validation = selectionContext ? validateProcedureRules(proc, selectionContext) : null
              const isCompatible = validation ? validation.isValid : true

              return (
                <div
                  key={proc.id}
                  className={`pt-2.5 first:pt-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl transition-colors hover:bg-slate-50/80 border border-transparent hover:border-slate-200/60 ${
                    !isCompatible && selectionContext ? 'opacity-70' : ''
                  }`}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className="font-mono text-xs font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                        {proc.code}
                      </span>
                      <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${badgeClass}`}>
                        {getCategoryLabel(proc.category)}
                      </span>
                      {proc.estimated_duration_min && (
                        <span className="flex items-center gap-1 text-[11px] text-slate-500">
                          <Clock className="w-3 h-3" /> {proc.estimated_duration_min}m
                        </span>
                      )}
                    </div>

                    <h4 className="text-sm font-bold text-slate-800 leading-snug">
                      {proc.name}
                    </h4>

                    {proc.description && (
                      <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">
                        {proc.description}
                      </p>
                    )}

                    {/* Badges de Reglas Clínicas */}
                    <div className="flex items-center gap-1.5 flex-wrap mt-2">
                      {proc.requires_tooth && (
                        <span className="text-[10px] font-medium bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded border border-blue-200">
                          🦷 Diente FDI
                        </span>
                      )}
                      {proc.requires_surfaces && (
                        <span className="text-[10px] font-medium bg-indigo-50 text-indigo-700 px-1.5 py-0.5 rounded border border-indigo-200">
                          📐 Caras V/M/D/O/P/L
                        </span>
                      )}
                      {proc.applies_to_sextant && (
                        <span className="text-[10px] font-medium bg-amber-50 text-amber-700 px-1.5 py-0.5 rounded border border-amber-200">
                          Sextante (S1-S6)
                        </span>
                      )}
                      {proc.applies_to_arch && (
                        <span className="text-[10px] font-medium bg-purple-50 text-purple-700 px-1.5 py-0.5 rounded border border-purple-200">
                          Arcada Completa
                        </span>
                      )}

                      {selectionContext && !isCompatible && validation?.errors && (
                        <span className="text-[10px] text-amber-600 flex items-center gap-0.5 font-medium">
                          <AlertCircle className="w-3 h-3" />
                          {validation.errors[0]}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Arancel & Botón de Acción */}
                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                    <div className="text-right">
                      <span className="text-xs text-slate-400 block">Arancel Base</span>
                      <span className="text-base font-extrabold text-slate-900">
                        {formatPrice(proc.base_price)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        onSelectProcedure(proc)
                        handleClose()
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white rounded-xl text-xs font-semibold shadow-xs hover:shadow transition-all cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Seleccionar
                    </button>
                  </div>
                </div>
              )
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between text-xs text-slate-500">
          <span>Catálogo de prestaciones Dentiapp Online</span>
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 font-medium text-slate-600 transition-colors cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  )
}
