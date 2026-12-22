import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { IdentidadInicial } from '../../lib/tipos'

/**
 * Los campos de la fase 5b (decisiones del responsable del 2026-11-10): lugar de nacimiento,
 * nacionalidad y hermanos obligatorios; las observaciones con el aviso de que lo médico va en la
 * ficha médica; «cómo nos has conocido» solo a familias nuevas en el centro (lo decide la página y
 * llega como `mostrarComoNosConocio`), y sin la pregunta en pantalla no se manda nada (NULL = dejar
 * lo guardado).
 *
 * Desde el 2026-12-21 (el orden de las pantallas) viven en dos: el lugar, la nacionalidad y la tarjeta
 * en «Datos del menor» (`PasoMenor`); los hermanos, las observaciones y «cómo nos conociste» en
 * «Familia» (`PasoFamilia`).
 */
const m = vi.hoisted(() => ({
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  actualizarNinoTutor: vi.fn(),
  actualizarNinoFamilia: vi.fn(),
}))

// `has`: el mensaje de error de un campo (`FormMessage`) pregunta si la clave existe.
vi.mock('next-intl', () => ({
  useTranslations: () => Object.assign((key: string) => key, { has: () => true }),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))
vi.mock('sonner', () => ({ toast: { success: m.toastSuccess, error: m.toastError } }))
vi.mock('@/features/autorizaciones/actions/crear-imagen', () => ({
  crearImagenAutorizacion: vi.fn(),
}))
vi.mock('@/features/datos-pedagogicos/actions/upsert-datos-pedagogicos', () => ({
  upsertDatosPedagogicos: vi.fn(),
}))
vi.mock('@/features/ninos/actions/actualizar-nino-tutor', () => ({
  actualizarNinoTutor: m.actualizarNinoTutor,
}))
vi.mock('../../actions/actualizar-nino-familia', () => ({
  actualizarNinoFamilia: m.actualizarNinoFamilia,
}))
vi.mock('@/features/autorizaciones/components/FirmarAutorizacionPanel', () => ({
  FirmarAutorizacionPanel: () => <div />,
}))
vi.mock('@/features/datos-pedagogicos/components/DatosPedagogicosForm', () => ({
  DatosPedagogicosForm: () => <div />,
}))
vi.mock('@/features/ninos/components/SubirFotoNino', () => ({ SubirFotoNino: () => <div /> }))
vi.mock('../SubirDocumentoPdf', () => ({ SubirDocumentoPdf: () => <div /> }))
vi.mock('../AcuseAltaCheckbox', () => ({ AcuseAltaCheckbox: () => <div /> }))

import { PasoFamilia } from '../PasoFamilia'
import { PasoMenor } from '../PasoMenor'

const NINO = '22222222-2222-4222-8222-222222222222'

const IDENTIDAD: IdentidadInicial = {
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

function renderFamilia(over: Partial<IdentidadInicial> = {}, mostrarComo = false) {
  return render(
    <PasoFamilia
      locale="es"
      ninoId={NINO}
      identidadInicial={{ ...IDENTIDAD, ...over }}
      mostrarComoNosConocio={mostrarComo}
      estadoCivilInicial={null}
      // Lo demás que el cierre exige de esta pantalla, ya hecho: aquí se miden los campos.
      libroFamiliaUrl="https://almacen.test/libro.pdf"
      onNext={vi.fn()}
      onBack={vi.fn()}
    />
  )
}

function renderPaso(over: Partial<IdentidadInicial> = {}) {
  return render(
    <PasoMenor
      locale="es"
      ninoId={NINO}
      ninoNombre="Niño Demo 1"
      identidadInicial={{ ...IDENTIDAD, ...over }}
      direccionInicial={{
        direccion_calle: 'Mayor',
        direccion_numero: '1',
        direccion_cp: '46001',
        direccion_ciudad: 'Valencia',
      }}
      // Lo demás que el cierre exige de esta pantalla (la imagen), ya hecho: aquí se mide la identidad.
      fotoInicialUrl={null}
      imagenPanel={null}
      imagenSinPlantilla={false}
      imagenAceptado={false}
      miRespuestaImagen="si"
      currentUserId="11111111-1111-4111-8111-111111111111"
      currentUserNombre="Tutor Pruebas"
      onDireccionChange={vi.fn()}
      onNext={vi.fn()}
      onBack={vi.fn()}
    />
  )
}

async function guardar() {
  m.actualizarNinoTutor.mockResolvedValue({
    success: true,
    data: { id: NINO, pendienteValidacion: false },
  })
  m.actualizarNinoFamilia.mockResolvedValue({ success: true, data: { id: NINO } })
  // Desde el 2026-12-21 la identidad la guarda «Siguiente»: el botón «Guardar datos» ya no existe.
  fireEvent.click(screen.getByText('wizard.siguiente'))
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('Familia — los campos de la fase 5', () => {
  it('familia que ya tiene otro niño en el centro: no se pregunta, y no se manda nada', async () => {
    renderFamilia({}, false)
    expect(screen.queryByTestId('pregunta-como-nos-conocio')).toBeNull()
    await guardar()
    await waitFor(() => expect(m.actualizarNinoTutor).toHaveBeenCalledTimes(1))
    // premisa: el formulario pasó la validación (si no, la alerta de «falta» estaría en pantalla)
    expect(screen.queryByTestId('alta-falta-obligatorio')).toBeNull()
    expect(m.actualizarNinoTutor.mock.calls[0]![0]).toMatchObject({
      como_nos_conocio: null,
      como_nos_conocio_otro: null,
      hermanos_total: 1,
      hermanos_lugar: 1,
    })
  })

  it('familia nueva: se pregunta, y lo que se contestó viaja', async () => {
    renderFamilia({ como_nos_conocio: 'recomendacion' }, true)
    expect(screen.getByTestId('pregunta-como-nos-conocio')).toBeTruthy()
    await guardar()
    await waitFor(() => expect(m.actualizarNinoTutor).toHaveBeenCalledTimes(1))
    expect(m.actualizarNinoTutor.mock.calls[0]![0]).toMatchObject({
      como_nos_conocio: 'recomendacion',
    })
  })

  it('las observaciones llevan el aviso de que lo médico va en la ficha médica', () => {
    renderFamilia()
    expect(screen.getByTestId('aviso-observaciones-medico').textContent).toBe(
      'menor.observaciones_aviso'
    )
  })

  it('sin hermanos, no se guarda lo de la familia', async () => {
    renderFamilia({ hermanos_total: null, hermanos_lugar: null })
    await guardar()
    expect((await screen.findAllByText('nino.validation.hermanos_requeridos')).length).toBe(2)
    expect(m.actualizarNinoTutor).not.toHaveBeenCalled()
  })
})

describe('Datos del menor — los campos de la fase 5', () => {
  it('con todo, la identidad viaja con el lugar, la nacionalidad y la tarjeta', async () => {
    renderPaso()
    await guardar()
    await waitFor(() => expect(m.actualizarNinoTutor).toHaveBeenCalledTimes(1))
    expect(screen.queryByTestId('alta-falta-obligatorio')).toBeNull()
    expect(m.actualizarNinoTutor.mock.calls[0]![0]).toMatchObject({
      lugar_nacimiento: 'Valencia',
      nacionalidad: 'española',
      sip: '12345678',
    })
  })

  it('sin lugar de nacimiento, nacionalidad o tarjeta sanitaria, no se guarda la identidad', async () => {
    const casos: [Partial<IdentidadInicial>, string][] = [
      [{ lugar_nacimiento: null }, 'nino.validation.lugar_requerido'],
      [{ nacionalidad: null }, 'nino.validation.nacionalidad_requerida'],
      // Fase 7: la tarjeta sanitaria, obligatoria; y con una forma que no es de ninguna tarjeta.
      [{ sip: null }, 'nino.validation.sip_requerido'],
      [{ sip: 'M-12' }, 'nino.validation.sip_invalido'],
    ]
    for (const [falta, mensaje] of casos) {
      cleanup()
      vi.clearAllMocks()
      renderPaso(falta)
      await guardar()
      // El formulario lo para con el mensaje de ESE campo, y la identidad no se manda.
      expect.soft((await screen.findAllByText(mensaje)).length, mensaje).toBeGreaterThan(0)
      expect.soft(m.actualizarNinoTutor, mensaje).not.toHaveBeenCalled()
    }
  })
})
