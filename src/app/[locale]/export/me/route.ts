import { getTranslations } from 'next-intl/server'

import { createServiceRoleClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'

import { empaquetarExport } from '@/features/export/lib/empaquetar'
import { recolectarNino, recolectarUsuario } from '@/features/export/lib/recolectar'
import { registrarExport, type SujetoRegistrado } from '@/features/export/lib/registrar'
import type { DocumentoExport } from '@/features/export/types'
import { avisarPlataforma } from '@/features/plataforma/lib/avisos'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Export RGPD — auto-servicio de la familia (#6). Descarga un ZIP con SUS datos y
 * los de su(s) hijo(s). Todo se recolecta con el cliente del usuario: la RLS, y lo que la
 * sesión no alcanza lo devuelve `export_datos_sujeto` con su control de acceso en la BD. Solo
 * sale lo suyo. Acceso art. 15 + portabilidad art. 20.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ locale: string }> }
): Promise<Response> {
  const { locale } = await params
  const supabase = await createClient()
  const user = await usuarioOLanza(supabase, 'app/export/me/route')
  if (!user) return new Response('No autenticado', { status: 401 })

  const service = createServiceRoleClient()

  // Sin `incluirMotivoBaja`: el motivo de baja es de Dirección, nunca sale en /export/me.
  // Sin centro: la persona entera, de todos sus centros (art. 15, 2026-11-30).
  const usuarioRec = await recolectarUsuario(supabase, service, user.id, {
    centroId: null,
    enlaceMandato: (id) =>
      new URL(`/${locale}/mandato-sepa/${id}?origen=export`, request.url).toString(),
  })
  if (!usuarioRec) return new Response('Sin datos', { status: 404 })

  // Hijos de los que es tutor legal (no 'autorizado').
  // entre-centros: el export de uno mismo (art. 15) es de todos sus centros.
  const { data: vinc, error: errVinc } = await supabase
    .from('vinculos_familiares')
    .select('nino_id, tipo_vinculo')
    .eq('usuario_id', user.id)
    .is('deleted_at', null)
  // Sin leerlos, la exportación (art. 15) saldría sin los hijos y sin decirlo.
  if (errVinc) return new Response('No se pudo leer', { status: 500 })
  const ninoIds = [
    ...new Set((vinc ?? []).filter((v) => v.tipo_vinculo !== 'autorizado').map((v) => v.nino_id)),
  ]

  const sujetos: SujetoRegistrado[] = [
    { sujeto_tipo: 'usuario', sujeto_id: user.id, centro_id: usuarioRec.centroId },
  ]
  const hijos: Array<Record<string, unknown>> = []
  for (const ninoId of ninoIds) {
    const rec = await recolectarNino(supabase, service, ninoId, { centroId: null })
    if (!rec) continue
    hijos.push(rec.data)
    sujetos.push({ sujeto_tipo: 'nino', sujeto_id: ninoId, centro_id: rec.centroId })
  }

  const doc: DocumentoExport = {
    _meta: {
      generado_en: new Date().toISOString(),
      derecho: 'acceso (art. 15) + portabilidad (art. 20)',
      formato: 'JSON estructurado + copia HTML legible',
      nota: 'Snapshot del momento. No incluye el registro interno de auditoría; las fotos donde aparecen otros menores se listan sin el archivo (PII de terceros). Los enlaces a archivos caducan a las ~24 h.',
      solicitado_por: user.id,
    },
    usuario: usuarioRec.data,
    hijos,
  }

  try {
    await registrarExport(service, sujetos, user.id)
  } catch (e) {
    // El export se entrega igual (es un derecho de la persona); lo que falta es su fila en `export_log`.
    // aviso: el panel de plataforma (`export_sin_registrar`, clave = quien lo pidió): registrarlo a mano.
    logger.error('export: registrarExport falló', e instanceof Error ? e.message : String(e))
    await avisarPlataforma('export_sin_registrar', `me:${user.id}`, `sujetos=${sujetos.length}`)
  }

  const t = await getTranslations({ locale, namespace: 'export' })
  const zip = await empaquetarExport(doc, t, locale)
  const fecha = new Date().toISOString().slice(0, 10)
  return new Response(Buffer.from(zip), {
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="nido-mis-datos-${fecha}.zip"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
