import 'server-only'

import { rolesEnCentro } from '@/features/centros/contexto/roles-del-usuario'
import {
  alcanceSiVaComoFamilia,
  filtroDeAnunciosComoFamilia,
  filtroDeConversacionesComoFamilia,
} from '@/features/centros/contexto/alcance-como-familia'
import { createClient } from '@/lib/supabase/server'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

export interface UnreadCounts {
  conversaciones: number
  anuncios: number
  total: number
}

/**
 * Suma de mensajes y anuncios sin leer para el usuario actual. La RLS de
 * SELECT filtra: solo entran filas que el usuario puede leer (es decir,
 * conversaciones donde participa y anuncios cuya audiencia incluye al
 * usuario — `puede_recibir_mensajes=false` ⇒ vacío).
 *
 * Conversaciones: mensajes no propios, no anulados, posteriores a
 * `last_read_at` del usuario (o todos si no hay marker).
 *
 * Anuncios: anuncios no propios, no anulados, sin fila en
 * `lectura_anuncio` para este usuario.
 *
 * El cálculo se hace en JS sobre las filas filtradas por RLS. Si el
 * volumen creciera, conviene una RPC SQL con un único roundtrip.
 *
 * `centroId`: el centro de la página (el activo). Decide si el usuario cuenta como admin y acota
 * las conversaciones (de profe/tutor) y los anuncios a ese centro; no lee la cookie (lo pasa el
 * layout, o el badge desde el cliente).
 */
export async function countNoLeidos(centroId: string): Promise<UnreadCounts> {
  const supabase = await createClient()
  const userData = { user: await usuarioOLanza(supabase, 'messaging/queries/count-no-leidos') }
  const userId = userData.user?.id
  if (!userId) return { conversaciones: 0, anuncios: 0, total: 0 }

  // --- Conversaciones --------------------------------------------------
  // El admin del centro tiene SELECT por RLS sobre TODAS las conversaciones
  // profe↔familia del centro (supervisión), pero NO participa en ellas: no
  // debe recibir avisos de no-leídos de mensajes privados profe↔tutor. Por
  // eso, para Dirección restringimos el conteo a los hilos admin↔familia del centro, donde sí es
  // interlocutora: desde 20270225120000 son del centro, no de quien los abrió. Profe/tutor ya solo
  // ven los suyos por RLS, pero de TODOS sus centros: se acotan al de la página (multicentro).
  const rol = (await rolesEnCentro(supabase, userId, centroId))?.rol ?? null

  // Con el perfil de familia de alguien del personal, la RLS le da también las conversaciones y los anuncios de su
  // aula: el contador de familia cuenta solo lo de sus hijos y su hilo con Dirección (decisión del 2026-12-28).
  const alcance = await alcanceSiVaComoFamilia(centroId)

  let convQuery = supabase.from('conversaciones').select('id').eq('centro_id', centroId)
  if (alcance) convQuery = convQuery.or(filtroDeConversacionesComoFamilia(alcance))
  if (rol === 'admin') {
    // Los hilos dirección↔familia de este centro (uno por familia, 20270225120000).
    convQuery = convQuery.eq('tipo_conversacion', 'admin_familia')
  }
  const { data: convs, error: convErr } = await convQuery.limit(200)

  // Censo C: antes un `warn` y las conversaciones sin leer a 0. La regla de lint no la veía (la consulta se
  // arma en una variable y se espera después). Lanza, como las demás de aquí.
  if (convErr) throw new LecturaFallida('countNoLeidos: conversaciones', convErr)
  const convIds = (convs ?? []).map((c) => c.id)

  let convsUnread = 0
  if (convIds.length > 0) {
    const [{ data: msgs, error: errorLectura }, { data: lecturas, error: errorLectura2 }] =
      await Promise.all([
        supabase
          .from('mensajes')
          .select('conversacion_id, autor_id, created_at, erroneo')
          .in('conversacion_id', convIds)
          .neq('autor_id', userId)
          .eq('erroneo', false)
          .order('created_at', { ascending: false })
          .limit(1000),
        supabase
          .from('lectura_conversacion')
          .select('conversacion_id, last_read_at')
          .eq('usuario_id', userId)
          .in('conversacion_id', convIds),
      ])
    if (errorLectura) throw new LecturaFallida('countNoLeidos', errorLectura)
    if (errorLectura2) throw new LecturaFallida('countNoLeidos', errorLectura2)

    const lastRead = new Map(lecturas?.map((l) => [l.conversacion_id, l.last_read_at]) ?? [])
    for (const m of msgs ?? []) {
      const lr = lastRead.get(m.conversacion_id)
      if (!lr || m.created_at > lr) convsUnread++
    }
  }

  // --- Anuncios --------------------------------------------------------
  // La RLS deja leer los anuncios de todos sus centros: solo cuentan los del de la página.
  let anunciosQuery = supabase
    .from('anuncios')
    .select('id, autor_id, erroneo')
    .eq('centro_id', centroId)
    .eq('erroneo', false)
    .neq('autor_id', userId)
  if (alcance) anunciosQuery = anunciosQuery.or(filtroDeAnunciosComoFamilia(alcance))
  const { data: anuncios, error: anErr } = await anunciosQuery.limit(500)
  // Censo C: antes un `warn` y los anuncios sin leer a 0. Lanza, como las otras lecturas de aquí; el badge
  // pinta «?» (`contadorNoLeido`).
  if (anErr) throw new LecturaFallida('countNoLeidos: anuncios', anErr)

  let anunciosUnread = 0
  if (anuncios && anuncios.length > 0) {
    const ids = anuncios.map((a) => a.id)
    const { data: lecturas, error: errorLectura3 } = await supabase
      .from('lectura_anuncio')
      .select('anuncio_id')
      .eq('usuario_id', userId)
      .in('anuncio_id', ids)
    if (errorLectura3) throw new LecturaFallida('countNoLeidos', errorLectura3)
    const leidos = new Set(lecturas?.map((l) => l.anuncio_id) ?? [])
    for (const a of anuncios) {
      if (!leidos.has(a.id)) anunciosUnread++
    }
  }

  return {
    conversaciones: convsUnread,
    anuncios: anunciosUnread,
    total: convsUnread + anunciosUnread,
  }
}
