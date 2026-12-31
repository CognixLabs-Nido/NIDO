import { configure, fireEvent, render, screen, within } from '@testing-library/react-native'

import type { Respuesta } from '../../api/cliente'
import type { CalendarioMes, EventoDelCalendario, EventoFamilia } from '../../api/familia'
import { formatear, type Valores } from '../../i18n/formatear'
import { texto } from '../../i18n/idioma'
import { Calendario } from '../Calendario'
import { Evento } from '../Evento'
import { hoyMadrid, nombreDelMes } from '../fecha'

// El Calendario de la familia (tramo 2 del PR 2), con la lógica de `/family/calendario`: el mes con sus días y sus
// eventos, cada mes leído aparte (nunca uno pintado con los datos de otro), y un evento con «Asiste» y «No asiste».
// La API se simula por ruta y método.

configure({ asyncUtilTimeout: 5000 })
jest.setTimeout(15_000)

const mockPedir = jest.fn<
  Promise<Respuesta<unknown>>,
  [string, { metodo?: string; cuerpo?: unknown }?]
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

const es = (c: string, v?: Valores) => formatear(texto('es', c), v)
const ok = <T,>(data: T): Respuesta<T> => ({ ok: true, data })
const no = (error: string, status = 422): Respuesta<never> => ({ ok: false, error, status })

const HOY = hoyMadrid()
const ANIO = Number(HOY.slice(0, 4))
const MES = Number(HOY.slice(5, 7))
const SIG = MES === 12 ? { anio: ANIO + 1, mes: 1 } : { anio: ANIO, mes: MES + 1 }
const ruta = (anio: number, mes: number) => `familia/calendario?anio=${anio}&mes=${mes}`
const dia = (anio: number, mes: number, d: number) =>
  `${anio}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`

const ev = (id: string, fecha: string, c: Partial<EventoDelCalendario> = {}) => ({
  id,
  ambito: 'centro' as const,
  tipo: 'fiesta' as const,
  titulo: `Evento ${id}`,
  descripcion: null,
  lugar: null,
  fecha,
  fecha_fin: null,
  hora_inicio: null,
  hora_fin: null,
  requiere_confirmacion: true,
  estado: 'programado' as const,
  aula_id: null,
  nino_id: null,
  ...c,
})

/** Un mes de 28 días con un festivo el 6 y lo que se le pase de eventos. */
function mes(anio: number, m: number, eventos: EventoDelCalendario[] = []): CalendarioMes {
  return {
    anio,
    mes: m,
    dias: Array.from({ length: 28 }, (_, i) => ({
      fecha: dia(anio, m, i + 1),
      tipo: i + 1 === 6 ? ('festivo' as const) : ('lectivo' as const),
      observaciones: null,
    })),
    eventos,
  }
}

let get: Record<string, Respuesta<unknown> | Promise<Respuesta<unknown>>>
let post: Record<string, Respuesta<unknown>>
beforeEach(() => {
  mockPedir.mockReset()
  mockEmpujar.mockReset()
  get = {}
  post = {}
  mockPedir.mockImplementation(async (r, op) => {
    const x = (op?.metodo === 'POST' ? post : get)[r]
    return x ?? { ok: false, error: 'app.sin_red', status: 0 }
  })
})

