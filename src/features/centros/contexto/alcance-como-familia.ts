import 'server-only'

import { cache } from 'react'

import { createClient } from '@/lib/supabase/server'
import { aplicarMatriculaActiva } from '@/features/matriculas/lib/matricula-activa'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'

import { ambitoFamiliar } from './ambito-familiar'
import { contextoEnCentro } from './get-contexto-centro'
import { rolDeFamilia } from './puertas-de-area'

/**
 * Lo que una persona del personal ve cuando lleva puesto el perfil de familia (decisiones del 2026-12-28, «las 8
 * consultas de familia se cierran en el mismo PR» y «las comunicaciones con el perfil de familia»).
 *
 * La RLS no sabe con qué sombrero se entra: devuelve la unión de todos los permisos de la persona. Para una familia eso
 * es lo de sus hijos, y las consultas de familia se fiaban de ella. Para la profesora que es madre en su mismo centro,
 * la unión trae además lo de su aula (fotos, informes, autorizaciones, eventos, anuncios, recordatorios, citas…), y en
 * la pantalla de su familia eso es lo del aula puesto en el sitio de la familia.
 *
 * Este alcance existe SOLO en ese caso: la persona es familia y además profe del centro, y está como familia (en
 * `/family` siempre; en las comunicaciones, si lleva puesto ese perfil). Para todos
 * los demás es `null`, y ninguna consulta cambia: lo que ya estaba medido para las familias sigue siendo lo que corre.
 * Con alcance, cada consulta se acota a sus hijos (`hijos`) o a las aulas donde sus hijos tienen matrícula activa
 * (`aulas`). No da permisos: la RLS sigue autorizando cada fila.
 */
export interface AlcanceComoFamilia {
  readonly centroId: string
  /** Sus hijos en el centro (vínculo vivo, cualquier tipo). */
  readonly hijos: ReadonlySet<string>
  /** Las aulas donde alguno de sus hijos tiene matrícula activa. */
  readonly aulas: ReadonlySet<string>
}

/**
 * El alcance en las pantallas de la familia (`/family`): ahí la persona está SIEMPRE como familia, sea cual sea su
 * perfil activo. No mira la cookie a propósito: el proxy la pone en la respuesta de la primera página de `/family`, y
 * esa misma petición todavía trae la de antes (`profesora`, o ninguna); atado al perfil, la primera carga de
 * `/family` le enseñaría lo de su aula. `null` si no es profe del centro, o si no tiene un rol de familia en él.
 */
export const alcanceComoFamilia = cache(
  async (centroId: string): Promise<AlcanceComoFamilia | null> => {
    const contexto = await contextoEnCentro(centroId)
    if (!contexto) return null
    if (!rolDeFamilia(contexto) || !contexto.roles.includes('profe')) return null

    const { hijos } = await ambitoFamiliar(centroId)
    const ids = hijos.map((h) => h.id)
    const aulas = new Set<string>()
    if (ids.length > 0) {
      const supabase = await createClient()
      const { data, error } = await aplicarMatriculaActiva(
        supabase.from('matriculas').select('aula_id').in('nino_id', ids)
      )
      // Una lectura caída no es «sus hijos no tienen aula»: eso escondería lo de su aula y lo de la de su hijo a la
      // vez sin decirlo. Lanza, como `ambitoFamiliar`.
      if (error) throw new LecturaFallida('alcanceComoFamilia: aulas', error)
      for (const m of data ?? []) if (m.aula_id) aulas.add(m.aula_id)
    }
    return { centroId, hijos: new Set(ids), aulas }
  }
)

/**
 * El alcance en las comunicaciones (`/messages`, `/citas`, `/reminders`), que comparten todos los perfiles: solo si
 * lleva puesto el de familia (`rolActivo`). Con el de profesora, `null`: ahí lee como profe, como siempre.
 */
export async function alcanceSiVaComoFamilia(centroId: string): Promise<AlcanceComoFamilia | null> {
  const contexto = await contextoEnCentro(centroId)
  if (!contexto || (contexto.rolActivo !== 'tutor_legal' && contexto.rolActivo !== 'autorizado'))
    return null
  return alcanceComoFamilia(centroId)
}

