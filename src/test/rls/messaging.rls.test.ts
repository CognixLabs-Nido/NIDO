import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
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
  type TestUser,
} from './setup'
import { comoSesionSinCentroCoherente, hayCentroCoherente } from './defensa-sin-centro-coherente'

/**
 * RLS de mensajería (Fase 5).
 *
 * Cubre los 20 escenarios definidos en docs/specs/messaging.md:
 * aislamiento por centro y aula, suplantación, flag global
 * `puede_recibir_mensajes` (bloquea conversaciones Y anuncios), DELETE
 * bloqueado a todos, UPDATE solo por autor, RLS de anuncios por ámbito
 * y centro, lectura_* solo propia.
 *
 * Patrón heredado de F3/F4: serviceClient bypassa RLS para sembrar
 * fixtures; clientFor(user) ejerce las políticas desde el rol auth real.
 */

describe('RLS mensajería — aislamiento, ámbitos y flag global', () => {
  let centroA: { id: string }
  let centroB: { id: string }
  let cursoA: { id: string }
  let cursoB: { id: string }
  let aulaA1: { id: string }
  let aulaA2: { id: string }
  let aulaB1: { id: string }
  let ninoA1: { id: string }
  let ninoA2: { id: string }
  let ninoB: { id: string }

  let adminA: TestUser
  let profeAulaA1: TestUser
  let profeAulaA2: TestUser
  let profeCentroB: TestUser
  let tutorConPermisoNinoA1: TestUser
  let tutorSinPermisoNinoA1: TestUser
  let tutorOtroNinoA2: TestUser

  let convA1: { id: string }
  let convB: { id: string }

  // mensaje preexistente en convA1 escrito por profeAulaA1 (para test UPDATE no-autor)
  let mensajeProfeA1: { id: string }

  // anuncios precargados (centroA solo)
  let anuncioAulaA1: { id: string }
  let anuncioCentroA: { id: string }

  beforeAll(async () => {
    centroA = await createTestCentro('Centro Msg A')
    centroB = await createTestCentro('Centro Msg B')

    cursoA = await createTestCurso(centroA.id)
    cursoB = await createTestCurso(centroB.id)

    aulaA1 = await createTestAula(centroA.id, cursoA.id, 'Aula A1-Msg')
    aulaA2 = await createTestAula(centroA.id, cursoA.id, 'Aula A2-Msg')
    aulaB1 = await createTestAula(centroB.id, cursoB.id, 'Aula B1-Msg')

    ninoA1 = await createTestNino(centroA.id, 'Niño Msg A1')
    ninoA2 = await createTestNino(centroA.id, 'Niño Msg A2')
    ninoB = await createTestNino(centroB.id, 'Niño Msg B')

    await matricular(ninoA1.id, aulaA1.id, cursoA.id)
    await matricular(ninoA2.id, aulaA2.id, cursoA.id)
    await matricular(ninoB.id, aulaB1.id, cursoB.id)

    adminA = await createTestUser({ nombre: 'Admin Msg A' })
    await asignarRol(adminA.id, centroA.id, 'admin')

    profeAulaA1 = await createTestUser({ nombre: 'Profe Aula A1 Msg' })
    await asignarRol(profeAulaA1.id, centroA.id, 'profe')
    await asignarProfeAula(profeAulaA1.id, aulaA1.id)

    profeAulaA2 = await createTestUser({ nombre: 'Profe Aula A2 Msg' })
    await asignarRol(profeAulaA2.id, centroA.id, 'profe')
    await asignarProfeAula(profeAulaA2.id, aulaA2.id)

    profeCentroB = await createTestUser({ nombre: 'Profe Centro B Msg' })
    await asignarRol(profeCentroB.id, centroB.id, 'profe')
    await asignarProfeAula(profeCentroB.id, aulaB1.id)

    tutorConPermisoNinoA1 = await createTestUser({ nombre: 'Tutor con permiso A1' })
    await asignarRol(tutorConPermisoNinoA1.id, centroA.id, 'tutor_legal')
    await crearVinculo(ninoA1.id, tutorConPermisoNinoA1.id, 'tutor_legal_principal', {
      puede_recibir_mensajes: true,
    })

    tutorSinPermisoNinoA1 = await createTestUser({ nombre: 'Tutor sin permiso A1' })
    await asignarRol(tutorSinPermisoNinoA1.id, centroA.id, 'autorizado')
    await crearVinculo(ninoA1.id, tutorSinPermisoNinoA1.id, 'autorizado', {
      puede_recibir_mensajes: false,
    })

    tutorOtroNinoA2 = await createTestUser({ nombre: 'Tutor otro niño A2' })
    await asignarRol(tutorOtroNinoA2.id, centroA.id, 'tutor_legal')
    await crearVinculo(ninoA2.id, tutorOtroNinoA2.id, 'tutor_legal_principal', {
      puede_recibir_mensajes: true,
    })

    // Conversaciones preexistentes con un mensaje cada una (vía service):
    // convA1 (niñoA1 / centroA) con mensaje del profe; convB (niñoB / centroB).
    const { data: cA1, error: cA1Err } = await serviceClient
      .from('conversaciones')
      .insert({ nino_id: ninoA1.id, centro_id: centroA.id })
      .select('id')
      .single()
    if (cA1Err || !cA1) throw new Error(`seed convA1: ${cA1Err?.message}`)
    convA1 = { id: cA1.id }

    const { data: mProfe, error: mProfeErr } = await serviceClient
      .from('mensajes')
      .insert({
        conversacion_id: convA1.id,
        autor_id: profeAulaA1.id,
        contenido: 'mensaje-seed-profe-A1',
      })
      .select('id')
      .single()
    if (mProfeErr || !mProfe) throw new Error(`seed mensaje convA1: ${mProfeErr?.message}`)
    mensajeProfeA1 = { id: mProfe.id }

    const { data: cB, error: cBErr } = await serviceClient
      .from('conversaciones')
      .insert({ nino_id: ninoB.id, centro_id: centroB.id })
      .select('id')
      .single()
    if (cBErr || !cB) throw new Error(`seed convB: ${cBErr?.message}`)
    convB = { id: cB.id }

    await serviceClient.from('mensajes').insert({
      conversacion_id: convB.id,
      autor_id: profeCentroB.id,
      contenido: 'mensaje-seed-centro-B',
    })

    // Anuncios preexistentes (centroA):
    //  - anuncioAulaA1: ámbito=aula, aula=aulaA1, autor=profeAulaA1
    //  - anuncioCentroA: ámbito=centro, autor=adminA
    const { data: aAula, error: aAulaErr } = await serviceClient
      .from('anuncios')
      .insert({
        autor_id: profeAulaA1.id,
        centro_id: centroA.id,
        ambito: 'aula',
        aula_id: aulaA1.id,
        titulo: 'Aviso aula A1',
        contenido: 'contenido-aviso-aula-A1',
      })
      .select('id')
      .single()
    if (aAulaErr || !aAula) throw new Error(`seed anuncioAulaA1: ${aAulaErr?.message}`)
    anuncioAulaA1 = { id: aAula.id }

    const { data: aCentro, error: aCentroErr } = await serviceClient
      .from('anuncios')
      .insert({
        autor_id: adminA.id,
        centro_id: centroA.id,
        ambito: 'centro',
        aula_id: null,
        titulo: 'Aviso centro A',
        contenido: 'contenido-aviso-centro-A',
      })
      .select('id')
      .single()
    if (aCentroErr || !aCentro) throw new Error(`seed anuncioCentroA: ${aCentroErr?.message}`)
    anuncioCentroA = { id: aCentro.id }
  }, 180_000)

  afterAll(async () => {
    const usuarios = [
      adminA?.id,
      profeAulaA1?.id,
      profeAulaA2?.id,
      profeCentroB?.id,
      tutorConPermisoNinoA1?.id,
      tutorSinPermisoNinoA1?.id,
      tutorOtroNinoA2?.id,
    ].filter((u): u is string => Boolean(u))

    await serviceClient.from('lectura_anuncio').delete().in('usuario_id', usuarios)
    await serviceClient.from('lectura_conversacion').delete().in('usuario_id', usuarios)
    await serviceClient.from('anuncios').delete().in('autor_id', usuarios)
    await serviceClient.from('mensajes').delete().in('autor_id', usuarios)
    await serviceClient
      .from('conversaciones')
      .delete()
      .in('nino_id', [ninoA1.id, ninoA2.id, ninoB.id])
    await serviceClient.from('vinculos_familiares').delete().in('usuario_id', usuarios)
    await serviceClient.from('profes_aulas').delete().in('profe_id', usuarios)
    await serviceClient.from('roles_usuario').delete().in('usuario_id', usuarios)
    for (const u of usuarios) await deleteTestUser(u)
    await serviceClient.from('matriculas').delete().in('nino_id', [ninoA1.id, ninoA2.id, ninoB.id])
    await serviceClient.from('ninos').delete().in('id', [ninoA1.id, ninoA2.id, ninoB.id])
    await serviceClient.from('aulas').delete().in('id', [aulaA1.id, aulaA2.id, aulaB1.id])
    await serviceClient.from('cursos_academicos').delete().in('id', [cursoA.id, cursoB.id])
    await deleteTestCentro(centroA.id)
    await deleteTestCentro(centroB.id)
  }, 120_000)

  // -------------------------------------------------------------------
  // Conversaciones — SELECT (aislamiento y permisos)
  // -------------------------------------------------------------------

  it('t01 — tutor sin puede_recibir_mensajes NO ve conversaciones de su niño', async () => {
    const client = await clientFor(tutorSinPermisoNinoA1)
    const { data, error } = await client.from('conversaciones').select('id').eq('id', convA1.id)
    expect(error).toBeNull()
    expect((data ?? []).length).toBe(0)
  })

  it('t02 — tutor de niño A1 NO ve conversaciones del niño A2', async () => {
    const client = await clientFor(tutorConPermisoNinoA1)
    const { data, error } = await client
      .from('conversaciones')
      .select('id, nino_id')
      .eq('nino_id', ninoA2.id)
    expect(error).toBeNull()
    expect((data ?? []).length).toBe(0)
  })

  it('t03 — profe del aula A1 NO ve conversaciones del aula A2 (mismo centro)', async () => {
    // Sembramos primero una conversación para ninoA2 (aulaA2) y luego la profe
    // del aulaA1 intenta listarla. Limpieza al final del test.
    const { data: convA2, error: convA2Err } = await serviceClient
      .from('conversaciones')
      .insert({ nino_id: ninoA2.id, centro_id: centroA.id })
      .select('id')
      .single()
    expect(convA2Err).toBeNull()

    const client = await clientFor(profeAulaA1)
    const { data, error } = await client.from('conversaciones').select('id').eq('id', convA2!.id)
    expect(error).toBeNull()
    expect((data ?? []).length).toBe(0)

    await serviceClient.from('conversaciones').delete().eq('id', convA2!.id)
  })

  it('t04 — profe de centro X NO ve conversaciones del centro Y', async () => {
    const client = await clientFor(profeCentroB)
    const { data, error } = await client
      .from('conversaciones')
      .select('id, nino_id')
      .eq('id', convA1.id)
    expect(error).toBeNull()
    expect((data ?? []).length).toBe(0)
  })

  it('t05 — admin del centro ve TODAS las conversaciones del centro', async () => {
    const client = await clientFor(adminA)
    const { data, error } = await client
      .from('conversaciones')
      .select('id')
      .eq('centro_id', centroA.id)
    expect(error).toBeNull()
    // Al menos convA1 (creada en setup). Admin observa todo el centro.
    expect((data ?? []).map((c) => c.id)).toContain(convA1.id)
  })

  // -------------------------------------------------------------------
  // Mensajes — INSERT y anti-suplantación
  // -------------------------------------------------------------------

  it('t06 — profe del aula del niño puede INSERT en mensajes', async () => {
    const client = await clientFor(profeAulaA1)
    const { data, error } = await client
      .from('mensajes')
      .insert({
        conversacion_id: convA1.id,
        autor_id: profeAulaA1.id,
        contenido: 't06-profe-puede-escribir',
      })
      .select('id')
      .single()
    expect(error).toBeNull()
    expect(data?.id).toBeTruthy()
    if (data?.id) await serviceClient.from('mensajes').delete().eq('id', data.id)
  })

  it('t07 — tutor con puede_recibir_mensajes puede INSERT en mensajes', async () => {
    const client = await clientFor(tutorConPermisoNinoA1)
    const { data, error } = await client
      .from('mensajes')
      .insert({
        conversacion_id: convA1.id,
        autor_id: tutorConPermisoNinoA1.id,
        contenido: 't07-tutor-puede-escribir',
      })
      .select('id')
      .single()
    expect(error).toBeNull()
    expect(data?.id).toBeTruthy()
    if (data?.id) await serviceClient.from('mensajes').delete().eq('id', data.id)
  })

  it('t08 — NO se puede INSERT mensaje con autor_id != auth.uid() (anti-suplantación)', async () => {
    const client = await clientFor(profeAulaA1)
    const { data, error } = await client
      .from('mensajes')
      .insert({
        conversacion_id: convA1.id,
        autor_id: tutorConPermisoNinoA1.id, // distinto al usuario auth
        contenido: 't08-intento-suplantacion',
      })
      .select('id')
      .maybeSingle()
    expect(error).not.toBeNull()
    expect(data).toBeNull()
  })

  // -------------------------------------------------------------------
  // Anuncios — INSERT por ámbito y por centro
  // -------------------------------------------------------------------

  it('t09 — profe NO puede INSERT anuncio ámbito=centro (solo admin)', async () => {
    const client = await clientFor(profeAulaA1)
    const { data, error } = await client
      .from('anuncios')
      .insert({
        autor_id: profeAulaA1.id,
        centro_id: centroA.id,
        ambito: 'centro',
        aula_id: null,
        titulo: 't09-prohibido',
        contenido: 't09-prohibido',
      })
      .select('id')
      .maybeSingle()
    expect(error).not.toBeNull()
    expect(data).toBeNull()
  })

  it('t10 — profe NO puede INSERT anuncio con aula_id de otra aula', async () => {
    const client = await clientFor(profeAulaA1)
    const { data, error } = await client
      .from('anuncios')
      .insert({
        autor_id: profeAulaA1.id,
        centro_id: centroA.id,
        ambito: 'aula',
        aula_id: aulaA2.id, // no es su aula
        titulo: 't10-prohibido',
        contenido: 't10-prohibido',
      })
      .select('id')
      .maybeSingle()
    expect(error).not.toBeNull()
    expect(data).toBeNull()
  })

  it('t11 — profe NO puede INSERT anuncio con aula_id de otro centro', async () => {
    // profeCentroB intenta publicar en aulaA1 (centroA): RLS rechaza por
    // centro_de_aula(aula_id) != centro_id Y por es_profe_de_aula = false.
    const client = await clientFor(profeCentroB)
    const { data, error } = await client
      .from('anuncios')
      .insert({
        autor_id: profeCentroB.id,
        centro_id: centroA.id,
        ambito: 'aula',
        aula_id: aulaA1.id,
        titulo: 't11-prohibido-cross-centro',
        contenido: 't11-prohibido',
      })
      .select('id')
      .maybeSingle()
    expect(error).not.toBeNull()
    expect(data).toBeNull()
  })

  it('t12 — admin puede INSERT anuncio ámbito=centro sin aula_id', async () => {
    const client = await clientFor(adminA)
    const { data, error } = await client
      .from('anuncios')
      .insert({
        autor_id: adminA.id,
        centro_id: centroA.id,
        ambito: 'centro',
        aula_id: null,
        titulo: 't12-admin-centro',
        contenido: 't12-admin-centro',
      })
      .select('id')
      .single()
    expect(error).toBeNull()
    expect(data?.id).toBeTruthy()
    if (data?.id) await serviceClient.from('anuncios').delete().eq('id', data.id)
  })

  it('t13 — admin puede INSERT anuncio ámbito=aula con aula_id del centro', async () => {
    const client = await clientFor(adminA)
    const { data, error } = await client
      .from('anuncios')
      .insert({
        autor_id: adminA.id,
        centro_id: centroA.id,
        ambito: 'aula',
        aula_id: aulaA2.id,
        titulo: 't13-admin-aula',
        contenido: 't13-admin-aula',
      })
      .select('id')
      .single()
    expect(error).toBeNull()
    expect(data?.id).toBeTruthy()
    if (data?.id) await serviceClient.from('anuncios').delete().eq('id', data.id)
  })

  // -------------------------------------------------------------------
  // Anuncios — SELECT (audiencia) y flag global puede_recibir_mensajes
  // -------------------------------------------------------------------

  it('t14 — tutor del aula recibe el anuncio ámbito=aula correspondiente', async () => {
    const client = await clientFor(tutorConPermisoNinoA1)
    const { data, error } = await client
      .from('anuncios')
      .select('id, ambito, aula_id')
      .eq('id', anuncioAulaA1.id)
      .maybeSingle()
    expect(error).toBeNull()
    expect(data?.id).toBe(anuncioAulaA1.id)
    expect(data?.ambito).toBe('aula')
  })

  it('t15 — tutor con puede_recibir_mensajes recibe anuncio ámbito=centro', async () => {
    const client = await clientFor(tutorConPermisoNinoA1)
    const { data, error } = await client
      .from('anuncios')
      .select('id, ambito')
      .eq('id', anuncioCentroA.id)
      .maybeSingle()
    expect(error).toBeNull()
    expect(data?.id).toBe(anuncioCentroA.id)
    expect(data?.ambito).toBe('centro')
  })

  it('t16 — tutor sin puede_recibir_mensajes NO recibe NINGÚN anuncio (aula ni centro)', async () => {
    const client = await clientFor(tutorSinPermisoNinoA1)
    const { data: aula, error: aulaErr } = await client
      .from('anuncios')
      .select('id')
      .eq('id', anuncioAulaA1.id)
    expect(aulaErr).toBeNull()
    expect((aula ?? []).length).toBe(0)

    const { data: centro, error: centroErr } = await client
      .from('anuncios')
      .select('id')
      .eq('id', anuncioCentroA.id)
    expect(centroErr).toBeNull()
    expect((centro ?? []).length).toBe(0)
  })

  // -------------------------------------------------------------------
  // DELETE bloqueado a todos
  // -------------------------------------------------------------------

  it('t17 — DELETE bloqueado a todos en conversaciones, mensajes, anuncios, lectura_*', async () => {
    const client = await clientFor(adminA)

    // conversaciones
    await client.from('conversaciones').delete().eq('id', convA1.id)
    const { data: convAfter } = await serviceClient
      .from('conversaciones')
      .select('id')
      .eq('id', convA1.id)
      .maybeSingle()
    expect(convAfter?.id).toBe(convA1.id)

    // mensajes
    await client.from('mensajes').delete().eq('id', mensajeProfeA1.id)
    const { data: msgAfter } = await serviceClient
      .from('mensajes')
      .select('id')
      .eq('id', mensajeProfeA1.id)
      .maybeSingle()
    expect(msgAfter?.id).toBe(mensajeProfeA1.id)

    // anuncios
    await client.from('anuncios').delete().eq('id', anuncioAulaA1.id)
    const { data: anuncioAfter } = await serviceClient
      .from('anuncios')
      .select('id')
      .eq('id', anuncioAulaA1.id)
      .maybeSingle()
    expect(anuncioAfter?.id).toBe(anuncioAulaA1.id)

    // lectura_conversacion: sembramos primero una para tutor, luego intentamos borrar.
    await serviceClient.from('lectura_conversacion').insert({
      usuario_id: tutorConPermisoNinoA1.id,
      conversacion_id: convA1.id,
      last_read_at: new Date().toISOString(),
    })
    const tutorClient = await clientFor(tutorConPermisoNinoA1)
    await tutorClient
      .from('lectura_conversacion')
      .delete()
      .eq('usuario_id', tutorConPermisoNinoA1.id)
    const { data: lcAfter } = await serviceClient
      .from('lectura_conversacion')
      .select('id')
      .eq('usuario_id', tutorConPermisoNinoA1.id)
      .eq('conversacion_id', convA1.id)
      .maybeSingle()
    expect(lcAfter?.id).toBeTruthy()
  })

  // -------------------------------------------------------------------
  // UPDATE — solo el autor (mensajes, anuncios). conversaciones sin policy.
  // -------------------------------------------------------------------

  it('t18 — UPDATE de mensaje por NO-autor: rechazado (0 filas afectadas)', async () => {
    const client = await clientFor(tutorConPermisoNinoA1) // no es el autor
    const { error } = await client
      .from('mensajes')
      .update({ contenido: 'no-deberia-cambiar' })
      .eq('id', mensajeProfeA1.id)
    expect(error).toBeNull() // 0 filas no devuelve error
    const { data: verify } = await serviceClient
      .from('mensajes')
      .select('contenido')
      .eq('id', mensajeProfeA1.id)
      .single()
    expect(verify?.contenido).toBe('mensaje-seed-profe-A1')
  })

  it('t19 — UPDATE de conversaciones por cualquier rol: rechazado (sin policy)', async () => {
    const client = await clientFor(adminA)
    const { error } = await client
      .from('conversaciones')
      .update({ centro_id: centroB.id }) // intento de mover de centro
      .eq('id', convA1.id)
    expect(error).toBeNull() // 0 filas
    const { data: verify } = await serviceClient
      .from('conversaciones')
      .select('centro_id')
      .eq('id', convA1.id)
      .single()
    expect(verify?.centro_id).toBe(centroA.id) // sigue en su centro
  })

  // -------------------------------------------------------------------
  // lectura_conversacion — anti-suplantación
  // -------------------------------------------------------------------

  it('t20 — usuario A NO puede insertar lectura_conversacion con usuario_id = B', async () => {
    const client = await clientFor(tutorConPermisoNinoA1)
    const { data, error } = await client
      .from('lectura_conversacion')
      .insert({
        usuario_id: adminA.id, // distinto al usuario auth
        conversacion_id: convA1.id,
        last_read_at: new Date().toISOString(),
      })
      .select('id')
      .maybeSingle()
    expect(error).not.toBeNull()
    expect(data).toBeNull()
  })

  // -------------------------------------------------------------------
  // Bug 5 post-F5 — admin publica en aulas (cualquier aula del centro)
  // y casos cross-centro. La policy ya contempla `es_admin(centro_id)`,
  // estos tests son red de seguridad para que futuras refactorizaciones
  // no rompan el privilegio del admin.
  // -------------------------------------------------------------------

  it('t21 — admin SIN asignación en profes_aulas puede INSERT anuncio en cualquier aula del centro', async () => {
    // adminA no tiene fila en profes_aulas. Aún así puede publicar en
    // aulaA1 (donde profeAulaA1 es el profe asignado) y aulaA2.
    const client = await clientFor(adminA)
    const inserts = [aulaA1.id, aulaA2.id]
    for (const aulaId of inserts) {
      const { data, error } = await client
        .from('anuncios')
        .insert({
          autor_id: adminA.id,
          centro_id: centroA.id,
          ambito: 'aula',
          aula_id: aulaId,
          titulo: `t21-admin-en-${aulaId.slice(0, 8)}`,
          contenido: 't21-admin-anuncio-aula',
        })
        .select('id')
        .single()
      expect(error).toBeNull()
      expect(data?.id).toBeTruthy()
      if (data?.id) await serviceClient.from('anuncios').delete().eq('id', data.id)
    }
  })

  it('t22 — admin del centro A NO puede INSERT anuncio en aula del centro B', async () => {
    const client = await clientFor(adminA)
    const { data, error } = await client
      .from('anuncios')
      .insert({
        autor_id: adminA.id,
        centro_id: centroB.id, // centro del que no es admin
        ambito: 'aula',
        aula_id: aulaB1.id,
        titulo: 't22-cross-centro',
        contenido: 't22-cross-centro',
      })
      .select('id')
      .maybeSingle()
    expect(error).not.toBeNull()
    expect(data).toBeNull()
  })

  it('t23 — admin del centro A con DOBLE rol (admin + profe del aulaA1) puede INSERT en aulaA2', async () => {
    // Caso reportado en producción: admin del centro que además tiene una
    // asignación como profe de un aula concreta. Históricamente esto
    // confundía a la UI (el rol en el centro salía 'profe' arbitrariamente
    // y ocultaba el dropdown de ámbito). La policy SIEMPRE debe permitir
    // el anuncio en cualquier aula del centro porque es_admin(centro_id)
    // sigue siendo TRUE.
    const adminConDobleRol = await createTestUser({ nombre: 'Admin doble rol Msg' })
    try {
      // Las 4 operaciones solo dependen de adminConDobleRol.id (y fixtures ya
      // existentes); paralelizarlas reduce ~3 round-trips a Supabase Cloud y
      // absorbe el jitter de latencia en CI que ocasionalmente disparaba el
      // timeout default de 5s.
      const [, , , client] = await Promise.all([
        // Una admin por centro: la segunda persona de Dirección es directora.
        asignarRol(adminConDobleRol.id, centroA.id, 'directora'),
        asignarRol(adminConDobleRol.id, centroA.id, 'profe'),
        asignarProfeAula(adminConDobleRol.id, aulaA1.id),
        clientFor(adminConDobleRol),
      ])
      // aulaA2 es del centroA pero el usuario NO es profe del aula
      const { data, error } = await client
        .from('anuncios')
        .insert({
          autor_id: adminConDobleRol.id,
          centro_id: centroA.id,
          ambito: 'aula',
          aula_id: aulaA2.id,
          titulo: 't23-admin-doble-rol',
          contenido: 't23-admin-doble-rol',
        })
        .select('id')
        .single()
      expect(error).toBeNull()
      expect(data?.id).toBeTruthy()
      if (data?.id) await serviceClient.from('anuncios').delete().eq('id', data.id)
    } finally {
      await serviceClient.from('profes_aulas').delete().eq('profe_id', adminConDobleRol.id)
      await serviceClient.from('roles_usuario').delete().eq('usuario_id', adminConDobleRol.id)
      await deleteTestUser(adminConDobleRol.id)
    }
  })

  it('t24 — tutor NO puede INSERT anuncio (ni aula ni centro)', async () => {
    const client = await clientFor(tutorConPermisoNinoA1)
    // aula
    const { data: aulaIns, error: aulaErr } = await client
      .from('anuncios')
      .insert({
        autor_id: tutorConPermisoNinoA1.id,
        centro_id: centroA.id,
        ambito: 'aula',
        aula_id: aulaA1.id,
        titulo: 't24-tutor-aula',
        contenido: 't24-tutor-aula',
      })
      .select('id')
      .maybeSingle()
    expect(aulaErr).not.toBeNull()
    expect(aulaIns).toBeNull()

    // centro
    const { data: cenIns, error: cenErr } = await client
      .from('anuncios')
      .insert({
        autor_id: tutorConPermisoNinoA1.id,
        centro_id: centroA.id,
        ambito: 'centro',
        aula_id: null,
        titulo: 't24-tutor-centro',
        contenido: 't24-tutor-centro',
      })
      .select('id')
      .maybeSingle()
    expect(cenErr).not.toBeNull()
    expect(cenIns).toBeNull()
  })

  // -------------------------------------------------------------------
  // Regresión `fix/enviar-mensaje-centro-id`:
  //   El server action enviar-mensaje pasaba `centro_id` con el UUID
  //   placeholder '00000000-0000-0000-0000-000000000000' confiando en
  //   que el trigger BEFORE INSERT `conversaciones_set_centro_id` lo
  //   sobrescribiera. Pero el trigger solo actúa si NEW.centro_id IS
  //   NULL — un UUID válido distinto de NULL pasaba sin tocarse y la
  //   inserción reventaba con FK violation (`conversaciones_centro_id_fkey`)
  //   porque ese UUID no existe en `centros`.
  // -------------------------------------------------------------------

  it('t25 — INSERT en conversaciones con centro_id placeholder UUID no entra: el trigger de centro, y la FK medida sola', async () => {
    // Reproducimos el bug original. Importante: usamos un tutor que SÍ es
    // participante del niño (`tutorOtroNinoA2` vinculado a `ninoA2`). Con un
    // tutor sin permiso, la RLS de INSERT rechazaría primero con `42501`
    // antes de evaluar la FK, y enmascararía el bug real.
    const client = await clientFor(tutorOtroNinoA2)
    const { data, error } = await client
      .from('conversaciones')
      .insert({
        nino_id: ninoA2.id, // niño SIN conversación previa para forzar INSERT
        centro_id: '00000000-0000-0000-0000-000000000000',
      })
      .select('id')
      .maybeSingle()
    expect(error).not.toBeNull()
    // Dos capas (defensa-sin-centro-coherente.ts): zz_centro_coherente (23514, centro_ajeno: el
    // niño no es de ese centro), que corre antes, y la FK de antes (23503, foreign_key_violation),
    // medida sola con el trigger deshabilitado.
    const trigger = hayCentroCoherente('conversaciones')
    expect(error?.code).toBe(trigger ? '23514' : '23503')
    if (trigger) expect(error?.hint).toBe('centro_ajeno')
    expect(data).toBeNull()
    const sql = (centro: string) =>
      `INSERT INTO public.conversaciones (nino_id, centro_id) VALUES ('${ninoA2.id}', '${centro}')`
    // Control positivo por el mismo camino: con el centro real del niño entra.
    expect(
      comoSesionSinCentroCoherente(tutorOtroNinoA2.id, 'conversaciones', sql(centroA.id))
    ).toEqual({ filas: 1, error: null })
    const fk = comoSesionSinCentroCoherente(
      tutorOtroNinoA2.id,
      'conversaciones',
      sql('00000000-0000-0000-0000-000000000000')
    ).error
    expect(fk?.code).toBe('23503')
    expect(fk?.message).toMatch(/foreign key|centros/i)

    // Limpieza por si acaso quedara fila huérfana (no debería).
    await serviceClient
      .from('conversaciones')
      .delete()
      .eq('centro_id', '00000000-0000-0000-0000-000000000000')
  })

  it('t26 — INSERT en conversaciones con centro_id real del niño funciona', async () => {
    // Patrón nuevo del server action: leer centro del niño y pasarlo
    // explícito. Reutilizamos ninoA2 (sin conversación previa por t03 que
    // crea y limpia su propia fila).
    const { data: nino } = await serviceClient
      .from('ninos')
      .select('centro_id')
      .eq('id', ninoA2.id)
      .single()
    expect(nino?.centro_id).toBe(centroA.id)

    const client = await clientFor(tutorOtroNinoA2)
    const { data, error } = await client
      .from('conversaciones')
      .insert({
        nino_id: ninoA2.id,
        centro_id: nino!.centro_id,
      })
      .select('id, centro_id')
      .single()
    expect(error).toBeNull()
    expect(data?.id).toBeTruthy()
    expect(data?.centro_id).toBe(centroA.id)

    // Y el INSERT de un mensaje sobre esta conversación también pasa.
    const { data: msg, error: msgErr } = await client
      .from('mensajes')
      .insert({
        conversacion_id: data!.id,
        autor_id: tutorOtroNinoA2.id,
        contenido: 't26-mensaje-tras-crear-conversacion',
      })
      .select('id')
      .single()
    expect(msgErr).toBeNull()
    expect(msg?.id).toBeTruthy()

    // Limpieza.
    if (data?.id) await serviceClient.from('conversaciones').delete().eq('id', data.id)
  })

  // -------------------------------------------------------------------
  // Bug 4A post-F5 — autor del anuncio lee todas sus lecturas
  //   Policy nueva `lectura_anuncio_select_autor`. Antes, el autor solo
  //   veía las lecturas que él mismo había hecho (= su propio anuncio
  //   marcado leído por él), nunca las de los destinatarios → contador
  //   "0 de N" engañoso.
  // -------------------------------------------------------------------

  it('t27 — autor de un anuncio aula PUEDE leer las filas de lectura_anuncio de los destinatarios', async () => {
    // Sembramos lectura del tutor sobre el anuncio del aulaA1 (autor: profeAulaA1).
    // `leido_at` es required en TS aunque la BD tenga DEFAULT now() — el
    // generador no infiere defaults de timestamptz.
    await serviceClient.from('lectura_anuncio').insert({
      usuario_id: tutorConPermisoNinoA1.id,
      anuncio_id: anuncioAulaA1.id,
      leido_at: new Date().toISOString(),
    })

    // Autor (profeAulaA1) consulta su tabla de lecturas para SU anuncio.
    const client = await clientFor(profeAulaA1)
    const { data, error } = await client
      .from('lectura_anuncio')
      .select('usuario_id')
      .eq('anuncio_id', anuncioAulaA1.id)
    expect(error).toBeNull()
    expect(data ?? []).toEqual(
      expect.arrayContaining([expect.objectContaining({ usuario_id: tutorConPermisoNinoA1.id })])
    )

    // Limpieza explícita (afterAll ya borraría, pero dejamos limpio cada test).
    await serviceClient
      .from('lectura_anuncio')
      .delete()
      .eq('anuncio_id', anuncioAulaA1.id)
      .eq('usuario_id', tutorConPermisoNinoA1.id)
  })

  it('t28 — autor de un anuncio centro PUEDE leer lecturas del tutor y del profe del aula', async () => {
    const now = new Date().toISOString()
    await serviceClient.from('lectura_anuncio').insert([
      { usuario_id: tutorConPermisoNinoA1.id, anuncio_id: anuncioCentroA.id, leido_at: now },
      { usuario_id: profeAulaA2.id, anuncio_id: anuncioCentroA.id, leido_at: now },
    ])

    const client = await clientFor(adminA) // autor de anuncioCentroA
    const { data, error } = await client
      .from('lectura_anuncio')
      .select('usuario_id')
      .eq('anuncio_id', anuncioCentroA.id)
    expect(error).toBeNull()
    const ids = (data ?? []).map((r) => r.usuario_id)
    expect(ids).toEqual(expect.arrayContaining([tutorConPermisoNinoA1.id, profeAulaA2.id]))

    await serviceClient
      .from('lectura_anuncio')
      .delete()
      .eq('anuncio_id', anuncioCentroA.id)
      .in('usuario_id', [tutorConPermisoNinoA1.id, profeAulaA2.id])
  })

  it('t29 — usuario que NO es autor del anuncio sigue viendo solo sus propias lecturas', async () => {
    const now = new Date().toISOString()
    // tutorConPermisoNinoA1 lee dos anuncios; tutorOtroNinoA2 lee uno.
    await serviceClient.from('lectura_anuncio').insert([
      { usuario_id: tutorConPermisoNinoA1.id, anuncio_id: anuncioAulaA1.id, leido_at: now },
      { usuario_id: tutorConPermisoNinoA1.id, anuncio_id: anuncioCentroA.id, leido_at: now },
      { usuario_id: tutorOtroNinoA2.id, anuncio_id: anuncioCentroA.id, leido_at: now },
    ])

    // tutorConPermisoNinoA1 consulta lectura_anuncio para anuncioCentroA. NO es
    // autor — la policy `select_self` debe limitar la respuesta a su propia fila.
    const client = await clientFor(tutorConPermisoNinoA1)
    const { data, error } = await client
      .from('lectura_anuncio')
      .select('usuario_id')
      .eq('anuncio_id', anuncioCentroA.id)
    expect(error).toBeNull()
    const ids = (data ?? []).map((r) => r.usuario_id)
    expect(ids).toEqual([tutorConPermisoNinoA1.id]) // exactamente una fila, la suya

    await serviceClient
      .from('lectura_anuncio')
      .delete()
      .in('anuncio_id', [anuncioAulaA1.id, anuncioCentroA.id])
      .in('usuario_id', [tutorConPermisoNinoA1.id, tutorOtroNinoA2.id])
  })

  it('t30 — autor NO ve lecturas de anuncios de otros centros', async () => {
    // Creamos un anuncio en centro B y una lectura del profe de B.
    const { data: anuncioB, error: anErr } = await serviceClient
      .from('anuncios')
      .insert({
        autor_id: profeCentroB.id,
        centro_id: centroB.id,
        ambito: 'aula',
        aula_id: aulaB1.id,
        titulo: 't30-anuncio-centro-B',
        contenido: 't30-aislamiento',
      })
      .select('id')
      .single()
    if (anErr || !anuncioB) throw new Error(`seed t30 anuncio: ${anErr?.message}`)
    await serviceClient.from('lectura_anuncio').insert({
      usuario_id: profeCentroB.id,
      anuncio_id: anuncioB.id,
      leido_at: new Date().toISOString(),
    })

    // adminA (autor de anuncios de centroA) intenta leer lecturas del anuncio de B.
    const client = await clientFor(adminA)
    const { data, error } = await client
      .from('lectura_anuncio')
      .select('usuario_id')
      .eq('anuncio_id', anuncioB.id)
    expect(error).toBeNull()
    expect(data ?? []).toEqual([]) // aislamiento estricto

    await serviceClient.from('lectura_anuncio').delete().eq('anuncio_id', anuncioB.id)
    await serviceClient.from('anuncios').delete().eq('id', anuncioB.id)
  })

  it('t31 — INSERT en lectura_anuncio sigue restringido a uno mismo (anti-suplantación)', async () => {
    // La policy nueva amplía SELECT, no INSERT. El destinatario solo puede
    // marcar como leído su propia fila, no la de otro.
    const client = await clientFor(tutorConPermisoNinoA1)
    const { data, error } = await client
      .from('lectura_anuncio')
      .insert({
        usuario_id: adminA.id,
        anuncio_id: anuncioCentroA.id,
        leido_at: new Date().toISOString(),
      })
      .select('id')
      .maybeSingle()
    expect(error).not.toBeNull()
    expect(data).toBeNull()
  })

  // -------------------------------------------------------------------
  // F5.6-B — ventana de 5 minutos para marcar erróneo (mensajes + anuncios).
  // -------------------------------------------------------------------
  //
  // El autor solo puede UPDATE su mensaje/anuncio dentro de los primeros
  // 5 minutos desde `created_at`. La policy `mensajes_update_autor` y
  // `anuncios_update_autor` añaden `created_at > now() - interval '5 min'`
  // a USING + WITH CHECK (migración 20260528200000).
  //
  // Patrón: USING false → 0 filas afectadas, error null (no 42501).
  // Verificamos sembrando con `created_at` explícito por serviceClient
  // (bypassa RLS).

  it('t32 — autor con mensaje <5 min: UPDATE permitido', async () => {
    const { data: msg, error: insErr } = await serviceClient
      .from('mensajes')
      .insert({
        conversacion_id: convA1.id,
        autor_id: profeAulaA1.id,
        contenido: 't32-reciente',
        // created_at por defecto = now(); reciente.
      })
      .select('id, contenido')
      .single()
    if (insErr || !msg) throw new Error(`seed t32: ${insErr?.message}`)

    const client = await clientFor(profeAulaA1)
    const { error: updErr } = await client
      .from('mensajes')
      .update({ erroneo: true, contenido: `[anulado] ${msg.contenido}` })
      .eq('id', msg.id)
    expect(updErr).toBeNull()

    const { data: verify } = await serviceClient
      .from('mensajes')
      .select('erroneo, contenido')
      .eq('id', msg.id)
      .single()
    expect(verify?.erroneo).toBe(true)
    expect(verify?.contenido.startsWith('[anulado] ')).toBe(true)

    await serviceClient.from('mensajes').delete().eq('id', msg.id)
  })

  it('t33 — autor con mensaje >5 min: UPDATE rechazado (0 filas, sin cambios)', async () => {
    const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString()
    const { data: msg, error: insErr } = await serviceClient
      .from('mensajes')
      .insert({
        conversacion_id: convA1.id,
        autor_id: profeAulaA1.id,
        contenido: 't33-antiguo',
        created_at: tenMinAgo,
      })
      .select('id')
      .single()
    if (insErr || !msg) throw new Error(`seed t33: ${insErr?.message}`)

    const client = await clientFor(profeAulaA1)
    const { error: updErr } = await client
      .from('mensajes')
      .update({ erroneo: true, contenido: '[anulado] t33-antiguo' })
      .eq('id', msg.id)
    // USING falsa → no filas; PostgREST devuelve error null.
    expect(updErr).toBeNull()

    const { data: verify } = await serviceClient
      .from('mensajes')
      .select('erroneo, contenido')
      .eq('id', msg.id)
      .single()
    expect(verify?.erroneo).toBe(false)
    expect(verify?.contenido).toBe('t33-antiguo')

    await serviceClient.from('mensajes').delete().eq('id', msg.id)
  })

  it('t34 — autor con anuncio <5 min: UPDATE permitido', async () => {
    const { data: an, error: insErr } = await serviceClient
      .from('anuncios')
      .insert({
        autor_id: profeAulaA1.id,
        centro_id: centroA.id,
        ambito: 'aula',
        aula_id: aulaA1.id,
        titulo: 't34-reciente',
        contenido: 't34-anuncio-reciente',
      })
      .select('id, titulo')
      .single()
    if (insErr || !an) throw new Error(`seed t34: ${insErr?.message}`)

    const client = await clientFor(profeAulaA1)
    const { error: updErr } = await client
      .from('anuncios')
      .update({ erroneo: true, titulo: `[anulado] ${an.titulo}` })
      .eq('id', an.id)
    expect(updErr).toBeNull()

    const { data: verify } = await serviceClient
      .from('anuncios')
      .select('erroneo, titulo')
      .eq('id', an.id)
      .single()
    expect(verify?.erroneo).toBe(true)
    expect(verify?.titulo.startsWith('[anulado] ')).toBe(true)

    await serviceClient.from('anuncios').delete().eq('id', an.id)
  })

  it('t35 — autor con anuncio >5 min: UPDATE rechazado (sin cambios)', async () => {
    const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString()
    const { data: an, error: insErr } = await serviceClient
      .from('anuncios')
      .insert({
        autor_id: profeAulaA1.id,
        centro_id: centroA.id,
        ambito: 'aula',
        aula_id: aulaA1.id,
        titulo: 't35-antiguo',
        contenido: 't35-anuncio-antiguo',
        created_at: tenMinAgo,
      })
      .select('id')
      .single()
    if (insErr || !an) throw new Error(`seed t35: ${insErr?.message}`)

    const client = await clientFor(profeAulaA1)
    const { error: updErr } = await client
      .from('anuncios')
      .update({ erroneo: true, titulo: '[anulado] t35-antiguo' })
      .eq('id', an.id)
    expect(updErr).toBeNull()

    const { data: verify } = await serviceClient
      .from('anuncios')
      .select('erroneo, titulo')
      .eq('id', an.id)
      .single()
    expect(verify?.erroneo).toBe(false)
    expect(verify?.titulo).toBe('t35-antiguo')

    await serviceClient.from('anuncios').delete().eq('id', an.id)
  })

  // ───────────────────────────────────────────────────────────────────────
  // F5B Items 1+2: getTutoresParaAdminDireccion bajo RLS real.
  //
  // No introducimos políticas nuevas: la query combina `conversaciones_select` (desde
  // 20270225120000, para admin_familia: la Dirección viva del centro y la familia tutora en él;
  // antes `admin_id = auth.uid()` y `tutor_id = auth.uid()`) con las de F2
  // (`vinculos_familiares.SELECT` para admin del centro del niño).
  // Estos tests garantizan que la composición de policies funciona como
  // espera el `AdminDireccionSplitView`:
  //   - admin solo ve tutores de SU centro.
  //   - admin solo ve hilos `admin_familia` donde es `admin_id`.
  //   - tutor NO puede ejecutar la query (RLS bloquea vínculos cruzados).
  // ───────────────────────────────────────────────────────────────────────
  describe('F5B Items 1+2 — getTutoresParaAdminDireccion bajo RLS', () => {
    it('admin A solo ve tutores con vínculo en su centro (no ve los de centro B)', async () => {
      const client = await clientFor(adminA)
      // Ejecutamos la query mínima que hace el `*Core`: SELECT vínculos.
      // La RLS de `vinculos_familiares` filtra automáticamente por centro
      // del niño vía `es_admin(centro_de_nino)`.
      const { data, error } = await client
        .from('vinculos_familiares')
        .select('usuario_id, nino:ninos!inner(centro_id)')
        .in('tipo_vinculo', ['tutor_legal_principal', 'tutor_legal_secundario', 'autorizado'])
        .is('deleted_at', null)

      expect(error).toBeNull()
      const centrosVistos = new Set((data ?? []).map((v) => v.nino?.centro_id).filter(Boolean))
      expect(centrosVistos.has(centroA.id)).toBe(true)
      expect(centrosVistos.has(centroB.id)).toBe(false)
    })

    it('admin A solo ve conversaciones admin_familia donde es admin_id', async () => {
      // Seed: hilo admin_familia (adminA, tutorConPermisoNinoA1).
      const expiresAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString()
      const { data: conv, error: cErr } = await serviceClient
        .from('conversaciones')
        .insert({
          tipo_conversacion: 'admin_familia',
          admin_id: adminA.id,
          tutor_id: tutorConPermisoNinoA1.id,
          centro_id: centroA.id,
          expires_at: expiresAt,
        })
        .select('id')
        .single()
      if (cErr || !conv) throw new Error(`seed admin_familia: ${cErr?.message}`)

      const client = await clientFor(adminA)
      const { data: visibles, error: vErr } = await client
        .from('conversaciones')
        .select('id, admin_id, tipo_conversacion')
        .eq('tipo_conversacion', 'admin_familia')
        .eq('admin_id', adminA.id)
      expect(vErr).toBeNull()
      expect(visibles?.some((v) => v.id === conv.id)).toBe(true)
      // Todas las visibles tienen admin_id = adminA (defensa RLS).
      expect(visibles?.every((v) => v.admin_id === adminA.id)).toBe(true)

      await serviceClient.from('conversaciones').delete().eq('id', conv.id)
    })

    it('tutor NO puede SELECT vinculos_familiares cruzados (RLS bloquea)', async () => {
      const client = await clientFor(tutorConPermisoNinoA1)
      const { data } = await client
        .from('vinculos_familiares')
        .select('usuario_id, nino_id')
        .in('tipo_vinculo', ['tutor_legal_principal', 'tutor_legal_secundario', 'autorizado'])
        .is('deleted_at', null)
      // El tutor solo ve sus propios vínculos (RLS `vinculos_select`
      // del módulo Core de F2: `usuario_id = auth.uid()` OR admin).
      // El listado completo del centro está oculto.
      for (const v of data ?? []) {
        expect(v.usuario_id).toBe(tutorConPermisoNinoA1.id)
      }
    })
  })
})
