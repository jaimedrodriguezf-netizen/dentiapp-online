import { describe, it, expect } from 'vitest'
import {
  LOCKED_DENTAL_RECORD_ERROR,
  getDentalRecordLockError,
  normalizeSurfaces,
  planOdontogramWrites,
} from './odontogramSync'

const row = (id: string, tooth_number: number, status: string, surfaces: Record<string, string> | null = null) => ({
  id,
  tooth_number,
  status,
  surfaces,
})

describe('planOdontogramWrites', () => {
  it('no emite ninguna escritura cuando el payload es identico a lo guardado', () => {
    const plan = planOdontogramWrites(
      [row('a', 11, 'caries'), row('b', 12, 'healthy', { oclusal: 'filling' })],
      [
        { tooth_number: 11, status: 'caries' },
        { tooth_number: 12, status: 'healthy', surfaces: { oclusal: 'filling' } },
      ]
    )

    expect(plan).toEqual({ toInsert: [], toUpdate: [], toDelete: [], duplicateRows: 0 })
  })

  it('borra solo las piezas que desaparecieron del payload, por id', () => {
    const plan = planOdontogramWrites(
      [row('a', 11, 'caries'), row('b', 12, 'healthy')],
      [{ tooth_number: 11, status: 'caries' }]
    )

    expect(plan.toDelete).toEqual(['b'])
    expect(plan.toUpdate).toEqual([])
    expect(plan.toInsert).toEqual([])
  })

  it('actualiza la fila existente (mismo id) cuando cambia el status', () => {
    const plan = planOdontogramWrites([row('a', 11, 'caries')], [{ tooth_number: 11, status: 'filling' }])

    expect(plan.toUpdate).toEqual([{ id: 'a', tooth_number: 11, status: 'filling', surfaces: null }])
    expect(plan.toDelete).toEqual([])
    expect(plan.toInsert).toEqual([])
  })

  it('actualiza cuando cambian las superficies y las compara sin importar el orden de claves', () => {
    const sinCambios = planOdontogramWrites(
      [row('a', 11, 'caries', { oclusal: 'caries', mesial: 'healthy' })],
      [{ tooth_number: 11, status: 'caries', surfaces: { mesial: 'healthy', oclusal: 'caries' } }]
    )
    expect(sinCambios.toUpdate).toEqual([])

    const conCambios = planOdontogramWrites(
      [row('a', 11, 'caries', { oclusal: 'caries' })],
      [{ tooth_number: 11, status: 'caries', surfaces: { oclusal: 'filling' } }]
    )
    expect(conCambios.toUpdate).toHaveLength(1)
    expect(conCambios.toUpdate[0]).toMatchObject({ id: 'a', surfaces: { oclusal: 'filling' } })
  })

  it('inserta solo las piezas nuevas', () => {
    const plan = planOdontogramWrites([row('a', 11, 'caries')], [
      { tooth_number: 11, status: 'caries' },
      { tooth_number: 21, status: 'healthy' },
    ])

    expect(plan.toInsert).toEqual([{ tooth_number: 21, status: 'healthy', surfaces: null }])
    expect(plan.toDelete).toEqual([])
    expect(plan.toUpdate).toEqual([])
  })

  it('conserva las filas duplicadas y solo actualiza la primera', () => {
    const plan = planOdontogramWrites(
      [row('a', 11, 'caries'), row('dup', 11, 'caries')],
      [{ tooth_number: 11, status: 'filling' }]
    )

    expect(plan.duplicateRows).toBe(1)
    expect(plan.toDelete).toEqual([])
    expect(plan.toUpdate.map((u) => u.id)).toEqual(['a'])
  })

  it('deduplica el payload por pieza y deja ganar la ultima aparicion', () => {
    const plan = planOdontogramWrites([], [
      { tooth_number: 11, status: 'caries' },
      { tooth_number: 11, status: 'filling' },
    ])

    expect(plan.toInsert).toEqual([{ tooth_number: 11, status: 'filling', surfaces: null }])
  })

  it('borra tambien las filas duplicadas cuando la pieza sale del payload', () => {
    const plan = planOdontogramWrites([row('a', 11, 'caries'), row('dup', 11, 'caries')], [])

    expect(plan.toDelete.sort()).toEqual(['a', 'dup'])
    expect(plan.duplicateRows).toBe(1)
  })
})

describe('normalizeSurfaces', () => {
  it('trata null, undefined y objeto vacio como equivalentes', () => {
    expect(normalizeSurfaces(null)).toBeNull()
    expect(normalizeSurfaces(undefined)).toBeNull()
    expect(normalizeSurfaces({})).toBeNull()
  })
})

describe('getDentalRecordLockError', () => {
  it('bloquea el registro firmado con el mensaje de negocio exacto', () => {
    expect(getDentalRecordLockError('signed_locked')).toBe(
      'La evaluación inicial está cerrada; registrá los cambios en una evolución'
    )
    expect(LOCKED_DENTAL_RECORD_ERROR).toBe(
      'La evaluación inicial está cerrada; registrá los cambios en una evolución'
    )
  })

  it('permite escribir en un registro abierto o sin estado', () => {
    expect(getDentalRecordLockError('open')).toBeNull()
    expect(getDentalRecordLockError(null)).toBeNull()
    expect(getDentalRecordLockError(undefined)).toBeNull()
  })
})
