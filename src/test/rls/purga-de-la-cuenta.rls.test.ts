import { randomUUID } from 'node:crypto'

import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { Database } from '@/types/db'

import { comoPostgres } from './documentos-centro-fixture'
import { clienteConFallos, type SesionConFallos } from './lectura-fallida'
import {
  anonClient,
  asignarRol,
  clientFor,
  createTestAula,
  createTestCentro,
  createTestCurso,
  createTestNino,
  createTestUser,
  crearVinculo,
  deleteTestCentro,
  deleteTestUser,
  serviceClient,
  type TestAula,
  type TestCentro,
  type TestUser,
} from './setup'

/**
 * La purga de una cuenta, en una sola transacción (20270223120000; decisiones de Jose del 2026-12-02, punto 9 del
 * censo C). `purgar_sujeto_db` tacha y CIERRA las invitaciones de la persona por su email exacto y anonimiza su cuenta
 * de Auth; si algo falla, nada se marca purgado y la solicitud sigue en la cola. Dirección ve la que quedó sin
 * cumplir, y el perfil dice que no pudo leer lo que se puede pedir en vez de callarse.
 *
 * Premisas por las vías reales: `invitarProfe` con la sesión de la directora, `acceptInvitationCore`,
 * `solicitar_olvido_*` y la purga de la app (`purgarUno`). Lo único montado como postgres, en la BD efímera:
 * el UPDATE de invitaciones fallando (un trigger que lo rompe, y se quita) y el paso del tiempo en las fechas de
 * una solicitud confirmada (una sesión no puede adelantar el reloj; el estado lo alcanza cualquier solicitud real
 * esperando dos días). Fixtures ficticios.
 */
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ getAll: () => [], set: () => {}, get: () => undefined }),
}))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('@/shared/lib/correo/enviar-correo', () => ({
  enviarCorreo: async () => ({ enviado: true }),
}))
vi.mock('next-intl/server', () => ({
  getTranslations: async () =>
    Object.assign((k: string) => k, {
      has: () => true,
      rich: (k: string) => k,
      raw: (k: string) => k,
    }),
}))
vi.stubEnv('NEXT_PUBLIC_APP_URL', 'http://127.0.0.1:3000')
const sesion = vi.hoisted(() => ({ cliente: null as unknown }))
// La pantalla de Dirección (admin/olvido): su contexto de centro, solo mientras se pinta; el resto del fichero, el real.
const contexto = vi.hoisted(() => ({ centroId: null as string | null }))
vi.mock('@/features/centros/contexto/get-contexto-centro', async (original) => {
  const real = await original<typeof import('@/features/centros/contexto/get-contexto-centro')>()
  return {
    ...real,
    requireContextoCentro: async (locale: string, returnTo?: string) =>
      contexto.centroId
        ? { centroId: contexto.centroId, esResponsable: true, esSuperusuario: false }
        : real.requireContextoCentro(locale, returnTo),
  }
})
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => sesion.cliente ?? anonClient(),
}))

const { invitarProfe } = await import('@/features/auth/actions/invitar-profe')
const { acceptInvitationCore } = await import('@/features/auth/actions/accept-invitation')
const { purgarUno } = await import('@/features/olvido/actions/purgar-vencidos')
const { BorradoDatos } = await import('@/features/olvido/components/BorradoDatos')
const { default: OlvidoPage } = await import('@/app/[locale]/admin/olvido/page')

const PASS = 'Purga-Cuenta-2026!'
const BORRADO = '[borrado]'
let centro: TestCentro
let aula: TestAula
let cDir: SupabaseClient<Database>
const usuarios: string[] = []

async function invitar(email: string, nombre: string) {
  sesion.cliente = cDir
  const r = await invitarProfe(
    { nombreCompleto: nombre, email, aulaId: aula.id, tipoPersonalAula: 'profesora' },
    'es'
  )
  sesion.cliente = null
  expect(r.success, `premisa: la invitación de ${nombre}`).toBe(true)
  const id = (r as { data: { invitationId: string } }).data.invitationId
  const { data } = await serviceClient.from('invitaciones').select('token').eq('id', id).single()
  return { id, token: data!.token }
}

