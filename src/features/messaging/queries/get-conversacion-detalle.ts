import 'server-only'

import { getAulaNombresPorIds } from '@/features/aulas/queries/get-aula-nombres'
import { rolesDeAutores } from '@/features/centros/contexto/roles-de-otros'
import {
  elegirPrincipal,
  ordenarConPrincipal,
} from '@/features/profes-aulas/lib/personal-principal'
import {
  alcanceSiVaComoFamilia,
  esDeSusHijos,
} from '@/features/centros/contexto/alcance-como-familia'
import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'

import type { ConversacionHeader, MensajeView, ProfeAula } from '../types'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

interface ConversacionDetalle {
  header: ConversacionHeader
  mensajes: MensajeView[]
  participo: boolean
}

/**
 * Devuelve la cabecera de la conversación (datos del niño + aula actual)
 * más los últimos 200 mensajes en orden ascendente (más antiguo arriba).
 *
 * RLS filtra: SELECT vía `puede_participar_conversacion(id)`. Si la
 * conversación no es accesible para el usuario, devuelve `null`.
 *
 * `participo` indica si el usuario actual es participante "activo"
 * (profe del aula del niño o tutor con permiso) y por tanto puede
 * escribir. Admin observador del centro tiene SELECT pero `participo`
 * sigue siendo true (RLS le deja insertar mensajes si quiere intervenir).
 *
 * Multicentro: solo la del centro de la página. La RLS deja leer las de TODOS los centros del
 * usuario; una de otro centro (un enlace o una notificación de allí) devuelve `null`.
 */
