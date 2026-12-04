import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  anonClient,
  asignarRol,
  clientFor,
  crearFamiliaTutor,
  crearVinculo,
  createTestAula,
  createTestCentro,
  createTestCurso,
  createTestNino,
  createTestUser,
  deleteTestCentro,
  deleteTestUser,
  serviceClient,
  type TestNino,
  type TestUser,
} from '../rls/setup'
import { expectColumnasDecididas } from '../rls/columnas-vivas'

import {
  NO_PERSONALES_FAMILIA_TUTORES,
  PERSONALES_FAMILIA_TUTORES,
  columnas,
  todasA,
} from './columnas-personales'

import { recolectarAdjuntosDe } from '@/features/olvido/lib/fuentes-adjuntos'

/**
 * Cierre del frente de la purga RGPD (`20261015120000`).
 *
 * - Ítem 9: la purga del niño deja `idioma_principal = 'zz'` (no inventa 'es'), y el CHECK solo
 *   admite 'zz' en un niño purgado.
 * - Ítem 10: `_redactar_jsonb` conserva el null de JSON.
 * - Purga del usuario: su perfil en `familia_tutores` (y su copia en audit_log), su foto de
 *   perfil, preferencias y lecturas, los cambios pendientes sobre sus datos de tutor y su
 *   comentario en las citas. Purga del niño: sus cambios pendientes.
 * - Manifiesto de adjuntos: el DNI del tutor por ruta exacta, nunca el del otro tutor.
 * - Familia sin titular: la directora asciende al segundo tutor (`promover_a_titular`).
 * - Auth: la anonimización vacía los metadatos y no deja el email original en las identidades.
 */

const BORRADO = '[borrado]'

