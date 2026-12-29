import 'server-only'

import { createServiceRoleClient } from '@/lib/supabase/admin'
import type { AmbitoFamiliar } from '@/features/centros/contexto/ambito-familiar'
import { createClient } from '@/lib/supabase/server'

import { firmarRutas } from '../lib/storage'
import type { MediaFamiliaItem, PublicacionFamiliaItem } from '../types'
import { alcanceComoFamilia } from '@/features/centros/contexto/alcance-como-familia'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

/** Tope de publicaciones por carga (paginación simple del blog — Performance spec). */
const LIMITE_PUBLICACIONES = 20

interface PublicacionRow {
  id: string
  texto: string | null
  created_at: string
  autor_id: string
}

interface MediaRow {
  id: string
  publicacion_id: string
  path: string
  path_miniatura: string | null
  ancho: number | null
  alto: number | null
}

/**
 * Publicaciones del blog visibles para la **familia** (F10-2), solo lectura. La
 * **RLS** (`publicaciones_select` → `usuario_ve_publicacion_row`) ya decide qué se ve:
 *  - el blog del aula donde el hijo tiene **matrícula activa** + `puede_ver_fotos` (P2), y
 *  - las publicaciones pasadas donde un hijo está **etiquetado** aunque ya no tenga
 *    matrícula (P-histórico, vía la migración F10-2 `publicacion_etiqueta_hijo_de`).
 *
 * No filtramos por aula: la RLS unifica aula-actual + histórico. Las URLs se firman con
 * service role tras esa autorización (ADR-0027). **No** se traen etiquetas: la familia
 * solo ve las fotos, no quién está etiquetado (privacidad de otros niños).
 *
 * Multicentro · Fase 2: solo las del centro del ámbito. La RLS une las de todos sus hijos, y
 * con una familia por centro serían de varios centros.
 */
export async function getPublicacionesFamilia(
  ambito: AmbitoFamiliar
): Promise<PublicacionFamiliaItem[]> {
  const supabase = await createClient()
  const user = await usuarioOLanza(supabase, 'fotos/queries/get-publicaciones-familia')
  if (!user) return []

  // Sin join a `usuarios` (la RLS solo deja leer la fila propia/admin → un `!inner`
  // descartaría las publicaciones de la familia). El nombre del autor se resuelve con
  // service role abajo (patrón F9 `get-informe-pdf-data`).
  // Con el perfil de familia de alguien del personal (la profesora que es madre en su centro), la RLS le daría también
  // las de su aula, sin mirar el consentimiento de imagen: se piden solo las que pasan la rama de familia
  // (`publicaciones_de_la_familia`, decisión del 2026-12-28). Para una familia, la consulta de siempre.
  const alcance = await alcanceComoFamilia(ambito.centroId)
  let consulta = supabase
    .from('publicaciones')
    .select('id, texto, created_at, autor_id')
    .eq('centro_id', ambito.centroId)
  if (alcance) {
    const { data: ids, error: errorIds } = await supabase.rpc('publicaciones_de_la_familia', {
      p_centro_id: ambito.centroId,
      p_limite: LIMITE_PUBLICACIONES,
    })
    if (errorIds) throw new LecturaFallida('getPublicacionesFamilia: como familia', errorIds)
    consulta = consulta.in('id', ids ?? [])
  }
  const { data: pubs, error } = await consulta
    .order('created_at', { ascending: false })
    .limit(LIMITE_PUBLICACIONES)
  if (error) throw new LecturaFallida('getPublicacionesFamilia', error)

  const publicaciones = (pubs ?? []) as PublicacionRow[]
  if (publicaciones.length === 0) return []

  const pubIds = publicaciones.map((p) => p.id)

  const { data: mediaData, error: errorLectura } = await supabase
    .from('media')
    .select('id, publicacion_id, path, path_miniatura, ancho, alto')
    .in('publicacion_id', pubIds)
    .order('created_at', { ascending: true })
  if (errorLectura) throw new LecturaFallida('getPublicacionesFamilia', errorLectura)

  const medias = (mediaData ?? []) as MediaRow[]

  // Firma todas las rutas (original + miniatura) en un lote (evita N+1) y resuelve los
  // nombres de autor con service role (la familia no puede leer `usuarios` por RLS).
  const service = createServiceRoleClient()
  const rutas = medias.flatMap((m) => [m.path, m.path_miniatura].filter((p): p is string => !!p))
  const autorIds = [...new Set(publicaciones.map((p) => p.autor_id))]
  const [firmadas, autoresRes] = await Promise.all([
    firmarRutas(service, rutas),
    service.from('usuarios').select('id, nombre_completo').in('id', autorIds),
  ])
  if (autoresRes.error) throw new LecturaFallida('getPublicacionesFamilia', autoresRes.error)
  const nombrePorAutor = new Map(
    (autoresRes.data ?? []).map((u) => [u.id, u.nombre_completo as string | null])
  )

  const mediaPorPub = new Map<string, MediaFamiliaItem[]>()
  for (const m of medias) {
    const item: MediaFamiliaItem = {
      id: m.id,
      ancho: m.ancho,
      alto: m.alto,
      url: firmadas.get(m.path) ?? null,
      urlMiniatura: m.path_miniatura ? (firmadas.get(m.path_miniatura) ?? null) : null,
    }
    const lista = mediaPorPub.get(m.publicacion_id) ?? []
    lista.push(item)
    mediaPorPub.set(m.publicacion_id, lista)
  }

  return publicaciones.map((p) => ({
    id: p.id,
    texto: p.texto,
    autorNombre: nombrePorAutor.get(p.autor_id) ?? null,
    createdAt: p.created_at,
    media: mediaPorPub.get(p.id) ?? [],
  }))
}
