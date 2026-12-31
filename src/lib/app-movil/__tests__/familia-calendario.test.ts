import { beforeEach, describe, expect, it, vi } from 'vitest'

import { LecturaFallida } from '@/shared/lib/lectura-fallida'

// Las rutas del Calendario de la app (tramo 2; spec app-movil-familia.md): las puertas comunes, el mes con el cierre
// de la familia de verdad (`calendarioFamilia`, el de la página, y `esDeSuFamilia` sin simular), los días con su tipo
// resuelto, un evento (`eventoDeFamilia`: el mismo cierre, el centro y el roster de los niños por los que confirma) y
// confirmar la asistencia con la acción de la web. Con el `rutaDeLaApp` de verdad.

const m = vi.hoisted(() => ({
  estado: vi.fn(),
  alta: vi.fn(),
  ambito: vi.fn(),
  alcance: vi.fn(),
  dias: vi.fn(),
  eventos: vi.fn(),
  detalle: vi.fn(),
  hoy: vi.fn(),
  hoyDia: vi.fn(),
  confirmar: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({}) }))
vi.mock('@/features/auth/lib/leer-usuario', () => ({
  usuarioOLanza: async () => ({ id: '00000000-0000-4000-8000-0000000000aa' }),
}))
vi.mock('@/features/auth/lib/acuse-de-la-cuenta', () => ({ acusesQueFaltan: async () => [] }))
vi.mock('@/features/centros/contexto/get-contexto-centro', () => ({ getEstadoCentro: m.estado }))
vi.mock('@/features/alta/lib/gate-familia', async (original) => ({
  ...(await original<typeof import('@/features/alta/lib/gate-familia')>()),
  estadoAltaFamilia: m.alta,
}))
vi.mock('@/features/centros/contexto/ambito-familiar', () => ({ ambitoFamiliar: m.ambito }))
vi.mock('@/features/centros/contexto/alcance-como-familia', async (original) => ({
  ...(await original<typeof import('@/features/centros/contexto/alcance-como-familia')>()),
  alcanceComoFamilia: m.alcance,
}))
vi.mock('@/features/calendario-centro/queries/get-calendario-mes', () => ({
  getCalendarioMes: m.dias,
}))
vi.mock('@/features/eventos/queries/get-eventos-mes', () => ({ getEventosMes: m.eventos }))
vi.mock('@/features/eventos/queries/get-evento-detalle', () => ({ getEventoDetalle: m.detalle }))
vi.mock('@/features/eventos/lib/server-helpers', () => ({ hoyMadridYmd: m.hoy }))
vi.mock('@/features/agenda-diaria/lib/fecha', () => ({ hoyMadrid: m.hoyDia }))
vi.mock('@/features/eventos/actions/confirmar-asistencia', () => ({
  confirmarAsistencia: m.confirmar,
}))
vi.mock('@/shared/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}))

const mesRuta = await import('@/app/api/app/v1/familia/calendario/route')
const eventoRuta = await import('@/app/api/app/v1/familia/calendario/evento/[id]/route')
const confirmarRuta =
  await import('@/app/api/app/v1/familia/calendario/evento/[id]/confirmar/route')

const CENTRO = '00000000-0000-4000-8000-0000000000c1'
const OTRO_CENTRO = '00000000-0000-4000-8000-0000000000c2'
const ID = '00000000-0000-4000-8000-0000000000d1'
const HIJO = '00000000-0000-4000-8000-0000000000e1'
const ALUMNO = '00000000-0000-4000-8000-0000000000e2'
const AULA_HIJO = '00000000-0000-4000-8000-0000000000f1'
const AULA_SUYA = '00000000-0000-4000-8000-0000000000f2'
type Rol = 'admin' | 'profe' | 'tutor_legal' | 'autorizado'
const activo = (roles: Rol[], rolActivo: Rol = roles[0]!) => ({
  tipo: 'activo',
  contexto: {
    centroId: CENTRO,
    rol: roles[0],
    roles,
    rolActivo,
    esResponsable: roles.includes('admin'),
    esSuperusuario: false,
  },
})
const falla = () => Promise.reject(new LecturaFallida('prueba', { message: 'x' }))
const conToken = (url: string, init: RequestInit = {}) =>
  new Request(`http://nido.test/api/app/v1/${url}`, {
    ...init,
    headers: { authorization: 'Bearer token.de.prueba.de-la-app-movil', ...(init.headers ?? {}) },
  })
const params = { params: Promise.resolve({ id: ID }) }
const post = (cuerpo: unknown) =>
  conToken(`familia/calendario/evento/${ID}/confirmar`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo),
  })

