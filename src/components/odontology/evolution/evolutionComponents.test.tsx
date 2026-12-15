import React, { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ClinicalEvolution, TreatmentPlanItem } from '@/types/treatment'
import { evolveTreatmentItems } from '@/app/(tenant)/[slug]/odontology/evolution/actions'
import { EvolveItemModal, EvolutionsHistoryList } from './index'

vi.mock('@/app/(tenant)/[slug]/odontology/evolution/actions', () => ({ evolveTreatmentItems: vi.fn() }))
const action = vi.mocked(evolveTreatmentItems)
const item: TreatmentPlanItem = {
  id: 'item-demo', plan_id: 'plan-demo', procedure_id: 'procedure-demo',
  procedure_name: 'Restauración de prueba', category: 'operatoria', tooth_number: 16,
  surfaces: ['O', 'M'], area_type: 'surface', price: 35, discount_percent: 0,
  discount_amount: 0, final_price: 35, status: 'pending',
}
const general: TreatmentPlanItem = {
  ...item, id: 'general-demo', procedure_name: 'Control de prueba', tooth_number: null,
  surfaces: [], area_type: 'general', final_price: 0,
}
const doctor = { id: 'doctor-demo', name: 'Dra. Ejemplo' }
const evolution: ClinicalEvolution = {
  id: 'evolution-demo', tenant_id: 'tenant-demo', plan_id: 'plan-demo', patient_id: 'patient-demo',
  item_ids: [item.id], date: '2026-02-15', doctor_id: doctor.id, doctor_name: doctor.name,
  notes: 'Procedimiento sintético sin incidentes.', complications: 'Incidente de prueba',
  materials: 'Material de prueba', signature: 'firma-sintética',
}
const baseProps = { isOpen: true, planId: 'plan-demo', patientId: 'patient-demo', items: [item], currentDoctor: doctor }
const notesInput = () => screen.getByLabelText('Nota Clínica / Descripción del Procedimiento *')
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Confirmar Evolución' }))
const fill = () => {
  fireEvent.change(notesInput(), { target: { value: '  Nota de prueba  ' } })
  fireEvent.change(screen.getByLabelText('Fecha de Atención *'), { target: { value: '2026-02-15' } })
}

afterEach(cleanup)
beforeEach(() => vi.resetAllMocks())

