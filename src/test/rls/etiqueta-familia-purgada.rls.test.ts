import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  asignarRol,
  clientFor,
  createTestCentro,
  createTestNino,
  createTestUser,
  crearFamiliaTutor,
  crearVinculo,
  deleteTestCentro,
  deleteTestUser,
  FECHA_INCORPORACION_DE_TEST,
  serviceClient,
  type TestUser,
} from './setup'

/**
 * La etiqueta de una familia que se queda sin nadie va bajo llave (migración 20270220120000;
 * docs/specs/fallos-leidos-c/decisiones/2026-12-01-la-etiqueta-de-la-familia-del-nino-purgado-se-borra-si-no-queda-nadie.md,
 * 2026-12-02-la-etiqueta-se-borra-aunque-haya-recibos-y-la-identidad-sigue-por-datos-bloqueados.md y
 * 2026-12-02-la-etiqueta-va-bajo-llave-antes-de-borrarse.md).
 *
 * Cuando tras una purga no queda en la familia ningún niño sin purgar ni ningún tutor con datos, la
 * etiqueta pasa a '[borrado]', su copia en audit_log se redacta y la original solo se lee por
 * `ver_datos_bloqueados`, con motivo. Lo dispara la purga que deja la familia sin nadie: la del niño o
 * la del tutor. Si queda un hermano o un tutor con sus datos, la etiqueta es de ellos y se queda.
 *
 * Las purgas, por el camino real (`solicitar_olvido_*` + `purgar_sujeto_db`, el del servicio). Las
 * lecturas, con la sesión de la admin y de la profe.
 */

let X: TestUser // admin
let Y: TestUser // profe
let U3: TestUser // tutora de F3 (se purga primero ella)
let U4: TestUser // tutora de F4 (se purga después de su hijo)
let centro = ''
const usuarios: string[] = []
// La etiqueta de F3 tras purgar a su tutora y antes de purgar al niño: la premisa de la pata del niño.
let etiquetaTrasLaTutora: string | null = null

const ETIQUETA = {
  hermano: 'Etiqueta Hermano Vivo',
  tutorConDatos: 'Etiqueta Tutor Con Datos',
  ninoUltimo: 'Etiqueta Nino Ultimo',
  tutoraUltima: 'Etiqueta Tutora Ultima',
} as const
const familia = { hermano: '', tutorConDatos: '', ninoUltimo: '', tutoraUltima: '' }
const nino = { hermano: '', hermanoVivo: '', tutorConDatos: '', ninoUltimo: '', tutoraUltima: '' }
const MOTIVO = 'Requerimiento 7/2027 de la Agencia Tributaria'

function ok(r: { error: { message: string } | null }, que: string) {
  if (r.error) throw new Error(`${que}: ${r.error.message}`)
}

async function familiaCon(clave: keyof typeof familia): Promise<string> {
  const n = await createTestNino(centro, `Niño ${clave}`)
  nino[clave] = n.id
  familia[clave] = n.familia_id
  ok(
    await serviceClient
      .from('familias')
      .update({ etiqueta: ETIQUETA[clave] })
      .eq('id', n.familia_id),
    `etiqueta de ${clave}`
  )
  return n.familia_id
}

async function purgarNino(id: string) {
  const sol = await serviceClient.rpc('solicitar_olvido_nino', { p_nino_id: id, p_inmediato: true })
  ok(sol, 'petición de olvido del niño')
  ok(
    await serviceClient.rpc('purgar_sujeto_db', { p_solicitud_id: sol.data as string }),
    'purga del niño'
  )
}

async function purgarUsuario(id: string) {
  const sol = await serviceClient.rpc('solicitar_olvido_usuario', {
    p_usuario_id: id,
    p_centro_id: centro,
    p_inmediato: true,
  })
  ok(sol, 'petición de olvido de la tutora')
  ok(
    await serviceClient.rpc('purgar_sujeto_db', { p_solicitud_id: sol.data as string }),
    'purga de la tutora'
  )
}

/** La etiqueta como la lee la admin, con su sesión. */
async function etiquetaQueVeLaAdmin(f: string): Promise<string | null> {
  const { data, error } = await (await clientFor(X))
    .from('familias')
    .select('etiqueta')
    .eq('id', f)
    .single()
  if (error) throw new Error(`la admin lee la familia: ${error.message}`)
  return data.etiqueta
}

/** Las filas de audit_log de la familia (servicio: las ve todas) y cuántas nombran la etiqueta. */
async function auditoria(f: string, etiqueta: string) {
  const { data, error } = await serviceClient
    .from('audit_log')
    .select('valores_antes, valores_despues')
    .eq('tabla', 'familias')
    .eq('registro_id', f)
  if (error) throw new Error(`audit_log: ${error.message}`)
  return {
    filas: data.length,
    nombran: data.filter((a) => JSON.stringify(a).includes(etiqueta)).length,
  }
}

