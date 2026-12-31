import 'server-only'

import { alcanceComoFamilia, esDeSusHijos } from '@/features/centros/contexto/alcance-como-familia'
import { ambitoFamiliar, esDelAmbito } from '@/features/centros/contexto/ambito-familiar'

import { getInformeEvolucionDetalle } from '../queries/get-informes-profe'
import type { InformeEvolucionDetalle } from '../types'

/**
 * Un informe de evolución tal como lo abre la familia, el de `/family/informes/[id]` y el de la app (spec
 * `app-movil-familia.md`, «Los cierres de la profesora-madre»). `null` es «no se abre aquí», y quien llama contesta
 * 404:
 *
 *  - no es legible (la RLS: un borrador, o un niño que no es suyo) o no está publicado (la RLS ya lo impide a la
 *    familia; esto cubre a alguien del personal que llegara por esta ruta);
 *  - es de su hijo en OTRO centro: solo se abre lo del centro activo (multicentro · Fase 2);
 *  - con el perfil de familia de alguien del personal, es de un alumno: la RLS se lo deja leer como profesora, y como
 *    familia solo se abren los de sus hijos (decisión del 2026-12-28).
 *
 * Una lectura que falla lanza (`LecturaFallida`): no es «no existe».
 */
export async function informeDeFamilia(
  id: string,
  centroId: string
): Promise<InformeEvolucionDetalle | null> {
  const informe = await getInformeEvolucionDetalle(id)
  if (!informe || informe.estado !== 'publicado') return null
  if (!esDelAmbito(await ambitoFamiliar(centroId), informe.centro_id)) return null
  if (!esDeSusHijos(await alcanceComoFamilia(centroId), informe.nino_id)) return null
  return informe
}
