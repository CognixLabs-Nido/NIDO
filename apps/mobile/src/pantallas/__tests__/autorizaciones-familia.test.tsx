import {
  act,
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native'
import { Linking } from 'react-native'

import type { Respuesta } from '../../api/cliente'
import type {
  AutorizacionDetalle,
  DetalleDeAutorizacion,
  ListaDeAutorizaciones,
} from '../../api/familia'
import { formatear, type Valores } from '../../i18n/formatear'
import { texto } from '../../i18n/idioma'
import { Autorizacion } from '../Autorizacion'
import { Autorizaciones } from '../Autorizaciones'
import { CrearAutorizacion } from '../CrearAutorizacion'

// Autorizaciones de la familia (tramo 2 del PR 2): la lista y el detalle con la firma, con la misma lógica que
// `FirmarAutorizacionPanel` de la web. La API se simula por ruta y método; el lienzo es el svg real y solo la
// captura del PNG (nativa) se simula.

configure({ asyncUtilTimeout: 5000 })
jest.setTimeout(15_000)

const PNG = 'data:image/png;base64,iVBORw0KGgo='
const mockPedir = jest.fn<
  Promise<Respuesta<unknown>>,
  [string, { metodo?: string; cuerpo?: unknown }?]
>()
const mockEmpujar = jest.fn()
const mockReemplazar = jest.fn()

jest.mock('react-native-view-shot', () => ({
  captureRef: () => Promise.resolve('data:image/png;base64,iVBORw0KGgo='),
}))
jest.mock('../../sesion/Sesion', () => ({
  useSesion: () => ({
    pedirConSesion: mockPedir,
    base: 'https://nido.test',
    estado: { tipo: 'dentro', yo: { usuario: { nombre: 'Tutora Demo' } } },
  }),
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
  useRouter: () => ({ push: mockEmpujar, replace: mockReemplazar }),
  Redirect: () => null,
}))
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }))
const mockGaleria = jest.fn()
const mockCamara = jest.fn()
const mockPermisoCamara = jest.fn()
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: (...a: unknown[]) => mockGaleria(...a),
  launchCameraAsync: (...a: unknown[]) => mockCamara(...a),
  requestCameraPermissionsAsync: () => mockPermisoCamara(),
}))

const es = (c: string, v?: Valores) => formatear(texto('es', c), v)
const ok = <T,>(data: T): Respuesta<T> => ({ ok: true, data })

const ID = '00000000-0000-4000-8000-00000000a001'
const NINO = '00000000-0000-4000-8000-00000000b001'
const YO = '00000000-0000-4000-8000-00000000c001'
const RUTA = `familia/autorizaciones/${ID}`

/** GET por ruta; los POST, cada uno su respuesta (y se guardan para mirar el cuerpo). */
function api(
  get: Record<string, Respuesta<unknown>>,
  post: Record<string, Respuesta<unknown>> = {}
) {
  mockPedir.mockImplementation(async (ruta, op) => {
    const r = (op?.metodo === 'POST' ? post : get)[ruta]
    return r ?? { ok: false, error: 'app.sin_red', status: 0 }
  })
}
const posts = () => mockPedir.mock.calls.filter(([, op]) => op?.metodo === 'POST')
const gets = (ruta: string) =>
  mockPedir.mock.calls.filter(([r, op]) => r === ruta && op?.metodo !== 'POST')

const NINO_2 = '00000000-0000-4000-8000-00000000b002'
/** La lista, sin nada que crear salvo lo que se diga. */
function lista(cambios: Partial<ListaDeAutorizaciones> = {}): ListaDeAutorizaciones {
  return {
    autorizaciones: [],
    recogida: { plantillaDisponible: false, ninos: [], prefillPorNino: {} },
    medicacion: { plantillaDisponible: false, ninos: [] },
    ...cambios,
  }
}
const HIJOS = [
  { id: NINO, nombre: 'Niño Demo 1', apellidos: 'Pruebas' },
  { id: NINO_2, nombre: 'Niña Demo 2', apellidos: 'Pruebas' },
]

function detalle(
  cambios: Partial<AutorizacionDetalle> = {},
  decision: 'firmado' | null = null
): DetalleDeAutorizacion {
  return {
    autorizacion: {
      id: ID,
      tipo: 'salida',
      titulo: 'Excursión a la granja',
      texto: 'Autorizo la salida del día 12.',
      texto_version: '1',
      firmable: true,
      roster: [
        {
          nino_id: NINO,
          nino_nombre: 'Niño Demo 1',
          estado: decision ? 'firmado' : 'pendiente',
          firmantes: [
            { firmante_id: YO, firmante_nombre: 'Tutora Demo', decision, firmado_at: null },
          ],
        },
      ],
      ...cambios,
    },
    administraciones: [],
    usuarioId: YO,
    nombre: 'Tutora Demo',
  }
}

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
})