const aceptar = (token: string, nombre: string) =>
  acceptInvitationCore({
    token,
    nombreCompleto: nombre,
    password: PASS,
    idiomaPreferido: 'es',
    aceptaTerminos: true,
    aceptaPrivacidad: true,
  })

/** Una persona con una invitación aceptada (su cuenta) y otra pendiente al mismo email. */
async function persona(email: string, nombre: string) {
  const a = await invitar(email, nombre)
  const r = await aceptar(a.token, nombre)
  expect(r.success, `premisa: ${nombre} acepta`).toBe(true)
  const uid = (r as { data: { usuarioId: string } }).data.usuarioId
  usuarios.push(uid)
  const p = await invitar(email, `${nombre} bis`)
  return { email, nombre, uid, aceptada: a, pendiente: p }
}

async function solicitar(uid: string) {
  const { data, error } = await serviceClient.rpc('solicitar_olvido_usuario', {
    p_usuario_id: uid,
    p_centro_id: centro.id,
    p_inmediato: true,
  })
  expect(error, 'premisa: la solicitud').toBeNull()
  return data as string
}
const purgar = (sol: string, uid: string) =>
  purgarUno(serviceClient, {
    solicitud_id: sol,
    sujeto_tipo: 'usuario',
    sujeto_id: uid,
    centro_id: centro.id,
    gracia_hasta: new Date().toISOString(),
  })

const invitacion = async (id: string) =>
  (
    await serviceClient
      .from('invitaciones')
      .select('email, nombre_completo, accepted_at, rejected_at')
      .eq('id', id)
      .single()
  ).data!

async function auditConEmail(ids: string[], email: string) {
  const { data, error } = await serviceClient
    .from('audit_log')
    .select('valores_antes, valores_despues')
    .eq('tabla', 'invitaciones')
    .in('registro_id', ids)
  expect(error).toBeNull()
  return {
    filas: (data ?? []).length,
    conEmail: (data ?? []).filter((f) =>
      JSON.stringify(f).toLowerCase().includes(email.toLowerCase())
    ).length,
  }
}

async function solicitudEnCola(sol: string) {
  const { data: s } = await serviceClient
    .from('olvido_solicitudes')
    .select('purgado_en')
    .eq('id', sol)
    .single()
  const { data: cola } = await serviceClient.rpc('olvido_pendientes')
  return {
    purgada: s?.purgado_en !== null,
    enCola: (cola ?? []).some((x) => x.solicitud_id === sol),
  }
}

/** La cuenta en Auth: el email, si sigue el nombre en algún sitio y si está bloqueada. */
function cuentaAuth(uid: string) {
  const [email, conNombre, conEmail, bloqueada] = comoPostgres(
    `SELECT u.email || '|' || (u.raw_user_meta_data::text <> '{}') || '|' ||
       coalesce((SELECT bool_or(i.identity_data ->> 'email' NOT LIKE 'borrado+%') FROM auth.identities i
                  WHERE i.user_id = u.id), false) || '|' || coalesce(u.banned_until > now() + interval '50 years', false)
       FROM auth.users u WHERE u.id = '${uid}';`
  ).split('|')
  return {
    email,
    conMetadatos: conNombre === 'true',
    identidadConEmail: conEmail === 'true',
    bloqueada: bloqueada === 'true',
  }
}

beforeAll(async () => {
  centro = await createTestCentro('Centro Purga Cuenta')
  const curso = await createTestCurso(centro.id)
  aula = await createTestAula(centro.id, curso.id, 'Aula Purga Cuenta')
  const dir = await createTestUser({ nombre: 'Directora Purga Cuenta' })
  usuarios.push(dir.id)
  await asignarRol(dir.id, centro.id, 'admin')
  cDir = await clientFor(dir)
}, 300_000)

afterAll(async () => {
  sesion.cliente = null
  comoPostgres(`DROP TRIGGER IF EXISTS prueba_rompe_tachado ON public.invitaciones;
    DROP FUNCTION IF EXISTS public.prueba_rompe_tachado();`)
  if (centro) await deleteTestCentro(centro.id).catch(() => {})
  for (const u of usuarios) await deleteTestUser(u).catch(() => {})
}, 300_000)

