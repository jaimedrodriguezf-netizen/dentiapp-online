import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { DentalProcedure } from '@/types/treatment'
import {
  filterProcedures,
  formatPrice,
  getCategoryLabel,
  getCategoryBadgeClasses,
  validateProcedureRules,
  SEED_PROCEDURE_IDS,
  canMutateProcedure,
} from './catalogHelpers'
import ProcedureCatalogModal from './ProcedureCatalogModal'
import ProcedureCatalogSelector from './ProcedureCatalogSelector'

// Mock de 16 prestaciones clínicas de prueba
const MOCK_PROCEDURES: DentalProcedure[] = [
  {
    id: 'proc-1',
    tenant_id: 'tenant-123',
    code: 'RES-01',
    name: 'Obturación Resina Simple (1 cara)',
    category: 'operatoria',
    base_price: 35.0,
    estimated_duration_min: 30,
    requires_tooth: true,
    requires_surfaces: true,
    applies_to_sextant: false,
    applies_to_arch: false,
    description: 'Restauración estética directa con resina 1 cara',
    is_active: true,
  },
  {
    id: 'proc-2',
    tenant_id: 'tenant-123',
    code: 'RES-02',
    name: 'Obturación Resina Compuesta (2 caras)',
    category: 'operatoria',
    base_price: 45.0,
    estimated_duration_min: 40,
    requires_tooth: true,
    requires_surfaces: true,
    applies_to_sextant: false,
    applies_to_arch: false,
    is_active: true,
  },
  {
    id: 'proc-3',
    tenant_id: 'tenant-123',
    code: 'RES-03',
    name: 'Obturación Resina Compleja (3 o más caras)',
    category: 'operatoria',
    base_price: 60.0,
    estimated_duration_min: 50,
    requires_tooth: true,
    requires_surfaces: true,
    applies_to_sextant: false,
    applies_to_arch: false,
    is_active: true,
  },
  {
    id: 'proc-4',
    tenant_id: 'tenant-123',
    code: 'ENDO-01',
    name: 'Endodoncia Unirradicular',
    category: 'endodoncia',
    base_price: 120.0,
    estimated_duration_min: 60,
    requires_tooth: true,
    requires_surfaces: false,
    applies_to_sextant: false,
    applies_to_arch: false,
    is_active: true,
  },
  {
    id: 'proc-5',
    tenant_id: 'tenant-123',
    code: 'ENDO-02',
    name: 'Endodoncia Birradicular',
    category: 'endodoncia',
    base_price: 150.0,
    estimated_duration_min: 60,
    requires_tooth: true,
    requires_surfaces: false,
    applies_to_sextant: false,
    applies_to_arch: false,
    is_active: true,
  },
  {
    id: 'proc-6',
    tenant_id: 'tenant-123',
    code: 'ENDO-03',
    name: 'Endodoncia Multirradicular',
    category: 'endodoncia',
    base_price: 190.0,
    estimated_duration_min: 90,
    requires_tooth: true,
    requires_surfaces: false,
    applies_to_sextant: false,
    applies_to_arch: false,
    is_active: true,
  },
  {
    id: 'proc-7',
    tenant_id: 'tenant-123',
    code: 'PREV-01',
    name: 'Profilaxis Dental y Destartraje',
    category: 'prevencion',
    base_price: 30.0,
    estimated_duration_min: 30,
    requires_tooth: false,
    requires_surfaces: false,
    applies_to_sextant: false,
    applies_to_arch: true,
    is_active: true,
  },
  {
    id: 'proc-8',
    tenant_id: 'tenant-123',
    code: 'PREV-02',
    name: 'Aplicación de Flúor Barniz',
    category: 'prevencion',
    base_price: 25.0,
    estimated_duration_min: 20,
    requires_tooth: false,
    requires_surfaces: false,
    applies_to_sextant: false,
    applies_to_arch: true,
    is_active: true,
  },
  {
    id: 'proc-9',
    tenant_id: 'tenant-123',
    code: 'PREV-03',
    name: 'Sellante de Fosas y Fisuras',
    category: 'prevencion',
    base_price: 20.0,
    estimated_duration_min: 20,
    requires_tooth: true,
    requires_surfaces: true,
    applies_to_sextant: false,
    applies_to_arch: false,
    is_active: true,
  },
  {
    id: 'proc-10',
    tenant_id: 'tenant-123',
    code: 'CIR-01',
    name: 'Exodoncia Simple',
    category: 'cirugia',
    base_price: 40.0,
    estimated_duration_min: 30,
    requires_tooth: true,
    requires_surfaces: false,
    applies_to_sextant: false,
    applies_to_arch: false,
    is_active: true,
  },
  {
    id: 'proc-11',
    tenant_id: 'tenant-123',
    code: 'CIR-02',
    name: 'Exodoncia Quirúrgica / Tercer Molar',
    category: 'cirugia',
    base_price: 110.0,
    estimated_duration_min: 60,
    requires_tooth: true,
    requires_surfaces: false,
    applies_to_sextant: false,
    applies_to_arch: false,
    is_active: true,
  },
  {
    id: 'proc-12',
    tenant_id: 'tenant-123',
    code: 'PROT-01',
    name: 'Corona Zirconio Monolítico',
    category: 'protesis',
    base_price: 280.0,
    estimated_duration_min: 60,
    requires_tooth: true,
    requires_surfaces: false,
    applies_to_sextant: false,
    applies_to_arch: false,
    is_active: true,
  },
  {
    id: 'proc-13',
    tenant_id: 'tenant-123',
    code: 'PROT-02',
    name: 'Incrustación Estética Cerámica',
    category: 'protesis',
    base_price: 180.0,
    estimated_duration_min: 45,
    requires_tooth: true,
    requires_surfaces: true,
    applies_to_sextant: false,
    applies_to_arch: false,
    is_active: true,
  },
  {
    id: 'proc-14',
    tenant_id: 'tenant-123',
    code: 'PERIO-01',
    name: 'Raspado y Alisado Radicular por Sextante',
    category: 'periodoncia',
    base_price: 45.0,
    estimated_duration_min: 45,
    requires_tooth: false,
    requires_surfaces: false,
    applies_to_sextant: true,
    applies_to_arch: false,
    is_active: true,
  },
  {
    id: 'proc-15',
    tenant_id: 'tenant-123',
    code: 'DIAG-01',
    name: 'Evaluación y Diagnóstico Odontológico Integral',
    category: 'diagnostico',
    base_price: 20.0,
    estimated_duration_min: 30,
    requires_tooth: false,
    requires_surfaces: false,
    applies_to_sextant: false,
    applies_to_arch: false,
    is_active: true,
  },
  {
    id: 'proc-16',
    tenant_id: 'tenant-123',
    code: 'ORTO-01',
    name: 'Instalación de Brackets Metálicos Bimaxilar',
    category: 'ortodoncia',
    base_price: 450.0,
    estimated_duration_min: 90,
    requires_tooth: false,
    requires_surfaces: false,
    applies_to_sextant: false,
    applies_to_arch: true,
    is_active: false, // inactivo para probar filtros
  },
]

