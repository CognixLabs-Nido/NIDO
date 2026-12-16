import { beforeEach, describe, expect, it, vi } from 'vitest'

import { esLecturaFallida } from '@/shared/lib/lectura-fallida'

/**
 * Las lecturas de «la profesora ve su centro» (2026-12-16) con la base contestando de cada forma:
 * - la ficha: 42501 es «no es un niño de tus aulas» (la página no existe); cualquier otro error LANZA;
 * - la estructura y las familias: un fallo LANZA, nunca «no hay aulas» ni «no hay familias»; y las filas se
 *   agrupan sin perder el aula sin nadie ni el niño sin tutores.
 * Fixtures ficticios.
 */

const { estado } = vi.hoisted(() => ({
  estado: {
    respuestas: {} as Record<
      string,
      { data: unknown; error: { code: string; message: string } | null }
    >,
    llamadas: [] as string[],
  },
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    rpc: async (fn: string) => {
      estado.llamadas.push(fn)
      return estado.respuestas[fn] ?? { data: [], error: null }
    },
  }),
}))

const { getFichaNinoProfe } = await import('../queries/get-ficha-nino-profe')
const { getEstructuraCentro } = await import('../queries/get-estructura-centro')
const { getFamiliasDeMisAulas } = await import('../queries/get-familias-de-mis-aulas')

const DOMICILIO = {
  direccion_calle: 'Calle Demo',
  direccion_numero: '1',
  direccion_cp: '46000',
  direccion_ciudad: 'Ciudad Demo',
  direccion_provincia: 'Provincia Demo',
  estado_civil_familia: null,
  hermanos_total: 2,
  hermanos_lugar: 1,
}

beforeEach(() => {
  estado.respuestas = {}
  estado.llamadas = []
})

describe('la ficha del niño para su profesora', () => {
  it('42501 es «no existe», y no se pregunta por los tutores', async () => {
    estado.respuestas.ficha_nino_de_mi_aula = {
      data: null,
      error: { code: '42501', message: 'no autorizado' },
    }
    expect(await getFichaNinoProfe('nino-demo')).toBeNull()
    expect(estado.llamadas).toEqual(['ficha_nino_de_mi_aula'])
  })

  it('otro error de la puerta LANZA: un fallo no es «no es tuyo»', async () => {
    estado.respuestas.ficha_nino_de_mi_aula = {
      data: null,
      error: { code: '57014', message: 'timeout' },
    }
    const e = await getFichaNinoProfe('nino-demo').catch((x: unknown) => x)
    expect(esLecturaFallida(e)).toBe(true)
  })

  it('con la puerta pasada, un fallo de los tutores LANZA', async () => {
    estado.respuestas.ficha_nino_de_mi_aula = { data: [DOMICILIO], error: null }
    estado.respuestas.tutores_de_nino_de_mi_aula = {
      data: null,
      error: { code: '57014', message: 'timeout' },
    }
    const e = await getFichaNinoProfe('nino-demo').catch((x: unknown) => x)
    // Premisa: llegó a pedir los tutores.
    expect(estado.llamadas).toEqual(['ficha_nino_de_mi_aula', 'tutores_de_nino_de_mi_aula'])
    expect(esLecturaFallida(e)).toBe(true)
  })

  it('lo devuelve todo cuando las dos contestan', async () => {
    const tutor = {
      nombre: 'Tutora Demo',
      tipo_vinculo: 'tutor_legal_principal',
      telefono: '600000000',
    }
    estado.respuestas.ficha_nino_de_mi_aula = { data: [DOMICILIO], error: null }
    estado.respuestas.tutores_de_nino_de_mi_aula = { data: [tutor], error: null }
    expect(await getFichaNinoProfe('nino-demo')).toEqual({
      domicilio: DOMICILIO,
      vinculos: [tutor],
    })
  })
})

describe('la estructura del centro', () => {
  it('un fallo LANZA', async () => {
    estado.respuestas.estructura_del_centro = { data: null, error: { code: '42501', message: 'x' } }
    const e = await getEstructuraCentro('centro-demo').catch((x: unknown) => x)
    expect(esLecturaFallida(e)).toBe(true)
  })

  it('agrupa por aula y conserva el aula sin nadie', async () => {
    estado.respuestas.estructura_del_centro = {
      data: [
        {
          aula_id: 'a1',
          aula_nombre: 'Aula 1',
          persona_nombre: 'Profe Demo 1',
          tipo_personal_aula: 'coordinadora',
        },
        {
          aula_id: 'a1',
          aula_nombre: 'Aula 1',
          persona_nombre: 'Profe Demo 2',
          tipo_personal_aula: 'apoyo',
        },
        { aula_id: 'a2', aula_nombre: 'Aula 2', persona_nombre: null, tipo_personal_aula: null },
      ],
      error: null,
    }
    expect(await getEstructuraCentro('centro-demo')).toEqual([
      {
        id: 'a1',
        nombre: 'Aula 1',
        personas: [
          { nombre: 'Profe Demo 1', tipo: 'coordinadora' },
          { nombre: 'Profe Demo 2', tipo: 'apoyo' },
        ],
      },
      { id: 'a2', nombre: 'Aula 2', personas: [] },
    ])
  })
})

describe('las familias de mis aulas', () => {
  it('un fallo LANZA', async () => {
    estado.respuestas.familias_de_mis_aulas = { data: null, error: { code: '57014', message: 'x' } }
    const e = await getFamiliasDeMisAulas('centro-demo').catch((x: unknown) => x)
    expect(esLecturaFallida(e)).toBe(true)
  })

  it('agrupa por aula y niño, y conserva el niño sin tutores', async () => {
    const fila = (nino: string, tutor: string | null, telefono: string | null) => ({
      aula_id: 'a1',
      aula_nombre: 'Aula 1',
      nino_id: nino,
      nino_nombre: `Niño ${nino}`,
      nino_apellidos: 'Demo',
      tutor_nombre: tutor,
      parentesco: tutor ? 'madre' : null,
      telefono,
    })
    estado.respuestas.familias_de_mis_aulas = {
      data: [
        fila('n1', 'Tutora Demo 1', '600000001'),
        fila('n1', 'Tutor Demo 2', null),
        fila('n2', null, null),
      ],
      error: null,
    }
    const aulas = await getFamiliasDeMisAulas('centro-demo')
    expect(aulas).toHaveLength(1)
    expect(aulas[0].ninos.map((n) => [n.id, n.tutores.map((t) => [t.nombre, t.telefono])])).toEqual(
      [
        [
          'n1',
          [
            ['Tutora Demo 1', '600000001'],
            ['Tutor Demo 2', null],
          ],
        ],
        ['n2', []],
      ]
    )
  })
})
