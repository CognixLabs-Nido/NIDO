import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'

import type { ConversacionAdminFamiliaHeader, MensajeView } from '../types'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

interface ConversacionAdminFamiliaDetalle {
  header: ConversacionAdminFamiliaHeader
  mensajes: MensajeView[]
  /** El rol del caller en este hilo. `admin` puede reabrir; `tutor` no. */
  rolEnHilo: 'admin' | 'tutor'
}

/**
 * Detalle de una conversación admin_familia: header + mensajes recientes.
 *
 * RLS de `conversaciones_select` filtra: el hilo lo ven la Dirección viva del centro y la familia
 * mientras sea tutora en el centro (20270225120000). Si la conversación no es admin_familia o el caller
 * no participa, devuelve `null` (el page hace dispatch al fallback).
 *
 * Diferencia con `getConversacionDetalle` (profe_familia): aquí NO hay
 * niño, ni aula, ni profes; la otra parte (la familia, o quien abrió el hilo) es el campo que se
 * muestra en el header.
 *
 * Multicentro: solo el hilo del centro de la página (hay uno por centro, ADR-0059). El de otro
 * centro (un enlace o una notificación de allí) devuelve `null`.
 */
export async function getAdminFamiliaDetalle(
  conversacionId: string,
  centroId: string
): Promise<ConversacionAdminFamiliaDetalle | null> {
  const supabase = await createClient()
  const userData = {
    user: await usuarioOLanza(supabase, 'messaging/queries/get-admin-familia-detalle'),
  }
  const userId = userData.user?.id
  if (!userId) return null

  const { data: conv, error: convErr } = await supabase
    .from('conversaciones')
    .select(
      `
      id,
      centro_id,
      tipo_conversacion,
      admin_id,
      tutor_id,
      expires_at,
      admin:usuarios!conversaciones_admin_id_fkey (nombre_completo),
      tutor:usuarios!conversaciones_tutor_id_fkey (nombre_completo)
      `
    )
    .eq('id', conversacionId)
    .eq('centro_id', centroId)
    .maybeSingle()

  if (convErr) {
    logger.warn('getAdminFamiliaDetalle: conversacion', convErr.message)
    throw new LecturaFallida('getAdminFamiliaDetalle', convErr)
  }
  if (!conv) return null
  if (conv.tipo_conversacion !== 'admin_familia') return null
  if (!conv.admin_id || !conv.tutor_id || !conv.expires_at) return null

  // El hilo es del centro (20270225120000): quien no es la familia del hilo y lo ve es Dirección
  // (la RLS solo se lo deja a la Dirección viva), también si no fue quien lo abrió.
  const rolEnHilo: 'admin' | 'tutor' = conv.tutor_id === userId ? 'tutor' : 'admin'

  // 200 mensajes recientes en orden ascendente (más antiguo arriba). Mismo
  // patrón que `getConversacionDetalle`; si crece el volumen se paginará.
  const { data: mensajes, error: msgErr } = await supabase
    .from('mensajes')
    .select(
      `
      id,
      conversacion_id,
      autor_id,
      contenido,
      erroneo,
      created_at,
      autor:usuarios!mensajes_autor_id_fkey (nombre_completo)
      `
    )
    .eq('conversacion_id', conversacionId)
    .order('created_at', { ascending: true })
    .limit(200)

  if (msgErr) {
    logger.warn('getAdminFamiliaDetalle: mensajes', msgErr.message)
    throw new LecturaFallida('getAdminFamiliaDetalle', msgErr)
  }

  // Mapeo de rol del autor. En admin_familia el autor es la familia del hilo o alguien de
  // Dirección (cualquiera, no solo quien lo abrió: 20270225120000). Se compara con `tutor_id`
  // — más barato que ir a `roles_usuario`.
  const mensajesView: MensajeView[] = (mensajes ?? []).map((m) => {
    const label: MensajeView['autor_rol_label'] =
      m.autor_id === userId ? 'autor' : m.autor_id === conv.tutor_id ? 'tutor' : 'admin'
    return {
      id: m.id,
      conversacion_id: m.conversacion_id,
      autor_id: m.autor_id,
      autor_nombre: m.autor?.nombre_completo ?? '',
      autor_rol_label: label,
      contenido: m.contenido,
      erroneo: m.erroneo,
      created_at: m.created_at,
      es_propio: m.autor_id === userId,
    }
  })

  return {
    header: {
      id: conv.id,
      centro_id: conv.centro_id,
      admin_id: conv.admin_id,
      admin_nombre: conv.admin?.nombre_completo ?? '',
      tutor_id: conv.tutor_id,
      tutor_nombre: conv.tutor?.nombre_completo ?? '',
      expires_at: conv.expires_at,
    },
    mensajes: mensajesView,
    rolEnHilo,
  }
}
