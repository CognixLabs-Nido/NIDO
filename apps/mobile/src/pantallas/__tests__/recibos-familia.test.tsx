import {
  act,
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native'

import type { Respuesta } from '../../api/cliente'
import type { ListaDeRecibos, ReciboDetalle } from '../../api/familia'
import { formatear, type Valores } from '../../i18n/formatear'
import { texto } from '../../i18n/idioma'
import { Domiciliar } from '../Domiciliar'
import { Recibo } from '../Recibo'
import { Recibos } from '../Recibos'

// Recibos de la familia (tramo 3 del PR 2), con la lógica de `/family/recibos`: la lista («aún no hay» solo si se leyó
// y no hay), marcada vista al enseñarla; la domiciliación enmascarada con «cambiar» o «configurar» solo con CID; un
// recibo con su desglose y su PDF; y domiciliar con el trazo, al handler de la web. La API se simula por ruta y método;
// el lienzo es el svg real y solo la captura del PNG (nativa) se simula.

configure({ asyncUtilTimeout: 5000 })
jest.setTimeout(15_000)

const PNG = 'data:image/png;base64,iVBORw0KGgo='
const mockPedir = jest.fn<
  Promise<Respuesta<unknown>>,
  [string, { metodo?: string; cuerpo?: unknown; binario?: boolean }?]
>()
jest.mock('react-native-view-shot', () => ({
  captureRef: () => Promise.resolve('data:image/png;base64,iVBORw0KGgo='),
}))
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
const mockReemplazar = jest.fn()
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockEmpujar, replace: mockReemplazar }),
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
// El espacio que `Intl` pone entre el número y el euro (U+00A0).
const eur = (s: string) => s.replace(' ', '\u00a0')

