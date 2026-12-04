import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * `destinatariosDeAdminFamilia`: el hilo con Dirección es del centro (`20270225120000`, decisiones
 * de Jose del 2026-12-02 y 2026-12-03). Si escribe la familia, el aviso va a toda la Dirección viva
 * del centro (filas vivas `admin` y `directora`); si escribe Dirección, a la familia solo si sigue
 * siendo tutora en el centro (`es_tutor_en_centro`, preguntado a la base). Nunca a quien escribe.
 * Con la base de verdad (la exdirectora, la directora nueva, la familia sin niño vivo) lo mide
 * `correspondencia-del-centro.rls.test.ts`; aquí, la forma de las lecturas y sus fallos.
 */

const servicio = vi.hoisted(() => ({
  roles: { data: [] as { usuario_id: string }[] | null, error: null as unknown },
  esTutora: { data: true as boolean | null, error: null as unknown },
  filtros: [] as [string, unknown][],
  rpc: [] as [string, unknown][],
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({
  createServiceRoleClient: () => ({
    from(tabla: string) {
      servicio.filtros.push(['from', tabla])
      const b: Record<string, unknown> = {}
      b.select = () => b
      b.eq = (c: string, v: unknown) => (servicio.filtros.push([`eq:${c}`, v]), b)
      b.in = (c: string, v: unknown) => (servicio.filtros.push([`in:${c}`, v]), b)
      b.is = (c: string, v: unknown) => {
        servicio.filtros.push([`is:${c}`, v])
        return Promise.resolve(servicio.roles)
      }
      return b
    },
    rpc(nombre: string, args: unknown) {
      servicio.rpc.push([nombre, args])
      return Promise.resolve(servicio.esTutora)
    },
  }),
}))

const { destinatariosDeAdminFamilia } = await import('../audiencia')

const CONV = { centro_id: 'centro-1', tutor_id: 'tutor-1' }

beforeEach(() => {
  servicio.roles = {
    data: [{ usuario_id: 'admin-1' }, { usuario_id: 'directora-2' }, { usuario_id: 'admin-1' }],
    error: null,
  }
  servicio.esTutora = { data: true, error: null }
  servicio.filtros = []
  servicio.rpc = []
})

describe('destinatariosDeAdminFamilia', () => {
  it('escribe la familia: toda la Dirección viva del centro, una vez cada una', async () => {
    expect(await destinatariosDeAdminFamilia(CONV, 'tutor-1')).toEqual(['admin-1', 'directora-2'])
    expect(servicio.filtros).toEqual([
      ['from', 'roles_usuario'],
      ['eq:centro_id', 'centro-1'],
      ['in:rol', ['admin', 'directora']],
      ['is:deleted_at', null],
    ])
    expect(servicio.rpc).toEqual([])
  })

  it('escribe la familia y la lectura de la Dirección falla: lanza, no «nadie»', async () => {
    servicio.roles = { data: null, error: { code: 'XX000', message: 'caída' } }
    await expect(destinatariosDeAdminFamilia(CONV, 'tutor-1')).rejects.toThrow()
  })

  it('escribe Dirección y la familia sigue en el centro: la familia', async () => {
    expect(await destinatariosDeAdminFamilia(CONV, 'directora-2')).toEqual(['tutor-1'])
    expect(servicio.rpc).toEqual([
      ['es_tutor_en_centro', { p_tutor_id: 'tutor-1', p_centro_id: 'centro-1' }],
    ])
    expect(servicio.filtros).toEqual([])
  })

  it('escribe Dirección y la familia ya no tiene niño vivo en el centro: nadie', async () => {
    servicio.esTutora = { data: false, error: null }
    expect(await destinatariosDeAdminFamilia(CONV, 'directora-2')).toEqual([])
  })

  it('escribe Dirección y la pregunta falla: lanza, no «nadie»', async () => {
    servicio.esTutora = { data: null, error: { code: 'XX000', message: 'caída' } }
    await expect(destinatariosDeAdminFamilia(CONV, 'directora-2')).rejects.toThrow()
  })

  it('quien escribe no se avisa a sí misma aunque sea Dirección', async () => {
    servicio.roles = { data: [{ usuario_id: 'tutor-1' }, { usuario_id: 'admin-1' }], error: null }
    expect(await destinatariosDeAdminFamilia(CONV, 'tutor-1')).toEqual(['admin-1'])
  })
})
