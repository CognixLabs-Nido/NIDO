// @vitest-environment jsdom
import { render, screen, fireEvent } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'

import es from '../../../../messages/es.json'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

import { LecturaFallida, PREFIJO_DIGEST_LECTURA } from '@/shared/lib/lectura-fallida'

import { ContadorNoLeido } from '../ContadorNoLeido'
import { ErrorDeSeccion } from '../ErrorDeSeccion'
import { LimiteSeccion } from '../LimiteSeccion'

/**
 * Censo C (decisión de Jose del 2026-11-25): las formas de pintar «no se ha podido leer». Cada una tiene su
 * mutación por GRUPO (no por sitio): la página entera (`error.tsx` → ErrorDeSeccion), una sección
 * (`LimiteSeccion`) y un contador del menú (`ContadorNoLeido`).
 */
const conIntl = (ui: React.ReactNode) =>
  render(
    <NextIntlClientProvider locale="es" messages={es}>
      {ui}
    </NextIntlClientProvider>
  )

function Revienta({ error }: { error: unknown }): React.ReactNode {
  throw error
}

const lectura = () => new LecturaFallida('prueba', { message: 'sin respuesta' })
/** Como llega al navegador en producción un error del servidor: sin nombre ni mensaje, solo el `digest`. */
const delServidor = (digest: string) => Object.assign(new Error('render del servidor'), { digest })

describe('pintar «no se ha podido leer»', () => {
  it('la página entera: el error.tsx común lo dice y «Reintentar» vuelve a renderizar', () => {
    const reset = vi.fn()
    conIntl(<ErrorDeSeccion error={lectura()} reset={reset} />)
    expect(screen.getByTestId('no-se-pudo-leer-pagina')).toBeTruthy()
    expect(screen.getByText(es.common.lectura.pagina)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: es.common.lectura.reintentar }))
    expect(reset).toHaveBeenCalledTimes(1)
  })

  it('una sección: lo que falla lo dice, y lo de al lado se sigue viendo', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    conIntl(
      <div>
        <p>el pase de lista sigue</p>
        <LimiteSeccion>
          <Revienta error={lectura()} />
        </LimiteSeccion>
      </div>
    )
    expect(screen.getByText('el pase de lista sigue'), 'premisa: lo de al lado está').toBeTruthy()
    expect(screen.getByTestId('no-se-pudo-leer-seccion')).toBeTruthy()
    expect(screen.getByText(es.common.lectura.seccion)).toBeTruthy()
  })

  it('una sección cuya lectura falló en el SERVIDOR (solo llega el digest de lectura): cartel de lectura', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    conIntl(
      <LimiteSeccion>
        <Revienta error={delServidor(`${PREFIJO_DIGEST_LECTURA}abc`)} />
      </LimiteSeccion>
    )
    expect(screen.getByTestId('no-se-pudo-leer-seccion')).toBeTruthy()
    expect(screen.queryByTestId('fallo-programa-seccion')).toBeNull()
  })

  it('una sección que lee bien no pinta ningún aviso', () => {
    conIntl(
      <LimiteSeccion>
        <p>contenido</p>
      </LimiteSeccion>
    )
    expect(screen.getByText('contenido')).toBeTruthy()
    expect(screen.queryByTestId('no-se-pudo-leer-seccion')).toBeNull()
  })

  it('un contador que no se pudo leer: «?», nunca un 0', () => {
    conIntl(<ContadorNoLeido />)
    const b = screen.getByTestId('contador-no-leido')
    expect(b.textContent).toBe('?')
    expect(b.getAttribute('aria-label')).toBe(es.common.lectura.contador)
  })
})

/**
 * Decisiones del 2026-12-20: un crash no se ve como una lectura fallida. Textos recortados; «Recargar» en la
 * página y nada en «una parte».
 */
describe('un fallo del programa no se pinta como una lectura', () => {
  it('la página: su texto y «Recargar», nunca el cartel de lectura ni «Reintentar»', () => {
    const reset = vi.fn()
    conIntl(<ErrorDeSeccion error={new TypeError('x is undefined')} reset={reset} />)
    expect(screen.getByTestId('fallo-programa-pagina')).toBeTruthy()
    expect(screen.getByText(es.common.fallo_programa.pagina)).toBeTruthy()
    expect(screen.queryByTestId('no-se-pudo-leer-pagina')).toBeNull()
    expect(screen.queryByRole('button', { name: es.common.lectura.reintentar })).toBeNull()
    expect(screen.getByRole('button', { name: es.common.fallo_programa.recargar })).toBeTruthy()
    expect(reset).not.toHaveBeenCalled()
  })

  it('la página, con un error del servidor que no es de lectura (otro digest): fallo del programa', () => {
    conIntl(<ErrorDeSeccion error={delServidor('1234567890')} reset={vi.fn()} />)
    expect(screen.getByTestId('fallo-programa-pagina')).toBeTruthy()
  })

  it('la página, con el digest de una lectura del servidor: el cartel de lectura', () => {
    conIntl(<ErrorDeSeccion error={delServidor(`${PREFIJO_DIGEST_LECTURA}abc`)} reset={vi.fn()} />)
    expect(screen.getByTestId('no-se-pudo-leer-pagina')).toBeTruthy()
    expect(screen.queryByTestId('fallo-programa-pagina')).toBeNull()
  })

  it('una sección: su texto, sin botón, y lo de al lado se sigue viendo', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    conIntl(
      <div>
        <p>el pase de lista sigue</p>
        <LimiteSeccion>
          <Revienta error={new TypeError('x is undefined')} />
        </LimiteSeccion>
      </div>
    )
    expect(screen.getByText('el pase de lista sigue'), 'premisa: lo de al lado está').toBeTruthy()
    const aviso = screen.getByTestId('fallo-programa-seccion')
    expect(screen.getByText(es.common.fallo_programa.seccion)).toBeTruthy()
    expect(aviso.querySelector('button')).toBeNull()
    expect(screen.queryByTestId('no-se-pudo-leer-seccion')).toBeNull()
  })
})
