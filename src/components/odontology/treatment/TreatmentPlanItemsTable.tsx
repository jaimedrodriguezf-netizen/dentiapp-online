'use client'

import React, { useState } from 'react'
import {
  Trash2,
  Percent,
  CheckCircle,
  Clock,
  XCircle,
  MoreVertical,
  Plus,
  Stethoscope,
} from 'lucide-react'
import { TreatmentPlan, TreatmentPlanItem, TreatmentPlanItemStatus } from '@/types/treatment'
import {
  formatItemAnatomy,
  getItemStatusBadge,
  CATEGORY_LABELS,
  formatCurrency,
} from './treatmentPlanHelpers'

interface TreatmentPlanItemsTableProps {
  plan: TreatmentPlan
  items: TreatmentPlanItem[]
  onOpenAddItemModal: () => void
  onUpdateDiscount: (itemId: string, discountPercent: number, customDiscountAmount?: number) => Promise<void> | void
  onUpdateStatus: (itemId: string, newStatus: TreatmentPlanItemStatus) => Promise<void> | void
  onDeleteItem: (itemId: string) => Promise<void> | void
  onEvolveItem?: (item: TreatmentPlanItem, plan: TreatmentPlan) => void
  disabled?: boolean
}

export default function TreatmentPlanItemsTable({
  plan,
  items,
  onOpenAddItemModal,
  onUpdateDiscount,
  onUpdateStatus,
  onDeleteItem,
  onEvolveItem,
  disabled = false,
}: TreatmentPlanItemsTableProps) {
  const [editingDiscountItemId, setEditingDiscountItemId] = useState<string | null>(null)
  const [discountType, setDiscountType] = useState<'percent' | 'amount'>('percent')
  const [discountValue, setDiscountValue] = useState<string>('0')
  const [loadingItemId, setLoadingItemId] = useState<string | null>(null)

  const handleStartEditDiscount = (item: TreatmentPlanItem) => {
    setEditingDiscountItemId(item.id)
    setDiscountType('percent')
    setDiscountValue(String(item.discount_percent || 0))
  }

  const handleSaveDiscount = async (item: TreatmentPlanItem) => {
    setLoadingItemId(item.id)
    try {
      const numVal = Math.max(0, parseFloat(discountValue) || 0)
      if (discountType === 'percent') {
        await onUpdateDiscount(item.id, numVal)
      } else {
        await onUpdateDiscount(item.id, 0, numVal)
      }
      setEditingDiscountItemId(null)
    } finally {
      setLoadingItemId(null)
    }
  }

  const handleStatusChange = async (itemId: string, status: TreatmentPlanItemStatus) => {
    setLoadingItemId(itemId)
    try {
      await onUpdateStatus(itemId, status)
    } finally {
      setLoadingItemId(null)
    }
  }

  const handleDelete = async (itemId: string) => {
    if (!window.confirm('¿Deseas eliminar esta prestación del plan?')) return
    setLoadingItemId(itemId)
    try {
      await onDeleteItem(itemId)
    } finally {
      setLoadingItemId(null)
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
      {/* Table Header Bar */}
      <div className="p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-gray-50/50 border-b border-gray-100">
        <div>
          <h4 className="text-sm font-black uppercase tracking-wider text-gray-900">
            Canasta de Prestaciones Presupuestadas
          </h4>
          <p className="text-xs text-gray-500 mt-0.5">
            Procedimientos vinculados a piezas, caras y áreas clínicas
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenAddItemModal}
          disabled={disabled}
          className="btn btn-sm btn-primary rounded-xl font-bold bg-blue-600 hover:bg-blue-700 text-white border-none shadow-sm flex items-center gap-1.5 px-3"
        >
          <Plus className="w-4 h-4" />
          Agregar Prestación
        </button>
      </div>

      {/* Table Content */}
      {items.length === 0 ? (
        <div className="p-10 text-center flex flex-col items-center justify-center">
          <div className="w-12 h-12 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mb-3">
            <Plus className="w-6 h-6" />
          </div>
          <h5 className="text-sm font-bold text-gray-800">No hay prestaciones en este plan</h5>
          <p className="text-xs text-gray-500 max-w-sm mt-1 mb-4">
            Seleccioná procedimientos odontológicos del catálogo maestro, asocialos al odontograma y calculá el presupuesto.
          </p>
          <button
            type="button"
            onClick={onOpenAddItemModal}
            disabled={disabled}
            className="btn btn-sm bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold border-blue-200 rounded-xl"
          >
            + Agregar la primera prestación
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-gray-600 border-collapse">
            <thead>
              <tr className="bg-gray-50/80 text-gray-500 font-bold border-b border-gray-100 uppercase tracking-wider text-[10px]">
                <th className="py-3 px-4">Pieza / Área</th>
                <th className="py-3 px-4">Prestación</th>
                <th className="py-3 px-4">Especialidad</th>
                <th className="py-3 px-4 text-right">Arancel</th>
                <th className="py-3 px-4 text-center">Descuento</th>
                <th className="py-3 px-4 text-right">Total</th>
                <th className="py-3 px-4 text-center">Estado</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 font-medium">
              {items.map((item) => {
                const badge = getItemStatusBadge(item.status)
                const isEditingThisDiscount = editingDiscountItemId === item.id
                const isLoadingThis = loadingItemId === item.id

                return (
                  <tr
                    key={item.id}
                    className={`hover:bg-blue-50/30 transition-colors ${
                      isLoadingThis ? 'opacity-50 pointer-events-none' : ''
                    }`}
                  >
                    {/* 1. Pieza / Cara / Área */}
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-gray-100 text-gray-800 font-bold text-xs">
                        {formatItemAnatomy(item)}
                      </span>
                    </td>

                    {/* 2. Prestación */}
                    <td className="py-3.5 px-4 max-w-xs">
                      <div className="font-bold text-gray-900 text-xs">{item.procedure_name}</div>
                      {item.notes && (
                        <div className="text-[11px] text-gray-400 italic line-clamp-1 mt-0.5">{item.notes}</div>
                      )}
                    </td>

                    {/* 3. Especialidad / Categoría */}
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className="text-gray-500 text-[11px]">
                        {CATEGORY_LABELS[item.category] || item.category}
                      </span>
                    </td>

                    {/* 4. Arancel Base */}
                    <td className="py-3.5 px-4 text-right whitespace-nowrap font-semibold text-gray-700">
                      {formatCurrency(item.price)}
                    </td>

                    {/* 5. Descuento */}
                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      {isEditingThisDiscount ? (
                        <div className="inline-flex items-center gap-1 bg-white p-1 rounded-lg border border-blue-300 shadow-sm">
                          <select
                            value={discountType}
                            onChange={(e) => setDiscountType(e.target.value as 'percent' | 'amount')}
                            className="text-[11px] font-bold border-none bg-gray-50 rounded px-1 py-0.5"
                          >
                            <option value="percent">%</option>
                            <option value="amount">$</option>
                          </select>
                          <input
                            type="number"
                            min="0"
                            max={discountType === 'percent' ? 100 : item.price}
                            value={discountValue}
                            onChange={(e) => setDiscountValue(e.target.value)}
                            className="w-14 text-center text-xs font-bold border border-gray-200 rounded px-1 py-0.5"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveDiscount(item)}
                            className="px-2 py-0.5 text-[11px] font-black bg-blue-600 text-white rounded hover:bg-blue-700"
                          >
                            ✓
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingDiscountItemId(null)}
                            className="px-1.5 py-0.5 text-[11px] text-gray-500 hover:text-gray-700"
                          >
                            ✕
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleStartEditDiscount(item)}
                          disabled={disabled || item.status === 'completed'}
                          title="Hacer clic para editar descuento"
                          className="group inline-flex items-center gap-1 px-2 py-0.5 rounded-md hover:bg-gray-100 transition text-[11px]"
                        >
                          {item.discount_amount > 0 ? (
                            <span className="font-bold text-amber-600">
                              {item.discount_percent}% (-{formatCurrency(item.discount_amount)})
                            </span>
                          ) : (
                            <span className="text-gray-400 group-hover:text-blue-600">0%</span>
                          )}
                          <Percent className="w-2.5 h-2.5 text-gray-400 group-hover:text-blue-600" />
                        </button>
                      )}
                    </td>

                    {/* 6. Precio Final */}
                    <td className="py-3.5 px-4 text-right whitespace-nowrap font-black text-gray-900">
                      {formatCurrency(item.final_price)}
                    </td>

                    {/* 7. Estado (Con integración a Evolución Clínica) */}
                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold border ${badge.bgClass}`}
                        >
                          {badge.label}
                        </span>

                        {/* Botón rápido de Evolución si está pendiente */}
                        {item.status === 'pending' && onEvolveItem && (
                          <button
                            type="button"
                            onClick={() => onEvolveItem(item, plan)}
                            disabled={disabled}
                            title="Evolucionar clínicamente (S4)"
                            className="p-1 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 transition flex items-center gap-1 text-[10px] font-bold"
                          >
                            <Stethoscope className="w-3 h-3" />
                            Evolucionar
                          </button>
                        )}
                      </div>
                    </td>

                    {/* 8. Acciones */}
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {item.status !== 'completed' && (
                          <div className="dropdown dropdown-end">
                            <button
                              type="button"
                              tabIndex={0}
                              className="p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-gray-600"
                              disabled={disabled}
                              title="Opciones de estado"
                            >
                              <MoreVertical className="w-3.5 h-3.5" />
                            </button>
                            <ul
                              tabIndex={0}
                              className="dropdown-content menu p-1 shadow-lg bg-white rounded-xl border border-gray-100 w-36 z-50 text-xs font-semibold"
                            >
                              {item.status === 'cancelled' ? (
                                <li>
                                  <button
                                    type="button"
                                    onClick={() => handleStatusChange(item.id, 'pending')}
                                    className="text-gray-700 hover:bg-gray-50 flex items-center gap-1.5"
                                  >
                                    <Clock className="w-3.5 h-3.5 text-blue-600" /> Reactivar
                                  </button>
                                </li>
                              ) : (
                                <li>
                                  <button
                                    type="button"
                                    onClick={() => handleStatusChange(item.id, 'cancelled')}
                                    className="text-gray-500 hover:bg-gray-50 flex items-center gap-1.5"
                                  >
                                    <XCircle className="w-3.5 h-3.5" /> Cancelar
                                  </button>
                                </li>
                              )}
                            </ul>
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => handleDelete(item.id)}
                          disabled={disabled || item.status === 'completed'}
                          title={item.status === 'completed' ? 'No se puede eliminar una prestación ya realizada' : 'Eliminar prestación'}
                          className={`p-1.5 rounded-lg transition ${
                            item.status === 'completed'
                              ? 'text-gray-200 cursor-not-allowed'
                              : 'text-gray-400 hover:text-red-600 hover:bg-red-50'
                          }`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
