'use client'

import { useState, useMemo } from 'react'
import { DentalProcedure, ProcedureCategory } from '@/types/treatment'
import {
  filterProcedures,
  formatPrice,
  getCategoryBadgeClasses,
  getCategoryLabel,
  PROCEDURE_CATEGORIES,
} from '@/components/odontology/catalog/catalogHelpers'
import ProcedureCatalogModal from '@/components/odontology/catalog/ProcedureCatalogModal'
import {
  Search,
  Clock,
  Layers,
  Sparkles,
  ArrowLeft,
  CheckCircle2,
} from 'lucide-react'
import Link from 'next/link'

interface CatalogViewClientProps {
  slug: string
  initialProcedures: DentalProcedure[]
}

export default function CatalogViewClient({ slug, initialProcedures }: CatalogViewClientProps) {
  const [procedures] = useState<DentalProcedure[]>(initialProcedures)
  const [search, setSearch] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<ProcedureCategory | 'all'>('all')
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [selectedForDetails, setSelectedForDetails] = useState<DentalProcedure | null>(null)

  const filteredProcedures = useMemo(() => {
    return filterProcedures(procedures, {
      search,
      category: selectedCategory,
      activeOnly: false,
    })
  }, [procedures, search, selectedCategory])

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Link
              href={`/${slug}/odontology`}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800 flex items-center gap-1 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Volver a Odontología
            </Link>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2.5">
            <Layers className="w-6 h-6 text-blue-600" />
            Catálogo Maestro de Prestaciones Odontológicas
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Gestión de prestaciones clínicas, reglas anatómicas y aranceles base para presupuestos
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white text-xs font-semibold rounded-xl shadow-xs transition-all cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            Probar Selector Modal
          </button>
        </div>
      </div>

      {/* Controles y Filtros */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por código, nombre o descripción de prestación..."
              className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white text-slate-800 transition-all"
            />
          </div>

          <div className="text-xs text-slate-500 font-medium whitespace-nowrap self-center">
            {filteredProcedures.length} de {procedures.length} prestaciones
          </div>
        </div>

        {/* Categorías Tabs */}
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
      </div>

      {/* Grid de Prestaciones */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredProcedures.map((proc) => {
          const badgeClass = getCategoryBadgeClasses(proc.category)
          return (
            <div
              key={proc.id}
              className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs hover:shadow-md hover:border-blue-200 transition-all flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="font-mono text-xs font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                    {proc.code}
                  </span>
                  <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${badgeClass}`}>
                    {getCategoryLabel(proc.category)}
                  </span>
                </div>

                <h3 className="text-sm font-bold text-slate-900 leading-snug">
                  {proc.name}
                </h3>

                {proc.description && (
                  <p className="text-xs text-slate-500 mt-1 line-clamp-2">
                    {proc.description}
                  </p>
                )}

                {/* Reglas anatómicas */}
                <div className="flex flex-wrap gap-1 mt-3">
                  {proc.requires_tooth && (
                    <span className="text-[10px] font-medium bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded border border-blue-200">
                      🦷 Requiere Diente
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
                </div>
              </div>

              <div className="pt-4 mt-3 border-t border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-1 text-xs text-slate-400">
                  <Clock className="w-3.5 h-3.5" />
                  <span>{proc.estimated_duration_min || 30} min</span>
                </div>

                <div className="text-right">
                  <span className="text-xs text-slate-400 mr-1.5">Arancel:</span>
                  <span className="text-base font-extrabold text-slate-900">
                    {formatPrice(proc.base_price)}
                  </span>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Modal interactivo */}
      <ProcedureCatalogModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        procedures={procedures}
        onSelectProcedure={(p) => {
          setSelectedForDetails(p)
          setIsModalOpen(false)
        }}
      />

      {/* Toast o Feedback al seleccionar */}
      {selectedForDetails && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white p-4 rounded-xl shadow-xl flex items-center gap-3 animate-in slide-in-from-bottom-2">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <div className="text-xs">
            <p className="font-bold">Prestación seleccionada:</p>
            <p className="text-slate-300">
              {selectedForDetails.code} - {selectedForDetails.name} ({formatPrice(selectedForDetails.base_price)})
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSelectedForDetails(null)}
            className="text-slate-400 hover:text-white ml-2 text-xs font-bold"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  )
}
