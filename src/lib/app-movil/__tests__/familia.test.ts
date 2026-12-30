import { beforeEach, describe, expect, it, vi } from 'vitest'

import { LecturaFallida } from '@/shared/lib/lectura-fallida'

// Las rutas de familia de la app del tramo 1 (spec app-movil-familia.md, «Tests»): el 401 sin token, el 409 sin centro,
// el 403 de otra área (también la profesora-madre con el perfil de profesora puesto), el 409 del alta pendiente, el
// 503 si la lectura cae y la forma del dato. Con el `rutaDeLaApp` de verdad: solo se simula Auth y las consultas.

const m = vi.hoisted(() => ({
  estado: vi.fn(),
  alta: vi.fn(),
  ambito: vi.fn(),
  avisos: vi.fn(),
  porFirmar: vi.fn(),
  publicaciones: vi.fn(),
  marcar: vi.fn(),
  ninos: vi.fn(),
  direccion: vi.fn(),
  anuncios: vi.fn(),
  anuncio: vi.fn(),
  detalle: vi.fn(),
  detalleDireccion: vi.fn(),
  tipo: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: () => m.tipo() }) }),
    }),
  }),
}))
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
vi.mock('@/features/notificaciones/queries/get-avisos-inicio', () => ({
  getAvisosInicio: m.avisos,
}))
vi.mock('@/features/documentos-centro/queries/get-pendientes-firma', () => ({
  getPorFirmarFamilia: m.porFirmar,
}))
vi.mock('@/features/fotos/queries/get-publicaciones-familia', () => ({
  getPublicacionesFamilia: m.publicaciones,
}))
vi.mock('@/features/notificaciones/actions/marcar-fotos-vistas', () => ({
  marcarFotosVistas: m.marcar,
}))
vi.mock('@/features/messaging/queries/get-ninos-mensajeria', () => ({
  getNinosMensajeriaParaUsuario: m.ninos,
}))
vi.mock('@/features/messaging/queries/get-admin-familia-list', () => ({
  getAdminFamiliaList: m.direccion,
}))
vi.mock('@/features/messaging/queries/get-anuncios', () => ({ getAnunciosDelUsuario: m.anuncios }))
vi.mock('@/features/messaging/queries/get-anuncio-detalle', () => ({
  getAnuncioDetalle: m.anuncio,
}))
vi.mock('@/features/messaging/queries/get-conversacion-detalle', () => ({
  getConversacionDetalle: m.detalle,
}))
vi.mock('@/features/messaging/queries/get-admin-familia-detalle', () => ({
  getAdminFamiliaDetalle: m.detalleDireccion,
}))
vi.mock('@/shared/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}))

const inicio = await import('@/app/api/app/v1/familia/inicio/route')
const fotos = await import('@/app/api/app/v1/familia/fotos/route')
const vistas = await import('@/app/api/app/v1/familia/fotos/vistas/route')
const mensajes = await import('@/app/api/app/v1/familia/mensajes/route')
const conversacion = await import('@/app/api/app/v1/familia/mensajes/conversacion/[id]/route')
const anuncio = await import('@/app/api/app/v1/familia/mensajes/anuncio/[id]/route')

const CENTRO = '00000000-0000-4000-8000-0000000000c1'
const ID = '00000000-0000-4000-8000-0000000000d1'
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

/** Cada ruta del tramo 1, para las puertas comunes. */
const RUTAS: { nombre: string; llamar: (r: Request) => Promise<Response> }[] = [
  { nombre: 'familia/inicio', llamar: (r) => inicio.GET(r) },
  { nombre: 'familia/fotos', llamar: (r) => fotos.GET(r) },
  { nombre: 'familia/mensajes', llamar: (r) => mensajes.GET(r) },
  { nombre: 'familia/mensajes/conversacion/[id]', llamar: (r) => conversacion.GET(r, params) },
  { nombre: 'familia/mensajes/anuncio/[id]', llamar: (r) => anuncio.GET(r, params) },
]

async function cuerpo(r: Response) {
  return (await r.json()) as { success: boolean; data?: unknown; error?: string }
}

beforeEach(() => {
  for (const f of Object.values(m)) f.mockReset()
  m.estado.mockResolvedValue(activo(['tutor_legal']))
  m.alta.mockResolvedValue({ ninosEnAlta: [], hayNinoActivo: true })
  m.ambito.mockResolvedValue({ centroId: CENTRO, hijos: [] })
})

describe('las puertas comunes de las rutas de familia', () => {
  it.each(RUTAS)('$nombre: sin token, 401 app.sin_sesion, sin leer nada', async ({ llamar }) => {
    const r = await llamar(new Request('http://nido.test/api/app/v1/x'))
    expect(r.status).toBe(401)
    expect((await cuerpo(r)).error).toBe('app.sin_sesion')
    expect(m.estado).not.toHaveBeenCalled()
  })

  it.each(RUTAS)('$nombre: sin centro activo, 409 app.elegir_centro', async ({ llamar }) => {
    m.estado.mockResolvedValue({ tipo: 'sin_centro' })
    const r = await llamar(conToken('x'))
    expect(r.status).toBe(409)
    expect((await cuerpo(r)).error).toBe('app.elegir_centro')
  })

  it.each(RUTAS)(
    '$nombre: Dirección, y la profesora-madre con el perfil de profesora, 403 app.otra_area',
    async ({ llamar }) => {
      for (const estado of [activo(['admin']), activo(['profe', 'tutor_legal'], 'profe')]) {
        m.estado.mockResolvedValue(estado)
        const r = await llamar(conToken('x'))
        expect(r.status).toBe(403)
        expect((await cuerpo(r)).error).toBe('app.otra_area')
      }
      expect(m.publicaciones).not.toHaveBeenCalled()
      expect(m.ninos).not.toHaveBeenCalled()
      expect(m.avisos).not.toHaveBeenCalled()
    }
  )
})

describe('el alta pendiente, como el layout de /family', () => {
  beforeEach(() => m.alta.mockResolvedValue({ ninosEnAlta: [ID], hayNinoActivo: false }))

  it.each(RUTAS.slice(0, 2))('$nombre: 409 app.alta_pendiente', async ({ llamar }) => {
    const r = await llamar(conToken('x'))
    expect(r.status).toBe(409)
    expect((await cuerpo(r)).error).toBe('app.alta_pendiente')
  })

  it('los mensajes no pasan por ese layout en la web: se leen igual', async () => {
    m.ninos.mockResolvedValue([])
    m.direccion.mockResolvedValue([])
    m.anuncios.mockResolvedValue([])
    const r = await mensajes.GET(conToken('familia/mensajes'))
    expect(r.status).toBe(200)
    expect(m.alta).not.toHaveBeenCalled()
  })
})

describe('el Inicio de familia', () => {
  it('la forma del dato: los avisos de familia, los documentos y los hijos con el alta marcada', async () => {
    m.alta.mockResolvedValue({ ninosEnAlta: [ID], hayNinoActivo: true })
    m.ambito.mockResolvedValue({
      centroId: CENTRO,
      hijos: [
        { id: ID, nombre: 'Niño', apellidos: 'Demo 1', tipoVinculo: 'tutor_legal_principal' },
      ],
    })
    m.avisos.mockResolvedValue({
      pendientesFirma: 1,
      firmadas: 2,
      medicacionesActivas: 0,
      informesNuevos: 0,
      fotosNuevas: 3,
      recibosNuevos: 0,
      confirmadas: 9,
      altasPendientesValidar: 9,
    })
    m.porFirmar.mockResolvedValue([{ ninoId: ID, nombre: 'Niño', n: null }])
    const r = await inicio.GET(conToken('familia/inicio'))
    expect(r.status).toBe(200)
    expect(m.avisos).toHaveBeenCalledWith('tutor_legal', CENTRO)
    expect((await cuerpo(r)).data).toEqual({
      avisos: {
        pendientesFirma: 1,
        firmadas: 2,
        medicacionesActivas: 0,
        informesNuevos: 0,
        fotosNuevas: 3,
        recibosNuevos: 0,
      },
      documentosPorFirmar: [{ ninoId: ID, nombre: 'Niño', n: null }],
      hijos: [{ id: ID, nombre: 'Niño', apellidos: 'Demo 1', enAlta: true }],
    })
  })

  it('una lectura caída es 503 common.lectura_fallida, nunca un Inicio vacío', async () => {
    m.avisos.mockImplementation(falla)
    m.porFirmar.mockResolvedValue([])
    const r = await inicio.GET(conToken('familia/inicio'))
    expect(r.status).toBe(503)
    expect((await cuerpo(r)).error).toBe('common.lectura_fallida')
  })
})

describe('las fotos', () => {
  it('devuelve lo que da getPublicacionesFamilia y nada más', async () => {
    const pubs = [{ id: ID, texto: null, autorNombre: null, createdAt: 'x', media: [] }]
    m.publicaciones.mockResolvedValue(pubs)
    const r = await fotos.GET(conToken('familia/fotos'))
    expect(r.status).toBe(200)
    expect((await cuerpo(r)).data).toEqual({ publicaciones: pubs })
  })

  it('una lectura caída es 503, nunca «aún no hay fotos»', async () => {
    m.publicaciones.mockImplementation(falla)
    const r = await fotos.GET(conToken('familia/fotos'))
    expect(r.status).toBe(503)
  })

  it('marcar vistas: valida el cuerpo y contesta el ActionResult de la acción', async () => {
    const post = (cuerpoJson: unknown) =>
      vistas.POST(
        conToken('familia/fotos/vistas', {
          method: 'POST',
          body: JSON.stringify(cuerpoJson),
          headers: { 'content-type': 'application/json' },
        })
      )
    const malo = await post({ ids: ['no-es-un-uuid'] })
    expect(malo.status).toBe(400)
    expect(m.marcar).not.toHaveBeenCalled()

    m.marcar.mockResolvedValue({ success: true, data: undefined })
    const bueno = await post({ ids: [ID] })
    expect(bueno.status).toBe(200)
    expect(m.marcar).toHaveBeenCalledWith([ID])

    m.marcar.mockResolvedValue({ success: false, error: 'common.lectura_fallida' })
    expect((await post({ ids: [ID] })).status).toBe(503)
    m.marcar.mockResolvedValue({ success: false, error: 'notificaciones.errors.marcar_fallo' })
    expect((await post({ ids: [ID] })).status).toBe(422)
  })
})

describe('los mensajes', () => {
  it('cada lista va por sección: la caída llega null y las otras siguen', async () => {
    m.ninos.mockResolvedValue([{ nino_id: ID }])
    m.direccion.mockImplementation(falla)
    m.anuncios.mockResolvedValue([])
    const r = await mensajes.GET(conToken('familia/mensajes'))
    expect(r.status).toBe(200)
    expect(m.ninos).toHaveBeenCalledWith(CENTRO, 'tutor_legal')
    expect((await cuerpo(r)).data).toEqual({
      ninos: [{ nino_id: ID }],
      direccion: null,
      anuncios: [],
    })
  })

  it.each(['ninos', 'direccion', 'anuncios'] as const)(
    'la lista %s caída llega null, no vacía',
    async (caida) => {
      for (const k of ['ninos', 'direccion', 'anuncios'] as const) {
        if (k === caida) m[k].mockImplementation(falla)
        else m[k].mockResolvedValue([])
      }
      const r = await mensajes.GET(conToken('familia/mensajes'))
      expect(r.status).toBe(200)
      const data = (await cuerpo(r)).data as Record<string, unknown>
      expect(data[caida]).toBeNull()
      for (const k of ['ninos', 'direccion', 'anuncios'] as const)
        if (k !== caida) expect(data[k]).toEqual([])
    }
  )

  it('una conversación: por su tipo, y la que no llega es 404 app.no_encontrado', async () => {
    m.tipo.mockResolvedValue({ data: { tipo_conversacion: 'profe_familia' }, error: null })
    m.detalle.mockResolvedValue({ header: { nino_nombre: 'Niño' }, mensajes: [], participo: true })
    const r = await conversacion.GET(conToken('x'), params)
    expect(r.status).toBe(200)
    expect((await cuerpo(r)).data).toEqual({
      tipo: 'profe',
      header: { nino_nombre: 'Niño' },
      mensajes: [],
    })
    expect(m.detalle).toHaveBeenCalledWith(ID, CENTRO)

    m.tipo.mockResolvedValue({ data: { tipo_conversacion: 'admin_familia' }, error: null })
    m.detalleDireccion.mockResolvedValue(null)
    const ajena = await conversacion.GET(conToken('x'), params)
    expect(ajena.status).toBe(404)
    expect((await cuerpo(ajena)).error).toBe('app.no_encontrado')

    m.tipo.mockResolvedValue({ data: null, error: null })
    expect((await conversacion.GET(conToken('x'), params)).status).toBe(404)

    m.tipo.mockResolvedValue({ data: null, error: { message: 'x', code: '57014' } })
    expect((await conversacion.GET(conToken('x'), params)).status).toBe(503)
  })

  it('un anuncio: el del centro activo, o 404', async () => {
    m.anuncio.mockResolvedValue({ id: ID, titulo: 'Cierre' })
    const r = await anuncio.GET(conToken('x'), params)
    expect(r.status).toBe(200)
    expect(m.anuncio).toHaveBeenCalledWith(ID, CENTRO)
    expect((await cuerpo(r)).data).toEqual({ anuncio: { id: ID, titulo: 'Cierre' } })
    m.anuncio.mockResolvedValue(null)
    expect((await anuncio.GET(conToken('x'), params)).status).toBe(404)
  })
})
