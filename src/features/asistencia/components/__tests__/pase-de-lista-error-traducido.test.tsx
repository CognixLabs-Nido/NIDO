import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'

import es from '../../../../../messages/es.json'
import { hoyMadrid } from '@/features/agenda-diaria/lib/fecha'

/**
 * El error del pase de lista se lee como frase, no como clave (2026-12-17). Con Auth caído, guardar el pase
 * contesta `common.lectura_fallida`; la tabla pinta el texto que recibe, y el cliente le pasaba la CLAVE
 * cruda: la profe leía «common.lectura_fallida» (y, antes, «asistencia.errors.fuera_de_ventana»).
 */
const accion = vi.hoisted(() => ({
  resultado: { success: false, error: 'common.lectura_fallida' },
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock('../use-asistencia-realtime', () => ({ useAsistenciaRealtime: () => undefined }))
vi.mock('../AsistenciaDayPicker', () => ({ AsistenciaDayPicker: () => null }))
vi.mock('../../actions/batch-upsert-asistencias', () => ({
  batchUpsertAsistencias: vi.fn(async () => accion.resultado),
}))

const { PaseDeListaCliente } = await import('../PaseDeListaCliente')

const FILA = {
  nino: {
    id: 'n1',
    nombre: 'Niño',
    apellidos: 'Ficticio',
    fecha_nacimiento: '2024-01-01',
    foto_url: null,
  },
  asistencia: null,
  ausencia: null,
  alertas: { alergia_grave: false, medicacion: false },
}

function pintar() {
  render(
    <NextIntlClientProvider locale="es" messages={es} timeZone="Europe/Madrid">
      <PaseDeListaCliente aulaId="a1" locale="es" fecha={hoyMadrid()} filas={[FILA]} />
    </NextIntlClientProvider>
  )
}

describe('PaseDeListaCliente — el error de guardar', () => {
  it.each([
    ['common.lectura_fallida', es.common.lectura_fallida],
    ['asistencia.errors.fuera_de_ventana', es.asistencia.errors.fuera_de_ventana],
  ])('%s sale como su frase, nunca como la clave', async (clave, frase) => {
    accion.resultado = { success: false, error: clave }
    pintar()
    // Premisa: la tabla editable está pintada (si no, no hay nada que guardar ni que fallar).
    fireEvent.click(screen.getByTestId('pase-cell-n1-estado-ausente'))
    fireEvent.click(screen.getByTestId('pase-submit'))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(frase))
    expect(screen.queryByText(clave)).toBeNull()
  })
})
