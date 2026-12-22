import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { DatosTutorInicial } from '../PasoTutor'
import type { DocumentoParaFirmarFila } from '@/features/documentos-centro/components/DocumentosParaFirmar'

/**
 * Decisión del 2026-12-21 (punto 7 de Jose): «Siguiente» guarda lo de su pantalla y no deja avanzar sin
 * lo que el cierre va a exigir, señalando el campo; un guardado que falla va a Sentry y se queda escrito.
 * Lo medido en producción: el alta de prueba llegó a la firma con la identidad del niño sin guardar y
 * los dos tutores sin fecha de nacimiento, y solo el último paso lo dijo, por bloques.
 *
 * Decisión del mismo día (el orden de las pantallas): el niño se reparte en tres pantallas (datos del
 * menor, pedagógicos e idiomas, familia) y la ficha médica va en una. Cada pantalla nueva guarda SU parte
 * y frena con lo suyo: aquí se mide pantalla a pantalla.
 */
const m = vi.hoisted(() => ({
  upsertDatosPedagogicos: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  loggerError: vi.fn(),
  guardarDatosTutor: vi.fn(),
  actualizarNinoFamilia: vi.fn(),
  actualizarNinoTutor: vi.fn(),
  guardarInfoMedicaTutor: vi.fn(),
  registrarConsentimientoTutor: vi.fn(),
  abrirFichaParaFirmar: vi.fn(),
}))

