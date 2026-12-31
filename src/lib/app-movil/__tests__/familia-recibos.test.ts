import { beforeEach, describe, expect, it, vi } from 'vitest'

import { LecturaFallida } from '@/shared/lib/lectura-fallida'

// Las rutas de Recibos de la app (tramo 3; spec app-movil-familia.md): las puertas comunes, la lista con la consulta y
// la domiciliación de la web, un recibo, marcarlos vistos con la acción de la web, su PDF con el generador de la web en
// el idioma pedido, y domiciliar por el handler de la web, con el centro del formulario igual al de la cabecera. Con el
// `rutaDeLaApp` de verdad.

const m = vi.hoisted(() => ({
  estado: vi.fn(),
  alta: vi.fn(),
  ambito: vi.fn(),
  lista: vi.fn(),
  dom: vi.fn(),
  detalle: vi.fn(),
  vistos: vi.fn(),
  pdf: vi.fn(),
  web: vi.fn(),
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
vi.mock('@/features/recibos/queries/get-recibos-familia', () => ({ getRecibosFamilia: m.lista }))
vi.mock('@/features/recibos/lib/domiciliacion-familia', () => ({
  domiciliacionDeLaFamilia: m.dom,
}))
vi.mock('@/features/recibos/queries/get-recibo-familia-detalle', () => ({
  getReciboFamiliaDetalle: m.detalle,
}))
vi.mock('@/features/notificaciones/actions/marcar-recibos-vistos', () => ({
  marcarRecibosVistos: m.vistos,
}))
vi.mock('@/features/recibos/lib/pdf-recibo-familia', () => ({ pdfReciboFamilia: m.pdf }))
vi.mock('@/app/[locale]/family/domiciliacion/route', () => ({ POST: m.web }))
vi.mock('@/shared/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}))

const listaRuta = await import('@/app/api/app/v1/familia/recibos/route')
const vistosRuta = await import('@/app/api/app/v1/familia/recibos/vistos/route')
const reciboRuta = await import('@/app/api/app/v1/familia/recibos/[id]/route')
const pdfRuta = await import('@/app/api/app/v1/familia/recibos/[id]/pdf/route')
const domRuta = await import('@/app/api/app/v1/familia/domiciliacion/route')

const CENTRO = '00000000-0000-4000-8000-0000000000c1'
const OTRO_CENTRO = '00000000-0000-4000-8000-0000000000c2'
const ID = '00000000-0000-4000-8000-0000000000d1'
const ID2 = '00000000-0000-4000-8000-0000000000d2'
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
const TOKEN = { authorization: 'Bearer token.de.prueba.de-la-app-movil' }
const url = (ruta: string) => `http://nido.test/api/app/v1/${ruta}`
const params = (id = ID) => ({ params: Promise.resolve({ id }) })

function formulario(centro = CENTRO) {
  const f = new FormData()
  f.append('centro_id', centro)
  f.append('iban', 'ES9121000418450200051332')
  f.append('titular', 'Titular Demo')
  f.append('titular_documento', '12345678Z')
  f.append('titular_direccion', 'Calle Demo 1, Valencia')
  f.append('nombre_tecleado', 'Titular Demo')
  f.append('firma_imagen', 'data:image/png;base64,AAAA')
  return f
}
const domiciliar = (con = true, centro = CENTRO, idioma = 'va') =>
  domRuta.POST(
    new Request(url(`familia/domiciliacion?idioma=${idioma}`), {
      method: 'POST',
      headers: con ? TOKEN : {},
      body: formulario(centro),
    })
  )
const marcar = (con = true, cuerpo: unknown = { ids: [ID, ID2] }) =>
  vistosRuta.POST(
    new Request(url('familia/recibos/vistos'), {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(con ? TOKEN : {}) },
      body: JSON.stringify(cuerpo),
    })
  )
const leer = (ruta: string, con = true) => new Request(url(ruta), { headers: con ? TOKEN : {} })

const recibo = (over: Record<string, unknown> = {}) => ({
  id: ID,
  anio: 2026,
  mes: 12,
  estado: 'pendiente_procesar',
  metodo: 'sepa',
  totalCentimos: 32000,
  esEsporadico: false,
  conceptoEsporadico: null,
  esRegiro: false,
  fechaEnvioBanco: null,
  fechaDevolucion: null,
  desglose: { gruposHijo: [], lineasFamiliares: [], subtotalFamiliarCentimos: 0 },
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
  m.lista.mockResolvedValue([])
  m.dom.mockResolvedValue(null)
  m.detalle.mockResolvedValue(recibo())
  m.vistos.mockResolvedValue({ success: true, data: undefined })
  m.pdf.mockResolvedValue({ bytes: new Uint8Array([37, 80, 68, 70]), nombre: 'recibo-2026-12.pdf' })
  m.web.mockResolvedValue(
    Response.json({
      success: true,
      pendiente: false,
      mandato: { identificador: 'NIDO-M-1', id: ID2 },
    })
  )
})

describe('las puertas comunes de las rutas de Recibos', () => {
  const TODAS = [
    {
      nombre: 'familia/recibos',
      llamar: (c: boolean) => listaRuta.GET(leer('familia/recibos', c)),
    },
    { nombre: 'familia/recibos/vistos', llamar: (c: boolean) => marcar(c) },
    {
      nombre: 'familia/recibos/[id]',
      llamar: (c: boolean) => reciboRuta.GET(leer(`familia/recibos/${ID}`, c), params()),
    },
    {
      nombre: 'familia/recibos/[id]/pdf',
      llamar: (c: boolean) => pdfRuta.GET(leer(`familia/recibos/${ID}/pdf`, c), params()),
    },
    { nombre: 'familia/domiciliacion', llamar: (c: boolean) => domiciliar(c) },
  ]
  const ESCRITURAS_Y_LECTURAS = [m.lista, m.dom, m.detalle, m.vistos, m.pdf, m.web]

  it.each(TODAS)('$nombre: sin token, 401 app.sin_sesion, sin leer nada', async ({ llamar }) => {
    const r = await llamar(false)
    expect(r.status).toBe(401)
    expect((await json(r)).error).toBe('app.sin_sesion')
    expect(m.estado).not.toHaveBeenCalled()
  })

  it.each(TODAS)('$nombre: sin centro activo, 409 app.elegir_centro', async ({ llamar }) => {
    m.estado.mockResolvedValue({ tipo: 'sin_centro' })
    const r = await llamar(true)
    expect(r.status).toBe(409)
    expect((await json(r)).error).toBe('app.elegir_centro')
  })

  it.each(TODAS)(
    '$nombre: Dirección, y la profesora-madre con el perfil de profesora, 403 app.otra_area, sin leer ni escribir nada',
    async ({ llamar }) => {
      for (const estado of [activo(['admin']), activo(['profe', 'tutor_legal'], 'profe')]) {
        m.estado.mockResolvedValue(estado)
        const r = await llamar(true)
        expect(r.status).toBe(403)
        expect((await json(r)).error).toBe('app.otra_area')
      }
      for (const f of ESCRITURAS_Y_LECTURAS) expect(f).not.toHaveBeenCalled()
    }
  )

  it.each(TODAS)(
    '$nombre: con el alta pendiente, 409 app.alta_pendiente, como el layout de /family',
    async ({ llamar }) => {
      m.alta.mockResolvedValue({ ninosEnAlta: ['n'], hayNinoActivo: false })
      const r = await llamar(true)
      expect(r.status).toBe(409)
      expect((await json(r)).error).toBe('app.alta_pendiente')
      for (const f of ESCRITURAS_Y_LECTURAS) expect(f).not.toHaveBeenCalled()
    }
  )
})

describe('la lista', () => {
  it('lee con el ámbito de la familia en el centro, y devuelve los recibos y la domiciliación', async () => {
    const ambito = { centroId: CENTRO, hijos: [] }
    m.ambito.mockResolvedValue(ambito)
    const recibos = [{ id: ID, anio: 2026, mes: 12, estado: 'pendiente_procesar' }]
    const domiciliacion = {
      centroId: CENTRO,
      centroNombre: 'CEI Ejemplo',
      centroDireccion: 'Calle Demo',
      centroCid: 'ES00ZZZ00000000',
      enCastellano: false,
      mandato: {
        ultimos4: '1332',
        titular: 'Titular Demo',
        identificador_mandato: 'NIDO-M-1',
        fecha_firma: '2026-12-01',
        metodo_firma: 'digital',
      },
    }
    m.lista.mockResolvedValue(recibos)
    m.dom.mockResolvedValue(domiciliacion)
    const r = await listaRuta.GET(leer('familia/recibos'))
    expect(r.status).toBe(200)
    expect(m.lista).toHaveBeenCalledWith(ambito)
    expect(m.dom).toHaveBeenCalledWith(CENTRO)
    expect((await json(r)).data).toEqual({ recibos, domiciliacion })
  })

  it('sin recibos ni familia en el centro: `recibos: []` y `domiciliacion: null`', async () => {
    const r = await listaRuta.GET(leer('familia/recibos'))
    expect((await json(r)).data).toEqual({ recibos: [], domiciliacion: null })
  })

  it.each([
    ['los recibos', m.lista],
    ['la domiciliación', m.dom],
  ])('si cae la lectura de %s, 503 common.lectura_fallida, nunca la lista vacía', async (_, f) => {
    f.mockImplementation(falla)
    const r = await listaRuta.GET(leer('familia/recibos'))
    expect(r.status).toBe(503)
    expect((await json(r)).error).toBe('common.lectura_fallida')
  })
})

describe('un recibo', () => {
  it('el suyo, con su desglose, leído con el ámbito del centro', async () => {
    const r = await reciboRuta.GET(leer(`familia/recibos/${ID}`), params())
    expect(r.status).toBe(200)
    expect(m.detalle).toHaveBeenCalledWith({ centroId: CENTRO, hijos: [] }, ID)
    expect((await json(r)).data).toEqual(recibo())
  })

  it('el que no se lee (borrador, otro centro, otra familia): 404 app.no_encontrado', async () => {
    m.detalle.mockResolvedValue(null)
    const r = await reciboRuta.GET(leer(`familia/recibos/${ID}`), params())
    expect(r.status).toBe(404)
    expect((await json(r)).error).toBe('app.no_encontrado')
  })

  it('si la lectura cae, 503 y no «no encontrado»', async () => {
    m.detalle.mockImplementation(falla)
    const r = await reciboRuta.GET(leer(`familia/recibos/${ID}`), params())
    expect(r.status).toBe(503)
    expect((await json(r)).error).toBe('common.lectura_fallida')
  })
})

describe('marcar vistos', () => {
  it('llama a la acción de la web con los ids que la app enseñó, y contesta su ActionResult', async () => {
    const r = await marcar()
    expect(r.status).toBe(200)
    expect(m.vistos).toHaveBeenCalledWith([ID, ID2])
    expect(await json(r)).toEqual({ success: true })
  })

  it.each([
    ['sin ids', { ids: [] }],
    ['con un id que no es un uuid', { ids: ['recibo-1'] }],
    ['sin la clave', { otra: 1 }],
    ['una lista en vez de un objeto', [ID]],
  ])('%s: 400 app.peticion_invalida, sin abrir la sesión', async (_, cuerpo) => {
    const r = await marcar(true, cuerpo)
    expect(r.status).toBe(400)
    expect((await json(r)).error).toBe('app.peticion_invalida')
    expect(m.estado).not.toHaveBeenCalled()
    expect(m.vistos).not.toHaveBeenCalled()
  })

  it('si la acción dice que no, 422 con su clave; si cayó su lectura, 503', async () => {
    m.vistos.mockResolvedValue({ success: false, error: 'notificaciones.errors.marcar_fallo' })
    let r = await marcar()
    expect(r.status).toBe(422)
    expect((await json(r)).error).toBe('notificaciones.errors.marcar_fallo')
    m.vistos.mockResolvedValue({ success: false, error: 'common.lectura_fallida' })
    r = await marcar()
    expect(r.status).toBe(503)
  })
})

describe('el PDF', () => {
  it('los bytes del generador de la web, como fichero, en el idioma pedido', async () => {
    const r = await pdfRuta.GET(leer(`familia/recibos/${ID}/pdf?idioma=en`), params())
    expect(r.status).toBe(200)
    expect(r.headers.get('content-type')).toBe('application/pdf')
    expect(r.headers.get('content-disposition')).toBe('attachment; filename="recibo-2026-12.pdf"')
    expect(r.headers.get('cache-control')).toBe('private, no-store')
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(new Uint8Array([37, 80, 68, 70]))
    expect(m.pdf).toHaveBeenCalledWith({ centroId: CENTRO, hijos: [] }, ID, 'en')
  })

  it('sin idioma, o con uno que no es de la app, en castellano', async () => {
    await pdfRuta.GET(leer(`familia/recibos/${ID}/pdf?idioma=fr`), params())
    await pdfRuta.GET(leer(`familia/recibos/${ID}/pdf`), params())
    expect(m.pdf.mock.calls.map((c) => c[2])).toEqual(['es', 'es'])
  })

  it('el que no se entrega: 404 app.no_encontrado en JSON; si cae una lectura, 503', async () => {
    m.pdf.mockResolvedValue(null)
    let r = await pdfRuta.GET(leer(`familia/recibos/${ID}/pdf`), params())
    expect(r.status).toBe(404)
    expect((await json(r)).error).toBe('app.no_encontrado')
    m.pdf.mockImplementation(falla)
    r = await pdfRuta.GET(leer(`familia/recibos/${ID}/pdf`), params())
    expect(r.status).toBe(503)
  })
})

describe('domiciliar', () => {
  it('pasa el formulario al handler de la web, en el idioma pedido, y contesta { success, data }', async () => {
    const r = await domiciliar()
    expect(r.status).toBe(200)
    expect(m.web).toHaveBeenCalledTimes(1)
    const [pedida, contexto] = m.web.mock.calls[0]! as [
      Request,
      { params: Promise<{ locale: string }> },
    ]
    expect(await contexto.params).toEqual({ locale: 'va' })
    const enviado = await pedida.formData()
    expect(enviado.get('iban')).toBe('ES9121000418450200051332')
    expect(enviado.get('firma_imagen')).toBe('data:image/png;base64,AAAA')
    expect(await json(r)).toEqual({
      success: true,
      data: { pendiente: false, mandato: { identificador: 'NIDO-M-1', id: ID2 } },
    })
  })

  it('con la familia validada, el handler lo propone: `pendiente: true` llega a la app', async () => {
    m.web.mockResolvedValue(
      Response.json({ success: true, pendiente: true, mandato: { identificador: 'M', id: null } })
    )
    const r = await domiciliar()
    expect((await json(r)).data).toEqual({
      pendiente: true,
      mandato: { identificador: 'M', id: null },
    })
  })

  it('con el centro del formulario distinto del de la cabecera: 403, sin llamar al handler', async () => {
    const r = await domiciliar(true, OTRO_CENTRO)
    expect(r.status).toBe(403)
    expect((await json(r)).error).toBe('alta.errors.no_autorizado')
    expect(m.web).not.toHaveBeenCalled()
  })

  it('el «no» del handler llega con su clave y su código', async () => {
    m.web.mockResolvedValue(
      Response.json({ success: false, error: 'alta.sepa.errors.iban' }, { status: 400 })
    )
    const r = await domiciliar()
    expect(r.status).toBe(400)
    expect(await json(r)).toEqual({ success: false, error: 'alta.sepa.errors.iban' })
  })
})
