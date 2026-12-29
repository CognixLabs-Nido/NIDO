import { describe, expect, it } from 'vitest'

import {
  rolDeComunicaciones,
  rolDeDireccion,
  rolDeFamilia,
  rolDeLaProfesora,
  rolDelPersonal,
  rolDeTitular,
} from '../puertas-de-area'
import { type PerfilElegido, rolActivo } from '../perfil-activo'
import { centrosDelSuperusuario, centrosDelUsuario } from '../resolver'

/**
 * Las puertas de cada área (decisión del 2026-12-21), rol por rol. Cada contexto sale de las funciones con las que la
 * app lo construye (`centrosDelUsuario` desde las filas de `roles_usuario`, `centrosDelSuperusuario` para el
 * superusuario), no escrito a mano: así la directora es la que produce la fila `directora`, con `rol: 'admin'` y sin
 * `esResponsable`, y no un estado que la app no da nunca.
 */

const CENTRO = '00000000-0000-4000-8000-000000000001'

/** El contexto que da la app desde las filas de `roles_usuario` de un centro, con el perfil elegido (o ninguno). */
function desdeFilas(filas: string[], elegido: PerfilElegido | null = null, esSuperusuario = false) {
  const [c] = centrosDelUsuario(filas.map((rol) => ({ centro_id: CENTRO, rol })))
  return {
    rol: c!.rol,
    roles: c!.roles,
    rolActivo: rolActivo(c!.roles, elegido),
    esResponsable: c!.esResponsable,
    esSuperusuario,
  }
}
const desdeFila = (rol: string) => desdeFilas([rol])

const QUIEN = {
  titular: desdeFila('admin'),
  directora: desdeFila('directora'),
  superusuario: (() => {
    const [c] = centrosDelSuperusuario([], [CENTRO])
    return {
      rol: c!.rol,
      roles: c!.roles,
      rolActivo: rolActivo(c!.roles, null),
      esResponsable: c!.esResponsable,
      esSuperusuario: true,
    }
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
    expect(QUIEN.titular).toMatchObject({
      rol: 'admin',
      esResponsable: true,
      esSuperusuario: false,
    })
    expect(QUIEN.directora).toMatchObject({
      rol: 'admin',
      esResponsable: false,
      esSuperusuario: false,
    })
    expect(QUIEN.superusuario).toMatchObject({
      rol: 'admin',
      esResponsable: true,
      esSuperusuario: true,
    })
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

  describe('con dos perfiles en el mismo centro (decisiones del 2026-12-28)', () => {
    it('premisa: la profesora-madre tiene profe y tutor_legal, y su rol más alto es profe', () => {
      const c = desdeFilas(['profe', 'tutor_legal'])
      expect(c.roles).toEqual(['profe', 'tutor_legal'])
      expect(c.rol).toBe('profe')
    })

    it('la profesora-madre entra en /family como tutor legal, elija el perfil que elija', () => {
      for (const elegido of [null, 'familia', 'profesora'] as const)
        expect(rolDeFamilia(desdeFilas(['profe', 'tutor_legal'], elegido))).toBe('tutor_legal')
      expect(rolDeFamilia(desdeFilas(['profe', 'autorizado'], 'familia'))).toBe('autorizado')
    })

    it('las comunicaciones la tratan con el perfil que lleva puesto; sin elegir, profe, como hasta ahora', () => {
      expect(rolDeComunicaciones(desdeFilas(['profe', 'tutor_legal'], 'familia'))).toBe(
        'tutor_legal'
      )
      expect(rolDeComunicaciones(desdeFilas(['profe', 'tutor_legal'], 'profesora'))).toBe('profe')
      expect(rolDeComunicaciones(desdeFilas(['profe', 'tutor_legal'], null))).toBe('profe')
    })

    it('Dirección con un vínculo de familia en su centro no entra en /family: directora, admin y superusuario', () => {
      const directora = desdeFilas(['directora', 'tutor_legal'], 'familia')
      const titular = desdeFilas(['admin', 'tutor_legal'], 'familia')
      // La premisa: las dos tienen tutor_legal entre sus roles; si no, el null no mediría nada.
      expect(directora.roles).toContain('tutor_legal')
      expect(titular.roles).toContain('tutor_legal')
      const [s] = centrosDelSuperusuario(
        [{ centroId: CENTRO, rol: 'tutor_legal', roles: ['tutor_legal'], esResponsable: false }],
        [CENTRO]
      )
      const superusuario = {
        rol: s!.rol,
        roles: s!.roles,
        rolActivo: rolActivo(s!.roles, 'familia'),
        esResponsable: s!.esResponsable,
        esSuperusuario: true,
      }
      expect(superusuario.roles).toContain('tutor_legal')
      expect(rolDeFamilia(directora)).toBeNull()
      expect(rolDeFamilia(titular)).toBeNull()
      expect(rolDeFamilia(superusuario)).toBeNull()
      // Y su perfil sigue siendo Dirección también en las comunicaciones.
      expect(rolDeComunicaciones(directora)).toBe('admin')
    })
  })

  it('son las siete del módulo, y cada una tiene su fila', async () => {
    const modulo = await import('../puertas-de-area')
    expect(Object.keys(modulo).sort()).toEqual(Object.keys(ESPERADO).sort())
  })
})
