import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import {
  validateEvolutionInput,
  createClinicalEvolutionObject,
  applyEvolutionToItems,
  updateToothStatesFromEvolvedItems,
} from './evolutionLogic'
import { EvolveItemModal } from './EvolveItemModal'
import { EvolutionsHistoryList } from './EvolutionsHistoryList'
import { evolveTreatmentItems } from '@/app/(tenant)/[slug]/odontology/evolution/actions'
import { TreatmentPlanItem, ClinicalEvolution, ToothState } from '@/types/treatment'

// Mock de Supabase server client
const mockInsert = vi.fn()
const mockUpdate = vi.fn()
const mockSelect = vi.fn()
const mockEq = vi.fn()
const mockIn = vi.fn()
const mockSingle = vi.fn()

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: { id: 'a0000000-0000-0000-0000-000000000001', email: 'dentist@clinic.com' } },
        error: null,
      })),
    },
    from: vi.fn((table: string) => {
      if (table === 'tenant_members') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({
                data: { tenant_id: 'tenant_abc' },
                error: null,
              }),
            }),
          }),
        }
      }

      if (table === 'treatment_plans') {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({
                data: { id: 'plan_1', tenant_id: 'tenant_abc', patient_id: 'patient_456' },
                error: null,
              }),
            }),
          }),
        }
      }

      if (table === 'treatment_plan_items') {
        return {
          update: mockUpdate.mockReturnValue({
            in: mockIn.mockReturnValue({
              eq: mockEq.mockResolvedValue({ error: null }),
            }),
          }),
        }
      }

      if (table === 'clinical_evolutions') {
        return {
          insert: mockInsert.mockReturnValue({
            select: vi.fn().mockReturnValue({
              single: mockSingle.mockImplementation(async () => ({
                data: {
                  id: 'evo_generated_1',
                  tenant_id: 'tenant_abc',
                  plan_id: 'plan_1',
                  patient_id: 'patient_456',
                  item_ids: ['item_1'],
                  date: '2025-05-10',
                  doctor_id: 'doc_1',
                  doctor_name: 'Dra. Ana López',
                  notes: 'Restauración Oclusal terminada sin novedades',
                  complications: null,
                  materials: 'Composite Z250',
                  signature: null,
                  created_at: new Date().toISOString(),
                },
                error: null,
              })),
            }),
          }),
        }
      }

      return {
        select: mockSelect,
        insert: mockInsert,
        update: mockUpdate,
      }
    }),
  })),
}))

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}))

