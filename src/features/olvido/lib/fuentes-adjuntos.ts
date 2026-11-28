import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'

import type { Database } from '@/types/db'

import {
  BUCKET_DNI_TUTORES,
  BUCKET_JUSTIFICANTES_GESTION,
  BUCKET_LIBRO_FAMILIA,
  BUCKET_NINOS_FOTOS,
  BUCKET_SIP_NINOS,
  BUCKET_USUARIOS_FOTOS,
  rutaThumbDe,
} from '@/shared/lib/adjuntos/storage'

import { BUCKET_AULA_FOTOS } from '@/features/fotos/types'

import type { SujetoOlvido } from '../types'

type Service = SupabaseClient<Database>

/**
 * Rutas de DNI de `cambios_pendientes` (`datos_tutor_dni`, `payload.path`) que ningún perfil
 * VIVO de `familia_tutores` usa: un DNI ya aplicado es el documento vigente de un tutor y no
 * se borra por esta vía. La carpeta del DNI es la del niño (`{centro}/{nino}/`), donde vive
 * también el del otro tutor: por eso siempre por ruta exacta, nunca por prefijo.
 */
async function dnisPendientesSinUsar(
  service: Service,
  filtro: { nino_id: string } | { solicitado_por: string; centro_id: string | null }
): Promise<string[]> {
  // entre-centros: por niño, o por quien lo pidió acotado abajo al centro de la solicitud si no
  // es su último (ADR-0059).
  let q = service.from('cambios_pendientes').select('payload').eq('entidad', 'datos_tutor_dni')
  if ('nino_id' in filtro) {
    q = q.eq('nino_id', filtro.nino_id)
  } else {
    q = q.eq('solicitado_por', filtro.solicitado_por)
    if (filtro.centro_id) q = q.eq('centro_id', filtro.centro_id)
  }
  const { data, error } = await q
  if (error) throw new Error(`cambios_pendientes (DNI): ${error.message}`)
  const rutas = [
    ...new Set(
      (data ?? [])
        .map((c) => (c.payload as { path?: unknown } | null)?.path)
        .filter((p): p is string => typeof p === 'string' && p.length > 0)
    ),
  ]
  if (rutas.length === 0) return []
  // entre-centros: por ruta exacta; una ruta usada por un perfil vivo de cualquier centro no se
  // borra.
  const { data: vivos, error: vErr } = await service
    .from('familia_tutores')
    .select('dni_documento_path')
    .in('dni_documento_path', rutas)
    .is('deleted_at', null)
  if (vErr) throw new Error(`familia_tutores (DNI): ${vErr.message}`)
  const enUso = new Set((vivos ?? []).map((v) => v.dni_documento_path))
  return rutas.filter((r) => !enUso.has(r))
}

/** Página de los listados de Storage: sin `limit`, `list` devuelve 100 y lo demás no sale. */
const PAGINA_LISTADO = 1000

/**
 * Todos los ficheros de una carpeta (sin las pseudo-carpetas, `id` null), página a página. Un fallo al
 * listar no es «no hay nada»: lanza y para la purga. Exportada para su test.
 */
export async function ficherosDeCarpeta(
  service: Service,
  bucket: string,
  carpeta: string
): Promise<string[]> {
  const rutas: string[] = []
  for (let offset = 0; ; offset += PAGINA_LISTADO) {
    const { data, error } = await service.storage
      .from(bucket)
      .list(carpeta, { limit: PAGINA_LISTADO, offset, sortBy: { column: 'name', order: 'asc' } })
    if (error) throw new Error(`${bucket}: ${error.message}`)
    const pagina = data ?? []
    for (const o of pagina) if (o.id !== null) rutas.push(`${carpeta}/${o.name}`)
    if (pagina.length < PAGINA_LISTADO) return rutas
  }
}

/** La carpeta `{centro}/{niño}` del niño, o null si la fila no la da. */
async function carpetaDelNino(
  service: Service,
  ninoId: string,
  para: string
): Promise<string | null> {
  const { data, error } = await service
    .from('ninos')
    .select('centro_id')
    .eq('id', ninoId)
    .maybeSingle()
  if (error) throw new Error(`ninos (${para}): ${error.message}`)
  return data?.centro_id ? `${data.centro_id}/${ninoId}` : null
}

/**
 * De unas rutas de `dni-tutores`, las que nombra el DNI de OTRA persona: un perfil de tutor
 * (`familia_tutores`, borrado en blando o no: lo conserva la retención fiscal) o un cambio pendiente sin
 * decidir. Esas no se borran. `excluir` es el sujeto de la purga: lo suyo sí se va.
 */
