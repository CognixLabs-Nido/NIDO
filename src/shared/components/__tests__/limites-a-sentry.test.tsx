// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import es from '../../../../messages/es.json'

const captureException = vi.fn()
vi.mock('@sentry/nextjs', () => ({ captureException: (...a: unknown[]) => captureException(...a) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

import { LecturaFallida } from '@/shared/lib/lectura-fallida'

import { ErrorDeSeccion } from '../ErrorDeSeccion'
import { LimiteSeccion } from '../LimiteSeccion'

/**
 * Un error recogido por un límite de React no llega a Sentry por sí solo: React lo da por manejado.
 * Medido con el receptor falso (19-12-2026): un error suelto del navegador llegaba; el mismo error
 * dentro de `LimiteSeccion` o de un `error.tsx` (ErrorDeSeccion), no. Los dos límites lo mandan ahora,
 * salvo el que trae `digest`: nació en el servidor y ya lo mandó `onRequestError` allí.
 */
const conIntl = (ui: React.ReactNode) =>
  render(
    <NextIntlClientProvider locale="es" messages={es}>
      {ui}
    </NextIntlClientProvider>
  )

function Lanza({ error }: { error: Error }): React.ReactNode {
  throw error
}

const delServidor = () => Object.assign(new Error('render del servidor'), { digest: '1234567890' })

beforeEach(() => {
  captureException.mockClear()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('LimiteSeccion manda a Sentry lo que recoge', () => {
  it('un fallo del navegador dentro de la sección llega a Sentry, una vez y con su error', () => {
    const fallo = new Error('fallo del navegador')
    conIntl(
      <LimiteSeccion>
        <Lanza error={fallo} />
      </LimiteSeccion>
    )
    expect(
      screen.getByTestId('fallo-programa-seccion'),
      'premisa: el límite lo recogió'
    ).toBeTruthy()
    expect(captureException).toHaveBeenCalledTimes(1)
    expect(captureException.mock.calls[0]?.[0]).toBe(fallo)
  })

  it('un fallo con digest (del servidor) no se manda otra vez desde el navegador', () => {
    conIntl(
      <LimiteSeccion>
        <Lanza error={delServidor()} />
      </LimiteSeccion>
    )
    expect(
      screen.getByTestId('fallo-programa-seccion'),
      'premisa: el límite lo recogió'
    ).toBeTruthy()
    expect(captureException).not.toHaveBeenCalled()
  })

  it('una LecturaFallida del NAVEGADOR (trae digest, el de lectura) sí llega a Sentry', () => {
    const fallo = new LecturaFallida('prueba', { message: 'sin respuesta' })
    expect(fallo.digest, 'premisa: la lectura trae digest').toBeTruthy()
    conIntl(
      <LimiteSeccion>
        <Lanza error={fallo} />
      </LimiteSeccion>
    )
    expect(
      screen.getByTestId('no-se-pudo-leer-seccion'),
      'premisa: el límite lo recogió'
    ).toBeTruthy()
    expect(captureException).toHaveBeenCalledTimes(1)
    expect(captureException.mock.calls[0]?.[0]).toBe(fallo)
  })

  it('una sección que no falla no manda nada', () => {
    conIntl(
      <LimiteSeccion>
        <p>contenido</p>
      </LimiteSeccion>
    )
    expect(screen.getByText('contenido'), 'premisa: la sección se pintó').toBeTruthy()
    expect(captureException).not.toHaveBeenCalled()
  })
})

describe('ErrorDeSeccion (el error.tsx común) manda a Sentry lo que recoge', () => {
  it('un fallo del navegador llega a Sentry, una vez y con su error', () => {
    const fallo = new Error('fallo del navegador')
    conIntl(<ErrorDeSeccion error={fallo} reset={vi.fn()} />)
    expect(
      screen.getByTestId('fallo-programa-pagina'),
      'premisa: el cartel de la página'
    ).toBeTruthy()
    expect(captureException).toHaveBeenCalledTimes(1)
    expect(captureException.mock.calls[0]?.[0]).toBe(fallo)
  })

  it('un fallo con digest (del servidor) no se manda otra vez desde el navegador', () => {
    conIntl(<ErrorDeSeccion error={delServidor()} reset={vi.fn()} />)
    expect(
      screen.getByTestId('fallo-programa-pagina'),
      'premisa: el cartel de la página'
    ).toBeTruthy()
    expect(captureException).not.toHaveBeenCalled()
  })
})