const evento = (id: string, ambito: string, aula_id: string | null, nino_id: string | null) => ({
  id,
  ambito,
  tipo: 'fiesta',
  titulo: id,
  descripcion: null,
  lugar: null,
  fecha: '2027-01-15',
  fecha_fin: null,
  hora_inicio: null,
  hora_fin: null,
  requiere_confirmacion: true,
  estado: 'programado',
  aula_id,
  nino_id,
})
const EVENTOS = [
  evento('del-centro', 'centro', null, null),
  evento('aula-del-hijo', 'aula', AULA_HIJO, null),
  evento('aula-suya', 'aula', AULA_SUYA, null),
  evento('del-hijo', 'nino', null, HIJO),
  evento('del-alumno', 'nino', null, ALUMNO),
]
// La profesora-madre: su hijo y el aula de su hijo; la RLS le da además lo de su aula y su alumno.
const ALCANCE_PROFE_MADRE = {
  centroId: CENTRO,
  hijos: new Set([HIJO]),
  aulas: new Set([AULA_HIJO]),
}

const detalle = (over: Record<string, unknown> = {}) => ({
  evento: evento(ID, 'aula', AULA_HIJO, null),
  roster: [
    {
      nino_id: HIJO,
      nino_nombre: 'Hijo Demo',
      estado: 'pendiente',
      comentario: null,
      confirmado_at: null,
      puede_confirmar: true,
    },
    {
      nino_id: ALUMNO,
      nino_nombre: 'Alumno Demo',
      estado: 'confirmado',
      comentario: null,
      confirmado_at: null,
      puede_confirmar: false,
    },
  ],
  centro_id: CENTRO,
  es_autor: false,
  confirmaciones_leidas: true,
  ...over,
})

async function cuerpo(r: Response) {
  return (await r.json()) as {
    success: boolean
    data?: Record<string, unknown> & {
      dias?: { fecha: string; tipo: string; observaciones: string | null }[]
      eventos?: { id: string }[]
      roster?: { nino_id: string }[]
    }
    error?: string
  }
}

beforeEach(() => {
  for (const f of Object.values(m)) f.mockReset()
  m.estado.mockResolvedValue(activo(['tutor_legal']))
  m.alta.mockResolvedValue({ ninosEnAlta: [], hayNinoActivo: true })
  m.ambito.mockResolvedValue({ centroId: CENTRO, hijos: [] })
  m.alcance.mockResolvedValue(null)
  m.dias.mockResolvedValue([])
  m.eventos.mockResolvedValue(EVENTOS)
  m.detalle.mockResolvedValue(detalle())
  m.hoy.mockReturnValue('2027-01-10')
  m.hoyDia.mockReturnValue('2027-01-10')
})

describe('las puertas comunes de las rutas del Calendario', () => {
  const TODAS = [
    { nombre: 'familia/calendario', llamar: (r: Request) => mesRuta.GET(r) },
    { nombre: 'familia/calendario/evento/[id]', llamar: (r: Request) => eventoRuta.GET(r, params) },
    {
      nombre: 'familia/calendario/evento/[id]/confirmar',
      llamar: (r: Request) => confirmarRuta.POST(r, params),
    },
  ]

  it.each(TODAS)('$nombre: sin token, 401 app.sin_sesion, sin leer nada', async ({ llamar }) => {
    const r = await llamar(
      new Request('http://nido.test/api/app/v1/x', { method: 'POST', body: '{}' })
    )
    expect(r.status).toBe(401)
    expect((await cuerpo(r)).error).toBe('app.sin_sesion')
    expect(m.estado).not.toHaveBeenCalled()
  })

  it.each(TODAS)('$nombre: sin centro activo, 409 app.elegir_centro', async ({ llamar }) => {
    m.estado.mockResolvedValue({ tipo: 'sin_centro' })
    const r = await llamar(post({}))
    expect(r.status).toBe(409)
    expect((await cuerpo(r)).error).toBe('app.elegir_centro')
  })

  it.each(TODAS)(
    '$nombre: Dirección, y la profesora-madre con el perfil de profesora, 403 app.otra_area, sin leer ni escribir',
    async ({ llamar }) => {
      for (const estado of [activo(['admin']), activo(['profe', 'tutor_legal'], 'profe')]) {
        m.estado.mockResolvedValue(estado)
        const r = await llamar(post({}))
        expect(r.status).toBe(403)
        expect((await cuerpo(r)).error).toBe('app.otra_area')
      }
      for (const f of [m.dias, m.eventos, m.detalle, m.confirmar]) expect(f).not.toHaveBeenCalled()
    }
  )

  it.each(TODAS)('$nombre: con el alta pendiente, 409 app.alta_pendiente', async ({ llamar }) => {
    m.alta.mockResolvedValue({ ninosEnAlta: [HIJO], hayNinoActivo: false })
    const r = await llamar(post({}))
    expect(r.status).toBe(409)
    expect((await cuerpo(r)).error).toBe('app.alta_pendiente')
  })
})

