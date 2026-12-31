import { configure, fireEvent, render, screen, within } from '@testing-library/react-native'
import * as WebBrowser from 'expo-web-browser'

import type { Respuesta } from '../../api/cliente'
import type { FichaDelNino } from '../../api/familia'
import { formatear, type Valores } from '../../i18n/formatear'
import { texto } from '../../i18n/idioma'
import { diaDeLaSemana, diaLargo, hoyMadrid, otroDia } from '../fecha'
import { FichaNino } from '../ficha/FichaNino'

// La ficha de un hijo (tramo 2 del PR 2), con la lógica de `/family/nino/[id]`: cada sección con su permiso y su «no
// se pudo leer», y las escrituras (foto, imagen, ficha médica y ausencias). La API se simula por ruta y método.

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
const mockGaleria = jest.fn()
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: (...a: unknown[]) => mockGaleria(...a),
  launchCameraAsync: jest.fn(),
  requestCameraPermissionsAsync: jest.fn(),
}))
const mockAbrir = jest.fn()
jest.mock('../../api/descargar', () => ({
  guardarYAbrir: (...a: unknown[]) => mockAbrir(...a),
}))

const es = (c: string, v?: Valores) => formatear(texto('es', c), v)
const ok = <T,>(data: T): Respuesta<T> => ({ ok: true, data })
const no = (error: string, status = 422): Respuesta<never> => ({ ok: false, error, status })

const N = '00000000-0000-4000-8000-00000000b001'
const RUTA = `familia/nino/${N}`
const HOY = hoyMadrid()
const MANANA = otroDia(HOY, 1)
const AYER = otroDia(HOY, -1)

type Ficha = Extract<FichaDelNino, { estado: 'ficha' }>
/** La ficha del tutor legal con todo leído; cada test cambia lo suyo. */
function ficha(c: Partial<Ficha> = {}): Ficha {
  return {
    estado: 'ficha',
    fecha: HOY,
    nino: {
      id: N,
      nombre: 'Niño Demo 1',
      apellidos: 'Pruebas',
      fecha_nacimiento: '2025-03-01',
      nacionalidad: 'ES',
      idioma_principal: 'Castellano',
      puede_aparecer_en_fotos: true,
    },
    permisos: {
      puede_ver_agenda: true,
      puede_reportar_ausencias: true,
      puede_ver_info_medica: true,
      puede_ver_datos_pedagogicos: true,
    },
    esTutorLegal: true,
    avisoFirma: false,
    foto: { url: 'https://firmada/o', urlMiniatura: 'https://firmada/t' },
    camposAlta: {
      lugar_nacimiento: 'Valencia',
      dni: '12345678Z',
      hermanos_total: 2,
      hermanos_lugar: 1,
    },
    medica: {
      leida: true,
      ficha: {
        alergias_graves: 'Frutos secos',
        notas_emergencia: null,
        medicacion_habitual: null,
        alergias_leves: null,
        medico_familia: 'Dra. Pruebas',
        telefono_emergencia: '600000000',
      },
    },
    pedagogicos: {
      leidos: true,
      datos: {
        lactancia_estado: null,
        lactancia_observaciones: null,
        control_esfinteres: 'transicion',
        control_esfinteres_observaciones: null,
        siesta_horario_habitual: '13:00',
        siesta_numero_diario: 1,
        siesta_observaciones: null,
        tipo_alimentacion: 'omnivora',
        alimentacion_observaciones: null,
        idiomas_casa: ['es', 'va'],
        tiene_hermanos_en_centro: false,
      },
    },
    estadoImagen: {
      visible: true,
      hayVigente: true,
      miVigente: true,
      miNo: false,
      hayOposicion: false,
    },
    agenda: {
      cabecera: { estado_general: 'bien', humor: 'feliz', observaciones_generales: 'Buen día' },
      comidas: [
        { id: 'c2', momento: 'comida', cantidad: 'mitad', descripcion: null },
        { id: 'c1', momento: 'desayuno', cantidad: 'todo', descripcion: 'Fruta' },
      ],
      biberones: [
        {
          id: 'b1',
          hora: '10:00:00',
          cantidad_ml: 120,
          tipo: 'formula',
          observaciones: '[anulado] x',
        },
      ],
      suenos: [
        {
          id: 's1',
          cantidad: 'toda',
          hora_inicio: '13:00:00',
          hora_fin: null,
          observaciones: null,
        },
      ],
      deposiciones: [],
    },
    menu: {
      kind: 'menu',
      menu: {
        desayuno: 'Leche',
        media_manana: null,
        comida_primero: 'Lentejas',
        comida_segundo: null,
        comida_postre: 'Plátano',
        merienda: null,
      },
    },
    ausencias: [
      {
        id: 'a1',
        fecha_inicio: MANANA,
        fecha_fin: MANANA,
        motivo: 'cita_medica',
        descripcion: 'Pediatra',
      },
      { id: 'a2', fecha_inicio: AYER, fecha_fin: HOY, motivo: 'enfermedad', descripcion: null },
      {
        id: 'a3',
        fecha_inicio: MANANA,
        fecha_fin: MANANA,
        motivo: 'otro',
        descripcion: '[cancelada] x',
      },
    ],
    recorrido: [
      {
        curso_id: 'k1',
        curso_nombre: '2026-2027',
        tramos: [
          {
            id: 't1',
            aula_nombre: 'Aula Demo',
            fecha_alta: '2026-09-01',
            fecha_baja: null,
            etiqueta: 'en_curso',
          },
        ],
      },
    ],
    lecturas: {
      tipo: 'ok',
      lecturas: [
        {
          leidaEn: '2026-12-30T10:00:00Z',
          lector: { tipo: 'oculto' },
          rol: 'profe',
          origen: 'ficha',
          campos: ['alergias_graves'],
        },
      ],
    },
    ...c,
  }
}

