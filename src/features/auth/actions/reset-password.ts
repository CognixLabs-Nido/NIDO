'use server'

import { createClient } from '@/lib/supabase/server'

import { resetPasswordSchema, type ResetPasswordInput } from '../schemas/reset-password'

import { fail, ok, type ActionResult } from './types'
import { escrituraSecundariaFallida } from '@/shared/lib/tras-escritura'

export async function resetPassword(input: ResetPasswordInput): Promise<ActionResult<void>> {
  const parsed = resetPasswordSchema.safeParse(input)
  if (!parsed.success) {
    const firstError = parsed.error.issues[0]?.message ?? 'auth.validation.invalid'
    return fail(firstError)
  }

  const supabase = await createClient()
  // El usuario debe llegar aquí con una sesión temporal establecida por el cliente
  // (vía exchangeCodeForSession con el token del email).
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password })
  if (error) return fail('auth.reset.errors.update_failed')

  // La contraseña ya cambió; cerrar la sesión temporal del enlace es lo de después (2026-12-17, forma 3 del censo
  // C: antes se esperaba y se tiraba, y si fallaba nadie lo sabía).
  const { error: errSalida } = await supabase.auth.signOut()
  // basta-sentry: la sesión que queda es la de esta misma persona, en el dispositivo donde acaba de poner su
  // contraseña; la contraseña ya está cambiada y decir «no se guardó» sería falso.
  if (errSalida)
    escrituraSecundariaFallida('restablecer contraseña: cerrar la sesión del enlace', errSalida)
  return ok(undefined)
}
