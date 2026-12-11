import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const updateAppointmentStatus = vi.fn()
const refresh = vi.fn()
vi.mock('../actions', () => ({ updateAppointmentStatus: (...a: unknown[]) => updateAppointmentStatus(...a) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))

import AppointmentActions from './AppointmentActions'

beforeEach(() => { cleanup(); updateAppointmentStatus.mockReset(); refresh.mockReset() })

const base = { slug: 'clinica', appointmentId: 'uuid', date: '2026-01-05', time: '09:00' }

describe('AppointmentActions — contrato con el estado', () => {
  it('scheduled: "Iniciar" envía in_chair', async () => {
    updateAppointmentStatus.mockResolvedValue({ success: true })
    render(<AppointmentActions {...base} status="scheduled" />)
    fireEvent.click(screen.getByText('Iniciar'))
    await waitFor(() => expect(updateAppointmentStatus).toHaveBeenCalledWith('clinica', 'uuid', 'in_chair'))
    await waitFor(() => expect(refresh).toHaveBeenCalled())
    expect(screen.queryByRole('alert')).toBeNull()
  })
  it('confirmed: "Iniciar" envía in_chair', async () => {
    updateAppointmentStatus.mockResolvedValue({ success: true })
    render(<AppointmentActions {...base} status="confirmed" />)
    fireEvent.click(screen.getByText('Iniciar'))
    await waitFor(() => expect(updateAppointmentStatus).toHaveBeenCalledWith('clinica', 'uuid', 'in_chair'))
  })
  it('in_chair: sólo "Completar"/"Cancelar" y Completar envía completed', async () => {
    updateAppointmentStatus.mockResolvedValue({ success: true })
    render(<AppointmentActions {...base} status="in_chair" />)
    expect(screen.queryByText('Iniciar')).toBeNull()
    fireEvent.click(screen.getByText('Completar'))
    await waitFor(() => expect(updateAppointmentStatus).toHaveBeenCalledWith('clinica', 'uuid', 'completed'))
  })
  it('fallo del action: muestra role="alert" con el mensaje, no refresca', async () => {
    updateAppointmentStatus.mockResolvedValue({ success: false, error: 'Transición no permitida: completed -> scheduled', code: 'INVALID_TRANSITION' })
    render(<AppointmentActions {...base} status="completed" />)
    // completed devuelve null: no hay botones. Probamos el fallo desde in_chair->completed
    cleanup()
    updateAppointmentStatus.mockResolvedValue({ success: false, error: 'Transición no permitida: in_chair -> completed', code: 'INVALID_TRANSITION' })
    render(<AppointmentActions {...base} status="in_chair" />)
    fireEvent.click(screen.getByText('Completar'))
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toBe('Transición no permitida: in_chair -> completed')
    expect(refresh).not.toHaveBeenCalled()
  })
  it('fallo sin campo error: mensaje genérico', async () => {
    updateAppointmentStatus.mockResolvedValue({ success: false })
    render(<AppointmentActions {...base} status="scheduled" />)
    fireEvent.click(screen.getByText('Cancelar'))
    expect((await screen.findByRole('alert')).textContent).toBe('No se pudo cambiar el estado del turno')
  })
  it('waiting_room: no ofrece Iniciar (sin paso a in_chair en la UI)', async () => {
    render(<AppointmentActions {...base} status="waiting_room" />)
    expect(screen.queryByText('Iniciar')).toBeNull()
    expect(screen.getByText('Cancelar')).toBeTruthy()
  })
})
