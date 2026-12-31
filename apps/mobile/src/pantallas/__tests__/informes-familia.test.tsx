import {
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native'

import type { Respuesta } from '../../api/cliente'
import type { InformeDetalle, ListaDeInformes } from '../../api/familia'
import { formatear, type Valores } from '../../i18n/formatear'
import { texto } from '../../i18n/idioma'
import { Informe } from '../Informe'
import { Informes } from '../Informes'

// Informes de la familia (tramo 2 del PR 2), con la lógica de `/family/informes`: la lista por hijo, curso y período
// («aún no hay» solo si se leyó y no hay; si no se pudo leer, el error), y un informe con sus valoraciones, marcado
// visto al abrirlo, y su PDF con la sesión. La API se simula por ruta y método.

configure({ asyncUtilTimeout: 5000 })
jest.setTimeout(15_000)

const mockPedir = jest.fn<
  Promise<Respuesta<unknown>>,
  [string, { metodo?: string; cuerpo?: unknown; binario?: boolean }?]
>()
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
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }))
const mockEmpujar = jest.fn()
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockEmpujar, replace: jest.fn() }),
  Redirect: () => null,
}))
const mockAvisar = jest.fn()
jest.mock('@sentry/react-native', () => ({
  captureMessage: (...a: unknown[]) => mockAvisar(...a),
}))
const mockAbrir = jest.fn()
jest.mock('../../api/descargar', () => ({
  guardarYAbrir: (...a: unknown[]) => mockAbrir(...a),
}))

const es = (c: string, v?: Valores) => formatear(texto('es', c), v)
const ok = <T,>(data: T): Respuesta<T> => ({ ok: true, data })
const no = (error: string, status = 422): Respuesta<never> => ({ ok: false, error, status })

const ID = 'i-1'
const LISTA: ListaDeInformes = {
  ninos: [
    {
      ninoId: 'n-1',
      nombre: 'Niño Demo 1',
      apellidos: 'Pruebas',
      cursos: [
        {
          cursoId: 'c-1',
          cursoNombre: '2026-2027',
          items: [{ id: ID, periodo: 'trimestre_1', publicado_at: '2026-12-20T10:00:00Z' }],
        },
      ],
    },
  ],
}
const INFORME: InformeDetalle = {
  id: ID,
  nino_nombre: 'Niño Demo 1 Pruebas',
  periodo: 'trimestre_1',
  publicado_at: '2026-12-20T10:00:00Z',
  estructura: [
    {
      titulo: 'Lenguaje',
      items: [
        { id: 'a', texto: 'Nombra objetos' },
        { id: 'b', texto: 'Sigue un cuento' },
      ],
    },
  ],
  respuestas: { a: { valoracion: 'conseguido', comentario: 'Muy bien' } },
  observaciones_generales: null,
}

const nunca = new Promise<never>(() => undefined)
function api(
  get: Record<string, Respuesta<unknown> | Promise<never>>,
  post: Record<string, Respuesta<unknown>> = {}
) {
  mockPedir.mockImplementation(async (ruta, op) => {
    const r = (op?.metodo === 'POST' ? post : get)[ruta]
    return r ?? { ok: false, error: 'app.sin_red', status: 0 }
  })
}
const posts = () => mockPedir.mock.calls.filter(([, op]) => op?.metodo === 'POST')

beforeEach(() => {
  mockPedir.mockReset()
  mockEmpujar.mockReset()
  mockAvisar.mockReset()
  mockAbrir.mockReset()
})

describe('Informes: la lista', () => {
  it('cargando: ni «aún no hay» ni ningún período antes de leer', async () => {
    api({ 'familia/informes': nunca })
    await render(<Informes />)
    expect(screen.queryByText(es('informes.family_sin_informes'))).toBeNull()
    expect(screen.queryByText(es('informes.periodos.trimestre_1'))).toBeNull()
  })

  it('por hijo y curso, un botón por período, que abre el informe', async () => {
    api({ 'familia/informes': ok(LISTA) })
    await render(<Informes />)
    expect(await screen.findByText('Niño Demo 1 Pruebas')).toBeTruthy()
    expect(screen.getByText('2026-2027')).toBeTruthy()
    await fireEvent.press(screen.getByText(es('informes.periodos.trimestre_1')))
    expect(mockEmpujar).toHaveBeenCalledWith(`/informe/${ID}`)
    expect(screen.queryByText(es('informes.family_sin_informes'))).toBeNull()
  })

  it('leída y sin informes: «aún no hay», con su explicación', async () => {
    api({ 'familia/informes': ok({ ninos: [] }) })
    await render(<Informes />)
    expect(await screen.findByText(es('informes.family_sin_informes'))).toBeTruthy()
    expect(screen.getByText(es('informes.family_sin_informes_desc'))).toBeTruthy()
  })

  it('si no se pudo leer: el error y reintentar, nunca «aún no hay»', async () => {
    api({ 'familia/informes': no('common.lectura_fallida', 503) })
    await render(<Informes />)
    expect(await screen.findByText(es('common.lectura_fallida'))).toBeTruthy()
    expect(screen.queryByText(es('informes.family_sin_informes'))).toBeNull()
    api({ 'familia/informes': ok(LISTA) })
    await fireEvent.press(screen.getByText(es('app.reintentar')))
    expect(await screen.findByText('Niño Demo 1 Pruebas')).toBeTruthy()
  })
})

