import { beforeEach, describe, expect, it, vi } from 'vitest'

import { LecturaFallida } from '@/shared/lib/lectura-fallida'

// Las rutas de Autorizaciones de la app (tramo 2; spec app-movil-familia.md, «Tests»): las puertas comunes (401, 409,
// 403, el alta pendiente), el 503 si la lectura cae, el 404 de lo que la web no abre, y las tres escrituras: llaman a
// la acción de la web con el id de la ruta y contestan su `ActionResult`. Con el `rutaDeLaApp` de verdad.

const m = vi.hoisted(() => ({
  estado: vi.fn(),
  alta: vi.fn(),
  ambito: vi.fn(),
  lista: vi.fn(),
  recogida: vi.fn(),
  medicacion: vi.fn(),
  lectura: vi.fn(),
  perfil: vi.fn(),
  firmar: vi.fn(),
  rechazar: vi.fn(),
  revocar: vi.fn(),
  crearMedicacion: vi.fn(),
  crearRecogida: vi.fn(),
}))

const USUARIO = '00000000-0000-4000-8000-0000000000aa'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: () => m.perfil() }) }),
    }),
  }),
}))
vi.mock('@/features/auth/lib/leer-usuario', () => ({
  usuarioOLanza: async () => ({ id: USUARIO }),
}))
vi.mock('@/features/auth/lib/acuse-de-la-cuenta', () => ({ acusesQueFaltan: async () => [] }))
vi.mock('@/features/centros/contexto/get-contexto-centro', () => ({ getEstadoCentro: m.estado }))
vi.mock('@/features/alta/lib/gate-familia', async (original) => ({
  ...(await original<typeof import('@/features/alta/lib/gate-familia')>()),
  estadoAltaFamilia: m.alta,
}))
vi.mock('@/features/centros/contexto/ambito-familiar', () => ({ ambitoFamiliar: m.ambito }))
vi.mock('@/features/autorizaciones/queries/get-autorizaciones-familia', () => ({
  getAutorizacionesFamilia: m.lista,
}))
vi.mock('@/features/autorizaciones/queries/get-recogida-familia', () => ({
  getRecogidaContextoFamilia: m.recogida,
}))
vi.mock('@/features/autorizaciones/queries/get-medicacion-familia', () => ({
  getMedicacionContextoFamilia: m.medicacion,
}))
vi.mock('@/features/autorizaciones/lib/lectura-familia-autorizacion', () => ({
  lecturaFamiliaAutorizacion: m.lectura,
}))
vi.mock('@/features/autorizaciones/actions/firmar-autorizacion', () => ({
  firmarAutorizacion: m.firmar,
  rechazarAutorizacion: m.rechazar,
  revocarFirma: m.revocar,
}))
vi.mock('@/features/autorizaciones/actions/crear-medicacion', () => ({
  crearMedicacion: m.crearMedicacion,
}))
vi.mock('@/features/autorizaciones/actions/crear-recogida', () => ({
  crearRecogida: m.crearRecogida,
}))
vi.mock('@/shared/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}))

const lista = await import('@/app/api/app/v1/familia/autorizaciones/route')
const detalle = await import('@/app/api/app/v1/familia/autorizaciones/[id]/route')
const firmar = await import('@/app/api/app/v1/familia/autorizaciones/[id]/firmar/route')
const rechazar = await import('@/app/api/app/v1/familia/autorizaciones/[id]/rechazar/route')
const revocar = await import('@/app/api/app/v1/familia/autorizaciones/[id]/revocar/route')
const crearMed = await import('@/app/api/app/v1/familia/autorizaciones/medicacion/route')
const crearRec = await import('@/app/api/app/v1/familia/autorizaciones/recogida/route')

const CENTRO = '00000000-0000-4000-8000-0000000000c1'
const ID = '00000000-0000-4000-8000-0000000000d1'
const OTRO_ID = '00000000-0000-4000-8000-0000000000d2'
const NINO = '00000000-0000-4000-8000-0000000000e1'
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
  conToken('familia/autorizaciones/x', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo),
  })

