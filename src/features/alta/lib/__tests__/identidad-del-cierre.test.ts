import { describe, expect, it } from 'vitest'

import { actualizarNinoTutorSchema } from '@/features/ninos/schemas/nino'

/**
 * Decisión del 2026-12-21: «Siguiente» del paso del niño no avanza sin lo que el cierre exige, y lo que
 * lo para es el esquema del formulario (`PasoMenor` extiende `actualizarNinoTutorObject` con las mismas
 * reglas). Esto comprueba que ese esquema cubre la identidad que exige el gate (`comprobarAlta`, bloque
 * `identidad`) y la base (`datos_nino_por_completar`): si el gate gana un campo y el esquema no, el paso
 * dejaría avanzar y solo el último lo diría, que es el fallo que midió Jose.
 */
const VALIDO = {
  nino_id: '22222222-2222-4222-8222-222222222222',
  nombre: 'Niño Demo 1',
  primer_apellido: 'Demo',
  segundo_apellido: null,
  fecha_nacimiento: '2024-03-15',
  sexo: null,
  nacionalidad: 'española',
  idioma_principal: 'es',
  lugar_nacimiento: 'Valencia',
  dni: '',
  sip: '12345678',
  hermanos_total: 1,
  hermanos_lugar: 1,
  observaciones_familia: null,
  como_nos_conocio: null,
  como_nos_conocio_otro: null,
}

/** Lo que el gate exige del niño, en `gate-alta.ts` (`apellidos` es la generada del primer apellido). */
const DEL_GATE = [
  'primer_apellido',
  'fecha_nacimiento',
  'lugar_nacimiento',
  'nacionalidad',
  'hermanos_total',
  'sip',
] as const

describe('la identidad del niño que exige el cierre la para el formulario', () => {
  it('premisa: lo completo pasa', () => {
    expect(actualizarNinoTutorSchema.safeParse(VALIDO).success).toBe(true)
  })

  it.each(DEL_GATE)('sin %s, no pasa, y el error es de ese campo', (campo) => {
    for (const vacio of ['', undefined]) {
      const r = actualizarNinoTutorSchema.safeParse({ ...VALIDO, [campo]: vacio })
      expect(r.success, `${campo}=${String(vacio)}`).toBe(false)
      expect(r.error?.issues.map((i) => i.path[0])).toContain(campo)
    }
  })
})
