import 'server-only'

import { createClient } from '@/lib/supabase/server'

import { PREF_VISTA_AGENDA, VISTA_AGENDA_DEFAULT, type VistaAgenda } from '../types'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

/** Preferencia de vista persistida del usuario (AG-07); `dia` por defecto. */
export async function getPreferenciaVistaAgenda(): Promise<VistaAgenda> {
  const supabase = await createClient()
  const userData = { user: await usuarioOLanza(supabase, 'agenda/queries/get-preferencia-vista') }
  if (!userData.user) return VISTA_AGENDA_DEFAULT

  const { data, error } = await supabase
    .from('preferencias_usuario')
    .select('valor')
    .eq('clave', PREF_VISTA_AGENDA)
    .maybeSingle()
  if (error) throw new LecturaFallida('getPreferenciaVistaAgenda', error)

  if (data?.valor === 'dia' || data?.valor === 'semana' || data?.valor === 'mes') {
    return data.valor
  }
  return VISTA_AGENDA_DEFAULT
}
