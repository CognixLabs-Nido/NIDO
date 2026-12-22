import 'server-only'

import { createHash } from 'node:crypto'

import type { SupabaseClient } from '@supabase/supabase-js'

import { usuarioResponsableEn } from '@/features/centros/contexto/roles-del-usuario'
import {
  BUCKET_PLANTILLAS_FONDO,
  borrarObjetosBucket,
  rutaFondo,
} from '@/shared/lib/adjuntos/storage'
import { logger } from '@/shared/lib/logger'
import type { Database } from '@/types/db'

import { FONDOS_ESPERADOS, comprobarFondo, mensajeDeRechazo, type TipoFondo } from './comprobar'

type Client = SupabaseClient<Database>

/** Tope en la app; el bucket también lo exige (10 MB). */
export const MAX_FONDO_BYTES = 10 * 1024 * 1024

const E = 'plantillas_fondo.errors'

export type ResultadoSubida =
  | { ok: true; data: { id: string; sha256: string } }
  | { ok: false; error: string; params?: Record<string, number> }

/** El objeto ya existe en la ruta: Storage contesta 409 («Duplicate» / «already exists»). */
function esYaExiste(error: { message?: string; statusCode?: string; status?: number }): boolean {
  return (
    error.status === 409 ||
    error.statusCode === '409' ||
    /already exists|duplicate/i.test(error.message ?? '')
  )
}

/** La clave del error de la base, por su HINT (`20270305120000`). */
export function errorDeLaBase(e: { code?: string; hint?: string | null }): string {
  if (e.code === '42501') return `${E}.no_autorizado`
  if (e.hint === 'ya_subida') return `${E}.ya_subida`
  if (e.hint === 'sin_fichero' || e.hint === 'fichero_distinto') return `${E}.subida`
  return `${E}.guardar`
}

/**
 * Sube el fondo de una plantilla (punto 9). Solo la admin del centro: se comprueba con su sesión antes de tocar
 * Storage, y la base lo vuelve a mirar al registrar (`registrar_plantilla_fondo`).
 *
 * El PDF se comprueba entero antes de subir (páginas y medidas, `comprobarFondo`), y el rechazo dice qué se
 * esperaba y qué llegó. El hash lo calcula el servidor con los bytes que sube, y el fichero se llama por él. La
 * subida va con el servicio (el bucket no tiene políticas) y sin sobrescribir; si ya estaba (una subida anterior
 * que no llegó a registrarse), es el mismo contenido y se registra igual.
 *
 * Si el registro falla, se borra lo que se acaba de subir: ninguna fila lo nombra, y la base lo deja borrar. Un
 * fondo REGISTRADO no lo borra nadie (`plantillas_fondo_objeto_defensa`).
 */
export async function subirFondo(
  sesion: Client,
  service: Client,
  input: { centroId: string; tipo: TipoFondo; bytes: Uint8Array }
): Promise<ResultadoSubida> {
  if (!(await usuarioResponsableEn(sesion, input.centroId)))
    return { ok: false, error: `${E}.no_autorizado` }
  if (input.bytes.length === 0 || input.bytes.length > MAX_FONDO_BYTES)
    return { ok: false, error: `${E}.tamano` }

  const esperado = FONDOS_ESPERADOS[input.tipo]
  const comprobado = await comprobarFondo(input.bytes, esperado)
  if (!comprobado.ok) return { ok: false, ...mensajeDeRechazo(comprobado) }

  const sha256 = createHash('sha256').update(input.bytes).digest('hex')
  const ruta = rutaFondo(input.centroId, input.tipo, sha256)
  const subida = await service.storage
    .from(BUCKET_PLANTILLAS_FONDO)
    .upload(ruta, input.bytes, { contentType: 'application/pdf', upsert: false })
  const yaEstaba = subida.error ? esYaExiste(subida.error) : false
  if (subida.error && !yaEstaba) {
    logger.warn('fondo de plantilla: subida', subida.error.message)
    return { ok: false, error: `${E}.subida` }
  }

  const { data, error } = await sesion.rpc('registrar_plantilla_fondo', {
    p_centro_id: input.centroId,
    p_tipo: input.tipo,
    p_plantilla_version: esperado.plantillaVersion,
    p_sha256: sha256,
    p_bytes: input.bytes.length,
    p_paginas: comprobado.paginas,
  })
  if (error || !data) {
    // Lo que se acaba de subir y no quedó registrado no se deja: ninguna fila lo nombra. Si ya estaba, no es
    // nuestro (puede ser un fondo registrado: la base no dejaría borrarlo, y no se intenta).
    if (!yaEstaba) {
      try {
        await borrarObjetosBucket(service, BUCKET_PLANTILLAS_FONDO, [ruta])
      } catch (e) {
        // Se queda un PDF del centro sin fila, en un bucket sin políticas. Subir el mismo fichero otra vez
        // lo encuentra en su ruta y lo registra.
        logger.warn('fondo de plantilla: no se borró la subida sin registro', String(e))
      }
    }
    if (!error) return { ok: false, error: `${E}.guardar` }
    const clave = errorDeLaBase(error)
    if (clave === `${E}.guardar`) logger.warn('fondo de plantilla: registrar', error.message)
    return { ok: false, error: clave }
  }
  return { ok: true, data: { id: data, sha256 } }
}
