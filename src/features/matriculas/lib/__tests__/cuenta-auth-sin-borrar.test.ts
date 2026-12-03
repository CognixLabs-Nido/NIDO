// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * `borrarCuentasDeAuth` (decisión del responsable del 2026-12-03): si fallan a la vez el borrado de la cuenta de Auth
 * y su anonimización (el email de la purga), `cuentas_auth_huerfanas` ya no la encuentra y nadie la vuelve a
 * intentar. Esa cuenta perdida va al panel de plataforma (`cuenta_auth_sin_borrar`, clave = la cuenta). Si la
 * anonimización entra, no hace falta: el barrido la reintenta. Fixtures ficticios.
 */
const { estado, avisos } = vi.hoisted(() => ({
  estado: { borrarFalla: false, anonimizarFalla: false },
  avisos: [] as [string, string, string][],
}))
const CAIDA = { message: 'caída', status: 500 }

vi.mock('@/shared/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn() } }))
vi.mock('@/features/plataforma/lib/avisos', () => ({
  avisarPlataforma: async (tipo: string, clave: string, detalle: string) => {
    avisos.push([tipo, clave, detalle])
  },
}))

const service = {
  storage: {
    from: () => ({
      list: async () => ({ data: [], error: null }),
      remove: async () => ({ error: null }),
    }),
  },
  auth: {
    admin: {
      deleteUser: async () => ({ error: estado.borrarFalla ? CAIDA : null }),
      updateUserById: async () => ({ error: estado.anonimizarFalla ? CAIDA : null }),
    },
  },
}

const { borrarCuentasDeAuth } = await import('../alta-sin-terminar')

beforeEach(() => {
  estado.borrarFalla = false
  estado.anonimizarFalla = false
  avisos.length = 0
})

describe('la cuenta de Auth que no se borra ni se anonimiza', () => {
  it('premisa: con el borrado bien, ningún aviso', async () => {
    await borrarCuentasDeAuth(service as never, ['c-1'])
    expect(avisos).toEqual([])
  })

  it('con el borrado caído y la anonimización bien, tampoco: el barrido la reintenta', async () => {
    estado.borrarFalla = true
    await borrarCuentasDeAuth(service as never, ['c-1'])
    expect(avisos).toEqual([])
  })

  it('con los dos caídos: aviso de plataforma por cada cuenta, y sigue con las demás', async () => {
    estado.borrarFalla = true
    estado.anonimizarFalla = true
    await borrarCuentasDeAuth(service as never, ['c-1', 'c-2'])
    expect(avisos).toEqual([
      ['cuenta_auth_sin_borrar', 'c-1', 'borrar y anonimizar'],
      ['cuenta_auth_sin_borrar', 'c-2', 'borrar y anonimizar'],
    ])
  })
})