describe('Purga RGPD — cierre del frente', () => {
  let centro: { id: string }
  let centroB: { id: string }
  let curso: { id: string }
  let admin: TestUser
  let adminB: TestUser
  const usuarios: TestUser[] = []
  const solicitudes: string[] = []

  const s = randomUUID().slice(0, 8)
  const marca = (campo: string) => `PC-${campo}-${s}`
  const TELEFONO_TUTOR = '+34611222333'
  const NACIMIENTO_TUTOR = '1984-02-29'

  async function nuevoUsuario(nombre: string, rol: 'tutor_legal' | 'admin' | 'profe') {
    const u = await createTestUser({ nombre })
    usuarios.push(u)
    await asignarRol(u.id, centro.id, rol)
    return u
  }

  async function purgar(tipo: 'usuario' | 'nino', id: string) {
    const { data: solicitud, error: sErr } =
      tipo === 'usuario'
        ? await serviceClient.rpc('solicitar_olvido_usuario', {
            p_usuario_id: id,
            p_centro_id: centro.id,
            p_inmediato: true,
          })
        : await serviceClient.rpc('solicitar_olvido_nino', { p_nino_id: id, p_inmediato: true })
    expect(sErr).toBeNull()
    solicitudes.push(solicitud as string)
    const { error } = await serviceClient.rpc('purgar_sujeto_db', {
      p_solicitud_id: solicitud as string,
    })
    expect(error).toBeNull()
  }

  async function encolar(
    ninoId: string,
    entidad: string,
    payload: Record<string, unknown>,
    solicitadoPor: string
  ) {
    const { data, error } = await serviceClient
      .from('cambios_pendientes')
      .insert({
        centro_id: centro.id,
        nino_id: ninoId,
        entidad,
        registro_id: ninoId,
        payload: payload as never,
        solicitado_por: solicitadoPor,
      })
      .select('id')
      .single()
    if (error || !data) throw new Error(`encolar ${entidad}: ${error?.message}`)
    return data.id
  }

  beforeAll(async () => {
    centro = await createTestCentro('Centro Purga Cierre')
    centroB = await createTestCentro('Centro Purga Cierre B')
    curso = await createTestCurso(centro.id)
    await createTestAula(centro.id, curso.id)
    admin = await nuevoUsuario('Admin Purga Cierre', 'admin')
    adminB = await createTestUser({ nombre: 'Admin Purga Cierre B' })
    usuarios.push(adminB)
    await asignarRol(adminB.id, centroB.id, 'admin')
  }, 120_000)

  afterAll(async () => {
    if (solicitudes.length) {
      await serviceClient.from('olvido_solicitudes').delete().in('id', solicitudes)
    }
    await serviceClient.from('cambios_pendientes').delete().eq('centro_id', centro.id)
    await serviceClient.from('citas').delete().eq('centro_id', centro.id)
    await serviceClient.from('anuncios').delete().eq('centro_id', centro.id)
    await deleteTestCentro(centro.id)
    await deleteTestCentro(centroB.id)
    for (const u of usuarios) {
      const { data: objetos } = await serviceClient.storage.from('usuarios-fotos').list(u.id)
      const rutas = (objetos ?? []).map((o) => `${u.id}/${o.name}`)
      if (rutas.length) await serviceClient.storage.from('usuarios-fotos').remove(rutas)
    }
    for (const u of usuarios) {
      await serviceClient.from('preferencias_usuario').delete().eq('usuario_id', u.id)
      await deleteTestUser(u.id)
    }
  }, 120_000)

  describe('ítem 10 — _redactar_jsonb', () => {
    it('un null sigue siendo null; un valor pasa a [borrado]; una clave ausente no aparece', async () => {
      const { data, error } = await serviceClient.rpc('_redactar_jsonb', {
        j: { a: null, b: 'x', c: 1 },
        claves: ['a', 'b', 'z'],
      })
      expect(error).toBeNull()
      expect(data).toEqual({ a: null, b: BORRADO, c: 1 })
    })
  })

  describe('ítem 9 — idioma_principal', () => {
    it('el CHECK no admite zz en un niño vivo, y sí es/en/va', async () => {
      const nino = await createTestNino(centro.id)
      const ok = await serviceClient
        .from('ninos')
        .update({ idioma_principal: 'va' })
        .eq('id', nino.id)
      expect(ok.error).toBeNull()
      const zz = await serviceClient
        .from('ninos')
        .update({ idioma_principal: 'zz' })
        .eq('id', nino.id)
      expect(zz.error?.code).toBe('23514')
    })

    it('la purga del niño deja zz y borra sus cambios pendientes; los de otro niño se quedan', async () => {
      const nino = await createTestNino(centro.id)
      const otro = await createTestNino(centro.id)
      const tutor = await nuevoUsuario('Tutor Purga Cierre Nino', 'tutor_legal')
      await serviceClient.from('ninos').update({ idioma_principal: 'va' }).eq('id', nino.id)
      await encolar(nino.id, 'ninos_familia', { direccion_calle: marca('calle-nino') }, tutor.id)
      await encolar(
        nino.id,
        'datos_tutor_dni',
        { path: `${centro.id}/${nino.id}/${randomUUID()}.pdf` },
        tutor.id
      )
      const delOtro = await encolar(otro.id, 'ninos_familia', { direccion_calle: 'x' }, tutor.id)

      // El DNI pendiente sin aplicar del niño entra en el manifiesto (antes de la purga SQL).
      const adjuntos = await recolectarAdjuntosDe(
        serviceClient,
        { sujeto_tipo: 'nino', sujeto_id: nino.id, centro_id: centro.id },
        true
      )
      expect(adjuntos.get('dni-tutores')).toHaveLength(1)

      await purgar('nino', nino.id)

      const { data: n } = await serviceClient
        .from('ninos')
        .select('idioma_principal, deleted_reason')
        .eq('id', nino.id)
        .single()
      expect(n).toEqual({ idioma_principal: 'zz', deleted_reason: 'purga_rgpd' })
      const { data: cambios } = await serviceClient
        .from('cambios_pendientes')
        .select('id')
        .in('nino_id', [nino.id, otro.id])
      expect((cambios ?? []).map((c) => c.id)).toEqual([delOtro])
    })
  })

  describe('purga del usuario', () => {
    let nino: TestNino
    let tutor: TestUser // titular, el que se purga
    let tutor2: TestUser // segundo tutor, el que se queda
    let profe: TestUser
    let filaTutor: string
    let filaTutor2: string
    let invitadoId: string
    let dniTutor: string
    let dniTutor2: string
    let dniPendiente: string
    let cambioNino: string
    let avatar: string
    let avatarAnterior: string

    beforeAll(async () => {
      nino = await createTestNino(centro.id)
      tutor = await nuevoUsuario('Tutor Purga Cierre', 'tutor_legal')
      tutor2 = await nuevoUsuario('Tutor2 Purga Cierre', 'tutor_legal')
      profe = await nuevoUsuario('Profe Purga Cierre', 'profe')
      await crearVinculo(nino.id, tutor.id, 'tutor_legal_principal')
      await crearVinculo(nino.id, tutor2.id, 'tutor_legal_secundario')
      filaTutor = await crearFamiliaTutor(nino.familia_id, tutor.id, 'titular')
      filaTutor2 = await crearFamiliaTutor(nino.familia_id, tutor2.id, 'segundo_tutor')

      dniTutor = `${centro.id}/${nino.id}/${randomUUID()}.pdf`
      dniTutor2 = `${centro.id}/${nino.id}/${randomUUID()}.pdf`
      dniPendiente = `${centro.id}/${nino.id}/${randomUUID()}.pdf`
      // Perfil con datos marcados. Con una sesión de admin, como en la app: deja auditoría.
      const cAdmin = await clientFor(admin)
      const { error: pErr } = await cAdmin
        .from('familia_tutores')
        .update({
          nombre_completo: marca('nombre'),
          email: `${marca('email')}@correo.test`,
          direccion_calle: marca('calle'),
          direccion_numero: '7',
          direccion_cp: '46001',
          direccion_ciudad: marca('ciudad'),
          // Fase 6: los cinco nuevos, cada uno reconocible en audit_log.
          telefono: TELEFONO_TUTOR,
          fecha_nacimiento: NACIMIENTO_TUTOR,
          dni_numero: marca('dni'),
          estudios: marca('estudios'),
          empresa: marca('empresa'),
        })
        .eq('id', filaTutor)
      expect(pErr).toBeNull()
      await serviceClient
        .from('familia_tutores')
        .update({ dni_documento_path: dniTutor })
        .eq('id', filaTutor)
      await serviceClient
        .from('familia_tutores')
        .update({ nombre_completo: 'Segundo Tutor Queda', dni_documento_path: dniTutor2 })
        .eq('id', filaTutor2)

      // Avatar con el prefijo del usuario: la foto actual (foto_url) y un objeto de una subida
      // anterior que solo encuentra el listado de su carpeta.
      avatar = `${tutor.id}/${randomUUID()}.jpg`
      avatarAnterior = `${tutor.id}/${randomUUID()}.jpg`
      const { error: aErr } = await serviceClient.storage
        .from('usuarios-fotos')
        .upload(avatarAnterior, Buffer.from([0xff, 0xd8, 0xff, 0xe0]), {
          contentType: 'image/jpeg',
        })
      expect(aErr).toBeNull()
      await serviceClient.from('usuarios').update({ foto_url: avatar }).eq('id', tutor.id)
      await serviceClient
        .from('preferencias_usuario')
        .insert({ usuario_id: tutor.id, clave: 'agenda_vista', valor: 'semana' })
      const { data: anuncio } = await serviceClient
        .from('anuncios')
        .insert({
          centro_id: centro.id,
          autor_id: admin.id,
          ambito: 'centro',
          titulo: 'Anuncio Purga Cierre',
          contenido: 'x',
        })
        .select('id')
        .single()
      await serviceClient.from('lectura_anuncio').insert({
        usuario_id: tutor.id,
        anuncio_id: anuncio!.id,
        leido_at: new Date().toISOString(),
      })
      const { data: conv } = await serviceClient
        .from('conversaciones')
        .insert({ nino_id: nino.id, centro_id: centro.id })
        .select('id')
        .single()
      await serviceClient.from('lectura_conversacion').insert({
        usuario_id: tutor.id,
        conversacion_id: conv!.id,
        last_read_at: new Date().toISOString(),
      })
      const { data: cita } = await serviceClient
        .from('citas')
        .insert({
          centro_id: centro.id,
          tipo: 'reunion_familia',
          organizador_id: admin.id,
          nino_id: nino.id,
          titulo: 'Cita Purga Cierre',
          fecha: '2026-11-10',
          hora_inicio: '17:00',
        })
        .select('id')
        .single()
      const { data: inv } = await serviceClient
        .from('cita_invitados')
        .insert({ cita_id: cita!.id, centro_id: centro.id, usuario_id: tutor.id })
        .select('id')
        .single()
      invitadoId = inv!.id
      // El comentario, con su sesión: queda en audit_log con él como actor.
      const cTutor = await clientFor(tutor)
      const { error: cErr } = await cTutor
        .from('cita_invitados')
        .update({ comentario: marca('comentario'), estado: 'aceptado' } as never)
        .eq('id', invitadoId)
      expect(cErr).toBeNull()

      await encolar(nino.id, 'datos_tutor', { email: `${marca('email-cola')}@x.test` }, tutor.id)
      await encolar(nino.id, 'datos_tutor_dni', { path: dniPendiente }, tutor.id)
      cambioNino = await encolar(nino.id, 'ninos_familia', { direccion_calle: 'x' }, tutor.id)
    }, 180_000)

    it('manifiesto: su DNI, su DNI pendiente y su avatar; nunca el DNI del otro tutor', async () => {
      const porBucket = await recolectarAdjuntosDe(
        serviceClient,
        { sujeto_tipo: 'usuario', sujeto_id: tutor.id, centro_id: centro.id },
        true
      )
      expect([...(porBucket.get('dni-tutores') ?? [])].sort()).toEqual(
        [dniTutor, dniPendiente].sort()
      )
      expect(porBucket.get('dni-tutores')).not.toContain(dniTutor2)
      expect([...(porBucket.get('usuarios-fotos') ?? [])].sort()).toEqual(
        [avatar, avatar.replace(/\.jpg$/, '_thumb.jpg'), avatarAnterior].sort()
      )
    })

    it('las columnas de familia_tutores están decididas: personales (se purgan) o no, con su porqué', async () => {
      await expectColumnasDecididas(
        'familia_tutores',
        PERSONALES_FAMILIA_TUTORES,
        NO_PERSONALES_FAMILIA_TUTORES,
        'email'
      )
    })

    it('purga: perfil anonimizado y de baja, ids conservados; el del otro tutor intacto', async () => {
      // Premisa: cada columna personal del perfil tiene valor antes de purgar.
      const { data: antes } = await serviceClient
        .from('familia_tutores')
        .select(columnas(PERSONALES_FAMILIA_TUTORES))
        .eq('id', filaTutor)
        .single()
      for (const c of PERSONALES_FAMILIA_TUTORES) {
        expect((antes as Record<string, unknown> | null)?.[c], `${c} antes`).not.toBeNull()
      }

      await purgar('usuario', tutor.id)

      // La lista se arma en tiempo de ejecución: el parser de tipos de supabase-js no la lee.
      const { data: leida } = await serviceClient
        .from('familia_tutores')
        .select(
          [
            'usuario_id',
            'familia_id',
            'rol_familia',
            'deleted_at',
            ...PERSONALES_FAMILIA_TUTORES,
          ].join(', ')
        )
        .eq('id', filaTutor)
        .single()
      const fila = leida as Record<string, unknown> | null
      expect(fila).toMatchObject({
        usuario_id: tutor.id,
        familia_id: nino.familia_id,
        rol_familia: 'titular',
        ...todasA(PERSONALES_FAMILIA_TUTORES, null),
      })
      expect(fila?.deleted_at).not.toBeNull()

      const { data: otra } = await serviceClient
        .from('familia_tutores')
        .select('nombre_completo, dni_documento_path, deleted_at')
        .eq('id', filaTutor2)
        .single()
      expect(otra).toEqual({
        nombre_completo: 'Segundo Tutor Queda',
        dni_documento_path: dniTutor2,
        deleted_at: null,
      })
    })

    it('su copia en audit_log no conserva el nombre, el email, la dirección, la ruta del DNI ni los cinco datos de la fase 6', async () => {
      const { data } = await serviceClient
        .from('audit_log')
        .select('accion, valores_antes, valores_despues')
        .eq('tabla', 'familia_tutores')
        .eq('registro_id', filaTutor)
      // Premisa: hay auditoría de esa fila (el UPDATE con datos y el de la purga).
      expect((data ?? []).length).toBeGreaterThanOrEqual(2)
      const texto = JSON.stringify(data)
      expect(texto).not.toContain(s)
      expect(texto).not.toContain(dniTutor)
      expect(texto).not.toContain(TELEFONO_TUTOR)
      expect(texto).not.toContain(NACIMIENTO_TUTOR)
    })

    it('su copia en audit_log (usuarios) no conserva la ruta del avatar', async () => {
      const { data } = await serviceClient
        .from('audit_log')
        .select('valores_antes, valores_despues')
        .eq('tabla', 'usuarios')
        .eq('registro_id', tutor.id)
      // Premisa: hay filas con foto_url (el UPDATE que la puso y el de la purga que la quita).
      const conFoto = (data ?? []).filter(
        (f) =>
          (f.valores_antes as Record<string, unknown> | null)?.foto_url !== undefined ||
          (f.valores_despues as Record<string, unknown> | null)?.foto_url !== undefined
      )
      expect(conFoto.length).toBeGreaterThanOrEqual(2)
      expect(JSON.stringify(data)).not.toContain(avatar)
    })

    it('foto de perfil, preferencias y lecturas fuera', async () => {
      const { data: u } = await serviceClient
        .from('usuarios')
        .select('foto_url')
        .eq('id', tutor.id)
        .single()
      expect(u?.foto_url).toBeNull()
      for (const tabla of [
        'preferencias_usuario',
        'lectura_anuncio',
        'lectura_conversacion',
      ] as const) {
        const { data } = await serviceClient
          .from(tabla)
          .select('usuario_id')
          .eq('usuario_id', tutor.id)
        expect(data ?? [], tabla).toHaveLength(0)
      }
    })

    it('cita: su comentario a NULL, en la tabla y en audit_log', async () => {
      const { data: inv } = await serviceClient
        .from('cita_invitados')
        .select('comentario')
        .eq('id', invitadoId)
        .single()
      expect(inv?.comentario).toBeNull()
      const { data: audit } = await serviceClient
        .from('audit_log')
        .select('valores_antes, valores_despues')
        .eq('tabla', 'cita_invitados')
        .eq('registro_id', invitadoId)
      expect((audit ?? []).length).toBeGreaterThan(0)
      expect(JSON.stringify(audit)).not.toContain(marca('comentario'))
    })

    it('cambios pendientes: los de sus datos de tutor, fuera; los del niño que pidió, se quedan', async () => {
      const { data } = await serviceClient
        .from('cambios_pendientes')
        .select('id, entidad')
        .eq('solicitado_por', tutor.id)
        .eq('nino_id', nino.id)
      expect(data).toEqual([{ id: cambioNino, entidad: 'ninos_familia' }])
    })

    describe('familia sin titular: promover_a_titular', () => {
      it('premisa: tras la purga la familia no tiene titular activo', async () => {
        const { data } = await serviceClient
          .from('familia_tutores')
          .select('id')
          .eq('familia_id', nino.familia_id)
          .eq('rol_familia', 'titular')
          .is('deleted_at', null)
        expect(data ?? []).toHaveLength(0)
      })

      it('ni el segundo tutor, ni la profe, ni el admin de otro centro → 42501', async () => {
        for (const u of [tutor2, profe, adminB]) {
          const c = await clientFor(u)
          const { error } = await c.rpc('promover_a_titular', { p_familia_tutor_id: filaTutor2 })
          expect(error?.code, u.email).toBe('42501')
        }
      })

      it('el rol sigue congelado fuera de la RPC: ni el admin lo cambia con un UPDATE', async () => {
        const c = await clientFor(admin)
        const { error } = await c
          .from('familia_tutores')
          .update({ rol_familia: 'titular' })
          .eq('id', filaTutor2)
        expect(error?.code).toBe('42501')
      })

      it('la directora lo asciende: fila y vínculos, con ella como actor en audit_log', async () => {
        const c = await clientFor(admin)
        const { error } = await c.rpc('promover_a_titular', { p_familia_tutor_id: filaTutor2 })
        expect(error).toBeNull()

        const { data: fila } = await serviceClient
          .from('familia_tutores')
          .select('rol_familia')
          .eq('id', filaTutor2)
          .single()
        expect(fila?.rol_familia).toBe('titular')
        const { data: v } = await serviceClient
          .from('vinculos_familiares')
          .select('tipo_vinculo')
          .eq('nino_id', nino.id)
          .eq('usuario_id', tutor2.id)
          .single()
        expect(v?.tipo_vinculo).toBe('tutor_legal_principal')
        const { data: audit } = await serviceClient
          .from('audit_log')
          .select('usuario_id, valores_despues')
          .eq('tabla', 'familia_tutores')
          .eq('registro_id', filaTutor2)
          .eq('accion', 'UPDATE')
        expect(
          (audit ?? []).some(
            (a) =>
              a.usuario_id === admin.id &&
              (a.valores_despues as { rol_familia?: string } | null)?.rol_familia === 'titular'
          )
        ).toBe(true)
      })

      it('con titular ya activo, otra llamada falla (23514) y no cambia nada', async () => {
        const c = await clientFor(admin)
        const { error } = await c.rpc('promover_a_titular', { p_familia_tutor_id: filaTutor2 })
        expect(error?.code).toBe('23514')
      })
    })
  })

  // 20270223120000 (2026-12-02, se revoca la Decisión B para la cuenta): la cuenta de Auth la anonimiza
  // purgar_sujeto_db en su misma transacción, con lo que cambiaba la Admin API (medido en m23).
  describe('auth: la cuenta, anonimizada por purgar_sujeto_db contra el GoTrue real', () => {
    it('email ficticio, metadatos vacíos, bloqueada y sin el email original en las identidades', async () => {
      const u = await nuevoUsuario(marca('nombre-auth'), 'profe')
      const { data: antes } = await serviceClient.auth.admin.getUserById(u.id)
      // Premisa: el nombre está en los metadatos y el email en las identidades.
      expect(antes.user?.user_metadata?.nombre_completo).toBe(marca('nombre-auth'))
      expect(JSON.stringify(antes.user?.identities ?? [])).toContain(u.email)

      await purgar('usuario', u.id)

      const { data: despues, error } = await serviceClient.auth.admin.getUserById(u.id)
      expect(error).toBeNull()
      expect(despues.user?.email).toBe(`borrado+${u.id}@borrado.invalid`)
      expect(new Date(despues.user?.banned_until ?? 0).getTime()).toBeGreaterThan(
        Date.now() + 50 * 365 * 86_400_000
      )
      const meta = despues.user?.user_metadata ?? {}
      expect(Object.values(meta).filter((v) => v !== null && v !== undefined)).toEqual([])
      expect(JSON.stringify(despues.user?.identities ?? [])).not.toContain(u.email)
      expect(JSON.stringify(despues.user ?? {})).not.toContain(marca('nombre-auth'))
    })

    // Es la razón de que el proxy use getUser() y no getClaims() (docs/architecture/auth-proxy.md):
    // tras la purga, el token que el usuario ya tenía sigue siendo un JWT válido.
    it('tras la purga, getUser con el token que ya tenía falla; getClaims lo sigue aceptando', async () => {
      const u = await nuevoUsuario(marca('nombre-token'), 'profe')
      const sesion = await clientFor(u)
      const token = (await sesion.auth.getSession()).data.session?.access_token
      expect(token).toBeTruthy()
      // Premisa: antes de la purga, Auth reconoce el token.
      const previo = await anonClient().auth.getUser(token!)
      expect(previo.error).toBeNull()
      expect(previo.data.user?.id).toBe(u.id)

      await purgar('usuario', u.id)

      const tras = await anonClient().auth.getUser(token!)
      expect(tras.data.user).toBeNull()
      expect(tras.error).not.toBeNull()
      // Lo que vería getClaims: la firma y la caducidad del JWT siguen valiendo.
      const claims = await anonClient().auth.getClaims(token!)
      expect(claims.error).toBeNull()
      expect(claims.data?.claims.sub).toBe(u.id)
    })
  })
})
