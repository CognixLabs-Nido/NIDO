// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { FotoInvalidaError } from '@/features/fotos/lib/procesar-foto'

// Las escrituras de la ficha del niño de la app (tramo 2; spec app-movil-familia.md, «Tests» y comportamientos 1 y
// 5): las puertas comunes; la ficha médica, el permiso de imagen y las ausencias llaman a la acción de la web con el
// id de la ruta y contestan su `ActionResult`; la foto va al MISMO manejador de la web (`/[locale]/ninos/[id]/foto`),
// con lo de fuera de la base doblado (el cliente de Supabase, sharp) y el manejador y `rutaDeLaApp` de verdad.

const m = vi.hoisted(() => ({
  estado: vi.fn(),
  alta: vi.fn(),
  editarMedica: vi.fn(),
  borrarMedica: vi.fn(),
  otorgar: vi.fn(),
  denegar: vi.fn(),
  retirarNo: vi.fn(),
  revocar: vi.fn(),
  crearAusencia: vi.fn(),
  cancelarAusencia: vi.fn(),
  nino: vi.fn(),
  procesar: vi.fn(),
  subir: vi.fn(),
  borrar: vi.fn(),
  rpc: vi.fn(),
  firmarEnlaces: vi.fn(),
}))

const USUARIO = '00000000-0000-4000-8000-0000000000aa'
const CENTRO = '00000000-0000-4000-8000-0000000000c1'
const NINO = '00000000-0000-4000-8000-0000000000e1'
const AUSENCIA = '00000000-0000-4000-8000-0000000000f1'

const cliente = () => ({
  from: () => ({
    select: () => ({ eq: () => ({ is: () => ({ maybeSingle: () => m.nino() }) }) }),
  }),
  rpc: (f: string, args: unknown) => m.rpc(f, args),
  storage: {
    from: (bucket: string) => ({
      upload: (ruta: string, _bytes: unknown, opciones: unknown) => m.subir(bucket, ruta, opciones),
      remove: (rutas: string[]) => m.borrar(bucket, rutas),
      createSignedUrls: (rutas: string[]) => m.firmarEnlaces(rutas),
    }),
  },
})

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => cliente() }))
vi.mock('@/lib/supabase/admin', () => ({ createServiceRoleClient: () => cliente() }))
vi.mock('@/features/auth/lib/leer-usuario', () => ({
  usuarioOLanza: async () => ({ id: USUARIO }),
}))
vi.mock('@/features/auth/lib/acuse-de-la-cuenta', () => ({ acusesQueFaltan: async () => [] }))
vi.mock('@/features/centros/contexto/get-contexto-centro', () => ({ getEstadoCentro: m.estado }))
vi.mock('@/features/alta/lib/gate-familia', async (original) => ({
  ...(await original<typeof import('@/features/alta/lib/gate-familia')>()),
  estadoAltaFamilia: m.alta,
}))
vi.mock('@/features/ninos/actions/editar-info-medica-tutor', () => ({
  editarInfoMedicaTutor: m.editarMedica,
}))
vi.mock('@/features/ninos/actions/borrar-info-medica-tutor', () => ({
  borrarInfoMedicaTutor: m.borrarMedica,
}))
vi.mock('@/features/ninos/actions/otorgar-imagen-nino', () => ({ otorgarImagenNino: m.otorgar }))
vi.mock('@/features/ninos/actions/denegar-imagen-nino', () => ({ denegarImagenNino: m.denegar }))
vi.mock('@/features/ninos/actions/retirar-no-imagen-nino', () => ({
  retirarNoImagenNino: m.retirarNo,
}))
vi.mock('@/features/ninos/actions/revocar-imagen-nino', () => ({ revocarImagenNino: m.revocar }))
vi.mock('@/features/ausencias/actions/crear-ausencia', () => ({ crearAusencia: m.crearAusencia }))
vi.mock('@/features/ausencias/actions/cancelar-ausencia', () => ({
  cancelarAusencia: m.cancelarAusencia,
}))
vi.mock('@/shared/lib/adjuntos/procesar-imagen', async (original) => ({
  ...(await original<typeof import('@/shared/lib/adjuntos/procesar-imagen')>()),
  procesarFotoNino: m.procesar,
}))
vi.mock('@/shared/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}))

const medica = await import('@/app/api/app/v1/familia/nino/[id]/ficha-medica/route')
const borrarMedica = await import('@/app/api/app/v1/familia/nino/[id]/ficha-medica/borrar/route')
const imagen = await import('@/app/api/app/v1/familia/nino/[id]/imagen/[accion]/route')
const ausencias = await import('@/app/api/app/v1/familia/nino/[id]/ausencias/route')
const cancelar = await import('@/app/api/app/v1/familia/ausencias/[id]/cancelar/route')
const foto = await import('@/app/api/app/v1/familia/nino/[id]/foto/route')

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
const TOKEN = { authorization: 'Bearer token.de.prueba.de-la-app-movil' }
const json = (cuerpo: unknown, headers: Record<string, string> = TOKEN) =>
  new Request('http://nido.test/api/app/v1/familia/x', {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo),
  })
