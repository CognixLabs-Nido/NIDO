import { randomUUID } from 'node:crypto'

import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { Database } from '@/types/db'

import { comoPostgres } from './documentos-centro-fixture'
import {
  anonClient,
  asignarProfeAula,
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
  matricular,
  serviceClient,
  type TestAula,
  type TestCentro,
  type TestUser,
} from './setup'

/**
 * La correspondencia Dirección↔familia es del centro (20270225120000; decisiones de Jose del 2026-12-02 y del
 * 2026-12-03, en docs/specs/fallos-leidos-c/decisiones/).
 *
 *  - La persona dada de baja de la Dirección sale de sus hilos: ni lee, ni escribe, ni reabre, ni anula, ni recibe el
 *    aviso. Medido antes (m21): leía, escribía y reabría sola.
 *  - El hilo es del centro: la directora nueva lo ve, escribe en él, y abrir con esa familia da el mismo hilo (uno por
 *    familia y centro). El aviso de un mensaje de la familia va a toda la Dirección viva.
 *  - La familia sin un niño vivo en el centro pierde el hilo en pantalla, y su /export/me se lo sigue entregando.
 *  - Lo que lee una persona purgada con un token emitido ANTES de la purga: medido (m23) con la purga de entonces,
 *    leía su hilo con Dirección y sus mensajes, y sus PROPIAS filas dadas de baja. Las cuatro filas suyas no son un
 *    defecto (decisión del 2026-12-03, «nada ajeno»): el censo las enumera y nada más.
 *
 * Todo por las vías reales: abrir (`abrirConversacionAdminFamiliaCore`), escribir (`enviarMensajeCore`), la baja de
 * Dirección (`baja_de_direccion`, con la sesión de la admin), archivar al niño (`archivar_nino`), invitar y aceptar
 * (`invitarProfe`, `acceptInvitationCore`) y purgar (`purgarUno`). Fixtures ficticios.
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
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => sesion.cliente ?? anonClient(),
}))

const { abrirConversacionAdminFamiliaCore } =
  await import('@/features/messaging/actions/abrir-conversacion-admin-familia')
const { enviarMensajeCore } = await import('@/features/messaging/actions/enviar-mensaje')
const { getAdminFamiliaDetalle } =
  await import('@/features/messaging/queries/get-admin-familia-detalle')
const { getAdminFamiliaList } = await import('@/features/messaging/queries/get-admin-familia-list')
const { getTutoresParaAdminDireccionCore } =
  await import('@/features/messaging/queries/get-tutores-para-admin-direccion')
const { countNoLeidos } = await import('@/features/messaging/queries/count-no-leidos')
const { destinatariosDeAdminFamilia } = await import('@/features/push/lib/audiencia')
const { recolectarUsuario } = await import('@/features/export/lib/recolectar')
const { invitarProfe } = await import('@/features/auth/actions/invitar-profe')
const { acceptInvitationCore } = await import('@/features/auth/actions/accept-invitation')
const { purgarUno } = await import('@/features/olvido/actions/purgar-vencidos')

type Cliente = SupabaseClient<Database>

let centro: TestCentro
let aula: TestAula
let A: TestUser // la admin del centro
let D: TestUser // la directora que se da de baja
let D2: TestUser // la directora nueva
let T: TestUser // la familia del hilo
let F: TestUser // la familia que se queda sin niño vivo
let cA: Cliente
let cD: Cliente
let cT: Cliente
let ninoF = ''
let hilo = '' // el de T, que abre D
const usuarios: string[] = []

const conCliente = async <R>(c: Cliente, f: () => Promise<R>): Promise<R> => {
  sesion.cliente = c
  try {
    return await f()
  } finally {
    sesion.cliente = null
  }
}
const escribe = (c: Cliente, uid: string, conversacion: string, contenido: string) =>
  enviarMensajeCore(c, uid, { kind: 'admin_familia', conversacion_id: conversacion, contenido })
const hilosQueVe = async (c: Cliente) =>
  (await c.from('conversaciones').select('id').eq('tipo_conversacion', 'admin_familia')).data?.map(
    (x) => x.id
  ) ?? []
const mensajesQueVe = async (c: Cliente, conversacion: string) =>
  (await c.from('mensajes').select('contenido').eq('conversacion_id', conversacion)).data?.map(
    (x) => x.contenido
  ) ?? []
const esDireccion = async (c: Cliente) =>
  (await c.rpc('es_admin', { p_centro_id: centro.id })).data === true

beforeAll(async () => {
  centro = await createTestCentro('Centro Correspondencia')
  const curso = await createTestCurso(centro.id)
  aula = await createTestAula(centro.id, curso.id, 'Aula Correspondencia')
  ;[A, D, D2, T, F] = await Promise.all([
    createTestUser({ nombre: 'Admin Correspondencia' }),
    createTestUser({ nombre: 'Directora Que Se Va' }),
    createTestUser({ nombre: 'Directora Nueva' }),
    createTestUser({ nombre: 'Tutora Del Hilo' }),
    createTestUser({ nombre: 'Tutora Sin Nino Vivo' }),
  ])
  usuarios.push(A.id, D.id, D2.id, T.id, F.id)
  await asignarRol(A.id, centro.id, 'admin')
  await asignarRol(D.id, centro.id, 'directora')
  for (const [u, nombre] of [
    [T, 'Nino Del Hilo'],
    [F, 'Nino Que Se Va'],
  ] as const) {
    await asignarRol(u.id, centro.id, 'tutor_legal')
    const n = await createTestNino(centro.id, nombre)
    await crearVinculo(n.id, u.id, 'tutor_legal_principal', { puede_recibir_mensajes: true })
    if (u === F) ninoF = n.id
  }
  ;[cA, cD, cT] = await Promise.all([clientFor(A), clientFor(D), clientFor(T)])
}, 300_000)

afterAll(async () => {
  sesion.cliente = null
  const { data: convs } = await serviceClient
    .from('conversaciones')
    .select('id')
    .eq('centro_id', centro.id)
  const ids = (convs ?? []).map((c) => c.id)
  if (ids.length) {
    await serviceClient.from('lectura_conversacion').delete().in('conversacion_id', ids)
    await serviceClient.from('mensajes').delete().in('conversacion_id', ids)
    await serviceClient.from('conversaciones').delete().in('id', ids)
  }
  await serviceClient.from('invitaciones').delete().eq('centro_id', centro.id)
  await serviceClient.from('profes_aulas').delete().eq('aula_id', aula.id)
  await serviceClient.from('vinculos_familiares').delete().in('usuario_id', usuarios)
  await serviceClient.from('roles_usuario').delete().in('usuario_id', usuarios)
  for (const u of usuarios) await deleteTestUser(u).catch(() => {})
  await deleteTestCentro(centro.id).catch(() => {})
}, 300_000)

describe('la persona dada de baja de la Dirección sale de sus hilos', () => {
  it('premisa: D abre el hilo con T, escribe y T contesta; los dos lo ven', async () => {
    expect(await esDireccion(cD), 'premisa: D es Dirección viva').toBe(true)
    const r = await abrirConversacionAdminFamiliaCore(cD, D.id, T.id, centro.id)
    if (!r.success) throw new Error(`abrir: ${r.error}`)
    hilo = r.data.conversacion_id
    expect((await escribe(cD, D.id, hilo, 'Hola, familia')).success).toBe(true)
    expect((await escribe(cT, T.id, hilo, 'Hola, Dirección')).success).toBe(true)
    expect(await hilosQueVe(cD)).toEqual([hilo])
    expect(await hilosQueVe(cT)).toEqual([hilo])
    expect((await mensajesQueVe(cD, hilo)).sort()).toEqual(['Hola, Dirección', 'Hola, familia'])
  })

  it('tras la baja: ni lee, ni escribe, ni reabre, ni anula su último mensaje, ni recibe el aviso', async () => {
    // Su último mensaje, dentro de los 5 minutos en los que el autor puede anularlo.
    const ultimo = await escribe(cD, D.id, hilo, 'Un último mensaje')
    if (!ultimo.success) throw new Error('premisa: D escribe antes de la baja')
    const { error: bajaErr } = await cA.rpc('baja_de_direccion', {
      p_centro_id: centro.id,
      p_usuario_id: D.id,
    })
    expect(bajaErr, 'premisa: la admin da de baja a D').toBeNull()
    expect(await esDireccion(cD), 'premisa: D ya no es Dirección').toBe(false)

    expect(await hilosQueVe(cD)).toEqual([])
    expect(await mensajesQueVe(cD, hilo)).toEqual([])
    expect(await escribe(cD, D.id, hilo, 'Sigo aquí')).toEqual({
      success: false,
      error: 'messages.errors.no_autorizado',
    })
    const directo = await cD
      .from('mensajes')
      .insert({ conversacion_id: hilo, autor_id: D.id, contenido: 'Por la puerta de atrás' })
    expect(directo.error?.code).toBe('42501')
    const reabre = await cD
      .from('conversaciones')
      .update({ expires_at: new Date(Date.now() + 30 * 864e5).toISOString() })
      .eq('id', hilo)
      .select('id')
    expect(reabre.error).toBeNull()
    expect(reabre.data).toEqual([])
    expect(await abrirConversacionAdminFamiliaCore(cD, D.id, T.id, centro.id)).toEqual({
      success: false,
      error: 'messages.errors.solo_admin',
    })
    const anula = await cD
      .from('mensajes')
      .update({ erroneo: true, contenido: '[anulado] Un último mensaje' })
      .eq('id', ultimo.data.mensaje_id)
      .select('id')
    expect(anula.error).toBeNull()
    expect(anula.data).toEqual([])
    // Nada de lo anterior escribió: el hilo tiene los tres mensajes, y el último sin anular.
    const { data: enBase } = await serviceClient
      .from('mensajes')
      .select('contenido, erroneo')
      .eq('conversacion_id', hilo)
    expect(enBase?.map((m) => `${m.contenido}|${m.erroneo}`).sort()).toEqual(
      ['Hola, Dirección|false', 'Hola, familia|false', 'Un último mensaje|false'].sort()
    )
    // El aviso de un mensaje de la familia: la Dirección viva, sin D.
    expect(
      (await destinatariosDeAdminFamilia({ centro_id: centro.id, tutor_id: T.id }, T.id)).sort()
    ).toEqual([A.id])
  })
})

describe('el hilo es del centro: la directora nueva lo ve', () => {
  let cD2: Cliente

  beforeAll(async () => {
    await asignarRol(D2.id, centro.id, 'directora')
    cD2 = await clientFor(D2)
  }, 60_000)

  it('D2 ve el hilo que abrió D, con sus mensajes, y se ve como Dirección', async () => {
    expect(await esDireccion(cD2), 'premisa: D2 es Dirección viva').toBe(true)
    const { data: fila } = await serviceClient
      .from('conversaciones')
      .select('admin_id')
      .eq('id', hilo)
      .single()
    expect(fila?.admin_id, 'premisa: el hilo lo abrió D').toBe(D.id)
    expect(await hilosQueVe(cD2)).toEqual([hilo])
    const detalle = await conCliente(cD2, () => getAdminFamiliaDetalle(hilo, centro.id))
    expect(detalle?.rolEnHilo).toBe('admin')
    expect(detalle?.mensajes.map((m) => `${m.contenido}|${m.autor_rol_label}`).sort()).toEqual(
      ['Hola, Dirección|tutor', 'Hola, familia|admin', 'Un último mensaje|admin'].sort()
    )
    // La pestaña Dirección y el contador: el hilo del centro con T; sin leer, los tres mensajes que no son suyos
    // (los dos de D y el de la familia: el hilo es del centro, y lo de la anterior también es nuevo para ella).
    const tutores = await getTutoresParaAdminDireccionCore(cD2, D2.id, centro.id)
    expect(tutores.find((t) => t.usuario_id === T.id)?.conversacion_id).toBe(hilo)
    expect((await conCliente(cD2, () => countNoLeidos(centro.id))).conversaciones).toBe(3)
  })

  it('D2 escribe en el mismo hilo y, al abrir con T, se reabre ese: uno por familia y centro', async () => {
    expect((await escribe(cD2, D2.id, hilo, 'Soy la directora nueva')).success).toBe(true)
    const r = await abrirConversacionAdminFamiliaCore(cD2, D2.id, T.id, centro.id)
    expect(r).toEqual({ success: true, data: { conversacion_id: hilo } })
    expect(await hilosQueVe(cT)).toEqual([hilo])
    expect(await mensajesQueVe(cT, hilo)).toContain('Soy la directora nueva')
    // El aviso: lo que escribe la familia, a la Dirección viva (A y D2); lo que escribe D2, a la familia.
    expect(
      (await destinatariosDeAdminFamilia({ centro_id: centro.id, tutor_id: T.id }, T.id)).sort()
    ).toEqual([A.id, D2.id].sort())
    expect(
      await destinatariosDeAdminFamilia({ centro_id: centro.id, tutor_id: T.id }, D2.id)
    ).toEqual([T.id])
  })

  it('el hilo no cambia de familia: D2 reabre, pero no se lo lleva a otra familia', async () => {
    const reabre = await cD2
      .from('conversaciones')
      .update({ expires_at: new Date(Date.now() + 5 * 864e5).toISOString() })
      .eq('id', hilo)
      .select('id')
    expect(reabre.data, 'premisa: D2 puede escribir la fila').toEqual([{ id: hilo }])
    const mueve = await cD2.from('conversaciones').update({ tutor_id: F.id }).eq('id', hilo)
    expect(mueve.error?.code).toBe('23514')
    expect(mueve.error?.hint).toBe('hilo_inmutable')
    const { data: fila } = await serviceClient
      .from('conversaciones')
      .select('tutor_id, admin_id')
      .eq('id', hilo)
      .single()
    expect(fila).toEqual({ tutor_id: T.id, admin_id: D.id })
  })
})

describe('la familia sin un niño vivo en el centro', () => {
  let cF: Cliente
  let hiloF = ''

  it('pierde el hilo en pantalla y su /export/me se lo sigue entregando', async () => {
    cF = await clientFor(F)
    const r = await abrirConversacionAdminFamiliaCore(cA, A.id, F.id, centro.id)
    if (!r.success) throw new Error(`abrir: ${r.error}`)
    hiloF = r.data.conversacion_id
    expect((await escribe(cF, F.id, hiloF, 'MarcaF-a-direccion')).success).toBe(true)
    expect(await hilosQueVe(cF), 'premisa: con su hijo vivo, F ve su hilo').toEqual([hiloF])

    const { error: archErr } = await cA.rpc('archivar_nino', {
      p_nino_id: ninoF,
      p_motivo: 'se va del centro',
    })
    expect(archErr, 'premisa: la Dirección da de baja al niño').toBeNull()
    const { data: esTutora } = await serviceClient.rpc('es_tutor_en_centro', {
      p_tutor_id: F.id,
      p_centro_id: centro.id,
    })
    expect(esTutora, 'premisa: F ya no es tutora en el centro').toBe(false)

    expect(await hilosQueVe(cF)).toEqual([])
    expect(await mensajesQueVe(cF, hiloF)).toEqual([])
    expect(await conCliente(cF, () => getAdminFamiliaList('tutor_legal', centro.id))).toEqual([])
    expect((await escribe(cF, F.id, hiloF, 'Sigo aquí')).success).toBe(false)
    // Lo que escribe Dirección ya no le avisa; la Dirección sigue viendo el hilo.
    expect(
      await destinatariosDeAdminFamilia({ centro_id: centro.id, tutor_id: F.id }, A.id)
    ).toEqual([])
    expect(await hilosQueVe(cA)).toContain(hiloF)

    // Su export (art. 15): el hilo, con su mensaje.
    const rec = await recolectarUsuario(cF, serviceClient, F.id, { centroId: null })
    expect(rec, 'premisa: F alcanza su propio export').not.toBeNull()
    expect(JSON.stringify(rec!.data.conversaciones)).toContain('MarcaF-a-direccion')
  })
})

describe('lo que lee una persona purgada con un token emitido antes de la purga', () => {
  const PASS = 'Correspondencia-2026!'
  let P: TestUser
  let Q: TestUser
  let cP: Cliente
  let cQ: Cliente
  let hiloP = ''

  /** Cuántas filas ve cada sesión de cada tabla o vista de public que `authenticated` puede leer. */
  async function cuenta(c: Cliente, tabla: string, columna: string): Promise<string> {
    // Sin tipos: la tabla llega como texto del catálogo.
    const { count, error } = await (c as unknown as SupabaseClient)
      .from(tabla)
      .select(columna, { count: 'exact', head: true })
    return error ? `E:${error.code ?? error.message}` : String(count)
  }

  beforeAll(async () => {
    // P entra por una invitación real de profe (cuenta con metadatos, como en producción), y además es tutor legal
    // de un niño del centro: el montaje de m23.
    const email = `corresp-${randomUUID()}@nido.test`
    sesion.cliente = cA
    const inv = await invitarProfe(
      {
        nombreCompleto: 'Profe Y Tutora Purgada',
        email,
        aulaId: aula.id,
        tipoPersonalAula: 'profesora',
      },
      'es'
    )
    sesion.cliente = null
    if (!inv.success) throw new Error(`invitar: ${inv.error}`)
    const { data: tok } = await serviceClient
      .from('invitaciones')
      .select('token')
      .eq('id', inv.data.invitationId)
      .single()
    const acc = await acceptInvitationCore({
      token: tok!.token,
      nombreCompleto: 'Profe Y Tutora Purgada',
      password: PASS,
      idiomaPreferido: 'es',
      aceptaTerminos: true,
      aceptaPrivacidad: true,
    })
    if (!acc.success) throw new Error(`aceptar: ${acc.error}`)
    P = { id: (acc as { data: { usuarioId: string } }).data.usuarioId, email, password: PASS }
    usuarios.push(P.id)
    await asignarRol(P.id, centro.id, 'tutor_legal')
    const n = await createTestNino(centro.id, 'Nino De La Purgada')
    await crearVinculo(n.id, P.id, 'tutor_legal_principal', { puede_recibir_mensajes: true })
    // Sin nada, tampoco el acuse (la cuenta de test lo trae por defecto desde 20270226120000): con él, Q leería sus 2
    // consentimientos y el censo vería una diferencia que no es de P.
    Q = await createTestUser({ nombre: 'Cuenta Sin Nada', acuse: false })
    usuarios.push(Q.id)
    ;[cP, cQ] = await Promise.all([clientFor(P), clientFor(Q)])
    const r = await abrirConversacionAdminFamiliaCore(cA, A.id, P.id, centro.id)
    if (!r.success) throw new Error(`abrir: ${r.error}`)
    hiloP = r.data.conversacion_id
    expect((await escribe(cA, A.id, hiloP, 'Para la purgada')).success).toBe(true)
    expect((await escribe(cP, P.id, hiloP, 'De la purgada')).success).toBe(true)
  }, 300_000)

  it('tras la purga, su token no lee su hilo con Dirección; de lo suyo, solo sus 4 filas dadas de baja', async () => {
    expect(await hilosQueVe(cP), 'premisa: antes de la purga, P ve su hilo').toEqual([hiloP])
    expect((await mensajesQueVe(cP, hiloP)).length, 'premisa: y sus 2 mensajes').toBe(2)

    // La purga, con el token de P ya emitido (cP no vuelve a entrar).
    const { data: sol, error: solErr } = await serviceClient.rpc('solicitar_olvido_usuario', {
      p_usuario_id: P.id,
      p_centro_id: centro.id,
      p_inmediato: true,
    })
    expect(solErr, 'premisa: la solicitud').toBeNull()
    await purgarUno(serviceClient, {
      solicitud_id: sol as string,
      sujeto_tipo: 'usuario',
      sujeto_id: P.id,
      centro_id: centro.id,
      gracia_hasta: new Date().toISOString(),
    })
    const { data: s } = await serviceClient
      .from('olvido_solicitudes')
      .select('purgado_en')
      .eq('id', sol as string)
      .single()
    expect(s?.purgado_en, 'premisa: P está purgada').not.toBeNull()
    const { data: yo, error: yoErr } = await cP
      .from('usuarios')
      .select('nombre_completo')
      .eq('id', P.id)
    expect(yoErr, 'premisa: el token de P sigue valiendo frente a la API').toBeNull()
    expect(yo).toEqual([{ nombre_completo: '[borrado]' }])

    expect(await hilosQueVe(cP)).toEqual([])
    expect(await mensajesQueVe(cP, hiloP)).toEqual([])

    // El censo: cada tabla y vista de public que authenticated puede leer, con el token de P y con el de Q (una cuenta
    // sin nada). Lo que P ve de más son sus propias filas dadas de baja: nada ajeno (decisión del 2026-12-03).
    const legibles = comoPostgres(
      `SELECT table_name || '|' || min(column_name::text) FROM information_schema.column_privileges
        WHERE grantee = 'authenticated' AND privilege_type = 'SELECT' AND table_schema = 'public'
        GROUP BY table_name ORDER BY 1;`
    )
      .split('\n')
      .filter(Boolean)
      .map((l) => l.split('|') as [string, string])
    // Premisa: el censo pasa por las tablas de lo que se mide (el hilo, sus mensajes, el niño y las filas propias que
    // la purga deja dadas de baja). Un umbral sobre el total saldría del mismo catálogo que se recorre.
    expect(
      legibles.map(([t]) => t),
      'premisa: el censo recorre las tablas de lo que se mide'
    ).toEqual(
      expect.arrayContaining([
        'conversaciones',
        'mensajes',
        'ninos',
        'profes_aulas',
        'roles_usuario',
        'vinculos_familiares',
      ])
    )
    const distintas: Record<string, [string, string]> = {}
    for (const [tabla, columna] of legibles) {
      let [p, q] = await Promise.all([cuenta(cP, tabla, columna), cuenta(cQ, tabla, columna)])
      // Otro test del shard puede escribir entre las dos lecturas: una diferencia se vuelve a medir.
      for (let i = 0; i < 2 && p !== q; i++)
        [p, q] = await Promise.all([cuenta(cP, tabla, columna), cuenta(cQ, tabla, columna)])
      if (p !== q) distintas[tabla] = [p, q]
    }
    expect(distintas).toEqual({
      profes_aulas: ['1', '0'],
      roles_usuario: ['2', '0'],
      vinculos_familiares: ['1', '0'],
    })
  })
})

