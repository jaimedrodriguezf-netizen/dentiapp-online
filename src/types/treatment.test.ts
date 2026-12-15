import { describe, expect, it } from 'vitest'
import { calculatePlanFinancials, type TreatmentPlanItem } from './treatment'

function item(id: string, status: TreatmentPlanItem['status']): TreatmentPlanItem {
  return {
    id,
    plan_id: 'plan-1',
    procedure_id: 'procedure-1',
    procedure_name: 'Restauración',
    category: 'operatoria',
    area_type: 'tooth',
    tooth_number: 16,
    surfaces: ['O'],
    price: 100,
    discount_percent: 10,
    discount_amount: 10,
    final_price: 90,
    status,
  }
}

describe('calculatePlanFinancials', () => {
  it('reports 100% for three completed items and one cancelled without removing amounts', () => {
    const items = [item('1', 'completed'), item('2', 'completed'),
      item('3', 'completed'), item('4', 'cancelled')]
    const before = structuredClone(items)
    const result = calculatePlanFinancials(items, 50)

    expect(items).toEqual(before)
    expect(result).toEqual({
      subtotal: 400, total_discount: 40, total: 360, total_completed: 270,
      total_paid: 50, balance: 310, progress_percent: 100,
    })
  })

  it('returns zero progress for all-cancelled items while preserving their amounts', () => {
    const items = [item('1', 'cancelled')]
    const before = structuredClone(items)
    const result = calculatePlanFinancials(items, 20)

    expect(items).toEqual(before)
    expect(result).toEqual({
      subtotal: 100, total_discount: 10, total: 90, total_completed: 0,
      total_paid: 20, balance: 70, progress_percent: 0,
    })
  })

  it('returns zero progress and totals for an empty plan with default payment', () => {
    const items: TreatmentPlanItem[] = []
    const before = structuredClone(items)
    const result = calculatePlanFinancials(items)

    expect(items).toEqual(before)
    expect(result).toEqual({
      subtotal: 0, total_discount: 0, total: 0, total_completed: 0,
      total_paid: 0, balance: 0, progress_percent: 0,
    })
  })

  it('preserves noncancelled totals, discounts, payments and rounded progress', () => {
    const items = [item('1', 'completed'), item('2', 'completed'), item('3', 'pending')]
    const before = structuredClone(items)
    const result = calculatePlanFinancials(items, 40)

    expect(items).toEqual(before)
    expect(result).toEqual({
      subtotal: 300, total_discount: 30, total: 270, total_completed: 180,
      total_paid: 40, balance: 230, progress_percent: 67,
    })
  })
})