describe('la purga de una cuenta, en una sola transacción', () => {
  it('tacha y cierra sus invitaciones, anonimiza Auth y su token deja de servir; la pendiente no se puede aceptar', async () => {
    const P = await persona(`purga-${randomUUID()}@nido.test`, 'Profe Purga Uno')
    const ids = [P.aceptada.id, P.pendiente.id]
    // Premisas: la pendiente está viva, el email está en audit_log y en Auth, y la sesión vale.
    expect((await invitacion(P.pendiente.id)).rejected_at).toBeNull()
    expect((await auditConEmail(ids, P.email)).conEmail).toBeGreaterThan(0)
    expect(cuentaAuth(P.uid).email.toLowerCase()).toBe(P.email.toLowerCase())
    const { data: s } = await anonClient().auth.signInWithPassword({
      email: P.email,
      password: PASS,
    })
    const token = s.session!.access_token
    expect((await anonClient().auth.getUser(token)).error).toBeNull()

    const sol = await solicitar(P.uid)
    await purgar(sol, P.uid)

    expect(await solicitudEnCola(sol)).toEqual({ purgada: true, enCola: false })
    const [a, p] = [await invitacion(P.aceptada.id), await invitacion(P.pendiente.id)]
    expect([a.email, a.nombre_completo, p.email, p.nombre_completo]).toEqual([
      BORRADO,
      BORRADO,
      BORRADO,
      BORRADO,
    ])
    expect(a.rejected_at, 'la aceptada no se toca: ya no es un enlace').toBeNull()
    expect(p.rejected_at, 'la pendiente queda cerrada').not.toBeNull()
    expect((await auditConEmail(ids, P.email)).conEmail).toBe(0)
    expect(cuentaAuth(P.uid)).toEqual({
      email: `borrado+${P.uid}@borrado.invalid`,
      conMetadatos: false,
      identidadConEmail: false,
      bloqueada: true,
    })
    expect(
      (await anonClient().auth.getUser(token)).error,
      'el token de antes ya no vale en Auth'
    ).not.toBeNull()
    // Por diseño: cerrada, no porque Auth no admita «[borrado]» como email.
    expect(await aceptar(P.pendiente.token, 'Otra Persona')).toEqual({
      success: false,
      error: 'auth.invitation.errors.invalid',
    })
  })

  it('control negativo: con el tachado roto, nada se marca, la cuenta sigue intacta y la solicitud se queda en la cola; al reintentar, se cumple', async () => {
    const Q = await persona(`purga-${randomUUID()}@nido.test`, 'Profe Purga Dos')
    const ids = [Q.aceptada.id, Q.pendiente.id]
    const sol = await solicitar(Q.uid)
    // El nombre de `usuarios` se compara con el que había ANTES de purgar, no con el que se escribió
    // al aceptar: el alta lo deja como lo puso `handle_new_user` al crear la cuenta provisional.
    const nombreAntes = async () =>
      (await serviceClient.from('usuarios').select('nombre_completo').eq('id', Q.uid).single()).data
        ?.nombre_completo
    const antes = await nombreAntes()
    expect(antes, 'premisa: tiene nombre y no está borrado').toBeTruthy()
    expect(antes).not.toBe(BORRADO)
    comoPostgres(`CREATE FUNCTION public.prueba_rompe_tachado() RETURNS trigger LANGUAGE plpgsql AS $f$
      BEGIN RAISE EXCEPTION 'prueba: el tachado falla'; END $f$;
      CREATE TRIGGER prueba_rompe_tachado BEFORE UPDATE ON public.invitaciones FOR EACH ROW
        WHEN (NEW.email = '[borrado]') EXECUTE FUNCTION public.prueba_rompe_tachado();`)
    let fallo = ''
    try {
      await purgar(sol, Q.uid)
    } catch (e) {
      fallo = String(e)
    } finally {
      comoPostgres(`DROP TRIGGER prueba_rompe_tachado ON public.invitaciones;
        DROP FUNCTION public.prueba_rompe_tachado();`)
    }
    expect(fallo, 'premisa: el tachado falló y la purga lo dice').toMatch(
      /prueba: el tachado falla/
    )
    expect(await solicitudEnCola(sol)).toEqual({ purgada: false, enCola: true })
    expect((await invitacion(Q.pendiente.id)).rejected_at).toBeNull()
    expect(cuentaAuth(Q.uid).email.toLowerCase(), 'Auth, sin tocar: misma transacción').toBe(
      Q.email.toLowerCase()
    )
    expect(await nombreAntes(), 'la base, sin tocar').toBe(antes)

    await purgar(sol, Q.uid)
    expect(await solicitudEnCola(sol)).toEqual({ purgada: true, enCola: false })
    expect((await auditConEmail(ids, Q.email)).conEmail).toBe(0)
    expect((await invitacion(Q.pendiente.id)).rejected_at).not.toBeNull()
  })

  it('por el email exacto: la invitación de un email parecido no se toca, y la de la misma persona en mayúsculas sí', async () => {
    const id = randomUUID().slice(0, 8)
    const P = await persona(`purga_${id}@nido.test`, 'Profe Purga Tres')
    const parecido = await invitar(`purgaa${id}@nido.test`, 'Otra Persona Parecida')
    const mayusculas = await invitar(`PURGA_${id}@NIDO.TEST`, 'Profe Purga Tres Mayus')
    await purgar(await solicitar(P.uid), P.uid)
    const [o, m] = [await invitacion(parecido.id), await invitacion(mayusculas.id)]
    expect([o.email, o.nombre_completo, o.rejected_at], 'la de otra persona, intacta').toEqual([
      `purgaa${id}@nido.test`,
      'Otra Persona Parecida',
      null,
    ])
    expect([m.email, m.nombre_completo], 'la misma persona en mayúsculas, tachada').toEqual([
      BORRADO,
      BORRADO,
    ])
    expect(m.rejected_at).not.toBeNull()
  })
})

