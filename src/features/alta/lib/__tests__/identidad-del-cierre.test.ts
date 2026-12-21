import { describe, expect, it } from 'vitest'

import {
  actualizarNinoTutorSchema,
  CAMPOS_FAMILIA_NINO,
  CAMPOS_IDENTIDAD_NINO,
  familiaNinoSchema,
  identidadNinoObject,
} from '@/features/ninos/schemas/nino'

/**
 * Decisión del 2026-12-21: «Siguiente» de cada pantalla del niño no avanza sin lo que el cierre exige, y
 * lo que lo para es el esquema de su formulario. Desde el mismo día (el orden de las pantallas) son dos:
 * «Datos del menor» (`PasoMenor`, con `identidadNinoObject`) y «Familia» (`PasoFamilia`, con
 * `familiaNinoObject` y sus reglas). Esto comprueba que entre las dos cubren la identidad que exige el gate
 * (`comprobarAlta`, bloque `identidad`) y la base (`datos_nino_por_completar`), y que cada campo lo para el
 * esquema de SU pantalla: si el gate gana un campo y ninguna pantalla lo pide, se dejaría avanzar y solo el
 * último paso lo diría, que es el fallo que midió Jose.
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

/** El esquema de la pantalla de cada campo. */
function esquemaDe(campo: string) {
  if ((CAMPOS_IDENTIDAD_NINO as readonly string[]).includes(campo)) return identidadNinoObject
  if ((CAMPOS_FAMILIA_NINO as readonly string[]).includes(campo)) return familiaNinoSchema
  return null
}

describe('la identidad del niño que exige el cierre la para la pantalla donde se rellena', () => {
  it('premisa: lo completo pasa en las dos pantallas', () => {
    expect(identidadNinoObject.safeParse(VALIDO).success).toBe(true)
    expect(familiaNinoSchema.safeParse(VALIDO).success).toBe(true)
  })

  it.each(DEL_GATE)('%s se rellena en alguna pantalla, y sin él esa pantalla no pasa', (campo) => {
    const esquema = esquemaDe(campo)
    expect(esquema, campo).not.toBeNull()
    for (const vacio of ['', undefined]) {
      const r = esquema!.safeParse({ ...VALIDO, [campo]: vacio })
      expect(r.success, `${campo}=${String(vacio)}`).toBe(false)
      expect(r.error?.issues.map((i) => i.path[0])).toContain(campo)
    }
  })
})

describe('la entrada completa, de una vez (la acción la sigue aceptando)', () => {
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
