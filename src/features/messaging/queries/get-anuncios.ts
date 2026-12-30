import 'server-only'

import {
  alcanceSiVaComoFamilia,
  filtroDeAnunciosComoFamilia,
} from '@/features/centros/contexto/alcance-como-familia'
import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'

import type { AnuncioListItem } from '../types'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

/**
 * Devuelve los anuncios que el usuario puede leer (RLS filtra vía
 * `usuario_es_audiencia_anuncio_row`):
 *  - admin del centro: todos los del centro,
 *  - profe del aula: ámbito='aula' de su aula + ámbito='centro' del centro,
 *  - tutor con `puede_recibir_mensajes`: anuncios cuyo aula tiene matrícula
 *    activa de su niño + ámbito='centro' del centro.
 *
 * `puede_recibir_mensajes=false` ⇒ lista vacía (flag global, F5 scope).
 *
 * Multicentro: la RLS deja leer los anuncios de todos los centros del usuario; se acotan al de
 * la página (`centroId`).
 */
export async function getAnunciosDelUsuario(centroId: string): Promise<AnuncioListItem[]> {
  const supabase = await createClient()

  const userData = { user: await usuarioOLanza(supabase, 'messaging/queries/get-anuncios') }
  const userId = userData.user?.id
  if (!userId) return []

  let consulta = supabase
    .from('anuncios')
    .select(
      `
      id,
      ambito,
      aula_id,
      titulo,
      contenido,
      autor_id,
      erroneo,
      created_at,
      autor:usuarios!anuncios_autor_id_fkey (
        nombre_completo
      ),
      aula:aulas (
        nombre
      )
      `
    )
    .eq('centro_id', centroId)
  // Con el perfil de familia de alguien del personal, la RLS le da también los anuncios de su aula: solo los del centro
  // y los de las aulas de sus hijos (decisión del 2026-12-28), en la consulta, antes del límite. Para los demás, la de
  // siempre.
  const alcance = await alcanceSiVaComoFamilia(centroId)
  if (alcance) consulta = consulta.or(filtroDeAnunciosComoFamilia(alcance))
  const { data: anuncios, error } = await consulta
    .order('created_at', { ascending: false })
    .limit(100)

  if (error) {
    logger.warn('getAnunciosDelUsuario', error.message)
    throw new LecturaFallida('getAnunciosDelUsuario', error)
  }

  if (!anuncios || anuncios.length === 0) return []

  const anuncioIds = anuncios.map((a) => a.id)

  // Lecturas del usuario (existe fila → leído).
  const { data: lecturas, error: errorLectura } = await supabase
    .from('lectura_anuncio')
    .select('anuncio_id')
    .eq('usuario_id', userId)
    .in('anuncio_id', anuncioIds)
  if (errorLectura) throw new LecturaFallida('getAnunciosDelUsuario', errorLectura)

  const leidoSet = new Set(lecturas?.map((l) => l.anuncio_id) ?? [])

  return anuncios.map((a) => ({
    id: a.id,
    ambito: a.ambito,
    aula_id: a.aula_id,
    aula_nombre: a.aula?.nombre ?? null,
    titulo: a.titulo,
    contenido: a.contenido,
    autor_id: a.autor_id,
    autor_nombre: a.autor?.nombre_completo ?? '',
    erroneo: a.erroneo,
    created_at: a.created_at,
    leido: leidoSet.has(a.id),
    es_propio: a.autor_id === userId,
  }))
}