describe('La lista de autorizaciones', () => {
  it('con dato: tipo, título y estado; tocar abre el detalle', async () => {
    api({
      'familia/autorizaciones': ok(
        lista({
          autorizaciones: [
            {
              id: ID,
              tipo: 'recogida',
              titulo: 'Recogida de Niño Demo 1',
              vigencia_desde: null,
              vigencia_hasta: null,
              created_at: '2026-12-30T10:00:00Z',
              estado_firma: 'pendiente',
            },
          ],
        })
      ),
    })
    await render(<Autorizaciones />)
    expect(await screen.findByText('Recogida de Niño Demo 1')).toBeTruthy()
    expect(screen.getByText(es('autorizaciones.tipo.recogida'))).toBeTruthy()
    expect(screen.getByText(es('autorizaciones.estado_firma.pendiente'))).toBeTruthy()
    await fireEvent.press(screen.getByText('Recogida de Niño Demo 1'))
    expect(mockEmpujar).toHaveBeenCalledWith(`/autorizacion/${ID}`)
  })

  it('vacía: lo dice', async () => {
    api({ 'familia/autorizaciones': ok(lista()) })
    await render(<Autorizaciones />)
    expect(await screen.findByText(es('autorizaciones.lista.vacia_familia'))).toBeTruthy()
  })

  it('no se pudo leer: el error y reintentar, nunca «no hay»', async () => {
    api({ 'familia/autorizaciones': { ok: false, error: 'common.lectura_fallida', status: 503 } })
    await render(<Autorizaciones />)
    expect(await screen.findByText(es('common.lectura_fallida'))).toBeTruthy()
    expect(screen.getByText(es('app.reintentar'))).toBeTruthy()
    expect(screen.queryByText(es('autorizaciones.lista.vacia_familia'))).toBeNull()
  })
})