/** ¿Este niño es uno de sus hijos? Sin alcance, sí: la consulta no se acota. */
export function esDeSusHijos(alcance: AlcanceComoFamilia | null, ninoId: string | null): boolean {
  if (!alcance) return true
  return ninoId !== null && alcance.hijos.has(ninoId)
}

/** ¿Esta aula es una de las de sus hijos? Sin alcance, sí. */
export function esDeSusAulas(alcance: AlcanceComoFamilia | null, aulaId: string | null): boolean {
  if (!alcance) return true
  return aulaId !== null && alcance.aulas.has(aulaId)
}

/**
 * ¿Esta fila con ámbito (un evento, una autorización, un anuncio) es de su familia? El ámbito del centro, sí; el de un
 * aula, si es una de las de sus hijos; el de un niño, si es uno de sus hijos. Una fila antigua sin ámbito, por su niño.
 * Sin alcance, sí.
 */
export function esDeSuFamilia(
  alcance: AlcanceComoFamilia | null,
  fila: { ambito: string | null; aula_id: string | null; nino_id: string | null }
): boolean {
  if (!alcance) return true
  if (fila.ambito === 'centro') return true
  if (fila.ambito === 'aula') return esDeSusAulas(alcance, fila.aula_id)
  return esDeSusHijos(alcance, fila.nino_id)
}

/**
 * El filtro PostgREST (`.or(...)`) de los anuncios que son de su familia: los del centro y los de las aulas de sus
 * hijos. Sin aulas, solo los del centro (una lista vacía en `in.()` no es un filtro válido).
 */
export function filtroDeAnunciosComoFamilia(alcance: AlcanceComoFamilia): string {
  const aulas = [...alcance.aulas]
  return aulas.length > 0 ? `ambito.eq.centro,aula_id.in.(${aulas.join(',')})` : 'ambito.eq.centro'
}

/**
 * El filtro PostgREST (`.or(...)`) de las conversaciones que son de su familia: las de sus hijos con su profe y su hilo
 * con Dirección (en `admin_familia` solo está la familia del hilo y Dirección: una profe no ve los de otras familias).
 */
export function filtroDeConversacionesComoFamilia(alcance: AlcanceComoFamilia): string {
  const hijos = [...alcance.hijos]
  return hijos.length > 0
    ? `tipo_conversacion.eq.admin_familia,nino_id.in.(${hijos.join(',')})`
    : 'tipo_conversacion.eq.admin_familia'
}

/**
 * El filtro PostgREST (`.or(...)`) de los recordatorios que son de su familia: los de todas las familias del centro,
 * los de las familias de las aulas de sus hijos y los de cada uno de sus hijos. Los del personal (a ella, al claustro,
 * los personales) no son de familia.
 */
export function filtroDeRecordatoriosComoFamilia(alcance: AlcanceComoFamilia): string {
  const partes = ['destinatario.eq.familias_centro']
  const aulas = [...alcance.aulas]
  const hijos = [...alcance.hijos]
  if (aulas.length > 0)
    partes.push(`and(destinatario.eq.familias_aula,aula_id.in.(${aulas.join(',')}))`)
  if (hijos.length > 0)
    partes.push(`and(destinatario.eq.familia_individual,nino_id.in.(${hijos.join(',')}))`)
  return partes.join(',')
}

/**
 * ¿Esta cita es de su familia? Una que organizó ella no (la organizó como profe, la familia no crea citas), ni una
 * reunión del claustro. Una con niño, si es uno de sus hijos; una con aula, si es de las de sus hijos. Sin alcance, sí.
 */
export function esCitaDeSuFamilia(
  alcance: AlcanceComoFamilia | null,
  cita: { tipo: string; aula_id: string | null; nino_id: string | null; es_organizador: boolean }
): boolean {
  if (!alcance) return true
  if (cita.es_organizador || cita.tipo === 'reunion_claustro') return false
  if (cita.nino_id) return alcance.hijos.has(cita.nino_id)
  if (cita.aula_id) return alcance.aulas.has(cita.aula_id)
  return true
}
