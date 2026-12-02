import { z } from 'zod'

import { createServiceRoleClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { BUCKET_MANDATO_SEPA } from '@/shared/lib/adjuntos/storage'
import { logger } from '@/shared/lib/logger'

import { MOTIVO_MAX, MOTIVO_MIN, MOTIVOS_TIPO } from '@/features/datos-bloqueados/types'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const Cuerpo = z.object({
  centroId: z.string().uuid(),
  sujetoTipo: z.enum(['nino', 'usuario']),
  sujetoId: z.string().uuid(),
  mandatoId: z.string().uuid(),
  motivoTipo: z.enum(MOTIVOS_TIPO),
  motivo: z.string().trim().min(MOTIVO_MIN).max(MOTIVO_MAX),
})

function noDisponible(status: number): Response {
  return new Response(status === 404 ? 'Not found' : 'Unavailable', {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}

/**
 * El PDF de un mandato cerrado (su titular purgado, o su familia sin nadie), por datos bloqueados
 * (`20270221120000`): solo la titular, con motivo. `abrir_mandato_bloqueado` lo autoriza con la sesión y deja su
 * fila en `accesos_datos_bloqueados` y en `lecturas_mandato_sepa` ANTES de que esta ruta lea un byte; los bytes los
 * lee el servidor (ninguna sesión lee el bucket) y se entregan sin caché. POST: el motivo no va en la URL.
 */
export async function POST(request: Request): Promise<Response> {
  const parsed = Cuerpo.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return noDisponible(400)
  const d = parsed.data

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('abrir_mandato_bloqueado', {
    p_centro_id: d.centroId,
    p_sujeto_tipo: d.sujetoTipo,
    p_sujeto_id: d.sujetoId,
    p_mandato_id: d.mandatoId,
    p_motivo_tipo: d.motivoTipo,
    p_motivo: d.motivo,
  })
  if (error) return noDisponible(error.code === '42501' ? 403 : error.code === '55000' ? 404 : 500)
  const fila = data?.[0]
  if (!fila?.documento_path) return noDisponible(404)

  // La ruta sale de la base (la fila autorizada), no del navegador.
  const { data: blob, error: errBytes } = await createServiceRoleClient()
    .storage.from(BUCKET_MANDATO_SEPA)
    .download(fila.documento_path)
  if (errBytes || !blob) {
    // La consulta ya quedó apuntada: abrir y no ver es un fallo que se ve, no un hueco.
    logger.error('mandato bloqueado: consulta apuntada sin bytes', errBytes?.message ?? 'sin bytes')
    return noDisponible(500)
  }
  return new Response(Buffer.from(await blob.arrayBuffer()), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="mandato-sepa-${fila.identificador_mandato ?? d.mandatoId}.pdf"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