const deNino = { params: Promise.resolve({ id: NINO }) }
const deImagen = (accion: string) => ({ params: Promise.resolve({ id: NINO, accion }) })
const deAusencia = { params: Promise.resolve({ id: AUSENCIA }) }
function formulario(conFichero = true) {
  const form = new FormData()
  if (conFichero)
    form.append(
      'file',
      new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' }),
      'foto.jpg'
    )
  return form
}
const subida = (form: FormData, headers: Record<string, string> = TOKEN) =>
  new Request('http://nido.test/api/app/v1/familia/nino/x/foto', {
    method: 'POST',
    headers,
    body: form,
  })
async function cuerpo(r: Response) {
  return (await r.json()) as { success: boolean; data?: unknown; error?: string }
}

const AUSENCIA_VALIDA = {
  fecha_inicio: '2027-01-11',
  fecha_fin: '2027-01-12',
  motivo: 'enfermedad',
  descripcion: null,
}

// Cada escritura con una petición válida y la acción que la tiene que recibir.
const ESCRITURAS = [
  {
    nombre: 'ficha-medica',
    llamar: (h?: Record<string, string>) =>
      medica.POST(json({ alergias_graves: 'Frutos secos' }, h), deNino),
    accion: () => m.editarMedica,
  },
  {
    nombre: 'ficha-medica/borrar',
    llamar: (h?: Record<string, string>) => borrarMedica.POST(json({}, h), deNino),
    accion: () => m.borrarMedica,
  },
  ...(['autorizar', 'denegar', 'retirar-no', 'revocar'] as const).map((a) => ({
    nombre: `imagen/${a}`,
    llamar: (h?: Record<string, string>) => imagen.POST(json({}, h), deImagen(a)),
    accion: () =>
      ({ autorizar: m.otorgar, denegar: m.denegar, 'retirar-no': m.retirarNo, revocar: m.revocar })[
        a
      ],
  })),
  {
    nombre: 'ausencias',
    llamar: (h?: Record<string, string>) => ausencias.POST(json(AUSENCIA_VALIDA, h), deNino),
    accion: () => m.crearAusencia,
  },
  {
    nombre: 'ausencias/[id]/cancelar',
    llamar: (h?: Record<string, string>) => cancelar.POST(json({}, h), deAusencia),
    accion: () => m.cancelarAusencia,
  },
  {
    nombre: 'foto',
    llamar: (h?: Record<string, string>) => foto.POST(subida(formulario(), h), deNino),
    accion: () => m.subir,
  },
]

beforeEach(() => {
  vi.clearAllMocks()
  m.estado.mockResolvedValue(activo(['tutor_legal']))
  m.alta.mockResolvedValue({ ninosEnAlta: [], hayNinoActivo: true })
  for (const f of [
    m.editarMedica,
    m.borrarMedica,
    m.otorgar,
    m.denegar,
    m.retirarNo,
    m.revocar,
    m.crearAusencia,
    m.cancelarAusencia,
  ])
    f.mockResolvedValue({ success: true, data: { id: 'x' } })
  m.nino.mockResolvedValue({
    data: { id: NINO, centro_id: CENTRO, foto_url: null, puede_aparecer_en_fotos: true },
    error: null,
  })
  m.procesar.mockResolvedValue({ original: Buffer.from('o'), miniatura: Buffer.from('m') })
  m.subir.mockResolvedValue({ data: {}, error: null })
  m.borrar.mockResolvedValue({ data: [], error: null })
  m.rpc.mockResolvedValue({ data: null, error: null })
  m.firmarEnlaces.mockImplementation(async (rutas: string[]) => ({
    data: rutas.map((path) => ({ path, signedUrl: `https://firmada.test/${path}` })),
    error: null,
  }))
})