const RUTAS: { nombre: string; llamar: (r: Request) => Promise<Response> }[] = [
  { nombre: 'familia/autorizaciones', llamar: (r) => lista.GET(r) },
  { nombre: 'familia/autorizaciones/[id]', llamar: (r) => detalle.GET(r, params) },
]
// Cada escritura, con un cuerpo que su schema acepta y uno que no (y la clave que da el schema).
const ESCRITURAS = [
  {
    nombre: 'firmar',
    ruta: firmar,
    accion: () => m.firmar,
    valido: {
      nino_id: NINO,
      nombre_tecleado: 'Ana Pérez',
      firma_imagen: 'data:image/png;base64,AAAA',
    },
    invalido: { nino_id: NINO, nombre_tecleado: '', firma_imagen: 'data:image/png;base64,AAAA' },
    clave: 'autorizaciones.validation.nombre_vacio',
  },
  {
    nombre: 'rechazar',
    ruta: rechazar,
    accion: () => m.rechazar,
    valido: { nino_id: NINO },
    invalido: { nino_id: NINO, comentario: 'x'.repeat(501) },
    clave: 'autorizaciones.validation.comentario_largo',
  },
  {
    nombre: 'revocar',
    ruta: revocar,
    accion: () => m.revocar,
    valido: { nino_id: NINO },
    invalido: { nino_id: NINO, comentario: 'x'.repeat(501) },
    clave: 'autorizaciones.validation.comentario_largo',
  },
]

// Las dos creaciones (`CrearMedicacionDialog` y `CrearRecogidaDialog` de la web): sin id en la ruta.
const PNG = 'data:image/png;base64,AAAA'
const CREACIONES = [
  {
    nombre: 'familia/autorizaciones/medicacion',
    llamar: (r: Request) => crearMed.POST(r),
    accion: () => m.crearMedicacion,
    valido: {
      nino_id: NINO,
      medicacion: {
        medicamento: 'Apiretal',
        dosis: '5 ml',
        via: 'oral',
        pauta: 'cada 8 horas',
        fecha_inicio: '2027-01-04',
        fecha_fin: '2027-01-08',
      },
      nombre_tecleado: 'Ana Pérez',
      firma_imagen: PNG,
      comentario: null,
    },
    invalido: {
      nino_id: NINO,
      medicacion: {
        medicamento: 'Apiretal',
        dosis: '5 ml',
        pauta: 'cada 8 horas',
        fecha_inicio: '2027-01-08',
        fecha_fin: '2027-01-04',
      },
      nombre_tecleado: 'Ana Pérez',
      firma_imagen: PNG,
    },
    clave: 'autorizaciones.validation.med_fechas_incoherentes',
  },
  {
    nombre: 'familia/autorizaciones/recogida',
    llamar: (r: Request) => crearRec.POST(r),
    accion: () => m.crearRecogida,
    valido: {
      nino_id: NINO,
      modalidad: 'habitual',
      personas: [{ nombre: 'Abuela Demo', dni: '12345678Z', parentesco: 'abuela' }],
      nombre_tecleado: 'Ana Pérez',
      firma_imagen: PNG,
      comentario: null,
    },
    invalido: {
      nino_id: NINO,
      modalidad: 'habitual',
      personas: [],
      nombre_tecleado: 'Ana Pérez',
      firma_imagen: PNG,
    },
    clave: 'autorizaciones.validation.personas_vacio',
  },
]

async function cuerpo(r: Response) {
  return (await r.json()) as { success: boolean; data?: unknown; error?: string }
}

beforeEach(() => {
  for (const f of Object.values(m)) f.mockReset()
  m.estado.mockResolvedValue(activo(['tutor_legal']))
  m.alta.mockResolvedValue({ ninosEnAlta: [], hayNinoActivo: true })
  m.ambito.mockResolvedValue({ centroId: CENTRO, hijos: [] })
  m.perfil.mockResolvedValue({ data: { nombre_completo: 'Ana Pérez' }, error: null })
})

