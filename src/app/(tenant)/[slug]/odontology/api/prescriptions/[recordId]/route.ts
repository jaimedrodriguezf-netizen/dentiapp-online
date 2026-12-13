import { createClient } from '@/lib/supabase/server'
import { NextResponse } from 'next/server'
import { getTenantId } from '../../../actions'

interface PrescriptionItem {
  id?: string
  medication_id?: string | null
  medication_name: string
  dosage: string
  frequency: string
  duration: string
  instructions: string
  quantity: number | null
}

const unauthorized = () => NextResponse.json({ error: 'No autorizado' }, { status: 401 })
const forbidden = () => NextResponse.json({ error: 'No autorizado' }, { status: 403 })
const serverError = () => NextResponse.json({ error: 'No se pudo completar la operación' }, { status: 500 })

/**
 * S12: el Route Handler no puede confiar sólo en el redirect del proxy. Exige
 * sesión y membresía al tenant antes de leer o escribir recetas.
 */
type AccessDenied = { ok: false; response: NextResponse }
type AccessGranted = {
  ok: true
  supabase: Awaited<ReturnType<typeof createClient>>
  tenantId: string
}

async function authorize(slug: string): Promise<AccessDenied | AccessGranted> {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false, response: unauthorized() }

  const tenantId = await getTenantId(slug)
  if (!tenantId) return { ok: false, response: forbidden() }

  const { data: membership } = await supabase
    .from('tenant_members')
    .select('id')
    .eq('user_id', user.id)
    .eq('tenant_id', tenantId)
    .maybeSingle()

  if (!membership) return { ok: false, response: forbidden() }

  return { ok: true, supabase, tenantId }
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string; recordId: string }> }
) {
  const { slug, recordId } = await params
  const access = await authorize(slug)
  if (!access.ok) return access.response

  const { data, error } = await access.supabase
    .from('prescriptions')
    .select('*')
    .eq('dental_record_id', recordId)
    .eq('tenant_id', access.tenantId)
    .order('created_at', { ascending: true })

  if (error) return serverError()
  return NextResponse.json(data)
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ slug: string; recordId: string }> }
) {
  const { slug, recordId } = await params
  const access = await authorize(slug)
  if (!access.ok) return access.response

  const { items } = await request.json() as { items: PrescriptionItem[] }

  if (!items || !Array.isArray(items)) {
    return NextResponse.json({ error: 'Invalid items' }, { status: 400 })
  }

  // Delete existing ones for this record
  const { error: deleteError } = await access.supabase
    .from('prescriptions')
    .delete()
    .eq('dental_record_id', recordId)
    .eq('tenant_id', access.tenantId)

  if (deleteError) return serverError()

  if (items.length === 0) {
    return NextResponse.json({ success: true })
  }

  // Insert new ones with tenant_id
  const { error: insertError } = await access.supabase
    .from('prescriptions')
    .insert(
      items.map((item) => ({
        dental_record_id: recordId,
        tenant_id: access.tenantId,
        medication_id: item.medication_id || null,
        medication_name: item.medication_name,
        dosage: item.dosage,
        frequency: item.frequency,
        duration: item.duration,
        instructions: item.instructions,
        quantity: item.quantity,
      }))
    )

  if (insertError) return serverError()

  return NextResponse.json({ success: true })
}
