import 'server-only'

import { getProfesCandidatos } from '@/features/profes-aulas/queries/get-profes-candidatos'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'

export interface ProfeParaRecordatorio {
  id: string
  nombre: string
}

/**
 * Profesoras que un admin puede destinar en un recordatorio `profe_individual`:
 * todo el personal con rol `profe` del centro. Reutiliza `getProfesCandidatos`
 * (mismo pool que el gestor de personal de aula). Solo lo usa el form de admin
 * (la matriz D9 no da `profe_individual` a profe).
 */
export async function getProfesParaRecordatorios(
  centroId: string
): Promise<ProfeParaRecordatorio[]> {
  const candidatos = await getProfesCandidatos(centroId)
  // Como las demás listas de la página (niños, aulas): sin leerla, «no se ha podido leer», no «sin profes».
  if (candidatos === null) throw new LecturaFallida('getProfesParaRecordatorios', null)
  return candidatos.map((c) => ({ id: c.id, nombre: c.nombre_completo }))
}