async function dnisDeOtros(
  service: Service,
  rutas: string[],
  excluir: { usuario_id: string } | { nino_id: string }
): Promise<Set<string>> {
  if (rutas.length === 0) return new Set()
  // entre-centros: el DNI de otra persona se queda sea del centro que sea; por ruta exacta.
  let perfiles = service
    .from('familia_tutores')
    .select('dni_documento_path')
    .in('dni_documento_path', rutas)
  // `neq` deja fuera los NULL (un tutor sin cuenta): por eso con `or`, o su DNI se borraría.
  if ('usuario_id' in excluir)
    perfiles = perfiles.or(`usuario_id.is.null,usuario_id.neq.${excluir.usuario_id}`)
  const { data: p, error: pErr } = await perfiles
  if (pErr) throw new Error(`familia_tutores (DNI de otros): ${pErr.message}`)
  // entre-centros: un cambio pendiente de otra persona nombra su DNI, sea del centro que sea; por ruta exacta.
  let cambios = service
    .from('cambios_pendientes')
    .select('payload')
    .eq('entidad', 'datos_tutor_dni')
    .eq('estado', 'pendiente')
    .in('payload->>path', rutas)
  cambios = cambios.or(
    'usuario_id' in excluir
      ? `solicitado_por.is.null,solicitado_por.neq.${excluir.usuario_id}`
      : `nino_id.is.null,nino_id.neq.${excluir.nino_id}`
  )
  const { data: c, error: cErr } = await cambios
  if (cErr) throw new Error(`cambios_pendientes (DNI de otros): ${cErr.message}`)
  return new Set([
    ...(p ?? []).map((f) => f.dni_documento_path).filter((r): r is string => Boolean(r)),
    ...(c ?? [])
      .map((x) => (x.payload as { path?: unknown } | null)?.path)
      .filter((r): r is string => typeof r === 'string'),
  ])
}

const carpetaDe = (ruta: string) => ruta.slice(0, ruta.lastIndexOf('/'))

/**
 * Manifiesto DECLARATIVO de fuentes de adjuntos para el barrido del olvido
 * (Decisión C). Cada entrada sabe, para un sujeto, qué rutas de Storage hay que
 * borrar y de qué bucket. El barrido itera el manifiesto sin conocer cada feature.
 *
 * EXTENSIBILIDAD: el futuro anexo de vacunas (datos médicos) se añade como una
 * entrada más `{ bucket, sujetos, recolectar }` — el barrido NO se reescribe.
 *
 * Las firmas (`recogida-adjuntos`, DNIs de terceros) NO entran (#7): son prueba
 * con retención legal; sus adjuntos los purga A6 por tiempo, no el olvido.
 */
export interface FuenteAdjunto {
  /** Identificador legible (logs/tests). */
  nombre: string
  /** Bucket de Storage donde viven los objetos. */
  bucket: string
  /** Tipos de sujeto a los que aplica. */
  sujetos: readonly SujetoOlvido[]
  /** Devuelve las rutas a borrar para ese sujeto (vacío si no hay). */
  recolectar(service: Service, sujetoId: string, alcance: AlcancePurga): Promise<string[]>
}

/**
 * Multicentro (Fase 2): `soloCentroId` es el centro de la solicitud cuando al sujeto le queda
 * otro centro; entonces solo cae lo de ese centro y nada de la cuenta. `null` = su último centro:
 * cae todo, como antes. Un niño es de un solo centro: para él siempre `null`.
 */
export interface AlcancePurga {
  soloCentroId: string | null
}

