import { MENU_INFERIOR, MENU_TRES_RAYAS, PIE_TRES_RAYAS, menuTresRayas } from '../menus'
import type { Destino } from '../menus'

describe('los menús de cada área (decisiones del 2026-12-27 y del 2026-12-28)', () => {
  it('el menú inferior: familia, profesora y Dirección, con «Perfil» de quinto sitio en las tres', () => {
    expect(Object.keys(MENU_INFERIOR).sort()).toEqual(['direccion', 'familia', 'profesora'])
    expect(MENU_INFERIOR.familia).toEqual([
      'inicio',
      'mensajes',
      'fotos',
      'autorizaciones',
      'perfil',
    ])
    expect(MENU_INFERIOR.profesora).toEqual([
      'inicio',
      'agenda_diaria',
      'mensajes',
      'autorizaciones',
      'perfil',
    ])
    expect(MENU_INFERIOR.direccion).toEqual([
      'inicio',
      'pendientes',
      'mensajes',
      'ninos_familias',
      'perfil',
    ])
  })

  it('lo que cae del menú inferior: en familia Calendario y en la profesora Fotos, a las tres rayas; Aulas está en Organización', () => {
    expect(MENU_TRES_RAYAS.familia[0]).toBe('calendario')
    expect(MENU_TRES_RAYAS.profesora[0]).toBe('fotos')
    expect(MENU_TRES_RAYAS.direccion).toContain('organizacion')
    for (const area of ['familia', 'profesora', 'direccion'] as const)
      expect([...MENU_INFERIOR[area], ...MENU_TRES_RAYAS[area]]).not.toContain('aulas')
  })

  it('las tres rayas: lo decidido para cada área, y nada repite un sitio del menú inferior', () => {
    expect(MENU_TRES_RAYAS.familia).toEqual([
      'calendario',
      'recibos',
      'informes',
      'citas',
      'recordatorios',
      'documentos_centro',
    ])
    expect(MENU_TRES_RAYAS.profesora).toEqual([
      'fotos',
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
      expect(
        MENU_TRES_RAYAS[area].filter((d) => (MENU_INFERIOR[area] as readonly Destino[]).includes(d))
      ).toEqual([])
    // Perfil y Cambiar de perfil salen de las tres rayas: van en el quinto sitio (decisión del 2026-12-28).
    expect(PIE_TRES_RAYAS).toEqual(['idioma', 'salir'])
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