describe('el mes', () => {
  it('pide el mes de hoy y pinta cada día con su tipo, la cabecera del mes y la leyenda', async () => {
    get[ruta(ANIO, MES)] = ok(mes(ANIO, MES))
    await render(<Calendario />)
    // La premisa: el primer día del mes está pintado.
    expect(await screen.findByTestId(`dia-${dia(ANIO, MES, 1)}`)).toBeTruthy()
    expect(mockPedir).toHaveBeenCalledWith(ruta(ANIO, MES))
    expect(screen.getByText(nombreDelMes(ANIO, MES, 'es'))).toBeTruthy()
    expect(screen.getByTestId(`dia-${dia(ANIO, MES, 6)}`).props.accessibilityLabel).toBe(
      `6 · ${es('calendario.tipos.festivo')}`
    )
    expect(screen.getByTestId(`dia-${dia(ANIO, MES, 7)}`).props.accessibilityLabel).toBe(
      `7 · ${es('calendario.tipos.lectivo')}`
    )
    expect(screen.getByText(es('calendario.leyenda.title'))).toBeTruthy()
    expect(screen.getByText(es('calendario.tipos.escuela_navidad'))).toBeTruthy()
  })

  it('tocar un día enseña sus eventos (también el de un rango que lo cruza), y tocar uno lo abre', async () => {
    get[ruta(ANIO, MES)] = ok(
      mes(ANIO, MES, [
        ev('a', dia(ANIO, MES, 10)),
        ev('b', dia(ANIO, MES, 9), { fecha_fin: dia(ANIO, MES, 11), estado: 'cancelado' }),
        ev('c', dia(ANIO, MES, 12)),
      ])
    )
    await render(<Calendario />)
    expect(await screen.findByTestId(`eventos-${dia(ANIO, MES, 10)}`)).toHaveTextContent('2')
    expect(screen.getByTestId(`eventos-${dia(ANIO, MES, 11)}`)).toHaveTextContent('1')
    expect(screen.queryByTestId(`eventos-${dia(ANIO, MES, 13)}`)).toBeNull()
    await fireEvent.press(screen.getByTestId(`dia-${dia(ANIO, MES, 10)}`))
    const lista = screen.getByTestId('eventos-del-dia')
    expect(within(lista).getByText('Evento a')).toBeTruthy()
    expect(within(lista).getByText('Evento b')).toBeTruthy()
    expect(within(lista).queryByText('Evento c')).toBeNull()
    await fireEvent.press(screen.getByTestId('evento-a'))
    expect(mockEmpujar).toHaveBeenCalledWith('/evento/a')
  })

  it('un día sin eventos lo dice', async () => {
    get[ruta(ANIO, MES)] = ok(mes(ANIO, MES))
    await render(<Calendario />)
    await fireEvent.press(await screen.findByTestId(`dia-${dia(ANIO, MES, 3)}`))
    expect(
      within(screen.getByTestId('eventos-del-dia')).getByText(
        es('eventos.calendario.sin_eventos_dia')
      )
    ).toBeTruthy()
  })

  it('al pasar de mes, mientras llega el nuevo, no se pinta el anterior; luego, el nuevo con sus eventos', async () => {
    get[ruta(ANIO, MES)] = ok(mes(ANIO, MES, [ev('viejo', dia(ANIO, MES, 2))]))
    let llega: (r: Respuesta<unknown>) => void = () => undefined
    get[ruta(SIG.anio, SIG.mes)] = new Promise((r) => (llega = r))
    await render(<Calendario />)
    expect(await screen.findByTestId(`dia-${dia(ANIO, MES, 1)}`)).toBeTruthy()
    await fireEvent.press(screen.getByText(es('calendario.selector.siguiente')))
    expect(mockPedir).toHaveBeenCalledWith(ruta(SIG.anio, SIG.mes))
    expect(screen.getByText(nombreDelMes(SIG.anio, SIG.mes, 'es'))).toBeTruthy()
    expect(screen.queryByTestId(`dia-${dia(ANIO, MES, 1)}`)).toBeNull()
    expect(screen.queryByTestId(`eventos-${dia(ANIO, MES, 2)}`)).toBeNull()
    llega(ok(mes(SIG.anio, SIG.mes, [ev('nuevo', dia(SIG.anio, SIG.mes, 5))])))
    expect(await screen.findByTestId(`dia-${dia(SIG.anio, SIG.mes, 1)}`)).toBeTruthy()
    expect(screen.getByTestId(`eventos-${dia(SIG.anio, SIG.mes, 5)}`)).toBeTruthy()
  })

  it('si el mes nuevo no se lee, lo dice con reintentar, y no enseña el anterior como si fuera él', async () => {
    get[ruta(ANIO, MES)] = ok(mes(ANIO, MES))
    get[ruta(SIG.anio, SIG.mes)] = no('common.lectura_fallida', 503)
    await render(<Calendario />)
    expect(await screen.findByTestId(`dia-${dia(ANIO, MES, 1)}`)).toBeTruthy()
    await fireEvent.press(screen.getByText(es('calendario.selector.siguiente')))
    expect(await screen.findByText(es('common.lectura_fallida'))).toBeTruthy()
    expect(screen.getByText(es('app.reintentar'))).toBeTruthy()
    expect(screen.queryByTestId(`dia-${dia(ANIO, MES, 1)}`)).toBeNull()
  })

  it('volver al mes anterior lo vuelve a pedir', async () => {
    const ANT = MES === 1 ? { anio: ANIO - 1, mes: 12 } : { anio: ANIO, mes: MES - 1 }
    get[ruta(ANIO, MES)] = ok(mes(ANIO, MES))
    get[ruta(ANT.anio, ANT.mes)] = ok(mes(ANT.anio, ANT.mes))
    await render(<Calendario />)
    expect(await screen.findByTestId(`dia-${dia(ANIO, MES, 1)}`)).toBeTruthy()
    await fireEvent.press(screen.getByText(es('calendario.selector.anterior')))
    expect(await screen.findByTestId(`dia-${dia(ANT.anio, ANT.mes, 1)}`)).toBeTruthy()
    expect(mockPedir).toHaveBeenCalledWith(ruta(ANT.anio, ANT.mes))
  })
})

