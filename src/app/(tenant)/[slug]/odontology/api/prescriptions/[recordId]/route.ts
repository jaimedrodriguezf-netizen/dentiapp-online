import { NextResponse } from 'next/server'
import {
  requirePermission,
  type PermissionContext,
  type PermissionKey,
} from '@/lib/auth/requirePermission'
import { getDentalRecordLockError } from '../../../odontogramSync'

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

// 401/403 genéricos: el llamador no recibe detalles internos.
const denied = (status: 401 | 403) =>
  NextResponse.json({ error: 'No autorizado' }, { status })
const serverError = () => NextResponse.json({ error: 'No se pudo completar la operación' }, { status: 500 })

/**
 * S12: el Route Handler no puede confiar sólo en el redirect del proxy. Exige
 * sesión y membresía al tenant antes de leer o escribir recetas.
 * S14: además exige el permiso del rol del llamador (matriz `role_permissions`).
 * S15: el POST no reescribe las recetas de un registro cerrado (409).
 */
type AccessDenied = { ok: false; response: NextResponse }
type AccessGranted = { ok: true; ctx: PermissionContext }

async function authorize(slug: string, permissionKey: PermissionKey): Promise<AccessDenied | AccessGranted> {
  const access = await requirePermission(slug, permissionKey)
  if (!access.ok) return { ok: false, response: denied(access.status) }

  return { ok: true, ctx: access.ctx }
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string; recordId: string }> }
) {
  const { slug, recordId } = await params
  const access = await authorize(slug, 'view_odontology')
  if (!access.ok) return access.response

  const { supabase, tenantId } = access.ctx
  const { data, error } = await supabase
    .from('prescriptions')
    .select('*')
    .eq('dental_record_id', recordId)
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: true })

  if (error) return serverError()
  return NextResponse.json(data)
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ slug: string; recordId: string }> }
) {
  const { slug, recordId } = await params
  const access = await authorize(slug, 'create_form033')
  if (!access.ok) return access.response

  const { supabase, tenantId } = access.ctx

  const { items } = await request.json() as { items: PrescriptionItem[] }

  if (!items || !Array.isArray(items)) {
    return NextResponse.json({ error: 'Invalid items' }, { status: 400 })
  }

  // S15: se lee el estado del registro antes de cualquier escritura. Un
  // Formulario 033 cerrado (signed_locked) no admite recetas nuevas.
  const { data: record, error: recordError } = await supabase
    .from('dental_records')
    .select('status')
    .eq('id', recordId)
    .eq('tenant_id', tenantId)
    .maybeSingle()

  if (recordError) return serverError()
  if (!record) return NextResponse.json({ error: 'Registro clínico no encontrado' }, { status: 404 })

  const lockError = getDentalRecordLockError((record as { status?: string | null }).status)
  if (lockError) return NextResponse.json({ error: lockError }, { status: 409 })

  // Delete existing ones for this record
  const { error: deleteError } = await supabase
    .from('prescriptions')
    .delete()
    .eq('dental_record_id', recordId)
    .eq('tenant_id', tenantId)

  if (deleteError) return serverError()

  if (items.length === 0) {
    return NextResponse.json({ success: true })
  }

  // Insert new ones with tenant_id
  const { error: insertError } = await supabase
    .from('prescriptions')
    .insert(
      items.map((item) => ({
        dental_record_id: recordId,
        tenant_id: tenantId,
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
