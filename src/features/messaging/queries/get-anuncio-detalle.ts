import 'server-only'

import {
  alcanceSiVaComoFamilia,
  esDeSuFamilia,
} from '@/features/centros/contexto/alcance-como-familia'
import { createClient } from '@/lib/supabase/server'
import { logger } from '@/shared/lib/logger'

import type { AnuncioDetalle } from '../types'

import { audienciaAnuncio } from './audiencia-anuncio'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

/**
 * Detalle de un anuncio. RLS filtra: el usuario solo lo lee si es
 * audiencia (`usuario_es_audiencia_anuncio_row`).
 *
 * Si soy el autor, se carga adicionalmente el contador de lectores:
 *  - `leidos`: filas en `lectura_anuncio` para ese anuncio,
 *  - `total`: audiencia teórica calculada en tiempo de render contando
 *    profes activos + tutores con `puede_recibir_mensajes` del aula o
 *    centro según el ámbito.
 *
 * `total` es aproximado (refleja el estado en este momento). Si crece
 * la cardinalidad, se moverá a una vista o RPC dedicada.
 *
 * Multicentro: solo el del centro de la página. La RLS deja leer los de TODOS los centros del
 * usuario; uno de otro centro (un enlace o una notificación de allí) devuelve `null`.
 */
export async function getAnuncioDetalle(
  anuncioId: string,
  centroId: string
): Promise<AnuncioDetalle | null> {
  const supabase = await createClient()

  const userData = { user: await usuarioOLanza(supabase, 'messaging/queries/get-anuncio-detalle') }
  const userId = userData.user?.id
  if (!userId) return null

  const { data: anuncio, error } = await supabase
    .from('anuncios')
    .select(
      `
      id,
      ambito,
      aula_id,
      centro_id,
      titulo,
      contenido,
      erroneo,
      created_at,
      autor_id,
      autor:usuarios!anuncios_autor_id_fkey (nombre_completo),
      aula:aulas (nombre)
      `
    )
    .eq('id', anuncioId)
    .eq('centro_id', centroId)
    .maybeSingle()

  if (error) {
    logger.warn('getAnuncioDetalle', error.message)
    throw new LecturaFallida('getAnuncioDetalle', error)
  }
  if (!anuncio) return null
  // Con el perfil de familia de alguien del personal, el anuncio de su aula no se abre aquí: la misma regla que la
  // lista (decisión del 2026-12-28).
  const alcance = await alcanceSiVaComoFamilia(centroId)
  if (!esDeSuFamilia(alcance, { ambito: anuncio.ambito, aula_id: anuncio.aula_id, nino_id: null }))
    return null

  const esPropio = anuncio.autor_id === userId

  const detalle: AnuncioDetalle = {
    id: anuncio.id,
    ambito: anuncio.ambito,
    aula_id: anuncio.aula_id,
    aula_nombre: anuncio.aula?.nombre ?? null,
    centro_id: anuncio.centro_id,
    titulo: anuncio.titulo,
    contenido: anuncio.contenido,
    erroneo: anuncio.erroneo,
    created_at: anuncio.created_at,
    autor_id: anuncio.autor_id,
    autor_nombre: anuncio.autor?.nombre_completo ?? '',
    es_propio: esPropio,
  }

  if (esPropio) {
    // Con la policy `lectura_anuncio_select_autor` (migración
    // `phase5_lectura_anuncio_autor_select_realtime`), el autor ahora ve
    // todas las filas de `lectura_anuncio` correspondientes a SUS anuncios.
    // Antes solo veía las suyas (0 si no se autoleyó), de ahí el bug
    // "0 de N" reportado en producción.
    const { count: leidos, error: errorLectura } = await supabase
      .from('lectura_anuncio')
      .select('*', { count: 'exact', head: true })
      .eq('anuncio_id', anuncioId)
    if (errorLectura) throw new LecturaFallida('getAnuncioDetalle', errorLectura)

    const audiencia = await audienciaAnuncio(supabase, {
      centro_id: anuncio.centro_id,
      ambito: anuncio.ambito,
      aula_id: anuncio.aula_id,
    })

    detalle.lectores = {
      total: audiencia.size,
      leidos: leidos ?? 0,
    }
  }

  return detalle
}