describe('el mes', () => {
  it('lee el mes pedido del centro, y devuelve el año y el mes leídos', async () => {
    const r = await mesRuta.GET(conToken('familia/calendario?anio=2027&mes=1'))
    expect(r.status).toBe(200)
    expect(m.dias).toHaveBeenCalledWith(CENTRO, 2027, 1)
    expect(m.eventos).toHaveBeenCalledWith(CENTRO, 2027, 1)
    const d = (await cuerpo(r)).data!
    expect([d.anio, d.mes]).toEqual([2027, 1])
  })

  // Como la página: cada uno por su lado, el que no está bien formado es el de hoy en Madrid (2026-12).
  it.each([
    ['anio=27&mes=1', 2026, 1],
    ['anio=2027&mes=13', 2027, 12],
    ['anio=2027&mes=0', 2027, 12],
    ['mes=x', 2026, 12],
    ['', 2026, 12],
  ] as const)('con %s, lee %i-%i', async (q, anio, mes) => {
    m.hoyDia.mockReturnValue('2026-12-31')
    const r = await mesRuta.GET(conToken(`familia/calendario?${q}`))
    expect(m.eventos).toHaveBeenCalledWith(CENTRO, anio, mes)
    const d = (await cuerpo(r)).data!
    expect([d.anio, d.mes]).toEqual([anio, mes])
  })

  it('cada día del mes con su tipo resuelto: el que marcó el centro, o el de la semana', async () => {
    m.dias.mockResolvedValue([
      { fecha: '2027-01-06', tipo: 'festivo', observaciones: 'Reyes' },
      // Uno del borde del grid (el mes anterior): no es un día del mes.
      { fecha: '2026-12-31', tipo: 'vacaciones', observaciones: null },
    ])
    const r = await mesRuta.GET(conToken('familia/calendario?anio=2027&mes=1'))
    const dias = (await cuerpo(r)).data!.dias!
    expect(dias).toHaveLength(31)
    expect(dias[0]!.fecha).toBe('2027-01-01')
    expect(dias.find((x) => x.fecha === '2027-01-06')).toEqual({
      fecha: '2027-01-06',
      tipo: 'festivo',
      observaciones: 'Reyes',
    })
    // El sábado 2 y el lunes 4, sin marca: cerrado y lectivo.
    expect(dias.find((x) => x.fecha === '2027-01-02')?.tipo).toBe('cerrado')
    expect(dias.find((x) => x.fecha === '2027-01-04')?.tipo).toBe('lectivo')
    expect(dias.some((x) => x.fecha === '2026-12-31')).toBe(false)
  })

  it('a una familia, todos los eventos que la RLS le da', async () => {
    const r = await mesRuta.GET(conToken('familia/calendario?anio=2027&mes=1'))
    expect((await cuerpo(r)).data!.eventos!.map((e) => e.id)).toEqual(EVENTOS.map((e) => e.id))
  })

  it('a la profesora-madre, solo los de su familia: ni los de su aula ni los de su alumno', async () => {
    m.alcance.mockResolvedValue(ALCANCE_PROFE_MADRE)
    m.estado.mockResolvedValue(activo(['profe', 'tutor_legal'], 'tutor_legal'))
    const r = await mesRuta.GET(conToken('familia/calendario?anio=2027&mes=1'))
    expect(r.status).toBe(200)
    expect(m.alcance).toHaveBeenCalledWith(CENTRO)
    expect((await cuerpo(r)).data!.eventos!.map((e) => e.id)).toEqual([
      'del-centro',
      'aula-del-hijo',
      'del-hijo',
    ])
  })

  it.each(['dias', 'eventos', 'alcance'] as const)(
    'si cae la lectura %s, 503 common.lectura_fallida, nunca un mes vacío',
    async (caida) => {
      m[caida].mockImplementation(falla)
      const r = await mesRuta.GET(conToken('familia/calendario?anio=2027&mes=1'))
      expect(r.status).toBe(503)
      expect((await cuerpo(r)).error).toBe('common.lectura_fallida')
    }
  )
})

