import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'

import es from '../../../../../messages/es.json'

/**
 * El error de «reportar ausencia» se lee como frase, no como clave (2026-12-17). Con Auth caído, crearAusencia
 * contesta `common.lectura_fallida`; el diálogo pintaba la CLAVE cruda.
 */
const accion = vi.hoisted(() => ({
  resultado: { success: false, error: 'common.lectura_fallida' },
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock('../../actions/crear-ausencia', () => ({
  crearAusencia: vi.fn(async () => accion.resultado),
}))
vi.mock('../../actions/cancelar-ausencia', () => ({ cancelarAusencia: vi.fn() }))

const { AusenciasFamiliaSection } = await import('../AusenciasFamiliaSection')

describe('AusenciasFamiliaSection — el error de reportar', () => {
  it.each([
    ['common.lectura_fallida', es.common.lectura_fallida],
    ['ausencia.errors.guardar_fallo', es.ausencia.errors.guardar_fallo],
  ])('%s sale como su frase, nunca como la clave', async (clave, frase) => {
    accion.resultado = { success: false, error: clave }
    render(
      <NextIntlClientProvider locale="es" messages={es} timeZone="Europe/Madrid">
        <AusenciasFamiliaSection ninoId="n1" ausencias={[]} puedeReportar />
      </NextIntlClientProvider>
    )
    fireEvent.click(screen.getByTestId('ausencia-reportar-boton'))
    fireEvent.click(await screen.findByTestId('ausencia-guardar'))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(frase))
    expect(screen.queryByText(clave)).toBeNull()
  })
})