describe('EvolveItemModal public presentation and callbacks', () => {
  it('renders nothing closed, then selected procedures, current doctor and required fields when open', () => {
    const onClose = vi.fn()
    const { container, rerender } = render(<EvolveItemModal {...baseProps} isOpen={false} onClose={onClose} />)
    expect(container.firstChild).toBeNull()
    rerender(<EvolveItemModal {...baseProps} items={[item, general]} onClose={onClose} />)
    expect(screen.getByRole('dialog', { name: 'Evolución Clínica de Prestaciones' })).toBeInTheDocument()
    for (const text of ['Prestaciones a Realizar (2)', item.procedure_name, general.procedure_name, 'Pieza 16', '[O, M]', 'General', '$35', '$0']) {
      expect(screen.getByText(text)).toBeInTheDocument()
    }
    expect(screen.getByLabelText('Odontólogo Tratante *')).toHaveValue(doctor.name)
    expect(screen.getByLabelText('Fecha de Atención *')).toHaveValue(new Date().toISOString().split('T')[0])
    for (const field of [notesInput(), screen.getByLabelText('Odontólogo Tratante *'), screen.getByLabelText('Fecha de Atención *')]) {
      expect(field).toBeRequired()
    }
    fireEvent.change(screen.getByLabelText('Fecha de Atención *'), { target: { value: '' } })
    expect(screen.getByLabelText('Fecha de Atención *')).toBeInvalid()
    submit()
    expect(action).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it.each([
    ['notes', 'Por favor ingresá la nota clínica o descripción del procedimiento.'],
    ['doctor', 'Por favor ingresá el nombre del odontólogo tratante.'],
  ])('rejects whitespace %s without callbacks or action and retains the form', (field, message) => {
    const onConfirm = vi.fn()
    const onClose = vi.fn()
    const onSuccess = vi.fn()
    render(<EvolveItemModal {...baseProps} onConfirm={onConfirm} onClose={onClose} onSuccess={onSuccess} />)
    fill()
    fireEvent.change(field === 'notes' ? notesInput() : screen.getByLabelText('Odontólogo Tratante *'), { target: { value: '   ' } })
    submit()
    expect(screen.getByText(message)).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(onConfirm).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
    expect(onSuccess).not.toHaveBeenCalled()
    expect(action).not.toHaveBeenCalled()
  })

  it('disables confirmation with no selected procedures', () => {
    const onConfirm = vi.fn()
    render(<EvolveItemModal {...baseProps} items={[]} onConfirm={onConfirm} onClose={vi.fn()} />)
    expect(screen.getByText('Prestaciones a Realizar (0)')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirmar Evolución' })).toBeDisabled()
    submit()
    expect(onConfirm).not.toHaveBeenCalled()
    expect(action).not.toHaveBeenCalled()
  })

  it('passes exact trimmed fields to custom onConfirm, closes and does not call action or onSuccess', async () => {
    const onConfirm = vi.fn()
    const onClose = vi.fn()
    const onSuccess = vi.fn()
    function Harness() {
      const [open, setOpen] = useState(true)
      return <EvolveItemModal {...baseProps} isOpen={open} items={[item, general]} onConfirm={onConfirm}
        onSuccess={onSuccess} onClose={() => { onClose(); setOpen(false) }} />
    }
    render(<Harness />)
    fill()
    fireEvent.change(screen.getByLabelText('Odontólogo Tratante *'), { target: { value: '  Dra. Ejemplo  ' } })
    fireEvent.click(screen.getByRole('button', { name: '+ Agregar Complicaciones o Incidentes' }))
    fireEvent.change(screen.getByLabelText('Complicaciones o Incidentes (Opcional)'), { target: { value: '  Incidente de prueba  ' } })
    fireEvent.click(screen.getByRole('button', { name: '+ Registrar Materiales e Insumos' }))
    fireEvent.change(screen.getByLabelText('Materiales e Insumos Utilizados (Opcional)'), { target: { value: '  Material de prueba  ' } })
    submit()
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith({
      planId: baseProps.planId, patientId: baseProps.patientId, itemIds: [item.id, general.id],
      date: '2026-02-15', notes: 'Nota de prueba', doctor,
      complications: 'Incidente de prueba', materials: 'Material de prueba',
    })
    expect(action).not.toHaveBeenCalled()
    expect(onSuccess).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows custom submission errors, retains values, and resets notes when cancelled', async () => {
    const onClose = vi.fn()
    const onConfirm = vi.fn().mockRejectedValue(new Error('Error sintético de confirmación'))
    render(<EvolveItemModal {...baseProps} onClose={onClose} onConfirm={onConfirm} />)
    fill()
    submit()
    expect(await screen.findByText('Error sintético de confirmación')).toBeInTheDocument()
    expect(notesInput()).toHaveValue('  Nota de prueba  ')
    expect(screen.getByRole('button', { name: 'Confirmar Evolución' })).toBeEnabled()
    expect(onClose).not.toHaveBeenCalled()
    expect(action).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(notesInput()).toHaveValue('')
    expect(screen.queryByText('Error sintético de confirmación')).not.toBeInTheDocument()
  })

  it('calls the internal action with null optional fields, then onSuccess before closing', async () => {
    action.mockResolvedValue({ success: true, evolution, updatedItemIds: [item.id] })
    const onSuccess = vi.fn()
    const onClose = vi.fn()
    render(<EvolveItemModal {...baseProps} slug="clinica-demo" onClose={onClose} onSuccess={onSuccess} />)
    fill()
    submit()
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(action).toHaveBeenCalledExactlyOnceWith({
      planId: baseProps.planId, patientId: baseProps.patientId, itemIds: [item.id], date: '2026-02-15',
      notes: 'Nota de prueba', doctor, complications: null, materials: null, slug: 'clinica-demo',
    })
    expect(onSuccess).toHaveBeenCalledExactlyOnceWith(evolution)
    expect(onSuccess.mock.invocationCallOrder[0]).toBeLessThan(onClose.mock.invocationCallOrder[0])
    expect(notesInput()).toHaveValue('')
  })

  it('shows action errors without closing or losing input and restores submit availability', async () => {
    action.mockResolvedValue({ success: false, error: 'No se pudo registrar la evolución de prueba' })
    const onSuccess = vi.fn()
    const onClose = vi.fn()
    render(<EvolveItemModal {...baseProps} onClose={onClose} onSuccess={onSuccess} />)
    fill()
    submit()
    expect(await screen.findByText('No se pudo registrar la evolución de prueba')).toBeInTheDocument()
    expect(action).toHaveBeenCalledTimes(1)
    expect(notesInput()).toHaveValue('  Nota de prueba  ')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirmar Evolución' })).toBeEnabled()
    expect(onSuccess).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('closes through the existing close button without submission', () => {
    const onClose = vi.fn()
    render(<EvolveItemModal {...baseProps} onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar modal' }))
    expect(onClose).toHaveBeenCalledExactlyOnceWith()
    expect(action).not.toHaveBeenCalled()
  })
})

describe('EvolutionsHistoryList public presentation', () => {
  it('shows loading, default empty state and supplied empty message', () => {
    const { rerender } = render(<EvolutionsHistoryList evolutions={[]} isLoading />)
    expect(screen.getByText('Cargando evoluciones clínicas...')).toBeInTheDocument()
    expect(screen.queryByText('Sin evoluciones registradas')).not.toBeInTheDocument()
    rerender(<EvolutionsHistoryList evolutions={[]} />)
    expect(screen.getByText('Sin evoluciones registradas')).toBeInTheDocument()
    expect(screen.getByText('Aún no se registraron evoluciones clínicas para este plan de tratamiento.')).toBeInTheDocument()
    rerender(<EvolutionsHistoryList evolutions={[]} emptyMessage="Sin atenciones de prueba" />)
    expect(screen.getByText('Sin atenciones de prueba')).toBeInTheDocument()
  })

  it('renders doctor, date, notes, complications, materials, signature and enriched procedures newest first', () => {
    const older = { ...evolution, id: 'older-demo', date: '2026-02-14', notes: 'Nota anterior', complications: null, materials: null, signature: null }
    const input = [older, evolution]
    render(<EvolutionsHistoryList evolutions={input} items={[item]} />)
    for (const text of ['Historial de Evoluciones Clínicas', '2 atenciones', evolution.date, older.date,
      evolution.notes, 'Nota anterior', 'Firmado', 'Complicaciones registradas', 'Incidente de prueba', 'Material de prueba']) {
      expect(screen.getByText(text)).toBeInTheDocument()
    }
    expect(screen.getAllByText(doctor.name)).toHaveLength(2)
    expect(screen.getAllByText(item.procedure_name)).toHaveLength(2)
    expect(screen.getAllByText('P16 [OM]')).toHaveLength(2)
    expect(screen.getAllByText('Prestaciones realizadas (1)')).toHaveLength(2)
    expect(screen.getByText(evolution.notes).compareDocumentPosition(screen.getByText(older.notes)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(input).toEqual([older, evolution])
  })

  it('preserves custom title, singular count and item-id fallback when details are unavailable', () => {
    render(<EvolutionsHistoryList evolutions={[evolution]} title="Atención de prueba" />)
    expect(screen.getByText('Atención de prueba')).toBeInTheDocument()
    expect(screen.getByText('1 atención')).toBeInTheDocument()
    expect(screen.getByText(`Prestación #${item.id.slice(0, 8)}`)).toBeInTheDocument()
  })
})
