'use client'

import React, { useEffect, useRef, useState } from 'react'
import {
  FileText,
  Plus,
  Star,
  CheckCircle2,
  Trash2,
  AlertCircle,
  FolderPlus,
} from 'lucide-react'
import {
  TreatmentPlan,
  TreatmentPlanItem,
  TreatmentPlanItemStatus,
  DentalAreaType,
  ToothSurface,
  ProcedureCategory,
} from '@/types/treatment'
import TreatmentFinancialSummary from './TreatmentFinancialSummary'
import TreatmentPlanItemsTable from './TreatmentPlanItemsTable'
import AddTreatmentItemModal from './AddTreatmentItemModal'
import {
  calculatePlanFinancials,
  computeItemPricing,
  TreatmentPlanEvolutionContract,
  DentalCatalogItem,
} from './treatmentPlanHelpers'
import {
  createTreatmentPlan,
  addPlanItem,
  updateItemDiscount,
  updateItemStatus,
  deletePlanItem,
  deleteTreatmentPlan,
  setPrimaryPlan,
  recordPlanPayment,
} from '@/app/(tenant)/[slug]/odontology/treatments/actions'

interface TreatmentPlanManagerProps extends TreatmentPlanEvolutionContract {
  initialPlans?: TreatmentPlan[]
  initialActivePlanId?: string
  patientId: string
  slug?: string
  catalogProcedures?: DentalCatalogItem[]
  isReadOnly?: boolean
  onActivePlanChange?: (plan: TreatmentPlan | null) => void
  onActivePlanUpdate?: (plan: TreatmentPlan | null) => void
}

