import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import {
  calculatePlanFinancials as rootFinancials,
  getInternalSurface as rootInternalSurface,
  type TreatmentPlan,
  type TreatmentPlanItem,
} from '@/types/treatment'
import {
  calculatePlanFinancials, getInternalSurface, validateItemPricing, computeItemPricing,
  validateProcedureClinicalRules, formatItemAnatomy, getItemStatusBadge, formatCurrency,
} from './treatmentPlanHelpers'
import TreatmentFinancialSummary from './TreatmentFinancialSummary'

// Synthetic public-contract fixtures; never used as live patient or catalog data.
function item(id: string, status: TreatmentPlanItem['status']): TreatmentPlanItem {
  return {
    id, plan_id: 'plan-test', procedure_id: 'procedure-test', procedure_name: 'Restauración de prueba',
    category: 'operatoria', area_type: 'surface', tooth_number: 16, surfaces: ['O', 'M'],
    price: 100, discount_percent: 10, discount_amount: 10, final_price: 90, status,
  }
}
function plan(items = [item('1', 'completed'), item('2', 'pending')], paid = 40): TreatmentPlan {
  return {
    id: 'plan-test', tenant_id: 'tenant-test', patient_id: 'patient-test', name: 'Plan de prueba',
    status: 'in_progress', is_primary: true, items, ...calculatePlanFinancials(items, paid),
  }
}

afterEach(cleanup)