describe('quien ve el hilo pero ya no puede escribir en él, tampoco anula su último mensaje', () => {
  // La cláusula `puede_postear_en_conversacion` de `mensajes_update_autor` (20270225120000). A la exdirectora ya la
  // para la lectura (no ve la fila); aquí decide sola: Dirección lee un hilo profe–familia (es_admin) y no escribe en
  // él (least-privilege). Y, directora y profe del aula, escribe como profe y deja de serlo. (Mutación M4 del #570:
  // sin este caso, quitar la cláusula no ponía nada en rojo.)
  let Y: TestUser
  let cY: Cliente
  let hiloPF = ''
  let asignacion = ''

  beforeAll(async () => {
    Y = await createTestUser({ nombre: 'Directora Y Profe' })
    usuarios.push(Y.id)
    await asignarRol(Y.id, centro.id, 'directora')
    await asignarRol(Y.id, centro.id, 'profe')
    asignacion = await asignarProfeAula(Y.id, aula.id)
    const { data: ac } = await serviceClient
      .from('aulas_curso')
      .select('curso_academico_id')
      .eq('aula_id', aula.id)
      .limit(1)
      .single()
    const n = await createTestNino(centro.id, 'Nino Del Aula De Y')
    await matricular(n.id, aula.id, ac!.curso_academico_id)
    const { data: conv, error } = await serviceClient
      .from('conversaciones')
      .insert({ nino_id: n.id, centro_id: centro.id })
      .select('id')
      .single()
    if (error || !conv) throw new Error(`hilo profe–familia: ${error?.message}`)
    hiloPF = conv.id
    cY = await clientFor(Y)
  }, 120_000)

  it('mientras es profe anula el suyo; después lo sigue viendo, y no anula el otro', async () => {
    const escribeY = async (contenido: string) => {
      const { data, error } = await cY
        .from('mensajes')
        .insert({ conversacion_id: hiloPF, autor_id: Y.id, contenido })
        .select('id')
        .single()
      if (error || !data) throw new Error(`premisa: Y escribe como profe: ${error?.message}`)
      return data.id
    }
    const anula = (id: string) =>
      cY
        .from('mensajes')
        .update({ erroneo: true, contenido: '[anulado]' })
        .eq('id', id)
        .select('id')

    // Control: siendo profe del aula, Y anula su mensaje (el camino existe y esta sesión lo recorre).
    const primero = await escribeY('Primero, como profe')
    const control = await anula(primero)
    expect(control.error).toBeNull()
    expect(control.data, 'control: como profe, anula el suyo').toEqual([{ id: primero }])
    const segundo = await escribeY('Segundo, como profe')

    // Y deja de ser profe del aula; sigue siendo directora.
    const { error: finErr } = await serviceClient
      .from('profes_aulas')
      .update({ fecha_fin: new Date().toISOString().slice(0, 10) })
      .eq('id', asignacion)
    expect(finErr, 'premisa: se cierra la asignación').toBeNull()
    expect(await mensajesQueVe(cY, hiloPF), 'premisa: como Dirección lo sigue viendo').toContain(
      'Segundo, como profe'
    )
    const { data: puede } = await cY.rpc('puede_postear_en_conversacion', {
      p_conversacion_id: hiloPF,
    })
    expect(puede, 'premisa: ya no puede escribir en el hilo').toBe(false)

    const tarde = await anula(segundo)
    expect(tarde.error).toBeNull()
    expect(tarde.data).toEqual([])
    const { data: enBase } = await serviceClient
      .from('mensajes')
      .select('erroneo')
      .eq('id', segundo)
      .single()
    expect(enBase?.erroneo).toBe(false)
  })
})
