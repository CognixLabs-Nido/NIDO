'use server'

import { createClient } from '@/lib/supabase/server'
import { getAppUrl } from '@/shared/lib/app-url'

import {
  requestPasswordResetSchema,
  type RequestPasswordResetInput,
} from '../schemas/reset-password'

import { fail, ok, type ActionResult } from './types'
import { escrituraSecundariaFallida } from '@/shared/lib/tras-escritura'

export async function requestPasswordReset(
  input: RequestPasswordResetInput,
  locale: string = 'es'
): Promise<ActionResult<void>> {
  const parsed = requestPasswordResetSchema.safeParse(input)
  // Aunque el email sea inválido devolvemos success para no filtrar info.
  if (!parsed.success) return ok(undefined)

  const supabase = await createClient()
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${getAppUrl()}/${locale}/reset-password`,
  })

  // Política: respuesta uniforme aunque falle (no dice si la cuenta existe). Pero el correo que no sale no se
  // pierde sin rastro (2026-12-17, forma 3 del censo C: antes era un `warn` que no lee nadie).
  // basta-sentry: la persona no recibe el correo y lo vuelve a pedir; quien opera ve en Sentry que GoTrue no lo
  // mandó, y la respuesta no puede decirlo sin cambiar la política de respuesta uniforme.
  if (error) escrituraSecundariaFallida('recuperar contraseña: el correo no salió', error)
  return ok(undefined)
}

// Re-export para evitar warning unused
export { fail }
