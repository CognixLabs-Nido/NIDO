import { beforeEach, describe, expect, it, vi } from 'vitest'

import { LecturaFallida } from '@/shared/lib/lectura-fallida'

// El Inicio de la app (`/api/app/v1/inicio`): un contador que no se puede leer viaja como `null` («?» en la
// tarjeta), nunca como 0. Es lo que la entrada de `fallo-que-se-pierde.lista.json` para esta ruta afirma: el
// escáner no ve que el `null` de `oNoLeido` sale tal cual en el JSON.

const lecturas = vi.hoisted(() => ({
  mensajes: vi.fn(),
  recordatorios: vi.fn(),
  citas: vi.fn(),
  pendientes: vi.fn(),
  estado: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/app-movil/ruta', async (original) => ({
  ...(await original<typeof import('@/lib/app-movil/ruta')>()),
  rutaDeLaApp: (_request: Request, fn: () => Promise<Response>) => fn(),
}))
vi.mock('@/features/centros/contexto/get-contexto-centro', () => ({
  getEstadoCentro: lecturas.estado,
}))
vi.mock('@/features/messaging/queries/count-no-leidos', () => ({
  countNoLeidos: lecturas.mensajes,
}))
vi.mock('@/features/recordatorios/queries/contar-pendientes', () => ({
  contarRecordatoriosPendientes: lecturas.recordatorios,
}))
vi.mock('@/features/agenda/queries/contar-invitaciones-pendientes', () => ({
  contarInvitacionesPendientes: lecturas.citas,
}))
vi.mock('@/features/cambios-pendientes/queries/get-cola', () => ({
  contarCambiosPendientes: lecturas.pendientes,
}))
vi.mock('@/shared/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}))

const { GET } = await import('@/app/api/app/v1/inicio/route')

const CENTRO = '00000000-0000-4000-8000-0000000000c1'
const activo = (rol: 'admin' | 'tutor_legal') => ({
  tipo: 'activo',
  contexto: {
    centroId: CENTRO,
    rol,
    roles: [rol],
    rolActivo: rol,
    esResponsable: rol === 'admin',
    esSuperusuario: false,
  },
})
const falla = (donde: string) => Promise.reject(new LecturaFallida(donde, { message: 'x' }))

async function contadores(): Promise<Record<string, unknown>> {
  const r = await GET(new Request('http://nido.test/api/app/v1/inicio'))
  expect(r.status).toBe(200)
  const cuerpo = (await r.json()) as { data: { contadores: Record<string, unknown> } }
  return cuerpo.data.contadores
}

describe('el Inicio de la app: un contador que no se lee es null, nunca 0', () => {
  beforeEach(() => {
    lecturas.mensajes.mockResolvedValue({ total: 3 })
    lecturas.recordatorios.mockResolvedValue(2)
    lecturas.citas.mockResolvedValue(1)
    lecturas.pendientes.mockResolvedValue(4)
  })

  it('premisa: con todo leído, cada contador trae su número', async () => {
    lecturas.estado.mockResolvedValue(activo('admin'))
    expect(await contadores()).toEqual({ mensajes: 3, recordatorios: 2, citas: 1, pendientes: 4 })
  })

  it('con las lecturas caídas, los cuatro llegan null y la clave sigue ahí', async () => {
    lecturas.estado.mockResolvedValue(activo('admin'))
    lecturas.mensajes.mockImplementation(() => falla('countNoLeidos'))
    lecturas.recordatorios.mockImplementation(() => falla('contarRecordatoriosPendientes'))
    lecturas.citas.mockImplementation(() => falla('contarInvitacionesPendientes'))
    lecturas.pendientes.mockImplementation(() => falla('contarCambiosPendientes'))
    const c = await contadores()
    expect(c).toEqual({ mensajes: null, recordatorios: null, citas: null, pendientes: null })
    for (const k of ['mensajes', 'recordatorios', 'citas', 'pendientes']) expect(k in c).toBe(true)
  })

  it('la familia no trae pendientes, ni la lee', async () => {
    lecturas.estado.mockResolvedValue(activo('tutor_legal'))
    lecturas.pendientes.mockClear()
    expect(await contadores()).toEqual({ mensajes: 3, recordatorios: 2, citas: 1 })
    expect(lecturas.pendientes).not.toHaveBeenCalled()
  })
})
