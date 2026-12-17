import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'

import type { Database } from '@/types/db'

import type { IdiomaCorreo } from '../schemas/invitation'

import { llamarGoTrue } from './llamar-gotrue'
import {
  escrituraSecundariaFallida,
  lecturaFallidaTrasEscritura,
} from '@/shared/lib/tras-escritura'

/**
 * Idioma del correo de invitación (y de la página a la que lleva su enlace). La plantilla lo lee
 * de los metadatos de la cuenta (`.Data.idioma_preferido`, ver `supabase/templates/invite.html`).
 *
 *   - Sin cuenta previa → el elegido por la Dirección, o castellano. `inviteUserByEmail` crea la
 *     cuenta provisional con esos metadatos y `handle_new_user` copia el idioma a `usuarios`.
 *   - Cuenta provisional de una invitación anterior (sin confirmar) → GoTrue REENVÍA el correo con
 *     los metadatos de ENTONCES: no aplica los que le pasa la nueva invitación. Si la Dirección
 *     eligió idioma, se actualiza aquí la cuenta (metadatos + `usuarios`) ANTES de reenviar; si no
 *     eligió (reenvío desde la lista de pendientes), se conserva el que ya tenía.
 *   - Cuenta confirmada (real) → no se toca: GoTrue rechazará la invitación (`email_exists`).
 *
 * Nunca falla la invitación: si algo de esto falla, se registra y el correo sale igualmente (en
 * el peor caso, en el idioma anterior de la cuenta provisional).
 */
export async function prepararIdiomaInvitacion(
  service: SupabaseClient<Database>,
  email: string,
  elegido: IdiomaCorreo | undefined
): Promise<IdiomaCorreo> {
  const { data: cuenta, error: buscarErr } = await service
    .rpc('buscar_auth_user_por_email', { p_email: email })
    .maybeSingle()
  // basta-sentry: cosmético; la invitación sale igual, como mucho en el idioma de la invitación anterior, y
  // al aceptar se guarda el que elige la persona.
  if (buscarErr) lecturaFallidaTrasEscritura('idioma de la invitación: buscar la cuenta', buscarErr)
  if (!cuenta) return elegido ?? 'es'

  const { data: usuario, error: errorLectura } = await service
    .from('usuarios')
    .select('idioma_preferido')
    .eq('id', cuenta.id)
    .maybeSingle()
  // La invitación ya está escrita y este paso «nunca falla la invitación» (censo C, 2026-11-25): sin el
  // idioma leído se sigue como antes (castellano como actual), y el fallo va a Sentry.
  // basta-sentry: cosmético; el correo sale igual y, como mucho, la página del enlace se abre en castellano.
  if (errorLectura) lecturaFallidaTrasEscritura('idioma de la invitación: la cuenta', errorLectura)
  const actual = (usuario?.idioma_preferido ?? 'es') as IdiomaCorreo
  if (!elegido || elegido === actual) return elegido ?? actual

  const { data: auth, error: errCuenta } = await llamarGoTrue('getUserById', () =>
    service.auth.admin.getUserById(cuenta.id)
  )
  // 2026-12-17 (forma 3 del censo C): una cuenta que no se pudo leer ya no deja el idioma sin cambiar en silencio.
  // basta-sentry: cosmético; el correo de invitación sale en el idioma anterior de la cuenta y al aceptar se guarda
  // el elegido.
  if (errCuenta)
    lecturaFallidaTrasEscritura('idioma de la invitación: la cuenta de Auth', errCuenta)
  // Cuenta real (confirmada) o no legible: no se cambia su idioma.
  if (!auth?.user || auth.user.email_confirmed_at) return elegido

  const { error: metaErr } = await llamarGoTrue('updateUserById', () =>
    service.auth.admin.updateUserById(cuenta.id, { user_metadata: { idioma_preferido: elegido } })
  )
  // basta-sentry: cosmético; el correo de invitación sale en el idioma anterior de la cuenta provisional y al
  // aceptar se guarda el elegido.
  if (metaErr) escrituraSecundariaFallida('prepararIdiomaInvitacion: metadatos', metaErr)
  const { error: usuarioErr } = await service
    .from('usuarios')
    .update({ idioma_preferido: elegido })
    .eq('id', cuenta.id)
  // basta-sentry: cosmético y se autocorrige; al aceptar la invitación se escribe en usuarios el idioma que
  // elige la persona.
  if (usuarioErr) escrituraSecundariaFallida('prepararIdiomaInvitacion: usuarios', usuarioErr)
  return elegido
}
