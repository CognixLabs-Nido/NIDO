import { describe, expect, it } from 'vitest'

import {
  accionesDeDireccion,
  agendaDelAulaLeeVinculos,
  anunciaAlCentro,
  calendarioDeFamilia,
  calendarioDelPersonal,
  centrosDeDireccion,
  esSuperusuarioDelEstado,
  exportsDeLaFicha,
  listasParaCrear,
  pantallaDeMensajes,
} from '../lo-que-ve-cada-rol'
import type { EstadoCentro } from '../get-contexto-centro'
import type { CentroDelUsuario, Rol } from '../resolver'

/**
 * Qué lee y qué pinta cada pantalla según quién mira (decisión del 2026-12-21), rol por rol. Cada caso es lo que la
 * página hacía antes con la condición escrita a mano: el cambio no mueve a nadie de sitio.
 */

const ROLES: Rol[] = ['admin', 'profe', 'tutor_legal', 'autorizado']
const porRol = <T>(fn: (r: Rol) => T) => Object.fromEntries(ROLES.map((r) => [r, fn(r)]))

describe('lo que lee y pinta cada pantalla, rol por rol', () => {
  it('Citas y Recordatorios: niños y aulas, el personal; profes, Dirección', () => {
    expect(porRol(listasParaCrear)).toEqual({
      admin: { ninos: true, aulas: true, profes: true },
      profe: { ninos: true, aulas: true, profes: false },
      tutor_legal: { ninos: false, aulas: false, profes: false },
      autorizado: { ninos: false, aulas: false, profes: false },
    })
  })

  it('Mensajes: Dirección lee sus tutores y la supervisión; los demás, sus niños y su hilo con Dirección', () => {
    const familia = {
      esDireccion: false,
      esFamilia: true,
      publicaAnuncios: false,
      avisoPush: true,
      lee: { ninos: true, adminFamilia: true, tutoresDeDireccion: false, supervision: false },
    }
    expect(porRol(pantallaDeMensajes)).toEqual({
      admin: {
        esDireccion: true,
        esFamilia: false,
        publicaAnuncios: true,
        avisoPush: false,
        lee: { ninos: false, adminFamilia: false, tutoresDeDireccion: true, supervision: true },
      },
      profe: {
        esDireccion: false,
        esFamilia: false,
        publicaAnuncios: true,
        avisoPush: true,
        lee: { ninos: true, adminFamilia: true, tutoresDeDireccion: false, supervision: false },
      },
      tutor_legal: familia,
      autorizado: familia,
    })
  })

  it('el anuncio nuevo: Dirección elige ámbito; la profe, no', () => {
    expect([anunciaAlCentro('admin'), anunciaAlCentro('profe')]).toEqual([true, false])
  })

  it('el calendario del personal: Dirección, tres ámbitos y todos los niños; la profe, solo de aula', () => {
    expect(calendarioDelPersonal('admin')).toEqual({
      esDireccion: true,
      leeNinos: true,
      ambitos: ['centro', 'aula', 'nino'],
    })
    expect(calendarioDelPersonal('profe')).toEqual({
      esDireccion: false,
      leeNinos: false,
      ambitos: ['aula'],
    })
  })

  it('el calendario de la familia: Dirección como Dirección, la familia como familia', () => {
    expect([
      calendarioDeFamilia('admin'),
      calendarioDeFamilia('tutor_legal'),
      calendarioDeFamilia('autorizado'),
    ]).toEqual([
      { esAdmin: true, esFamilia: false },
      { esAdmin: false, esFamilia: true },
      { esAdmin: false, esFamilia: true },
    ])
  })

  it('la agenda del aula: los vínculos, solo Dirección', () => {
    expect([agendaDelAulaLeeVinculos('admin'), agendaDelAulaLeeVinculos('profe')]).toEqual([
      true,
      false,
    ])
  })

  it('los centros donde es Dirección: los de rol admin (también la directora); el superusuario, ninguno', () => {
    const c = (centroId: string, rol: Rol): CentroDelUsuario => ({
      centroId,
      rol,
      roles: [rol],
      esResponsable: false,
    })
    const centros = [c('a', 'admin'), c('b', 'profe'), c('c', 'tutor_legal')]
    expect(centrosDeDireccion(centros, false).map((x) => x.centroId)).toEqual(['a'])
    expect(centrosDeDireccion(centros, true)).toEqual([])
  })

  it('el superusuario se lee del estado activo y del de elegir centro; sin sesión o sin centro, no', () => {
    const activo = (esSuperusuario: boolean) =>
      ({ tipo: 'activo', contexto: { esSuperusuario } }) as unknown as EstadoCentro
    expect([
      esSuperusuarioDelEstado(activo(true)),
      esSuperusuarioDelEstado(activo(false)),
      esSuperusuarioDelEstado({ tipo: 'elegir', centros: [], esSuperusuario: true }),
      esSuperusuarioDelEstado({ tipo: 'elegir', centros: [], esSuperusuario: false }),
      esSuperusuarioDelEstado({ tipo: 'sin_sesion' }),
      esSuperusuarioDelEstado({ tipo: 'sin_centro' }),
    ]).toEqual([true, false, true, false, false, false])
  })

  it('Dirección: traspasa solo la de la fila admin, y «soy yo» es la fila propia', () => {
    const miembros = [
      { usuarioId: 'u-admin', rol: 'admin' as const },
      { usuarioId: 'u-dir', rol: 'directora' as const },
    ]
    expect(accionesDeDireccion(miembros, 'u-admin').soyLaAdmin).toBe(true)
    expect(accionesDeDireccion(miembros, 'u-dir').soyLaAdmin).toBe(false)
    // El superusuario no está en la lista: gestiona, pero no traspasa.
    expect(accionesDeDireccion(miembros, 'u-super').soyLaAdmin).toBe(false)
    expect(accionesDeDireccion(null, 'u-admin').soyLaAdmin).toBe(false)
    const { esYo } = accionesDeDireccion(miembros, 'u-dir')
    expect(miembros.map(esYo)).toEqual([false, true])
    // Sin usuario leído, nadie es «yo».
    expect(miembros.map(accionesDeDireccion(miembros, undefined).esYo)).toEqual([false, false])
  })

  it('los exports de la ficha: el de Dirección, la admin desde el centro del niño; la persona entera, el superusuario', () => {
    const activo = (centroId: string, esSuperusuario: boolean) =>
      ({ tipo: 'activo', contexto: { centroId, esSuperusuario } }) as unknown as EstadoCentro
    expect(exportsDeLaFicha(activo('c1', false), 'c1', { esResponsable: true })).toEqual({
      comoDireccion: true,
      entera: false,
    })
    // La directora: Dirección sin ser responsable.
    expect(exportsDeLaFicha(activo('c1', false), 'c1', { esResponsable: false })).toEqual({
      comoDireccion: false,
      entera: false,
    })
    // Desde otro centro, no (2026-11-30, los centros no se cruzan).
    expect(exportsDeLaFicha(activo('c2', false), 'c1', { esResponsable: true }).comoDireccion).toBe(
      false
    )
    expect(exportsDeLaFicha(activo('c1', true), 'c1', { esResponsable: true })).toEqual({
      comoDireccion: true,
      entera: true,
    })
    // Sin centro activo, ninguno: tampoco el superusuario eligiendo centro.
    expect(
      exportsDeLaFicha({ tipo: 'elegir', centros: [], esSuperusuario: true }, 'c1', null)
    ).toEqual({ comoDireccion: false, entera: false })
  })
})
