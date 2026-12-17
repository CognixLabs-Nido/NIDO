import 'server-only'

import { esAdminEn } from '@/features/centros/contexto/roles-del-usuario'
import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

export interface AulaParaAnuncio {
  id: string
  nombre: string
}

/**
 * Lista de aulas que el usuario puede usar como destino de un anuncio
 * ámbito='aula':
 *  - admin del centro: todas las aulas del centro,
 *  - profe: solo aulas donde tiene asignación activa.
 *
 * Pensado para el composer de anuncio (`/messages/nuevo-anuncio`).
 * La RLS de aulas SELECT ya filtra por `pertenece_a_centro`; el filtro
 * por asignación activa de profe se aplica en JS sobre la lista.
 */
export async function getAulasParaAnuncio(centroId: string): Promise<AulaParaAnuncio[]> {
  const supabase = await createClient()
  const userData = {
    user: await usuarioOLanza(supabase, 'messaging/queries/get-aulas-para-anuncio'),
  }
  const userId = userData.user?.id
  if (!userId) return []

  // ¿Soy admin del centro?
  if (await esAdminEn(supabase, userId, centroId)) {
    const { data: aulas, error } = await supabase
      .from('aulas')
      .select('id, nombre')
      .eq('centro_id', centroId)
      .is('deleted_at', null)
      .order('nombre', { ascending: true })
    if (error) {
      logger.warn('getAulasParaAnuncio: admin', error.message)
      throw new LecturaFallida('getAulasParaAnuncio', error)
    }
    return aulas ?? []
  }

  // Profe: aulas con asignación activa
  const { data: asignaciones, error } = await supabase
    .from('profes_aulas')
    .select('aula:aulas!inner(id, nombre, centro_id, deleted_at)')
    .eq('aula.centro_id', centroId)
    .eq('profe_id', userId)
    .is('fecha_fin', null)
    .is('deleted_at', null)

  if (error) {
    logger.warn('getAulasParaAnuncio: profe', error.message)
    throw new LecturaFallida('getAulasParaAnuncio', error)
  }

  const aulas: AulaParaAnuncio[] = []
  for (const a of asignaciones ?? []) {
    if (a.aula && a.aula.centro_id === centroId && a.aula.deleted_at === null) {
      aulas.push({ id: a.aula.id, nombre: a.aula.nombre })
    }
  }
  aulas.sort((x, y) => x.nombre.localeCompare(y.nombre))
  return aulas
}