const ID = 'r-1'
const ID2 = 'r-2'
const DOM = {
  centroId: 'c-1',
  centroNombre: 'CEI Ejemplo',
  centroDireccion: 'Calle Demo 1',
  centroCid: 'ES00ZZZ00000000',
  enCastellano: false,
  mandato: {
    ultimos4: '1332',
    titular: 'Titular Demo',
    identificador_mandato: 'NIDO-M-1',
    fecha_firma: '2026-12-01T10:00:00Z',
  },
}
const LISTA: ListaDeRecibos = {
  recibos: [
    {
      id: ID,
      anio: 2026,
      mes: 12,
      estado: 'pendiente_procesar',
      metodo: 'sepa',
      totalCentimos: 32000,
      esEsporadico: false,
      conceptoEsporadico: null,
      esRegiro: false,
      ninoId: null,
      ninoNombre: null,
    },
    {
      id: ID2,
      anio: 2026,
      mes: 11,
      estado: 'devuelto',
      metodo: 'sepa',
      totalCentimos: 1500,
      esEsporadico: true,
      conceptoEsporadico: 'Excursión al parque',
      esRegiro: false,
      ninoId: 'n-1',
      ninoNombre: 'Niño Demo 1',
    },
  ],
  domiciliacion: DOM,
}
const RECIBO: ReciboDetalle = {
  id: ID,
  anio: 2026,
  mes: 12,
  estado: 'enviado_banco',
  metodo: 'sepa',
  totalCentimos: 30000,
  esEsporadico: false,
  conceptoEsporadico: null,
  esRegiro: false,
  fechaEnvioBanco: '2026-12-05',
  fechaDevolucion: null,
  desglose: {
    gruposHijo: [
      {
        ninoId: 'n-1',
        ninoNombre: 'Niño Demo 1',
        lineas: [
          {
            id: 'l-1',
            descripcion: 'Cuota mensual',
            cantidad: 1,
            precioUnitarioCentimos: 32000,
            importeCentimos: 32000,
          },
        ],
        subtotalCentimos: 32000,
      },
    ],
    lineasFamiliares: [
      {
        id: 'l-2',
        descripcion: 'Descuento hermanos',
        cantidad: 1,
        precioUnitarioCentimos: -2000,
        importeCentimos: -2000,
      },
    ],
    subtotalFamiliarCentimos: -2000,
  },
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

function toque(x: number, y: number, t: number) {
  return {
    nativeEvent: { locationX: x, locationY: y, pageX: x, pageY: y, timestamp: t, touches: [] },
    touchHistory: {
      numberActiveTouches: 1,
      indexOfSingleActiveTouch: 0,
      mostRecentTimeStamp: t,
      touchBank: [
        {
          touchActive: true,
          startPageX: 0,
          startPageY: 0,
          startTimeStamp: 0,
          currentPageX: x,
          currentPageY: y,
          currentTimeStamp: t,
          previousPageX: x,
          previousPageY: y,
          previousTimeStamp: t,
        },
      ],
    },
  }
}
/** Un trazo, y la espera a la captura (un fotograma y una promesa) para que el PNG haya llegado antes de pulsar. */
async function trazar() {
  const lienzo = screen.getByTestId('firma-lienzo')
  await fireEvent(lienzo, 'responderGrant', toque(10, 10, 1))
  await fireEvent(lienzo, 'responderMove', toque(50, 40, 2))
  await fireEvent(lienzo, 'responderRelease', toque(50, 40, 3))
  await act(() => new Promise((r) => setTimeout(r, 50)))
}

beforeEach(() => {
  mockPedir.mockReset()
  mockEmpujar.mockReset()
  mockReemplazar.mockReset()
  mockAvisar.mockReset()
  mockAbrir.mockReset()
})

describe('Recibos: la lista', () => {
  it('cargando: ni «aún no hay» ni ningún recibo, y no se marca nada', async () => {
    api({ 'familia/recibos': nunca })
    await render(<Recibos />)
    expect(screen.queryByText(es('recibos.family_sin_recibos'))).toBeNull()
    expect(screen.queryByText('Diciembre 2026')).toBeNull()
    expect(posts()).toEqual([])
  })

  it('cada recibo con su período o su concepto, su estado y su importe; tocarlo abre el detalle', async () => {
    api({ 'familia/recibos': ok(LISTA) }, { 'familia/recibos/vistos': ok(undefined) })
    await render(<Recibos />)
    expect(await screen.findByText('Diciembre 2026')).toBeTruthy()
    expect(screen.getByText(es('recibos.estado_recibo.pendiente_procesar'))).toBeTruthy()
    expect(screen.getByText(eur('320,00 €'))).toBeTruthy()
    expect(screen.getByText('Excursión al parque')).toBeTruthy()
    expect(screen.getByText(es('recibos.esporadico_badge'))).toBeTruthy()
    expect(screen.getByText(es('recibos.cargo_de_hijo', { nombre: 'Niño Demo 1' }))).toBeTruthy()
    expect(screen.getByText(eur('15,00 €'))).toBeTruthy()
    await fireEvent.press(screen.getByText('Diciembre 2026'))
    expect(mockEmpujar).toHaveBeenCalledWith(`/recibo/${ID}`)
  })

  it('al enseñarla marca vistos los recibos que pinta, una sola vez', async () => {
    api({ 'familia/recibos': ok(LISTA) }, { 'familia/recibos/vistos': ok(undefined) })
    await render(<Recibos />)
    await screen.findByText('Diciembre 2026')
    expect(posts()).toEqual([
      ['familia/recibos/vistos', { metodo: 'POST', cuerpo: { ids: [ID, ID2] } }],
    ])
    expect(mockAvisar).not.toHaveBeenCalled()
  })

  it('si no se pudo marcar vistos, el aviso del Inicio sigue, y se sabe', async () => {
    api(
      { 'familia/recibos': ok(LISTA) },
      { 'familia/recibos/vistos': no('common.lectura_fallida', 503) }
    )
    await render(<Recibos />)
    await screen.findByText('Diciembre 2026')
    await waitFor(() =>
      expect(mockAvisar).toHaveBeenCalledWith(
        'app recibos: marcar vistos (common.lectura_fallida)',
        'warning'
      )
    )
  })

  it('leída y sin recibos: «aún no hay», y no se marca nada', async () => {
    api({ 'familia/recibos': ok({ recibos: [], domiciliacion: null }) })
    await render(<Recibos />)
    expect(await screen.findByText(es('recibos.family_sin_recibos'))).toBeTruthy()
    expect(screen.getByText(es('recibos.family_sin_recibos_desc'))).toBeTruthy()
    expect(posts()).toEqual([])
  })

  it('si no se pudo leer: el error y reintentar, nunca «aún no hay»', async () => {
    api({ 'familia/recibos': no('common.lectura_fallida', 503) })
    await render(<Recibos />)
    expect(await screen.findByText(es('common.lectura_fallida'))).toBeTruthy()
    expect(screen.queryByText(es('recibos.family_sin_recibos'))).toBeNull()
    api({ 'familia/recibos': ok(LISTA) }, { 'familia/recibos/vistos': ok(undefined) })
    await fireEvent.press(screen.getByText(es('app.reintentar')))
    expect(await screen.findByText('Diciembre 2026')).toBeTruthy()
  })
})

describe('Recibos: la domiciliación', () => {
  const pintar = async (dom: ListaDeRecibos['domiciliacion']) => {
    api(
      { 'familia/recibos': ok({ ...LISTA, domiciliacion: dom }) },
      { 'familia/recibos/vistos': ok(undefined) }
    )
    await render(<Recibos />)
    await screen.findByText('Diciembre 2026')
  }

  it('con mandato: los cuatro últimos y el titular, desde cuándo, y «cambiar», que abre la domiciliación', async () => {
    await pintar(DOM)
    const d = within(screen.getByTestId('domiciliacion'))
    expect(
      d.getByText(
        `••••1332 · ${es('family.domiciliacion.a_nombre_de', { titular: 'Titular Demo' })}`
      )
    ).toBeTruthy()
    expect(
      d.getByText(es('family.domiciliacion.desde', { fecha: '1 de diciembre de 2026' }))
    ).toBeTruthy()
    await fireEvent.press(d.getByText(es('family.domiciliacion.cambiar')))
    expect(mockEmpujar).toHaveBeenCalledWith('/domiciliar')
  })

  it('sin mandato: «sin domiciliar» y «configurar»', async () => {
    await pintar({ ...DOM, mandato: null })
    const d = within(screen.getByTestId('domiciliacion'))
    expect(d.getByText(es('family.domiciliacion.sin'))).toBeTruthy()
    expect(d.getByText(es('family.domiciliacion.configurar'))).toBeTruthy()
  })

  it('sin CID del centro: lo dice y no ofrece domiciliar', async () => {
    await pintar({ ...DOM, centroCid: null })
    const d = within(screen.getByTestId('domiciliacion'))
    expect(d.getByText(es('family.domiciliacion.sin_cid'))).toBeTruthy()
    expect(d.queryByText(es('family.domiciliacion.cambiar'))).toBeNull()
  })

  it('sin familia en el centro: ni la sección', async () => {
    await pintar(null)
    expect(screen.queryByTestId('domiciliacion')).toBeNull()
  })
})

describe('Recibos: un recibo', () => {
  const RUTA = `familia/recibos/${ID}`

  it('el estado, el método y el envío; cada hijo y la familia con sus líneas y subtotales, y el total', async () => {
    api({ [RUTA]: ok(RECIBO) })
    await render(<Recibo id={ID} />)
    expect(await screen.findByText('Diciembre 2026')).toBeTruthy()
    expect(screen.getByText(es('recibos.estado_recibo.enviado_banco'))).toBeTruthy()
    expect(
      screen.getByText(
        `${es('recibos.metodo_label')}: ${es('recibos.metodos.sepa')} · ${es('recibos.enviado_el', { fecha: '2026-12-05' })}`
      )
    ).toBeTruthy()
    expect(screen.getByText('Niño Demo 1')).toBeTruthy()
    expect(within(screen.getByTestId('linea-l-1')).getByText('Cuota mensual')).toBeTruthy()
    expect(screen.getByText(es('recibos.lineas_familiares'))).toBeTruthy()
    expect(within(screen.getByTestId('linea-l-2')).getByText(eur('-20,00 €'))).toBeTruthy()
    expect(screen.getByTestId('total').props.children).toBe(eur('300,00 €'))
  })

  it('el PDF se pide como fichero, en el idioma de la app, y se abre', async () => {
    api({ [RUTA]: ok(RECIBO), [`${RUTA}/pdf?idioma=es`]: ok(new Uint8Array([1])) })
    mockAbrir.mockResolvedValue(null)
    await render(<Recibo id={ID} />)
    await fireEvent.press(await screen.findByText(es('recibos.descargar_pdf')))
    await waitFor(() =>
      expect(mockAbrir).toHaveBeenCalledWith(
        new Uint8Array([1]),
        'recibo-2026-12.pdf',
        'application/pdf'
      )
    )
    expect(mockPedir).toHaveBeenCalledWith(`${RUTA}/pdf?idioma=es`, { binario: true })
  })

  it('el que no se abre: «no encontrado»', async () => {
    api({ [RUTA]: no('app.no_encontrado', 404) })
    await render(<Recibo id={ID} />)
    expect(await screen.findByText(es('app.no_encontrado'))).toBeTruthy()
  })
})

describe('Recibos: domiciliar', () => {
  const RUTA = 'familia/domiciliacion?idioma=es'

  async function rellenar() {
    await fireEvent.changeText(
      screen.getByLabelText(es('family.domiciliacion.titular')),
      'Titular Demo'
    )
    await fireEvent.changeText(screen.getByLabelText(es('alta.sepa.documento_label')), '12345678Z')
    await fireEvent.changeText(
      screen.getByLabelText(es('alta.sepa.direccion_label')),
      'Calle Demo 1, Valencia'
    )
    await fireEvent.changeText(
      screen.getByLabelText(es('family.domiciliacion.iban')),
      'ES91 2100 0418 4502 0005 1332'
    )
    await fireEvent.changeText(
      screen.getByLabelText(es('family.domiciliacion.nombre_tecleado')),
      'Titular Demo'
    )
  }

  it('el acreedor con su CID y el texto del mandato; con el titular de ahora ya puesto', async () => {
    api({ 'familia/recibos': ok(LISTA) })
    await render(<Domiciliar />)
    expect(
      await screen.findByText(`${es('alta.sepa.acreedor_titulo')}: CEI Ejemplo · Calle Demo 1`)
    ).toBeTruthy()
    expect(screen.getByText(`${es('alta.sepa.acreedor_cid_label')}: ES00ZZZ00000000`)).toBeTruthy()
    expect(screen.getByText(es('alta.sepa.texto_legal'))).toBeTruthy()
    expect(screen.getByLabelText(es('family.domiciliacion.titular')).props.value).toBe(
      'Titular Demo'
    )
    expect(screen.queryByText(es('alta.sepa.documento_en_castellano'))).toBeNull()
  })

  it('con el fondo del centro, avisa antes de firmar de que sale en castellano', async () => {
    api({ 'familia/recibos': ok({ ...LISTA, domiciliacion: { ...DOM, enCastellano: true } }) })
    await render(<Domiciliar />)
    expect(await screen.findByText(es('alta.sepa.documento_en_castellano'))).toBeTruthy()
  })

  it('manda el formulario de la web con el trazo, y dice «guardado»', async () => {
    api({ 'familia/recibos': ok(LISTA) }, { [RUTA]: ok({ pendiente: false, mandato: {} }) })
    await render(<Domiciliar />)
    await screen.findByText(es('alta.sepa.texto_legal'))
    await rellenar()
    await trazar()
    await fireEvent.press(screen.getByText(es('family.domiciliacion.confirmar')))
    expect(await screen.findByText(es('family.domiciliacion.guardado'))).toBeTruthy()
    const [ruta, op] = posts()[0]!
    expect(ruta).toBe(RUTA)
    const f = op!.cuerpo as FormData
    expect(f.get('centro_id')).toBe('c-1')
    expect(f.get('iban')).toBe('ES91 2100 0418 4502 0005 1332')
    expect(f.get('titular')).toBe('Titular Demo')
    expect(f.get('titular_documento')).toBe('12345678Z')
    expect(f.get('titular_direccion')).toBe('Calle Demo 1, Valencia')
    expect(f.get('nombre_tecleado')).toBe('Titular Demo')
    expect(f.get('firma_imagen')).toBe(PNG)
    await fireEvent.press(screen.getByText(es('recibos.back')))
    expect(mockReemplazar).toHaveBeenCalledWith('/recibos')
  })

  it('con la familia validada, el handler lo propone y la app dice que espera a Dirección', async () => {
    api({ 'familia/recibos': ok(LISTA) }, { [RUTA]: ok({ pendiente: true, mandato: {} }) })
    await render(<Domiciliar />)
    await screen.findByText(es('alta.sepa.texto_legal'))
    await rellenar()
    await trazar()
    await fireEvent.press(screen.getByText(es('family.domiciliacion.confirmar')))
    expect(await screen.findByText(es('alta.sepa.pendiente'))).toBeTruthy()
  })

  it('sin trazo, o sin nombre, no se manda nada y se dice qué falta', async () => {
    api({ 'familia/recibos': ok(LISTA) })
    await render(<Domiciliar />)
    await screen.findByText(es('alta.sepa.texto_legal'))
    await rellenar()
    await fireEvent.press(screen.getByText(es('family.domiciliacion.confirmar')))
    expect(await screen.findByText(es('family.domiciliacion.validation.firma'))).toBeTruthy()
    await fireEvent.changeText(
      screen.getByLabelText(es('family.domiciliacion.nombre_tecleado')),
      ''
    )
    await trazar()
    await fireEvent.press(screen.getByText(es('family.domiciliacion.confirmar')))
    expect(await screen.findByText(es('family.domiciliacion.validation.nombre'))).toBeTruthy()
    expect(posts()).toEqual([])
  })

  it('el «no» del servidor se enseña con su texto, y el formulario sigue', async () => {
    api({ 'familia/recibos': ok(LISTA) }, { [RUTA]: no('alta.sepa.errors.iban', 400) })
    await render(<Domiciliar />)
    await screen.findByText(es('alta.sepa.texto_legal'))
    await rellenar()
    await trazar()
    await fireEvent.press(screen.getByText(es('family.domiciliacion.confirmar')))
    expect(await screen.findByText(es('alta.sepa.errors.iban'))).toBeTruthy()
    expect(screen.getByText(es('family.domiciliacion.confirmar'))).toBeTruthy()
  })

  it('sin CID del centro no se ofrece: lo dice', async () => {
    api({ 'familia/recibos': ok({ ...LISTA, domiciliacion: { ...DOM, centroCid: null } }) })
    await render(<Domiciliar />)
    expect(await screen.findByText(es('family.domiciliacion.sin_cid'))).toBeTruthy()
    expect(screen.queryByText(es('family.domiciliacion.confirmar'))).toBeNull()
  })
})