describe('Catálogo Maestro de Prestaciones - Helpers y Dominio', () => {
  it('formatea correctamente los aranceles monetarios', () => {
    expect(formatPrice(35)).toBe('$35.00')
    expect(formatPrice(120.5)).toBe('$120.50')
    expect(formatPrice(0)).toBe('$0.00')
    expect(formatPrice(NaN)).toBe('$0.00')
  })

  it('obtiene las etiquetas legibles de las categorías', () => {
    expect(getCategoryLabel('operatoria')).toBe('Operatoria')
    expect(getCategoryLabel('endodoncia')).toBe('Endodoncia')
    expect(getCategoryLabel('cirugia')).toBe('Cirugía')
    expect(getCategoryLabel('protesis')).toBe('Prótesis')
    expect(getCategoryLabel('desconocida')).toBe('desconocida')
  })

  it('devuelve clases css de insignias por categoría', () => {
    expect(getCategoryBadgeClasses('operatoria')).toContain('bg-blue-50')
    expect(getCategoryBadgeClasses('cirugia')).toContain('bg-rose-50')
  })

  describe('filterProcedures', () => {
    it('filtra prestaciones por texto en código o nombre', () => {
      const resinas = filterProcedures(MOCK_PROCEDURES, { search: 'RES-' })
      expect(resinas).toHaveLength(3)
      expect(resinas.map((r) => r.code)).toEqual(['RES-01', 'RES-02', 'RES-03'])

      const zirc = filterProcedures(MOCK_PROCEDURES, { search: 'zirconio' })
      expect(zirc).toHaveLength(1)
      expect(zirc[0].code).toBe('PROT-01')
    })

    it('filtra prestaciones por categoría clínica', () => {
      const endos = filterProcedures(MOCK_PROCEDURES, { category: 'endodoncia' })
      expect(endos).toHaveLength(3)
      expect(endos.every((e) => e.category === 'endodoncia')).toBe(true)
    })

    it('respeta el filtro activeOnly', () => {
      const activos = filterProcedures(MOCK_PROCEDURES, { activeOnly: true })
      expect(activos.find((p) => p.code === 'ORTO-01')).toBeUndefined()

      const todos = filterProcedures(MOCK_PROCEDURES, { activeOnly: false })
      expect(todos.find((p) => p.code === 'ORTO-01')).toBeDefined()
    })

    it('filtra prestaciones por reglas clínicas (requiere diente / caras / sextante / arcada)', () => {
      const conCaras = filterProcedures(MOCK_PROCEDURES, { requiresSurfaces: true })
      // RES-01, RES-02, RES-03, PREV-03, PROT-02
      expect(conCaras).toHaveLength(5)
      expect(conCaras.every((p) => p.requires_surfaces)).toBe(true)

      const conSextante = filterProcedures(MOCK_PROCEDURES, { appliesToSextant: true })
      expect(conSextante).toHaveLength(1)
      expect(conSextante[0].code).toBe('PERIO-01')

      const conArcada = filterProcedures(MOCK_PROCEDURES, { appliesToArch: true, activeOnly: true })
      expect(conArcada).toHaveLength(2) // PREV-01 y PREV-02 (ORTO-01 está inactivo)
    })
  })

  describe('validateProcedureRules', () => {
    const procResina = MOCK_PROCEDURES[0] // requires_tooth: true, requires_surfaces: true
    const procPerio = MOCK_PROCEDURES[13] // applies_to_sextant: true
    const procProfilaxis = MOCK_PROCEDURES[6] // applies_to_arch: true
    const procDiag = MOCK_PROCEDURES[14] // sin requisitos específicos

    it('falla cuando una prestación requiere diente y no se envía pieza', () => {
      const res = validateProcedureRules(procResina, {})
      expect(res.isValid).toBe(false)
      expect(res.errors[0]).toContain('pieza dental')
    })

    it('falla cuando una prestación requiere caras y no se indican caras', () => {
      const res = validateProcedureRules(procResina, { toothNumber: 16, surfaces: [] })
      expect(res.isValid).toBe(false)
      expect(res.errors[0]).toContain('cara anatómica')
    })

    it('valida con éxito cuando se cumplen diente y caras', () => {
      const res = validateProcedureRules(procResina, {
        toothNumber: 16,
        surfaces: ['O', 'M'],
      })
      expect(res.isValid).toBe(true)
      expect(res.errors).toHaveLength(0)
    })

    it('valida y exige sextante para prestaciones periodontales', () => {
      const resInvalido = validateProcedureRules(procPerio, {})
      expect(resInvalido.isValid).toBe(false)
      expect(resInvalido.errors[0]).toContain('sextante')

      const resValido = validateProcedureRules(procPerio, { sextant: 'S1' })
      expect(resValido.isValid).toBe(true)
    })

    it('valida y exige arcada para prestaciones generales de arcada', () => {
      const resInvalido = validateProcedureRules(procProfilaxis, {})
      expect(resInvalido.isValid).toBe(false)
      expect(resInvalido.errors[0]).toContain('arcada')

      const resValido = validateProcedureRules(procProfilaxis, { arch: 'AS' })
      expect(resValido.isValid).toBe(true)
    })

    it('valida sin errores prestaciones generales sin restricciones', () => {
      const res = validateProcedureRules(procDiag, {})
      expect(res.isValid).toBe(true)
      expect(res.errors).toHaveLength(0)
    })
  })
})

