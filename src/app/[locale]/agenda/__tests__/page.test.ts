import { describe, expect, it, vi } from 'vitest'

/**
 * La ruta vieja de las citas (2026-12-16): `/agenda` redirige a `/citas` con la query entera, para que un
 * enlace guardado con `?vista=&fecha=` abra lo mismo que antes.
 */

vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`)
  },
}))

const { default: AgendaRedirigeACitasPage } = await import('../page')

function abrir(locale: string, sp: Record<string, string | string[] | undefined>) {
  return AgendaRedirigeACitasPage({
    params: Promise.resolve({ locale }),
    searchParams: Promise.resolve(sp),
  })
}

describe('/agenda redirige a /citas', () => {
  it('sin query, a /citas a secas', async () => {
    await expect(abrir('es', {})).rejects.toThrow(/^REDIRECT:\/es\/citas$/)
  })

  it('conserva vista y fecha', async () => {
    await expect(abrir('va', { vista: 'semana', fecha: '2026-12-16' })).rejects.toThrow(
      /^REDIRECT:\/va\/citas\?vista=semana&fecha=2026-12-16$/
    )
  })

  it('conserva también lo que no conoce, con sus valores repetidos, y escapa lo que hay que escapar', async () => {
    await expect(abrir('en', { a: ['1', '2'], b: 'x y&z', c: undefined })).rejects.toThrow(
      /^REDIRECT:\/en\/citas\?a=1&a=2&b=x\+y%26z$/
    )
  })
})
