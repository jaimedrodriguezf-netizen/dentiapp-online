'use client'

import React from 'react'
import { ToothSurface, DENTAL_COLORS, getInternalSurface } from '@/types/treatment'
import {
  getQuadrant,
  isUpperArch,
  isPatientRightSide,
  getSurfacesForTooth,
} from './constants'
import { TreatmentToothSVGProps } from './types'
import { resolveToothStates, isToothInSelectedArea, isSurfaceSelected } from './logic'

export const TreatmentToothSVG: React.FC<TreatmentToothSVGProps> = ({
  toothNumber,
  items = [],
  selectedArea = null,
  onSelectArea,
  readOnly = false,
  size = 76,
  className = '',
}) => {
  const quadrant = getQuadrant(toothNumber)
  const isUpper = isUpperArch(toothNumber)
  const isRight = isPatientRightSide(toothNumber)
  const isToothSelected = isToothInSelectedArea(toothNumber, selectedArea)

  // Topología de caras dinámicas
  const internalSurface = getInternalSurface(quadrant, false) // 'P' o 'L'
  const internalCervical = getInternalSurface(quadrant, true) // 'CP' o 'CL'

  // Caras superior e inferior anatómicas según arcada
  const topSurface: ToothSurface = isUpper ? 'V' : internalSurface
  const topCervical: ToothSurface = isUpper ? 'CV' : internalCervical
  const bottomSurface: ToothSurface = isUpper ? internalSurface : 'V'
  const bottomCervical: ToothSurface = isUpper ? internalCervical : 'CV'

  // Caras proximales según lado del paciente (Línea media / Mesial hacia el centro)
  const leftSurface: ToothSurface = isRight ? 'D' : 'M'
  const rightSurface: ToothSurface = isRight ? 'M' : 'D'

  // Estados resueltos de color
  const { surfaceColors, itemsCount, generalState } = resolveToothStates(toothNumber, items)

  const handleSurfaceClick = (surface: ToothSurface, e: React.MouseEvent) => {
    e.stopPropagation()
    if (readOnly) return
    onSelectArea?.({
      areaType: 'surface',
      toothNumber,
      surface,
      surfaces: [surface],
      areaValue: `${toothNumber}-${surface}`,
      label: `Pieza ${toothNumber} - Cara ${surface}`,
    })
  }

  const handleToothClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (readOnly) return
    onSelectArea?.({
      areaType: 'tooth',
      toothNumber,
      surfaces: getSurfacesForTooth(toothNumber),
      areaValue: String(toothNumber),
      label: `Pieza dental ${toothNumber}`,
    })
  }

  const renderSurface = (
    surface: ToothSurface,
    dPath: string,
    label: string,
    textPos: { x: number; y: number }
  ) => {
    const isSelected = isSurfaceSelected(toothNumber, surface, selectedArea)
    const fillColor = surfaceColors[surface] || DENTAL_COLORS.neutral
    const isNeutral = fillColor === DENTAL_COLORS.neutral

    return (
      <g className="group/surface">
        <path
          d={dPath}
          fill={fillColor}
          stroke={isSelected ? '#2563eb' : '#6b7280'}
          strokeWidth={isSelected ? '2.5' : '1'}
          className={`transition-colors duration-150 ${
            readOnly ? '' : 'cursor-pointer hover:opacity-80'
          }`}
          data-testid={`tooth-${toothNumber}-surface-${surface}`}
          data-surface={surface}
          data-tooth={toothNumber}
          data-selected={isSelected}
          onClick={(e) => handleSurfaceClick(surface, e)}
        >
          <title>{`Pieza ${toothNumber} - Cara ${surface} (${label})`}</title>
        </path>
        <text
          x={textPos.x}
          y={textPos.y}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize="9"
          fontWeight="600"
          fill={isNeutral ? '#4b5563' : '#ffffff'}
          className="pointer-events-none select-none"
        >
          {surface}
        </text>
      </g>
    )
  }

  const renderCervicalBand = (
    cervicalSurface: ToothSurface,
    dPath: string,
    label: string
  ) => {
    const isSelected = isSurfaceSelected(toothNumber, cervicalSurface, selectedArea)
    const fillColor = surfaceColors[cervicalSurface] || DENTAL_COLORS.neutral

    return (
      <path
        d={dPath}
        fill={fillColor}
        stroke={isSelected ? '#2563eb' : '#9ca3af'}
        strokeWidth={isSelected ? '2' : '0.8'}
        strokeDasharray="2,2"
        className={`transition-colors duration-150 ${
          readOnly ? '' : 'cursor-pointer hover:opacity-80'
        }`}
        data-testid={`tooth-${toothNumber}-surface-${cervicalSurface}`}
        data-surface={cervicalSurface}
        data-tooth={toothNumber}
        data-selected={isSelected}
        onClick={(e) => handleSurfaceClick(cervicalSurface, e)}
      >
        <title>{`Pieza ${toothNumber} - Cuello ${cervicalSurface} (${label})`}</title>
      </path>
    )
  }

  return (
    <div
      className={`inline-flex flex-col items-center select-none p-1 rounded-md transition-all ${
        isToothSelected ? 'bg-blue-50 ring-2 ring-blue-500 shadow-sm' : 'hover:bg-gray-50'
      } ${className}`}
      data-testid={`tooth-card-${toothNumber}`}
    >
      {/* Botón / Etiqueta del número de diente */}
      <button
        type="button"
        disabled={readOnly}
        onClick={handleToothClick}
        data-testid={`tooth-${toothNumber}-number`}
        className={`text-xs font-bold px-1.5 py-0.5 rounded transition-colors ${
          isToothSelected
            ? 'bg-blue-600 text-white'
            : itemsCount > 0
            ? generalState === 'pending'
              ? 'bg-red-100 text-red-700 hover:bg-red-200'
              : 'bg-blue-100 text-blue-700 hover:bg-blue-200'
            : 'text-gray-700 hover:bg-gray-200'
        }`}
        title={`Seleccionar diente completo ${toothNumber}`}
      >
        {toothNumber}
      </button>

      {/* SVG del Diente con Topología de 5 Caras + 2 Cuellos Cervicales */}
      <svg
        width={size}
        height={size * 1.15}
        viewBox="0 0 100 115"
        className="overflow-visible mt-1"
        data-testid={`tooth-svg-${toothNumber}`}
      >
        {/* Cuello Cervical Superior */}
        {renderCervicalBand(
          topCervical,
          'M 26 12 L 74 12 L 70 20 L 30 20 Z',
          topCervical === 'CV' ? 'Cervical Vestibular' : 'Cervical Interno'
        )}

        {/* Cara Superior (Vestibular en sup, Interna P/L en inf) */}
        {renderSurface(
          topSurface,
          'M 24 23 L 76 23 L 64 42 L 36 42 Z',
          topSurface === 'V' ? 'Vestibular' : 'Cara Interna',
          { x: 50, y: 32 }
        )}

        {/* Cara Lateral Izquierda (Distal en derecho, Mesial en izquierdo) */}
        {renderSurface(
          leftSurface,
          'M 24 23 L 36 42 L 36 68 L 24 87 Z',
          leftSurface === 'M' ? 'Mesial' : 'Distal',
          { x: 29, y: 55 }
        )}

        {/* Cara Central: Oclusal / Incisal ('O') */}
        {renderSurface(
          'O',
          'M 36 42 L 64 42 L 64 68 L 36 68 Z',
          'Oclusal / Incisal',
          { x: 50, y: 55 }
        )}

        {/* Cara Lateral Derecha (Mesial en derecho, Distal en izquierdo) */}
        {renderSurface(
          rightSurface,
          'M 76 23 L 64 42 L 64 68 L 76 87 Z',
          rightSurface === 'M' ? 'Mesial' : 'Distal',
          { x: 71, y: 55 }
        )}

        {/* Cara Inferior (Interna P/L en sup, Vestibular en inf) */}
        {renderSurface(
          bottomSurface,
          'M 36 68 L 64 68 L 76 87 L 24 87 Z',
          bottomSurface === 'V' ? 'Vestibular' : 'Cara Interna',
          { x: 50, y: 77 }
        )}

        {/* Cuello Cervical Inferior */}
        {renderCervicalBand(
          bottomCervical,
          'M 30 90 L 70 90 L 74 98 L 26 98 Z',
          bottomCervical === 'CV' ? 'Cervical Vestibular' : 'Cervical Interno'
        )}

        {/* Indicador de tratamiento general si aplica a todo el diente */}
        {isToothSelected && (
          <rect
            x="14"
            y="6"
            width="72"
            height="98"
            fill="none"
            stroke="#3b82f6"
            strokeWidth="2"
            strokeDasharray="4 2"
            rx="6"
            className="pointer-events-none"
          />
        )}
      </svg>
    </div>
  )
}