const nunca = new Promise<never>(() => undefined)
/** GET por ruta (también con `?fecha=`); los POST, cada uno su respuesta. */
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
const gets = () => mockPedir.mock.calls.filter(([, op]) => op?.metodo !== 'POST').map(([r]) => r)

beforeEach(() => {
  mockPedir.mockReset()
  mockGaleria.mockReset()
  mockAbrir.mockReset()
})

describe('La ficha del niño: lectura', () => {
  it('cargando: ninguna sección (ni «sin información», ni «no hay ausencias») antes de leer', async () => {
    api({ [RUTA]: nunca })
    await render(<FichaNino id={N} />)
    expect(screen.queryByText(es('family.nino.sin_info_medica'))).toBeNull()
    expect(screen.queryByText(es('ausencia.ninguna'))).toBeNull()
    expect(screen.queryByText('Niño Demo 1 Pruebas')).toBeNull()
  })

  it('la ruta entera caída: el error y reintentar, que vuelve a leerla', async () => {
    api({ [RUTA]: no('common.lectura_fallida', 503) })
    await render(<FichaNino id={N} />)
    expect(await screen.findByText(es('common.lectura_fallida'))).toBeTruthy()
    api({ [RUTA]: ok(ficha()) })
    await fireEvent.press(screen.getByText(es('app.reintentar')))
    expect(await screen.findByText('Niño Demo 1 Pruebas')).toBeTruthy()
  })

  it('con el alta de ESTE hijo en curso: el aviso del alta y el enlace a su asistente en la web', async () => {
    api({ [RUTA]: ok({ estado: 'en_alta', nino: { id: N, nombre: 'Niño Demo 1' } }) })
    await render(<FichaNino id={N} />)
    expect(
      await screen.findByText(es('family.alta_en_curso.titulo', { nombre: 'Niño Demo 1' }), {
        exact: false,
      })
    ).toBeTruthy()
    await fireEvent.press(screen.getByText(es('app.abrir_en_la_web')))
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(`https://nido.test/es/alta/${N}`)
  })

  it('el tutor legal con todo leído: cada sección con su dato', async () => {
    api({ [RUTA]: ok(ficha()) })
    await render(<FichaNino id={N} />)
    expect(await screen.findByText('Niño Demo 1 Pruebas')).toBeTruthy()
    expect(screen.getByTestId('foto-nino-imagen').props.source).toEqual({
      uri: 'https://firmada/t',
    })
    const basicos = within(screen.getByTestId('basicos'))
    expect(basicos.getByText('Castellano')).toBeTruthy()
    expect(basicos.getByText('12345678Z')).toBeTruthy()
    expect(basicos.getByText(es('family.nino.hermanos_valor', { lugar: 1, total: 2 }))).toBeTruthy()
    expect(screen.getByTestId('imagen-estado-concedida')).toBeTruthy()
    expect(
      within(screen.getByTestId('recorrido')).getByText(es('family.nino.recorrido.en_curso'))
    ).toBeTruthy()
    const ped = within(screen.getByTestId('pedagogicos'))
    expect(ped.getByText(es('pedagogico.sin_contestar'))).toBeTruthy()
    expect(ped.getByText('ES, VA')).toBeTruthy()
    // La agenda: el desayuno antes que la comida, el biberón anulado marcado, la siesta sin fin con «...».
    const agenda = within(screen.getByTestId('agenda'))
    expect(agenda.getByTestId('agenda-dia').props.children).toBe(diaDeLaSemana(HOY, 'es'))
    const comidas = agenda.getAllByTestId(/^comida-/).map((n) => n.props.testID)
    expect(comidas).toEqual(['comida-desayuno', 'comida-comida'])
    expect(agenda.getByTestId('biberon-b1')).toHaveTextContent(es('agenda.estado.anulado'), {
      exact: false,
    })
    expect(agenda.getByTestId('agenda-siesta')).toHaveTextContent('13:00–...', { exact: false })
    expect(within(screen.getByTestId('menu-del-dia')).getByText('Lentejas')).toBeTruthy()
    expect(
      within(screen.getByTestId('menu-del-dia')).queryByText(
        es('menus.widget_familia.campos.merienda')
      )
    ).toBeNull()
    const medica = within(screen.getByTestId('ficha-medica'))
    expect(medica.getByText('Frutos secos')).toBeTruthy()
    expect(medica.getByText(es('family.nino.editar_medica.boton_editar'))).toBeTruthy()
    expect(medica.getByText(es('family.nino.borrar_medica.boton'))).toBeTruthy()
    // Del personal, a la familia, el rol y no el nombre.
    expect(
      within(screen.getByTestId('lecturas-ficha-medica')).getByText(
        es('ficha_medica_lecturas.rol.profe')
      )
    ).toBeTruthy()
  })

  it('el autorizado: ni lo de gestión, ni la imagen, ni el recorrido, ni quién leyó; sin `puede_ver_info_medica`, ni los datos médicos', async () => {
    api({
      [RUTA]: ok(
        ficha({
          esTutorLegal: false,
          permisos: { puede_ver_agenda: true },
          camposAlta: { lugar_nacimiento: 'Valencia' },
          estadoImagen: null,
          recorrido: null,
          lecturas: null,
        })
      ),
    })
    await render(<FichaNino id={N} />)
    const basicos = within(await screen.findByTestId('basicos'))
    // La premisa: los básicos sí salen.
    expect(basicos.getByText('Valencia')).toBeTruthy()
    expect(basicos.queryByText(es('family.nino.dni'))).toBeNull()
    expect(screen.queryByTestId('imagen-autorizacion')).toBeNull()
    expect(screen.queryByTestId('recorrido')).toBeNull()
    expect(screen.queryByTestId('pedagogicos')).toBeNull()
    expect(screen.queryByTestId('ficha-medica')).toBeNull()
  })

  it('cada sección que no se pudo leer lo dice, y las demás siguen', async () => {
    api({
      [RUTA]: ok(
        ficha({
          foto: null,
          camposAlta: null,
          agenda: null,
          menu: null,
          ausencias: null,
          medica: { leida: false, bloqueadaDesde: null },
          pedagogicos: { leidos: false },
          lecturas: { tipo: 'error' },
        })
      ),
    })
    await render(<FichaNino id={N} />)
    expect(await screen.findByTestId('foto-no-leida')).toBeTruthy()
    expect(screen.getByTestId('campos-alta-no-leidos')).toBeTruthy()
    expect(screen.getByTestId('agenda-no-leida')).toBeTruthy()
    expect(screen.getByTestId('menu-no-leido')).toBeTruthy()
    expect(screen.getByTestId('ausencias-no-leidas')).toBeTruthy()
    expect(screen.queryByText(es('ausencia.ninguna'))).toBeNull()
    expect(screen.getByTestId('pedagogicos-no-leidos')).toBeTruthy()
    // La ficha médica no leída: se dice, ni «sin información» ni editar (se pisaría lo que nadie vio).
    expect(screen.getByTestId('ficha-medica-no-leida')).toBeTruthy()
    expect(screen.queryByText(es('family.nino.sin_info_medica'))).toBeNull()
    expect(screen.queryByText(es('family.nino.editar_medica.boton_editar'))).toBeNull()
    expect(screen.queryByText(es('family.nino.editar_medica.boton_anadir'))).toBeNull()
    expect(screen.getByText(es('ficha_medica_lecturas.error'))).toBeTruthy()
    // Lo que sí se leyó sigue.
    expect(screen.getByTestId('imagen-estado-concedida')).toBeTruthy()
  })

  it('la ficha médica bloqueada dice desde cuándo, sin editar; sin ficha, «sin información» y añadirla', async () => {
    api({ [RUTA]: ok(ficha({ medica: { leida: false, bloqueadaDesde: '2026-08-31' } })) })
    const { unmount } = await render(<FichaNino id={N} />)
    expect(
      await screen.findByText(es('medico.bloqueada', { fecha: diaLargo('2026-08-31', 'es') }))
    ).toBeTruthy()
    expect(screen.queryByText(es('family.nino.editar_medica.boton_editar'))).toBeNull()
    await unmount()

    api({ [RUTA]: ok(ficha({ medica: { leida: true, ficha: null } })) })
    await render(<FichaNino id={N} />)
    expect(await screen.findByText(es('family.nino.sin_info_medica'))).toBeTruthy()
    expect(screen.getByText(es('family.nino.editar_medica.boton_anadir'))).toBeTruthy()
    expect(screen.queryByText(es('family.nino.borrar_medica.boton'))).toBeNull()
  })

  it('sin `puede_ver_agenda`: la tarjeta de sin permiso, sin selector de día; sin avisar ausencias y sin ninguna, la suya', async () => {
    api({
      [RUTA]: ok(
        ficha({
          permisos: { puede_ver_info_medica: true },
          agenda: null,
          menu: null,
          ausencias: [],
        })
      ),
    })
    await render(<FichaNino id={N} />)
    expect(await screen.findByTestId('agenda-sin-permiso')).toBeTruthy()
    expect(screen.queryByText(es('agenda.selector.anterior'))).toBeNull()
    expect(screen.getByTestId('ausencias-sin-permiso')).toBeTruthy()
    expect(screen.queryByText(es('ausencia.reportar'))).toBeNull()
  })

  it('el selector de día: hacia delante no pasa de hoy; el día anterior se pide con `?fecha=`, y de ahí se vuelve a hoy', async () => {
    api({
      [RUTA]: ok(ficha()),
      [`${RUTA}?fecha=${AYER}`]: ok(ficha({ fecha: AYER })),
      [`${RUTA}?fecha=${HOY}`]: ok(ficha()),
    })
    await render(<FichaNino id={N} />)
    const siguiente = await screen.findByText(es('agenda.selector.siguiente'))
    await fireEvent.press(siguiente)
    expect(gets()).toEqual([RUTA])
    expect(screen.queryByText(es('agenda.volver_a_hoy'))).toBeNull()
    await fireEvent.press(screen.getByText(es('agenda.selector.anterior')))
    expect(await screen.findByText(es('agenda.volver_a_hoy'))).toBeTruthy()
    expect(gets()).toContain(`${RUTA}?fecha=${AYER}`)
    expect(screen.getByTestId('agenda-dia').props.children).toBe(diaDeLaSemana(AYER, 'es'))
    await fireEvent.press(screen.getByText(es('agenda.volver_a_hoy')))
    expect(gets()).toContain(`${RUTA}?fecha=${HOY}`)
  })

  it('con la ficha ya pintada, otra lectura que cae se dice arriba y la ficha se queda', async () => {
    api({ [RUTA]: ok(ficha()), [`${RUTA}?fecha=${AYER}`]: no('app.sin_red', 0) })
    await render(<FichaNino id={N} />)
    await fireEvent.press(await screen.findByText(es('agenda.selector.anterior')))
    expect(await screen.findByTestId('ficha-error-recarga')).toHaveTextContent(es('app.sin_red'))
    expect(screen.getByText('Niño Demo 1 Pruebas')).toBeTruthy()
  })
})

