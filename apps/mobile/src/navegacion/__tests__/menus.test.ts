import { MENU_INFERIOR, MENU_TRES_RAYAS, PIE_TRES_RAYAS, menuTresRayas } from '../menus'

describe('los menús de cada área (decisión del 2026-12-27)', () => {
  it('el menú inferior: familia, profesora y Dirección, con los cinco sitios decididos y en su orden', () => {
    expect(Object.keys(MENU_INFERIOR).sort()).toEqual(['direccion', 'familia', 'profesora'])
    expect(MENU_INFERIOR.familia).toEqual([
      'inicio',
      'mensajes',
      'fotos',
      'autorizaciones',
      'calendario',
    ])
    expect(MENU_INFERIOR.profesora).toEqual([
      'inicio',
      'agenda_diaria',
      'mensajes',
      'fotos',
      'autorizaciones',
    ])
    expect(MENU_INFERIOR.direccion).toEqual([
      'inicio',
      'pendientes',
      'mensajes',
      'ninos_familias',
      'aulas',
    ])
  })

  it('las tres rayas: lo decidido para cada área, y nada repite un sitio del menú inferior', () => {
    expect(MENU_TRES_RAYAS.familia).toEqual([
      'recibos',
      'informes',
      'citas',
      'recordatorios',
      'documentos_centro',
    ])
    expect(MENU_TRES_RAYAS.profesora).toEqual([
      'calendario',
      'menu_comida',
      'servicios',
      'citas',
      'centro',
      'familias',
      'informes',
      'recordatorios',
    ])
    expect(MENU_TRES_RAYAS.direccion).toEqual([
      'organizacion',
      'entradas',
      'dinero',
      'autorizaciones_fotos',
      'informes',
      'comunicacion',
      'rgpd',
    ])
    for (const area of ['familia', 'profesora', 'direccion'] as const)
      expect(MENU_TRES_RAYAS[area].filter((d) => MENU_INFERIOR[area].includes(d))).toEqual([])
    expect(PIE_TRES_RAYAS).toEqual(['perfil', 'cambiar_perfil', 'idioma', 'salir'])
  })

  it('RGPD solo para la titular: ni la directora ni el superusuario lo ven', () => {
    const titular = menuTresRayas('direccion', { esResponsable: true, esSuperusuario: false })
    expect(titular).toContain('rgpd')
    expect(
      menuTresRayas('direccion', { esResponsable: false, esSuperusuario: false })
    ).not.toContain('rgpd')
    expect(menuTresRayas('direccion', { esResponsable: true, esSuperusuario: true })).not.toContain(
      'rgpd'
    )
    expect(titular.filter((d) => d !== 'rgpd')).toEqual(
      menuTresRayas('direccion', { esResponsable: false, esSuperusuario: false })
    )
  })
})