describe('un evento', () => {
  it('el evento, el roster de los niños por los que confirma, y si la ventana sigue abierta', async () => {
    const r = await eventoRuta.GET(conToken(`familia/calendario/evento/${ID}`), params)
    expect(r.status).toBe(200)
    expect(m.detalle).toHaveBeenCalledWith(ID)
    const d = (await cuerpo(r)).data!
    expect(d.roster!.map((x) => x.nino_id)).toEqual([HIJO])
    expect(d.confirmacionesLeidas).toBe(true)
    expect(d.ventanaAbierta).toBe(true)
    expect(d).not.toHaveProperty('es_autor')
  })

  it('la ventana: abierta el mismo día del evento, cerrada al día siguiente (la regla de la acción)', async () => {
    m.hoy.mockReturnValue('2027-01-15')
    let d = (await cuerpo(await eventoRuta.GET(conToken('x'), params))).data!
    expect(d.ventanaAbierta).toBe(true)
    m.hoy.mockReturnValue('2027-01-16')
    d = (await cuerpo(await eventoRuta.GET(conToken('x'), params))).data!
    expect(d.ventanaAbierta).toBe(false)
  })

  it('sin saber de qué niños es tutor legal, lo dice (`confirmacionesLeidas: false`), sin roster', async () => {
    m.detalle.mockResolvedValue(
      detalle({
        confirmaciones_leidas: false,
        roster: detalle().roster.map((x) => ({ ...x, puede_confirmar: false })),
      })
    )
    const d = (await cuerpo(await eventoRuta.GET(conToken('x'), params))).data!
    expect(d.confirmacionesLeidas).toBe(false)
    expect(d.roster).toEqual([])
  })

  it('lo que el calendario de la familia no enseña es 404 app.no_encontrado', async () => {
    // La premisa: el mismo evento, del centro y de su familia, sí se abre.
    m.alcance.mockResolvedValue(ALCANCE_PROFE_MADRE)
    expect((await eventoRuta.GET(conToken('x'), params)).status).toBe(200)
    for (const d of [
      null,
      detalle({ centro_id: OTRO_CENTRO }),
      detalle({ evento: evento(ID, 'aula', AULA_SUYA, null) }),
      detalle({ evento: evento(ID, 'nino', null, ALUMNO) }),
    ]) {
      m.detalle.mockResolvedValue(d)
      const r = await eventoRuta.GET(conToken('x'), params)
      expect(r.status).toBe(404)
      expect(await cuerpo(r)).toEqual({ success: false, error: 'app.no_encontrado' })
    }
  })

  it.each(['detalle', 'alcance'] as const)(
    'si cae la lectura %s, 503 common.lectura_fallida',
    async (caida) => {
      m[caida].mockImplementation(falla)
      const r = await eventoRuta.GET(conToken('x'), params)
      expect(r.status).toBe(503)
      expect((await cuerpo(r)).error).toBe('common.lectura_fallida')
    }
  )
})

describe('confirmar la asistencia', () => {
  it('llama a la acción de la web con el evento de la ruta, y contesta lo que ella dice', async () => {
    m.confirmar.mockResolvedValue({ success: true, data: undefined })
    const r = await confirmarRuta.POST(
      post({ evento_id: 'otro', nino_id: HIJO, estado: 'confirmado' }),
      params
    )
    expect(r.status).toBe(200)
    expect(m.confirmar).toHaveBeenCalledWith({ evento_id: ID, nino_id: HIJO, estado: 'confirmado' })
  })

  it('el «no» de la acción es 422 con su clave; una lectura caída, 503', async () => {
    m.confirmar.mockResolvedValue({ success: false, error: 'eventos.errors.ventana_cerrada' })
    let r = await confirmarRuta.POST(post({ nino_id: HIJO, estado: 'rechazado' }), params)
    expect(r.status).toBe(422)
    expect(await cuerpo(r)).toEqual({ success: false, error: 'eventos.errors.ventana_cerrada' })
    m.confirmar.mockResolvedValue({ success: false, error: 'common.lectura_fallida' })
    r = await confirmarRuta.POST(post({ nino_id: HIJO, estado: 'rechazado' }), params)
    expect(r.status).toBe(503)
  })

  it('con un cuerpo que su schema no acepta, 422 con la clave del schema, sin llamar a la acción', async () => {
    const r = await confirmarRuta.POST(
      post({ nino_id: HIJO, estado: 'confirmado', comentario: 'x'.repeat(501) }),
      params
    )
    expect(r.status).toBe(422)
    expect((await cuerpo(r)).error).toBe('eventos.validation.comentario_largo')
    expect(m.confirmar).not.toHaveBeenCalled()
  })

  it.each(['no es json', '[]', 'null'])(
    'con un cuerpo que no es un objeto (%s), 400 app.peticion_invalida',
    async (b) => {
      const r = await confirmarRuta.POST(post(b), params)
      expect(r.status).toBe(400)
      expect((await cuerpo(r)).error).toBe('app.peticion_invalida')
      expect(m.confirmar).not.toHaveBeenCalled()
    }
  )
})
