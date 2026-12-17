import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'

import type { AdminFamiliaListItem } from '../types'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

/**
 * Lista de hilos admin_familia del usuario actual.
 *
 *  - Admin (Dirección): los hilos del centro, los abriera quien los abriera (20270225120000). Hoy
 *    no la llama nadie con este rol: la pestaña "Dirección" lee `getTutoresParaAdminDireccion`.
 *  - Tutor: las conversaciones donde `tutor_id = auth.uid()`. Vista de
 *    la sección "Dirección" del tab Conversaciones en `/messages`
 *    para tutor/autorizado. Habrá 0 o 1 hilo por admin que le haya
 *    escrito.
 *
 * RLS de `conversaciones_select` filtra: la Dirección viva del centro y la familia del hilo mientras
 * sea tutora en el centro. Para la familia se filtra además por `tutor_id`: un tutor que es
 * también Dirección no mezcla sus hilos con los del centro.
 *
 * Multicentro (Fase 2): un hilo por centro. La RLS deja ver los de todos sus centros; se acotan
 * al de la página (`centroId`).
 *
 * Para cada hilo se calcula:
 *  - `contraparte_nombre`: el nombre del OTRO miembro del par.
 *  - `rol_en_hilo`: 'admin' o 'tutor' según el caller.
 *  - `last_message_preview` y `last_message_at`: del último mensaje
 *    no-anulado.
 *  - `unread_count`: mensajes posteriores a la última lectura del
 *    caller, no anulados, no propios.
 */
export async function getAdminFamiliaList(
  rol: 'admin' | 'profe' | 'tutor_legal' | 'autorizado',
  centroId: string
): Promise<AdminFamiliaListItem[]> {
  // Profes no participan en admin_familia. Devuelve lista vacía sin pegar
  // a la BD para no introducir queries innecesarias en su /messages.
  if (rol === 'profe') return []

  const supabase = await createClient()
  const userData = {
    user: await usuarioOLanza(supabase, 'messaging/queries/get-admin-familia-list'),
  }
  const userId = userData.user?.id
  if (!userId) return []

  let consulta = supabase
    .from('conversaciones')
    .select(
      `
      id,
      admin_id,
      tutor_id,
      expires_at,
      last_message_at,
      admin:usuarios!conversaciones_admin_id_fkey (nombre_completo),
      tutor:usuarios!conversaciones_tutor_id_fkey (nombre_completo)
      `
    )
    .eq('tipo_conversacion', 'admin_familia')
    .eq('centro_id', centroId)
  if (rol !== 'admin') consulta = consulta.eq('tutor_id', userId)
  const { data: convs, error: convErr } = await consulta
    .order('last_message_at', { ascending: false, nullsFirst: false })
    .limit(100)

  if (convErr) {
    logger.warn('getAdminFamiliaList: conversaciones', convErr.message)
    throw new LecturaFallida('getAdminFamiliaList', convErr)
  }

  const conversaciones = convs ?? []
  if (conversaciones.length === 0) return []

  const convIds = conversaciones.map((c) => c.id)

  // Último mensaje (no anulado) por hilo. Mismo patrón que `get-conversaciones.ts`:
  // recogemos los 500 más recientes y agrupamos en JS. Volumen esperado bajo
  // (un admin tendrá pocos hilos activos).
  const { data: msgs, error: errorLectura } = await supabase
    .from('mensajes')
    .select('id, conversacion_id, contenido, erroneo, created_at, autor_id')
    .in('conversacion_id', convIds)
    .order('created_at', { ascending: false })
    .limit(500)
  if (errorLectura) throw new LecturaFallida('getAdminFamiliaList', errorLectura)

  const lastByConv = new Map<string, { contenido: string; erroneo: boolean; created_at: string }>()
  for (const m of msgs ?? []) {
    if (!lastByConv.has(m.conversacion_id)) {
      lastByConv.set(m.conversacion_id, {
        contenido: m.contenido,
        erroneo: m.erroneo,
        created_at: m.created_at,
      })
    }
  }

  // Lecturas del usuario para esos hilos.
  const { data: lecturas, error: errorLectura2 } = await supabase
    .from('lectura_conversacion')
    .select('conversacion_id, last_read_at')
    .eq('usuario_id', userId)
    .in('conversacion_id', convIds)
  if (errorLectura2) throw new LecturaFallida('getAdminFamiliaList', errorLectura2)

  const lastReadByConv = new Map(lecturas?.map((l) => [l.conversacion_id, l.last_read_at]) ?? [])

  const unreadByConv = new Map<string, number>()
  for (const m of msgs ?? []) {
    if (m.autor_id === userId || m.erroneo) continue
    const lastRead = lastReadByConv.get(m.conversacion_id)
    if (!lastRead || m.created_at > lastRead) {
      unreadByConv.set(m.conversacion_id, (unreadByConv.get(m.conversacion_id) ?? 0) + 1)
    }
  }

  const items: AdminFamiliaListItem[] = conversaciones
    .filter((c) => c.expires_at && c.admin_id && c.tutor_id)
    .map((c) => {
      const last = lastByConv.get(c.id) ?? null
      const rolEnHilo: 'admin' | 'tutor' = c.tutor_id === userId ? 'tutor' : 'admin'
      const contraparte =
        rolEnHilo === 'admin' ? (c.tutor?.nombre_completo ?? '') : (c.admin?.nombre_completo ?? '')
      return {
        id: c.id,
        contraparte_nombre: contraparte,
        rol_en_hilo: rolEnHilo,
        expires_at: c.expires_at!,
        last_message_at: c.last_message_at,
        last_message_preview: last ? (last.erroneo ? null : last.contenido.slice(0, 140)) : null,
        unread_count: unreadByConv.get(c.id) ?? 0,
      }
    })

  return items
}