describe('ProcedureCatalogModal Component', () => {
  const mockOnClose = vi.fn()
  const mockOnSelect = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    cleanup()
  })

  it('no renderiza nada cuando isOpen es false', () => {
    const { container } = render(
      React.createElement(ProcedureCatalogModal, {
        isOpen: false,
        onClose: mockOnClose,
        onSelectProcedure: mockOnSelect,
        procedures: MOCK_PROCEDURES,
      })
    )
    expect(container.firstChild).toBeNull()
  })

  it('renderiza la lista de prestaciones y aranceles cuando isOpen es true', () => {
    render(
      React.createElement(ProcedureCatalogModal, {
        isOpen: true,
        onClose: mockOnClose,
        onSelectProcedure: mockOnSelect,
        procedures: MOCK_PROCEDURES,
      })
    )

    expect(screen.getByText('Catálogo de Prestaciones Odontológicas')).toBeInTheDocument()
    expect(screen.getByText('RES-01')).toBeInTheDocument()
    expect(screen.getByText('Obturación Resina Simple (1 cara)')).toBeInTheDocument()
    expect(screen.getByText('$35.00')).toBeInTheDocument()
    expect(screen.getByText('ENDO-01')).toBeInTheDocument()
    expect(screen.getByText('$120.00')).toBeInTheDocument()
  })

  it('permite filtrar interactivamente mediante el input de búsqueda', () => {
    render(
      React.createElement(ProcedureCatalogModal, {
        isOpen: true,
        onClose: mockOnClose,
        onSelectProcedure: mockOnSelect,
        procedures: MOCK_PROCEDURES,
      })
    )

    const searchInput = screen.getByPlaceholderText(/buscar por código/i)
    fireEvent.change(searchInput, { target: { value: 'Zirconio' } })

    expect(screen.getByText('PROT-01')).toBeInTheDocument()
    expect(screen.getByText('Corona Zirconio Monolítico')).toBeInTheDocument()
    expect(screen.queryByText('RES-01')).not.toBeInTheDocument()
  })

  it('filtra por categorías al hacer click en los botones de categoría', () => {
    render(
      React.createElement(ProcedureCatalogModal, {
        isOpen: true,
        onClose: mockOnClose,
        onSelectProcedure: mockOnSelect,
        procedures: MOCK_PROCEDURES,
      })
    )

    const cirugiaBtn = screen.getByRole('button', { name: 'Cirugía' })
    fireEvent.click(cirugiaBtn)

    expect(screen.getByText('CIR-01')).toBeInTheDocument()
    expect(screen.getByText('Exodoncia Simple')).toBeInTheDocument()
    expect(screen.queryByText('RES-01')).not.toBeInTheDocument()
  })

  it('selecciona un procedimiento al pulsar el botón Seleccionar y cierra el modal', () => {
    render(
      React.createElement(ProcedureCatalogModal, {
        isOpen: true,
        onClose: mockOnClose,
        onSelectProcedure: mockOnSelect,
        procedures: MOCK_PROCEDURES,
      })
    )

    const selectButtons = screen.getAllByRole('button', { name: /seleccionar/i })
    fireEvent.click(selectButtons[0]) // Seleccionar RES-01

    expect(mockOnSelect).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'RES-01',
        name: 'Obturación Resina Simple (1 cara)',
      })
    )
    expect(mockOnClose).toHaveBeenCalledTimes(1)
  })

  it('invoca onClose al presionar el botón de cerrar', () => {
    render(
      React.createElement(ProcedureCatalogModal, {
        isOpen: true,
        onClose: mockOnClose,
        onSelectProcedure: mockOnSelect,
        procedures: MOCK_PROCEDURES,
      })
    )

    const closeBtn = screen.getByRole('button', { name: /cerrar modal/i })
    fireEvent.click(closeBtn)
    expect(mockOnClose).toHaveBeenCalledTimes(1)
  })
})

