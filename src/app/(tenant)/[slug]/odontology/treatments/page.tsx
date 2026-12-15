import { createClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { AlertCircle, ArrowLeft, CreditCard, User } from 'lucide-react'
import { SupabaseClient } from '@supabase/supabase-js'
import TreatmentPlanWorkspace from '@/components/odontology/treatment/TreatmentPlanWorkspace'
import { DentalCatalogItem } from '@/components/odontology/treatment/treatmentPlanHelpers'
import {
  ClinicalEvolution,
  ProcedureCategory,
  TreatmentPlan,
} from '@/types/treatment'
import { getTreatmentPlans } from './actions'
import { getPlanEvolutions } from '../evolution/actions'

interface Props {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ patientId?: string | string[] }>
}

interface PatientRow {
  id: string
  first_name: string
  last_name: string
  cedula: string | null
  phone?: string | null
}

interface DentalProcedureRow {
  id: string
  tenant_id: string | null
  code: string
  name: string
  category: ProcedureCategory
  base_price: number | string
  estimated_duration_min?: number | string | null
  requires_tooth: boolean
  requires_surfaces: boolean
  applies_to_sextant: boolean
  applies_to_arch: boolean
  description?: string | null
  is_active: boolean
}

async function loadCatalogProcedures(
  supabase: SupabaseClient,
  tenantId: string
): Promise<DentalCatalogItem[]> {
  const [tenantResult, globalResult] = await Promise.all([
    supabase
      .from('dental_procedures')
      .select('*')
      .eq('is_active', true)
      .eq('tenant_id', tenantId)
      .order('name', { ascending: true }),
    supabase
      .from('dental_procedures')
      .select('*')
      .eq('is_active', true)
      .is('tenant_id', null)
      .order('name', { ascending: true }),
  ])

  const queryErrors = [tenantResult.error, globalResult.error].filter(Boolean)
  if (queryErrors.length > 0) {
    const message = queryErrors
      .map((error) => error?.message)
      .filter(Boolean)
      .join('; ')
    throw new Error(
      `Error al cargar el catálogo de prestaciones: ${message || 'consulta fallida'}`
    )
  }

  const rows = [
    ...((tenantResult.data ?? []) as unknown as DentalProcedureRow[]),
    ...((globalResult.data ?? []) as unknown as DentalProcedureRow[]),
  ]

  const byId = new Map<string, DentalCatalogItem>()
  const seenCodes = new Set<string>()

  for (const row of rows) {
    if (!row || row.is_active !== true) continue
    if (row.tenant_id !== null && row.tenant_id !== tenantId) continue

    const normalizedCode = row.code?.trim().toLowerCase()
    if (byId.has(row.id) || (normalizedCode && seenCodes.has(normalizedCode))) continue

    const rawDuration = row.estimated_duration_min
    const parsedDuration =
      rawDuration !== null && rawDuration !== undefined ? Number(rawDuration) : undefined

    byId.set(row.id, {
      id: row.id,
      code: row.code,
      name: row.name,
      category: row.category,
      base_price: Number(row.base_price),
      estimated_duration_min:
        parsedDuration !== undefined && !Number.isNaN(parsedDuration)
          ? parsedDuration
          : undefined,
      requires_tooth: Boolean(row.requires_tooth),
      requires_surfaces: Boolean(row.requires_surfaces),
      applies_to_sextant: Boolean(row.applies_to_sextant),
      applies_to_arch: Boolean(row.applies_to_arch),
      description: row.description ?? null,
      is_active: true,
    })

    if (normalizedCode) seenCodes.add(normalizedCode)
  }

  return Array.from(byId.values())
}

