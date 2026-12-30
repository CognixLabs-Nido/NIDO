import { createHash } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import {
  asignarRol,
  createTestCentro,
  createTestUser,
  deleteTestCentro,
  deleteTestUser,
  serviceClient,
  type TestCentro,
  type TestUser,
} from './setup'

/**
 * La API de la app móvil (decisión del 2026-12-27, «La app va contra una API nueva dentro de la web»), con el
 * `createClient` REAL de `@/lib/supabase/server` y tokens de verdad de la base efímera: la persona entra por su
 * token, no por cookies. Por eso `cookies()` LANZA aquí: si alguna pieza del camino de la app leyera una cookie,
 * el test se pone rojo. `headers()` solo da la IP (el freno de `signIn` cuenta por IP; una propia por fichero).
 */
const IP = `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'x-forwarded-for': IP }),
  cookies: async () => {
    throw new Error('cookies() en una petición de la app')
  },
}))

const { POST: entrar } = await import('@/app/api/app/v1/entrar/route')
const { GET: yo } = await import('@/app/api/app/v1/yo/route')
const { POST: centro } = await import('@/app/api/app/v1/centro/route')
const { GET: inicio } = await import('@/app/api/app/v1/inicio/route')
const { POST: renovar } = await import('@/app/api/app/v1/renovar/route')
const { POST: salir } = await import('@/app/api/app/v1/salir/route')

const URL_APP = 'http://localhost/api/app/v1'

function peticion(
  ruta: string,
  opciones: { token?: string; centro?: string; perfil?: string; cuerpo?: unknown } = {}
) {
  const headers = new Headers({ 'content-type': 'application/json' })
  if (opciones.token) headers.set('authorization', `Bearer ${opciones.token}`)
  if (opciones.centro) headers.set('x-nido-centro', opciones.centro)
  if (opciones.perfil) headers.set('x-nido-perfil', opciones.perfil)
  return new Request(`${URL_APP}/${ruta}`, {
    method: opciones.cuerpo === undefined ? 'GET' : 'POST',
    headers,
    body: opciones.cuerpo === undefined ? undefined : JSON.stringify(opciones.cuerpo),
  })
}

async function leer(r: Response) {
  return { status: r.status, cuerpo: (await r.json()) as Record<string, unknown> }
}

async function tokenDe(u: TestUser): Promise<string> {
  const r = await leer(
    await entrar(peticion('entrar', { cuerpo: { email: u.email, password: u.password } }))
  )
  expect(r.status, `entrar como ${u.email}`).toBe(200)
  return (r.cuerpo.data as { access_token: string }).access_token
}

describe('La API de la app móvil, con sesión real por token', () => {
  let a: TestCentro
  let b: TestCentro
  let ajeno: TestCentro
  let dos: TestUser // tutora legal en A y profesora en B
  let profeMadre: TestUser // profe y tutora legal en A
  let sinAcuse: TestUser
  let superU: TestUser
  let tDos: string

  beforeAll(async () => {
    ;[a, b, ajeno] = await Promise.all([
      createTestCentro('App A'),
      createTestCentro('App B'),
      createTestCentro('App Ajeno'),
    ])
    dos = await createTestUser({ nombre: 'Dos Centros App' })
    profeMadre = await createTestUser({ nombre: 'Profe Madre App' })
    sinAcuse = await createTestUser({ nombre: 'Sin Acuse App', acuse: false })
    superU = await createTestUser({ nombre: 'Super App' })
    await asignarRol(dos.id, a.id, 'tutor_legal')
    await asignarRol(dos.id, b.id, 'profe')
    await asignarRol(profeMadre.id, a.id, 'profe')
    await asignarRol(profeMadre.id, a.id, 'tutor_legal')
    const { error } = await serviceClient.from('platform_admins').insert({ usuario_id: superU.id })
    if (error) throw new Error(`superusuario: ${error.message}`)
    tDos = await tokenDe(dos)
  }, 120_000)

  afterAll(async () => {
    const usuarios = [dos, profeMadre, sinAcuse, superU].filter(Boolean).map((u) => u.id)
    await serviceClient.from('platform_admins').delete().in('usuario_id', usuarios)
    await serviceClient.from('consentimientos').delete().in('usuario_id', usuarios)
    for (const u of usuarios) await deleteTestUser(u)
    for (const c of [a, b, ajeno].filter(Boolean)) await deleteTestCentro(c.id)
  }, 120_000)

  it('premisa: las cuentas tienen los roles sembrados, y entrar da un token con forma de JWT', async () => {
    const { data } = await serviceClient
      .from('roles_usuario')
      .select('usuario_id, centro_id, rol')
      .in('usuario_id', [dos.id, profeMadre.id])
      .is('deleted_at', null)
    const de = (u: TestUser) =>
      (data ?? [])
        .filter((r) => r.usuario_id === u.id)
        .map((r) => `${r.centro_id === a.id ? 'A' : r.centro_id === b.id ? 'B' : '?'}:${r.rol}`)
        .sort()
    expect(de(dos)).toEqual(['A:tutor_legal', 'B:profe'])
    expect(de(profeMadre)).toEqual(['A:profe', 'A:tutor_legal'])
    expect(tDos.split('.')).toHaveLength(3)
  })

  it('entrar: con la contraseña mala no hay token, con la clave de error de la web', async () => {
    const r = await leer(
      await entrar(peticion('entrar', { cuerpo: { email: dos.email, password: 'No-Es-Esta-1!' } }))
    )
    expect(r).toEqual({
      status: 401,
      cuerpo: { success: false, error: 'auth.login.errors.invalid_credentials' },
    })
  })

  it('sin token, o con uno que no es de nadie: 401, sin leer nada', async () => {
    expect((await leer(await yo(peticion('yo')))).status).toBe(401)
    const falso = `${'x'.repeat(30)}.${Buffer.from(JSON.stringify({ exp: 4102444800 })).toString('base64url')}.${'y'.repeat(30)}`
    expect(await leer(await yo(peticion('yo', { token: falso })))).toEqual({
      status: 401,
      cuerpo: { success: false, error: 'app.sin_sesion' },
    })
  })

  it('yo: un perfil por centro, con el área que la web le abre en cada uno', async () => {
    const r = await leer(await yo(peticion('yo', { token: tDos })))
    expect(r.status).toBe(200)
    const d = r.cuerpo.data as {
      esSuperusuario: boolean
      centroActivo: string | null
      perfiles: { centroId: string; centro: string | null; area: string; rol: string }[]
    }
    expect(d.esSuperusuario).toBe(false)
    // Dos centros y ninguno elegido: no hay activo (la web le enseñaría «elegir centro»).
    expect(d.centroActivo).toBeNull()
    expect(
      d.perfiles
        .map((p) => ({ centroId: p.centroId, centro: p.centro, area: p.area, rol: p.rol }))
        .sort((x, y) => (x.centroId < y.centroId ? -1 : 1))
    ).toEqual(
      [
        { centroId: a.id, centro: a.nombre, area: 'familia', rol: 'tutor_legal' },
        { centroId: b.id, centro: b.nombre, area: 'profesora', rol: 'profe' },
      ].sort((x, y) => (x.centroId < y.centroId ? -1 : 1))
    )
  })

  it('la profesora que es tutora legal en su mismo centro: dos perfiles, profesora y familia (decisión del 2026-12-28)', async () => {
    const r = await leer(await yo(peticion('yo', { token: await tokenDe(profeMadre) })))
    const d = r.cuerpo.data as { perfiles: { centroId: string; area: string; rol: string }[] }
    expect(d.perfiles.map((p) => [p.centroId, p.area, p.rol])).toEqual([
      [a.id, 'profesora', 'profe'],
      [a.id, 'familia', 'tutor_legal'],
    ])
  })

  it('la profesora-madre: el Inicio es el del perfil que manda la app en X-Nido-Perfil; sin él, el de profesora', async () => {
    const t = await tokenDe(profeMadre)
    const area = async (perfil?: string) =>
      (
        (await leer(await inicio(peticion('inicio', { token: t, centro: a.id, perfil })))).cuerpo
          .data as { area: string }
      ).area
    expect(await area()).toBe('profesora')
    expect(await area('familia')).toBe('familia')
    expect(await area('profesora')).toBe('profesora')
    // La cabecera elige y no autoriza: la tutora de A no pasa a profesora por pedirlo.
    expect(
      (
        (
          await leer(
            await inicio(peticion('inicio', { token: tDos, centro: a.id, perfil: 'profesora' }))
          )
        ).cuerpo.data as { area: string }
      ).area
    ).toBe('familia')
  })

  it('inicio: sin centro, «elige centro»; con un centro que no es suyo, tampoco entra', async () => {
    expect(await leer(await inicio(peticion('inicio', { token: tDos })))).toEqual({
      status: 409,
      cuerpo: { success: false, error: 'app.elegir_centro' },
    })
    expect(
      (await leer(await inicio(peticion('inicio', { token: tDos, centro: ajeno.id })))).status
    ).toBe(409)
  })

  it('inicio: en cada centro su área y los contadores de su menú, leídos con SU token', async () => {
    const enA = await leer(await inicio(peticion('inicio', { token: tDos, centro: a.id })))
    expect(enA.status).toBe(200)
    expect(enA.cuerpo.data).toEqual({
      centroId: a.id,
      area: 'familia',
      contadores: { mensajes: 0, recordatorios: 0, citas: 0 },
    })
    const enB = await leer(await inicio(peticion('inicio', { token: tDos, centro: b.id })))
    expect((enB.cuerpo.data as { area: string }).area).toBe('profesora')
  })

  it('centro: entra en uno suyo; en uno ajeno, 403 y no entra', async () => {
    const r = await leer(
      await centro(peticion('centro', { token: tDos, cuerpo: { centroId: b.id } }))
    )
    expect(r.status).toBe(200)
    expect(r.cuerpo.data).toMatchObject({
      centroId: b.id,
      area: 'profesora',
      esSuperusuario: false,
    })
    expect(
      await leer(await centro(peticion('centro', { token: tDos, cuerpo: { centroId: ajeno.id } })))
    ).toEqual({
      status: 403,
      cuerpo: { success: false, error: 'centros.elegir.errors.no_es_tuyo' },
    })
  })

  it('el superusuario: entrar en un centro deja UNA fila de entrada en audit_log; quien no lo es, ninguna', async () => {
    const entradas = async (u: TestUser) => {
      const { count, error } = await serviceClient
        .from('audit_log')
        .select('id', { count: 'exact', head: true })
        .eq('tabla', 'entrada_superusuario')
        .eq('usuario_id', u.id)
        .eq('centro_id', ajeno.id)
      if (error) throw new Error(error.message)
      return count
    }
    const tSuper = await tokenDe(superU)
    expect(await entradas(superU)).toBe(0)
    const r = await leer(
      await centro(peticion('centro', { token: tSuper, cuerpo: { centroId: ajeno.id } }))
    )
    expect(r.status).toBe(200)
    expect(r.cuerpo.data).toMatchObject({ area: 'direccion', esSuperusuario: true })
    expect(await entradas(superU)).toBe(1)
    await centro(peticion('centro', { token: tDos, cuerpo: { centroId: b.id } }))
    expect(await entradas(dos)).toBe(0)
  })

  it('una cuenta sin los acuses: entra, pero la API le dice que los acepte antes (403), y no le da nada', async () => {
    const t = await tokenDe(sinAcuse)
    expect(await leer(await yo(peticion('yo', { token: t })))).toEqual({
      status: 403,
      cuerpo: { success: false, error: 'app.acuses_pendientes' },
    })
  })

  it('renovar: el refresh token da una sesión nueva, con su refresh token rotado, y vale', async () => {
    const r = await leer(
      await entrar(peticion('entrar', { cuerpo: { email: dos.email, password: dos.password } }))
    )
    const viejo = (r.cuerpo.data as { refresh_token: string }).refresh_token
    const nueva = await leer(
      await renovar(peticion('renovar', { cuerpo: { refresh_token: viejo } }))
    )
    expect(nueva.status).toBe(200)
    const d = nueva.cuerpo.data as { access_token: string; refresh_token: string }
    expect(d.refresh_token).not.toBe(viejo)
    expect((await leer(await yo(peticion('yo', { token: d.access_token })))).status).toBe(200)
    // Que el viejo deje de valer no se mide aquí: Auth lo acepta todavía 10 s (`refresh_token_reuse_interval` de
    // supabase/config.toml), para que dos peticiones a la vez no cierren la sesión.
  })

  it('salir: después, su refresh token ya no renueva', async () => {
    const r = await leer(
      await entrar(
        peticion('entrar', { cuerpo: { email: profeMadre.email, password: profeMadre.password } })
      )
    )
    const { access_token, refresh_token } = r.cuerpo.data as {
      access_token: string
      refresh_token: string
    }
    expect((await leer(await yo(peticion('yo', { token: access_token })))).status).toBe(200)
    expect(
      (await leer(await salir(peticion('salir', { token: access_token, cuerpo: {} })))).status
    ).toBe(200)
    const tras = await leer(await renovar(peticion('renovar', { cuerpo: { refresh_token } })))
    expect(tras).toEqual({ status: 401, cuerpo: { success: false, error: 'app.sin_sesion' } })
  })

  it('el freno de la web vale en la app: cada intento queda contado por su IP', async () => {
    const ipHash = createHash('sha256').update(IP).digest('hex')
    const { count } = await serviceClient
      .from('auth_attempts')
      .select('*', { count: 'exact', head: true })
      .eq('ip_hash', ipHash)
      .eq('success', false)
    // El de la contraseña mala de arriba (los tests de un fichero corren en orden).
    expect(count).toBe(1)
    await serviceClient.from('auth_attempts').delete().eq('ip_hash', ipHash)
  })
})
