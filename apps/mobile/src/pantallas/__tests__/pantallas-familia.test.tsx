import { configure, fireEvent, render, screen } from '@testing-library/react-native'

import type { Respuesta } from '../../api/cliente'
import { formatear, type Valores } from '../../i18n/formatear'
import { texto } from '../../i18n/idioma'
import { Fotos } from '../Fotos'
import { InicioFamilia } from '../InicioFamilia'
import { Mensajes } from '../Mensajes'

// Las pantallas de familia del tramo 1 (spec app-movil-familia.md, «Tests»): cada una con sus estados de cargando,
// error, «no hay» y con dato. La API se simula por ruta; los textos son los de verdad, en castellano.

// En la máquina de 2 núcleos, el segundo `useLectura` de una pantalla puede tardar más de 1 s en pintarse.
configure({ asyncUtilTimeout: 5000 })
// Y el test entero, por encima de esa espera: con los dos topes en 5 s, un `findBy` lento moría por el tope del test
// («Exceeded timeout of 5000 ms», medido el 2026-12-31 en esta máquina) antes de poder dar su propio error.
jest.setTimeout(15_000)

const mockPedir = jest.fn<Promise<Respuesta<unknown>>, [string, unknown?]>()
const mockReemplazar = jest.fn()
const mockEmpujar = jest.fn()

jest.mock('../../sesion/Sesion', () => ({
  useSesion: () => ({ pedirConSesion: mockPedir, base: 'https://nido.test' }),
}))
jest.mock('../../i18n/Idioma', () => {
  const { formatear: f } =
    jest.requireActual<typeof import('../../i18n/formatear')>('../../i18n/formatear')
  const { texto: tx } = jest.requireActual<typeof import('../../i18n/idioma')>('../../i18n/idioma')
  return {
    useIdioma: () => ({
      idioma: 'es',
      t: (c: string, v?: Record<string, string | number>) => f(tx('es', c), v),
      cambiar: () => undefined,
    }),
  }
})
jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReemplazar, push: mockEmpujar }),
}))
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }))
jest.mock('@sentry/react-native', () => ({ captureMessage: jest.fn() }))

const es = (c: string, v?: Valores) => formatear(texto('es', c), v)

/** La API por ruta: cada ruta, su respuesta; una que no está, un fallo de red (y el test lo verá). */
function api(rutas: Record<string, Respuesta<unknown> | (() => Promise<Respuesta<unknown>>)>) {
  mockPedir.mockImplementation(async (ruta: string) => {
    const r = rutas[ruta]
    if (!r) return { ok: false, error: 'app.sin_red', status: 0 }
    return typeof r === 'function' ? r() : r
  })
}
const ok = <T,>(data: T): Respuesta<T> => ({ ok: true, data })
const caida: Respuesta<never> = { ok: false, error: 'common.lectura_fallida', status: 503 }
const nunca = () => new Promise<Respuesta<unknown>>(() => undefined)

beforeEach(() => {
  mockPedir.mockReset()
  mockReemplazar.mockReset()
  mockEmpujar.mockReset()
})

