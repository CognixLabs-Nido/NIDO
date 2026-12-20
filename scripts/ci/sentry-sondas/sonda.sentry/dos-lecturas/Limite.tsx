'use client'

import { Component, type ReactNode } from 'react'

// Sonda del check de Sentry (scripts/ci/sentry-sondas/LEEME.md): un límite que recoge y no pinta nada, para que
// cada lectura de la página reviente por su lado y la otra se siga renderizando.
export class Limite extends Component<{ children: ReactNode }, { fallo: boolean }> {
  state = { fallo: false }

  static getDerivedStateFromError(): { fallo: boolean } {
    return { fallo: true }
  }

  render() {
    return this.state.fallo ? null : this.props.children
  }
}
