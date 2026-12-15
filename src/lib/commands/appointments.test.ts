import { describe, it, expect } from 'vitest'
import {
  APPOINTMENT_STATUSES,
  InvalidTransitionError,
  appointmentStatusSchema,
  assertTransition,
  canTransition,
  updateAppointmentStatusInput,
  type AppointmentStatus,
} from './appointments'

describe('estados de turno', () => {
  it('acepta los cinco estados del flujo operativo', () => {
    for (const s of ['scheduled', 'waiting_room', 'in_chair', 'completed', 'cancelled']) {
      expect(appointmentStatusSchema.safeParse(s).success).toBe(true)
    }
  })

  it('rechaza el valor in_progress, que la UI enviaba antes del arreglo', () => {
    const result = appointmentStatusSchema.safeParse('in_progress')
    expect(result.success).toBe(false)
  })

  it('conserva confirmed y no_show por compatibilidad con datos históricos', () => {
    expect(APPOINTMENT_STATUSES).toContain('confirmed')
    expect(APPOINTMENT_STATUSES).toContain('no_show')
  })

  it('permite el camino completo scheduled -> waiting_room -> in_chair -> completed', () => {
    expect(canTransition('scheduled', 'waiting_room')).toBe(true)
    expect(canTransition('waiting_room', 'in_chair')).toBe(true)
    expect(canTransition('in_chair', 'completed')).toBe(true)
  })

  it('no permite volver de un estado terminal', () => {
    expect(canTransition('completed', 'scheduled')).toBe(false)
    expect(canTransition('completed', 'in_chair')).toBe(false)
  })

  it('permite reagendar desde cancelado o no asistió', () => {
    expect(canTransition('cancelled', 'scheduled')).toBe(true)
    expect(canTransition('no_show', 'scheduled')).toBe(true)
  })

  it('permite cancelar desde cualquier estado no terminal', () => {
    for (const from of ['scheduled', 'confirmed', 'waiting_room', 'in_chair'] as const) {
      expect(canTransition(from, 'cancelled')).toBe(true)
    }
  })

  it('permite TODAS las transiciones que la UI de agenda envía', () => {
    // AppointmentActions envía in_chair desde scheduled|confirmed, completed
    // desde in_chair, y cancelled desde cualquier estado no terminal. Si el
    // mapa no cubre esto, el botón queda en no-op silencioso (regresión B1).
    expect(canTransition('scheduled', 'in_chair')).toBe(true)
    expect(canTransition('confirmed', 'in_chair')).toBe(true)
    expect(canTransition('in_chair', 'completed')).toBe(true)
    for (const from of ['scheduled', 'confirmed', 'waiting_room', 'in_chair'] as const) {
      expect(canTransition(from, 'cancelled')).toBe(true)
    }
  })

  it('no permite saltos hacia atrás ni saltarse la atención', () => {
    expect(canTransition('waiting_room', 'scheduled')).toBe(false)
    expect(canTransition('scheduled', 'completed')).toBe(false)
    expect(canTransition('in_chair', 'waiting_room')).toBe(false)
  })

  it('canTransition no rompe con un estado desconocido en base', () => {
    expect(canTransition('basura' as AppointmentStatus, 'completed')).toBe(false)
  })

  it('assertTransition lanza con el par de estados en el mensaje', () => {
    expect(() => assertTransition('completed', 'scheduled')).toThrow(InvalidTransitionError)
    expect(() => assertTransition('completed', 'scheduled')).toThrow(/completed -> scheduled/)
  })

  it('el input del comando exige un uuid válido y un estado conocido', () => {
    expect(
      updateAppointmentStatusInput.safeParse({
        appointmentId: 'e7b8f0c2-3f4a-4d5b-8c9d-0a1b2c3d4e5f',
        status: 'in_chair',
      }).success,
    ).toBe(true)

    expect(
      updateAppointmentStatusInput.safeParse({ appointmentId: 'no-es-uuid', status: 'in_chair' }).success,
    ).toBe(false)

    expect(
      updateAppointmentStatusInput.safeParse({
        appointmentId: 'e7b8f0c2-3f4a-4d5b-8c9d-0a1b2c3d4e5f',
        status: 'in_progress',
      }).success,
    ).toBe(false)
  })
})