describe('El detalle y la firma', () => {
  it('firma: casilla, nombre y trazo; manda el PNG al POST de firmar y vuelve a leer', async () => {
    api({ [RUTA]: ok(detalle()) }, { [`${RUTA}/firmar`]: ok({ firma_id: 'f1' }) })
    await render(<Autorizacion id={ID} />)
    expect(await screen.findByText('Autorizo la salida del día 12.')).toBeTruthy()
    expect(gets(RUTA)).toHaveLength(1)
    await fireEvent(screen.getByTestId('firma-confirmo'), 'valueChange', true)
    await trazar()
    await fireEvent.press(screen.getByText(es('autorizaciones.acciones.firmar')))
    expect(await screen.findByText(es('autorizaciones.acciones.firmada_toast'))).toBeTruthy()
    expect(posts()).toHaveLength(1)
    const [ruta, op] = posts()[0]!
    expect(ruta).toBe(`${RUTA}/firmar`)
    expect(op?.cuerpo).toEqual({
      nino_id: NINO,
      nombre_tecleado: 'Tutora Demo',
      firma_imagen: PNG,
    })
    await waitFor(() => expect(gets(RUTA)).toHaveLength(2))
  })

  it('sin la casilla no manda nada y lo dice', async () => {
    api({ [RUTA]: ok(detalle()) })
    await render(<Autorizacion id={ID} />)
    await fireEvent.press(await screen.findByText(es('autorizaciones.acciones.firmar')))
    expect(screen.getByText(es('autorizaciones.errors.confirma_requerido'))).toBeTruthy()
    expect(posts()).toHaveLength(0)
  })

  it('sin trazo no manda nada y lo dice', async () => {
    api({ [RUTA]: ok(detalle()) })
    await render(<Autorizacion id={ID} />)
    await fireEvent(await screen.findByTestId('firma-confirmo'), 'valueChange', true)
    await fireEvent.press(screen.getByText(es('autorizaciones.acciones.firmar')))
    expect(screen.getByText(es('autorizaciones.validation.firma_requerida'))).toBeTruthy()
    expect(posts()).toHaveLength(0)
  })

  it('el error de la acción (422) se enseña con su texto', async () => {
    api(
      { [RUTA]: ok(detalle()) },
      {
        [`${RUTA}/firmar`]: {
          ok: false,
          error: 'autorizaciones.errors.nombre_no_coincide',
          status: 422,
        },
      }
    )
    await render(<Autorizacion id={ID} />)
    await fireEvent(await screen.findByTestId('firma-confirmo'), 'valueChange', true)
    await trazar()
    await fireEvent.press(screen.getByText(es('autorizaciones.acciones.firmar')))
    expect(await screen.findByText(es('autorizaciones.errors.nombre_no_coincide'))).toBeTruthy()
    expect(screen.queryByText(es('autorizaciones.acciones.firmada_toast'))).toBeNull()
  })

  it('rechazar manda el POST de rechazar con el niño', async () => {
    api({ [RUTA]: ok(detalle()) }, { [`${RUTA}/rechazar`]: ok({ firma_id: 'f2' }) })
    await render(<Autorizacion id={ID} />)
    await fireEvent.press(await screen.findByText(es('autorizaciones.acciones.rechazar')))
    expect(await screen.findByText(es('autorizaciones.acciones.rechazada_toast'))).toBeTruthy()
    expect(posts()[0]).toEqual([`${RUTA}/rechazar`, { metodo: 'POST', cuerpo: { nino_id: NINO } }])
  })

  it('recogida: la lista de personas va en la firma', async () => {
    api(
      { [RUTA]: ok(detalle({ tipo: 'recogida', personas_vigentes: [] })) },
      { [`${RUTA}/firmar`]: ok({ firma_id: 'f3' }) }
    )
    await render(<Autorizacion id={ID} />)
    expect(await screen.findByText(es('autorizaciones.recogida.dni_aviso'))).toBeTruthy()
    await fireEvent.changeText(
      screen.getByLabelText(es('autorizaciones.recogida.nombre')),
      'Abuela Demo'
    )
    await fireEvent.changeText(
      screen.getByLabelText(es('autorizaciones.recogida.dni')),
      '12345678Z'
    )
    await fireEvent(screen.getByTestId('firma-confirmo'), 'valueChange', true)
    await trazar()
    await fireEvent.press(screen.getByText(es('autorizaciones.acciones.firmar')))
    expect(await screen.findByText(es('autorizaciones.acciones.firmada_toast'))).toBeTruthy()
    expect(posts()[0]![1]?.cuerpo).toEqual({
      nino_id: NINO,
      nombre_tecleado: 'Tutora Demo',
      firma_imagen: PNG,
      personas: [{ nombre: 'Abuela Demo', dni: '12345678Z', parentesco: '' }],
      adjuntos: [],
    })
  })

  it('recogida sin personas no se firma', async () => {
    api({ [RUTA]: ok(detalle({ tipo: 'recogida', personas_vigentes: [] })) })
    await render(<Autorizacion id={ID} />)
    await fireEvent(await screen.findByTestId('firma-confirmo'), 'valueChange', true)
    await trazar()
    await fireEvent.press(screen.getByText(es('autorizaciones.acciones.firmar')))
    expect(screen.getByText(es('autorizaciones.validation.personas_vacio'))).toBeTruthy()
    expect(posts()).toHaveLength(0)
  })

  it('recogida firmada: se puede revocar', async () => {
    const personas = [{ nombre: 'Abuela Demo', dni: '12345678Z' }]
    api(
      { [RUTA]: ok(detalle({ tipo: 'recogida', personas_vigentes: personas }, 'firmado')) },
      { [`${RUTA}/revocar`]: ok({ firma_id: 'f4' }) }
    )
    await render(<Autorizacion id={ID} />)
    expect(await screen.findByText(es('autorizaciones.firma.ya_firmado'))).toBeTruthy()
    expect(screen.getByText('Abuela Demo · 12345678Z')).toBeTruthy()
    await fireEvent.press(screen.getByText(es('autorizaciones.acciones.revocar')))
    expect(await screen.findByText(es('autorizaciones.acciones.revocada_toast'))).toBeTruthy()
    expect(posts()[0]).toEqual([`${RUTA}/revocar`, { metodo: 'POST', cuerpo: { nino_id: NINO } }])
  })

  it('recogida con la foto del DNI: su miniatura junto a SU persona, y tocarla abre la foto entera', async () => {
    const abrir = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined)
    const personas = [
      { nombre: 'Abuela Demo', dni: '12345678Z' },
      { nombre: 'Tío Demo', dni: '87654321X' },
    ]
    const adjuntos_recogida = [
      {
        dni: '12345678Z',
        url: 'https://nido.test/dni.jpg',
        urlMiniatura: 'https://nido.test/dni-min.jpg',
      },
    ]
    api({
      [RUTA]: ok(
        detalle({ tipo: 'recogida', personas_vigentes: personas, adjuntos_recogida }, 'firmado')
      ),
    })
    await render(<Autorizacion id={ID} />)
    expect(await screen.findByText('Tío Demo · 87654321X')).toBeTruthy()
    // Una sola miniatura: el tío no tiene foto. Y está en la fila de la abuela, no en la del tío.
    const fotos = screen.getAllByTestId('recogida-dni-foto')
    expect(fotos).toHaveLength(1)
    const fila = fotos[0].parent!
    expect(within(fila).getByText('Abuela Demo · 12345678Z')).toBeTruthy()
    expect(within(fila).queryByText('Tío Demo · 87654321X')).toBeNull()
    const img = within(fotos[0]).getByLabelText(es('autorizaciones.recogida.dni_foto'))
    expect(img.props.source).toEqual({ uri: 'https://nido.test/dni-min.jpg' })
    await fireEvent.press(fotos[0])
    expect(abrir).toHaveBeenCalledWith('https://nido.test/dni.jpg')
    abrir.mockRestore()
  })

  it('una salida firmada no se revoca desde aquí: se contacta con el centro', async () => {
    api({ [RUTA]: ok(detalle({}, 'firmado')) })
    await render(<Autorizacion id={ID} />)
    expect(await screen.findByText(es('autorizaciones.firma.revocar_contactar'))).toBeTruthy()
    expect(screen.queryByText(es('autorizaciones.acciones.revocar'))).toBeNull()
  })

  it('no firmable: lo dice y no ofrece firmar', async () => {
    api({ [RUTA]: ok(detalle({ firmable: false })) })
    await render(<Autorizacion id={ID} />)
    expect(await screen.findByText(es('autorizaciones.firma.no_firmable'))).toBeTruthy()
    expect(screen.queryByText(es('autorizaciones.acciones.firmar'))).toBeNull()
  })

  it('recogida revocada: avisa de que nadie está autorizado, no «aún sin firmar»', async () => {
    api({
      [RUTA]: ok(
        detalle({ tipo: 'recogida', personas_vigentes: [], estado_firma_nino: 'revocado' })
      ),
    })
    await render(<Autorizacion id={ID} />)
    expect(
      await screen.findByText(es('autorizaciones.recogida.sin_vigencia_revocado'))
    ).toBeTruthy()
    expect(screen.queryByText(es('autorizaciones.recogida.sin_firmar'))).toBeNull()
  })

  it('medicación: firma los datos vigentes', async () => {
    const medicacion = {
      medicamento: 'Paracetamol',
      dosis: '5 ml',
      pauta: 'cada 8 h',
      fecha_inicio: '2026-01-01',
      fecha_fin: '2099-12-31',
    }
    api(
      { [RUTA]: ok(detalle({ tipo: 'medicacion', medicacion_vigente: medicacion })) },
      { [`${RUTA}/firmar`]: ok({ firma_id: 'f5' }) }
    )
    await render(<Autorizacion id={ID} />)
    expect(await screen.findByText(es('autorizaciones.medicacion.estado_vigente'))).toBeTruthy()
    expect(screen.getByText(es('autorizaciones.administracion.vacio'))).toBeTruthy()
    await fireEvent(screen.getByTestId('firma-confirmo'), 'valueChange', true)
    await trazar()
    await fireEvent.press(screen.getByText(es('autorizaciones.acciones.firmar')))
    expect(await screen.findByText(es('autorizaciones.acciones.firmada_toast'))).toBeTruthy()
    expect(posts()[0]![1]?.cuerpo).toEqual({
      nino_id: NINO,
      nombre_tecleado: 'Tutora Demo',
      firma_imagen: PNG,
      medicacion,
    })
  })

  it('el texto PENDIENTE no se enseña como texto', async () => {
    api({ [RUTA]: ok(detalle({ texto: 'PENDIENTE' })) })
    await render(<Autorizacion id={ID} />)
    expect(await screen.findByText(es('autorizaciones.detalle.texto_pendiente'))).toBeTruthy()
    expect(screen.queryByText('PENDIENTE')).toBeNull()
  })

  it('no encontrada (404 de la API): el error, sin panel de firma', async () => {
    api({ [RUTA]: { ok: false, error: 'app.no_encontrado', status: 404 } })
    await render(<Autorizacion id={ID} />)
    expect(await screen.findByText(es('app.no_encontrado'))).toBeTruthy()
    expect(screen.queryByText(es('autorizaciones.detalle.tu_firma'))).toBeNull()
  })
})

