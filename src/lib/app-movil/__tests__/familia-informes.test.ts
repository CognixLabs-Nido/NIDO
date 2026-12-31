import { beforeEach, describe, expect, it, vi } from 'vitest'

import { LecturaFallida } from '@/shared/lib/lectura-fallida'

// Las rutas de Informes de la app (tramo 2; spec app-movil-familia.md): las puertas comunes, la lista con la consulta
// de la web, un informe con el cierre de la familia de verdad (`informeDeFamilia`, el de la página, con `esDelAmbito`
// y `esDeSusHijos` sin simular), marcarlo visto con la acción de la web, su PDF (el cierre ANTES del generador) y el
// registro de quién leyó la ficha médica (el cierre de la ficha antes que el HTML). Con el `rutaDeLaApp` de verdad.

const m = vi.hoisted(() => ({
  estado: vi.fn(),
  alta: vi.fn(),
  ambito: vi.fn(),
  alcance: vi.fn(),
  lista: vi.fn(),
  detalle: vi.fn(),
  visto: vi.fn(),
  pdf: vi.fn(),
  acceso: vi.fn(),
  registro: vi.fn(),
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
vi.mock('@/features/centros/contexto/ambito-familiar', async (original) => ({
  ...(await original<typeof import('@/features/centros/contexto/ambito-familiar')>()),
  ambitoFamiliar: m.ambito,
}))
vi.mock('@/features/centros/contexto/alcance-como-familia', async (original) => ({
  ...(await original<typeof import('@/features/centros/contexto/alcance-como-familia')>()),
  alcanceComoFamilia: m.alcance,
}))
vi.mock('@/features/informes/queries/get-informes-familia', () => ({
  getInformesPublicadosFamilia: m.lista,
}))
vi.mock('@/features/informes/queries/get-informes-profe', () => ({
  getInformeEvolucionDetalle: m.detalle,
}))
vi.mock('@/features/notificaciones/actions/marcar-informe-visto', () => ({
  marcarInformeVisto: m.visto,
}))
vi.mock('@/features/informes/lib/pdf-informe-publicado', () => ({ pdfInformePublicado: m.pdf }))
vi.mock('@/features/ninos/lib/lectura-familia-nino', () => ({ accesoFamiliaNino: m.acceso }))
vi.mock('@/features/ninos/lib/registro-lecturas-descarga', () => ({
  registroLecturasDescargable: m.registro,
}))
vi.mock('@/shared/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}))

const listaRuta = await import('@/app/api/app/v1/familia/informes/route')
const informeRuta = await import('@/app/api/app/v1/familia/informes/[id]/route')
const vistoRuta = await import('@/app/api/app/v1/familia/informes/[id]/visto/route')
const pdfRuta = await import('@/app/api/app/v1/familia/informes/[id]/pdf/route')
const lecturasRuta = await import('@/app/api/app/v1/familia/nino/[id]/lecturas/route')

const CENTRO = '00000000-0000-4000-8000-0000000000c1'
const OTRO_CENTRO = '00000000-0000-4000-8000-0000000000c2'
const ID = '00000000-0000-4000-8000-0000000000d1'
const HIJO = '00000000-0000-4000-8000-0000000000e1'
const ALUMNO = '00000000-0000-4000-8000-0000000000e2'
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
const params = (id = ID) => ({ params: Promise.resolve({ id }) })
// La profesora-madre con el perfil de familia: la RLS le deja leer también los informes de sus alumnos.
const ALCANCE_PROFE_MADRE = { centroId: CENTRO, hijos: new Set([HIJO]), aulas: new Set<string>() }

const informe = (over: Record<string, unknown> = {}) => ({
  id: ID,
  centro_id: CENTRO,
  nino_id: HIJO,
  nino_nombre: 'Hijo Demo',
  periodo: 'trimestre_1',
  estado: 'publicado',
  estructura_snapshot: [{ titulo: 'Lenguaje', items: [{ id: 'i1', texto: 'Nombra objetos' }] }],
  respuestas: { i1: { valoracion: 'conseguido', comentario: 'Muy bien' } },
  observaciones_generales: 'Buen trimestre',
  publicado_at: '2026-12-20T10:00:00Z',
  notificado_at: null,
  puedeRedactar: false,
  ...over,
})

async function json(r: Response) {
  return (await r.json()) as {
    success: boolean
    data?: Record<string, unknown>
    error?: string
  }
}

beforeEach(() => {
  for (const f of Object.values(m)) f.mockReset()
  m.estado.mockResolvedValue(activo(['tutor_legal']))
  m.alta.mockResolvedValue({ ninosEnAlta: [], hayNinoActivo: true })
  m.ambito.mockResolvedValue({ centroId: CENTRO, hijos: [] })
  m.alcance.mockResolvedValue(null)
  m.lista.mockResolvedValue([])
  m.detalle.mockResolvedValue(informe())
  m.visto.mockResolvedValue({ success: true, data: undefined })
  m.pdf.mockResolvedValue({
    bytes: new Uint8Array([37, 80, 68, 70]),
    nombre: 'informe-evolucion-trimestre_1.pdf',
  })
  m.acceso.mockResolvedValue({ tipo: 'ok' })
  m.registro.mockResolvedValue({
    tipo: 'ok',
    html: '<html>registro</html>',
    nombreFichero: 'nido-registro-ficha-medica-2026-12-31.html',
  })
})

describe('las puertas comunes de las rutas de Informes', () => {
  const TODAS = [
    { nombre: 'familia/informes', llamar: (r: Request) => listaRuta.GET(r) },
    { nombre: 'familia/informes/[id]', llamar: (r: Request) => informeRuta.GET(r, params()) },
    { nombre: 'familia/informes/[id]/visto', llamar: (r: Request) => vistoRuta.POST(r, params()) },
    { nombre: 'familia/informes/[id]/pdf', llamar: (r: Request) => pdfRuta.GET(r, params()) },
    {
      nombre: 'familia/nino/[id]/lecturas',
      llamar: (r: Request) => lecturasRuta.GET(r, params(HIJO)),
    },
  ]
  const LECTURAS = [m.lista, m.detalle, m.visto, m.pdf, m.acceso, m.registro]

  it.each(TODAS)('$nombre: sin token, 401 app.sin_sesion, sin leer nada', async ({ llamar }) => {
    const r = await llamar(new Request('http://nido.test/api/app/v1/x', { method: 'POST' }))
    expect(r.status).toBe(401)
    expect((await json(r)).error).toBe('app.sin_sesion')
    expect(m.estado).not.toHaveBeenCalled()
  })

  it.each(TODAS)('$nombre: sin centro activo, 409 app.elegir_centro', async ({ llamar }) => {
    m.estado.mockResolvedValue({ tipo: 'sin_centro' })
    const r = await llamar(conToken('x', { method: 'POST' }))
    expect(r.status).toBe(409)
    expect((await json(r)).error).toBe('app.elegir_centro')
  })

  it.each(TODAS)(
    '$nombre: Dirección, y la profesora-madre con el perfil de profesora, 403 app.otra_area, sin leer nada',
    async ({ llamar }) => {
      for (const estado of [activo(['admin']), activo(['profe', 'tutor_legal'], 'profe')]) {
        m.estado.mockResolvedValue(estado)
        const r = await llamar(conToken('x', { method: 'POST' }))
        expect(r.status).toBe(403)
        expect((await json(r)).error).toBe('app.otra_area')
      }
      for (const f of LECTURAS) expect(f).not.toHaveBeenCalled()
    }
  )

  it.each(TODAS)('$nombre: con el alta pendiente, 409 app.alta_pendiente', async ({ llamar }) => {
    m.alta.mockResolvedValue({ ninosEnAlta: [HIJO], hayNinoActivo: false })
    const r = await llamar(conToken('x', { method: 'POST' }))
    expect(r.status).toBe(409)
    expect((await json(r)).error).toBe('app.alta_pendiente')
  })
})

describe('la lista', () => {
  it('lee con el ámbito de la familia en el centro, y devuelve los hijos con sus informes', async () => {
    const ambito = { centroId: CENTRO, hijos: [{ id: HIJO }] }
    m.ambito.mockResolvedValue(ambito)
    const ninos = [{ ninoId: HIJO, nombre: 'Hijo', apellidos: 'Demo', cursos: [] }]
    m.lista.mockResolvedValue(ninos)
    const r = await listaRuta.GET(conToken('familia/informes'))
    expect(r.status).toBe(200)
    expect(m.ambito).toHaveBeenCalledWith(CENTRO)
    expect(m.lista).toHaveBeenCalledWith(ambito)
    expect((await json(r)).data).toEqual({ ninos })
  })

  it('sin informes, `ninos: []`', async () => {
    const r = await listaRuta.GET(conToken('familia/informes'))
    expect((await json(r)).data).toEqual({ ninos: [] })
  })

  it('si la lectura cae, 503 common.lectura_fallida, no una lista vacía', async () => {
    m.lista.mockImplementation(falla)
    const r = await listaRuta.GET(conToken('familia/informes'))
    expect(r.status).toBe(503)
    expect((await json(r)).error).toBe('common.lectura_fallida')
  })
})

describe('un informe', () => {
  it('el de su hijo: la estructura con las respuestas y las observaciones, sin lo que la app no usa', async () => {
    const r = await informeRuta.GET(conToken(`familia/informes/${ID}`), params())
    expect(r.status).toBe(200)
    expect(m.detalle).toHaveBeenCalledWith(ID)
    expect((await json(r)).data).toEqual({
      id: ID,
      nino_nombre: 'Hijo Demo',
      periodo: 'trimestre_1',
      publicado_at: '2026-12-20T10:00:00Z',
      estructura: [{ titulo: 'Lenguaje', items: [{ id: 'i1', texto: 'Nombra objetos' }] }],
      respuestas: { i1: { valoracion: 'conseguido', comentario: 'Muy bien' } },
      observaciones_generales: 'Buen trimestre',
    })
  })

  it.each([
    ['no es legible (la RLS)', null],
    ['es un borrador', informe({ estado: 'borrador' })],
    ['es de su hijo en otro centro', informe({ centro_id: OTRO_CENTRO })],
  ])('si %s, 404 app.no_encontrado', async (_caso, leido) => {
    m.detalle.mockResolvedValue(leido)
    const r = await informeRuta.GET(conToken(`familia/informes/${ID}`), params())
    expect(r.status).toBe(404)
    expect((await json(r)).error).toBe('app.no_encontrado')
  })

  it('la profesora-madre con el perfil de familia: el de su hijo se abre y el de su alumno no', async () => {
    m.estado.mockResolvedValue(activo(['profe', 'tutor_legal'], 'tutor_legal'))
    m.alcance.mockResolvedValue(ALCANCE_PROFE_MADRE)
    // El ancla: con el mismo alcance, el de su hijo sí.
    const delHijo = await informeRuta.GET(conToken(`familia/informes/${ID}`), params())
    expect(delHijo.status).toBe(200)
    m.detalle.mockResolvedValue(informe({ nino_id: ALUMNO }))
    const delAlumno = await informeRuta.GET(conToken(`familia/informes/${ID}`), params())
    expect(delAlumno.status).toBe(404)
    expect((await json(delAlumno)).error).toBe('app.no_encontrado')
  })

  it('si la lectura cae, 503 common.lectura_fallida, no «no encontrado»', async () => {
    m.detalle.mockImplementation(falla)
    const r = await informeRuta.GET(conToken(`familia/informes/${ID}`), params())
    expect(r.status).toBe(503)
    expect((await json(r)).error).toBe('common.lectura_fallida')
  })
})

describe('marcarlo visto', () => {
  it('llama a la acción de la web con el id, y contesta su resultado', async () => {
    const r = await vistoRuta.POST(
      conToken(`familia/informes/${ID}/visto`, { method: 'POST' }),
      params()
    )
    expect(r.status).toBe(200)
    expect(m.visto).toHaveBeenCalledWith(ID)
    expect((await json(r)).success).toBe(true)
  })

  it('un id que no es un uuid: 400 app.peticion_invalida, sin abrir la sesión', async () => {
    const r = await vistoRuta.POST(
      conToken('familia/informes/x/visto', { method: 'POST' }),
      params('x')
    )
    expect(r.status).toBe(400)
    expect((await json(r)).error).toBe('app.peticion_invalida')
    expect(m.estado).not.toHaveBeenCalled()
    expect(m.visto).not.toHaveBeenCalled()
  })

  it('si la acción cae al leer, 503', async () => {
    m.visto.mockResolvedValue({ success: false, error: 'common.lectura_fallida' })
    const r = await vistoRuta.POST(
      conToken(`familia/informes/${ID}/visto`, { method: 'POST' }),
      params()
    )
    expect(r.status).toBe(503)
  })
})

describe('el PDF', () => {
  it('el de su hijo: los bytes del generador, como PDF y sin caché', async () => {
    const r = await pdfRuta.GET(conToken(`familia/informes/${ID}/pdf`), params())
    expect(r.status).toBe(200)
    expect(r.headers.get('content-type')).toBe('application/pdf')
    expect(r.headers.get('cache-control')).toBe('private, no-store')
    expect(r.headers.get('content-disposition')).toContain('informe-evolucion-trimestre_1.pdf')
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(new Uint8Array([37, 80, 68, 70]))
    expect(m.pdf).toHaveBeenCalledWith(ID)
  })

  it('la profesora-madre con el perfil de familia: el de su alumno, 404 y sin generar nada', async () => {
    m.estado.mockResolvedValue(activo(['profe', 'tutor_legal'], 'tutor_legal'))
    m.alcance.mockResolvedValue(ALCANCE_PROFE_MADRE)
    // El ancla: con el mismo alcance, el de su hijo se genera.
    expect((await pdfRuta.GET(conToken(`familia/informes/${ID}/pdf`), params())).status).toBe(200)
    m.pdf.mockClear()
    m.detalle.mockResolvedValue(informe({ nino_id: ALUMNO }))
    const r = await pdfRuta.GET(conToken(`familia/informes/${ID}/pdf`), params())
    expect(r.status).toBe(404)
    expect((await json(r)).error).toBe('app.no_encontrado')
    expect(m.pdf).not.toHaveBeenCalled()
  })

  it('el de otro centro, 404 sin generar nada', async () => {
    m.detalle.mockResolvedValue(informe({ centro_id: OTRO_CENTRO }))
    const r = await pdfRuta.GET(conToken(`familia/informes/${ID}/pdf`), params())
    expect(r.status).toBe(404)
    expect(m.pdf).not.toHaveBeenCalled()
  })

  it('si el generador no lo encuentra, 404; si su lectura cae, 503', async () => {
    m.pdf.mockResolvedValue(null)
    expect((await pdfRuta.GET(conToken(`familia/informes/${ID}/pdf`), params())).status).toBe(404)
    m.pdf.mockImplementation(falla)
    const r = await pdfRuta.GET(conToken(`familia/informes/${ID}/pdf`), params())
    expect(r.status).toBe(503)
    expect((await json(r)).error).toBe('common.lectura_fallida')
  })
})

describe('el registro de quién leyó la ficha médica', () => {
  const pedir = (q = '') =>
    lecturasRuta.GET(conToken(`familia/nino/${HIJO}/lecturas${q}`), params(HIJO))

  it('el de su hijo: el HTML, para descargar y sin caché, en el idioma pedido', async () => {
    const r = await pedir('?idioma=en')
    expect(r.status).toBe(200)
    expect(r.headers.get('content-type')).toBe('text/html; charset=utf-8')
    expect(r.headers.get('cache-control')).toBe('private, no-store')
    expect(r.headers.get('content-disposition')).toContain(
      'nido-registro-ficha-medica-2026-12-31.html'
    )
    expect(await r.text()).toBe('<html>registro</html>')
    expect(m.acceso).toHaveBeenCalledWith(HIJO, CENTRO)
    expect(m.registro).toHaveBeenCalledWith(HIJO, 'en')
  })

  it.each([
    ['', 'es'],
    ['?idioma=fr', 'es'],
    ['?idioma=va', 'va'],
  ])('con %s, el HTML en %s', async (q, idioma) => {
    await pedir(q)
    expect(m.registro).toHaveBeenCalledWith(HIJO, idioma)
  })

  it.each([[{ tipo: 'sin_acceso' }], [{ tipo: 'en_alta', nino: {} }]])(
    'si la ficha no se abre (%o), 404 sin leer el registro',
    async (acceso) => {
      m.acceso.mockResolvedValue(acceso)
      const r = await pedir()
      expect(r.status).toBe(404)
      expect((await json(r)).error).toBe('app.no_encontrado')
      expect(m.registro).not.toHaveBeenCalled()
    }
  )

  it.each([['no_autorizado'], ['bloqueado']])('si el registro es %s, 404', async (tipo) => {
    m.registro.mockResolvedValue({ tipo })
    const r = await pedir()
    expect(r.status).toBe(404)
    expect((await json(r)).error).toBe('app.no_encontrado')
  })

  it('si la lectura del registro cae, 503, no «no encontrado»', async () => {
    m.registro.mockResolvedValue({ tipo: 'error' })
    const r = await pedir()
    expect(r.status).toBe(503)
    expect((await json(r)).error).toBe('common.lectura_fallida')
  })
})
