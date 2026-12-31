// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { FotoInvalidaError } from '@/features/fotos/lib/procesar-foto'
import { carpetaNino } from '@/shared/lib/adjuntos/storage'

// La subida de la foto del DNI de la recogida desde la app (tramo 2; spec app-movil-familia.md, «Subidas»): las
// puertas de la familia, y detrás el MISMO handler de la web (`/[locale]/recogida/dni`) con el cliente de la sesión.
// Lo de fuera de la base se dobla (el cliente de Supabase, el procesado con sharp); el handler y `rutaDeLaApp`, no.

const m = vi.hoisted(() => ({
  estado: vi.fn(),
  alta: vi.fn(),
  nino: vi.fn(),
  procesar: vi.fn(),
  subir: vi.fn(),
  borrar: vi.fn(),
  firmarEnlaces: vi.fn(),
}))

const USUARIO = '00000000-0000-4000-8000-0000000000aa'
const CENTRO = '00000000-0000-4000-8000-0000000000c1'
const NINO = '00000000-0000-4000-8000-0000000000e1'
const HASH = 'a'.repeat(64)

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: () => ({
      select: () => ({ eq: () => ({ is: () => ({ maybeSingle: () => m.nino() }) }) }),
    }),
    storage: {
      from: (bucket: string) => ({
        upload: (ruta: string, _bytes: unknown, opciones: unknown) =>
          m.subir(bucket, ruta, opciones),
        remove: (rutas: string[]) => m.borrar(bucket, rutas),
        createSignedUrls: (rutas: string[]) => m.firmarEnlaces(rutas),
      }),
    },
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
vi.mock('@/shared/lib/adjuntos/procesar-imagen', async (original) => ({
  ...(await original<typeof import('@/shared/lib/adjuntos/procesar-imagen')>()),
  procesarDocumento: m.procesar,
}))
vi.mock('@/shared/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}))

const { POST } = await import('@/app/api/app/v1/familia/autorizaciones/recogida/dni/route')

type Rol = 'admin' | 'profe' | 'tutor_legal' | 'autorizado'
const activo = (roles: Rol[]) => ({
  tipo: 'activo',
  contexto: {
    centroId: CENTRO,
    rol: roles[0],
    roles,
    rolActivo: roles[0],
    esResponsable: roles.includes('admin'),
    esSuperusuario: false,
  },
})

function formulario({
  conFichero = true,
  ninoId = NINO,
}: { conFichero?: boolean; ninoId?: string } = {}) {
  const form = new FormData()
  if (conFichero)
    form.append(
      'file',
      new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' }),
      'dni.jpg'
    )
  form.append('nino_id', ninoId)
  return form
}
const subida = (form: FormData, token: string | null = 'token.de.prueba.de-la-app-movil') =>
  new Request('http://nido.test/api/app/v1/familia/autorizaciones/recogida/dni', {
    method: 'POST',
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body: form,
  })

beforeEach(() => {
  vi.clearAllMocks()
  m.estado.mockResolvedValue(activo(['tutor_legal']))
  m.alta.mockResolvedValue({ ninosEnAlta: [], hayNinoActivo: true })
  m.nino.mockResolvedValue({ data: { id: NINO, centro_id: CENTRO }, error: null })
  m.procesar.mockResolvedValue({
    original: Buffer.from('o'),
    miniatura: Buffer.from('m'),
    hash: HASH,
  })
  m.subir.mockResolvedValue({ data: {}, error: null })
  m.borrar.mockResolvedValue({ data: [], error: null })
  m.firmarEnlaces.mockImplementation(async (rutas: string[]) => ({
    data: rutas.map((path) => ({ path, signedUrl: `https://firmada.test/${path}` })),
    error: null,
  }))
})

describe('POST familia/autorizaciones/recogida/dni', () => {
  it('sube el original y la miniatura a la carpeta del niño y contesta el adjunto en `data`', async () => {
    const r = await POST(subida(formulario()))
    // Premisa: el handler de la web llegó a subir, las dos, al bucket de la recogida y a la carpeta del niño.
    expect(m.subir).toHaveBeenCalledTimes(2)
    const [[bucket, original], [, miniatura]] = m.subir.mock.calls as [string, string][]
    expect(bucket).toBe('recogida-adjuntos')
    expect(original.startsWith(`${carpetaNino(CENTRO, NINO)}/`)).toBe(true)
    expect(miniatura.startsWith(`${carpetaNino(CENTRO, NINO)}/`)).toBe(true)
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({
      success: true,
      data: {
        bucket: 'recogida-adjuntos',
        path: original,
        hash: HASH,
        url: `https://firmada.test/${original}`,
        urlMiniatura: `https://firmada.test/${miniatura}`,
      },
    })
  })

  it('subida ya hecha y la vista previa sin firmar: 200 con el adjunto y sin enlaces, nunca un 503', async () => {
    m.firmarEnlaces.mockResolvedValue({ data: null, error: { message: 'caída', code: '57014' } })
    const r = await POST(subida(formulario()))
    // Premisa: la subida se hizo, y la firma de los enlaces se intentó.
    expect(m.subir).toHaveBeenCalledTimes(2)
    expect(m.firmarEnlaces).toHaveBeenCalledTimes(1)
    const [[, original]] = m.subir.mock.calls as [string, string][]
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({
      success: true,
      data: {
        bucket: 'recogida-adjuntos',
        path: original,
        hash: HASH,
        url: null,
        urlMiniatura: null,
      },
    })
    expect(m.borrar).not.toHaveBeenCalled()
  })

  it('sin token: 401 y no llega al handler', async () => {
    const r = await POST(subida(formulario(), null))
    expect(r.status).toBe(401)
    expect(await r.json()).toEqual({ success: false, error: 'app.sin_sesion' })
    expect(m.nino).not.toHaveBeenCalled()
    expect(m.subir).not.toHaveBeenCalled()
  })

  it('con el perfil de profesora: 403 otra_area y no sube nada', async () => {
    m.estado.mockResolvedValue(activo(['profe']))
    const r = await POST(subida(formulario()))
    expect(r.status).toBe(403)
    expect(await r.json()).toEqual({ success: false, error: 'app.otra_area' })
    expect(m.subir).not.toHaveBeenCalled()
  })

  it('con el alta pendiente: 409 y no sube nada', async () => {
    m.alta.mockResolvedValue({ ninosEnAlta: [NINO], hayNinoActivo: false })
    const r = await POST(subida(formulario()))
    expect(r.status).toBe(409)
    expect(await r.json()).toEqual({ success: false, error: 'app.alta_pendiente' })
    expect(m.subir).not.toHaveBeenCalled()
  })

  it('un niño que la RLS no le deja ver: 403 no_es_tutor, la clave del handler', async () => {
    m.nino.mockResolvedValue({ data: null, error: null })
    const r = await POST(subida(formulario()))
    expect(r.status).toBe(403)
    expect(await r.json()).toEqual({ success: false, error: 'autorizaciones.errors.no_es_tutor' })
    expect(m.subir).not.toHaveBeenCalled()
  })

  it('si la RLS de Storage rechaza la subida: 403 no_es_tutor y borra lo subido', async () => {
    m.subir.mockResolvedValueOnce({
      data: null,
      error: { message: 'new row violates row-level security policy' },
    })
    const r = await POST(subida(formulario()))
    expect(r.status).toBe(403)
    expect(await r.json()).toEqual({ success: false, error: 'autorizaciones.errors.no_es_tutor' })
    expect(m.borrar).toHaveBeenCalledTimes(1)
  })

  it('si la lectura del niño cae: 503 lectura_fallida, nunca «no es tutor»', async () => {
    m.nino.mockResolvedValue({ data: null, error: { message: 'caída', code: '57014' } })
    const r = await POST(subida(formulario()))
    expect(r.status).toBe(503)
    expect(await r.json()).toEqual({ success: false, error: 'common.lectura_fallida' })
  })

  it('una imagen que el procesado rechaza: 400 con su clave', async () => {
    m.procesar.mockRejectedValue(new FotoInvalidaError('fotos.validation.heic_no_soportado'))
    const r = await POST(subida(formulario()))
    expect(r.status).toBe(400)
    expect(await r.json()).toEqual({
      success: false,
      error: 'fotos.validation.heic_no_soportado',
    })
    expect(m.subir).not.toHaveBeenCalled()
  })

  it('sin fichero: 400 subida_fallo', async () => {
    const r = await POST(subida(formulario({ conFichero: false })))
    expect(r.status).toBe(400)
    expect(await r.json()).toEqual({ success: false, error: 'fotos.errors.subida_fallo' })
    expect(m.nino).not.toHaveBeenCalled()
  })
})