/** Lo que la admin lee con motivo de un sujeto: el apartado de la etiqueta. */
async function bajoLlave(tipo: 'nino' | 'usuario', id: string, quien: TestUser = X) {
  const { data, error } = await (
    await clientFor(quien)
  ).rpc('ver_datos_bloqueados', {
    p_centro_id: centro,
    p_sujeto_tipo: tipo,
    p_sujeto_id: id,
    p_motivo_tipo: 'agencia_tributaria',
    p_motivo: MOTIVO,
  })
  return {
    error,
    filas:
      ((data as { apartados?: Record<string, unknown> } | null)?.apartados?.etiqueta_familia as
        | Array<{ familia_id: string; etiqueta: string }>
        | undefined) ?? null,
  }
}

async function accesos(id: string): Promise<number> {
  const { count, error } = await serviceClient
    .from('accesos_datos_bloqueados')
    .select('id', { count: 'exact', head: true })
    .eq('sujeto_id', id)
  if (error) throw new Error(`accesos: ${error.message}`)
  return count ?? 0
}

beforeAll(async () => {
  ;[X, Y, U3, U4] = await Promise.all([
    createTestUser({ nombre: 'Admin de la etiqueta' }),
    createTestUser({ nombre: 'Profe de la etiqueta' }),
    createTestUser({ nombre: 'Tutora Tres' }),
    createTestUser({ nombre: 'Tutora Cuatro' }),
  ])
  usuarios.push(X.id, Y.id, U3.id, U4.id)
  centro = (await createTestCentro('Etiqueta bajo llave')).id
  await asignarRol(X.id, centro, 'admin')
  await asignarRol(Y.id, centro, 'profe')

  // Control positivo 1: un hermano sigue vivo. Se purga el otro.
  await familiaCon('hermano')
  const hermano = await serviceClient
    .from('ninos')
    .insert({
      requiere_ambos_firmantes: false,
      centro_id: centro,
      familia_id: familia.hermano,
      nombre: 'Hermano vivo',
      primer_apellido: 'Apellido Test',
      fecha_nacimiento: '2023-05-10',
      fecha_incorporacion: FECHA_INCORPORACION_DE_TEST,
    })
    .select('id')
    .single()
  ok(hermano, 'el hermano')
  nino.hermanoVivo = hermano.data!.id
  await purgarNino(nino.hermano)

  // Control positivo 2: un segundo tutor sin cuenta, con su nombre. Se purga el único niño.
  await familiaCon('tutorConDatos')
  ok(
    await serviceClient.from('familia_tutores').insert({
      familia_id: familia.tutorConDatos,
      rol_familia: 'segundo_tutor',
      nombre_completo: 'Segundo Tutor Con Datos',
    }),
    'el tutor con datos'
  )
  await purgarNino(nino.tutorConDatos)

  // Pata del niño: la tutora se purga primero (su hijo sigue sin purgar: la etiqueta se queda); al
  // purgar después al niño, la familia se queda sin nadie.
  await familiaCon('ninoUltimo')
  await asignarRol(U3.id, centro, 'tutor_legal')
  await crearVinculo(nino.ninoUltimo, U3.id, 'tutor_legal_principal')
  await crearFamiliaTutor(familia.ninoUltimo, U3.id)
  await purgarUsuario(U3.id)
  etiquetaTrasLaTutora = await etiquetaQueVeLaAdmin(familia.ninoUltimo)
  await purgarNino(nino.ninoUltimo)

  // Pata del tutor: el niño se purga primero (la tutora sigue: la etiqueta se queda); al purgar
  // después a la tutora, la familia se queda sin nadie.
  await familiaCon('tutoraUltima')
  await asignarRol(U4.id, centro, 'tutor_legal')
  await crearVinculo(nino.tutoraUltima, U4.id, 'tutor_legal_principal')
  await crearFamiliaTutor(familia.tutoraUltima, U4.id)
  await purgarNino(nino.tutoraUltima)
}, 300_000)

afterAll(async () => {
  if (centro) {
    await serviceClient.from('accesos_datos_bloqueados').delete().eq('centro_id', centro)
    await serviceClient.from('olvido_solicitudes').delete().eq('centro_id', centro)
    await deleteTestCentro(centro)
  }
  for (const u of usuarios) await deleteTestUser(u)
}, 300_000)

