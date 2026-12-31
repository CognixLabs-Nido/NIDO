import { pedir } from '../cliente'

const base = 'https://nido.test'

function respuesta(status: number, cuerpo: unknown) {
  return jest.fn(async () => new Response(JSON.stringify(cuerpo), { status }))
}

describe('el cliente de la API de la app', () => {
  it('manda el token y el centro en sus cabeceras, y devuelve el dato', async () => {
    const f = respuesta(200, { success: true, data: { area: 'familia' } })
    const r = await pedir(
      base,
      'inicio',
      { token: 'tok', centro: 'c-1' },
      f as unknown as typeof fetch
    )
    expect(r).toEqual({ ok: true, data: { area: 'familia' } })
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://nido.test/api/app/v1/inicio')
    expect(init.headers).toMatchObject({ authorization: 'Bearer tok', 'x-nido-centro': 'c-1' })
  })

  it('manda el perfil en X-Nido-Perfil solo si lo hay (la profesora-madre; decisión del 2026-12-28)', async () => {
    const f = respuesta(200, { success: true, data: {} })
    await pedir(
      base,
      'inicio',
      { token: 'tok', centro: 'c-1', perfil: 'familia' },
      f as unknown as typeof fetch
    )
    await pedir(base, 'inicio', { token: 'tok', centro: 'c-1' }, f as unknown as typeof fetch)
    const [, conPerfil] = f.mock.calls[0] as unknown as [string, RequestInit]
    const [, sinPerfil] = f.mock.calls[1] as unknown as [string, RequestInit]
    expect(conPerfil.headers).toMatchObject({ 'x-nido-perfil': 'familia' })
    expect(sinPerfil.headers).not.toHaveProperty('x-nido-perfil')
  })

  it('un FormData (la foto del DNI) va tal cual y sin content-type: el boundary lo pone fetch', async () => {
    const f = respuesta(200, { success: true, data: { path: 'x' } })
    const form = new FormData()
    form.append('nino_id', 'n-1')
    await pedir(
      base,
      'subir',
      { metodo: 'POST', cuerpo: form, token: 'tok' },
      f as unknown as typeof fetch
    )
    await pedir(
      base,
      'json',
      { metodo: 'POST', cuerpo: { a: 1 }, token: 'tok' },
      f as unknown as typeof fetch
    )
    const [, multipart] = f.mock.calls[0] as unknown as [string, RequestInit]
    const [, json] = f.mock.calls[1] as unknown as [string, RequestInit]
    expect(multipart.body).toBe(form)
    expect(multipart.headers).not.toHaveProperty('content-type')
    expect(json.body).toBe('{"a":1}')
    expect(json.headers).toMatchObject({ 'content-type': 'application/json' })
  })

  it('un error de la API llega con su clave y su estado', async () => {
    const f = respuesta(401, { success: false, error: 'app.sin_sesion' })
    expect(await pedir(base, 'yo', {}, f as unknown as typeof fetch)).toEqual({
      ok: false,
      error: 'app.sin_sesion',
      status: 401,
    })
  })

  it('sin red, o una respuesta que no es de la API: «no se ha podido conectar», nunca un dato vacío', async () => {
    const caida = jest.fn(async () => {
      throw new TypeError('Network request failed')
    })
    expect(await pedir(base, 'yo', {}, caida as unknown as typeof fetch)).toEqual({
      ok: false,
      error: 'app.sin_red',
      status: 0,
    })
    const html = jest.fn(async () => new Response('<html>', { status: 502 }))
    expect(await pedir(base, 'yo', {}, html as unknown as typeof fetch)).toEqual({
      ok: false,
      error: 'app.sin_red',
      status: 502,
    })
    // Un 200 sin `success: true` tampoco es un dato.
    const raro = respuesta(200, { data: [] })
    expect((await pedir(base, 'yo', {}, raro as unknown as typeof fetch)).ok).toBe(false)
  })

  it('un fichero (binario): con un 2xx, sus bytes; un error sigue llegando con su clave en JSON', async () => {
    const pdf = jest.fn(async () => new Response(new Uint8Array([37, 80, 68, 70]), { status: 200 }))
    const r = await pedir<Uint8Array>(
      base,
      'familia/informes/i-1/pdf',
      { token: 'tok', binario: true },
      pdf as unknown as typeof fetch
    )
    expect(r).toEqual({ ok: true, data: new Uint8Array([37, 80, 68, 70]) })
    const [, init] = pdf.mock.calls[0] as unknown as [string, RequestInit]
    expect(init.headers).toMatchObject({ accept: '*/*', authorization: 'Bearer tok' })
    const no = respuesta(404, { success: false, error: 'app.no_encontrado' })
    expect(await pedir(base, 'x', { binario: true }, no as unknown as typeof fetch)).toEqual({
      ok: false,
      error: 'app.no_encontrado',
      status: 404,
    })
  })
})