export const FUENTES_ADJUNTOS: readonly FuenteAdjunto[] = [
  {
    // Por CARPETA (`{centro}/{niño}/`, que en este bucket es solo de sus fotos de perfil), además de la
    // ruta vigente y su miniatura: así caen también las anteriores cuyo borrado falló al sustituirlas
    // (la subida lo hace con `.catch(() => undefined)`), que ninguna fila nombra.
    nombre: 'foto-perfil-nino',
    bucket: BUCKET_NINOS_FOTOS,
    sujetos: ['nino'],
    async recolectar(service, ninoId) {
      // Censo C: un fallo no es «no tiene foto»: la purga seguiría y la foto del niño se quedaría en el
      // bucket. Para la purga, como la tarjeta y el justificante.
      const { data, error } = await service
        .from('ninos')
        .select('foto_url, centro_id')
        .eq('id', ninoId)
        .maybeSingle()
      if (error) throw new Error(`ninos (foto de perfil): ${error.message}`)
      const rutas = new Set<string>()
      const url = data?.foto_url
      if (url) {
        rutas.add(url)
        rutas.add(rutaThumbDe(url))
      }
      if (data?.centro_id) {
        for (const r of await ficherosDeCarpeta(
          service,
          BUCKET_NINOS_FOTOS,
          `${data.centro_id}/${ninoId}`
        ))
          rutas.add(r)
      }
      return [...rutas]
    },
  },
  {
    // Purga RGPD del niño: `purgar_sujeto_db` anula `libro_familia_path`, así que el PDF se
    // borra antes. Por PREFIJO (`{centroId}/{ninoId}/`), no por la ruta vigente: así caen
    // también las subidas anteriores y las que quedaron en cola de validación.
    nombre: 'libro-familia-nino',
    bucket: BUCKET_LIBRO_FAMILIA,
    sujetos: ['nino'],
    async recolectar(service, ninoId) {
      const carpeta = await carpetaDelNino(service, ninoId, 'libro de familia')
      return carpeta ? ficherosDeCarpeta(service, BUCKET_LIBRO_FAMILIA, carpeta) : []
    },
  },
  {
    // Fase 7 (D8): la imagen de la tarjeta sanitaria. `privado.purgar_nino` anula
    // `sip_documento_path`; el PDF se borra antes. Por PREFIJO, como el libro: la carpeta
    // `{centro}/{niño}/` de este bucket es solo de su tarjeta, y así caen también las anteriores y
    // las que quedaron en la cola. Un fallo al listar no es «no hay nada»: para la purga.
    nombre: 'tarjeta-sanitaria-nino',
    bucket: BUCKET_SIP_NINOS,
    sujetos: ['nino'],
    async recolectar(service, ninoId) {
      const carpeta = await carpetaDelNino(service, ninoId, 'tarjeta sanitaria')
      return carpeta ? ficherosDeCarpeta(service, BUCKET_SIP_NINOS, carpeta) : []
    },
  },
  {
    // Fase 9 (D8): el justificante de los gastos de gestión. `privado.purgar_nino` borra las filas;
    // los ficheros se borran antes. Por PREFIJO, como la tarjeta: la carpeta `{centro}/{niño}/` de
    // este bucket es solo de sus justificantes (de todos los cursos, y los que quedaron en la cola).
    // `anular_alta` usa este mismo manifiesto. Un fallo al listar no es «no hay nada»: para la purga.
    nombre: 'justificante-gastos-gestion-nino',
    bucket: BUCKET_JUSTIFICANTES_GESTION,
    sujetos: ['nino'],
    async recolectar(service, ninoId) {
      const carpeta = await carpetaDelNino(service, ninoId, 'justificante de gastos')
      return carpeta ? ficherosDeCarpeta(service, BUCKET_JUSTIFICANTES_GESTION, carpeta) : []
    },
  },
  {
    nombre: 'blog-fotos-exclusivas-nino',
    bucket: BUCKET_AULA_FOTOS,
    sujetos: ['nino'],
    async recolectar(service, ninoId) {
      // #5: solo se borra el objeto si el niño era el ÚNICO etiquetado. En fotos
      // compartidas se conserva la foto (dato de terceros); la migración quita solo
      // la etiqueta.
      // Censo C: cada lectura caída era «no sale en ninguna foto» o «compartida», y la foto se quedaba.
      const { data: etis, error: eErr } = await service
        .from('media_etiquetas')
        .select('media_id')
        .eq('nino_id', ninoId)
      if (eErr) throw new Error(`media_etiquetas (del niño): ${eErr.message}`)
      const mediaIds = [...new Set((etis ?? []).map((e) => e.media_id))]
      if (mediaIds.length === 0) return []

      const { data: todas, error: tErr } = await service
        .from('media_etiquetas')
        .select('media_id, nino_id')
        .in('media_id', mediaIds)
      // Esta caída era peor que «nada que borrar»: sin «quién más sale», `[].every(…)` es TRUE y TODAS sus
      // fotos contaban como exclusivas: se borraban también las compartidas con otros niños.
      if (tErr) throw new Error(`media_etiquetas (de sus fotos): ${tErr.message}`)
      const exclusivos = mediaIds.filter((mid) =>
        (todas ?? []).filter((t) => t.media_id === mid).every((t) => t.nino_id === ninoId)
      )
      if (exclusivos.length === 0) return []

      const { data: media, error: mErr } = await service
        .from('media')
        .select('path, path_miniatura')
        .in('id', exclusivos)
      if (mErr) throw new Error(`media: ${mErr.message}`)
      return (media ?? []).flatMap((m) =>
        [m.path, m.path_miniatura].filter((p): p is string => Boolean(p))
      )
    },
  },
  {
    // Cierre de la purga: los DNI de la carpeta del niño (`{centro}/{niño}/`, donde se suben los de sus
    // tutores) que no son el DNI de nadie: el de un cambio pendiente del niño sin aplicar (`purgar_sujeto_db`
    // borra esos cambios) y los anteriores cuyo borrado falló al sustituirlos, que ninguna fila nombra. El
    // DNI vigente de un tutor vive también ahí y es suyo, no del niño: ese se queda (`dnisDeOtros`).
    nombre: 'dni-carpeta-nino',
    bucket: BUCKET_DNI_TUTORES,
    sujetos: ['nino'],
    async recolectar(service, ninoId) {
      const pendientes = await dnisPendientesSinUsar(service, { nino_id: ninoId })
      const carpeta = await carpetaDelNino(service, ninoId, 'DNI de la carpeta')
      const enCarpeta = carpeta ? await ficherosDeCarpeta(service, BUCKET_DNI_TUTORES, carpeta) : []
      const deOtros = await dnisDeOtros(service, enCarpeta, { nino_id: ninoId })
      return [...new Set([...pendientes, ...enCarpeta.filter((r) => !deOtros.has(r))])]
    },
  },
  {
    // Cierre de la purga: la foto de perfil del usuario. Su carpeta `{usuario}/` es solo suya,
    // así que va por prefijo: caen también las anteriores.
    nombre: 'avatar-usuario',
    bucket: BUCKET_USUARIOS_FOTOS,
    sujetos: ['usuario'],
    async recolectar(service, usuarioId, alcance) {
      // El avatar es de la cuenta: se va con el último centro.
      if (alcance.soloCentroId) return []
      const { data: u, error: uErr } = await service
        .from('usuarios')
        .select('foto_url')
        .eq('id', usuarioId)
        .maybeSingle()
      if (uErr) throw new Error(`usuarios (avatar): ${uErr.message}`)
      const rutas = new Set<string>()
      if (u?.foto_url) {
        rutas.add(u.foto_url)
        rutas.add(rutaThumbDe(u.foto_url))
      }
      for (const r of await ficherosDeCarpeta(service, BUCKET_USUARIOS_FOTOS, usuarioId))
        rutas.add(r)
      return [...rutas]
    },
  },
  {
    // Cierre de la purga: su DNI de tutor (`familia_tutores.dni_documento_path`), por ruta
    // exacta, y los que dejó en cambios pendientes sin aplicar. Multicentro: el DNI es por
    // centro (uno en la familia de cada centro); si le queda otro centro, solo el de este.
    nombre: 'dni-tutor',
    bucket: BUCKET_DNI_TUTORES,
    sujetos: ['usuario'],
    async recolectar(service, usuarioId, alcance) {
      // entre-centros: con su último centro, todos; si le queda otro, se acota abajo (ADR-0059).
      let q = service
        .from('familia_tutores')
        .select('dni_documento_path')
        .eq('usuario_id', usuarioId)
      if (alcance.soloCentroId) q = q.eq('centro_id', alcance.soloCentroId)
      const { data, error } = await q
      if (error) throw new Error(`familia_tutores (DNI): ${error.message}`)
      const propios = (data ?? [])
        .map((f) => f.dni_documento_path)
        .filter((p): p is string => Boolean(p))
      const pendientes = await dnisPendientesSinUsar(service, {
        solicitado_por: usuarioId,
        centro_id: alcance.soloCentroId,
      })
      const suyos = new Set([...propios, ...pendientes])
      // Y en las carpetas donde vive su DNI, lo que no es el DNI de nadie: los anteriores cuyo borrado
      // falló al sustituirlos, que ninguna fila nombra. Lo que nombra el DNI de otra persona se queda.
      const enCarpetas: string[] = []
      for (const carpeta of new Set([...suyos].map(carpetaDe)))
        enCarpetas.push(...(await ficherosDeCarpeta(service, BUCKET_DNI_TUTORES, carpeta)))
      const deOtros = await dnisDeOtros(service, enCarpetas, { usuario_id: usuarioId })
      for (const r of enCarpetas) if (!deOtros.has(r)) suyos.add(r)
      return [...suyos]
    },
  },
]

/**
 * Recorre el manifiesto y agrupa por bucket las rutas a borrar para un sujeto.
 * Se invoca ANTES de la purga SQL (que anula `foto_url` / borra filas `media`),
 * de modo que las rutas siguen siendo resolubles.
 */
export async function recolectarAdjuntosDe(
  service: Service,
  sujeto: { sujeto_tipo: SujetoOlvido; sujeto_id: string; centro_id: string },
  esUltimoCentro: boolean
): Promise<Map<string, string[]>> {
  const alcance: AlcancePurga = { soloCentroId: esUltimoCentro ? null : sujeto.centro_id }
  const porBucket = new Map<string, string[]>()
  for (const fuente of FUENTES_ADJUNTOS) {
    if (!fuente.sujetos.includes(sujeto.sujeto_tipo)) continue
    const paths = await fuente.recolectar(service, sujeto.sujeto_id, alcance)
    if (paths.length === 0) continue
    porBucket.set(fuente.bucket, [...(porBucket.get(fuente.bucket) ?? []), ...paths])
  }
  return porBucket
}