describe('la familia en la que queda alguien conserva su etiqueta', () => {
  it('control positivo: con un hermano vivo, la etiqueta sigue a la vista y no hay nada bajo llave', async () => {
    // Premisa: el niño purgado está purgado y su hermano, no.
    const { data } = await serviceClient
      .from('ninos')
      .select('id, deleted_reason')
      .in('id', [nino.hermano, nino.hermanoVivo])
    const motivo = new Map((data ?? []).map((n) => [n.id, n.deleted_reason]))
    expect(motivo.get(nino.hermano)).toBe('purga_rgpd')
    expect(motivo.get(nino.hermanoVivo)).toBeNull()

    expect(await etiquetaQueVeLaAdmin(familia.hermano)).toBe(ETIQUETA.hermano)
    expect((await auditoria(familia.hermano, ETIQUETA.hermano)).nombran).toBeGreaterThan(0)
    const r = await bajoLlave('nino', nino.hermano)
    expect(r.error).toBeNull()
    expect(r.filas).toEqual([])
  })

  it('control positivo: con un tutor con sus datos, la etiqueta sigue a la vista', async () => {
    expect(await etiquetaQueVeLaAdmin(familia.tutorConDatos)).toBe(ETIQUETA.tutorConDatos)
    const r = await bajoLlave('nino', nino.tutorConDatos)
    expect(r.error).toBeNull()
    expect(r.filas).toEqual([])
  })

  it('la familia de la tutora, con el niño purgado y ella todavía no: la etiqueta se queda', async () => {
    // Es el estado de antes de la pata del tutor; se mide en otra familia igual, sin purgar a nadie más.
    const n = await createTestNino(centro, 'Niño de la tutora viva')
    const f = n.familia_id
    ok(
      await serviceClient.from('familias').update({ etiqueta: 'Etiqueta Tutora Viva' }).eq('id', f),
      'etiqueta'
    )
    const tutora = await createTestUser({ nombre: 'Tutora viva' })
    usuarios.push(tutora.id)
    await crearFamiliaTutor(f, tutora.id)
    await purgarNino(n.id)
    expect(await etiquetaQueVeLaAdmin(f)).toBe('Etiqueta Tutora Viva')
  })
})

describe('la familia que se queda sin nadie: la etiqueta, bajo llave', () => {
  it('la purga del niño, tras la de su tutora: [borrado] a la vista y en audit_log', async () => {
    // Premisa: con la tutora purgada y el niño todavía no, la etiqueta seguía a la vista.
    expect(etiquetaTrasLaTutora).toBe(ETIQUETA.ninoUltimo)
    expect(await etiquetaQueVeLaAdmin(familia.ninoUltimo)).toBe('[borrado]')
    const a = await auditoria(familia.ninoUltimo, ETIQUETA.ninoUltimo)
    expect(a.filas).toBeGreaterThan(0) // ancla: las copias existen
    expect(a.nombran).toBe(0)
  })

  it('la purga de la tutora, tras la del niño: [borrado] a la vista y en audit_log', async () => {
    // Premisa: antes de purgar a la tutora, la etiqueta seguía a la vista.
    expect(await etiquetaQueVeLaAdmin(familia.tutoraUltima)).toBe(ETIQUETA.tutoraUltima)
    await purgarUsuario(U4.id)
    expect(await etiquetaQueVeLaAdmin(familia.tutoraUltima)).toBe('[borrado]')
    const a = await auditoria(familia.tutoraUltima, ETIQUETA.tutoraUltima)
    expect(a.filas).toBeGreaterThan(0)
    expect(a.nombran).toBe(0)
  })

  it('la admin la recupera con motivo, por el niño y por la tutora, y queda constancia', async () => {
    const antes = await accesos(nino.ninoUltimo)
    const porNino = await bajoLlave('nino', nino.ninoUltimo)
    expect(porNino.error).toBeNull()
    expect(porNino.filas).toEqual([
      expect.objectContaining({ familia_id: familia.ninoUltimo, etiqueta: ETIQUETA.ninoUltimo }),
    ])
    expect(await accesos(nino.ninoUltimo)).toBe(antes + 1)

    const porTutora = await bajoLlave('usuario', U3.id)
    expect(porTutora.error).toBeNull()
    expect(porTutora.filas).toEqual([
      expect.objectContaining({ familia_id: familia.ninoUltimo, etiqueta: ETIQUETA.ninoUltimo }),
    ])

    const porTutora4 = await bajoLlave('usuario', U4.id)
    expect(porTutora4.filas).toEqual([
      expect.objectContaining({
        familia_id: familia.tutoraUltima,
        etiqueta: ETIQUETA.tutoraUltima,
      }),
    ])
  })

  it('la profe no la lee', async () => {
    const r = await bajoLlave('nino', nino.ninoUltimo, Y)
    expect(r.error?.code).toBe('42501')
    expect(r.filas).toBeNull()
  })

  it('la lista de lo bloqueado la nombra [borrado]', async () => {
    const { data, error } = await (
      await clientFor(X)
    ).rpc('sujetos_bloqueados', {
      p_centro_id: centro,
    })
    expect(error).toBeNull()
    const fila = (data ?? []).find((s) => s.sujeto_id === nino.ninoUltimo)
    expect(fila?.familia).toBe('[borrado]')
  })
})
