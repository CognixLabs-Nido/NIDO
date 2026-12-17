import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'

export interface AulaDeLaProfe {
  id: string
  nombre: string
  cohorte_anos_nacimiento: number[]
}

/**
 * Las aulas de la profesora en el centro activo: sus asignaciones abiertas y vivas, con el tramo de edad
 * de cada aula en el curso de la asignación. Es la lectura de Inicio, sacada aquí para que «Agenda diaria»
 * use la misma (2026-12-16): las dos pantallas no pueden discrepar en cuáles son sus aulas.
 * Sin sesión, ninguna. Un fallo de lectura LANZA: nunca se lee como «no tienes aulas».
 */
export async function getAulasDeLaProfe(centroId: string): Promise<AulaDeLaProfe[]> {
  const supabase = await createClient()
  const { data: userData } = await supabase.auth.getUser()
  const userId = userData.user?.id
  if (!userId) return []

  // F11-H: la asignación es por (aula, curso) y el tramo de edad vive en aulas_curso.
  // Las del centro activo: con aula en dos centros, la RLS devuelve las de los dos.
  const { data, error } = await supabase
    .from('profes_aulas')
    .select('aula_id, curso_academico_id, aula:aulas!inner(id, nombre, deleted_at)')
    .eq('aula.centro_id', centroId)
    .eq('profe_id', userId)
    .is('fecha_fin', null)
    .is('deleted_at', null)
  if (error) throw new LecturaFallida('getAulasDeLaProfe', error)

  const activos = (
    (data ?? []) as unknown as Array<{
      aula_id: string
      curso_academico_id: string
      aula: { id: string; nombre: string; deleted_at: string | null } | null
    }>
  ).filter((r) => r.aula && r.aula.deleted_at === null)

  const aulaIds = activos.map((r) => r.aula_id)
  const tramoPorAulaCurso = new Map<string, number[]>()
  if (aulaIds.length > 0) {
    const { data: configs, error: errorLectura } = await supabase
      .from('aulas_curso')
      .select('aula_id, curso_academico_id, tramo_edad')
      .in('aula_id', aulaIds)
    if (errorLectura) throw new LecturaFallida('getAulasDeLaProfe', errorLectura)
    for (const c of (configs ?? []) as Array<{
      aula_id: string
      curso_academico_id: string
      tramo_edad: number[]
    }>) {
      tramoPorAulaCurso.set(`${c.aula_id}:${c.curso_academico_id}`, c.tramo_edad)
    }
  }

  const aulas: AulaDeLaProfe[] = []
  const vistas = new Set<string>()
  for (const r of activos) {
    if (!r.aula || vistas.has(r.aula_id)) continue
    vistas.add(r.aula_id)
    aulas.push({
      id: r.aula.id,
      nombre: r.aula.nombre,
      cohorte_anos_nacimiento: tramoPorAulaCurso.get(`${r.aula_id}:${r.curso_academico_id}`) ?? [],
    })
  }
  return aulas
}