describe('Clinical Evolution Domain Logic (Spec S4)', () => {
  describe('validateEvolutionInput', () => {
    it('falla cuando faltan campos obligatorios', () => {
      const result = validateEvolutionInput({})
      expect(result.isValid).toBe(false)
      expect(result.errors.planId).toBeDefined()
      expect(result.errors.patientId).toBeDefined()
      expect(result.errors.itemIds).toBeDefined()
      expect(result.errors.notes).toBeDefined()
      expect(result.errors.doctorId).toBeDefined()
      expect(result.errors.doctorName).toBeDefined()
    })

    it('falla si itemIds está vacío', () => {
      const result = validateEvolutionInput({
        planId: 'plan_1',
        patientId: 'patient_1',
        itemIds: [],
        notes: 'Nota válida',
        doctorId: 'doc_1',
        doctorName: 'Dr. House',
      })
      expect(result.isValid).toBe(false)
      expect(result.errors.itemIds).toContain('al menos una prestación')
    })

    it('pasa cuando todos los datos requeridos están presentes', () => {
      const result = validateEvolutionInput({
        planId: 'plan_1',
        patientId: 'patient_1',
        itemIds: ['item_1', 'item_2'],
        notes: 'Resina compuesta fotocurada en pieza 16',
        doctorId: 'doc_1',
        doctorName: 'Dra. Gómez',
        date: '2025-05-10',
      })
      expect(result.isValid).toBe(true)
      expect(Object.keys(result.errors).length).toBe(0)
    })
  })

  describe('createClinicalEvolutionObject', () => {
    it('construye la evolución clínica con los datos y defaults correctos', () => {
      const evo = createClinicalEvolutionObject({
        tenantId: 'tenant_1',
        planId: 'plan_1',
        patientId: 'patient_1',
        itemIds: ['item_1'],
        doctorId: 'doc_1',
        doctorName: 'Dr. Pérez',
        notes: 'Curación temporal',
        materials: 'Eugenol y Óxido de Zinc',
      })

      expect(evo.tenant_id).toBe('tenant_1')
      expect(evo.plan_id).toBe('plan_1')
      expect(evo.patient_id).toBe('patient_1')
      expect(evo.item_ids).toEqual(['item_1'])
      expect(evo.doctor_name).toBe('Dr. Pérez')
      expect(evo.materials).toBe('Eugenol y Óxido de Zinc')
      expect(evo.complications).toBeNull()
      expect(evo.date).toBeDefined()
    })

    it('lanza error si la validación falla', () => {
      expect(() =>
        createClinicalEvolutionObject({
          tenantId: 'tenant_1',
          planId: '',
          patientId: 'patient_1',
          itemIds: [],
          doctorId: 'doc_1',
          doctorName: 'Dr. Pérez',
          notes: '',
        })
      ).toThrow()
    })
  })

  describe('applyEvolutionToItems', () => {
    const mockItems: TreatmentPlanItem[] = [
      {
        id: 'item_1',
        plan_id: 'plan_1',
        procedure_id: 'proc_resina',
        procedure_name: 'Resina Oclusal',
        category: 'operatoria',
        tooth_number: 16,
        surfaces: ['O'],
        area_type: 'surface',
        price: 50,
        discount_percent: 0,
        discount_amount: 0,
        final_price: 50,
        status: 'pending',
      },
      {
        id: 'item_2',
        plan_id: 'plan_1',
        procedure_id: 'proc_limpieza',
        procedure_name: 'Profilaxis General',
        category: 'prevencion',
        area_type: 'general',
        price: 30,
        discount_percent: 0,
        discount_amount: 0,
        final_price: 30,
        status: 'pending',
      },
    ]

    it('marca sólo los ítems evolucionados como completed con fecha y doctor', () => {
      const updated = applyEvolutionToItems(mockItems, ['item_1'], 'Dra. Ana López', '2025-05-10T15:30:00Z')

      expect(updated[0].status).toBe('completed')
      expect(updated[0].completed_at).toBe('2025-05-10T15:30:00Z')
      expect(updated[0].completed_by).toBe('Dra. Ana López')

      // item_2 permanece pending
      expect(updated[1].status).toBe('pending')
      expect(updated[1].completed_at).toBeUndefined()
    })
  })

  describe('updateToothStatesFromEvolvedItems', () => {
    it('actualiza las caras anatómicas trabajadas a estado "completed" (azul) en el Odontograma', () => {
      const initialTeeth: ToothState[] = [
        {
          tooth_number: 16,
          quadrant: 1,
          is_temporary: false,
          surfaces: [
            { surface: 'O', state: 'pending', procedure_id: 'proc_1' },
            { surface: 'M', state: 'lesion', procedure_id: 'proc_2' },
          ],
        },
      ]

      const completedItem: TreatmentPlanItem = {
        id: 'item_1',
        plan_id: 'plan_1',
        procedure_id: 'proc_1',
        procedure_name: 'Resina Simple',
        category: 'operatoria',
        tooth_number: 16,
        surfaces: ['O'],
        area_type: 'surface',
        price: 50,
        discount_percent: 0,
        discount_amount: 0,
        final_price: 50,
        status: 'completed',
      }

      const updatedTeeth = updateToothStatesFromEvolvedItems(initialTeeth, [completedItem])

      const tooth16 = updatedTeeth.find((t) => t.tooth_number === 16)
      expect(tooth16).toBeDefined()
      const oclusal = tooth16?.surfaces.find((s) => s.surface === 'O')
      expect(oclusal?.state).toBe('completed')

      // La cara M no fue evolucionada, mantiene su estado
      const mesial = tooth16?.surfaces.find((s) => s.surface === 'M')
      expect(mesial?.state).toBe('lesion')
    })
  })
})

describe('Server Action: evolveTreatmentItems', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('actualiza los ítems y registra la evolución en Supabase con éxito', async () => {
    mockUpdate.mockReturnValue({
      in: mockIn.mockReturnValue({
        eq: mockEq.mockResolvedValue({ error: null }),
      }),
    })

    const result = await evolveTreatmentItems({
      planId: 'plan_1',
      patientId: 'patient_456',
      itemIds: ['item_1'],
      notes: 'Restauración Oclusal terminada sin novedades',
      doctor: { id: 'a0000000-0000-0000-0000-000000000001', name: 'Dra. Ana López' },
      date: '2025-05-10',
      materials: 'Composite Z250',
    })

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.evolution.doctor_name).toBe('Dra. Ana López')
      expect(result.updatedItemIds).toEqual(['item_1'])
    }

    expect(mockUpdate).toHaveBeenCalled()
    expect(mockInsert).toHaveBeenCalled()
  })

  it('retorna error cuando falla la actualización de treatment_plan_items', async () => {
    mockUpdate.mockReturnValueOnce({
      in: vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ error: new Error('Database connection lost') }),
      }),
    })

    const result = await evolveTreatmentItems({
      planId: 'plan_1',
      patientId: 'patient_456',
      itemIds: ['item_1'],
      notes: 'Restauración Oclusal',
      doctor: { id: 'a0000000-0000-0000-0000-000000000001', name: 'Dra. Ana López' },
      date: '2025-05-10',
    })

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error).toContain('Error al marcar items como completados')
    }
  })

  it('retorna error si los datos de entrada son inválidos', async () => {
    const result = await evolveTreatmentItems({
      planId: '',
      patientId: '',
      itemIds: [],
      notes: '',
      doctor: { id: '', name: '' },
    })

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error).toBeDefined()
    }
  })
})

