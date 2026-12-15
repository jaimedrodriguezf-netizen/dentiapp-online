'use client'

import React, { useState } from 'react'
import {
  DollarSign,
  CheckCircle2,
  Clock,
  CreditCard,
  Percent,
  PlusCircle,
  TrendingUp,
} from 'lucide-react'
import { TreatmentPlan } from '@/types/treatment'
import { formatCurrency } from './treatmentPlanHelpers'

interface TreatmentFinancialSummaryProps {
  plan: TreatmentPlan
  onUpdatePayment?: (newTotalPaid: number) => Promise<void> | void
}

export default function TreatmentFinancialSummary({
  plan,
  onUpdatePayment,
}: TreatmentFinancialSummaryProps) {
  const [isEditingPayment, setIsEditingPayment] = useState(false)
  const [paymentInput, setPaymentInput] = useState(String(plan.total_paid || 0))
  const [loadingPayment, setLoadingPayment] = useState(false)

  const handleSavePayment = async () => {
    if (!onUpdatePayment) return
    setLoadingPayment(true)
    try {
      const parsed = Math.max(0, parseFloat(paymentInput) || 0)
      await onUpdatePayment(parsed)
      setIsEditingPayment(false)
    } finally {
      setLoadingPayment(false)
    }
  }

  const isFullyPaid = plan.balance === 0 && plan.total > 0
  const hasNoItems = plan.items.length === 0

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-gray-100">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-gray-900 tracking-tight">Resumen Financiero del Plan</h3>
            <p className="text-xs text-gray-500">Cálculo en vivo de aranceles, avances y saldos</p>
          </div>
        </div>

        {/* Barra y Badge de Progreso */}
        <div className="flex items-center gap-3">
          <div className="text-right">
            <span className="text-xs font-semibold text-gray-600">Avance Clínico</span>
            <span className="text-sm font-black text-gray-900 ml-2">{plan.progress_percent}%</span>
          </div>
          <div className="w-28 bg-gray-100 rounded-full h-2.5 overflow-hidden">
            <div
              className="bg-blue-600 h-2.5 rounded-full transition-all duration-500"
              style={{ width: `${plan.progress_percent}%` }}
            />
          </div>
        </div>
      </div>

      {/* Grid de 4 Indicadores Clave */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* 1. Total Presupuestado */}
        <div className="bg-gray-50/80 rounded-xl p-3.5 border border-gray-100/80 relative overflow-hidden">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-500">Total Presupuestado</span>
            <div className="p-1.5 rounded-lg bg-gray-200/60 text-gray-700">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl font-black text-gray-900">{formatCurrency(plan.total)}</div>
          <div className="text-[11px] text-gray-500 mt-1 flex items-center gap-2">
            <span>Subtotal: {formatCurrency(plan.subtotal)}</span>
            {plan.total_discount > 0 && (
              <span className="text-amber-600 font-medium">(-{formatCurrency(plan.total_discount)})</span>
            )}
          </div>
        </div>

        {/* 2. Total Realizado */}
        <div className="bg-blue-50/50 rounded-xl p-3.5 border border-blue-100/80 relative overflow-hidden">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-blue-700">Total Realizado</span>
            <div className="p-1.5 rounded-lg bg-blue-100 text-blue-700">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl font-black text-blue-900">{formatCurrency(plan.total_completed)}</div>
          <div className="text-[11px] text-blue-600 mt-1">
            {plan.items.filter((i) => i.status === 'completed').length} de {plan.items.filter((i) => i.status !== 'cancelled').length} prestaciones realizadas
          </div>
        </div>

        {/* 3. Total Pagado / Abonos */}
        <div className="bg-emerald-50/50 rounded-xl p-3.5 border border-emerald-100/80 relative overflow-hidden">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">Total Pagado</span>
            <div className="p-1.5 rounded-lg bg-emerald-100 text-emerald-700">
              <CreditCard className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl font-black text-emerald-900">{formatCurrency(plan.total_paid)}</div>
          <div className="mt-1">
            {isEditingPayment ? (
              <div className="flex items-center gap-1.5 mt-1">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={paymentInput}
                  onChange={(e) => setPaymentInput(e.target.value)}
                  className="w-24 px-2 py-0.5 text-xs border border-emerald-300 rounded focus:outline-none focus:ring-1 focus:ring-emerald-500 bg-white"
                />
                <button
                  type="button"
                  onClick={handleSavePayment}
                  disabled={loadingPayment}
                  className="px-2 py-0.5 text-[11px] font-bold bg-emerald-600 text-white rounded hover:bg-emerald-700 transition"
                >
                  {loadingPayment ? '...' : 'OK'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditingPayment(false)}
                  className="px-1.5 py-0.5 text-[11px] text-gray-500 hover:text-gray-700"
                >
                  ✕
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setPaymentInput(String(plan.total_paid || 0))
                  setIsEditingPayment(true)
                }}
                className="text-[11px] font-semibold text-emerald-700 hover:underline flex items-center gap-1"
              >
                <PlusCircle className="w-3 h-3" /> Registrar Abono / Pago
              </button>
            )}
          </div>
        </div>

        {/* 4. Saldo Pendiente */}
        <div
          className={`rounded-xl p-3.5 border relative overflow-hidden ${
            isFullyPaid
              ? 'bg-emerald-50/40 border-emerald-200'
              : plan.balance > 0
              ? 'bg-amber-50/60 border-amber-200'
              : 'bg-gray-50 border-gray-100'
          }`}
        >
          <div className="flex items-center justify-between mb-1.5">
            <span
              className={`text-xs font-bold uppercase tracking-wider ${
                isFullyPaid ? 'text-emerald-700' : plan.balance > 0 ? 'text-amber-800' : 'text-gray-500'
              }`}
            >
              Saldo Pendiente
            </span>
            <div
              className={`p-1.5 rounded-lg ${
                isFullyPaid
                  ? 'bg-emerald-100 text-emerald-700'
                  : plan.balance > 0
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-gray-200 text-gray-600'
              }`}
            >
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div
            className={`text-xl font-black ${
              isFullyPaid ? 'text-emerald-800' : plan.balance > 0 ? 'text-amber-900' : 'text-gray-900'
            }`}
          >
            {formatCurrency(plan.balance)}
          </div>
          <div className="text-[11px] mt-1 font-medium">
            {isFullyPaid && <span className="text-emerald-700">✓ Plan pagado por completo</span>}
            {!isFullyPaid && plan.balance > 0 && <span className="text-amber-700">Por cobrar al paciente</span>}
            {hasNoItems && <span className="text-gray-400">Sin prestaciones registradas</span>}
          </div>
        </div>
      </div>
    </div>
  )
}
