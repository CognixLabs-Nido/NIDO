import { render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it } from 'vitest'

import es from '../../../../../../messages/es.json'

const { default: InvitationExpiredPage } = await import('../page')

async function pintar(motivo?: string) {
  const nodo = await InvitationExpiredPage({
    params: Promise.resolve({ locale: 'es' }),
    searchParams: Promise.resolve(motivo ? { motivo } : {}),
  })
  render(
    <NextIntlClientProvider locale="es" messages={es}>
      {nodo}
    </NextIntlClientProvider>
  )
}

describe('/invitation/expired', () => {
  it('motivo=aceptada: dice que ya se aceptó y lleva a entrar, sin «pide una nueva invitación»', async () => {
    await pintar('aceptada')
    expect(screen.getByText(es.auth.invitation.aceptada.title)).toBeInTheDocument()
    expect(screen.queryByText(es.auth.invitation.invalid.description)).toBeNull()
    expect(
      screen.getByRole('link', { name: es.auth.invitation.invalid.go_to_login })
    ).toHaveAttribute('href', '/es/login')
  })

  it('sin motivo: el enlace que ya no vale, como antes', async () => {
    await pintar()
    expect(screen.getByText(es.auth.invitation.invalid.title)).toBeInTheDocument()
    expect(screen.queryByText(es.auth.invitation.aceptada.title)).toBeNull()
  })
})
