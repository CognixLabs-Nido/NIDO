'use client'

import { Component, type ReactNode } from 'react'

import { seVeComoLectura } from '@/shared/lib/lectura-fallida'
import { capturarFalloDeLimite } from '@/shared/lib/sentry/capturar-fallo-de-limite'

import { FalloDelPrograma } from './FalloDelPrograma'
import { NoSePudoLeer } from './NoSePudoLeer'

interface Props {
  children: ReactNode
}

/**
 * Aísla una SECCIÓN (censo C, 2026-11-25): si algo dentro falla al leer (una `LecturaFallida`, también la
 * que lanza un componente de servidor de dentro), esta parte dice «no se ha podido leer» y el resto de la
 * pantalla sigue funcionando. Sin ella, el fallo sube al `error.tsx` y se lleva la página entera.
 *
 * Solo una LECTURA dice «no se ha podido leer», con «Reintentar» (decisión del 2026-12-20, «un crash no se ve
 * como una lectura fallida»). Un fallo del programa dice que esta parte ha fallado y que el resto funciona, sin
 * botón (`FalloDelPrograma`).
 */
export class LimiteSeccion extends Component<Props, { fallo: 'lectura' | 'programa' | null }> {
  state: { fallo: 'lectura' | 'programa' | null } = { fallo: null }

  static getDerivedStateFromError(error: unknown): { fallo: 'lectura' | 'programa' } {
    return { fallo: seVeComoLectura(error) ? 'lectura' : 'programa' }
  }

  componentDidCatch(error: unknown) {
    capturarFalloDeLimite(error)
  }

  render() {
    if (this.state.fallo === 'programa') return <FalloDelPrograma alcance="seccion" />
    if (this.state.fallo === 'lectura') {
      return <NoSePudoLeer alcance="seccion" reintentar={() => this.setState({ fallo: null })} />
    }
    return this.props.children
  }
}