describe('ProcedureCatalogSelector Component', () => {
  const mockOnSelect = vi.fn()
  const mockOnClear = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    cleanup()
  })

  it('renderiza el selector con placeholder inicial', () => {
    render(
      React.createElement(ProcedureCatalogSelector, {
        procedures: MOCK_PROCEDURES,
        onSelectProcedure: mockOnSelect,
        onClearProcedure: mockOnClear,
        placeholder: 'Elegir prestación clínica...',
      })
    )

    expect(screen.getByPlaceholderText('Elegir prestación clínica...')).toBeInTheDocument()
  })

  it('muestra la prestación seleccionada cuando se provee selectedProcedureId', () => {
    render(
      React.createElement(ProcedureCatalogSelector, {
        procedures: MOCK_PROCEDURES,
        selectedProcedureId: 'proc-1',
        onSelectProcedure: mockOnSelect,
        onClearProcedure: mockOnClear,
      })
    )

    expect(screen.getByText('RES-01')).toBeInTheDocument()
    expect(screen.getByText('Obturación Resina Simple (1 cara)')).toBeInTheDocument()
    expect(screen.getByText('$35.00')).toBeInTheDocument()
  })

  it('permite limpiar la selección con el botón de borrar', () => {
    render(
      React.createElement(ProcedureCatalogSelector, {
        procedures: MOCK_PROCEDURES,
        selectedProcedureId: 'proc-1',
        onSelectProcedure: mockOnSelect,
        onClearProcedure: mockOnClear,
      })
    )

    const clearBtn = screen.getByTitle('Cambiar prestación')
    fireEvent.click(clearBtn)
    expect(mockOnClear).toHaveBeenCalledTimes(1)
  })

  it('permite pasar selectedProcedure directamente como objeto', () => {
    const proc = MOCK_PROCEDURES[0]
    render(
      React.createElement(ProcedureCatalogSelector, {
        procedures: MOCK_PROCEDURES,
        selectedProcedure: proc,
        onSelectProcedure: mockOnSelect,
        onClearProcedure: mockOnClear,
      })
    )

    expect(screen.getByText('RES-01')).toBeInTheDocument()
    expect(screen.getByText('Obturación Resina Simple (1 cara)')).toBeInTheDocument()
  })

  it('notifica onValidationChange cuando cambia la prestación o el contexto', () => {
    const onValidationChange = vi.fn()
    const procWithTooth = MOCK_PROCEDURES[0] // requires_tooth: true

    render(
      React.createElement(ProcedureCatalogSelector, {
        procedures: MOCK_PROCEDURES,
        selectedProcedure: procWithTooth,
        selectionContext: { toothNumber: null }, // falta diente
        onSelectProcedure: mockOnSelect,
        onValidationChange,
      })
    )

    expect(onValidationChange).toHaveBeenCalledWith(
      expect.objectContaining({
        isValid: false,
        errors: expect.arrayContaining([expect.stringContaining('pieza dental')]),
      })
    )
  })
})