export default function TreatmentPlanManager({
  initialPlans = [],
  initialActivePlanId,
  patientId,
  slug,
  catalogProcedures,
  onEvolveItem,
  isReadOnly = false,
  onActivePlanChange,
  onActivePlanUpdate,
}: TreatmentPlanManagerProps) {
  // Inicializamos estrictamente con los planes persistidos reales sin inventar datos clínicos ficticios
  const [plans, setPlans] = useState<TreatmentPlan[]>(() => initialPlans)

  const [activePlanId, setActivePlanId] = useState<string>(() => {
    if (initialActivePlanId && initialPlans.some((p) => p.id === initialActivePlanId)) {
      return initialActivePlanId
    }
    const primary = initialPlans.find((p) => p.is_primary)
    return primary ? primary.id : initialPlans[0]?.id || ''
  })

  const [isAddItemModalOpen, setIsAddItemModalOpen] = useState(false)
  const [isCreatePlanModalOpen, setIsCreatePlanModalOpen] = useState(false)
  const [newPlanName, setNewPlanName] = useState('Plan Principal')
  const [newPlanSpecialty, setNewPlanSpecialty] = useState('')
  const [newPlanIsPrimary, setNewPlanIsPrimary] = useState(() => initialPlans.length === 0)
  const [isCreatingPlan, setIsCreatingPlan] = useState(false)
  const [createPlanError, setCreatePlanError] = useState<string | null>(null)

  // Notificaciones honestas de éxito o error
  const [feedback, setFeedback] = useState<{ message: string; type: 'success' | 'error' } | null>(null)

  const activePlan = plans.find((p) => p.id === activePlanId) || plans[0]

  const onActivePlanChangeRef = useRef(onActivePlanChange)
  useEffect(() => {
    onActivePlanChangeRef.current = onActivePlanChange
  }, [onActivePlanChange])

  const resolvedActivePlanId = activePlan?.id ?? null
  useEffect(() => {
    onActivePlanChangeRef.current?.(activePlan ?? null)
  }, [resolvedActivePlanId])

  const onActivePlanUpdateRef = useRef(onActivePlanUpdate)
  useEffect(() => {
    onActivePlanUpdateRef.current = onActivePlanUpdate
  }, [onActivePlanUpdate])

  useEffect(() => {
    onActivePlanUpdateRef.current?.(activePlan ?? null)
  }, [activePlan])

  const showFeedback = (message: string, type: 'success' | 'error' = 'success') => {
    setFeedback({ message, type })
    setTimeout(() => setFeedback(null), 4000)
  }

  // Helper para recalcular el plan en memoria
  const updatePlanInMemory = (planId: string, updatedItems: TreatmentPlanItem[], totalPaid?: number) => {
    setPlans((prevPlans) =>
      prevPlans.map((p) => {
        if (p.id !== planId) return p
        const effectivePaid = totalPaid !== undefined ? totalPaid : p.total_paid
        const financials = calculatePlanFinancials(updatedItems, effectivePaid)
        return {
          ...p,
          items: updatedItems,
          ...financials,
        }
      })
    )
  }

  // 1. Crear nuevo plan
  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault()
    setCreatePlanError(null)
    if (!newPlanName.trim()) return

    setIsCreatingPlan(true)
    try {
      let createdPlan: TreatmentPlan

      if (slug && patientId) {
        createdPlan = await createTreatmentPlan({
          slug,
          patientId,
          name: newPlanName.trim(),
          isPrimary: newPlanIsPrimary,
          specialty: newPlanSpecialty || null,
        })
      } else {
        // En modo preview o test sin slug
        createdPlan = {
          id: `plan-${Date.now()}`,
          tenant_id: 'local-tenant',
          patient_id: patientId,
          name: newPlanName.trim(),
          status: 'draft',
          is_primary: newPlanIsPrimary,
          specialty: newPlanSpecialty || null,
          items: [],
          subtotal: 0,
          total_discount: 0,
          total: 0,
          total_completed: 0,
          total_paid: 0,
          balance: 0,
          progress_percent: 0,
        }
      }

      setPlans((prev) => {
        let updated = prev
        if (createdPlan.is_primary) {
          updated = updated.map((p) => ({ ...p, is_primary: false }))
        }
        return [...updated, createdPlan]
      })

      setActivePlanId(createdPlan.id)
      setIsCreatePlanModalOpen(false)
      setNewPlanName('')
      setNewPlanSpecialty('')
      setNewPlanIsPrimary(false)
      setCreatePlanError(null)
      showFeedback('Plan de tratamiento creado exitosamente', 'success')
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Error al crear el plan'
      setCreatePlanError(errMsg)
      showFeedback(errMsg, 'error')
    } finally {
      setIsCreatingPlan(false)
    }
  }

  // 2. Agregar ítem (utilizando el ID persistido devuelto por el servidor)
  const handleAddItem = async (itemData: {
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
  }) => {
    if (!activePlan) return

    try {
      let persistedItem: TreatmentPlanItem

      if (slug) {
        persistedItem = await addPlanItem(activePlan.id, itemData, slug)
      } else {
        const pricing = computeItemPricing(itemData.price, itemData.discount_percent, itemData.discount_amount)
        persistedItem = {
          id: `item-${Date.now()}`,
          plan_id: activePlan.id,
          procedure_id: itemData.procedure_id,
          procedure_name: itemData.procedure_name,
          category: itemData.category,
          tooth_number: itemData.tooth_number,
          surfaces: itemData.surfaces,
          area_type: itemData.area_type,
          area_value: itemData.area_value,
          price: pricing.price,
          discount_percent: pricing.discount_percent,
          discount_amount: pricing.discount_amount,
          final_price: pricing.final_price,
          status: 'pending',
          notes: itemData.notes,
        }
      }

      // Se guardan los ítems usando el ID real persistido en la base de datos
      const updatedItems = [...activePlan.items, persistedItem]
      updatePlanInMemory(activePlan.id, updatedItems)
      showFeedback('Prestación agregada al presupuesto con éxito', 'success')
    } catch (err: unknown) {
      showFeedback(err instanceof Error ? err.message : 'Error al guardar la prestación', 'error')
      throw err // Re-throw para que el modal maneje el error sin cerrarse silenciosamente
    }
  }

  // 3. Modificar descuento
  const handleUpdateDiscount = async (itemId: string, discountPercent: number, customDiscountAmount?: number) => {
    if (!activePlan) return
    const prevItems = activePlan.items

    try {
      let updatedItem: TreatmentPlanItem

      if (slug) {
        updatedItem = await updateItemDiscount(itemId, discountPercent, customDiscountAmount, slug)
      } else {
        const existing = activePlan.items.find((i) => i.id === itemId)
        if (!existing) return
        const pricing = computeItemPricing(existing.price, discountPercent, customDiscountAmount)
        updatedItem = {
          ...existing,
          discount_percent: pricing.discount_percent,
          discount_amount: pricing.discount_amount,
          final_price: pricing.final_price,
        }
      }

      const updatedItems = activePlan.items.map((i) => (i.id === itemId ? updatedItem : i))
      updatePlanInMemory(activePlan.id, updatedItems)
      showFeedback('Descuento actualizado', 'success')
    } catch (err: unknown) {
      // Revertir a los ítems anteriores si falla
      updatePlanInMemory(activePlan.id, prevItems)
      showFeedback(err instanceof Error ? err.message : 'Error al actualizar descuento', 'error')
    }
  }

  // 4. Modificar estado (sólo pending <-> cancelled directamente; completed via evolución clínica)
  const handleUpdateStatus = async (itemId: string, newStatus: TreatmentPlanItemStatus) => {
    if (!activePlan) return
    const prevItems = activePlan.items

    try {
      let updatedItem: TreatmentPlanItem

      if (slug) {
        updatedItem = await updateItemStatus(itemId, newStatus, undefined, slug)
      } else {
        const existing = activePlan.items.find((i) => i.id === itemId)
        if (!existing) return
        updatedItem = {
          ...existing,
          status: newStatus,
          completed_at: newStatus === 'completed' ? new Date().toISOString() : null,
        }
      }

      const updatedItems = activePlan.items.map((i) => (i.id === itemId ? updatedItem : i))
      updatePlanInMemory(activePlan.id, updatedItems)
      showFeedback(`Estado de la prestación actualizado a ${newStatus === 'cancelled' ? 'Cancelado' : 'Pendiente'}`, 'success')
    } catch (err: unknown) {
      updatePlanInMemory(activePlan.id, prevItems)
      showFeedback(err instanceof Error ? err.message : 'Error al actualizar estado', 'error')
    }
  }

  // 5. Eliminar ítem
  const handleDeleteItem = async (itemId: string) => {
    if (!activePlan) return
    const prevItems = activePlan.items

    try {
      if (slug) {
        await deletePlanItem(itemId, slug)
      }

      const updatedItems = activePlan.items.filter((item) => item.id !== itemId)
      updatePlanInMemory(activePlan.id, updatedItems)
      showFeedback('Prestación eliminada del plan', 'success')
    } catch (err: unknown) {
      updatePlanInMemory(activePlan.id, prevItems)
      showFeedback(err instanceof Error ? err.message : 'Error al eliminar prestación', 'error')
    }
  }

  // 6. Registrar pago / abono
  const handleUpdatePayment = async (newTotalPaid: number) => {
    if (!activePlan) return
    const prevPaid = activePlan.total_paid

    try {
      if (slug) {
        await recordPlanPayment(activePlan.id, newTotalPaid, slug)
      }

      updatePlanInMemory(activePlan.id, activePlan.items, newTotalPaid)
      showFeedback('Pago / Abono registrado exitosamente', 'success')
    } catch (err: unknown) {
      updatePlanInMemory(activePlan.id, activePlan.items, prevPaid)
      showFeedback(err instanceof Error ? err.message : 'Error al registrar pago', 'error')
    }
  }

  // 7. Establecer plan como principal
  const handleSetPrimary = async (planId: string) => {
    const prevPlans = plans
    try {
      if (slug) {
        await setPrimaryPlan(planId, patientId, slug)
      }

      setPlans((prev) => prev.map((p) => ({ ...p, is_primary: p.id === planId })))
      showFeedback('Plan establecido como Principal', 'success')
    } catch (err: unknown) {
      setPlans(prevPlans)
      showFeedback(err instanceof Error ? err.message : 'Error al cambiar plan principal', 'error')
    }
  }

  // 8. Eliminar plan
  const handleDeletePlan = async (planId: string) => {
    if (plans.length <= 1) {
      alert('No se puede eliminar el único plan de tratamiento del paciente.')
      return
    }
    if (!window.confirm('¿Deseas eliminar este plan de tratamiento y todas sus prestaciones?')) return

    const prevPlans = plans
    try {
      if (slug) {
        await deleteTreatmentPlan(planId, slug)
      }

      const remainingPlans = plans.filter((p) => p.id !== planId)
      setPlans(remainingPlans)
      setActivePlanId(remainingPlans[0].id)
      showFeedback('Plan de tratamiento eliminado', 'success')
    } catch (err: unknown) {
      setPlans(prevPlans)
      showFeedback(err instanceof Error ? err.message : 'Error al eliminar plan', 'error')
    }
  }

  // Renderizado del estado vacío genuino si el paciente no tiene planes creados
  if (plans.length === 0) {
    return (
      <div className="relative">
        {/* Toast Feedback Honesto en Estado Vacío */}
        {feedback && (
          <div
            role="alert"
            className={`fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-2xl shadow-xl flex items-center gap-2 text-xs font-bold animate-in fade-in slide-in-from-bottom-2 ${
              feedback.type === 'error'
                ? 'bg-red-900 text-white border border-red-700'
                : 'bg-gray-900 text-white'
            }`}
          >
            {feedback.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-red-300 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
        )}

        <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-12 text-center max-w-lg mx-auto">
          <div className="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-4">
            <FolderPlus className="w-8 h-8" />
          </div>
          <h3 className="text-base font-black text-gray-900 tracking-tight">Sin Planes de Tratamiento</h3>
          <p className="text-xs text-gray-500 mt-1 mb-6 leading-relaxed">
            Este paciente aún no tiene presupuestos o planes de tratamiento registrados. Podés crear un Plan Principal para comenzar a agregar prestaciones.
          </p>
          <button
            type="button"
            onClick={() => {
              setCreatePlanError(null)
              setIsCreatePlanModalOpen(true)
            }}
            disabled={isReadOnly}
            className="btn btn-primary rounded-xl font-black bg-blue-600 hover:bg-blue-700 text-white border-none shadow-md shadow-blue-100 px-5"
          >
            <Plus className="w-4 h-4 mr-1.5" />
            Crear Primer Plan
          </button>

          {/* Modal para Crear Primer Plan */}
          {isCreatePlanModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/40 backdrop-blur-xs animate-in fade-in">
              <div className="bg-white rounded-3xl border border-gray-100 shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 text-left">
                <div className="flex items-center justify-between p-5 border-b border-gray-100 bg-gray-50/70">
                  <h4 className="text-sm font-black text-gray-900">Crear Plan de Tratamiento</h4>
                  <button
                    type="button"
                    onClick={() => {
                      setCreatePlanError(null)
                      setIsCreatePlanModalOpen(false)
                    }}
                    className="text-gray-400 hover:text-gray-600"
                  >
                    ✕
                  </button>
                </div>
                <form onSubmit={handleCreatePlan} className="p-6 space-y-4">
                  {createPlanError && (
                    <div
                      role="alert"
                      className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-bold flex items-center gap-2"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{createPlanError}</span>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Nombre del Plan</label>
                    <input
                      type="text"
                      required
                      placeholder="Ej. Plan Principal, Ortodoncia..."
                      value={newPlanName}
                      onChange={(e) => setNewPlanName(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-bold border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Especialidad (Opcional)</label>
                    <input
                      type="text"
                      placeholder="Ej. Integral, Endodoncia, Prótesis..."
                      value={newPlanSpecialty}
                      onChange={(e) => setNewPlanSpecialty(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="checkbox"
                      id="first-plan-primary"
                      checked={newPlanIsPrimary}
                      onChange={(e) => setNewPlanIsPrimary(e.target.checked)}
                      className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                    />
                    <label htmlFor="first-plan-primary" className="text-xs font-semibold text-gray-700">
                      Establecer como Plan Principal del paciente
                    </label>
                  </div>

                  <div className="flex justify-end gap-2 pt-4 border-t border-gray-100">
                    <button
                      type="button"
                      onClick={() => {
                        setCreatePlanError(null)
                        setIsCreatePlanModalOpen(false)
                      }}
                      className="px-4 py-2 text-xs font-bold text-gray-600 hover:bg-gray-100 rounded-xl"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={isCreatingPlan}
                      className="px-5 py-2 text-xs font-black bg-blue-600 hover:bg-blue-700 text-white rounded-xl shadow-md shadow-blue-100"
                    >
                      {isCreatingPlan ? 'Creando...' : 'Crear Plan'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Toast Feedback Honesto */}
      {feedback && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-2xl shadow-xl flex items-center gap-2 text-xs font-bold animate-in fade-in slide-in-from-bottom-2 ${
            feedback.type === 'error'
              ? 'bg-red-900 text-white border border-red-700'
              : 'bg-gray-900 text-white'
          }`}
        >
          {feedback.type === 'error' ? (
            <AlertCircle className="w-4 h-4 text-red-300 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Tabs de Planes de Tratamiento (Estilo Dentalink) */}
      <div className="flex items-center justify-between border-b border-gray-200 pb-3 gap-3 overflow-x-auto">
        <div className="flex items-center gap-2">
          {plans.map((p) => {
            const isActive = p.id === activePlan?.id
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setActivePlanId(p.id)}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black transition whitespace-nowrap ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-md shadow-blue-100'
                    : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{p.name}</span>
                {p.is_primary && (
                  <span
                    className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[10px] font-black uppercase ${
                      isActive ? 'bg-blue-800 text-blue-100' : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    <Star className="w-2.5 h-2.5 fill-current" /> Principal
                  </span>
                )}
              </button>
            )
          })}

          {!isReadOnly && (
            <button
              type="button"
              onClick={() => setIsCreatePlanModalOpen(true)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-blue-600 bg-blue-50 hover:bg-blue-100 transition whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Nuevo Plan
            </button>
          )}
        </div>

        {/* Acciones del Plan Activo */}
        {activePlan && !isReadOnly && (
          <div className="flex items-center gap-2">
            {!activePlan.is_primary && (
              <button
                type="button"
                onClick={() => handleSetPrimary(activePlan.id)}
                className="btn btn-xs bg-amber-50 text-amber-700 hover:bg-amber-100 border-amber-200 rounded-lg font-bold flex items-center gap-1"
                title="Hacer este plan el principal para presupuestar"
              >
                <Star className="w-3 h-3" /> Hacer Principal
              </button>
            )}

            {plans.length > 1 && (
              <button
                type="button"
                onClick={() => handleDeletePlan(activePlan.id)}
                className="btn btn-xs bg-red-50 text-red-700 hover:bg-red-100 border-red-200 rounded-lg font-bold flex items-center gap-1"
                title="Eliminar este plan"
              >
                <Trash2 className="w-3 h-3" /> Eliminar Plan
              </button>
            )}
          </div>
        )}
      </div>

      {activePlan && (
        <div className="space-y-5 animate-in fade-in">
          {/* Tarjeta Resumen Financiero */}
          <TreatmentFinancialSummary plan={activePlan} onUpdatePayment={handleUpdatePayment} />

          {/* Tabla de Prestaciones Presupuestadas */}
          <TreatmentPlanItemsTable
            plan={activePlan}
            items={activePlan.items}
            onOpenAddItemModal={() => setIsAddItemModalOpen(true)}
            onUpdateDiscount={handleUpdateDiscount}
            onUpdateStatus={handleUpdateStatus}
            onDeleteItem={handleDeleteItem}
            onEvolveItem={onEvolveItem}
            disabled={isReadOnly}
          />
        </div>
      )}

      {/* Modal para Agregar Prestación */}
      <AddTreatmentItemModal
        isOpen={isAddItemModalOpen}
        onClose={() => setIsAddItemModalOpen(false)}
        catalogProcedures={catalogProcedures}
        onAddItem={handleAddItem}
      />

      {/* Modal para Crear Nuevo Plan */}
      {isCreatePlanModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/40 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-3xl border border-gray-100 shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95">
            <div className="flex items-center justify-between p-5 border-b border-gray-100 bg-gray-50/70">
              <h4 className="text-sm font-black text-gray-900">Crear Nuevo Plan de Tratamiento</h4>
              <button
                type="button"
                onClick={() => {
                  setCreatePlanError(null)
                  setIsCreatePlanModalOpen(false)
                }}
                className="text-gray-400 hover:text-gray-600"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleCreatePlan} className="p-6 space-y-4">
              {createPlanError && (
                <div
                  role="alert"
                  className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-bold flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{createPlanError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Nombre del Plan</label>
                <input
                  type="text"
                  required
                  placeholder="Ej. Plan Alternativo, Ortodoncia Invisible..."
                  value={newPlanName}
                  onChange={(e) => setNewPlanName(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-bold border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Especialidad (Opcional)</label>
                <input
                  type="text"
                  placeholder="Ej. Rehabilitación Oral, Endodoncia..."
                  value={newPlanSpecialty}
                  onChange={(e) => setNewPlanSpecialty(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="primary-checkbox"
                  checked={newPlanIsPrimary}
                  onChange={(e) => setNewPlanIsPrimary(e.target.checked)}
                  className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                />
                <label htmlFor="primary-checkbox" className="text-xs font-semibold text-gray-700">
                  Establecer como Plan Principal del paciente
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsCreatePlanModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-gray-600 hover:bg-gray-100 rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isCreatingPlan}
                  className="px-5 py-2 text-xs font-black bg-blue-600 hover:bg-blue-700 text-white rounded-xl shadow-md shadow-blue-100"
                >
                  {isCreatingPlan ? 'Creando...' : 'Crear Plan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
