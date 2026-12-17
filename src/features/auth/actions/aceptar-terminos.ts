'use server'

import { z } from 'zod'

import { getRequestContext } from '@/features/autorizaciones/lib/request-context'
import { createClient } from '@/lib/supabase/server'
import { CONSENT_VERSIONS } from '@/shared/lib/consent-versions'
import { falloDeLectura } from '@/shared/lib/frontera-lectura'
import { logger } from '@/shared/lib/logger'

import { acusesQueFaltan } from '../lib/acuse-de-la-cuenta'
import { fail, ok, type ActionResult } from './types'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

const aceptarTerminosSchema = z.object({ terminos: z.boolean(), privacidad: z.boolean() })

/**
 * La puerta del acuse al entrar (decisión de Jose del 2026-12-03, opción B): la PROPIA cuenta, con su sesión,
 * registra los acuses que le faltan en su versión vigente (`registrar_consentimiento` con `auth.uid()`; la base deja
 * términos y privacidad sin niño, `privado.puede_consentir`). Solo los que le faltan, y solo si los ha marcado: lo
 * que falta lo dice la base, no el formulario. Nadie registra un acuse en nombre de otro.
 */
export async function aceptarTerminos(
  input: z.infer<typeof aceptarTerminosSchema>
): Promise<ActionResult<{ registrados: number }>> {
  try {
    const parsed = aceptarTerminosSchema.safeParse(input)
    if (!parsed.success) return fail('auth.validation.invalid')

    const supabase = await createClient()
    const user = await usuarioOLanza(supabase, 'auth/actions/aceptar-terminos')
    if (!user) return fail('auth.invitation.errors.unauthenticated')

    const faltan = await acusesQueFaltan(supabase, user.id)
    if (faltan.includes('terminos') && !parsed.data.terminos)
      return fail('auth.validation.terms_required')
    if (faltan.includes('privacidad') && !parsed.data.privacidad)
      return fail('auth.validation.privacy_required')

    const { ip, userAgent } = await getRequestContext()
    let registrados = 0
    for (const tipo of faltan) {
      const { error } = await supabase.rpc('registrar_consentimiento', {
        p_usuario_id: user.id,
        p_tipo: tipo,
        p_version: CONSENT_VERSIONS[tipo],
        p_ip: ip ?? undefined,
        p_user_agent: userAgent ?? undefined,
      })
      if (error) {
        logger.error('aceptarTerminos: registrar_consentimiento', { tipo, code: error.code })
        // Si uno ya entró, se dice: al volver, la página solo pide el que falta.
        return fail(
          registrados > 0
            ? 'auth.aceptar_terminos.errors.a_medias'
            : 'auth.aceptar_terminos.errors.no_registrado'
        )
      }
      registrados++
    }
    return ok({ registrados })
  } catch (e) {
    return falloDeLectura(e)
  }
}
