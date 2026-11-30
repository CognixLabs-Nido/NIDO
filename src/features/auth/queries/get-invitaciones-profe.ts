import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { TipoPersonalAula } from '@/features/profes-aulas/types'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'

import { leerCuentasAMedias } from '../lib/cuenta-a-medias'

export interface InvitacionProfePendiente {
  id: string
  email: string
  nombre_completo: string | null
  tipo_personal_aula: TipoPersonalAula | null
  aula_id: string | null
  aula_nombre: string | null
  expires_at: string
  /** Calculada en el server (la fila ya caducó) para no llamar a Date.now() en render. */
  caducada: boolean
  created_at: string
  /**
   * El alta que empezó con esta invitación y no terminó (`cuentas_a_medias`), o null. Con
   * `aceptacionGuardada`, Dirección puede terminarla; sin ella, solo borrarla para que acepte de cero.
   */
  a_medias: { usuario_id: string; aceptacion_guardada: boolean } | null
}

export interface InvitacionesProfePendientes {
  invitaciones: InvitacionProfePendiente[]
  /**
   * La lectura de las altas a medias falló: la lista sale, pero sin poder decir si alguna se quedó a
   * medias. La pantalla lo dice; nunca la enseña como limpia.
   */
  aMediasSinComprobar: boolean
}

interface InvitacionRow {
  id: string
  email: string
  nombre_completo: string | null
  tipo_personal_aula: TipoPersonalAula | null
  aula_id: string | null
  expires_at: string
  created_at: string
  aula: { nombre: string } | null
}

/**
 * Invitaciones de profe PENDIENTES del centro (ni aceptadas ni revocadas). La
 * RLS `invitaciones_admin_select` (es_admin(centro_id)) restringe la lectura al admin
 * del centro. Incluye el nombre del aula (embed) para la lista de gestión. Las
 * caducadas se incluyen (la UI marca la fecha; el admin puede reenviarlas). Cada una lleva, si la hay, la
 * cuenta que empezó el alta y no la terminó.
 */
export async function getInvitacionesProfePendientes(
  centroId: string
): Promise<InvitacionesProfePendientes> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('invitaciones')
    .select(
      'id, email, nombre_completo, tipo_personal_aula, aula_id, expires_at, created_at, aula:aulas(nombre)'
    )
    .eq('centro_id', centroId)
    .eq('rol_objetivo', 'profe')
    .is('accepted_at', null)
    .is('rejected_at', null)
    .order('created_at', { ascending: false })
  if (error) throw new LecturaFallida('getInvitacionesProfePendientes', error)
  const aMedias = await leerCuentasAMedias(supabase, centroId)

  const ahora = Date.now()
  const rows = (data ?? []) as unknown as InvitacionRow[]
  const invitaciones = rows.map((r) => {
    const cuenta = aMedias?.get(r.id)
    return {
      id: r.id,
      email: r.email,
      nombre_completo: r.nombre_completo,
      tipo_personal_aula: r.tipo_personal_aula,
      aula_id: r.aula_id,
      aula_nombre: r.aula?.nombre ?? null,
      expires_at: r.expires_at,
      caducada: new Date(r.expires_at).getTime() < ahora,
      created_at: r.created_at,
      a_medias: cuenta
        ? { usuario_id: cuenta.usuarioId, aceptacion_guardada: cuenta.aceptacionGuardada }
        : null,
    }
  })
  return { invitaciones, aMediasSinComprobar: aMedias === null }
}
