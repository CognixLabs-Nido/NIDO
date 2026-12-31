import 'server-only'

import { alcanceComoFamilia } from '@/features/centros/contexto/alcance-como-familia'
import { ambitoFamiliar, esDelAmbito } from '@/features/centros/contexto/ambito-familiar'
import { createClient } from '@/lib/supabase/server'

import { getAdministracionesPorAutorizacion } from '../queries/get-administraciones'
import { getAutorizacionDetalle } from '../queries/get-autorizacion-detalle'
import type { AdministracionItem, AutorizacionDetalle } from '../types'

import { deSuFamilia } from './de-su-familia'

export type LecturaFamiliaAutorizacion =
  | { tipo: 'ok'; aut: AutorizacionDetalle; administraciones: AdministracionItem[] }
  /** No existe, no es audiencia, es una plantilla o, con el perfil de familia del personal, no es de su familia. */
  | { tipo: 'sin_acceso' }
  /** Es de otro centro, aunque sea suya (multicentro · Fase 2). */
  | { tipo: 'otro_centro' }

/**
 * Una autorización como la ve la FAMILIA en el centro activo: el cierre que vivía en `/family/autorizaciones/[id]`
 * (spec app-movil-familia.md, comportamiento 2: «los cuatro que viven en una página salen a una función»). La usan la
 * página y la ruta de la app, y no queda una copia de cada uno.
 *
 * - Sin fila (la RLS no le deja verla) o una plantilla: sin acceso.
 * - De otro centro: aparte, porque la web contesta `notFound()` y no «sin acceso».
 * - Con el perfil de familia de alguien del personal, la de su aula o de un alumno no se abre (decisión del
 *   2026-12-28): la misma regla que la lista, `deSuFamilia`.
 * - Medicación: la familia ve el registro de administraciones de su hijo.
 */
export async function lecturaFamiliaAutorizacion(
  id: string,
  centroId: string
): Promise<LecturaFamiliaAutorizacion> {
  const aut = await getAutorizacionDetalle(id)
  if (!aut || aut.es_plantilla) return { tipo: 'sin_acceso' }
  if (!esDelAmbito(await ambitoFamiliar(centroId), aut.centro_id)) return { tipo: 'otro_centro' }
  const supabase = await createClient()
  if ((await deSuFamilia(supabase, await alcanceComoFamilia(centroId), [aut])).length === 0)
    return { tipo: 'sin_acceso' }
  const administraciones =
    aut.tipo === 'medicacion' ? await getAdministracionesPorAutorizacion(aut.id) : []
  return { tipo: 'ok', aut, administraciones }
}
