import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'

import { createServiceRoleClient } from '@/lib/supabase/admin'
import {
  BUCKET_DNI_TUTORES,
  BUCKET_DOCUMENTOS_CENTRO,
  BUCKET_JUSTIFICANTES_GESTION,
  BUCKET_LIBRO_FAMILIA,
  BUCKET_NINOS_FOTOS,
  BUCKET_RECOGIDA_ADJUNTOS,
  BUCKET_SIP_NINOS,
  BUCKET_USUARIOS_FOTOS,
} from '@/shared/lib/adjuntos/storage'
import { logger } from '@/shared/lib/logger'

import type { Database } from '@/types/db'

type Service = SupabaseClient<Database>

/**
 * Quién avisa y quién cuenta (decisión de Jose del 2026-11-26, docs/specs/fallos-leidos-c.md): «Alertan
 * los que son datos personales o prueba de algo —DNI, libro de familia, tarjeta sanitaria, recibos de
 * gestión, documentos de recogida y fotos de niños—, y solo cuentan los avatares, los documentos del
 * centro y el blog.» El blog tiene su barrido (`fotos-blog-huerfanas.ts`).
 */
export const BUCKETS_QUE_AVISAN = [
  BUCKET_DNI_TUTORES,
  BUCKET_LIBRO_FAMILIA,
  BUCKET_SIP_NINOS,
  BUCKET_JUSTIFICANTES_GESTION,
  BUCKET_RECOGIDA_ADJUNTOS,
  BUCKET_NINOS_FOTOS,
] as const
export const BUCKETS_QUE_CUENTAN = [BUCKET_USUARIOS_FOTOS, BUCKET_DOCUMENTOS_CENTRO] as const
export const BUCKETS_BARRIDOS = [...BUCKETS_QUE_AVISAN, ...BUCKETS_QUE_CUENTAN] as const
export type BucketBarrido = (typeof BUCKETS_BARRIDOS)[number]

export interface RecuentoBucket {
  /** Objetos que ninguna fila nombra, de más de un día. */
  huerfanos: number
  /** Borrados y comprobados (0 en simulación). */
  borrados: number
  /** Los que siguen después de borrarlos: se reintentan en la siguiente pasada, y avisan. */
  fallidos: number
}

export interface ResultadoAdjuntosHuerfanos {
  /** En simulación solo se cuentan (y se avisa de los que avisan): no se borra nada. */
  dryRun: boolean
  /** Por bucket. NULL si no se pudieron listar: el barrido no sabe nada, y lo dice. */
  porBucket: Record<BucketBarrido, RecuentoBucket> | null
}

type Lista = { bucket: string | null; ruta: string | null }[]

async function listar(service: Service): Promise<Lista | null> {
  const { data, error } = await service.rpc('adjuntos_huerfanos')
  if (error || !Array.isArray(data)) {
    logger.error(
      'retención: huérfanos de adjuntos, no se pudieron listar',
      error?.message ?? 'sin forma'
    )
    return null
  }
  return data
}

const esBarrido = (b: string | null): b is BucketBarrido =>
  b !== null && (BUCKETS_BARRIDOS as readonly string[]).includes(b)

/**
 * Los ficheros de los 8 buckets de adjuntos que ninguna fila nombra (censo C, #549). Salen de una
 * sustitución cuyo borrado del anterior falló (`.catch(() => undefined)` en las subidas). La lista la da
 * la base (`adjuntos_huerfanos`, de más de un día, para no coger una subida en curso).
 *
 * Avisa por `logger.error` (Sentry), con el bucket y el número, nunca la ruta:
 *  - si hay huérfanos en un bucket de los que avisan, también en simulación;
 *  - SIEMPRE que un borrado falle, en cualquier bucket: «que eso es el propio instrumento diciendo que
 *    no puede hacer su trabajo». Un borrado no se da por hecho por la respuesta: lo que no vuelve en
 *    ella se vuelve a buscar en la lista, y lo que sigue ahí es un fallo;
 *  - si no se pudo listar.
 * Exportada con el cliente inyectable para su test.
 */
export async function barrerAdjuntosHuerfanos(
  opts: { dryRun: boolean },
  service: Service = createServiceRoleClient()
): Promise<ResultadoAdjuntosHuerfanos> {
  const lista = await listar(service)
  if (!lista) return { dryRun: opts.dryRun, porBucket: null }

  const porBucket = Object.fromEntries(
    BUCKETS_BARRIDOS.map((b) => [b, { huerfanos: 0, borrados: 0, fallidos: 0 }])
  ) as Record<BucketBarrido, RecuentoBucket>
  const rutas = new Map<BucketBarrido, string[]>()
  for (const h of lista) {
    // La base solo devuelve los 8; uno que no sea de ellos no se borra desde aquí.
    if (!esBarrido(h.bucket) || h.ruta === null) continue
    porBucket[h.bucket].huerfanos++
    rutas.set(h.bucket, [...(rutas.get(h.bucket) ?? []), h.ruta])
  }

  const conDatos = BUCKETS_QUE_AVISAN.filter((b) => porBucket[b].huerfanos > 0)
  if (conDatos.length > 0) {
    logger.error(
      'retención: ficheros huérfanos con datos personales',
      Object.fromEntries(conDatos.map((b) => [b, porBucket[b].huerfanos]))
    )
  }
  if (opts.dryRun) return { dryRun: true, porBucket }

  const sinConfirmar = new Map<BucketBarrido, Set<string>>()
  for (const [bucket, todas] of rutas) {
    for (let i = 0; i < todas.length; i += 100) {
      const lote = todas.slice(i, i + 100)
      const { data, error } = await service.storage.from(bucket).remove(lote)
      const vueltas = new Set(error ? [] : (data ?? []).map((o) => o.name))
      const quedan = lote.filter((r) => !vueltas.has(r))
      porBucket[bucket].borrados += lote.length - quedan.length
      if (quedan.length > 0) {
        const s = sinConfirmar.get(bucket) ?? new Set<string>()
        for (const r of quedan) s.add(r)
        sinConfirmar.set(bucket, s)
      }
    }
  }

  if (sinConfirmar.size > 0) {
    // Lo que no volvió en la respuesta: ¿sigue? Si la lista no se puede leer, cuenta como que sigue.
    const otra = await listar(service)
    const siguen = otra ? new Set(otra.map((h) => `${h.bucket}\u0000${h.ruta}`)) : null
    for (const [bucket, s] of sinConfirmar) {
      for (const r of s) {
        if (!siguen || siguen.has(`${bucket}\u0000${r}`)) porBucket[bucket].fallidos++
        else porBucket[bucket].borrados++
      }
    }
  }

  const fallidos = BUCKETS_BARRIDOS.filter((b) => porBucket[b].fallidos > 0)
  if (fallidos.length > 0) {
    logger.error(
      'retención: el barrido de adjuntos no pudo borrar (se reintentará)',
      Object.fromEntries(fallidos.map((b) => [b, porBucket[b].fallidos]))
    )
  }
  return { dryRun: false, porBucket }
}