describe('Fotos de la familia', () => {
  const publicacion = {
    id: '00000000-0000-4000-8000-0000000000f1',
    texto: 'Pintamos con las manos',
    autorNombre: 'Profe Pruebas',
    createdAt: '2026-12-30T10:00:00Z',
    media: [
      {
        id: 'm1',
        ancho: 100,
        alto: 100,
        url: 'https://storage.test/original.jpg',
        urlMiniatura: 'https://storage.test/mini.jpg',
      },
    ],
  }

  it('cargando: ni «no hay» ni una foto mientras la API no contesta', async () => {
    api({ 'familia/fotos': nunca })
    await render(<Fotos />)
    expect(mockPedir).toHaveBeenCalledWith('familia/fotos')
    expect(screen.queryByText(es('fotos.family.vacia'))).toBeNull()
    expect(screen.queryByLabelText(es('fotos.family.abrir'))).toBeNull()
  })

  it('una lectura caída dice «no se pudo leer» y ofrece reintentar, nunca «aún no hay fotos»', async () => {
    api({ 'familia/fotos': caida })
    await render(<Fotos />)
    expect(await screen.findByText(es('common.lectura_fallida'))).toBeTruthy()
    expect(screen.getByText(es('app.reintentar'))).toBeTruthy()
    expect(screen.queryByText(es('fotos.family.vacia'))).toBeNull()
  })

  it('sin publicaciones, «aún no hay fotos», y no marca nada como visto', async () => {
    api({ 'familia/fotos': ok({ publicaciones: [] }) })
    await render(<Fotos />)
    expect(await screen.findByText(es('fotos.family.vacia'))).toBeTruthy()
    expect(mockPedir.mock.calls.map((c) => c[0])).toEqual(['familia/fotos'])
  })

  it('con publicaciones: su texto y la miniatura que dio la API, y marca vistas las enseñadas', async () => {
    api({ 'familia/fotos': ok({ publicaciones: [publicacion] }), 'familia/fotos/vistas': ok(null) })
    await render(<Fotos />)
    expect(await screen.findByText('Pintamos con las manos')).toBeTruthy()
    const imagenes = screen.getAllByLabelText('Pintamos con las manos')
    expect(imagenes[0]!.props.source).toEqual({ uri: 'https://storage.test/mini.jpg' })
    expect(mockPedir).toHaveBeenCalledWith('familia/fotos/vistas', {
      metodo: 'POST',
      cuerpo: { ids: [publicacion.id] },
    })
    await fireEvent.press(screen.getByLabelText(es('fotos.family.abrir')))
    const grande = screen
      .getAllByLabelText('Pintamos con las manos')
      .find((i) => i.props.source?.uri === 'https://storage.test/original.jpg')
    expect(grande).toBeTruthy()
  })
})

describe('Mensajes de la familia (lectura)', () => {
  const listas = {
    ninos: [
      {
        nino_id: 'n1',
        nombre: 'Niño',
        apellidos: 'Demo 1',
        aula_nombre: 'Girasoles',
        conversacion_id: 'c1',
        last_message_at: '2026-12-30T09:00:00Z',
        last_message_preview: 'Ha comido muy bien',
        unread_count: 2,
      },
    ],
    direccion: [],
    anuncios: null,
  }

  it('cargando: ninguna pestaña dice «no hay» antes de leer', async () => {
    api({ 'familia/mensajes': nunca })
    await render(<Mensajes />)
    expect(screen.queryByText(es('messages.lista.vacia_conversaciones'))).toBeNull()
  })

  it('la ruta entera caída: el error con reintentar', async () => {
    api({ 'familia/mensajes': caida })
    await render(<Mensajes />)
    expect(await screen.findByText(es('common.lectura_fallida'))).toBeTruthy()
    expect(screen.getByText(es('app.reintentar'))).toBeTruthy()
  })

  it('cada pestaña con lo suyo: con dato, vacía es «no hay» y null es «no se pudo leer»', async () => {
    api({ 'familia/mensajes': ok(listas) })
    await render(<Mensajes />)
    // Conversaciones, con dato.
    expect(await screen.findByText('Niño Demo 1')).toBeTruthy()
    expect(screen.getByText('Ha comido muy bien')).toBeTruthy()
    expect(screen.getByText(es('messages.lista.no_leidos', { n: 2 }))).toBeTruthy()
    await fireEvent.press(screen.getByText('Niño Demo 1'))
    expect(mockEmpujar).toHaveBeenCalledWith('/conversacion/c1')
    // Dirección, vacía.
    await fireEvent.press(screen.getByText(es('messages.admin_familia.tab')))
    expect(screen.getByText(es('messages.lista.vacia_conversaciones'))).toBeTruthy()
    // Anuncios, sin leer: no es «no hay».
    await fireEvent.press(screen.getByText(es('messages.tabs.anuncios')))
    expect(screen.getByText(es('app.contadores.no_leido'))).toBeTruthy()
    expect(screen.queryByText(es('messages.lista.vacia_anuncios'))).toBeNull()
  })
})

