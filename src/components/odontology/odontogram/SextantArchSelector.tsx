'use client'

import React from 'react'
import { SextantId, ArchId } from '@/types/treatment'
import {
  SEXTANT_MAP,
  ARCH_MAP,
  SEXTANT_LABELS,
  ARCH_LABELS,
} from './constants'
import { SextantArchSelectorProps } from './types'

export const SextantArchSelector: React.FC<SextantArchSelectorProps> = ({
  selectedArea,
  onSelectArea,
  activeDentition,
  onDentitionChange,
  readOnly = false,
  className = '',
}) => {
  const isArchSelected = (archId: ArchId) =>
    selectedArea?.areaType === 'arch' && selectedArea.areaValue === archId

  const isSextantSelected = (sextantId: SextantId) =>
    selectedArea?.areaType === 'sextant' && selectedArea.areaValue === sextantId

  const handleArchClick = (archId: ArchId) => {
    if (readOnly) return
    onSelectArea?.({
      areaType: 'arch',
      areaValue: archId,
      label: ARCH_LABELS[archId],
    })
  }

  const handleSextantClick = (sextantId: SextantId) => {
    if (readOnly) return
    onSelectArea?.({
      areaType: 'sextant',
      areaValue: sextantId,
      label: SEXTANT_LABELS[sextantId],
    })
  }

  return (
    <div className={`flex flex-col gap-3 bg-white p-3 rounded-lg border border-gray-200 shadow-sm ${className}`}>
      {/* Barra de Filtro de Dentición y Selección de Arcada */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
            Arcada:
          </span>
          <button
            type="button"
            disabled={readOnly}
            onClick={() => handleArchClick('AS')}
            data-testid="select-arch-AS"
            className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors ${
              isArchSelected('AS')
                ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
            }`}
          >
            Arcada Superior (AS)
          </button>
          <button
            type="button"
            disabled={readOnly}
            onClick={() => handleArchClick('AI')}
            data-testid="select-arch-AI"
            className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors ${
              isArchSelected('AI')
                ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
            }`}
          >
            Arcada Inferior (AI)
          </button>
        </div>

        {/* Selector de Dentición */}
        <div className="flex items-center gap-1 bg-gray-100 p-0.5 rounded-md">
          <button
            type="button"
            onClick={() => onDentitionChange('all')}
            data-testid="dentition-all"
            className={`px-2 py-0.5 text-xs font-medium rounded transition-colors ${
              activeDentition === 'all'
                ? 'bg-white text-blue-700 shadow-xs font-semibold'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            Completa (Mixta)
          </button>
          <button
            type="button"
            onClick={() => onDentitionChange('permanent')}
            data-testid="dentition-permanent"
            className={`px-2 py-0.5 text-xs font-medium rounded transition-colors ${
              activeDentition === 'permanent'
                ? 'bg-white text-blue-700 shadow-xs font-semibold'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            Permanente
          </button>
          <button
            type="button"
            onClick={() => onDentitionChange('temporary')}
            data-testid="dentition-temporary"
            className={`px-2 py-0.5 text-xs font-medium rounded transition-colors ${
              activeDentition === 'temporary'
                ? 'bg-white text-blue-700 shadow-xs font-semibold'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            Temporal
          </button>
        </div>
      </div>

      {/* Botones de Selección por Sextante */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide w-16">
            Sextantes:
          </span>
          <div className="grid grid-cols-6 gap-1.5 flex-1">
            {(['S1', 'S2', 'S3', 'S6', 'S5', 'S4'] as SextantId[]).map((sextantId) => {
              const isSelected = isSextantSelected(sextantId)
              const count = SEXTANT_MAP[sextantId].length

              return (
                <button
                  key={sextantId}
                  type="button"
                  disabled={readOnly}
                  onClick={() => handleSextantClick(sextantId)}
                  data-testid={`select-sextant-${sextantId}`}
                  title={`${SEXTANT_LABELS[sextantId]} (${count} piezas)`}
                  className={`px-2 py-1 text-xs font-medium rounded border text-center transition-colors ${
                    isSelected
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                      : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                  }`}
                >
                  <span className="font-bold">{sextantId}</span>
                  <span className="hidden sm:inline text-[10px] ml-1 opacity-80">
                    {sextantId === 'S1'
                      ? 'Sup.Der'
                      : sextantId === 'S2'
                      ? 'Sup.Ant'
                      : sextantId === 'S3'
                      ? 'Sup.Izq'
                      : sextantId === 'S4'
                      ? 'Inf.Izq'
                      : sextantId === 'S5'
                      ? 'Inf.Ant'
                      : 'Inf.Der'}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