const ID = 'ev-1'
const H1 = '00000000-0000-4000-8000-00000000b001'
const H2 = '00000000-0000-4000-8000-00000000b002'
const RUTA_EV = `familia/calendario/evento/${ID}`
function evento(c: Partial<EventoFamilia> = {}, e: Partial<EventoDelCalendario> = {}) {
  return {
    evento: ev(ID, HOY, { lugar: 'La granja', descripcion: 'Traer gorra', ...e }),
    roster: [
      { nino_id: H1, nino_nombre: 'Niño Demo 1', estado: 'pendiente' as const },
      { nino_id: H2, nino_nombre: 'Niño Demo 2', estado: 'confirmado' as const },
    ],
    confirmacionesLeidas: true,
    ventanaAbierta: true,
    ...c,
  }
}

describe('un evento', () => {
  it('pinta el evento y, por cada hijo por el que confirma, su estado y los dos botones', async () => {
    get[RUTA_EV] = ok(evento())
    await render(<Evento id={ID} />)
    expect(await screen.findByText(`Evento ${ID}`)).toBeTruthy()
    expect(screen.getByText(`${es('eventos.detalle.lugar')}: La granja`)).toBeTruthy()
    expect(screen.getByText('Traer gorra')).toBeTruthy()
    const roster = screen.getByTestId('evento-roster')
    expect(within(roster).getByText('Niño Demo 1')).toBeTruthy()
    expect(screen.getByTestId(`estado-${H1}`)).toHaveTextContent(
      es('eventos.estados_confirmacion.pendiente')
    )
    expect(screen.getByTestId(`estado-${H2}`)).toHaveTextContent(
      es('eventos.estados_confirmacion.confirmado')
    )
    // «Asiste» es también el texto del estado confirmado: los botones se cuentan por su papel.
    const boton = (n: string) => within(roster).getAllByRole('button', { name: n })
    expect(boton(es('eventos.acciones.confirmar'))).toHaveLength(2)
    expect(boton(es('eventos.acciones.rechazar'))).toHaveLength(2)
  })

  it('«Asiste» manda la confirmación de ese hijo, dice que se guardó y vuelve a leer el evento', async () => {
    get[RUTA_EV] = ok(evento())
    post[`${RUTA_EV}/confirmar`] = ok(undefined)
    await render(<Evento id={ID} />)
    const roster = await screen.findByTestId('evento-roster')
    await fireEvent.press(
      within(roster).getAllByRole('button', { name: es('eventos.acciones.confirmar') })[0]!
    )
    expect(await screen.findByText(es('eventos.acciones.confirmacion_guardada'))).toBeTruthy()
    expect(mockPedir).toHaveBeenCalledWith(`${RUTA_EV}/confirmar`, {
      metodo: 'POST',
      cuerpo: { nino_id: H1, estado: 'confirmado' },
    })
    expect(mockPedir.mock.calls.filter(([r, op]) => r === RUTA_EV && !op)).toHaveLength(2)
  })

  it('«No asiste» de otro hijo, y el «no» del servidor se dice con su clave, sin decir que se guardó', async () => {
    get[RUTA_EV] = ok(evento())
    post[`${RUTA_EV}/confirmar`] = no('eventos.errors.ventana_cerrada')
    await render(<Evento id={ID} />)
    const roster = await screen.findByTestId('evento-roster')
    await fireEvent.press(
      within(roster).getAllByRole('button', { name: es('eventos.acciones.rechazar') })[1]!
    )
    expect(await screen.findByText(es('eventos.errors.ventana_cerrada'))).toBeTruthy()
    expect(mockPedir).toHaveBeenCalledWith(`${RUTA_EV}/confirmar`, {
      metodo: 'POST',
      cuerpo: { nino_id: H2, estado: 'rechazado' },
    })
    expect(screen.queryByText(es('eventos.acciones.confirmacion_guardada'))).toBeNull()
  })

  it('con la ventana cerrada, sin botones y lo dice', async () => {
    get[RUTA_EV] = ok(evento({ ventanaAbierta: false }))
    await render(<Evento id={ID} />)
    const roster = await screen.findByTestId('evento-roster')
    expect(within(roster).getByText(es('eventos.detalle.ventana_cerrada'))).toBeTruthy()
    expect(within(roster).queryAllByRole('button')).toHaveLength(0)
  })

  it('cancelado: tachado con su etiqueta, sin botones ni aviso de ventana', async () => {
    get[RUTA_EV] = ok(evento({}, { estado: 'cancelado' }))
    await render(<Evento id={ID} />)
    const roster = await screen.findByTestId('evento-roster')
    expect(
      screen.getByText(`${es('eventos.tipos.fiesta')} · ${es('eventos.estados.cancelado')}`)
    ).toBeTruthy()
    expect(within(roster).queryAllByRole('button')).toHaveLength(0)
    expect(within(roster).queryByText(es('eventos.detalle.ventana_cerrada'))).toBeNull()
  })

  it('sin saber de qué niños es tutor legal, lo dice en vez de esconder el bloque', async () => {
    get[RUTA_EV] = ok(evento({ confirmacionesLeidas: false, roster: [] }))
    await render(<Evento id={ID} />)
    expect(await screen.findByTestId('confirmaciones-no-leidas')).toHaveTextContent(
      es('eventos.detalle.confirmaciones_no_leidas')
    )
    expect(screen.queryByTestId('evento-roster')).toBeNull()
  })

  it('sin confirmación pedida, ni el bloque ni el aviso', async () => {
    get[RUTA_EV] = ok(evento({ confirmacionesLeidas: false }, { requiere_confirmacion: false }))
    await render(<Evento id={ID} />)
    expect(await screen.findByText(`Evento ${ID}`)).toBeTruthy()
    expect(screen.queryByTestId('evento-roster')).toBeNull()
    expect(screen.queryByTestId('confirmaciones-no-leidas')).toBeNull()
  })

  it('lo que el servidor no abre (404) lo dice, con reintentar', async () => {
    get[RUTA_EV] = no('app.no_encontrado', 404)
    await render(<Evento id={ID} />)
    expect(await screen.findByText(es('app.no_encontrado'))).toBeTruthy()
    expect(screen.getByText(es('app.reintentar'))).toBeTruthy()
  })
})