describe('las puertas comunes de las rutas de Autorizaciones', () => {
  const TODAS = [
    ...RUTAS,
    ...ESCRITURAS.map((e) => ({
      nombre: `familia/autorizaciones/[id]/${e.nombre}`,
      llamar: (r: Request) => e.ruta.POST(r, params),
    })),
    ...CREACIONES,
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
      for (const f of [
        m.lista,
        m.lectura,
        m.firmar,
        m.rechazar,
        m.revocar,
        m.crearMedicacion,
        m.crearRecogida,
      ])
        expect(f).not.toHaveBeenCalled()
    }
  )

  it.each(TODAS)('$nombre: con el alta pendiente, 409 app.alta_pendiente', async ({ llamar }) => {
    m.alta.mockResolvedValue({ ninosEnAlta: [NINO], hayNinoActivo: false })
    const r = await llamar(post({}))
    expect(r.status).toBe(409)
    expect((await cuerpo(r)).error).toBe('app.alta_pendiente')
  })
})

describe('la lista', () => {
  it('devuelve lo que dan las tres consultas de /family/autorizaciones, y nada más', async () => {
    m.lista.mockResolvedValue([{ id: ID }])
    m.recogida.mockResolvedValue({ plantillaDisponible: true, ninos: [] })
    m.medicacion.mockResolvedValue({ plantillaDisponible: false, ninos: [] })
    const r = await lista.GET(conToken('familia/autorizaciones'))
    expect(r.status).toBe(200)
    expect(await cuerpo(r)).toEqual({
      success: true,
      data: {
        autorizaciones: [{ id: ID }],
        recogida: { plantillaDisponible: true, ninos: [] },
        medicacion: { plantillaDisponible: false, ninos: [] },
      },
    })
  })

  it.each(['lista', 'recogida', 'medicacion'] as const)(
    'si cae la consulta %s, 503 common.lectura_fallida, nunca una lista vacía',
    async (caida) => {
      for (const k of ['lista', 'recogida', 'medicacion'] as const)
        m[k].mockImplementation(k === caida ? falla : async () => [])
      const r = await lista.GET(conToken('familia/autorizaciones'))
      expect(r.status).toBe(503)
      expect((await cuerpo(r)).error).toBe('common.lectura_fallida')
    }
  )
})

describe('una autorización', () => {
  it('con el cierre de la familia en ok: la autorización, sus administraciones, y quién pide', async () => {
    m.lectura.mockResolvedValue({ tipo: 'ok', aut: { id: ID }, administraciones: [{ id: 'a' }] })
    const r = await detalle.GET(conToken(`familia/autorizaciones/${ID}`), params)
    expect(r.status).toBe(200)
    expect(m.lectura).toHaveBeenCalledWith(ID, CENTRO)
    expect(await cuerpo(r)).toEqual({
      success: true,
      data: {
        autorizacion: { id: ID },
        administraciones: [{ id: 'a' }],
        usuarioId: USUARIO,
        nombre: 'Ana Pérez',
      },
    })
  })

  it.each(['sin_acceso', 'otro_centro'] as const)(
    'lo que la web no abre (%s): 404 app.no_encontrado, sin el dato',
    async (tipo) => {
      m.lectura.mockResolvedValue({ tipo })
      const r = await detalle.GET(conToken(`familia/autorizaciones/${ID}`), params)
      expect(r.status).toBe(404)
      expect(await cuerpo(r)).toEqual({ success: false, error: 'app.no_encontrado' })
    }
  )

  it('si cae la lectura, 503 common.lectura_fallida', async () => {
    m.lectura.mockImplementation(falla)
    const r = await detalle.GET(conToken(`familia/autorizaciones/${ID}`), params)
    expect(r.status).toBe(503)
    expect((await cuerpo(r)).error).toBe('common.lectura_fallida')
  })

  it('si cae la lectura del perfil, 503: sin el nombre, la firma no podría comprobarse', async () => {
    m.lectura.mockResolvedValue({ tipo: 'ok', aut: { id: ID }, administraciones: [] })
    m.perfil.mockResolvedValue({ data: null, error: { message: 'x' } })
    const r = await detalle.GET(conToken(`familia/autorizaciones/${ID}`), params)
    expect(r.status).toBe(503)
  })
})