describe('budget helper public contracts', () => {
  it('reexports the ROOT engine and anatomy helper without replacing them', () => {
    expect(calculatePlanFinancials).toBe(rootFinancials)
    expect(getInternalSurface).toBe(rootInternalSurface)
    expect(getInternalSurface(1)).toBe('P')
    expect(getInternalSurface(3, true)).toBe('CL')
  })

  it('excludes cancellation only from progress: three completed plus one cancelled is 100%', () => {
    const items = [item('1', 'completed'), item('2', 'completed'), item('3', 'completed'), item('4', 'cancelled')]
    const before = structuredClone(items)
    expect(calculatePlanFinancials(items, 50)).toEqual({
      subtotal: 400, total_discount: 40, total: 360, total_completed: 270,
      total_paid: 50, balance: 310, progress_percent: 100,
    })
    expect(items).toEqual(before)
  })

  it('preserves pending amounts, empty defaults, and overpayment without negative balance', () => {
    const items = [item('1', 'completed'), item('2', 'pending')]
    const before = structuredClone(items)
    expect(calculatePlanFinancials(items, 40)).toEqual({
      subtotal: 200, total_discount: 20, total: 180, total_completed: 90,
      total_paid: 40, balance: 140, progress_percent: 50,
    })
    expect(calculatePlanFinancials(items, 200)).toEqual({
      subtotal: 200, total_discount: 20, total: 180, total_completed: 90,
      total_paid: 200, balance: 0, progress_percent: 50,
    })
    expect(calculatePlanFinancials([])).toEqual({
      subtotal: 0, total_discount: 0, total: 0, total_completed: 0,
      total_paid: 0, balance: 0, progress_percent: 0,
    })
    expect(items).toEqual(before)
  })

  it('accepts zero/full discounts, rounds percentages, and gives a custom amount precedence', () => {
    for (const percent of [0, 100]) {
      expect(validateItemPricing(100, percent)).toEqual({
        valid: true, price: 100, discount_percent: percent, discount_amount: percent, final_price: 100 - percent,
      })
    }
    expect(validateItemPricing(0, 0, 0)).toEqual({
      valid: true, price: 0, discount_percent: 0, discount_amount: 0, final_price: 0,
    })
    expect(computeItemPricing(35, 15)).toEqual({ price: 35, discount_percent: 15, discount_amount: 5.25, final_price: 29.75 })
    expect(computeItemPricing(100, 99, 25)).toEqual({ price: 100, discount_percent: 25, discount_amount: 25, final_price: 75 })
  })

  it.each([
    [-1, 0, undefined, 'El arancel base debe ser un número mayor o igual a 0.'],
    [NaN, 0, undefined, 'El arancel base debe ser un número mayor o igual a 0.'],
    [100, -1, undefined, 'El porcentaje de descuento debe estar entre 0% y 100%.'],
    [100, 101, undefined, 'El porcentaje de descuento debe estar entre 0% y 100%.'],
    [100, 0, -1, 'El monto de descuento no puede ser negativo.'],
    [100, 0, NaN, 'El monto de descuento no puede ser negativo.'],
    [100, 0, 101, 'El monto de descuento no puede ser mayor que el arancel base.'],
  ])('rejects pricing (%s, %s, %s) with the exact public result', (price, percent, amount, error) => {
    const safePrice = Number.isNaN(price) || price < 0 ? 0 : price
    expect(validateItemPricing(price, percent, amount)).toEqual({
      valid: false, error, price: safePrice, discount_percent: 0, discount_amount: 0, final_price: safePrice,
    })
  })

  it('requires the catalog-declared tooth and surfaces, without mutating selection', () => {
    const rules = { requires_tooth: true, requires_surfaces: true, area_type: 'surface' as const, tooth_number: 16, surfaces: ['O' as const] }
    const before = structuredClone(rules)
    expect(validateProcedureClinicalRules(rules)).toEqual({ valid: true })
    expect(validateProcedureClinicalRules({ ...rules, area_type: 'arch' })).toEqual({ valid: false,
      error: 'Esta prestación requiere asociarse a un diente FDI específico y no puede aplicarse a arcada, sextante o boca general.' })
    expect(validateProcedureClinicalRules({ ...rules, tooth_number: null })).toEqual({ valid: false,
      error: 'Esta prestación requiere especificar una pieza dental (notación FDI).' })
    expect(validateProcedureClinicalRules({ ...rules, area_type: 'tooth' })).toEqual({ valid: false,
      error: 'Esta prestación requiere asociarse a superficies/caras dentales (área surface).' })
    expect(validateProcedureClinicalRules({ ...rules, surfaces: [] })).toEqual({ valid: false,
      error: 'Esta prestación requiere seleccionar al menos una cara anatómica (V, M, D, O, P, L) en superficies/caras dentales.' })
    expect(rules).toEqual(before)
  })

  it('enforces exclusive arch, sextant and general catalog selection', () => {
    const arch = { applies_to_arch: true, area_type: 'arch' as const }
    for (const area_value of ['AS', 'AI']) expect(validateProcedureClinicalRules({ ...arch, area_value })).toEqual({ valid: true })
    expect(validateProcedureClinicalRules({ ...arch, area_value: 'S1' })).toEqual({ valid: false,
      error: 'Debe seleccionar una arcada válida (AS: Superior, AI: Inferior).' })
    expect(validateProcedureClinicalRules({ ...arch, area_type: 'tooth' })).toEqual({ valid: false,
      error: 'Esta prestación está configurada para aplicarse a una arcada completa (AS o AI), no a piezas individuales o sextantes.' })
    const sextant = { applies_to_sextant: true, area_type: 'sextant' as const }
    for (const area_value of ['S1', 'S2', 'S3', 'S4', 'S5', 'S6']) expect(validateProcedureClinicalRules({ ...sextant, area_value })).toEqual({ valid: true })
    expect(validateProcedureClinicalRules({ ...sextant, area_value: 'S7' })).toEqual({ valid: false,
      error: 'Debe seleccionar un sextante válido (S1 a S6).' })
    expect(validateProcedureClinicalRules({ ...sextant, area_type: 'arch' })).toEqual({ valid: false,
      error: 'Esta prestación está configurada para aplicarse por sextante clínico (S1 a S6), no a piezas individuales ni arcadas.' })
    expect(validateProcedureClinicalRules({ area_type: 'general' })).toEqual({ valid: true })
    expect(validateProcedureClinicalRules({ area_type: 'tooth' })).toEqual({ valid: false,
      error: 'Esta prestación es de alcance clínico general (boca completa).' })
  })

  it('preserves public anatomy, status and currency presentation', () => {
    expect(formatItemAnatomy(item('1', 'pending'))).toBe('P. 16 (O, M)')
    expect(formatItemAnatomy({ area_type: 'tooth' })).toBe('Pieza no especificada')
    expect(formatItemAnatomy({ area_type: 'sextant', area_value: 'S1' })).toBe('S1 (Sup. Der. Post.)')
    expect(formatItemAnatomy({ area_type: 'arch', area_value: 'AI' })).toBe('Arcada Inferior (AI)')
    expect(formatItemAnatomy({ area_type: 'general' })).toBe('Boca completa / General')
    for (const [status, label, color] of [
      ['pending', 'Pendiente', 'red'], ['completed', 'Realizado', 'blue'], ['cancelled', 'Cancelado', 'gray'],
    ] as const) {
      expect(getItemStatusBadge(status)).toEqual({ label,
        bgClass: `bg-${color}-${color === 'gray' ? '100' : '50'} text-${color}-${color === 'gray' ? '500' : '700'} border-${color}-200`,
        textClass: `text-${color}-${color === 'gray' ? '500' : '700'}`, borderClass: `border-${color}-200`,
      })
    }
    expect(formatCurrency(1234.5)).toBe(new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 }).format(1234.5))
  })
})

