import { act, fireEvent, render, screen } from '@testing-library/react-native'

import { formatear } from '../../i18n/formatear'
import { texto } from '../../i18n/idioma'
import { Firma } from '../Firma'

// La firma con el dedo (spec app-movil-familia.md, comportamiento 4). El lienzo es el react-native-svg DE VERDAD
// (un módulo que se pinta: lo que se cae sin declararlo lo caza un test que pinta, no el build). La captura,
// react-native-view-shot, es nativa: se simula, y es lo único simulado.

const mockCaptura = jest.fn<Promise<string>, unknown[]>()
jest.mock('react-native-view-shot', () => ({
  captureRef: (...args: unknown[]) => mockCaptura(...args),
}))
jest.mock('../../i18n/Idioma', () => {
  const { formatear: f } =
    jest.requireActual<typeof import('../../i18n/formatear')>('../../i18n/formatear')
  const { texto: tx } = jest.requireActual<typeof import('../../i18n/idioma')>('../../i18n/idioma')
  return {
    useIdioma: () => ({ idioma: 'es', t: (c: string) => f(tx('es', c)) }),
  }
})

const es = (c: string) => formatear(texto('es', c))
const PNG = 'data:image/png;base64,iVBORw0KGgo='

/** Un toque del responder con la historia que lee PanResponder. */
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

/** Un trazo: el dedo baja, se mueve y se levanta. */
async function trazar() {
  const lienzo = screen.getByTestId('firma-lienzo')
  await fireEvent(lienzo, 'responderGrant', toque(10, 10, 1))
  await fireEvent(lienzo, 'responderMove', toque(40, 30, 2))
  await fireEvent(lienzo, 'responderMove', toque(80, 20, 3))
  await fireEvent(lienzo, 'responderRelease', toque(80, 20, 4))
}

/** Lo que pasa tras levantar el dedo: el efecto espera un fotograma y la captura es una promesa. */
async function dejarCapturar() {
  await act(async () => {
    jest.runOnlyPendingTimers()
    await Promise.resolve()
    await Promise.resolve()
  })
}

beforeEach(() => {
  jest.useFakeTimers()
  mockCaptura.mockReset()
})
afterEach(() => jest.useRealTimers())

describe('Firma con el dedo', () => {
  it('vacía: el lienzo del svg real está, sin trazos, con su ayuda; nada se ha mandado', async () => {
    const onChange = jest.fn()
    await render(<Firma onChange={onChange} />)
    expect(screen.getByTestId('firma-svg')).toBeTruthy()
    expect(screen.getByLabelText(es('autorizaciones.firma.aria_pad'))).toBeTruthy()
    expect(screen.getByText(es('autorizaciones.firma.pad_ayuda'))).toBeTruthy()
    expect(screen.queryAllByTestId('firma-trazo')).toHaveLength(0)
    expect(onChange).not.toHaveBeenCalled()
    expect(mockCaptura).not.toHaveBeenCalled()
  })

  it('un trazo se pinta como un Path del svg y, al levantar el dedo, sale el PNG en data URL', async () => {
    mockCaptura.mockResolvedValue(PNG)
    const onChange = jest.fn()
    const onDibujando = jest.fn()
    await render(<Firma onChange={onChange} onDibujando={onDibujando} />)
    await trazar()
    expect(onDibujando.mock.calls).toEqual([[true], [false]])
    const trazos = screen.queryAllByTestId('firma-trazo')
    expect(trazos.length).toBeGreaterThan(0)
    expect(trazos[0]!.props.d).toBe('M 10.0 10.0 L 40.0 30.0 L 80.0 20.0')
    await dejarCapturar()
    expect(mockCaptura).toHaveBeenCalledWith(expect.anything(), {
      format: 'png',
      result: 'data-uri',
    })
    expect(onChange).toHaveBeenLastCalledWith(PNG)
  })

  it('«Borrar» quita los trazos y manda null', async () => {
    mockCaptura.mockResolvedValue(PNG)
    const onChange = jest.fn()
    await render(<Firma onChange={onChange} />)
    await trazar()
    await dejarCapturar()
    expect(onChange).toHaveBeenLastCalledWith(PNG)
    await fireEvent.press(screen.getByText(es('autorizaciones.firma.borrar')))
    expect(onChange).toHaveBeenLastCalledWith(null)
    expect(screen.queryAllByTestId('firma-trazo')).toHaveLength(0)
  })

  it('si la captura falla, no hay firma y lo dice con su texto, no con «dibuja tu firma»', async () => {
    mockCaptura.mockRejectedValue(new Error('sin vista'))
    const onChange = jest.fn()
    await render(<Firma onChange={onChange} />)
    await trazar()
    await dejarCapturar()
    expect(onChange).toHaveBeenLastCalledWith(null)
    expect(screen.getByText(es('app.firma.no_capturada'))).toBeTruthy()
    expect(screen.queryByText(es('autorizaciones.firma.pad_ayuda'))).toBeNull()
  })

  it('una captura que no es un PNG no se manda como firma', async () => {
    mockCaptura.mockResolvedValue('file:///tmp/firma.png')
    const onChange = jest.fn()
    await render(<Firma onChange={onChange} />)
    await trazar()
    await dejarCapturar()
    expect(onChange).toHaveBeenLastCalledWith(null)
    expect(screen.getByText(es('app.firma.no_capturada'))).toBeTruthy()
  })

  it('deshabilitada, el dedo no dibuja', async () => {
    const onChange = jest.fn()
    await render(<Firma onChange={onChange} disabled />)
    await trazar()
    await dejarCapturar()
    expect(screen.queryAllByTestId('firma-trazo')).toHaveLength(0)
    expect(mockCaptura).not.toHaveBeenCalled()
  })
})