export default async function TreatmentPlansPage({ params, searchParams }: Props) {
  const { slug } = await params
  const resolvedSearchParams = await searchParams
  const patientId =
    typeof resolvedSearchParams.patientId === 'string'
      ? resolvedSearchParams.patientId
      : undefined
  const supabase = await createClient()

  // 1. Obtener sesión del usuario y membresía en el tenant
  const { data: userData } = await supabase.auth.getUser()
  const user = userData?.user
  if (!user) return notFound()

  const { data: membership } = await supabase
    .from('tenant_members')
    .select('tenant_id, tenants!inner(id, slug)')
    .eq('user_id', user.id)
    .eq('tenants.slug', slug)
    .maybeSingle()

  if (!membership) return notFound()

  // 2. Si hay un paciente específico, cargamos sus planes, catálogo y evoluciones
  if (patientId) {
    const { data: patientRaw } = await supabase
      .from('patients')
      .select('id, first_name, last_name, cedula, phone')
      .eq('id', patientId)
      .eq('tenant_id', membership.tenant_id)
      .single()

    if (!patientRaw) return notFound()

    const patient = patientRaw as unknown as PatientRow
    let plans: TreatmentPlan[] = []
    let catalogProcedures: DentalCatalogItem[] = []
    let loadError: string | null = null

    try {
      plans = await getTreatmentPlans(patientId, slug)
      catalogProcedures = await loadCatalogProcedures(supabase, membership.tenant_id)
    } catch (err: unknown) {
      loadError =
        err instanceof Error
          ? err.message
          : 'No se pudieron cargar los datos del plan de tratamiento.'
    }

    let initialEvolutions: ClinicalEvolution[] = []
    let evolutionLoadError: string | null = null
    if (!loadError) {
      const selectedPlan = plans.find((plan) => plan.is_primary) ?? plans[0] ?? null
      if (selectedPlan) {
        try {
          const evolutionResult = await getPlanEvolutions(selectedPlan.id)
          if (evolutionResult.success) {
            initialEvolutions = evolutionResult.data
          } else {
            evolutionLoadError =
              evolutionResult.error ||
              'No se pudieron cargar las evoluciones clínicas del plan.'
          }
        } catch (err: unknown) {
          evolutionLoadError =
            err instanceof Error
              ? err.message
              : 'No se pudieron cargar las evoluciones clínicas del plan.'
        }
      }
    }

    const metadataFullName = user.user_metadata?.full_name
    const currentDoctorName =
      typeof metadataFullName === 'string' && metadataFullName.trim() !== ''
        ? metadataFullName.trim()
        : typeof user.email === 'string' && user.email.trim() !== ''
          ? user.email.trim()
          : 'Dr. Tratante'

    return (
      <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        {/* Navigation Breadcrumb & Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gray-100">
          <div>
            <Link
              href={`/${slug}/odontology`}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-500 hover:text-blue-600 transition mb-2"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Volver a Odontología
            </Link>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
                <CreditCard className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-xl font-black text-gray-900 tracking-tight">
                  Planes de Tratamiento & Presupuestos
                </h1>
                <p className="text-xs text-gray-500">
                  Paciente:{' '}
                  <span className="font-bold text-gray-700">
                    {patient.first_name} {patient.last_name}
                  </span>
                  {patient.cedula && (
                    <span className="ml-1 text-gray-400">({patient.cedula})</span>
                  )}
                </p>
              </div>
            </div>
          </div>
        </div>

        {loadError ? (
          <div
            role="alert"
            className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-2xl text-xs font-bold flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-black">
                No se pudieron cargar los datos del plan de tratamiento
              </p>
              <p className="font-medium">{loadError}</p>
            </div>
          </div>
        ) : (
          <>
            {evolutionLoadError && (
              <div
                role="alert"
                className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-2xl text-xs font-bold flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-black">
                    No se pudieron cargar las evoluciones clínicas del plan
                  </p>
                  <p className="font-medium">{evolutionLoadError}</p>
                </div>
              </div>
            )}
            <TreatmentPlanWorkspace
              key={patient.id}
              patientId={patient.id}
              slug={slug}
              initialPlans={plans}
              initialEvolutions={initialEvolutions}
              catalogProcedures={catalogProcedures}
              currentDoctor={{ id: user.id, name: currentDoctorName }}
            />
          </>
        )}
      </div>
    )
  }

  // 3. Si no hay patientId seleccionado, listamos los pacientes recientes para seleccionar
  const { data: recentPatientsRaw } = await supabase
    .from('patients')
    .select('id, first_name, last_name, cedula, phone')
    .eq('tenant_id', membership.tenant_id)
    .order('created_at', { ascending: false })
    .limit(20)

  const recentPatients = (recentPatientsRaw || []) as unknown as PatientRow[]

  return (
    <div className="max-w-4xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="pb-4 border-b border-gray-100">
        <Link
          href={`/${slug}/odontology`}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-500 hover:text-blue-600 transition mb-2"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Volver a Odontología
        </Link>
        <h1 className="text-xl font-black text-gray-900 tracking-tight">
          Planes de Tratamiento & Presupuestos
        </h1>
        <p className="text-xs text-gray-500 mt-1">
          Seleccioná un paciente para gestionar sus planes de tratamiento clínico y
          cotizaciones financieras.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {recentPatients.map((p) => (
          <Link
            key={p.id}
            href={`/${slug}/odontology/treatments?patientId=${p.id}`}
            className="p-4 rounded-2xl bg-white border border-gray-100 hover:border-blue-300 hover:shadow-sm transition flex items-center justify-between group"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold group-hover:bg-blue-600 group-hover:text-white transition">
                <User className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-bold text-gray-900 group-hover:text-blue-600 transition">
                  {p.first_name} {p.last_name}
                </div>
                <div className="text-xs text-gray-500">C.I.: {p.cedula || 'S/N'}</div>
              </div>
            </div>
            <span className="text-xs font-bold text-blue-600 opacity-0 group-hover:opacity-100 transition">
              Abrir Presupuestos →
            </span>
          </Link>
        ))}

        {recentPatients.length === 0 && (
          <div className="col-span-2 text-center p-8 bg-gray-50 rounded-2xl text-xs text-gray-500">
            No se encontraron pacientes registrados en este consultorio.
          </div>
        )}
      </div>
    </div>
  )
}
