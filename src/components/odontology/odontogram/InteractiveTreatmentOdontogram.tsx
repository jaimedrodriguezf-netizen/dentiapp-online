'use client'

import React, { useState } from 'react'
import { DENTAL_COLORS } from '@/types/treatment'
import {
  PERMANENT_QUADRANTS,
  TEMPORARY_QUADRANTS,
} from './constants'
import {
  InteractiveTreatmentOdontogramProps,
  SelectedAreaPayload,
  DentitionMode,
} from './types'
import { TreatmentToothSVG } from './TreatmentToothSVG'
import { SextantArchSelector } from './SextantArchSelector'

export const InteractiveTreatmentOdontogram: React.FC<InteractiveTreatmentOdontogramProps> = ({
  items = [],
  selectedArea: externalSelectedArea,
  onSelectArea,
  dentitionMode: defaultDentitionMode = 'all',
  readOnly = false,
  className = '',
}) => {
  // Manejo de estado interno si no es completamente controlado
  const [internalSelectedArea, setInternalSelectedArea] = useState<SelectedAreaPayload | null>(null)
  const [activeDentition, setActiveDentition] = useState<DentitionMode>(defaultDentitionMode)

  const currentSelectedArea = externalSelectedArea !== undefined ? externalSelectedArea : internalSelectedArea

  const handleSelectArea = (payload: SelectedAreaPayload) => {
    if (externalSelectedArea === undefined) {
      setInternalSelectedArea(payload)
    }
    onSelectArea?.(payload)
  }

  const handleClearSelection = () => {
    if (readOnly) return
    const emptyPayload: SelectedAreaPayload = { areaType: 'general', areaValue: null, label: 'Boca completa' }
    if (externalSelectedArea === undefined) {
      setInternalSelectedArea(null)
    }
    onSelectArea?.(emptyPayload)
  }

  const showPermanent = activeDentition === 'all' || activeDentition === 'permanent'
  const showTemporary = activeDentition === 'all' || activeDentition === 'temporary'

  return (
    <div
      className={`flex flex-col gap-4 bg-gray-50/50 p-4 rounded-xl border border-gray-200 ${className}`}
      data-testid="interactive-treatment-odontogram"
    >
      {/* Selector de Arcadas, Sextantes y Modo de Dentición */}
      <SextantArchSelector
        selectedArea={currentSelectedArea}
        onSelectArea={handleSelectArea}
        activeDentition={activeDentition}
        onDentitionChange={setActiveDentition}
        readOnly={readOnly}
      />

      {/* Barra de Estado / Selección Actual y Leyenda de Colores */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white px-3.5 py-2 rounded-lg border border-gray-200 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-gray-500">Selección:</span>
          {currentSelectedArea && currentSelectedArea.areaValue ? (
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200" data-testid="selected-area-badge">
                {currentSelectedArea.label || `${currentSelectedArea.areaType.toUpperCase()}: ${currentSelectedArea.areaValue}`}
              </span>
              {!readOnly && (
                <button
                  type="button"
                  onClick={handleClearSelection}
                  data-testid="clear-selection-btn"
                  className="text-gray-400 hover:text-gray-600 font-bold px-1"
                  title="Deseleccionar área"
                >
                  ✕
                </button>
              )}
            </div>
          ) : (
            <span className="text-gray-400 italic">Ninguna pieza o área seleccionada</span>
          )}
        </div>

        {/* Leyenda de Estados por Color según DENTAL_COLORS */}
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5" title="Procedimiento planificado / Lesión inicial">
            <span
              className="w-3.5 h-3.5 rounded-sm inline-block shadow-xs"
              style={{ backgroundColor: DENTAL_COLORS.pending }}
              data-testid="legend-color-pending"
            />
            <span className="text-gray-700 font-medium">Pendiente / Lesión</span>
          </div>
          <div className="flex items-center gap-1.5" title="Procedimiento ejecutado / Restauración realizada">
            <span
              className="w-3.5 h-3.5 rounded-sm inline-block shadow-xs"
              style={{ backgroundColor: DENTAL_COLORS.completed }}
              data-testid="legend-color-completed"
            />
            <span className="text-gray-700 font-medium">Realizado</span>
          </div>
          <div className="flex items-center gap-1.5" title="Superficie sana sin intervención">
            <span
              className="w-3.5 h-3.5 rounded-sm inline-block border border-gray-300"
              style={{ backgroundColor: DENTAL_COLORS.neutral }}
              data-testid="legend-color-neutral"
            />
            <span className="text-gray-500">Sano</span>
          </div>
        </div>
      </div>

      {/* Contenedor Anatómico del Odontograma SVG */}
      <div className="overflow-x-auto pb-2">
        <div className="min-w-[780px] flex flex-col gap-4 bg-white p-4 rounded-xl border border-gray-200 shadow-xs">
          
          {/* ARCADA SUPERIOR */}
          <div className="flex flex-col gap-2">
            <div className="text-center text-[11px] font-bold tracking-wider text-gray-400 uppercase">
              Maxilar Superior (Arcada Superior - AS)
            </div>

            {/* Dientes Permanentes Superiores (Q1 | Q2) */}
            {showPermanent && (
              <div className="flex items-center justify-center gap-6 border-b border-gray-100 pb-3" data-testid="quadrant-row-permanent-upper">
                {/* Cuadrante 1: 18..11 (Derecha del paciente) */}
                <div className="flex items-center gap-0.5 justify-end">
                  {PERMANENT_QUADRANTS[1].map((tooth) => (
                    <TreatmentToothSVG
                      key={tooth}
                      toothNumber={tooth}
                      items={items}
                      selectedArea={currentSelectedArea}
                      onSelectArea={handleSelectArea}
                      readOnly={readOnly}
                    />
                  ))}
                </div>

                <div className="h-20 w-px bg-gray-200" title="Línea media interincisiva" />

                {/* Cuadrante 2: 21..28 (Izquierda del paciente) */}
                <div className="flex items-center gap-0.5 justify-start">
                  {PERMANENT_QUADRANTS[2].map((tooth) => (
                    <TreatmentToothSVG
                      key={tooth}
                      toothNumber={tooth}
                      items={items}
                      selectedArea={currentSelectedArea}
                      onSelectArea={handleSelectArea}
                      readOnly={readOnly}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Dientes Temporales Superiores (Q5 | Q6) */}
            {showTemporary && (
              <div className="flex items-center justify-center gap-6 border-b border-gray-100 pb-3 bg-amber-50/20 py-1.5 rounded-lg" data-testid="quadrant-row-temporary-upper">
                {/* Cuadrante 5: 55..51 */}
                <div className="flex items-center gap-0.5 justify-end">
                  {TEMPORARY_QUADRANTS[5].map((tooth) => (
                    <TreatmentToothSVG
                      key={tooth}
                      toothNumber={tooth}
                      items={items}
                      selectedArea={currentSelectedArea}
                      onSelectArea={handleSelectArea}
                      readOnly={readOnly}
                      size={64}
                    />
                  ))}
                </div>

                <div className="h-16 w-px bg-amber-200" title="Línea media temporal superior" />

                {/* Cuadrante 6: 61..65 */}
                <div className="flex items-center gap-0.5 justify-start">
                  {TEMPORARY_QUADRANTS[6].map((tooth) => (
                    <TreatmentToothSVG
                      key={tooth}
                      toothNumber={tooth}
                      items={items}
                      selectedArea={currentSelectedArea}
                      onSelectArea={handleSelectArea}
                      readOnly={readOnly}
                      size={64}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* SEPARADOR DE OCLUSIÓN (PLANO OCLUSAL) */}
          <div className="relative flex items-center justify-center my-1">
            <div className="w-full border-t border-dashed border-gray-300" />
            <span className="absolute bg-white px-3 text-[10px] font-semibold text-gray-400 uppercase tracking-widest">
              Plano Oclusal
            </span>
          </div>

          {/* ARCADA INFERIOR */}
          <div className="flex flex-col gap-2">
            {/* Dientes Temporales Inferiores (Q8 | Q7) */}
            {showTemporary && (
              <div className="flex items-center justify-center gap-6 border-b border-gray-100 pb-3 bg-amber-50/20 py-1.5 rounded-lg" data-testid="quadrant-row-temporary-lower">
                {/* Cuadrante 8: 85..81 */}
                <div className="flex items-center gap-0.5 justify-end">
                  {TEMPORARY_QUADRANTS[8].map((tooth) => (
                    <TreatmentToothSVG
                      key={tooth}
                      toothNumber={tooth}
                      items={items}
                      selectedArea={currentSelectedArea}
                      onSelectArea={handleSelectArea}
                      readOnly={readOnly}
                      size={64}
                    />
                  ))}
                </div>

                <div className="h-16 w-px bg-amber-200" title="Línea media temporal inferior" />

                {/* Cuadrante 7: 71..75 */}
                <div className="flex items-center gap-0.5 justify-start">
                  {TEMPORARY_QUADRANTS[7].map((tooth) => (
                    <TreatmentToothSVG
                      key={tooth}
                      toothNumber={tooth}
                      items={items}
                      selectedArea={currentSelectedArea}
                      onSelectArea={handleSelectArea}
                      readOnly={readOnly}
                      size={64}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Dientes Permanentes Inferiores (Q4 | Q3) */}
            {showPermanent && (
              <div className="flex items-center justify-center gap-6" data-testid="quadrant-row-permanent-lower">
                {/* Cuadrante 4: 48..41 (Derecha del paciente) */}
                <div className="flex items-center gap-0.5 justify-end">
                  {PERMANENT_QUADRANTS[4].map((tooth) => (
                    <TreatmentToothSVG
                      key={tooth}
                      toothNumber={tooth}
                      items={items}
                      selectedArea={currentSelectedArea}
                      onSelectArea={handleSelectArea}
                      readOnly={readOnly}
                    />
                  ))}
                </div>

                <div className="h-20 w-px bg-gray-200" title="Línea media interincisiva inferior" />

                {/* Cuadrante 3: 31..38 (Izquierda del paciente) */}
                <div className="flex items-center gap-0.5 justify-start">
                  {PERMANENT_QUADRANTS[3].map((tooth) => (
                    <TreatmentToothSVG
                      key={tooth}
                      toothNumber={tooth}
                      items={items}
                      selectedArea={currentSelectedArea}
                      onSelectArea={handleSelectArea}
                      readOnly={readOnly}
                    />
                  ))}
                </div>
              </div>
            )}

            <div className="text-center text-[11px] font-bold tracking-wider text-gray-400 uppercase mt-2">
              Mandíbula Inferior (Arcada Inferior - AI)
            </div>
          </div>

        </div>
      </div>
    </div>
  )
}
export default InteractiveTreatmentOdontogram
