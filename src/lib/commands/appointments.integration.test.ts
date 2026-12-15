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
const migration014 = read('supabase/migrations/014_appointment_status_flow.sql')
const baselineSql = read('supabase/migrations/000_baseline.sql')

/** Valores entre comillas del CHECK que sigue a `from` (modelo text + CHECK). */
const checkValues = (sql: string, from: number): string[] => {
  const start = sql.indexOf('CHECK', from)
  const end = sql.indexOf(';', start)
  return [...sql.slice(start, end).matchAll(/'([a-z_]+)'/g)].map((m) => m[1])
}
const migrationCheck = (() => {
  const idx = migration014.indexOf('ADD CONSTRAINT appointments_status_check')
  return idx === -1 ? [] : checkValues(migration014, idx)
})()
const baselineCheck = (() => {
  // La baseline pone cada constraint en una sola línea.
  const line = baselineSql.split('\n').find((l) => l.includes('appointments_status_check'))
  return line ? [...line.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]) : []
})()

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

describe('P5 DB CHECK vs union', () => {
  it('the 014 CHECK holds exactly the union', () => {
    expect([...migrationCheck].sort()).toEqual([...APPOINTMENT_STATUSES].sort())
  })
  it('the baseline CHECK is the documented pre-014 state', () => {
    expect([...baselineCheck].sort()).toEqual(
      ['scheduled', 'confirmed', 'in_progress', 'completed', 'cancelled', 'no_show'].sort(),
    )
    expect(migrationCheck).not.toContain('in_progress')
  })
})

describe('P6 single source of truth', () => {
  it('types/patient re-exports the command union', () => {
    const txt = read('src/types/patient.ts')
    expect(txt).toMatch(/export type \{ AppointmentStatus \}/)
    expect(txt).not.toMatch(/AppointmentStatus = '/)
  })
})

describe('P7 migration 014: text + CHECK idempotency', () => {
  const sql = migration014
  const sqlNoComments = sql.replace(/--[^\n]*/g, '')
  it('no ALTER TYPE anywhere', () => {
    expect(sqlNoComments).not.toMatch(/ALTER\s+TYPE/i)
  })
  it('guards the text model and reports in_progress rows', () => {
    expect(sql).toMatch(/information_schema\.columns/)
    expect(sql).toMatch(/udt_name/)
    expect(sql).toMatch(/RAISE EXCEPTION/)
    expect(sql).toMatch(/turnos con in_progress/)
  })
  it('order is drop -> translate -> add', () => {
    const drop = sql.indexOf('DROP CONSTRAINT IF EXISTS appointments_status_check')
    // Ojo: la guardia también menciona `WHERE status = 'in_progress'`; anclamos
    // en el SET de la traducción para no confundirla con el conteo previo.
    const update = sql.indexOf("SET status = 'in_chair'")
    const add = sql.indexOf('ADD CONSTRAINT appointments_status_check')
    expect(drop).toBeGreaterThan(-1)
    expect(update).toBeGreaterThan(drop)
    expect(add).toBeGreaterThan(update)
  })
  it('translation is in_progress -> in_chair', () => {
    expect(sql).toMatch(/SET status = 'in_chair'[\s\S]*?WHERE status = 'in_progress'/)
  })
  it('no destructive DML beyond the translation', () => {
    expect(sqlNoComments.match(/\b(INSERT|DELETE)\b/gi) || []).toHaveLength(0)
    expect(sqlNoComments.match(/\bUPDATE\s+public\.appointments\b/gi) || []).toHaveLength(1)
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
