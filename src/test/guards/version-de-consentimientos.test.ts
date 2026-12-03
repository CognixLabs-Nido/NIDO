// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { CONSENT_VERSIONS } from '@/shared/lib/consent-versions'

/**
 * Medido el 2026-12-03 (decisión de Jose, «lo apuntas con el dato»): la versión de términos y la de privacidad
 * no han cambiado nunca —`v1.0` desde #88, y en producción solo hay filas `v1.0`—, así que
 * `necesitaReconsentimiento`, que no llama nadie, no ha mordido. Morderá el día que una suba: las familias con
 * `v1.0` seguirán operando y nadie les pedirá aceptar la nueva. Este rojo es ese día. Antes de cambiar el
 * número aquí, el re-consentimiento tiene que estar cableado (trabajo propio, a ordenar con Jose).
 */
describe('la versión de los consentimientos de la cuenta', () => {
  it.each(['terminos', 'privacidad'] as const)(
    '%s sigue en v1.0 (subirla exige antes pedir el re-consentimiento)',
    (tipo) => {
      expect(CONSENT_VERSIONS[tipo]).toBe('v1.0')
    }
  )
})