describe('Crear una recogida o una medicación', () => {
  it('la lista ofrece crear solo lo que tiene formato publicado y algún hijo; tocar abre la pantalla de crear', async () => {
    api({
      'familia/autorizaciones': ok(
        lista({
          recogida: { plantillaDisponible: true, ninos: HIJOS, prefillPorNino: {} },
          // Formato publicado pero sin hijos en el centro: no se ofrece.
          medicacion: { plantillaDisponible: true, ninos: [] },
        })
      ),
    })
    await render(<Autorizaciones />)
    expect(await screen.findByText(es('autorizaciones.recogida.crear'))).toBeTruthy()
    expect(screen.queryByText(es('autorizaciones.medicacion.crear'))).toBeNull()
    await fireEvent.press(screen.getByText(es('autorizaciones.recogida.crear')))
    expect(mockEmpujar).toHaveBeenCalledWith('/autorizar/recogida')
  })

  it('medicación: elige el niño, rellena, confirma y traza; manda la acción de la web y abre la creada', async () => {
    const CREADA = '00000000-0000-4000-8000-00000000a009'
    api(
      {
        'familia/autorizaciones': ok(
          lista({ medicacion: { plantillaDisponible: true, ninos: HIJOS } })
        ),
      },
      { 'familia/autorizaciones/medicacion': ok({ autorizacion_id: CREADA, firma_id: 'f9' }) }
    )
    await render(<CrearAutorizacion tipo="medicacion" />)
    await fireEvent.press(await screen.findByText('Niña Demo 2 Pruebas'))
    await fireEvent.changeText(
      screen.getByLabelText(es('autorizaciones.medicacion.medicamento')),
      'Apiretal'
    )
    await fireEvent.changeText(screen.getByLabelText(es('autorizaciones.medicacion.dosis')), '5 ml')
    await fireEvent.changeText(
      screen.getByLabelText(es('autorizaciones.medicacion.pauta')),
      'cada 8 h'
    )
    await fireEvent.changeText(
      screen.getByLabelText(es('autorizaciones.medicacion.fecha_fin')),
      '2099-01-08'
    )
    await fireEvent(screen.getByTestId('firma-confirmo'), 'valueChange', true)
    await trazar()
    await fireEvent.press(screen.getByText(es('autorizaciones.acciones.firmar')))
    await waitFor(() => expect(mockReemplazar).toHaveBeenCalledWith(`/autorizacion/${CREADA}`))
    const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())
    expect(posts()).toEqual([
      [
        'familia/autorizaciones/medicacion',
        {
          metodo: 'POST',
          cuerpo: {
            nino_id: NINO_2,
            nombre_tecleado: 'Tutora Demo',
            firma_imagen: PNG,
            comentario: null,
            medicacion: {
              medicamento: 'Apiretal',
              dosis: '5 ml',
              via: '',
              pauta: 'cada 8 h',
              fecha_inicio: hoy,
              fecha_fin: '2099-01-08',
            },
          },
        },
      ],
    ])
  })

  it('medicación sin pauta no se manda y lo dice', async () => {
    api({
      'familia/autorizaciones': ok(
        lista({ medicacion: { plantillaDisponible: true, ninos: [HIJOS[0]!] } })
      ),
    })
    await render(<CrearAutorizacion tipo="medicacion" />)
    await fireEvent.changeText(
      await screen.findByLabelText(es('autorizaciones.medicacion.medicamento')),
      'Apiretal'
    )
    await fireEvent.changeText(screen.getByLabelText(es('autorizaciones.medicacion.dosis')), '5 ml')
    await fireEvent.press(screen.getByText(es('autorizaciones.acciones.firmar')))
    expect(
      await screen.findByText(es('autorizaciones.validation.med_campos_requeridos'))
    ).toBeTruthy()
    expect(posts()).toHaveLength(0)
  })

  it('recogida: con un solo hijo, su lista habitual ya escrita; sin modalidad no se manda', async () => {
    const habitual = [{ nombre: 'Abuela Demo', dni: '12345678Z', parentesco: 'abuela' }]
    api(
      {
        'familia/autorizaciones': ok(
          lista({
            recogida: {
              plantillaDisponible: true,
              ninos: [HIJOS[0]!],
              prefillPorNino: { [NINO]: habitual },
            },
          })
        ),
      },
      { 'familia/autorizaciones/recogida': ok({ autorizacion_id: ID, firma_id: 'f1' }) }
    )
    await render(<CrearAutorizacion tipo="recogida" />)
    expect(await screen.findByDisplayValue('Abuela Demo')).toBeTruthy()
    await fireEvent(screen.getByTestId('firma-confirmo'), 'valueChange', true)
    await trazar()
    await fireEvent.press(screen.getByText(es('autorizaciones.acciones.firmar')))
    expect(
      await screen.findByText(es('autorizaciones.validation.modalidad_requerida'))
    ).toBeTruthy()
    expect(posts()).toHaveLength(0)

    await fireEvent.press(screen.getByText(es('autorizaciones.recogida.modalidad_puntual')))
    await fireEvent.press(screen.getByText(es('autorizaciones.acciones.firmar')))
    await waitFor(() => expect(mockReemplazar).toHaveBeenCalledWith(`/autorizacion/${ID}`))
    expect(posts()).toEqual([
      [
        'familia/autorizaciones/recogida',
        {
          metodo: 'POST',
          cuerpo: {
            nino_id: NINO,
            nombre_tecleado: 'Tutora Demo',
            firma_imagen: PNG,
            comentario: null,
            modalidad: 'puntual',
            personas: habitual,
            adjuntos: [],
          },
        },
      ],
    ])
  })

  it('el no de la acción (422) se enseña con su texto y no se sale de la pantalla', async () => {
    api(
      {
        'familia/autorizaciones': ok(
          lista({ recogida: { plantillaDisponible: true, ninos: [HIJOS[0]!], prefillPorNino: {} } })
        ),
      },
      {
        'familia/autorizaciones/recogida': {
          ok: false,
          error: 'autorizaciones.errors.nombre_no_coincide',
          status: 422,
        },
      }
    )
    await render(<CrearAutorizacion tipo="recogida" />)
    await fireEvent.press(await screen.findByText(es('autorizaciones.recogida.modalidad_habitual')))
    await fireEvent.changeText(
      screen.getByLabelText(es('autorizaciones.recogida.nombre')),
      'Tío Demo'
    )
    await fireEvent.changeText(
      screen.getByLabelText(es('autorizaciones.recogida.dni')),
      '87654321X'
    )
    await fireEvent(screen.getByTestId('firma-confirmo'), 'valueChange', true)
    await trazar()
    await fireEvent.press(screen.getByText(es('autorizaciones.acciones.firmar')))
    expect(await screen.findByText(es('autorizaciones.errors.nombre_no_coincide'))).toBeTruthy()
    expect(posts()).toHaveLength(1)
    expect(mockReemplazar).not.toHaveBeenCalled()
  })

  it('sin formato publicado: lo dice, sin formulario', async () => {
    api({ 'familia/autorizaciones': ok(lista()) })
    await render(<CrearAutorizacion tipo="medicacion" />)
    expect(
      await screen.findByText(es('autorizaciones.errors.medicacion_sin_plantilla'))
    ).toBeTruthy()
    expect(screen.queryByText(es('autorizaciones.acciones.firmar'))).toBeNull()
  })
})