describe('las puertas comunes de las escrituras de la ficha', () => {
  it.each(ESCRITURAS)('$nombre: sin token, 401 app.sin_sesion, sin escribir', async (e) => {
    const r = await e.llamar({})
    expect(r.status).toBe(401)
    expect((await cuerpo(r)).error).toBe('app.sin_sesion')
    expect(e.accion()).not.toHaveBeenCalled()
  })

  it.each(ESCRITURAS)('$nombre: sin centro activo, 409 app.elegir_centro', async (e) => {
    m.estado.mockResolvedValue({ tipo: 'sin_centro' })
    const r = await e.llamar()
    expect(r.status).toBe(409)
    expect((await cuerpo(r)).error).toBe('app.elegir_centro')
    expect(e.accion()).not.toHaveBeenCalled()
  })

  it.each(ESCRITURAS)(
    '$nombre: Dirección, y la profesora-madre con el perfil de profesora, 403 app.otra_area, sin escribir',
    async (e) => {
      for (const estado of [activo(['admin']), activo(['profe', 'tutor_legal'], 'profe')]) {
        m.estado.mockResolvedValue(estado)
        const r = await e.llamar()
        expect(r.status).toBe(403)
        expect((await cuerpo(r)).error).toBe('app.otra_area')
      }
      expect(e.accion()).not.toHaveBeenCalled()
    }
  )

  it.each(ESCRITURAS)('$nombre: con el alta pendiente, 409 app.alta_pendiente', async (e) => {
    m.alta.mockResolvedValue({ ninosEnAlta: [NINO], hayNinoActivo: false })
    const r = await e.llamar()
    expect(r.status).toBe(409)
    expect((await cuerpo(r)).error).toBe('app.alta_pendiente')
    expect(e.accion()).not.toHaveBeenCalled()
  })
})

describe('la ficha médica, el permiso de imagen y las ausencias', () => {
  it('la ficha médica: el niño sale de la ruta, no del cuerpo', async () => {
    const otro = '00000000-0000-4000-8000-0000000000e9'
    const r = await medica.POST(json({ nino_id: otro, alergias_graves: 'Frutos secos' }), deNino)
    expect(r.status).toBe(200)
    expect(m.editarMedica).toHaveBeenCalledWith(
      expect.objectContaining({ nino_id: NINO, alergias_graves: 'Frutos secos' })
    )
  })

  it('la ficha médica con un campo de más largo: 422 con la clave del schema, sin escribir', async () => {
    const r = await medica.POST(json({ telefono_emergencia: '6'.repeat(31) }), deNino)
    expect(r.status).toBe(422)
    expect(m.editarMedica).not.toHaveBeenCalled()
  })

  it('un cuerpo que no es un objeto: 400 app.peticion_invalida, sin abrir la sesión', async () => {
    const r = await medica.POST(json('no es json'), deNino)
    expect(r.status).toBe(400)
    expect((await cuerpo(r)).error).toBe('app.peticion_invalida')
    expect(m.estado).not.toHaveBeenCalled()
  })

  it('borrar la ficha médica: la acción con el niño de la ruta, y su «no» como 422', async () => {
    m.borrarMedica.mockResolvedValue({ success: false, error: 'nino.errors.medica_no_autorizado' })
    const r = await borrarMedica.POST(json({}), deNino)
    expect(m.borrarMedica).toHaveBeenCalledWith(NINO)
    expect(r.status).toBe(422)
    expect((await cuerpo(r)).error).toBe('nino.errors.medica_no_autorizado')
  })

  it.each([
    ['autorizar', () => m.otorgar],
    ['denegar', () => m.denegar],
    ['retirar-no', () => m.retirarNo],
    ['revocar', () => m.revocar],
  ] as const)('imagen/%s: su acción, con el niño de la ruta, y ninguna otra', async (a, accion) => {
    const r = await imagen.POST(json({}), deImagen(a))
    expect(r.status).toBe(200)
    expect(accion()).toHaveBeenCalledWith({ nino_id: NINO })
    const otras = [m.otorgar, m.denegar, m.retirarNo, m.revocar].filter((f) => f !== accion())
    for (const f of otras) expect(f).not.toHaveBeenCalled()
  })

  it('imagen con una acción que no existe: 404, sin llamar a ninguna', async () => {
    for (const a of ['borrar', 'toString', '__proto__']) {
      const r = await imagen.POST(json({}), deImagen(a))
      expect(r.status).toBe(404)
    }
    for (const f of [m.otorgar, m.denegar, m.retirarNo, m.revocar]) expect(f).not.toHaveBeenCalled()
  })

  it('una lectura caída dentro de la acción: 503 common.lectura_fallida', async () => {
    m.otorgar.mockResolvedValue({ success: false, error: 'common.lectura_fallida' })
    const r = await imagen.POST(json({}), deImagen('autorizar'))
    expect(r.status).toBe(503)
  })

  it('avisar de una ausencia: el niño de la ruta y sin `id` (solo se crea)', async () => {
    const otro = '00000000-0000-4000-8000-0000000000e9'
    const r = await ausencias.POST(
      json({ ...AUSENCIA_VALIDA, nino_id: otro, id: AUSENCIA }),
      deNino
    )
    expect(r.status).toBe(200)
    const [enviado] = m.crearAusencia.mock.calls[0]! as [Record<string, unknown>]
    expect(enviado).toMatchObject({ ...AUSENCIA_VALIDA, nino_id: NINO })
    expect(enviado.id).toBeUndefined()
  })

  it('una ausencia que acaba antes de empezar: 422 con la clave del schema', async () => {
    const r = await ausencias.POST(
      json({ ...AUSENCIA_VALIDA, fecha_inicio: '2027-01-12', fecha_fin: '2027-01-11' }),
      deNino
    )
    expect(r.status).toBe(422)
    expect((await cuerpo(r)).error).toBe('ausencia.validation.fecha_fin_anterior')
    expect(m.crearAusencia).not.toHaveBeenCalled()
  })

  it('cancelar una ausencia: la acción con el id de la ruta', async () => {
    const r = await cancelar.POST(json({}), deAusencia)
    expect(r.status).toBe(200)
    expect(m.cancelarAusencia).toHaveBeenCalledWith(AUSENCIA)
  })
})

