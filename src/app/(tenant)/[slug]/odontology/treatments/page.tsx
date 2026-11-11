import { createClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, User, Calendar, CreditCard, Sparkles } from 'lucide-react'
import TreatmentPlanManager from '@/components/odontology/treatment/TreatmentPlanManager'
import { TreatmentPlan } from '@/types/treatment'
import { getTreatmentPlans } from './actions'

interface Props {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ patientId?: string }>
}

interface PatientRow {
  id: string
  first_name: string
  last_name: string
  cedula: string | null
  phone?: string | null
}

export default async function TreatmentPlansPage({ params, searchParams }: Props) {
  const { slug } = await params
  const { patientId } = await searchParams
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

  // 2. Si hay un paciente específico, cargamos sus planes y renderizamos el manager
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
    try {
      plans = await getTreatmentPlans(patientId)
    } catch {
      plans = []
    }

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
                  Paciente: <span className="font-bold text-gray-700">{patient.first_name} {patient.last_name}</span>
                  {patient.cedula && <span className="ml-1 text-gray-400">({patient.cedula})</span>}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Módulo Principal de Tratamiento & Presupuesto */}
        <TreatmentPlanManager
          initialPlans={plans}
          patientId={patient.id}
          slug={slug}
        />
      </div>
    )
  }

  // 3. Si no hay patientId seleccionado, listamos los pacientes recientes para seleccionar
  const { data: recentPatients } = await supabase
    .from('patients')
    .select('id, first_name, last_name, cedula, phone')
    .eq('tenant_id', membership.tenant_id)
    .order('created_at', { ascending: false })
    .limit(20)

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
          Seleccioná un paciente para gestionar sus planes de tratamiento clínico y cotizaciones financieras.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {(recentPatients || []).map((p) => (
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

        {(!recentPatients || recentPatients.length === 0) && (
          <div className="col-span-2 text-center p-8 bg-gray-50 rounded-2xl text-xs text-gray-500">
            No se encontraron pacientes registrados en este consultorio.
          </div>
        )}
      </div>
    </div>
  )
}