export async function getConversacionDetalle(
  conversacionId: string,
  centroId: string
): Promise<ConversacionDetalle | null> {
  const supabase = await createClient()
  const userData = {
    user: await usuarioOLanza(supabase, 'messaging/queries/get-conversacion-detalle'),
  }
  const userId = userData.user?.id
  if (!userId) return null

  // Limitar explícitamente a `profe_familia`. Las admin↔familia se sirven
  // por `getConversacionAdminFamiliaDetalle` (router despacha por
  // `tipo_conversacion`). El INNER JOIN con `ninos` ya las filtraría en
  // runtime, pero el filtro explícito documenta la intención y previene
  // que un caller futuro las cuele aquí.
  const { data: conv, error: convErr } = await supabase
    .from('conversaciones')
    .select(
      `
      id,
      nino_id,
      nino:ninos!inner (
        nombre,
        apellidos,
        matriculas (
          aula_id,
          fecha_baja
        )
      )
      `
    )
    .eq('id', conversacionId)
    .eq('tipo_conversacion', 'profe_familia')
    .eq('centro_id', centroId)
    .maybeSingle()

  if (convErr) {
    logger.warn('getConversacionDetalle: conversacion', convErr.message)
    throw new LecturaFallida('getConversacionDetalle', convErr)
  }
  if (!conv) return null
  // Narrow defensivo: las profe_familia siempre tienen `nino_id` poblado
  // (CHECK estructural de la migración 20260528100000). El tipo es
  // `string | null` por la columna nullable; lo cerramos aquí.
  if (!conv.nino_id) return null
  // Con el perfil de familia de alguien del personal, la conversación de un alumno no se abre aquí: solo las de sus
  // hijos (decisión del 2026-12-28). Como profe la sigue teniendo en su perfil de profesora.
  if (!esDeSusHijos(await alcanceSiVaComoFamilia(centroId), conv.nino_id)) return null

  // RLS ya lo filtra: si llega aquí, el usuario puede leer la conversación.
  // Para saber si "participa" (puede escribir) re-evaluamos el helper SQL.
  const { data: participoData, error: errorLectura } = await supabase.rpc(
    'puede_participar_conversacion',
    {
      p_conversacion_id: conversacionId,
    }
  )
  if (errorLectura) throw new LecturaFallida('getConversacionDetalle', errorLectura)
  const participo = participoData === true

  // 200 mensajes recientes en orden ascendente. Si crece el volumen, se
  // pagina hacia atrás con un cursor `created_at < cursor`.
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
    logger.warn('getConversacionDetalle: mensajes', msgErr.message)
    throw new LecturaFallida('getConversacionDetalle', msgErr)
  }

  // Determinar rol del autor en el centro (para el label visual del mensaje).
  const autorIds = Array.from(new Set((mensajes ?? []).map((m) => m.autor_id)))
  const rolesData = await rolesDeAutores(supabase, autorIds, centroId)

  const rolByUser = new Map<string, 'admin' | 'profe' | 'tutor_legal' | 'autorizado' | 'service'>()
  for (const r of rolesData) {
    // Si un usuario tiene varios roles en el centro, nos quedamos con el
    // primero "no autorizado" como el más representativo.
    const existing = rolByUser.get(r.usuario_id)
    if (!existing || (existing === 'autorizado' && r.rol !== 'autorizado')) {
      rolByUser.set(r.usuario_id, r.rol)
    }
  }

  const mensajesView: MensajeView[] = (mensajes ?? []).map((m) => {
    const rol = rolByUser.get(m.autor_id)
    const label: MensajeView['autor_rol_label'] =
      rol === 'admin' ? 'admin' : rol === 'profe' ? 'profe' : 'tutor'
    return {
      id: m.id,
      conversacion_id: m.conversacion_id,
      autor_id: m.autor_id,
      autor_nombre: m.autor?.nombre_completo ?? '',
      autor_rol_label: m.autor_id === userId ? 'autor' : label,
      contenido: m.contenido,
      erroneo: m.erroneo,
      created_at: m.created_at,
      es_propio: m.autor_id === userId,
    }
  })

  const matricula =
    conv.nino?.matriculas?.find((m) => m.fecha_baja === null) ?? conv.nino?.matriculas?.[0] ?? null

  // F11-H: el nombre del aula ya no se anida en matriculas; se resuelve por id.
  const aulaNombre = matricula?.aula_id
    ? ((await getAulaNombresPorIds(supabase, [matricula.aula_id])).get(matricula.aula_id) ?? null)
    : null

  // Profes activos del aula actual del niño. Para la vista del tutor: la
  // cabecera muestra al/los profe(s) en lugar del nombre del niño. La RLS
  // de `profes_aulas` permite a participantes de la conversación (admin
  // del centro, profe del aula y tutor con permiso sobre el niño) leer
  // esta tabla. Si la query falla o devuelve vacío, el header se renderiza
  // con fallback a "Aula X" sin profe.
  let profes_aula: ProfeAula[] = []
  if (matricula?.aula_id) {
    // Principal = la profesora (la que más tiempo lleva en el aula); si no hay
    // profesora, la coordinadora; si tampoco, nadie (`elegirPrincipal`). La cabecera del
    // tutor la muestra destacada (`resolverCabeceraTutor`).
    const { data: asignaciones, error: profesErr } = await supabase
      .from('profes_aulas')
      .select('profe_id, tipo_personal_aula, fecha_inicio, profe:usuarios!inner(nombre_completo)')
      .eq('aula_id', matricula.aula_id)
      .is('fecha_fin', null)
      .is('deleted_at', null)

    if (profesErr) {
      logger.warn('getConversacionDetalle: profes_aulas', profesErr.message)
    } else {
      const personas = (asignaciones ?? [])
        .filter((a): a is typeof a & { profe: { nombre_completo: string } } => a.profe !== null)
        .map((a) => ({
          usuario_id: a.profe_id,
          nombre_completo: a.profe.nombre_completo,
          tipo_personal_aula: a.tipo_personal_aula,
          fecha_inicio: a.fecha_inicio,
        }))
      const principal = elegirPrincipal(personas)
      profes_aula = ordenarConPrincipal(personas, principal).map((p) => ({
        usuario_id: p.usuario_id,
        nombre_completo: p.nombre_completo,
        es_principal: p === principal,
      }))
    }
  }

  return {
    header: {
      id: conv.id,
      nino_id: conv.nino_id,
      nino_nombre: conv.nino?.nombre ?? '',
      nino_apellidos: conv.nino?.apellidos ?? '',
      aula_nombre: aulaNombre,
      profes_aula,
    },
    mensajes: mensajesView,
    participo,
  }
}