vi.mock('next-intl', () => ({
  useTranslations: () => Object.assign((key: string) => key, { has: () => true }),
  useFormatter: () => ({ dateTime: () => 'fecha' }),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))
vi.mock('sonner', () => ({ toast: { success: m.toastSuccess, error: m.toastError } }))
vi.mock('@/shared/lib/logger', () => ({
  logger: { error: m.loggerError, warn: vi.fn(), info: vi.fn() },
}))
vi.mock('../../actions/guardar-datos-tutor', () => ({ guardarDatosTutor: m.guardarDatosTutor }))
vi.mock('../../actions/actualizar-nino-familia', () => ({
  actualizarNinoFamilia: m.actualizarNinoFamilia,
}))
vi.mock('@/features/ninos/actions/actualizar-nino-tutor', () => ({
  actualizarNinoTutor: m.actualizarNinoTutor,
}))
vi.mock('@/features/ninos/actions/guardar-info-medica-tutor', () => ({
  guardarInfoMedicaTutor: m.guardarInfoMedicaTutor,
}))
vi.mock('../../actions/registrar-consentimiento-tutor', () => ({
  registrarConsentimientoTutor: m.registrarConsentimientoTutor,
}))
vi.mock('@/features/ninos/components/InfoMedicaFields', () => ({ InfoMedicaFields: () => <div /> }))
vi.mock('@/features/autorizaciones/actions/crear-imagen', () => ({
  crearImagenAutorizacion: vi.fn(),
}))
vi.mock('@/features/datos-pedagogicos/actions/upsert-datos-pedagogicos', () => ({
  upsertDatosPedagogicos: m.upsertDatosPedagogicos,
}))
vi.mock('@/features/autorizaciones/components/FirmarAutorizacionPanel', () => ({
  FirmarAutorizacionPanel: () => <div />,
}))
vi.mock('@/features/datos-pedagogicos/components/DatosPedagogicosForm', () => ({
  DatosPedagogicosForm: () => <div />,
}))
vi.mock('@/features/ninos/components/SubirFotoNino', () => ({ SubirFotoNino: () => <div /> }))
vi.mock('@/features/documentos-centro/actions/firmar', () => ({
  firmarDocumentoCentroAction: vi.fn(),
}))
// Sin el handle del documento, el paso cuenta lo que ya estaba subido (`initialUrl`): así se mide aquí.
vi.mock('../SubirDocumentoPdf', () => ({ SubirDocumentoPdf: () => <div /> }))
vi.mock('../../actions/firmar-ficha', () => ({
  abrirFichaParaFirmar: m.abrirFichaParaFirmar,
  firmarFicha: vi.fn(),
  registrarFirmaPresencial: vi.fn(),
}))
vi.mock('@/features/autorizaciones/components/FirmaPad', () => ({ FirmaPad: () => <div /> }))

import { PasoDocumentos } from '../PasoDocumentos'
import { PasoFamilia } from '../PasoFamilia'
import { PasoFirma } from '../PasoFirma'
import { PasoMedico } from '../PasoMedico'
import { PasoMenor } from '../PasoMenor'
import { PasoPedagogicos } from '../PasoPedagogicos'
import { PasoSepa } from '../PasoSepa'
import { PasoTutor } from '../PasoTutor'

const NINO = '22222222-2222-4222-8222-222222222222'

const TUTOR_COMPLETO: DatosTutorInicial = {
  email: 'tutor@correo.test',
  nombre_completo: 'Tutor Pruebas',
  direccion_calle: 'Mayor',
  direccion_numero: '1',
  direccion_cp: '46001',
  direccion_ciudad: 'Valencia',
  dni_url: 'https://almacen.test/dni.pdf',
  telefono: '600000000',
  fecha_nacimiento: '1985-01-01',
  dni_numero: '12345678Z',
  estudios: null,
  empresa: null,
  legibles: true,
  gestionaElOtro: false,
}

function renderTutor(
  inicial: DatosTutorInicial | null,
  { opcional = false, onNext = vi.fn() }: { opcional?: boolean; onNext?: () => void } = {}
) {
  render(
    <PasoTutor
      locale="es"
      ninoId={NINO}
      tipoVinculo={opcional ? 'tutor_legal_secundario' : 'tutor_legal_principal'}
      inicial={inicial}
      emailReadonly={!opcional}
      opcional={opcional}
      direccionNino={null}
      onNext={onNext}
      onBack={vi.fn()}
    />
  )
  return onNext
}

const IDENTIDAD = {
  primer_apellido: 'Demo',
  segundo_apellido: null,
  fecha_nacimiento: '2024-03-15',
  sexo: null,
  nacionalidad: 'española',
  idioma_principal: 'es',
  lugar_nacimiento: 'Valencia',
  dni: null,
  sip: '12345678',
  hermanos_total: 1,
  hermanos_lugar: 1,
  direccion_provincia: null,
  observaciones_familia: null,
  como_nos_conocio: null,
  como_nos_conocio_otro: null,
}

function renderMenor({ respuesta = 'si' as 'si' | 'no' | null, onNext = vi.fn() } = {}) {
  render(
    <PasoMenor
      locale="es"
      ninoId={NINO}
      ninoNombre="Niño Demo 1"
      identidadInicial={IDENTIDAD}
      direccionInicial={{
        direccion_calle: 'Mayor',
        direccion_numero: '1',
        direccion_cp: '46001',
        direccion_ciudad: 'Valencia',
      }}
      fotoInicialUrl={null}
      imagenPanel={null}
      imagenSinPlantilla={false}
      imagenAceptado={false}
      miRespuestaImagen={respuesta}
      currentUserId="11111111-1111-4111-8111-111111111111"
      currentUserNombre="Tutor Pruebas"
      onDireccionChange={vi.fn()}
      onNext={onNext}
      onBack={vi.fn()}
    />
  )
  return onNext
}

function renderFamilia({
  libro = 'https://almacen.test/libro.pdf' as string | null,
  hermanos = 1 as number | null,
  onNext = vi.fn(),
} = {}) {
  render(
    <PasoFamilia
      locale="es"
      ninoId={NINO}
      identidadInicial={{ ...IDENTIDAD, hermanos_total: hermanos, hermanos_lugar: hermanos }}
      mostrarComoNosConocio={false}
      estadoCivilInicial="casados"
      libroFamiliaUrl={libro}
      onNext={onNext}
      onBack={vi.fn()}
    />
  )
  return onNext
}

function renderPedagogicos(onNext = vi.fn()) {
  render(
    <PasoPedagogicos
      locale="es"
      ninoId={NINO}
      idiomaInicial={null}
      datosPedagogicosInicial={null}
      datosPedagogicosLeidos
      onNext={onNext}
      onBack={vi.fn()}
    />
  )
  return onNext
}

const siguiente = () => fireEvent.click(screen.getByText('wizard.siguiente'))
const guardarSiguiente = () => fireEvent.click(screen.getByText('wizard.guardar_siguiente'))

beforeEach(() => {
  cleanup()
  vi.clearAllMocks()
  m.guardarDatosTutor.mockResolvedValue({ success: true, data: {} })
  m.actualizarNinoTutor.mockResolvedValue({ success: true, data: { pendienteValidacion: false } })
  m.actualizarNinoFamilia.mockResolvedValue({ success: true, data: {} })
})

describe('el tutor: lo que el cierre exige, campo a campo', () => {
  it('completo: guarda y avanza', async () => {
    const onNext = renderTutor(TUTOR_COMPLETO)
    guardarSiguiente()
    await waitFor(() => expect(onNext).toHaveBeenCalledTimes(1))
    expect(m.guardarDatosTutor).toHaveBeenCalledTimes(1)
  })

  it('sin fecha de nacimiento, ni número ni imagen del DNI: guarda lo rellenado, no avanza y señala cada uno', async () => {
    const onNext = renderTutor({
      ...TUTOR_COMPLETO,
      fecha_nacimiento: null,
      dni_numero: null,
      dni_url: null,
    })
    guardarSiguiente()
    // Premisa: el aviso de «falta algo» salió, así que el clic llegó a la comprobación.
    await screen.findByTestId('alta-falta-obligatorio')
    // Uno por campo vacío (fecha y número del DNI), debajo de cada campo, y el del documento aparte.
    expect(screen.getAllByText('alta.obligatorios.campo')).toHaveLength(2)
    // «Guarda siempre»: lo rellenado se guarda, sin lo que falta.
    expect(m.guardarDatosTutor).toHaveBeenCalledTimes(1)
    expect(m.guardarDatosTutor.mock.calls[0]![0]).toMatchObject({
      nombre_completo: 'Tutor Pruebas',
      fecha_nacimiento: null,
      dni_numero: null,
    })
    expect(m.toastSuccess).toHaveBeenCalledWith('obligatorios.guardado_parcial')
    expect(onNext).not.toHaveBeenCalled()
    expect(m.loggerError).not.toHaveBeenCalled() // lo que falta no es un fallo
  })

  it('el guardado falla: va a Sentry, se queda escrito y no avanza', async () => {
    m.guardarDatosTutor.mockResolvedValue({
      success: false,
      error: 'alta.documentos.errors.guardado',
    })
    const onNext = renderTutor(TUTOR_COMPLETO)
    guardarSiguiente()
    await screen.findByTestId('alta-guardado-fallido')
    expect(m.guardarDatosTutor).toHaveBeenCalledTimes(1)
    expect(m.loggerError).toHaveBeenCalledWith('alta: guardado fallido (tutor1/datos)', {
      paso: 'tutor1',
      origen: 'datos',
      clave: 'alta.documentos.errors.guardado',
    })
    expect(onNext).not.toHaveBeenCalled()
  })

  it('el segundo tutor en blanco con «Siguiente»: no se crea, y no avanza', async () => {
    const onNext = renderTutor(null, { opcional: true })
    guardarSiguiente()
    await screen.findByTestId('alta-falta-obligatorio')
    expect(m.guardarDatosTutor).not.toHaveBeenCalled()
    expect(onNext).not.toHaveBeenCalled()
  })

  it('el segundo tutor: «No hay segundo tutor» solo si no hay ninguno guardado', () => {
    renderTutor(null, { opcional: true })
    expect(screen.getByText('tutor.sin_segundo')).toBeTruthy()
    cleanup()
    renderTutor({ ...TUTOR_COMPLETO, fecha_nacimiento: null }, { opcional: true })
    expect(screen.queryByText('tutor.sin_segundo')).toBeNull()
    expect(screen.getByTestId('tutor2-guardado')).toBeTruthy()
  })
})

describe('datos del menor: «Siguiente» guarda la identidad', () => {
  it('con todo: guarda la identidad, SOLO la identidad, y el domicilio, y avanza', async () => {
    const onNext = renderMenor()
    siguiente()
    await waitFor(() => expect(onNext).toHaveBeenCalledTimes(1))
    expect(m.actualizarNinoTutor).toHaveBeenCalledTimes(1)
    const enviado = m.actualizarNinoTutor.mock.calls[0]![0] as Record<string, unknown>
    expect(enviado).toMatchObject({ nino_id: NINO, lugar_nacimiento: 'Valencia', sip: '12345678' })
    // El idioma y lo de la familia los guardan sus pantallas: aquí no viajan.
    for (const k of [
      'idioma_principal',
      'hermanos_total',
      'hermanos_lugar',
      'observaciones_familia',
    ])
      expect.soft(enviado[k], k).toBeUndefined()
    expect(m.actualizarNinoFamilia).toHaveBeenCalledTimes(1)
  })

  it('el SIP vacío: guarda el domicilio, no la identidad, no avanza y lo señala en el campo', async () => {
    const onNext = renderMenor()
    fireEvent.change(screen.getByTestId('menor-sip'), { target: { value: '' } })
    siguiente()
    expect(await screen.findByText('nino.validation.sip_requerido')).toBeTruthy()
    await screen.findByTestId('alta-falta-obligatorio')
    expect(m.actualizarNinoFamilia).toHaveBeenCalledTimes(1)
    expect(m.actualizarNinoTutor).not.toHaveBeenCalled()
    expect(onNext).not.toHaveBeenCalled()
  })

  it('con la identidad a medias: guarda el domicilio, no la identidad, y no avanza', async () => {
    const onNext = renderMenor()
    fireEvent.change(screen.getByLabelText('menor.lugar_nacimiento'), { target: { value: '' } })
    siguiente()
    expect(await screen.findByText('nino.validation.lugar_requerido')).toBeTruthy()
    await screen.findByTestId('alta-falta-obligatorio')
    expect(m.actualizarNinoFamilia).toHaveBeenCalledTimes(1)
    expect(m.actualizarNinoTutor).not.toHaveBeenCalled()
    expect(onNext).not.toHaveBeenCalled()
  })

  it('sin la respuesta de imagen: no avanza y lo dice debajo de la pregunta', async () => {
    const onNext = renderMenor({ respuesta: null })
    siguiente()
    expect(await screen.findByTestId('imagen-sin-respuesta')).toBeTruthy()
    expect(onNext).not.toHaveBeenCalled()
  })

  it('la identidad no se guarda: va a Sentry, se queda escrito y no avanza', async () => {
    m.actualizarNinoTutor.mockResolvedValue({ success: false, error: 'nino.errors.guardado' })
    const onNext = renderMenor()
    siguiente()
    await screen.findByTestId('alta-guardado-fallido')
    expect(m.actualizarNinoTutor).toHaveBeenCalledTimes(1)
    expect(m.loggerError).toHaveBeenCalledWith('alta: guardado fallido (menor/identidad)', {
      paso: 'menor',
      origen: 'identidad',
      clave: 'nino.errors.guardado',
    })
    expect(onNext).not.toHaveBeenCalled()
  })

  it('una acción que lanza (la red) es un fallo, no un silencio', async () => {
    m.actualizarNinoTutor.mockRejectedValue(new Error('red'))
    const onNext = renderMenor()
    siguiente()
    await screen.findByTestId('alta-guardado-fallido')
    expect(m.loggerError).toHaveBeenCalledTimes(1)
    expect(onNext).not.toHaveBeenCalled()
  })
})

describe('pedagógicos e idiomas', () => {
  it('guarda el idioma (con el castellano propuesto), solo esa parte, y avanza', async () => {
    const onNext = renderPedagogicos()
    siguiente()
    await waitFor(() => expect(onNext).toHaveBeenCalledTimes(1))
    expect(m.actualizarNinoTutor).toHaveBeenCalledWith({ nino_id: NINO, idioma_principal: 'es' })
    // Sin tocar el cuestionario no se crea fila: es opcional.
    expect(m.upsertDatosPedagogicos).not.toHaveBeenCalled()
  })

  it('el idioma no se guarda: va a Sentry, se queda escrito y no avanza', async () => {
    m.actualizarNinoTutor.mockResolvedValue({ success: false, error: 'nino.errors.guardar_fallo' })
    const onNext = renderPedagogicos()
    siguiente()
    await screen.findByTestId('alta-guardado-fallido')
    expect(m.loggerError).toHaveBeenCalledWith('alta: guardado fallido (pedagogicos/idioma)', {
      paso: 'pedagogicos',
      origen: 'idioma',
      clave: 'nino.errors.guardar_fallo',
    })
    expect(onNext).not.toHaveBeenCalled()
  })
})

describe('familia: los hermanos y el libro de familia', () => {
  it('con todo: guarda lo de la familia, SOLO eso, y el estado civil, y avanza', async () => {
    const onNext = renderFamilia()
    siguiente()
    await waitFor(() => expect(onNext).toHaveBeenCalledTimes(1))
    expect(m.actualizarNinoTutor).toHaveBeenCalledTimes(1)
    const enviado = m.actualizarNinoTutor.mock.calls[0]![0] as Record<string, unknown>
    expect(enviado).toMatchObject({ nino_id: NINO, hermanos_total: 1, hermanos_lugar: 1 })
    for (const k of ['nombre', 'primer_apellido', 'sip', 'lugar_nacimiento', 'idioma_principal'])
      expect.soft(enviado[k], k).toBeUndefined()
    expect(m.actualizarNinoFamilia).toHaveBeenCalledWith({
      nino_id: NINO,
      estado_civil_familia: 'casados',
    })
  })

  it('sin libro de familia: guarda lo de la familia, no avanza y lo dice', async () => {
    const onNext = renderFamilia({ libro: null })
    siguiente()
    await screen.findByTestId('alta-falta-obligatorio')
    expect(m.actualizarNinoTutor).toHaveBeenCalledTimes(1)
    expect(onNext).not.toHaveBeenCalled()
  })

  it('sin los hermanos: guarda el estado civil, no lo de la familia, no avanza y señala el campo', async () => {
    const onNext = renderFamilia({ hermanos: null })
    siguiente()
    expect(await screen.findAllByText('nino.validation.hermanos_requeridos')).toHaveLength(2)
    await screen.findByTestId('alta-falta-obligatorio')
    expect(m.actualizarNinoFamilia).toHaveBeenCalledTimes(1)
    expect(m.actualizarNinoTutor).not.toHaveBeenCalled()
    expect(onNext).not.toHaveBeenCalled()
  })

  it('lo de la familia no se guarda: va a Sentry, se queda escrito y no avanza', async () => {
    m.actualizarNinoTutor.mockResolvedValue({ success: false, error: 'nino.errors.guardar_fallo' })
    const onNext = renderFamilia()
    siguiente()
    await screen.findByTestId('alta-guardado-fallido')
    expect(m.loggerError).toHaveBeenCalledWith('alta: guardado fallido (familia/familia)', {
      paso: 'familia',
      origen: 'familia',
      clave: 'nino.errors.guardar_fallo',
    })
    expect(onNext).not.toHaveBeenCalled()
  })
})

describe('salud y emergencias: una pantalla, la ficha entera y el acuse', () => {
  function renderMedico(consintio: boolean) {
    const onNext = vi.fn()
    render(
      <PasoMedico
        ninoId={NINO}
        inicial={null}
        mostrarConsentimiento
        consintioInicial={consintio}
        onNext={onNext}
        onBack={vi.fn()}
      />
    )
    return onNext
  }

  it('sin el acuse, «Omitir» no avanza y lo dice', async () => {
    const onNext = renderMedico(false)
    fireEvent.click(screen.getByText('medico.omitir'))
    expect(await screen.findByTestId('falta-acuse-medico')).toBeTruthy()
    expect(onNext).not.toHaveBeenCalled()
  })

  it('sin el acuse, «Guardar y siguiente» guarda la ficha y no avanza', async () => {
    m.guardarInfoMedicaTutor.mockResolvedValue({ success: true, data: {} })
    const onNext = renderMedico(false)
    guardarSiguiente()
    expect(await screen.findByTestId('falta-acuse-medico')).toBeTruthy()
    expect(m.guardarInfoMedicaTutor).toHaveBeenCalledTimes(1)
    expect(onNext).not.toHaveBeenCalled()
  })

  it('con el acuse, «Guardar y siguiente» guarda los seis campos de una vez y avanza', async () => {
    m.guardarInfoMedicaTutor.mockResolvedValue({ success: true, data: {} })
    const onNext = renderMedico(true)
    guardarSiguiente()
    await waitFor(() => expect(onNext).toHaveBeenCalledTimes(1))
    expect(Object.keys(m.guardarInfoMedicaTutor.mock.calls[0]![0]).sort()).toEqual(
      [
        'alergias_graves',
        'alergias_leves',
        'medicacion_habitual',
        'medico_familia',
        'nino_id',
        'notas_emergencia',
        'telefono_emergencia',
      ].sort()
    )
  })

  it('con el acuse, «Omitir» avanza', () => {
    const onNext = renderMedico(true)
    fireEvent.click(screen.getByText('medico.omitir'))
    expect(onNext).toHaveBeenCalledTimes(1)
  })
})

describe('los documentos del centro', () => {
  const doc = (estado: string, obligatorio = true): DocumentoParaFirmarFila => ({
    documento_id: '33333333-3333-4333-8333-333333333333',
    titulo: 'Presupuesto',
    obligatorio,
    curso_academico_id: null,
    curso_nombre: null,
    estado,
    version_id: '44444444-4444-4444-8444-444444444444',
    firma_id: null,
    firmado_at: null,
    metodo_firma: null,
  })
  function renderAcuses(documentos: DocumentoParaFirmarFila[]) {
    const onNext = vi.fn()
    render(
      <PasoDocumentos
        locale="es"
        ninoId={NINO}
        documentosCentro={documentos}
        onNext={onNext}
        onBack={vi.fn()}
      />
    )
    return onNext
  }

  it('sin la nota de privacidad repetida (2026-12-21)', () => {
    renderAcuses([doc('firmado')])
    expect(screen.getByText('wizard.siguiente')).toBeTruthy() // premisa: la pantalla se pintó
    expect(screen.queryByText('acuses.privacidad_titulo')).toBeNull()
  })

  it('uno obligatorio por firmar: no avanza y lo marca en el documento', async () => {
    const onNext = renderAcuses([doc('por_firmar')])
    siguiente()
    expect(await screen.findByTestId('documento-por-firmar')).toBeTruthy()
    expect(onNext).not.toHaveBeenCalled()
  })

  it('firmado, opcional por firmar o sin subir: avanza', () => {
    const onNext = renderAcuses([
      doc('firmado'),
      doc('por_firmar', false),
      { ...doc('falta_documento'), version_id: null },
    ])
    siguiente()
    expect(onNext).toHaveBeenCalledTimes(1)
  })
})

describe('el mandato y la firma: un guardado que falla va a Sentry y se queda escrito', () => {
  function renderSepa() {
    const onFinalizar = vi.fn()
    render(
      <PasoSepa
        locale="es"
        ninoId={NINO}
        centroNombre="CEI Ejemplo"
        centroDireccion="Calle Demo 1"
        centroCid="ES00ZZZ00000000"
        mandatoEnCastellano={false}
        inicial={null}
        mandatoFamilia={null}
        firma={null}
        onFirmaChange={vi.fn()}
        iban="ES9121000418450200051332"
        onIbanChange={vi.fn()}
        titular="Tutor Pruebas"
        onTitularChange={vi.fn()}
        titularDocumento="12345678Z"
        onTitularDocumentoChange={vi.fn()}
        titularDireccion="Calle Mayor 1, Valencia"
        onTitularDireccionChange={vi.fn()}
        nombreTecleado="Tutor Pruebas"
        onNombreTecleadoChange={vi.fn()}
        modoDireccion
        onFinalizar={onFinalizar}
        onBack={vi.fn()}
      />
    )
    return onFinalizar
  }

  it('el mandato no se guarda: va a Sentry, se queda escrito y no finaliza', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      json: async () => ({ success: false, error: 'alta.sepa.errors.guardado' }),
    })
    vi.stubGlobal('fetch', fetchMock)
    try {
      const onFinalizar = renderSepa()
      fireEvent.click(screen.getByText('wizard.finalizar'))
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1)) // premisa: el envío salió
      expect(await screen.findByTestId('alta-guardado-fallido')).toBeTruthy()
      expect(m.loggerError).toHaveBeenCalledWith('alta: guardado fallido (sepa/mandato)', {
        paso: 'sepa',
        origen: 'mandato',
        clave: 'alta.sepa.errors.guardado',
      })
      expect(m.toastError).not.toHaveBeenCalled()
      expect(onFinalizar).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('el envío del mandato lanza (la red): es un fallo, no un silencio', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('red'))
    vi.stubGlobal('fetch', fetchMock)
    try {
      renderSepa()
      fireEvent.click(screen.getByText('wizard.finalizar'))
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
      expect(await screen.findByText('alta.guardado_fallido.sin_conexion')).toBeTruthy()
      expect(m.loggerError).toHaveBeenCalledTimes(1)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('la ficha no se abre para firmar: va a Sentry y se queda escrito', async () => {
    m.abrirFichaParaFirmar.mockResolvedValue({ success: false, error: 'alta.firma.errors.leer' })
    render(
      <PasoFirma
        ninoId={NINO}
        contexto="alta"
        puedeLeerFichaMedica
        nombreInicial="Tutor Pruebas"
        onFirmado={vi.fn()}
      />
    )
    fireEvent.click(screen.getByTestId('abrir-ficha'))
    await waitFor(() => expect(m.abrirFichaParaFirmar).toHaveBeenCalledWith(NINO)) // premisa
    expect(await screen.findByTestId('alta-guardado-fallido')).toBeTruthy()
    expect(m.loggerError).toHaveBeenCalledWith('alta: guardado fallido (firma/abrir_ficha)', {
      paso: 'firma',
      origen: 'abrir_ficha',
      clave: 'alta.firma.errors.leer',
    })
    expect(m.toastError).not.toHaveBeenCalled()
  })
})
