import type { AppointmentStatus } from '@/lib/commands/appointments'

export type PatientStatus = 'active' | 'in_treatment' | 'inactive' | 'discharged'

/**
 * Fuente única de verdad: se deriva de la capa de comandos para que el tipo y
 * el enum de PostgreSQL no puedan volver a desincronizarse (antes esta unión
 * declaraba `in_progress`, que no existe en la base).
 */
export type { AppointmentStatus }

export interface Patient {
  id: string
  tenant_id: string
  first_name: string
  last_name: string
  cedula: string | null
  birth_date: string | null
  gender: string | null
  phone: string | null
  email: string | null
  address: string | null
  status: PatientStatus
  observations: string | null
  created_at?: string
  updated_at?: string
}

export interface Appointment {
  id: string
  tenant_id: string
  patient_id: string
  date: string
  time: string
  reason: string | null
  status: AppointmentStatus
  patients?: Pick<Patient, 'id' | 'first_name' | 'last_name' | 'phone'> | null
  created_at?: string
  updated_at?: string
}
