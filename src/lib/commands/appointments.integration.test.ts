import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import {
  APPOINTMENT_STATUSES, APPOINTMENT_TRANSITIONS, appointmentStatusSchema,
  canTransition, assertTransition, updateAppointmentStatusInput,
} from './appointments'

const root = process.cwd()
const read = (p: string) => readFileSync(join(root, p), 'utf8')
function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(join(root, dir))) {
    const rel = join(dir, e)
    if (statSync(join(root, rel)).isDirectory()) walk(rel, out)
    else if (/\.(ts|tsx)$/.test(e) && !/\.test\./.test(e)) out.push(rel)
  }
  return out
}
const schemaEnum = (() => {
  const sql = read('supabase/scripts/initialize-dentiapp-schema.sql')
  const block = sql.slice(sql.indexOf('CREATE TYPE public.appointment_status'))
  return [...block.slice(block.indexOf('(') + 1, block.indexOf(');')).matchAll(/'([a-z_]+)'/g)].map((m) => m[1])
})()
const migEnum = [...read('supabase/migrations/014_appointment_status_flow.sql').matchAll(/ADD VALUE IF NOT EXISTS '([a-z_]+)'/g)].map((m) => m[1])

describe('P1 read-side status maps cover every status', () => {
  const consumers: Record<string, string[]> = {
    'src/app/(tenant)/[slug]/dashboard/page.tsx': ['statusConfig'],
    'src/app/(tenant)/[slug]/admission/appointments/page.tsx': ['statusLabels'],
    'src/app/(tenant)/[slug]/admission/appointments/WeeklyCalendar.tsx': ['statusColors', 'statusBadgeLabels'],
  }
  for (const [file, names] of Object.entries(consumers)) {
    it(`${names.join('+')} in ${file}`, () => {
      const src = read(file)
      const missing = APPOINTMENT_STATUSES.filter((s) => !new RegExp(`^\\s*${s}:`, 'm').test(src))
      const stale = /^\s*in_progress:/m.test(src)
      expect({ file, missing, staleInProgress: stale }).toEqual({ file, missing: [], staleInProgress: false })
    })
  }
})

describe('P2 UI-sent status literals', () => {
  it('every handleStatus() literal is a member of the union', () => {
    const bad: string[] = []
    for (const f of walk('src')) for (const m of read(f).matchAll(/handleStatus\('([a-z_]+)'\)/g))
      if (!appointmentStatusSchema.safeParse(m[1]).success) bad.push(`${f}: ${m[1]}`)
    expect(bad).toEqual([])
  })
  it('no source map/compare still keys in_progress for appointments', () => {
    const files = ['src/app/(tenant)/[slug]/dashboard/page.tsx',
      'src/app/(tenant)/[slug]/admission/appointments/page.tsx',
      'src/app/(tenant)/[slug]/admission/appointments/WeeklyCalendar.tsx',
      'src/app/(tenant)/[slug]/admission/appointments/AppointmentActions.tsx',
      'src/types/patient.ts', 'src/lib/commands/appointments.ts']
    const hits = files.filter((f) => read(f).includes("'in_progress'") || /\bin_progress:/.test(read(f)))
    expect(hits).toEqual([])
  })
})

describe('P3 transition map integrity + guard', () => {
  it('keys exactly the union, targets valid', () => {
    expect(Object.keys(APPOINTMENT_TRANSITIONS).sort()).toEqual([...APPOINTMENT_STATUSES].sort())
    for (const [f, tos] of Object.entries(APPOINTMENT_TRANSITIONS))
      for (const t of tos) expect(appointmentStatusSchema.safeParse(t).success, `${f}->${t}`).toBe(true)
  })
  it('canTransition returns false (no throw) for junk from/to', () => {
    for (const s of ['in_progress', '', 'basura', 'SCHEDULED'])
      expect(() => canTransition(s as never, 'cancelled')).not.toThrow()
    expect(canTransition('basura' as never, 'cancelled')).toBe(false)
    expect(() => canTransition('scheduled', 'basura' as never)).not.toThrow()
    expect(canTransition('scheduled', 'basura' as never)).toBe(false)
    expect(canTransition(undefined as never, 'cancelled')).toBe(false)
  })
})

describe('P4 UI-reachable transitions permitted / forbidden', () => {
  it.each([['scheduled', 'in_chair'], ['confirmed', 'in_chair'], ['in_chair', 'completed'],
    ['scheduled', 'cancelled'], ['confirmed', 'cancelled'], ['waiting_room', 'cancelled'],
    ['in_chair', 'cancelled'], ['scheduled', 'waiting_room'], ['waiting_room', 'in_chair']] as const)(
    'allows %s -> %s', (f, t) => { expect(canTransition(f, t)).toBe(true) })
  it.each([['confirmed', 'completed'], ['waiting_room', 'scheduled'], ['scheduled', 'completed'],
    ['in_chair', 'waiting_room'], ['completed', 'scheduled'], ['completed', 'cancelled'],
    ['cancelled', 'in_chair'], ['no_show', 'completed']] as const)(
    'forbids %s -> %s', (f, t) => { expect(canTransition(f as never, t as never)).toBe(false) })
  it('error text', () => {
    expect(() => assertTransition('completed', 'scheduled')).toThrow('Transición de turno no permitida: completed -> scheduled')
  })
})

describe('P5 DB enum vs union', () => {
  it('script + 014 equals union', () => {
    expect([...new Set([...schemaEnum, ...migEnum])].sort()).toEqual([...APPOINTMENT_STATUSES].sort())
  })
  it('base script alone (documented drift)', () => {
    expect([...schemaEnum].sort()).toEqual([...APPOINTMENT_STATUSES].sort())
  })
})

describe('P6 single source of truth', () => {
  it('types/patient re-exports the command union', () => {
    const txt = read('src/types/patient.ts')
    expect(txt).toMatch(/export type \{ AppointmentStatus \}/)
    expect(txt).not.toMatch(/AppointmentStatus = '/)
  })
})

describe('P7 migration idempotency / tx safety', () => {
  const sql = read('supabase/migrations/014_appointment_status_flow.sql')
  it('both ALTERs IF NOT EXISTS, no DML using new values', () => {
    const alters = sql.match(/ALTER TYPE[^;]+;/g) || []
    expect(alters).toHaveLength(2)
    for (const a of alters) expect(a).toContain('IF NOT EXISTS')
    expect(sql.replace(/--[^\n]*/g, '').replace(/'waiting_room'|'in_chair'/g, '')).not.toMatch(/INSERT|UPDATE|DELETE|DEFAULT/)
  })
})

describe('P8 command input boundaries', () => {
  const uuid = 'e7b8f0c2-3f4a-4d5b-8c9d-0a1b2c3d4e5f'
  it.each([['', false], ['in_progress', false], ['WAITING_ROOM', false], ['waiting_room', true], ['in_chair', true]])(
    'status %j accepted=%s', (st, ok) => {
      expect(updateAppointmentStatusInput.safeParse({ appointmentId: uuid, status: st }).success).toBe(ok)
    })
  it('uuid/missing fields', () => {
    expect(updateAppointmentStatusInput.safeParse({ appointmentId: '00000000-0000-0000-0000-000000000000', status: 'cancelled' }).success).toBe(true)
    expect(updateAppointmentStatusInput.safeParse({ status: 'cancelled' }).success).toBe(false)
  })
})
