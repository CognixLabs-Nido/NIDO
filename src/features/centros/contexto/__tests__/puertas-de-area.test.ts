import { describe, expect, it } from 'vitest'

import {
  rolDeComunicaciones,
  rolDeDireccion,
  rolDeFamilia,
  rolDelAreaFamilia,
  rolDeLaProfesora,
  rolDelPersonal,
  rolDeTitular,
} from '../puertas-de-area'
import { centrosDelSuperusuario, centrosDelUsuario } from '../resolver'

/**
 * Las puertas de cada área (decisión del 2026-12-21), rol por rol. Cada contexto sale de las funciones con las que la
 * app lo construye (`centrosDelUsuario` desde las filas de `roles_usuario`, `centrosDelSuperusuario` para el
 * superusuario), no escrito a mano: así la directora es la que produce la fila `directora`, con `rol: 'admin'` y sin
 * `esResponsable`, y no un estado que la app no da nunca.
 */

const CENTRO = '00000000-0000-4000-8000-000000000001'

function desdeFila(rol: string, esSuperusuario = false) {
  const [c] = centrosDelUsuario([{ centro_id: CENTRO, rol }])
  return { rol: c!.rol, esResponsable: c!.esResponsable, esSuperusuario }
}

const QUIEN = {
  titular: desdeFila('admin'),
  directora: desdeFila('directora'),
  superusuario: (() => {
    const [c] = centrosDelSuperusuario([], [CENTRO])
    return { rol: c!.rol, esResponsable: c!.esResponsable, esSuperusuario: true }
  })(),
  profe: desdeFila('profe'),
  tutor_legal: desdeFila('tutor_legal'),
  autorizado: desdeFila('autorizado'),
  sinContexto: null,
} as const

type Quien = keyof typeof QUIEN

const ESPERADO: Record<
  string,
  [(c: (typeof QUIEN)[Quien]) => string | null, Record<Quien, string | null>]
> = {
  rolDeDireccion: [
    rolDeDireccion,
    {
      titular: 'admin',
      directora: 'admin',
      superusuario: 'admin',
      profe: null,
      tutor_legal: null,
      autorizado: null,
      sinContexto: null,
    },
  ],
  rolDeTitular: [
    rolDeTitular,
    {
      titular: 'admin',
      directora: null,
      superusuario: null,
      profe: null,
      tutor_legal: null,
      autorizado: null,
      sinContexto: null,
    },
  ],
  rolDelPersonal: [
    rolDelPersonal,
    {
      titular: 'admin',
      directora: 'admin',
      superusuario: 'admin',
      profe: 'profe',
      tutor_legal: null,
      autorizado: null,
      sinContexto: null,
    },
  ],
  rolDeLaProfesora: [
    rolDeLaProfesora,
    {
      titular: null,
      directora: null,
      superusuario: null,
      profe: 'profe',
      tutor_legal: null,
      autorizado: null,
      sinContexto: null,
    },
  ],
  rolDeFamilia: [
    rolDeFamilia,
    {
      titular: null,
      directora: null,
      superusuario: null,
      profe: null,
      tutor_legal: 'tutor_legal',
      autorizado: 'autorizado',
      sinContexto: null,
    },
  ],
  rolDelAreaFamilia: [
    rolDelAreaFamilia,
    {
      titular: 'admin',
      directora: 'admin',
      superusuario: 'admin',
      profe: null,
      tutor_legal: 'tutor_legal',
      autorizado: 'autorizado',
      sinContexto: null,
    },
  ],
  rolDeComunicaciones: [
    rolDeComunicaciones,
    {
      titular: 'admin',
      directora: 'admin',
      superusuario: 'admin',
      profe: 'profe',
      tutor_legal: 'tutor_legal',
      autorizado: 'autorizado',
      sinContexto: null,
    },
  ],
}

describe('las puertas de cada área, rol por rol', () => {
  it('premisa: los contextos son los que da la app (la directora es Dirección sin ser responsable; el superusuario, responsable)', () => {
    expect(QUIEN.titular).toEqual({ rol: 'admin', esResponsable: true, esSuperusuario: false })
    expect(QUIEN.directora).toEqual({ rol: 'admin', esResponsable: false, esSuperusuario: false })
    expect(QUIEN.superusuario).toEqual({ rol: 'admin', esResponsable: true, esSuperusuario: true })
    expect(QUIEN.profe.rol).toBe('profe')
    expect(QUIEN.tutor_legal.rol).toBe('tutor_legal')
    expect(QUIEN.autorizado.rol).toBe('autorizado')
  })

  for (const [nombre, [fn, esperado]] of Object.entries(ESPERADO))
    it(`${nombre}: quién entra y con qué rol`, () => {
      const obtenido = Object.fromEntries(
        (Object.keys(QUIEN) as Quien[]).map((q) => [q, fn(QUIEN[q])])
      )
      expect(obtenido).toEqual(esperado)
    })

  it('son las siete del módulo, y cada una tiene su fila', async () => {
    const modulo = await import('../puertas-de-area')
    expect(Object.keys(modulo).sort()).toEqual(Object.keys(ESPERADO).sort())
  })
})
