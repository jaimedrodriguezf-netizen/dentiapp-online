import { z } from 'zod'

/**
 * Estados de turno.
 *
 * `confirmed` y `no_show` se conservan por compatibilidad con datos históricos
 * (ver migración 014). El flujo operativo objetivo es:
 *   scheduled -> waiting_room -> in_chair -> completed
 * con cancelación permitida desde cualquier estado no terminal.
 */
export const APPOINTMENT_STATUSES = [
  'scheduled',
  'confirmed',
  'waiting_room',
  'in_chair',
  'completed',
  'cancelled',
  'no_show',
] as const

export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number]

export const appointmentStatusSchema = z.enum(APPOINTMENT_STATUSES)

/** Transiciones permitidas. Un estado terminal no sale a ningún lado salvo reagendar. */
export const APPOINTMENT_TRANSITIONS: Record<AppointmentStatus, readonly AppointmentStatus[]> = {
  // `in_chair` se permite directo desde scheduled/confirmed porque la UI de
  // agenda tiene un único botón "Iniciar" que envía in_chair sin pasar por
  // waiting_room. La ruta canónica con sala de espera sigue disponible.
  scheduled: ['confirmed', 'waiting_room', 'in_chair', 'cancelled', 'no_show'],
  confirmed: ['waiting_room', 'in_chair', 'cancelled', 'no_show'],
  waiting_room: ['in_chair', 'cancelled', 'no_show'],
  in_chair: ['completed', 'cancelled'],
  completed: [],
  cancelled: ['scheduled'],
  no_show: ['scheduled'],
}

export class InvalidTransitionError extends Error {
  constructor(
    readonly from: AppointmentStatus,
    readonly to: AppointmentStatus,
  ) {
    super(`Transición de turno no permitida: ${from} -> ${to}`)
    this.name = 'InvalidTransitionError'
  }
}

export function canTransition(from: AppointmentStatus, to: AppointmentStatus): boolean {
  // Guarda de runtime: con un valor corrupto en base, `[from]` sería undefined
  // y .includes() tiraría TypeError desde el server action.
  const allowed = APPOINTMENT_TRANSITIONS[from]
  if (!allowed) return false
  return allowed.includes(to)
}

/** Lanza InvalidTransitionError si el salto no está permitido. */
export function assertTransition(from: AppointmentStatus, to: AppointmentStatus): void {
  if (!canTransition(from, to)) throw new InvalidTransitionError(from, to)
}

export const updateAppointmentStatusInput = z.object({
  appointmentId: z.string().uuid(),
  status: appointmentStatusSchema,
})

export type UpdateAppointmentStatusInput = z.infer<typeof updateAppointmentStatusInput>
