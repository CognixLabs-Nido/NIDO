import { randomUUID } from 'node:crypto'

import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { Database } from '@/types/db'

import { comoPostgres } from './documentos-centro-fixture'
import {
  anonClient,
  asignarRol,
  darAcuseDeLaCuenta,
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
 * El nombre de la cuenta invitada (20270224120000; decisión de Jose del 2026-12-02). Una cuenta que nace de una
 * invitación sin cuenta previa la crea `inviteUserByEmail` sin nombre, y `handle_new_user` le pone en `usuarios` lo de
 * delante de la arroba del email. Hasta este PR, aceptar guardaba el nombre tecleado solo en los metadatos de Auth.
 *
 * - La profe nueva invitada sin cuenta acaba con SU nombre en `usuarios` (el arreglo de la app).
 * - La corrección de las que ya están (`privado.corregir_nombre_cuenta_invitada`): la cuenta con el trozo del email y
 *   el nombre en los metadatos se corrige; la que tiene su nombre bien no se toca (control positivo); la que no tiene
 *   nombre en los metadatos tampoco (control negativo: no se inventa ninguno).
 * - Con la cuenta mal, la tutora no puede firmar con su nombre real; corregida, sí.
 *
 * Premisas por las vías reales: `invitarProfe` con la sesión de la directora y `acceptInvitationCore`. La cuenta «mal»
 * sale de la misma vía con el completado de antes de este PR (el `updateUserById` que solo tocaba los metadatos). Como
 * postgres, en la BD efímera, solo la llamada a la función, que es como la llama la migración. Fixtures ficticios.
 */
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ getAll: () => [], set: () => {}, get: () => undefined }),
}))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('@/shared/lib/correo/enviar-correo', () => ({
  enviarCorreo: async () => ({ enviado: true }),
}))
vi.mock('@/features/autorizaciones/lib/request-context', () => ({
  getRequestContext: async () => ({ ip: '127.0.0.1', userAgent: 'vitest' }),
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

const { invitarProfe } = await import('@/features/auth/actions/invitar-profe')
const { acceptInvitationCore } = await import('@/features/auth/actions/accept-invitation')
const { firmarAutorizacion } = await import('@/features/autorizaciones/actions/firmar-autorizacion')

const PASS = 'Nombre-Invitada-2026!'
const TRAZO = 'data:image/png;base64,iVBORw0KGgo='
let centro: TestCentro
let aula: TestAula
let cursoId: string
let dir: TestUser
let cDir: SupabaseClient<Database>
const usuarios: string[] = []

/** La fecha de hoy (o dentro de `dias`) en `YYYY-MM-DD`. */
const hoy = (dias = 0) => new Date(Date.now() + dias * 86_400_000).toISOString().slice(0, 10)
const parteDelEmail = (email: string) => email.split('@')[0]

async function nombreEnUsuarios(id: string) {
  const { data, error } = await serviceClient
    .from('usuarios')
    .select('nombre_completo')
    .eq('id', id)
    .single()
  expect(error, 'premisa: se lee usuarios').toBeNull()
  return data!.nombre_completo
}

/** Invita a una profe sin cuenta con la sesión de la directora: crea la cuenta provisional. */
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
  const { data: cuenta } = await serviceClient.rpc('buscar_auth_user_por_email', { p_email: email })
  const uid = (cuenta as { id: string }[] | null)?.[0]?.id
  expect(uid, 'premisa: la invitación creó la cuenta provisional').toBeTruthy()
  usuarios.push(uid!)
  return { token: data!.token, uid: uid! }
}

beforeAll(async () => {
  centro = await createTestCentro('Centro Nombre Invitada')
  const curso = await createTestCurso(centro.id)
  cursoId = curso.id
  aula = await createTestAula(centro.id, curso.id, 'Aula Nombre Invitada')
  dir = await createTestUser({ nombre: 'Directora Nombre Invitada' })
  usuarios.push(dir.id)
  await asignarRol(dir.id, centro.id, 'admin')
  cDir = await clientFor(dir)
}, 300_000)

afterAll(async () => {
  sesion.cliente = null
  if (centro) await deleteTestCentro(centro.id).catch(() => {})
  for (const u of usuarios) await deleteTestUser(u).catch(() => {})
}, 300_000)

describe('la profe nueva invitada sin cuenta acaba con su nombre', () => {
  it('la cuenta provisional nace con el trozo del email; al aceptar, usuarios lleva el nombre tecleado', async () => {
    const email = `rls-nombre-${randomUUID()}@nido.test`
    const { token, uid } = await invitar(email, 'Profe Nombre Invitada')
    expect(await nombreEnUsuarios(uid), 'premisa: el stub nace sin nombre').toBe(
      parteDelEmail(email)
    )

    const r = await acceptInvitationCore({
      token,
      nombreCompleto: 'Profe Nombre Tecleado',
      password: PASS,
      idiomaPreferido: 'va',
      aceptaTerminos: true,
      aceptaPrivacidad: true,
    })
    expect(r.success, JSON.stringify(r)).toBe(true)
    expect((r as { data: { usuarioId: string } }).data.usuarioId).toBe(uid)
    expect(await nombreEnUsuarios(uid)).toBe('Profe Nombre Tecleado')
    const { data: u } = await serviceClient
      .from('usuarios')
      .select('idioma_preferido')
      .eq('id', uid)
      .single()
    expect(u?.idioma_preferido).toBe('va')
  })
})

describe('las cuentas que ya están: se corrige solo la que tiene el nombre en los metadatos', () => {
  let mal: TestUser
  let bien: TestUser
  let sinMetadatosId: string
  let sinMetadatosEmail: string
  let ninoId: string
  let autorizacionId: string
  const NOMBRE_REAL = 'Tutora Nombre Real'

  beforeAll(async () => {
    // «mal»: la vía de antes de este PR. La invitación crea el stub; el completado solo tocaba los metadatos de Auth.
    const emailMal = `rls-nombre-mal-${randomUUID()}@nido.test`
    const { uid } = await invitar(emailMal, NOMBRE_REAL)
    const { error } = await serviceClient.auth.admin.updateUserById(uid, {
      password: PASS,
      email_confirm: true,
      user_metadata: { nombre_completo: NOMBRE_REAL, idioma_preferido: 'es' },
    })
    expect(error, 'premisa: completar como antes').toBeNull()
    // Aceptar también registraba el acuse de la cuenta; sin él, desde `20270226120000` la base no le da el rol.
    await darAcuseDeLaCuenta(uid)
    mal = { id: uid, email: emailMal, password: PASS }

    // «bien»: una cuenta con su nombre en usuarios.
    bien = await createTestUser({ nombre: 'Persona Nombre Bien' })
    usuarios.push(bien.id)

    // «sin metadatos»: el stub de una invitación que nunca se aceptó.
    sinMetadatosEmail = `rls-nombre-sin-${randomUUID()}@nido.test`
    sinMetadatosId = (await invitar(sinMetadatosEmail, 'Profe Que No Acepta')).uid

    // Para la firma: «mal» es tutora legal de un niño del centro, con permiso de firmar, y hay una medicación suya
    // publicada.
    await asignarRol(mal.id, centro.id, 'tutor_legal')
    const nino = await createTestNino(centro.id)
    ninoId = nino.id
    await matricular(nino.id, aula.id, cursoId)
    await crearVinculo(nino.id, mal.id, 'tutor_legal_principal', {
      puede_firmar_autorizaciones: true,
    })
    const { data: pl, error: e1 } = await serviceClient
      .from('autorizaciones')
      .insert({
        centro_id: centro.id,
        tipo: 'medicacion',
        es_plantilla: true,
        titulo: 'Medicación',
        texto: 'Autorizo a administrar la medicación indicada.',
        texto_version: 'v1',
        texto_definitivo: true,
        estado: 'publicada',
        creado_por: dir.id,
      })
      .select('id')
      .single()
    expect(e1?.message ?? null).toBeNull()
    const { data: med, error: e2 } = await serviceClient
      .from('autorizaciones')
      .insert({
        centro_id: centro.id,
        tipo: 'medicacion',
        nino_id: nino.id,
        plantilla_id: pl!.id,
        ambito: 'nino',
        titulo: 'Medicación',
        texto: 'Autorizo a administrar la medicación indicada.',
        texto_version: 'v1',
        texto_definitivo: true,
        estado: 'publicada',
        creado_por: dir.id,
      })
      .select('id')
      .single()
    expect(e2?.message ?? null).toBeNull()
    autorizacionId = med!.id
  }, 300_000)

  const firmarComo = async (u: TestUser, nombre: string) => {
    sesion.cliente = await clientFor(u)
    try {
      return await firmarAutorizacion({
        autorizacion_id: autorizacionId,
        nino_id: ninoId,
        nombre_tecleado: nombre,
        firma_imagen: TRAZO,
        medicacion: {
          medicamento: 'Paracetamol',
          dosis: '2,5 ml',
          pauta: 'Cada 8 horas si hay fiebre',
          fecha_inicio: hoy(),
          fecha_fin: hoy(30),
        },
      })
    } finally {
      sesion.cliente = null
    }
  }

  it('premisas: el estado de partida de las tres, y la tutora no firma con su nombre real', async () => {
    expect(await nombreEnUsuarios(mal.id)).toBe(parteDelEmail(mal.email))
    expect(await nombreEnUsuarios(bien.id)).toBe('Persona Nombre Bien')
    expect(await nombreEnUsuarios(sinMetadatosId)).toBe(parteDelEmail(sinMetadatosEmail))
    const meta = comoPostgres(
      `SELECT coalesce(raw_user_meta_data ->> 'nombre_completo', 'sin') FROM auth.users WHERE id = '${sinMetadatosId}';`
    )
    expect(meta, 'premisa: el stub no tiene nombre en los metadatos').toBe('sin')

    const r = await firmarComo(mal, NOMBRE_REAL)
    expect(r).toEqual({ success: false, error: 'autorizaciones.errors.nombre_no_coincide' })
  })

  it('la corrección: «mal» lleva su nombre, «bien» y «sin metadatos» no cambian, y queda su actor en audit_log', async () => {
    const corregidas = Number(comoPostgres('SELECT privado.corregir_nombre_cuenta_invitada();'))
    expect(corregidas).toBeGreaterThanOrEqual(1)

    expect(await nombreEnUsuarios(mal.id)).toBe(NOMBRE_REAL)
    expect(await nombreEnUsuarios(bien.id), 'control positivo: el nombre bien no se toca').toBe(
      'Persona Nombre Bien'
    )
    expect(
      await nombreEnUsuarios(sinMetadatosId),
      'control negativo: sin metadatos no se inventa'
    ).toBe(parteDelEmail(sinMetadatosEmail))

    const actor = comoPostgres(
      `SELECT count(*) FROM public.audit_log WHERE tabla = 'usuarios' AND registro_id = '${mal.id}'
         AND accion = 'UPDATE' AND actor_sistema = 'system:corregir_nombre_cuenta_invitada';`
    )
    expect(actor).toBe('1')
  })

  it('corregida, la tutora firma con su nombre real', async () => {
    const r = await firmarComo(mal, NOMBRE_REAL)
    expect(r.success, JSON.stringify(r)).toBe(true)
  })

  it('la función es solo de postgres: ni las sesiones ni el servidor la ejecutan', async () => {
    const priv = comoPostgres(
      `SELECT has_function_privilege('service_role', 'privado.corregir_nombre_cuenta_invitada()', 'EXECUTE')
           OR has_function_privilege('authenticated', 'privado.corregir_nombre_cuenta_invitada()', 'EXECUTE')
           OR has_function_privilege('anon', 'privado.corregir_nombre_cuenta_invitada()', 'EXECUTE');`
    )
    expect(priv).toBe('f')
  })
})