describe('Inicio de familia', () => {
  const inicio = {
    avisos: {
      pendientesFirma: 0,
      firmadas: 0,
      medicacionesActivas: 0,
      informesNuevos: 0,
      fotosNuevas: 3,
      recibosNuevos: 1,
    },
    documentosPorFirmar: [{ ninoId: 'n1', nombre: 'Niño', n: null }],
    hijos: [
      { id: 'n1', nombre: 'Niño', apellidos: 'Demo 1', enAlta: false },
      { id: 'n2', nombre: 'Niña', apellidos: 'Demo 2', enAlta: true },
    ],
  }
  const contadores = { contadores: { mensajes: 4, recordatorios: null, citas: 0 } }

  it('cargando: ni los hijos ni «no tienes niños» antes de leer', async () => {
    api({ 'familia/inicio': nunca, inicio: ok(contadores) })
    await render(<InicioFamilia />)
    expect(screen.queryByText(es('family.dashboard.title'))).toBeNull()
    expect(screen.queryByText(es('family.dashboard.ningun_nino'))).toBeNull()
  })

  it('la lectura caída, con reintentar', async () => {
    api({ 'familia/inicio': caida, inicio: ok(contadores) })
    await render(<InicioFamilia />)
    expect(await screen.findByText(es('common.lectura_fallida'))).toBeTruthy()
  })

  it('el alta pendiente no es un error para reintentar: lleva a la web', async () => {
    api({
      'familia/inicio': { ok: false, error: 'app.alta_pendiente', status: 409 },
      inicio: ok(contadores),
    })
    await render(<InicioFamilia />)
    expect(await screen.findByText(es('app.alta_pendiente'))).toBeTruthy()
    expect(screen.getByText(es('app.abrir_en_la_web'))).toBeTruthy()
    expect(screen.queryByText(es('app.reintentar'))).toBeNull()
  })

  it('sin hijos, «no tienes niños vinculados»', async () => {
    api({
      'familia/inicio': ok({ ...inicio, documentosPorFirmar: [], hijos: [] }),
      inicio: ok(contadores),
    })
    await render(<InicioFamilia />)
    expect(await screen.findByText(es('family.dashboard.ningun_nino'))).toBeTruthy()
  })

  it('con dato: los avisos con su número, el documento sin comprobar, el «?» y los hijos con el alta marcada', async () => {
    api({ 'familia/inicio': ok(inicio), inicio: ok(contadores) })
    await render(<InicioFamilia />)
    const fotos = es('notificaciones.avisos.fotos_nuevas', { n: 3 })
    expect(fotos).toContain('3')
    expect(await screen.findByText(fotos)).toBeTruthy()
    expect(screen.getByText(es('notificaciones.avisos.recibos_nuevos', { n: 1 }))).toBeTruthy()
    expect(
      screen.getByText(es('firmar_documentos.inicio_familia.no_comprobado', { nombre: 'Niño' }))
    ).toBeTruthy()
    expect(await screen.findByLabelText(`${es('app.destinos.mensajes')}: 4`)).toBeTruthy()
    expect(
      screen.getByLabelText(`${es('app.destinos.recordatorios')}: ${es('app.contadores.no_leido')}`)
    ).toBeTruthy()
    expect(screen.getByText('Niña Demo 2')).toBeTruthy()
    expect(screen.getByText(es('family.alta_en_curso.etiqueta'))).toBeTruthy()
    await fireEvent.press(screen.getByText(fotos))
    expect(mockReemplazar).toHaveBeenCalledWith('/fotos')
  })

  it('cada hijo abre su ficha, también el del alta en curso (la ficha dice que siga el alta)', async () => {
    api({ 'familia/inicio': ok(inicio), inicio: ok(contadores) })
    await render(<InicioFamilia />)
    await fireEvent.press(await screen.findByTestId('hijo-n1'))
    expect(mockEmpujar).toHaveBeenCalledWith('/nino/n1')
    await fireEvent.press(screen.getByTestId('hijo-n2'))
    expect(mockEmpujar).toHaveBeenLastCalledWith('/nino/n2')
  })
})
