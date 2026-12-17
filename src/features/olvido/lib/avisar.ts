import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { getTranslations } from 'next-intl/server'

import { urlDelAviso } from '@/features/centros/contexto/centro-del-aviso'
import { titularesDelCentro } from '@/features/centros/contexto/roles-de-otros'
import { idiomasDeUsuarios } from '@/features/push/lib/audiencia'
import { enviarPushPorIdioma } from '@/features/push/lib/enviar-por-idioma'
import { IDIOMA_POR_DEFECTO } from '@/features/push/lib/idioma'
import { getAppUrl } from '@/shared/lib/app-url'
import { enviarCorreo } from '@/shared/lib/correo/enviar-correo'
import { logger } from '@/shared/lib/logger'
import type { Database } from '@/types/db'
import { lecturaFallidaTrasEscritura } from '@/shared/lib/tras-escritura'

type Service = SupabaseClient<Database>

/** Cada cambio de una petición de olvido del que se avisa a la familia (spec, «Avisos»). */
export type EventoOlvido =
  | 'pedida'
  | 'confirmada'
  | 'rechazada'
  | 'retirada'
  | 'deshecha'
  | 'borrada'

function escaparHtml(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** Un correo ya redactado, listo para enviar. */
export interface CorreoAviso {
  para: string
  asunto: string
  texto: string
  html: string
}

/**
 * Los correos a la familia por un cambio de su petición: a quien la pidió (si no fue el centro), a
 * los tutores legales del niño o a la propia persona (`olvido_destinatarios`). Cada uno en su
 * idioma.
 *
 * No nombra al niño ni a nadie: dice el centro y lleva al perfil, donde está el detalle. Solo los
 * redacta: la purga los prepara antes de borrar, mientras aún se conoce la dirección, y los envía
 * después. Nunca lanza. `null` si no se pudo saber a quién avisar (la lectura de los destinatarios, la de la
 * cuenta de uno de ellos desde el 2026-12-17, o cualquier fallo al redactar): no es «nadie» (2026-12-03, regla
 * `nido/lectura-mira-el-error`, forma 5). Con una cuenta sin leer no sale ninguno: no se sabe a quién falta.
 * Quien llama decide: la purga del cron no purga y lo reintenta; tras pedir o confirmar, ya escrito, no para.
 */
export async function prepararAvisoFamilia(
  service: Service,
  solicitudId: string,
  evento: EventoOlvido
): Promise<CorreoAviso[] | null> {
  try {
    const { data: destinos, error } = await service.rpc('olvido_destinatarios', {
      p_solicitud_id: solicitudId,
    })
    // Censo C: el aviso sigue a un cambio ya hecho (pedida, confirmada, purgada). Sin destinatarios no se
    // puede mandar, y antes era un `warn` que no lee nadie: ahora va a Sentry.
    if (error) {
      lecturaFallidaTrasEscritura('olvido: destinatarios del aviso', error)
      return null
    }
    const ids = (destinos ?? []).map((d) => d.usuario_id)
    if (ids.length === 0) return []

    // Sin la solicitud o el centro, el correo sale sin el nombre del centro: no se para (el cambio ya está
    // hecho y el correo sigue diciendo qué pasó), pero va a Sentry.
    const { data: solicitud, error: errSolicitud } = await service
      .from('olvido_solicitudes')
      .select('centro_id')
      .eq('id', solicitudId)
      .maybeSingle()
    // basta-sentry: cosmético; el correo a la familia sale igual, sin el nombre del centro, y lleva a su
    // perfil con el detalle.
    if (errSolicitud) lecturaFallidaTrasEscritura('olvido: solicitud del aviso', errSolicitud)
    const { data: centro, error: errCentro } = solicitud
      ? await service.from('centros').select('nombre').eq('id', solicitud.centro_id).maybeSingle()
      : { data: null, error: null }
    // basta-sentry: cosmético; el correo a la familia sale igual, sin el nombre del centro.
    if (errCentro) lecturaFallidaTrasEscritura('olvido: centro del aviso', errCentro)
    const idiomas = await idiomasDeUsuarios(ids)

    const correos: CorreoAviso[] = []
    for (const id of ids) {
      const { data: cuenta, error: errCuenta } = await service.auth.admin.getUserById(id)
      // 2026-12-17 (forma 3 del censo C): sin leer la cuenta no se sabe a quién avisar. Antes era un `continue`
      // sin rastro: el correo de esa persona no existía, nadie lo sabía y la purga seguía, y después ya no hay
      // dirección. Ahora es `null`, como la lectura de los destinatarios: la purga no corre y se reintenta.
      if (errCuenta) {
        lecturaFallidaTrasEscritura('olvido: cuenta del destinatario del aviso', errCuenta)
        return null
      }
      const email = cuenta?.user?.email
      if (!email) continue
      const idioma = idiomas.get(id) ?? IDIOMA_POR_DEFECTO
      const t = await getTranslations({ locale: idioma, namespace: 'olvido.correo' })
      const enlace = `${getAppUrl()}/${idioma}/profile`
      const texto = t(`texto_${evento}`, { centro: centro?.nombre ?? '' })
      const cuerpo = [t('saludo'), '', texto, '', `${t('boton')}: ${enlace}`].join('\n')
      const html = `<div style="font-family: Helvetica, Arial, sans-serif; color: #3d4450; max-width: 480px">
  <p style="font-size: 22px; font-weight: 700; color: #1f7a5c">NIDO</p>
  <p>${escaparHtml(t('saludo'))}</p>
  <p>${escaparHtml(texto)}</p>
  <p><a href="${escaparHtml(enlace)}" style="display: inline-block; padding: 12px 24px; background-color: #1f7a5c; color: #ffffff; text-decoration: none; border-radius: 8px">${escaparHtml(t('boton'))}</a></p>
</div>`
      correos.push({ para: email, asunto: t('asunto'), texto: cuerpo, html })
    }
    return correos
  } catch (err) {
    logger.error('olvido: aviso a la familia', err instanceof Error ? err.message : String(err))
    return null
  }
}

/**
 * Envía los correos ya redactados. Nunca lanza: un correo que no sale no deshace nada. Pero no se pierde sin
 * rastro (2026-12-17, forma 3 del censo C): antes un envío fallido era un `warn` que no lee nadie, y tras la purga
 * la dirección ya no existe. Ahora cada uno que no sale va a Sentry (`logger.error`), sin la dirección.
 */
export async function enviarAvisos(correos: CorreoAviso[]): Promise<number> {
  let enviados = 0
  for (const correo of correos) {
    try {
      const r = await enviarCorreo(correo)
      if (r.enviado) enviados++
      else logger.error('olvido: el aviso a la familia no salió', r.motivo)
    } catch (err) {
      logger.error(
        'olvido: el aviso a la familia no salió',
        err instanceof Error ? err.message : String(err)
      )
    }
  }
  return enviados
}

/** Redacta y envía en el momento. Devuelve cuántos salieron. */
export async function avisarFamilia(
  service: Service,
  solicitudId: string,
  evento: EventoOlvido
): Promise<number> {
  const correos = await prepararAvisoFamilia(service, solicitudId, evento)
  // aviso: el cambio ya está escrito (pedida, confirmada) y no se para; la familia ve el estado de su petición en
  // su perfil (BorradoDatos), y el fallo ya fue a Sentry en prepararAvisoFamilia.
  if (correos === null) return 0
  return enviarAvisos(correos)
}

/**
 * Push a la titular del centro por una petición nueva: genérica, sin nombres (la notificación se
 * ve en la pantalla bloqueada, F11-B punto 8). Nunca lanza.
 */
export async function avisarTitular(service: Service, centroId: string): Promise<void> {
  try {
    const ids = await titularesDelCentro(service, centroId)
    await enviarPushPorIdioma(ids, async (idioma) => {
      const t = await getTranslations({ locale: idioma, namespace: 'push.notificaciones' })
      return {
        titulo: t('olvido_titulo'),
        cuerpo: t('olvido_cuerpo'),
        url: urlDelAviso(`/${idioma}/admin/olvido`, centroId),
        datos: { tipo: 'peticion_olvido' },
      }
    })
  } catch (err) {
    // aviso: la petición ya está creada y no se para; la titular la ve en el aviso de su Inicio
    // (AvisoPeticionesOlvido) y en Olvido, que dicen «no se pudo leer» si tampoco se leen.
    logger.error('olvido: aviso a la titular', err instanceof Error ? err.message : String(err))
  }
}
