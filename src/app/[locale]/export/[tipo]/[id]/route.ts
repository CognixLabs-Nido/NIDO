import { getTranslations } from 'next-intl/server'

import { getEstadoCentro } from '@/features/centros/contexto/get-contexto-centro'
import { createServiceRoleClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'

import { empaquetarExport } from '@/features/export/lib/empaquetar'
import {
  recolectarNino,
  recolectarTutor,
  recolectarUsuario,
} from '@/features/export/lib/recolectar'
import { registrarExport } from '@/features/export/lib/registrar'
import type { DocumentoExport, SujetoExport } from '@/features/export/types'
import { avisarPlataforma } from '@/features/plataforma/lib/avisos'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Export RGPD de un sujeto concreto (#6). Lo usa la DIRECCIÓN ante una petición de
 * acceso (export de un usuario/niño de su centro) y también un tutor para un hijo.
 * Ruta neutra de rol: la RLS del solicitante decide qué puede leer; si no es
 * accesible → 404. No expone datos de terceros más allá de lo que la RLS ya permite.
 *
 * ⚠️ La AUTORIZACIÓN vive DENTRO de `recolectar*`: leen al sujeto con el cliente de
 * sesión (`supabase`, RLS) y devuelven `null` si no es accesible. El cliente
 * service-role solo firma adjuntos de Storage + escribe el log de export (ya
 * autorizado). NO mover reads de `supabase` a `service` aquí: saltaría la RLS. Lo que la
 * sesión no alcanza lo devuelve `export_datos_sujeto`, con su control de acceso en la BD.
 *
 * `incluirMotivoBaja`: esta es la ruta de Dirección, la única donde sale
 * `matriculas.motivo_baja` (y solo si quien exporta es admin del centro).
 *
 * Los centros no se cruzan (2026-11-30): el export sale del centro desde el que se pide, el de la
 * sesión (la cookie validada contra sus roles, `getEstadoCentro`), nunca uno que mande el navegador.
 * Quien dirige dos centros sale y entra en el otro. La persona ENTERA, de todos sus centros (art. 15),
 * solo la pide el superusuario, con `?alcance=persona`; la propia persona tiene `/export/me`. Una
 * persona la exporta la admin (`esResponsable`), como enseña la ficha del niño.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ locale: string; tipo: string; id: string }> }
): Promise<Response> {
  const { locale, tipo, id } = await params
  if (tipo !== 'usuario' && tipo !== 'nino' && tipo !== 'tutor') {
    return new Response('Tipo inválido', { status: 400 })
  }
  const sujetoTipo = tipo as SujetoExport

  const supabase = await createClient()
  const user = await usuarioOLanza(supabase, 'app/export/[tipo]/[id]/route')
  if (!user) return new Response('No autenticado', { status: 401 })

  const estado = await getEstadoCentro()
  const entera = new URL(request.url).searchParams.get('alcance') === 'persona'
  let centroId: string | null
  if (entera) {
    // La persona entera: solo el superusuario (la base también lo exige: 22023 a cualquier otro).
    const esSuper =
      (estado.tipo === 'activo' && estado.contexto.esSuperusuario) ||
      (estado.tipo === 'elegir' && estado.esSuperusuario)
    if (sujetoTipo !== 'usuario' || !esSuper) return new Response('No autorizado', { status: 403 })
    centroId = null
  } else {
    if (estado.tipo !== 'activo') return new Response('Sin centro elegido', { status: 403 })
    if (sujetoTipo === 'usuario' && !estado.contexto.esResponsable)
      return new Response('No autorizado', { status: 403 })
    centroId = estado.contexto.centroId
  }

  const service = createServiceRoleClient()

  const rec =
    sujetoTipo === 'nino'
      ? await recolectarNino(supabase, service, id, { centroId, incluirMotivoBaja: true })
      : sujetoTipo === 'tutor'
        ? await recolectarTutor(supabase, service, id, centroId)
        : await recolectarUsuario(supabase, service, id, {
            centroId,
            enlaceMandato: (m) =>
              new URL(`/${locale}/mandato-sepa/${m}?origen=export`, request.url).toString(),
          })
  if (!rec) return new Response('Sin datos o no autorizado', { status: 404 })

  const doc: DocumentoExport = {
    _meta: {
      generado_en: new Date().toISOString(),
      derecho: 'acceso (art. 15) + portabilidad (art. 20)',
      formato: 'JSON estructurado + copia HTML legible',
      nota: 'Snapshot del momento. No incluye el registro interno de auditoría; las fotos donde aparecen otros menores se listan sin el archivo (PII de terceros). Los enlaces a archivos caducan a las ~24 h.',
      solicitado_por: user.id,
    },
    ...(sujetoTipo === 'nino'
      ? { nino: rec.data }
      : sujetoTipo === 'tutor'
        ? { tutor: rec.data }
        : { usuario: rec.data }),
  }

  try {
    await registrarExport(
      service,
      [{ sujeto_tipo: sujetoTipo, sujeto_id: id, centro_id: rec.centroId }],
      user.id
    )
  } catch (e) {
    // El export se entrega igual (es un derecho de la persona); lo que falta es su fila en `export_log`.
    // aviso: el panel de plataforma (`export_sin_registrar`, clave = el sujeto): registrarlo a mano.
    logger.error('export: registrarExport falló', e instanceof Error ? e.message : String(e))
    await avisarPlataforma(
      'export_sin_registrar',
      `${sujetoTipo}:${id}`,
      `solicitado_por=${user.id} centro=${rec.centroId ?? '—'}`
    )
  }

  const t = await getTranslations({ locale, namespace: 'export' })
  const zip = await empaquetarExport(doc, t, locale)
  const fecha = new Date().toISOString().slice(0, 10)
  return new Response(Buffer.from(zip), {
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="nido-export-${sujetoTipo}-${fecha}.zip"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