describe('UI Component: EvolveItemModal', () => {
  const mockItems: TreatmentPlanItem[] = [
    {
      id: 'item_1',
      plan_id: 'plan_1',
      procedure_id: 'proc_1',
      procedure_name: 'Restauración Resina',
      category: 'operatoria',
      tooth_number: 21,
      surfaces: ['V', 'M'],
      area_type: 'surface',
      price: 60,
      discount_percent: 0,
      discount_amount: 0,
      final_price: 60,
      status: 'pending',
    },
  ]

  it('no renderiza nada cuando isOpen es false', () => {
    const { container } = render(
      React.createElement(EvolveItemModal, {
        isOpen: false,
        onClose: vi.fn(),
        planId: 'plan_1',
        patientId: 'pat_1',
        items: mockItems,
      })
    )
    expect(container.firstChild).toBeNull()
  })

  it('renderiza prestaciones seleccionadas y campos del formulario cuando isOpen es true', () => {
    render(
      React.createElement(EvolveItemModal, {
        isOpen: true,
        onClose: vi.fn(),
        planId: 'plan_1',
        patientId: 'pat_1',
        items: mockItems,
        currentDoctor: { id: 'doc_1', name: 'Dr. Roberto Gómez' },
      })
    )

    expect(screen.getByText('Evolución Clínica de Prestaciones')).toBeInTheDocument()
    expect(screen.getByText('Pieza 21')).toBeInTheDocument()
    expect(screen.getByText('Restauración Resina')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Dr. Roberto Gómez')).toBeInTheDocument()
  })

  it('permite ingresar notas clínicas y llamar a onConfirm', async () => {
    const handleConfirm = vi.fn()
    const handleClose = vi.fn()

    render(
      React.createElement(EvolveItemModal, {
        isOpen: true,
        onClose: handleClose,
        planId: 'plan_1',
        patientId: 'pat_1',
        items: mockItems,
        currentDoctor: { id: 'doc_1', name: 'Dr. Roberto Gómez' },
        onConfirm: handleConfirm,
      })
    )

    const textarea = screen.getByLabelText(/Nota Clínica/i)
    fireEvent.change(textarea, { target: { value: 'Procedimiento realizado con aislamiento absoluto.' } })

    const confirmButton = screen.getByRole('button', { name: /Confirmar Evolución/i })
    fireEvent.click(confirmButton)

    await waitFor(() => {
      expect(handleConfirm).toHaveBeenCalledWith(
        expect.objectContaining({
          planId: 'plan_1',
          patientId: 'pat_1',
          itemIds: ['item_1'],
          notes: 'Procedimiento realizado con aislamiento absoluto.',
        })
      )
    })
  })
})

describe('UI Component: EvolutionsHistoryList', () => {
  const mockEvolutions: ClinicalEvolution[] = [
    {
      id: 'evo_1',
      tenant_id: 'tenant_1',
      plan_id: 'plan_1',
      patient_id: 'pat_1',
      item_ids: ['item_1'],
      date: '2025-05-10',
      doctor_id: 'doc_1',
      doctor_name: 'Dra. Claudia Morales',
      notes: 'Endodoncia unirradicular con obturación termoplástica.',
      complications: 'Conducto calcificado en tercio apical.',
      materials: 'Conos de gutapercha y cemento sellador AH Plus',
      signature: 'signature_hash_123',
      created_at: '2025-05-10T10:00:00Z',
    },
  ]

  const mockItems: TreatmentPlanItem[] = [
    {
      id: 'item_1',
      plan_id: 'plan_1',
      procedure_id: 'proc_endo',
      procedure_name: 'Tratamiento de Conducto',
      category: 'endodoncia',
      tooth_number: 11,
      area_type: 'tooth',
      price: 120,
      discount_percent: 0,
      discount_amount: 0,
      final_price: 120,
      status: 'completed',
    },
  ]

  it('muestra estado vacío cuando no hay evoluciones', () => {
    render(React.createElement(EvolutionsHistoryList, { evolutions: [] }))
    expect(screen.getByText('Sin evoluciones registradas')).toBeInTheDocument()
  })

  it('renderiza la lista de evoluciones con odontólogo, fecha, notas y complicaciones', () => {
    render(React.createElement(EvolutionsHistoryList, { evolutions: mockEvolutions, items: mockItems }))

    expect(screen.getByText('Dra. Claudia Morales')).toBeInTheDocument()
    expect(screen.getByText('2025-05-10')).toBeInTheDocument()
    expect(screen.getByText(/Endodoncia unirradicular/i)).toBeInTheDocument()
    expect(screen.getByText(/Conducto calcificado en tercio apical/i)).toBeInTheDocument()
    expect(screen.getByText(/AH Plus/i)).toBeInTheDocument()
    expect(screen.getByText(/Tratamiento de Conducto/i)).toBeInTheDocument()
    expect(screen.getByText('Firmado')).toBeInTheDocument()
  })
})
