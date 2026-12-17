import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

interface CurrentUser {
  id: string
  email: string
  nombreCompleto: string | null
}

/**
 * Devuelve datos básicos del usuario autenticado incluyendo el nombre_completo
 * de la tabla `usuarios`. Pensado para el header / sidebar.
 */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const supabase = await createClient()
  const userData = { user: await usuarioOLanza(supabase, 'auth/queries/get-current-user') }
  if (!userData.user) return null

  const { data, error } = await supabase
    .from('usuarios')
    .select('nombre_completo')
    .eq('id', userData.user.id)
    .maybeSingle()
  if (error) throw new LecturaFallida('getCurrentUser', error)

  return {
    id: userData.user.id,
    email: userData.user.email ?? '',
    nombreCompleto: data?.nombre_completo ?? null,
  }
}
