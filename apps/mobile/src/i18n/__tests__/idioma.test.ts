import { MENU_INFERIOR, MENU_TRES_RAYAS } from '../../navegacion/menus'
import { idiomaDelDispositivo, texto, type Idioma } from '../idioma'

const IDIOMAS: Idioma[] = ['es', 'en', 'va']

describe('los textos de la app, de los mensajes de la web (regla 7)', () => {
  it('el idioma del dispositivo: es, en y va (el valenciano llega como «ca»); otro, castellano', () => {
    expect(['es', 'en', 'ca', 'va', 'fr', '', null].map(idiomaDelDispositivo)).toEqual([
      'es',
      'en',
      'va',
      'va',
      'es',
      'es',
      'es',
    ])
  })

  it('cada destino de los menús tiene su texto en los tres idiomas', () => {
    const destinos = new Set(
      (['familia', 'profesora', 'direccion'] as const).flatMap((a) => [
        ...MENU_INFERIOR[a],
        ...MENU_TRES_RAYAS[a],
      ])
    )
    for (const idioma of IDIOMAS)
      for (const d of destinos)
        expect(texto(idioma, `app.destinos.${d}`)).not.toBe(`app.destinos.${d}`)
  })

  it('los errores que contesta la API se leen con su clave de la web, en los tres idiomas', () => {
    const claves = [
      'app.sin_sesion',
      'app.sin_red',
      'app.acuses_pendientes',
      'app.elegir_centro',
      'app.sin_area',
      'app.entrar.sin_sesion',
      'auth.login.errors.invalid_credentials',
      'auth.login.errors.too_many_attempts',
      'common.lectura_fallida',
      'centros.elegir.errors.no_es_tuyo',
      'centros.elegir.errors.entrada_no_registrada',
      'app.otra_area',
      'app.alta_pendiente',
      'app.peticion_invalida',
      'app.no_encontrado',
    ]
    for (const idioma of IDIOMAS) for (const c of claves) expect(texto(idioma, c)).not.toBe(c)
  })

  it('una clave que no existe se ve tal cual', () => {
    expect(texto('es', 'app.no.existe')).toBe('app.no.existe')
  })
})
