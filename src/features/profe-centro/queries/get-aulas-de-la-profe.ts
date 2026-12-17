import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

export interface AulaDeLaProfe {
  id: string
  nombre: string
}

/**
 * Las aulas de la profesora en el centro activo: sus asignaciones abiertas y vivas. Sin los años de
 * nacimiento del aula: la profesora no los ve (2026-12-17, «Cohorte» fuera de sus pantallas; en Dirección
 * se llaman «Años de nacimiento»). Es la lectura de Inicio, sacada aquí para que «Agenda diaria»
 * use la misma (2026-12-16): las dos pantallas no pueden discrepar en cuáles son sus aulas.
 * Sin sesión, ninguna. Un fallo de lectura LANZA: nunca se lee como «no tienes aulas».
 */
export async function getAulasDeLaProfe(centroId: string): Promise<AulaDeLaProfe[]> {
  const supabase = await createClient()
  const userData = {
    user: await usuarioOLanza(supabase, 'profe-centro/queries/get-aulas-de-la-profe'),
  }
  const userId = userData.user?.id
  if (!userId) return []

  // Las del centro activo: con aula en dos centros, la RLS devuelve las de los dos.
  const { data, error } = await supabase
    .from('profes_aulas')
    .select('aula_id, aula:aulas!inner(id, nombre, deleted_at)')
    .eq('aula.centro_id', centroId)
    .eq('profe_id', userId)
    .is('fecha_fin', null)
    .is('deleted_at', null)
  if (error) throw new LecturaFallida('getAulasDeLaProfe', error)

  const activos = (data ?? []).filter((r) => r.aula && r.aula.deleted_at === null)

  const aulas: AulaDeLaProfe[] = []
  const vistas = new Set<string>()
  for (const r of activos) {
    if (!r.aula || vistas.has(r.aula_id)) continue
    vistas.add(r.aula_id)
    aulas.push({ id: r.aula.id, nombre: r.aula.nombre })
  }
  return aulas
}