describe('La foto del DNI de la recogida', () => {
  const SUBIR = 'familia/autorizaciones/recogida/dni'
  const CENTRO = '00000000-0000-4000-8000-00000000d001'
  const elegida = {
    canceled: false,
    assets: [
      { uri: 'file:///cache/dni-abuela.jpg', fileName: 'dni-abuela.jpg', mimeType: 'image/jpeg' },
    ],
  }
  const subida = (nino: string) => ({
    bucket: 'recogida-adjuntos',
    path: `${CENTRO}/${nino}/abuela`,
    hash: 'a'.repeat(64),
    url: 'https://firmada.test/abuela',
    urlMiniatura: 'https://firmada.test/abuela-mini',
  })
  const ABUELA = { nombre: 'Abuela Demo', dni: '12345678Z', parentesco: 'abuela' }
  const TIO = { nombre: 'Tío Demo', dni: '87654321X', parentesco: 'tío' }

  beforeEach(() => {
    mockGaleria.mockReset()
    mockCamara.mockReset()
    mockPermisoCamara.mockReset()
  })
  afterEach(() => jest.restoreAllMocks())

  /** La fila del editor de UNA persona: la caja que tiene su nombre escrito. */
  async function filaDe(nombre: string) {
    const entrada = await screen.findByDisplayValue(nombre)
    let nodo = entrada.parent
    while (nodo && within(nodo).queryAllByLabelText(es('autorizaciones.recogida.dni')).length === 0)
      nodo = nodo.parent
    return within(nodo!)
  }

  it('de la galería: se sube con el niño, se ve, y al firmar va atada al DNI de SU persona', async () => {
    const anadir = jest.spyOn(FormData.prototype, 'append')
    mockGaleria.mockResolvedValue(elegida)
    api(
      { [RUTA]: ok(detalle({ tipo: 'recogida', personas_vigentes: [ABUELA, TIO] })) },
      { [SUBIR]: ok(subida(NINO)), [`${RUTA}/firmar`]: ok({ firma_id: 'f9' }) }
    )
    await render(<Autorizacion id={ID} />)
    const abuela = await filaDe('Abuela Demo')
    // Premisa: cada persona tiene su botón, y aún no hay ninguna foto.
    expect(screen.getAllByText(es('autorizaciones.recogida.dni_foto_subir'))).toHaveLength(2)
    expect(screen.queryByTestId('dni-foto-subida')).toBeNull()
    await fireEvent.press(abuela.getByText(es('autorizaciones.recogida.dni_foto_subir')))
    expect(await abuela.findByTestId('dni-foto-subida')).toBeTruthy()
    expect(abuela.getByTestId('dni-foto-subida').props.source).toEqual({
      uri: 'https://firmada.test/abuela-mini',
    })
    expect(screen.getAllByTestId('dni-foto-subida')).toHaveLength(1)
    expect(posts()[0]![0]).toBe(SUBIR)
    expect(posts()[0]![1]?.cuerpo).toBeInstanceOf(FormData)
    expect(anadir.mock.calls).toEqual([
      ['file', { uri: 'file:///cache/dni-abuela.jpg', name: 'dni-abuela.jpg', type: 'image/jpeg' }],
      ['nino_id', NINO],
    ])

    await fireEvent(screen.getByTestId('firma-confirmo'), 'valueChange', true)
    await trazar()
    await fireEvent.press(screen.getByText(es('autorizaciones.acciones.firmar')))
    expect(await screen.findByText(es('autorizaciones.acciones.firmada_toast'))).toBeTruthy()
    expect(posts()[1]).toEqual([
      `${RUTA}/firmar`,
      {
        metodo: 'POST',
        cuerpo: {
          nino_id: NINO,
          nombre_tecleado: 'Tutora Demo',
          firma_imagen: PNG,
          personas: [ABUELA, TIO],
          adjuntos: [
            {
              bucket: 'recogida-adjuntos',
              path: `${CENTRO}/${NINO}/abuela`,
              hash: 'a'.repeat(64),
              metadata: { tipo: 'dni_recogida', dni: '12345678Z' },
            },
          ],
        },
      },
    ])
  })

  it('quitada antes de firmar, no se firma', async () => {
    mockGaleria.mockResolvedValue(elegida)
    api(
      { [RUTA]: ok(detalle({ tipo: 'recogida', personas_vigentes: [ABUELA] })) },
      { [SUBIR]: ok(subida(NINO)), [`${RUTA}/firmar`]: ok({ firma_id: 'f9' }) }
    )
    await render(<Autorizacion id={ID} />)
    await fireEvent.press(await screen.findByText(es('autorizaciones.recogida.dni_foto_subir')))
    expect(await screen.findByTestId('dni-foto-subida')).toBeTruthy()
    await fireEvent.press(screen.getByText(es('autorizaciones.recogida.dni_foto_quitar')))
    expect(screen.queryByTestId('dni-foto-subida')).toBeNull()
    await fireEvent(screen.getByTestId('firma-confirmo'), 'valueChange', true)
    await trazar()
    await fireEvent.press(screen.getByText(es('autorizaciones.acciones.firmar')))
    expect(await screen.findByText(es('autorizaciones.acciones.firmada_toast'))).toBeTruthy()
    expect(posts()[1]![1]?.cuerpo).toMatchObject({ personas: [ABUELA], adjuntos: [] })
  })

  it('la cámara sin permiso: lo dice y no abre la cámara ni sube nada', async () => {
    mockPermisoCamara.mockResolvedValue({ granted: false })
    api({ [RUTA]: ok(detalle({ tipo: 'recogida', personas_vigentes: [ABUELA] })) })
    await render(<Autorizacion id={ID} />)
    await fireEvent.press(await screen.findByText(es('app.firma.dni_camara')))
    expect(await screen.findByText(es('app.firma.dni_camara_sin_permiso'))).toBeTruthy()
    expect(mockPermisoCamara).toHaveBeenCalledTimes(1)
    expect(mockCamara).not.toHaveBeenCalled()
    expect(posts()).toHaveLength(0)
  })

  it('con permiso, la cámara hace la foto y se sube', async () => {
    mockPermisoCamara.mockResolvedValue({ granted: true })
    mockCamara.mockResolvedValue(elegida)
    api(
      { [RUTA]: ok(detalle({ tipo: 'recogida', personas_vigentes: [ABUELA] })) },
      { [SUBIR]: ok(subida(NINO)) }
    )
    await render(<Autorizacion id={ID} />)
    await fireEvent.press(await screen.findByText(es('app.firma.dni_camara')))
    expect(await screen.findByTestId('dni-foto-subida')).toBeTruthy()
    expect(mockCamara).toHaveBeenCalledTimes(1)
    expect(mockGaleria).not.toHaveBeenCalled()
    expect(posts().map(([r]) => r)).toEqual([SUBIR])
  })

  it('si el servidor la rechaza: su texto, sin foto, y se puede volver a intentar', async () => {
    mockGaleria.mockResolvedValue(elegida)
    api(
      { [RUTA]: ok(detalle({ tipo: 'recogida', personas_vigentes: [ABUELA] })) },
      { [SUBIR]: { ok: false, error: 'fotos.validation.tamano_max', status: 400 } }
    )
    await render(<Autorizacion id={ID} />)
    await fireEvent.press(await screen.findByText(es('autorizaciones.recogida.dni_foto_subir')))
    expect(await screen.findByText(es('fotos.validation.tamano_max'))).toBeTruthy()
    expect(screen.queryByTestId('dni-foto-subida')).toBeNull()
    expect(screen.getByText(es('autorizaciones.recogida.dni_foto_subir'))).toBeTruthy()
  })

  it('cancelar la galería no sube nada', async () => {
    mockGaleria.mockResolvedValue({ canceled: true, assets: null })
    api({ [RUTA]: ok(detalle({ tipo: 'recogida', personas_vigentes: [ABUELA] })) })
    await render(<Autorizacion id={ID} />)
    await fireEvent.press(await screen.findByText(es('autorizaciones.recogida.dni_foto_subir')))
    await waitFor(() => expect(mockGaleria).toHaveBeenCalledTimes(1))
    expect(posts()).toHaveLength(0)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('al crear: sin niño elegido no se ofrece; elegido, se sube con él; cambiar de niño la quita', async () => {
    const anadir = jest.spyOn(FormData.prototype, 'append')
    mockGaleria.mockResolvedValue(elegida)
    api(
      {
        'familia/autorizaciones': ok(
          lista({
            recogida: {
              plantillaDisponible: true,
              ninos: HIJOS,
              prefillPorNino: { [NINO]: [ABUELA], [NINO_2]: [ABUELA] },
            },
          })
        ),
      },
      {
        [SUBIR]: ok(subida(NINO)),
        'familia/autorizaciones/recogida': ok({ autorizacion_id: ID, firma_id: 'f1' }),
      }
    )
    await render(<CrearAutorizacion tipo="recogida" />)
    // Premisa: con dos hijos y ninguno elegido, el editor está y la foto no.
    expect(await screen.findByLabelText(es('autorizaciones.recogida.dni'))).toBeTruthy()
    expect(screen.queryByText(es('autorizaciones.recogida.dni_foto_subir'))).toBeNull()

    await fireEvent.press(screen.getByText('Niño Demo 1 Pruebas'))
    await fireEvent.press(await screen.findByText(es('autorizaciones.recogida.dni_foto_subir')))
    expect(await screen.findByTestId('dni-foto-subida')).toBeTruthy()
    expect(anadir.mock.calls).toContainEqual(['nino_id', NINO])

    await fireEvent.press(screen.getByText('Niña Demo 2 Pruebas'))
    expect(screen.queryByTestId('dni-foto-subida')).toBeNull()
    await fireEvent.press(screen.getByText(es('autorizaciones.recogida.modalidad_habitual')))
    await fireEvent(screen.getByTestId('firma-confirmo'), 'valueChange', true)
    await trazar()
    await fireEvent.press(screen.getByText(es('autorizaciones.acciones.firmar')))
    await waitFor(() => expect(mockReemplazar).toHaveBeenCalledWith(`/autorizacion/${ID}`))
    expect(posts()[1]![1]?.cuerpo).toMatchObject({
      nino_id: NINO_2,
      personas: [ABUELA],
      adjuntos: [],
    })
  })
})