describe('Dirección ve la solicitud que quedó sin cumplir', () => {
  it('confirmada, vencida hace más de 2 días y sin purgar: sin_cumplir; vencida ayer, no; purgada, no', async () => {
    const [n1, n2, n3] = [
      await createTestNino(centro.id, 'Niño Sin Cumplir'),
      await createTestNino(centro.id, 'Niño Vence Ayer'),
      await createTestNino(centro.id, 'Niño Purgado'),
    ]
    const sol = async (ninoId: string) => {
      const { data, error } = await serviceClient.rpc('solicitar_olvido_nino', {
        p_nino_id: ninoId,
        p_inmediato: false,
      })
      expect(error, 'premisa: la solicitud del niño').toBeNull()
      return data as string
    }
    const [s1, s2, s3] = [await sol(n1.id), await sol(n2.id), await sol(n3.id)]
    // El paso del tiempo (montado como postgres; ver la cabecera).
    const atras = (id: string, gracia: string) =>
      comoPostgres(`UPDATE public.olvido_solicitudes SET solicitado_en = now() - interval '20 days',
        confirmada_en = now() - interval '20 days', gracia_hasta = now() - interval '${gracia}' WHERE id = '${id}';`)
    atras(s1, '3 days')
    atras(s2, '1 day')
    atras(s3, '3 days')
    const { error: pErr } = await serviceClient.rpc('purgar_sujeto_db', { p_solicitud_id: s3 })
    expect(pErr, 'premisa: la tercera, purgada').toBeNull()

    const { data, error } = await cDir.rpc('peticiones_olvido_centro', { p_centro_id: centro.id })
    expect(error).toBeNull()
    const de = (id: string) => data?.find((p) => p.id === id)?.sin_cumplir
    expect([de(s1), de(s2), de(s3)]).toEqual([true, false, false])

    // Y Dirección lo VE: la pantalla, pintada con su sesión. Cada tarjeta (`Tarjeta`, el componente de dentro de
    // la página) se despliega con su petición; de cada una, si lleva la marca y el texto «sin cumplir».
    sesion.cliente = cDir
    contexto.centroId = centro.id
    let pagina: unknown
    try {
      pagina = await OlvidoPage({ params: Promise.resolve({ locale: 'es' }) } as never)
    } finally {
      sesion.cliente = null
      contexto.centroId = null
    }
    const marcas = new Map<string, { marca: boolean; texto: boolean }>()
    function recorre(n: unknown, id: string | null): void {
      if (Array.isArray(n)) return n.forEach((x) => recorre(x, id))
      if (!n || typeof n !== 'object' || !('props' in n)) return
      const el = n as { type: unknown; props: Record<string, unknown> }
      if (typeof el.type === 'function' && el.type.name === 'Tarjeta') {
        const p = el.props.p as { id: string }
        marcas.set(p.id, { marca: false, texto: false })
        return recorre((el.type as (q: unknown) => unknown)(el.props), p.id)
      }
      if (id) {
        const m = marcas.get(id)!
        if (el.props['data-testid'] === 'olvido-sin-cumplir') m.marca = true
        if (el.props.children === 'sin_cumplir') m.texto = true
      }
      recorre(el.props.children, id)
    }
    recorre(pagina, null)
    expect(
      marcas.has(s1) && marcas.has(s2),
      'premisa: la pantalla pinta las dos tarjetas abiertas'
    ).toBe(true)
    expect(marcas.get(s1), 'la que quedó sin cumplir: marca y texto').toEqual({
      marca: true,
      texto: true,
    })
    expect(marcas.get(s2), 'la que venció ayer: ninguno').toEqual({ marca: false, texto: false })
  })
})

