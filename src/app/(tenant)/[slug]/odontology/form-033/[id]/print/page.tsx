import { getDentalRecord, getOdontogramTeeth, getPrescriptions, getTreatmentSessions } from '../../../actions'
import { createClient } from '@/lib/supabase/server'
import PrintContent, { DentalRecord } from './PrintContent'

interface Props {
  params: Promise<{ slug: string; id: string }>
  searchParams: Promise<{ type?: string }>
}

export default async function PrintForm033Page({ params, searchParams }: Props) {
  const { slug, id } = await params
  const { type } = await searchParams

  const [record, teeth, prescriptions, sessions] = await Promise.all([
    getDentalRecord(slug, id),
    getOdontogramTeeth(slug, id),
    getPrescriptions(slug, id),
    getTreatmentSessions(slug, id),
  ])

  // Bloque O: el documento debe identificar al profesional que lo emite, no a la
  // clinica. Si la sesion no trae nombre, se imprime en blanco (se firma a mano).
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const metadata = (user?.user_metadata ?? {}) as { full_name?: string; name?: string }
  const professionalName = metadata.full_name ?? metadata.name ?? null

  if (!record) {
    return (
      <div className="text-center py-16">
        <h2 className="text-2xl font-bold text-gray-900">Historia clínica no encontrada</h2>
      </div>
    )
  }

  return (
    <PrintContent
      record={record as unknown as DentalRecord}
      teeth={teeth}
      prescriptions={prescriptions}
      sessions={sessions}
      slug={slug}
      id={id}
      type={type}
      professionalName={professionalName}
    />
  )
}