describe('TreatmentFinancialSummary public presentation', () => {
  it('renders supplied amounts and progress without recalculating or mutating props', () => {
    const input = { ...plan(), subtotal: 123, total_discount: 7, total: 116, total_completed: 55, total_paid: 22, balance: 94, progress_percent: 37 }
    const before = structuredClone(input)
    render(<TreatmentFinancialSummary plan={input} />)
    for (const label of ['Resumen Financiero del Plan', 'Total Presupuestado', 'Total Realizado', 'Total Pagado', 'Saldo Pendiente', 'Avance Clínico', '37%', '1 de 2 prestaciones realizadas', 'Por cobrar al paciente']) {
      expect(screen.getByText(label)).toBeInTheDocument()
    }
    for (const amount of [116, 55, 22, 94]) expect(screen.getByText(formatCurrency(amount))).toBeInTheDocument()
    expect(screen.getByText(`Subtotal: ${formatCurrency(123)}`)).toBeInTheDocument()
    expect(screen.getByText(`(-${formatCurrency(7)})`)).toBeInTheDocument()
    expect(input).toEqual(before)
  })

  it('displays chosen cancelled progress, fully-paid and empty states', () => {
    const input = plan([item('1', 'completed'), item('2', 'completed'), item('3', 'completed'), item('4', 'cancelled')], 400)
    const { rerender } = render(<TreatmentFinancialSummary plan={input} />)
    expect(screen.getByText('100%')).toBeInTheDocument()
    expect(screen.getByText('3 de 3 prestaciones realizadas')).toBeInTheDocument()
    expect(screen.queryByText('3 de 4 prestaciones realizadas')).not.toBeInTheDocument()
    expect(screen.getByText('✓ Plan pagado por completo')).toBeInTheDocument()
    rerender(<TreatmentFinancialSummary plan={plan([item('1', 'cancelled')], 0)} />)
    expect(screen.getByText('0%')).toBeInTheDocument()
    expect(screen.getByText('0 de 0 prestaciones realizadas')).toBeInTheDocument()
    expect(screen.getAllByText(formatCurrency(90))).toHaveLength(2)
    rerender(<TreatmentFinancialSummary plan={plan([], 0)} />)
    expect(screen.getByText('0%')).toBeInTheDocument()
    expect(screen.getByText('Sin prestaciones registradas')).toBeInTheDocument()
    expect(screen.queryByText('✓ Plan pagado por completo')).not.toBeInTheDocument()
    expect(screen.queryByText(/\(-/)).not.toBeInTheDocument()
  })

  it('emits an absolute payment total, awaits completion, and does not mutate plan', async () => {
    const input = plan()
    const before = structuredClone(input)
    let finish!: () => void
    const onUpdatePayment = vi.fn(() => new Promise<void>((resolve) => { finish = resolve }))
    render(<TreatmentFinancialSummary plan={input} onUpdatePayment={onUpdatePayment} />)
    fireEvent.click(screen.getByRole('button', { name: 'Registrar Abono / Pago' }))
    expect(screen.getByRole('spinbutton')).toHaveValue(40)
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '65.25' } })
    fireEvent.click(screen.getByRole('button', { name: 'OK' }))
    expect(onUpdatePayment).toHaveBeenCalledExactlyOnceWith(65.25)
    expect(screen.getByRole('button', { name: '...' })).toBeDisabled()
    finish()
    await waitFor(() => expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument())
    expect(input).toEqual(before)
  })

  it('cancels edits without callback and resets the input on reopening', () => {
    const onUpdatePayment = vi.fn()
    render(<TreatmentFinancialSummary plan={plan()} onUpdatePayment={onUpdatePayment} />)
    fireEvent.click(screen.getByRole('button', { name: 'Registrar Abono / Pago' }))
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '99' } })
    fireEvent.click(screen.getByRole('button', { name: '✕' }))
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument()
    expect(onUpdatePayment).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Registrar Abono / Pago' }))
    expect(screen.getByRole('spinbutton')).toHaveValue(40)
  })
})