describe('POST familia/nino/[id]/foto', () => {
  it('sube el original y la miniatura a `ninos-fotos`, pone la foto y contesta solo los enlaces (sin la ruta)', async () => {
    const r = await foto.POST(subida(formulario()), deNino)
    // Premisa: el manejador de la web llegó a subir las dos y a poner la foto por su RPC.
    expect(m.subir).toHaveBeenCalledTimes(2)
    const [[bucket, original], [, miniatura]] = m.subir.mock.calls as [string, string][]
    expect(bucket).toBe('ninos-fotos')
    expect(original.startsWith(`${CENTRO}/${NINO}/`)).toBe(true)
    expect(m.rpc).toHaveBeenCalledWith('actualizar_foto_nino_tutor', {
      p_nino_id: NINO,
      p_foto_path: original,
    })
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({
      success: true,
      data: {
        url: `https://firmada.test/${original}`,
        urlMiniatura: `https://firmada.test/${miniatura}`,
      },
    })
  })

  it('sin el permiso de imagen del niño: 403 fotos.errors.nino_sin_permiso, sin subir nada', async () => {
    m.nino.mockResolvedValue({
      data: { id: NINO, centro_id: CENTRO, foto_url: null, puede_aparecer_en_fotos: false },
      error: null,
    })
    const r = await foto.POST(subida(formulario()), deNino)
    expect(r.status).toBe(403)
    expect((await cuerpo(r)).error).toBe('fotos.errors.nino_sin_permiso')
    expect(m.subir).not.toHaveBeenCalled()
  })

  it('un niño que no ve: 403 fotos.errors.no_autorizado, sin subir nada', async () => {
    m.nino.mockResolvedValue({ data: null, error: null })
    const r = await foto.POST(subida(formulario()), deNino)
    expect(r.status).toBe(403)
    expect((await cuerpo(r)).error).toBe('fotos.errors.no_autorizado')
    expect(m.subir).not.toHaveBeenCalled()
  })

  it('la lectura del niño cae: 503 common.lectura_fallida, sin subir nada', async () => {
    m.nino.mockResolvedValue({ data: null, error: { message: 'x', code: '57014' } })
    const r = await foto.POST(subida(formulario()), deNino)
    expect(r.status).toBe(503)
    expect((await cuerpo(r)).error).toBe('common.lectura_fallida')
    expect(m.subir).not.toHaveBeenCalled()
  })

  it('un HEIC: 400 con la clave de la web, sin subir nada', async () => {
    m.procesar.mockRejectedValue(new FotoInvalidaError('fotos.validation.heic_no_soportado'))
    const r = await foto.POST(subida(formulario()), deNino)
    expect(r.status).toBe(400)
    expect((await cuerpo(r)).error).toBe('fotos.validation.heic_no_soportado')
    expect(m.subir).not.toHaveBeenCalled()
  })

  it('sin fichero: 400 fotos.errors.subida_fallo', async () => {
    const r = await foto.POST(subida(formulario(false)), deNino)
    expect(r.status).toBe(400)
    expect((await cuerpo(r)).error).toBe('fotos.errors.subida_fallo')
  })

  it('la RPC rechaza (no es tutor legal): 403 y lo subido se borra', async () => {
    m.rpc.mockResolvedValue({ data: null, error: { message: 'x', code: '42501' } })
    const r = await foto.POST(subida(formulario()), deNino)
    expect(r.status).toBe(403)
    expect(m.borrar).toHaveBeenCalledTimes(1)
    const [[bucket, borradas]] = m.borrar.mock.calls as [string, string[]][]
    expect(bucket).toBe('ninos-fotos')
    expect(borradas).toHaveLength(2)
  })

  it('puesta la foto, si no se firma la vista previa: 200 sin enlaces, nunca 503', async () => {
    m.firmarEnlaces.mockResolvedValue({ data: null, error: { message: 'x' } })
    const r = await foto.POST(subida(formulario()), deNino)
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ success: true, data: { url: null, urlMiniatura: null } })
  })
})