describe('Reglas de Seguridad y Persistencia de Procedimientos', () => {
  it('soporta tenant_id null para prestaciones globales base del sistema', () => {
    const globalProcedure: DentalProcedure = {
      id: SEED_PROCEDURE_IDS.RES_01,
      tenant_id: null,
      code: 'RES-01',
      name: 'Obturación Resina Simple (1 cara)',
      category: 'operatoria',
      base_price: 35.0,
      requires_tooth: true,
      requires_surfaces: true,
      applies_to_sextant: false,
      applies_to_arch: false,
      is_active: true,
    }

    expect(globalProcedure.tenant_id).toBeNull()
    expect(canMutateProcedure(globalProcedure)).toBe(false)
  })

  it('permite mutar procedimientos propios del tenant pero no globales', () => {
    const tenantProc: DentalProcedure = {
      id: 'custom-proc-1',
      tenant_id: 'tenant-123',
      code: 'CUST-01',
      name: 'Procedimiento Propio',
      category: 'operatoria',
      base_price: 50.0,
      requires_tooth: false,
      requires_surfaces: false,
      applies_to_sextant: false,
      applies_to_arch: false,
      is_active: true,
    }

    const globalProc: DentalProcedure = {
      id: SEED_PROCEDURE_IDS.ENDO_01,
      tenant_id: null,
      code: 'ENDO-01',
      name: 'Endodoncia Unirradicular',
      category: 'endodoncia',
      base_price: 120.0,
      requires_tooth: true,
      requires_surfaces: false,
      applies_to_sextant: false,
      applies_to_arch: false,
      is_active: true,
    }

    expect(canMutateProcedure(tenantProc)).toBe(true)
    expect(canMutateProcedure(globalProc)).toBe(false)
  })

  it('contiene identificadores UUID determinísticos y reales para las 16 prestaciones del seed', () => {
    expect(Object.keys(SEED_PROCEDURE_IDS)).toHaveLength(16)
    expect(SEED_PROCEDURE_IDS.RES_01).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
    expect(SEED_PROCEDURE_IDS.ORTO_01).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
  })
})