describe('Informes: un informe', () => {
  const RUTA = `familia/informes/${ID}`
  const VISTO = `${RUTA}/visto`
  const PDF = `${RUTA}/pdf`

  it('cada ítem con su valoración y su comentario; sin respuesta o sin observaciones, «—»', async () => {
    api({ [RUTA]: ok(INFORME) }, { [VISTO]: ok(undefined) })
    await render(<Informe id={ID} />)
    expect(await screen.findByText('Niño Demo 1 Pruebas')).toBeTruthy()
    expect(screen.getByText('Lenguaje')).toBeTruthy()
    const a = within(screen.getByTestId('item-a'))
    expect(
      a.getByText(`${es('informes.detalle.valoracion')}: ${es('informes.escala.conseguido')}`)
    ).toBeTruthy()
    expect(a.getByText('Muy bien')).toBeTruthy()
    expect(
      within(screen.getByTestId('item-b')).getByText(`${es('informes.detalle.valoracion')}: —`)
    ).toBeTruthy()
    expect(screen.getByText(es('informes.detalle.observaciones'))).toBeTruthy()
    expect(
      screen.getByText(
        `${es('informes.periodos.trimestre_1')} · ${es('informes.family_publicado_el', { fecha: '2026-12-20' })}`
      )
    ).toBeTruthy()
  })

  it('al abrirlo se marca visto, una sola vez', async () => {
    api({ [RUTA]: ok(INFORME) }, { [VISTO]: ok(undefined) })
    await render(<Informe id={ID} />)
    await screen.findByText('Niño Demo 1 Pruebas')
    expect(posts()).toEqual([[VISTO, { metodo: 'POST' }]])
    expect(mockAvisar).not.toHaveBeenCalled()
  })

  it('si no se pudo marcar visto, el aviso del Inicio sigue, y se sabe', async () => {
    api({ [RUTA]: ok(INFORME) }, { [VISTO]: no('common.lectura_fallida', 503) })
    await render(<Informe id={ID} />)
    await screen.findByText('Niño Demo 1 Pruebas')
    expect(posts()).toHaveLength(1)
    await waitFor(() =>
      expect(mockAvisar).toHaveBeenCalledWith(
        'app informe: marcar visto (common.lectura_fallida)',
        'warning'
      )
    )
  })

  it('el que no se abre: «no encontrado» y no se marca nada', async () => {
    api({ [RUTA]: no('app.no_encontrado', 404) })
    await render(<Informe id={ID} />)
    expect(await screen.findByText(es('app.no_encontrado'))).toBeTruthy()
    expect(posts()).toEqual([])
  })

  it('el PDF: se pide con la sesión, como fichero, y se abre; mientras baja, no se puede volver a pulsar', async () => {
    const bytes = new Uint8Array([37, 80, 68, 70])
    let soltar: (r: Respuesta<unknown>) => void = () => undefined
    mockPedir.mockImplementation(async (ruta, op) => {
      if (op?.metodo === 'POST') return ok(undefined)
      if (ruta === PDF) return new Promise((r) => (soltar = r))
      return ok(INFORME)
    })
    mockAbrir.mockResolvedValue(null)
    await render(<Informe id={ID} />)
    await fireEvent.press(await screen.findByText(es('informes.descargar_pdf')))
    expect(await screen.findByText(es('app.descarga.descargando'))).toBeTruthy()
    await fireEvent.press(screen.getByText(es('app.descarga.descargando')))
    expect(mockPedir.mock.calls.filter(([r]) => r === PDF)).toEqual([[PDF, { binario: true }]])
    soltar(ok(bytes))
    expect(await screen.findByText(es('informes.descargar_pdf'))).toBeTruthy()
    expect(mockAbrir).toHaveBeenCalledWith(bytes, 'informe-trimestre_1.pdf', 'application/pdf')
  })

  it('si el PDF no llega, su error, sin abrir nada', async () => {
    api(
      { [RUTA]: ok(INFORME), [PDF]: no('common.lectura_fallida', 503) },
      { [VISTO]: ok(undefined) }
    )
    await render(<Informe id={ID} />)
    await fireEvent.press(await screen.findByText(es('informes.descargar_pdf')))
    expect(await screen.findByText(es('common.lectura_fallida'))).toBeTruthy()
    expect(mockAbrir).not.toHaveBeenCalled()
  })
})