describe.each(ESCRITURAS)('$nombre', ({ ruta, accion, valido, invalido, clave }) => {
  it('llama a la acción de la web con el id de la ruta, aunque el cuerpo traiga otro', async () => {
    accion().mockResolvedValue({ success: true, data: { firma_id: 'f' } })
    const r = await ruta.POST(post({ ...valido, autorizacion_id: OTRO_ID }), params)
    expect(r.status).toBe(200)
    expect(await cuerpo(r)).toEqual({ success: true, data: { firma_id: 'f' } })
    expect(accion()).toHaveBeenCalledWith({ ...valido, autorizacion_id: ID })
  })

  it('un cuerpo que su schema no acepta: 422 con la clave del schema, sin llamar a la acción', async () => {
    const r = await ruta.POST(post(invalido), params)
    expect(r.status).toBe(422)
    expect((await cuerpo(r)).error).toBe(clave)
    expect(accion()).not.toHaveBeenCalled()
  })

  it('si la acción dice que no, 422 con su clave', async () => {
    accion().mockResolvedValue({
      success: false,
      error: 'autorizaciones.errors.nombre_no_coincide',
    })
    const r = await ruta.POST(post(valido), params)
    expect(r.status).toBe(422)
    expect((await cuerpo(r)).error).toBe('autorizaciones.errors.nombre_no_coincide')
  })

  it('si la acción no pudo leer, 503 common.lectura_fallida', async () => {
    accion().mockResolvedValue({ success: false, error: 'common.lectura_fallida' })
    const r = await ruta.POST(post(valido), params)
    expect(r.status).toBe(503)
  })

  it.each(['no es json', '[1,2]', 'null'])(
    'un cuerpo que no es un objeto (%s): 400 app.peticion_invalida, sin llamar a la acción',
    async (malo) => {
      const r = await ruta.POST(post(malo), params)
      expect(r.status).toBe(400)
      expect((await cuerpo(r)).error).toBe('app.peticion_invalida')
      expect(accion()).not.toHaveBeenCalled()
    }
  )
})

describe.each(CREACIONES)('$nombre', ({ llamar, accion, valido, invalido, clave }) => {
  it('llama a la acción de la web con lo que acepta su schema, y contesta su resultado', async () => {
    accion().mockResolvedValue({ success: true, data: { autorizacion_id: ID, firma_id: 'f' } })
    const r = await llamar(post(valido))
    expect(r.status).toBe(200)
    expect(await cuerpo(r)).toEqual({ success: true, data: { autorizacion_id: ID, firma_id: 'f' } })
    expect(accion()).toHaveBeenCalledWith(valido)
  })

  it('un cuerpo que su schema no acepta: 422 con la clave del schema, sin llamar a la acción', async () => {
    const r = await llamar(post(invalido))
    expect(r.status).toBe(422)
    expect((await cuerpo(r)).error).toBe(clave)
    expect(accion()).not.toHaveBeenCalled()
  })

  it('si la acción dice que no, 422 con su clave', async () => {
    accion().mockResolvedValue({
      success: false,
      error: 'autorizaciones.errors.nombre_no_coincide',
    })
    const r = await llamar(post(valido))
    expect(r.status).toBe(422)
    expect((await cuerpo(r)).error).toBe('autorizaciones.errors.nombre_no_coincide')
  })

  it('si la acción no pudo leer, 503 common.lectura_fallida', async () => {
    accion().mockResolvedValue({ success: false, error: 'common.lectura_fallida' })
    const r = await llamar(post(valido))
    expect(r.status).toBe(503)
  })

  it.each(['no es json', '[1,2]', 'null'])(
    'un cuerpo que no es un objeto (%s): 400 app.peticion_invalida, sin llamar a la acción',
    async (malo) => {
      const r = await llamar(post(malo))
      expect(r.status).toBe(400)
      expect((await cuerpo(r)).error).toBe('app.peticion_invalida')
      expect(accion()).not.toHaveBeenCalled()
    }
  )
})