describe('La ficha del niño: descargar el registro de quién leyó la ficha médica', () => {
  const LECTURAS = `${RUTA}/lecturas?idioma=es`

  it('con el registro leído: el botón pide el HTML en el idioma de la app y lo abre', async () => {
    const html = new Uint8Array([60, 104, 116, 109, 108, 62])
    api({ [RUTA]: ok(ficha()), [LECTURAS]: ok(html) })
    mockAbrir.mockResolvedValue(null)
    await render(<FichaNino id={N} />)
    await fireEvent.press(await screen.findByText(es('ficha_medica_lecturas.descargar_guardar')))
    expect(mockPedir).toHaveBeenCalledWith(LECTURAS, { binario: true })
    expect(mockAbrir).toHaveBeenCalledWith(html, 'registro-ficha-medica.html', 'text/html')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('si la descarga no llega, su error debajo, sin abrir nada; si no se puede abrir, lo dice', async () => {
    api({ [RUTA]: ok(ficha()), [LECTURAS]: no('app.no_encontrado', 404) })
    await render(<FichaNino id={N} />)
    await fireEvent.press(await screen.findByText(es('ficha_medica_lecturas.descargar_guardar')))
    expect(await screen.findByText(es('app.no_encontrado'))).toBeTruthy()
    expect(mockAbrir).not.toHaveBeenCalled()
    api({ [RUTA]: ok(ficha()), [LECTURAS]: ok(new Uint8Array([1])) })
    mockAbrir.mockResolvedValue('app.descarga.no_se_abre')
    await fireEvent.press(screen.getByText(es('ficha_medica_lecturas.descargar_guardar')))
    expect(await screen.findByText(es('app.descarga.no_se_abre'))).toBeTruthy()
  })

  it('sin el registro leído (no se pudo leer), ni el botón', async () => {
    api({ [RUTA]: ok(ficha({ lecturas: { tipo: 'error' } })) })
    await render(<FichaNino id={N} />)
    expect(await screen.findByText(es('ficha_medica_lecturas.error'))).toBeTruthy()
    expect(screen.queryByText(es('ficha_medica_lecturas.descargar_guardar'))).toBeNull()
  })
})

describe('La ficha del niño: escrituras', () => {
  it('imagen: los botones según la respuesta propia, y cada acción se confirma antes', async () => {
    const conNo = {
      visible: false,
      hayVigente: false,
      miVigente: false,
      miNo: true,
      hayOposicion: false,
    }
    api(
      { [RUTA]: ok(ficha({ estadoImagen: conNo })) },
      { [`${RUTA}/imagen/retirar-no`]: ok({ retirados: 1 }) }
    )
    await render(<FichaNino id={N} />)
    expect(await screen.findByTestId('imagen-estado-denegada_por_mi')).toBeTruthy()
    // Con su «no»: autorizar y retirarlo; ni decir que no otra vez, ni revocar (no hay ningún «sí»).
    expect(screen.getByText(es('family.nino.imagen.autorizar.boton'))).toBeTruthy()
    expect(screen.queryByText(es('family.nino.imagen.denegar.boton'))).toBeNull()
    expect(screen.queryByText(es('family.nino.imagen.revocar.boton'))).toBeNull()
    await fireEvent.press(screen.getByText(es('family.nino.imagen.retirar_no.boton')))
    // Pulsar el botón solo abre la confirmación.
    expect(posts()).toHaveLength(0)
    const confirmar = within(screen.getByTestId('imagen-confirmar-retirar-no'))
    expect(
      confirmar.getByText(
        es('family.nino.imagen.retirar_no.aviso', { nombre: 'Niño Demo 1 Pruebas' })
      )
    ).toBeTruthy()
    await fireEvent.press(confirmar.getByText(es('family.nino.imagen.retirar_no.confirmar')))
    expect(await screen.findByText(es('family.nino.imagen.retirar_no.exito'))).toBeTruthy()
    expect(posts().map(([r]) => r)).toEqual([`${RUTA}/imagen/retirar-no`])
    expect(gets()).toEqual([RUTA, RUTA])
  })

  it('imagen: autorizar que no basta (falta el otro tutor) lo dice; un «no» del servidor, su texto, sin recargar', async () => {
    const nada = {
      visible: false,
      hayVigente: false,
      miVigente: false,
      miNo: false,
      hayOposicion: false,
    }
    api(
      { [RUTA]: ok(ficha({ estadoImagen: nada })) },
      {
        [`${RUTA}/imagen/autorizar`]: ok({ visible: false }),
        [`${RUTA}/imagen/denegar`]: no('nino.imagen.errors.no_autorizado_denegar'),
      }
    )
    await render(<FichaNino id={N} />)
    await fireEvent.press(await screen.findByText(es('family.nino.imagen.autorizar.boton')))
    await fireEvent.press(screen.getByText(es('family.nino.imagen.autorizar.confirmar')))
    expect(await screen.findByText(es('family.nino.imagen.autorizar.exito_pendiente'))).toBeTruthy()

    await fireEvent.press(screen.getByText(es('family.nino.imagen.denegar.boton')))
    const antes = gets().length
    await fireEvent.press(screen.getByText(es('family.nino.imagen.denegar.confirmar')))
    expect(await screen.findByText(es('nino.imagen.errors.no_autorizado_denegar'))).toBeTruthy()
    expect(gets()).toHaveLength(antes)
    // La confirmación sigue abierta para reintentar o cancelar.
    expect(screen.getByTestId('imagen-confirmar-denegar')).toBeTruthy()
  })

  it('ficha médica: con la ficha del alta firmada se avisa antes; guardar manda los seis campos, el vaciado como vacío', async () => {
    api({ [RUTA]: ok(ficha({ avisoFirma: true })) }, { [`${RUTA}/ficha-medica`]: ok({ id: 'x' }) })
    await render(<FichaNino id={N} />)
    expect(await screen.findByTestId('aviso-ficha-firmada')).toHaveTextContent(
      es('alta.firma.aviso_editar')
    )
    await fireEvent.press(screen.getByText(es('family.nino.editar_medica.boton_editar')))
    const form = within(screen.getByTestId('editar-ficha-medica'))
    await fireEvent.changeText(form.getByLabelText(es('admin.ninos.fields.alergias_graves')), '')
    await fireEvent.changeText(
      form.getByLabelText(es('admin.ninos.fields.alergias_leves')),
      'Polen'
    )
    await fireEvent.press(form.getByText(es('family.nino.editar_medica.guardar')))
    expect(await screen.findByText(es('family.nino.editar_medica.guardado'))).toBeTruthy()
    expect(posts()).toEqual([
      [
        `${RUTA}/ficha-medica`,
        {
          metodo: 'POST',
          cuerpo: {
            alergias_graves: '',
            notas_emergencia: '',
            medicacion_habitual: '',
            alergias_leves: 'Polen',
            medico_familia: 'Dra. Pruebas',
            telefono_emergencia: '600000000',
          },
        },
      ],
    ])
    expect(screen.queryByTestId('editar-ficha-medica')).toBeNull()
  })

  it('ficha médica: un «no» al guardar se dice y el formulario se queda; borrar se confirma antes', async () => {
    api(
      { [RUTA]: ok(ficha()) },
      {
        [`${RUTA}/ficha-medica`]: no('nino.validation.invalid'),
        [`${RUTA}/ficha-medica/borrar`]: ok(null),
      }
    )
    await render(<FichaNino id={N} />)
    await fireEvent.press(await screen.findByText(es('family.nino.editar_medica.boton_editar')))
    await fireEvent.press(screen.getByText(es('family.nino.editar_medica.guardar')))
    expect(await screen.findByText(es('nino.validation.invalid'))).toBeTruthy()
    expect(screen.getByTestId('editar-ficha-medica')).toBeTruthy()
    await fireEvent.press(screen.getByText(es('family.nino.editar_medica.cancelar')))

    await fireEvent.press(screen.getByText(es('family.nino.borrar_medica.boton')))
    expect(posts()).toHaveLength(1)
    await fireEvent.press(screen.getByText(es('family.nino.borrar_medica.confirm_si')))
    expect(await screen.findByText(es('family.nino.borrar_medica.borrado'))).toBeTruthy()
    expect(posts().map(([r]) => r)).toEqual([`${RUTA}/ficha-medica`, `${RUTA}/ficha-medica/borrar`])
  })

  it('ausencias: cancelar solo la no cancelada que empieza hoy o después; avisar manda el detalle recortado (o nada)', async () => {
    api(
      { [RUTA]: ok(ficha()) },
      { [`${RUTA}/ausencias`]: ok({ id: 'a9' }), 'familia/ausencias/a1/cancelar': ok(null) }
    )
    await render(<FichaNino id={N} />)
    const futura = within(await screen.findByTestId('ausencia-a1'))
    expect(futura.getByText(es('ausencia.cancelar'))).toBeTruthy()
    expect(
      within(screen.getByTestId('ausencia-a2')).queryByText(es('ausencia.cancelar'))
    ).toBeNull()
    const cancelada = within(screen.getByTestId('ausencia-a3'))
    expect(cancelada.getByText(es('ausencia.cancelada'))).toBeTruthy()
    expect(cancelada.queryByText(es('ausencia.cancelar'))).toBeNull()
    expect(cancelada.queryByText('[cancelada] x')).toBeNull()

    await fireEvent.press(futura.getByText(es('ausencia.cancelar')))
    expect(posts()).toHaveLength(0)
    await fireEvent.press(screen.getByText(es('ausencia.confirmar_cancelar_si')))
    expect(posts().map(([r]) => r)).toEqual(['familia/ausencias/a1/cancelar'])

    await fireEvent.press(screen.getByText(es('ausencia.reportar')))
    const form = within(screen.getByTestId('avisar-ausencia'))
    await fireEvent.press(form.getByText(es('ausencia.motivo_opciones.vacaciones')))
    await fireEvent.changeText(form.getByLabelText(es('ausencia.fields.descripcion')), '   ')
    await fireEvent.press(form.getByText(es('ausencia.guardar')))
    expect(posts()[1]).toEqual([
      `${RUTA}/ausencias`,
      {
        metodo: 'POST',
        cuerpo: { fecha_inicio: HOY, fecha_fin: HOY, motivo: 'vacaciones', descripcion: null },
      },
    ])
  })

  it('ausencias: un «no» al cancelar se dice (la web hoy lo calla), y al avisar, el formulario se queda con su texto', async () => {
    api(
      { [RUTA]: ok(ficha()) },
      {
        'familia/ausencias/a1/cancelar': no('ausencia.errors.ya_cancelada'),
        [`${RUTA}/ausencias`]: no('ausencia.validation.fecha_fin_anterior'),
      }
    )
    await render(<FichaNino id={N} />)
    await fireEvent.press(
      within(await screen.findByTestId('ausencia-a1')).getByText(es('ausencia.cancelar'))
    )
    await fireEvent.press(screen.getByText(es('ausencia.confirmar_cancelar_si')))
    expect(await screen.findByText(es('ausencia.errors.ya_cancelada'))).toBeTruthy()

    await fireEvent.press(screen.getByText(es('ausencia.reportar')))
    await fireEvent.press(
      within(screen.getByTestId('avisar-ausencia')).getByText(es('ausencia.guardar'))
    )
    expect(await screen.findByText(es('ausencia.validation.fecha_fin_anterior'))).toBeTruthy()
    expect(screen.getByTestId('avisar-ausencia')).toBeTruthy()
  })

  it('foto: sin autorización de imagen no se ofrece subir y se dice por qué; con ella, se sube y se recarga', async () => {
    api({ [RUTA]: ok(ficha({ nino: { ...ficha().nino, puede_aparecer_en_fotos: false } })) })
    const { unmount } = await render(<FichaNino id={N} />)
    expect(await screen.findByTestId('foto-bloqueada')).toHaveTextContent(
      es('fotos.nino.requiere_autorizacion')
    )
    expect(screen.queryByText(es('fotos.nino.cambiar'))).toBeNull()
    await unmount()
    mockPedir.mockClear()

    mockGaleria.mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///foto.jpg', fileName: 'foto.jpg', mimeType: 'image/jpeg' }],
    })
    api({ [RUTA]: ok(ficha()) }, { [`${RUTA}/foto`]: ok({ url: 'u', urlMiniatura: 't' }) })
    await render(<FichaNino id={N} />)
    await fireEvent.press(await screen.findByText(es('fotos.nino.cambiar')))
    expect(await screen.findByText(es('fotos.nino.subida_ok'))).toBeTruthy()
    const [ruta, op] = posts()[0]!
    expect(ruta).toBe(`${RUTA}/foto`)
    expect(op?.cuerpo).toBeInstanceOf(FormData)
    expect(gets()).toEqual([RUTA, RUTA])
  })

  it('foto: el «no» del servidor (sin permiso de imagen, 403) se dice con su texto', async () => {
    mockGaleria.mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///foto.jpg', fileName: 'foto.jpg', mimeType: 'image/jpeg' }],
    })
    api({ [RUTA]: ok(ficha()) }, { [`${RUTA}/foto`]: no('fotos.errors.nino_sin_permiso', 403) })
    await render(<FichaNino id={N} />)
    await fireEvent.press(await screen.findByText(es('fotos.nino.cambiar')))
    expect(await screen.findByText(es('fotos.errors.nino_sin_permiso'))).toBeTruthy()
    expect(gets()).toEqual([RUTA])
  })
})