describe('el perfil dice que no pudo leer, en vez de callarse', () => {
  let tutor: TestUser
  let cT: SupabaseClient<Database>
  let ninoId = ''

  function nodos(n: unknown, out: Record<string, unknown>[] = []): Record<string, unknown>[] {
    if (Array.isArray(n)) {
      for (const x of n) nodos(x, out)
      return out
    }
    if (n && typeof n === 'object' && 'props' in n) {
      const p = (n as { props: Record<string, unknown> }).props
      out.push(p)
      nodos(p.children, out)
    }
    return out
  }
  async function perfil(falla: string | null) {
    const f: SesionConFallos = { actual: cT, fallaTabla: null, fallaRpc: falla, fallidas: 0 }
    sesion.cliente = clienteConFallos(f)
    const el = await BorradoDatos({ locale: 'es', usuarioId: tutor.id })
    sesion.cliente = null
    const ps = el === null ? [] : nodos(el)
    return {
      fallidas: f.fallidas,
      seccion: el !== null,
      opciones: ps.filter((p) => p.cta === 'pedir').length,
      peticiones: ps.filter((p) => p.cta === 'retirar').length,
      avisoOpciones: ps.some((p) => p.children === 'error_lectura_opciones'),
      avisoPeticiones: ps.some((p) => p.children === 'error_lectura'),
    }
  }

  beforeAll(async () => {
    tutor = await createTestUser({ nombre: 'Tutora Perfil Olvido' })
    usuarios.push(tutor.id)
    await asignarRol(tutor.id, centro.id, 'tutor_legal')
    ninoId = (await createTestNino(centro.id, 'Niño Perfil Olvido')).id
    await crearVinculo(ninoId, tutor.id, 'tutor_legal_principal')
    cT = await clientFor(tutor)
  }, 300_000)

  it('control: con las dos lecturas bien, sus dos opciones y ningún aviso', async () => {
    expect(await perfil(null)).toEqual({
      fallidas: 0,
      seccion: true,
      opciones: 2,
      peticiones: 0,
      avisoOpciones: false,
      avisoPeticiones: false,
    })
  })

  it('sin peticiones y con las opciones caídas: la sección sigue y dice que no pudo leerlas', async () => {
    expect(await perfil('opciones_olvido')).toEqual({
      fallidas: 1,
      seccion: true,
      opciones: 0,
      peticiones: 0,
      avisoOpciones: true,
      avisoPeticiones: false,
    })
  })

  it('con una petición: si caen las opciones, lo dice; si caen las peticiones, también', async () => {
    const pe = await cT.rpc('pedir_olvido_nino', { p_nino_id: ninoId, p_inmediato: false })
    expect(pe.error, 'premisa: la tutora pide el olvido de su hijo').toBeNull()
    expect(await perfil('opciones_olvido')).toEqual({
      fallidas: 1,
      seccion: true,
      opciones: 0,
      peticiones: 1,
      avisoOpciones: true,
      avisoPeticiones: false,
    })
    expect(await perfil('mis_peticiones_olvido')).toEqual({
      fallidas: 1,
      seccion: true,
      opciones: 1,
      peticiones: 0,
      avisoOpciones: false,
      avisoPeticiones: true,
    })
  })
})
