// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { CONSENT_VERSIONS } from '@/shared/lib/consent-versions'

/**
 * Medido el 2026-12-03 (decisión de Jose, «lo apuntas con el dato»): la versión de términos y la de privacidad
 * no han cambiado nunca —`v1.0` desde #88, y en producción solo hay filas `v1.0`—, así que
 * `necesitaReconsentimiento` no había mordido aunque no lo llamaba nadie. Desde ese mismo día lo llama la puerta del
 * acuse al entrar (`acusesQueFaltan`, el proxy y `/aceptar-terminos`): el día que una suba, TODAS las cuentas, el
 * superusuario incluido, tendrán que aceptarla antes de seguir. Este rojo es ese día: subirla es una decisión, no un
 * cambio de texto, y quien la toma cambia aquí el número sabiendo lo que pasará al entrar.
 */
describe('la versión de los consentimientos de la cuenta', () => {
  it.each(['terminos', 'privacidad'] as const)(
    '%s sigue en v1.0 (subirla pide el re-consentimiento a todas las cuentas al entrar)',
    (tipo) => {
      expect(CONSENT_VERSIONS[tipo]).toBe('v1.0')
    }
  )
})
