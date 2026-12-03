import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { Database } from '@/types/db'

import {
  recolectarNino,
  recolectarTutor,
  recolectarUsuario,
} from '@/features/export/lib/recolectar'

import { borrarDocumentosDe, creaDocumento, subeVersion } from './documentos-centro-fixture'
import { firmarFichaDeFixture } from './ficha-para-cerrar'
import { borrarMandatos, insertarMandato } from './mandatos-como-postgres'
import {
  asignarRol,
  clientFor,
  createTestAula,
  createTestCentro,
  createTestCurso,
  createTestNino,
  createTestUser,
  crearFamiliaTutor,
  crearVinculo,
  deleteTestCentro,
  deleteTestUser,
  matricular,
  serviceClient,
  type TestUser,
} from './setup'

// La ruta de Dirección (`/export/[tipo]/[id]`): la sesión de quien la pide y el centro elegido (la
// cookie), como en autorizado-lee-solo-lo-suyo. Las demás pruebas llaman a `recolectar*` con su cliente.
const sesion = vi.hoisted(() => ({ actual: null as SupabaseClient<Database> | null }))
const galleta = vi.hoisted(() => ({ valor: null as string | null }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => {
    if (!sesion.actual) throw new Error('test: falta la sesión de quien actúa')
    return sesion.actual
  },
}))
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    getAll: () => [],
    set: () => {},
    get: (name: string) => (galleta.valor ? { name, value: galleta.valor } : undefined),
  }),
}))
vi.mock('next-intl/server', () => ({
  getTranslations: async () =>
    Object.assign((k: string) => k, {
      has: () => true,
      rich: (k: string) => k,
      raw: (k: string) => k,
    }),
}))

const { GET } = await import('@/app/[locale]/export/[tipo]/[id]/route')

/**
 * El export de una persona es del centro desde el que se pide, y la persona entera la reciben ella
 * misma y el superusuario (docs/specs/fallos-leidos-c/decisiones/2026-11-30-el-export-de-una-persona-
 * es-del-centro-desde-el-que-se-pide.md, -el-articulo-15-se-entrega-entero.md, -los-consentimientos-no-cruzan-….md y 2026-12-01-el-
 * consentimiento-de-cuenta-lo-sigue-viendo-direccion.md (que sustituye el criterio del de cuenta) y
 * 2026-12-01-el-export-propio-entrega-las-ausencias-que-reporto.md; migraciones 20270216120000
 * y 20270217120000).
 *
 * La familia de dos centros: P, tutora de un niño en A y de otro en B, con datos en las diez lecturas
 * de su export en los dos; un niño R en A con el que ya no tiene vínculo (lo retiró la Dirección) y de
 * quien P avisó una ausencia y dio un consentimiento; y un consentimiento de cuenta, sin niño. Cada fila
 * con texto lleva su marca única (`MarcaA-ausencia`…): comparar marcas es comparar filas.
 *
 * Lo de HOY es lo que leía el export antes de acotarlo: las mismas lecturas sin centro, con la misma
 * sesión (`hoy()`).
 */

let P: TestUser
let X: TestUser // admin de A y de B
let W: TestUser // admin solo de A, al final (una admin viva por centro: releva a X en A)
let Z: TestUser // directora de A
let S: TestUser // superusuario
let O: TestUser // quien organiza citas y crea recordatorios (personal de los dos centros)
const centros = { A: '', B: '' }
const ninos = { A: '', B: '', R: '' }
// El centro C y su niño Q: P ya no tiene rol vivo allí (la rama del superusuario de la policy).
const enC = { centro: '', nino: '' }
// Un niño purgado de P en cada centro: su consentimiento queda bloqueado y la admin lo consultó.
const purgados = { A: '', B: '' }
// Sus familias (createTestNino: una para cada uno, sin tutores) y lo que la admin leyó de cada uno con motivo.
const familiasPurgadas = { A: '', B: '' }
const vistoConMotivo: Record<'A' | 'B', unknown> = { A: null, B: null }
const cursos = { A: '', B: '' }
const familias = { A: '', B: '' }
const conversaciones = { A: '', B: '' }
const filaTutorB = { id: '' }
const usuarios: string[] = []

const MARCA = /Marca[ABCQR]-[a-z]+/g
const marcas = (v: unknown) => [...new Set(JSON.stringify(v ?? null).match(MARCA) ?? [])].sort()
const filas = (v: unknown) => (Array.isArray(v) ? v.length : 0)

function ok(r: { error: { message: string } | null }, que: string) {
  if (r.error) throw new Error(`${que}: ${r.error.message}`)
}

/** Los datos de P en el centro m (ya creado, con sus roles de Dirección). */
async function datosEn(m: 'A' | 'B') {
  const c = centros[m]
  const curso = await createTestCurso(c)
  cursos[m] = curso.id
  const aula = await createTestAula(c, curso.id)
  const n = await createTestNino(c, `Niño ${m}`)
  ninos[m] = n.id
  familias[m] = n.familia_id
  await matricular(n.id, aula.id, curso.id)
  ok(
    await serviceClient
      .from('familias')
      .update({ etiqueta: `Marca${m}-familia` })
      .eq('id', n.familia_id),
    'familia'
  )
  await asignarRol(P.id, c, 'tutor_legal')
  await crearVinculo(n.id, P.id, 'tutor_legal_principal', {
    puede_ver_info_medica: true,
    puede_recibir_mensajes: true,
    puede_ver_fotos: true,
    puede_firmar_autorizaciones: true,
  })
  await crearFamiliaTutor(n.familia_id, P.id)
  if (m === 'B') {
    const ft = await serviceClient
      .from('familia_tutores')
      .select('id')
      .eq('familia_id', n.familia_id)
      .eq('usuario_id', P.id)
      .single()
    ok(ft, 'fila de tutor')
    filaTutorB.id = ft.data!.id
  }
  ok(
    await serviceClient.from('consentimientos').insert({
      metodo_firma: 'digital',
      usuario_id: P.id,
      nino_id: n.id,
      tipo: 'datos_medicos',
      version: `v-Marca${m}-consentimiento`,
    }),
    'consentimiento'
  )
  const conv = await serviceClient
    .from('conversaciones')
    .insert({ centro_id: c, nino_id: n.id })
    .select('id')
    .single()
  ok(conv, 'conversación')
  conversaciones[m] = conv.data!.id
  ok(
    await serviceClient
      .from('mensajes')
      .insert({ conversacion_id: conv.data!.id, autor_id: P.id, contenido: `Marca${m}-mensaje` }),
    'mensaje'
  )
  // El hilo de Dirección con P (admin_familia), como lo abre abrirConversacionAdminFamilia: X con su
  // sesión, y P escribe con la suya.
  const hilo = await (
    await clientFor(X)
  )
    .from('conversaciones')
    .insert({
      tipo_conversacion: 'admin_familia',
      admin_id: X.id,
      tutor_id: P.id,
      centro_id: c,
      expires_at: new Date(Date.now() + 3 * 864e5).toISOString(),
    })
    .select('id')
    .single()
  ok(hilo, 'hilo de Dirección')
  ok(
    await (await clientFor(P))
      .from('mensajes')
      .insert({ conversacion_id: hilo.data!.id, autor_id: P.id, contenido: `Marca${m}-direccion` }),
    'mensaje a Dirección'
  )
  ok(
    await serviceClient.from('ausencias').insert({
      nino_id: n.id,
      fecha_inicio: '2027-01-11',
      fecha_fin: '2027-01-11',
      motivo: 'otro',
      descripcion: `Marca${m}-ausencia`,
      reportada_por: P.id,
    }),
    'ausencia'
  )
  const cita = await serviceClient
    .from('citas')
    .insert({
      centro_id: c,
      tipo: 'reunion_familia',
      nino_id: n.id,
      organizador_id: O.id,
      titulo: `Marca${m}-cita`,
      fecha: '2027-01-15',
      hora_inicio: '10:00',
    })
    .select('id')
    .single()
  ok(cita, 'cita')
  ok(
    await serviceClient
      .from('cita_invitados')
      .insert({ cita_id: cita.data!.id, centro_id: c, usuario_id: P.id }),
    'invitado'
  )
  ok(
    await serviceClient.from('recordatorios').insert({
      centro_id: c,
      destinatario: 'profe_individual',
      usuario_destinatario_id: P.id,
      creado_por: O.id,
      titulo: `Marca${m}-recordatorio`,
    }),
    'recordatorio'
  )
  const texto = `Texto de la autorización ${m}`
  const pl = await serviceClient
    .from('autorizaciones')
    .insert({
      centro_id: c,
      tipo: 'recogida',
      es_plantilla: true,
      titulo: `Plantilla ${m}`,
      texto,
      texto_version: 'v1',
      texto_definitivo: true,
      estado: 'publicada',
      creado_por: O.id,
    })
    .select('id')
    .single()
  ok(pl, 'plantilla')
  const inst = await serviceClient
    .from('autorizaciones')
    .insert({
      centro_id: c,
      tipo: 'recogida',
      es_plantilla: false,
      plantilla_id: pl.data!.id,
      ambito: 'nino',
      nino_id: n.id,
      firmantes_requeridos: 'uno_principal',
      titulo: `Autorización ${m}`,
      texto,
      texto_version: 'v1',
      texto_definitivo: true,
      estado: 'publicada',
      creado_por: O.id,
    })
    .select('id')
    .single()
  ok(inst, 'autorización')
  ok(
    await serviceClient.from('firmas_autorizacion').insert({
      metodo_firma: 'digital',
      autorizacion_id: inst.data!.id,
      nino_id: n.id,
      firmante_id: P.id,
      rol_firmante: 'tutor_legal_principal',
      decision: 'firmado',
      texto_hash: 'a'.repeat(64),
      texto_version: 'v1',
      nombre_tecleado: `Marca${m}-firma`,
      firma_imagen: '<svg xmlns="http://www.w3.org/2000/svg"/>',
    }),
    'firma'
  )
  // Los documentos los crea la admin del centro (X lo es de los dos).
  const cX = await clientFor(X)
  const doc = await creaDocumento(cX, c, `Documento ${m}`)
  const version = await subeVersion(cX, c, doc, null, `Documento ${m}`)
  ok(
    await (
      await clientFor(P)
    ).rpc('firmar_documento_centro', {
      p_version_id: version,
      p_nino_id: n.id,
      p_nombre_tecleado: `Marca${m}-firmadoc`,
      p_firma_imagen: 'data:image/png;base64,AAAA',
      p_ip_address: '203.0.113.7',
      p_user_agent: 'export-por-centro',
    }),
    'firma de documento'
  )
  firmarFichaDeFixture(n.id, P.id)
}

/**
 * Las nueve secciones que añade la base (`export_datos_sujeto`), una fila de P en cada centro: cada
 * una lleva su filtro de centro, y sin una fila del otro centro su mutación no se distinguiría de
 * «no hay nada». Las que tienen texto llevan su marca.
 */
async function seccionesDeLaBase(m: 'A' | 'B') {
  const c = centros[m]
  ok(
    await serviceClient.from('lectura_conversacion').insert({
      usuario_id: P.id,
      conversacion_id: conversaciones[m],
      last_read_at: new Date().toISOString(),
    }),
    'lectura de conversación'
  )
  const anuncio = await serviceClient
    .from('anuncios')
    .insert({
      centro_id: c,
      autor_id: O.id,
      ambito: 'centro',
      titulo: `Marca${m}-anuncio`,
      contenido: 'x',
    })
    .select('id')
    .single()
  ok(anuncio, 'anuncio')
  ok(
    await serviceClient.from('lectura_anuncio').insert({
      usuario_id: P.id,
      anuncio_id: anuncio.data!.id,
      leido_at: new Date().toISOString(),
    }),
    'lectura de anuncio'
  )
  ok(
    await serviceClient.from('invitaciones').insert({
      email: P.email,
      rol_objetivo: 'tutor_legal',
      centro_id: c,
      nino_id: ninos[m],
      tipo_vinculo: 'tutor_legal_principal',
      expires_at: new Date(Date.now() + 7 * 864e5).toISOString(),
    }),
    'invitación'
  )
  ok(
    await serviceClient.from('lista_espera').insert({
      centro_id: c,
      curso_academico_id: cursos[m],
      nombre_nino: 'Hermano',
      primer_apellido_nino: 'Prueba',
      fecha_nacimiento: '2025-03-15',
      telefono_tutor: '600000000',
      email_tutor: P.email,
      nota: `Marca${m}-lista`,
      posicion: 1,
      tutor_usuario_id: P.id,
    }),
    'lista de espera'
  )
  ok(
    await serviceClient
      .from('export_log')
      .insert({ sujeto_tipo: 'usuario', sujeto_id: P.id, solicitado_por: X.id, centro_id: c }),
    'export anterior'
  )
  ok(
    await serviceClient.from('olvido_solicitudes').insert({
      sujeto_tipo: 'usuario',
      sujeto_id: P.id,
      centro_id: c,
      solicitado_por: P.id,
      estado: 'pendiente',
    }),
    'petición de olvido'
  )
  // Los mandatos no se escriben por la tabla (ni el servicio): el de prueba, presencial v2, entra como
  // `postgres` en la BD efímera del CI (mandatos-como-postgres).
  const mandato = insertarMandato({
    centro_id: c,
    familia_id: familias[m],
    usuario_id: P.id,
    titular: `Marca${m}-mandato`,
    iban_cifrado: '\\x00',
    identificador_mandato: `EXPORT-CENTRO-${m}-${P.id.slice(0, 8)}`,
  })
  if (mandato.error) throw new Error(`mandato: ${mandato.error.message}`)
}

/**
 * El niño Q de C: P fue su tutora (dio su consentimiento) y su rol en C se retiró con la baja del niño.
 * Sin rol vivo de P en C, la Dirección de A o de B no tiene por dónde verlo; el superusuario sí, por su
 * propia rama de la policy, que es la que sostiene el art. 15 de una familia con niños en dos centros.
 */
async function ninoDeUnCentroSinRol() {
  enC.centro = (await createTestCentro('Export por centro C')).id
  enC.nino = (await createTestNino(enC.centro, 'Niño Q')).id
  await asignarRol(P.id, enC.centro, 'tutor_legal')
  ok(
    await serviceClient.from('consentimientos').insert({
      metodo_firma: 'digital',
      usuario_id: P.id,
      nino_id: enC.nino,
      tipo: 'datos_medicos',
      version: 'v-MarcaQ-consentimiento',
    }),
    'consentimiento de Q'
  )
  ok(
    await serviceClient
      .from('roles_usuario')
      .update({ deleted_at: new Date().toISOString(), deleted_reason: 'baja_nino' })
      .eq('usuario_id', P.id)
      .eq('centro_id', enC.centro),
    'retirar el rol de P en C'
  )
}

/**
 * Un niño de P en m, purgado (la purga del olvido, como retencion-bloqueo): el consentimiento que dio P
 * se conserva bloqueado, y X, la admin, lo consulta con motivo (`accesos_datos_bloqueados`). Lo que la
 * base añade de eso al export (`datos_bloqueados`, `consultas_datos_bloqueados`) lleva su filtro de
 * centro. La purga deja el vínculo de P borrado (`purga_rgpd`), que la Dirección sigue viendo.
 */
async function ninoPurgado(m: 'A' | 'B') {
  const n = await createTestNino(centros[m], `Niño purgado ${m}`)
  purgados[m] = n.id
  familiasPurgadas[m] = n.familia_id
  // La etiqueta de su familia (sin la marca: no es un dato de P). Se queda sin nadie al purgarlo
  // (`20270220120000`).
  ok(
    await serviceClient
      .from('familias')
      .update({ etiqueta: `Etiqueta purgada ${m}` })
      .eq('id', n.familia_id),
    'etiqueta de la familia del purgado'
  )
  await crearVinculo(n.id, P.id, 'tutor_legal_principal')
  ok(
    await serviceClient.from('consentimientos').insert({
      metodo_firma: 'digital',
      usuario_id: P.id,
      nino_id: n.id,
      tipo: 'datos_medicos',
      version: 'v-purgado',
    }),
    'consentimiento del niño purgado'
  )
  const sol = await serviceClient.rpc('solicitar_olvido_nino', {
    p_nino_id: n.id,
    p_inmediato: true,
  })
  ok(sol, 'petición de olvido del niño')
  ok(
    await serviceClient.rpc('purgar_sujeto_db', { p_solicitud_id: sol.data as string }),
    'purga del niño'
  )
  const visto = await (
    await clientFor(X)
  ).rpc('ver_datos_bloqueados', {
    p_centro_id: centros[m],
    p_sujeto_tipo: 'nino',
    p_sujeto_id: n.id,
    p_motivo_tipo: 'juzgado',
    p_motivo: 'Oficio 12/2027 del juzgado n.º 3',
  })
  ok(visto, 'consulta de lo bloqueado')
  vistoConMotivo[m] = visto.data
}

/** El niño R de A: P le dio un consentimiento y avisó una ausencia; después se le retiró el vínculo. */
async function ninoRetirado() {
  const n = await createTestNino(centros.A, 'Niño R')
  ninos.R = n.id
  const v = await crearVinculo(n.id, P.id, 'tutor_legal_secundario')
  ok(
    await serviceClient.from('consentimientos').insert({
      metodo_firma: 'digital',
      usuario_id: P.id,
      nino_id: n.id,
      tipo: 'datos_medicos',
      version: 'v-MarcaR-consentimiento',
    }),
    'consentimiento de R'
  )
  ok(
    await serviceClient.from('ausencias').insert({
      nino_id: n.id,
      fecha_inicio: '2027-01-12',
      fecha_fin: '2027-01-12',
      motivo: 'otro',
      descripcion: 'MarcaR-ausencia',
      reportada_por: P.id,
    }),
    'ausencia de R'
  )
  // La del mismo niño que reportó OTRA persona (la profe O): no es de P y no sale en su export.
  ok(
    await serviceClient.from('ausencias').insert({
      nino_id: n.id,
      fecha_inicio: '2027-01-13',
      fecha_fin: '2027-01-13',
      motivo: 'otro',
      descripcion: 'MarcaR-ajena',
      reportada_por: O.id,
    }),
    'ausencia de R de otra persona'
  )
  ok(
    await serviceClient
      .from('vinculos_familiares')
      .update({ deleted_at: new Date().toISOString(), deleted_reason: 'revocacion_familia' })
      .eq('id', v),
    'retirar el vínculo de R'
  )
}

/**
 * Lo que el export de P leía HOY con la sesión de u: las diez lecturas sin centro (antes de
 * 20270216120000), con el texto que lleva la marca de cada fila y el número de filas de las que no
 * llevan texto. El contrapunto de `recolectarUsuario`.
 */
async function hoy(u: TestUser) {
  const c = await clientFor(u)
  const lee = async <T>(
    q: PromiseLike<{ data: T[] | null; error: { message: string } | null }>
  ) => {
    const r = await q
    if (r.error) throw new Error(`hoy: ${r.error.message}`)
    return r.data ?? []
  }
  const contenido = async (
    fn: 'contenido_firmas' | 'contenido_firmas_documentos',
    filas: Array<{ id: string }>
  ) => {
    if (filas.length === 0) return []
    const r = await c.rpc(fn, { p_firma_ids: filas.map((f) => f.id) })
    if (r.error) throw new Error(`hoy: ${fn}: ${r.error.message}`)
    return r.data ?? []
  }
  const vinculos = await lee(
    c.from('vinculos_familiares').select('nino_id, tipo_vinculo').eq('usuario_id', P.id)
  )
  const deSusHijos = vinculos.filter((v) => v.tipo_vinculo !== 'autorizado').map((v) => v.nino_id)
  const or = [`tutor_id.eq.${P.id}`]
  if (deSusHijos.length) or.push(`nino_id.in.(${deSusHijos.join(',')})`)
  const convs = await lee(c.from('conversaciones').select('id').or(or.join(',')))
  const citas = await lee(c.from('cita_invitados').select('cita_id').eq('usuario_id', P.id))
  const titulos = citas.length
    ? await lee(
        serviceClient
          .from('citas')
          .select('titulo')
          .in(
            'id',
            citas.map((x) => x.cita_id)
          )
      )
    : []
  return {
    consentimientos: marcas(
      await lee(c.from('consentimientos').select('version').eq('usuario_id', P.id))
    ),
    vinculos_familiares: vinculos.length,
    conversaciones: convs.length
      ? marcas(
          await lee(
            c
              .from('mensajes')
              .select('contenido')
              .in(
                'conversacion_id',
                convs.map((x) => x.id)
              )
          )
        )
      : [],
    ausencias_reportadas: marcas(
      await lee(c.from('ausencias').select('descripcion').eq('reportada_por', P.id))
    ),
    invitaciones_a_citas: marcas(titulos),
    recordatorios_recibidos: marcas(
      await lee(c.from('recordatorios').select('titulo').eq('usuario_destinatario_id', P.id))
    ),
    // Las dos tablas de firmas son por columnas (20270115130000, 20270125130000): el nombre tecleado
    // sale por su función de contenido, como lo lee el export.
    firmas_realizadas: marcas(
      await contenido(
        'contenido_firmas',
        await lee(c.from('firmas_autorizacion').select('id').eq('firmante_id', P.id))
      )
    ),
    firmas_documentos_realizadas: marcas(
      await contenido(
        'contenido_firmas_documentos',
        await lee(c.from('firmas_documentos_centro').select('id').eq('firmante_id', P.id))
      )
    ),
    firmas_ficha_realizadas: (
      await lee(c.from('firmas_ficha').select('id').eq('firmante_id', P.id))
    ).length,
    roles: (await lee(c.from('roles_usuario').select('id').eq('usuario_id', P.id))).length,
  }
}

/** El export de P, por sección: marcas de las que llevan texto y filas de las que no. */
function porSeccion(data: Record<string, unknown>) {
  return {
    consentimientos: marcas(data.consentimientos),
    vinculos_familiares: filas(data.vinculos_familiares),
    conversaciones: marcas(data.conversaciones),
    ausencias_reportadas: marcas(data.ausencias_reportadas),
    invitaciones_a_citas: marcas(data.invitaciones_a_citas),
    recordatorios_recibidos: marcas(data.recordatorios_recibidos),
    firmas_realizadas: marcas(data.firmas_realizadas),
    firmas_documentos_realizadas: marcas(data.firmas_documentos_realizadas),
    firmas_ficha_realizadas: filas(data.firmas_ficha_realizadas),
    roles: filas(data.roles),
  }
}

/** Las secciones que añade la base, cada una con su filtro de centro (20270216120000). */
const SECCIONES_BASE = [
  'lecturas_conversaciones',
  'lecturas_anuncios',
  'invitaciones',
  'lista_espera_contacto',
  'exportaciones',
  'solicitudes_olvido',
  'perfiles_familia',
  'mandatos_sepa',
  'cobros_familia',
] as const

async function exporta(u: TestUser, centroId: string | null) {
  const rec = await recolectarUsuario(await clientFor(u), serviceClient, P.id, { centroId })
  expect(rec, 'premisa: quien exporta alcanza a la persona').not.toBeNull()
  return rec!.data
}

/**
 * Todo lo que el export desde m tiene con marca, sección por sección (lo que el fixture puso): lo de m;
 * lo del niño R, que es de A (su vínculo retirado no lo saca del alcance); y el consentimiento de cuenta,
 * que no es de ningún centro y sale desde los dos.
 */
const DE = (m: 'A' | 'B') => ({
  consentimientos:
    m === 'A'
      ? ['MarcaA-consentimiento', 'MarcaC-cuenta', 'MarcaR-consentimiento']
      : ['MarcaB-consentimiento', 'MarcaC-cuenta'],
  conversaciones: [`Marca${m}-direccion`, `Marca${m}-mensaje`],
  ausencias_reportadas: m === 'A' ? ['MarcaA-ausencia', 'MarcaR-ausencia'] : ['MarcaB-ausencia'],
  invitaciones_a_citas: [`Marca${m}-cita`],
  recordatorios_recibidos: [`Marca${m}-recordatorio`],
  firmas_realizadas: [`Marca${m}-firma`],
  firmas_documentos_realizadas: [`Marca${m}-firmadoc`],
})

beforeAll(async () => {
  ;[P, X, W, Z, S, O] = await Promise.all([
    createTestUser({ nombre: 'Persona de dos centros' }),
    createTestUser({ nombre: 'Admin de A y B' }),
    createTestUser({ nombre: 'Admin de A' }),
    createTestUser({ nombre: 'Directora de A' }),
    createTestUser({ nombre: 'Superusuario del export' }),
    createTestUser({ nombre: 'Personal de A y B' }),
  ])
  usuarios.push(P.id, X.id, W.id, Z.id, S.id, O.id)
  ok(
    await serviceClient.from('platform_admins').insert({ usuario_id: S.id }),
    'sembrar el superusuario'
  )
  centros.A = (await createTestCentro('Export por centro A')).id
  centros.B = (await createTestCentro('Export por centro B')).id
  // Los roles de Dirección van antes que los datos: los documentos los crea la admin del centro.
  for (const m of ['A', 'B'] as const) {
    await asignarRol(X.id, centros[m], 'admin')
    await asignarRol(O.id, centros[m], 'profe')
  }
  await asignarRol(Z.id, centros.A, 'directora')
  ok(
    await serviceClient.from('consentimientos').insert({
      metodo_firma: 'digital',
      usuario_id: P.id,
      tipo: 'privacidad',
      version: 'v-MarcaC-cuenta',
    }),
    'consentimiento de cuenta'
  )
  for (const m of ['A', 'B'] as const) await datosEn(m)
  await ninoRetirado()
  for (const m of ['A', 'B'] as const) await seccionesDeLaBase(m)
  await ninoDeUnCentroSinRol()
  for (const m of ['A', 'B'] as const) await ninoPurgado(m)
}, 300_000)

afterAll(async () => {
  for (const m of ['A', 'B'] as const) {
    if (!centros[m]) continue
    borrarDocumentosDe(centros[m])
    for (const t of ['cita_invitados', 'citas', 'recordatorios'] as const)
      await serviceClient.from(t).delete().eq('centro_id', centros[m])
  }
  await serviceClient.from('mensajes').delete().eq('autor_id', P.id)
  await serviceClient.from('consentimientos').delete().eq('usuario_id', P.id)
  await serviceClient.from('ausencias').delete().eq('reportada_por', P.id)
  await serviceClient.from('firmas_autorizacion').delete().eq('firmante_id', P.id)
  await serviceClient.from('platform_admins').delete().eq('usuario_id', S.id)
  await serviceClient.from('lectura_conversacion').delete().eq('usuario_id', P.id)
  await serviceClient.from('lectura_anuncio').delete().eq('usuario_id', P.id)
  for (const m of ['A', 'B'] as const) {
    if (!centros[m]) continue
    borrarMandatos('centro_id', centros[m])
    await serviceClient.from('accesos_datos_bloqueados').delete().eq('centro_id', centros[m])
    for (const t of [
      'anuncios',
      'invitaciones',
      'lista_espera',
      'export_log',
      'olvido_solicitudes',
    ] as const)
      await serviceClient.from(t).delete().eq('centro_id', centros[m])
  }
  for (const m of ['A', 'B'] as const) if (centros[m]) await deleteTestCentro(centros[m])
  if (enC.centro) await deleteTestCentro(enC.centro)
  for (const u of usuarios) await deleteTestUser(u)
}, 300_000)

describe('el export de una persona, desde el centro que lo pide', () => {
  it('la admin de A y de B, desde A: todo lo de A y nada de B, sección por sección', async () => {
    const data = await exporta(X, centros.A)
    const s = porSeccion(data)
    for (const [k, v] of Object.entries(DE('A'))) expect(s[k as keyof typeof s], k).toEqual(v)
    // Sin marca: tres vínculos (el del niño de A, el retirado de R y el del niño purgado de A, que la
    // purga deja borrado y la Dirección ve), una firma de la ficha y un rol, los de A.
    expect(s.vinculos_familiares).toBe(3)
    expect(s.firmas_ficha_realizadas).toBe(1)
    expect(s.roles).toBe(1)
    // Y en todo el export, nada de B (lo que añade la base, cobros incluidos).
    expect(JSON.stringify(data)).toContain('MarcaA-familia')
    expect(JSON.stringify(data)).not.toMatch(/MarcaB-/)
  })

  it('la misma admin, desde B: lo de B y nada de A', async () => {
    const data = await exporta(X, centros.B)
    const s = porSeccion(data)
    for (const [k, v] of Object.entries(DE('B'))) expect(s[k as keyof typeof s], k).toEqual(v)
    expect(JSON.stringify(data)).toContain('MarcaB-familia')
    expect(JSON.stringify(data)).not.toMatch(/MarcaA-|MarcaR-/)
  })

  it('las nueve secciones de la base, desde cada centro: la fila de ese centro, ninguna del otro', async () => {
    // Premisa: la persona entera tiene dos de cada una, la de A y la de B.
    const entera = await exporta(P, null)
    for (const k of SECCIONES_BASE) expect(filas(entera[k]), `premisa: ${k}`).toBe(2)
    // Cada sección, aparte (soft): una mutación de un filtro nombra su sección y no tapa las demás.
    for (const m of ['A', 'B'] as const) {
      const data = await exporta(X, centros[m])
      for (const k of SECCIONES_BASE) expect.soft(filas(data[k]), `${k}, desde ${m}`).toBe(1)
    }
  })

  it('lo bloqueado y sus consultas, desde cada centro: lo de ese centro; la persona entera, los dos', async () => {
    const base = async (u: TestUser, centro?: string) => {
      const r = await (
        await clientFor(u)
      ).rpc('export_datos_sujeto', {
        p_sujeto_tipo: 'usuario',
        p_sujeto_id: P.id,
        ...(centro ? { p_centro_id: centro } : {}),
      })
      if (r.error) throw new Error(`export_datos_sujeto: ${r.error.message}`)
      return r.data as Record<string, unknown>
    }
    const bloqueados = (d: Record<string, unknown>) =>
      ((d.datos_bloqueados ?? []) as Array<{ codigo: string; n: number }>).find(
        (x) => x.codigo === 'consentimientos'
      )?.n ?? 0
    // Premisa: la persona entera tiene los dos consentimientos bloqueados y las dos consultas.
    const entera = await base(P)
    expect(bloqueados(entera), 'premisa: datos_bloqueados').toBe(2)
    expect(filas(entera.consultas_datos_bloqueados), 'premisa: consultas').toBe(2)
    for (const m of ['A', 'B'] as const) {
      const data = await base(X, centros[m])
      expect.soft(bloqueados(data), `datos_bloqueados, desde ${m}`).toBe(1)
      expect
        .soft(filas(data.consultas_datos_bloqueados), `consultas_datos_bloqueados, desde ${m}`)
        .toBe(1)
    }
  })

  it('los dos niños purgados, cada uno solo en su familia: la etiqueta, a [borrado] y bajo llave', async () => {
    // Decisión del 2026-12-01 («la aserción en el test, que ya tienes el fixture con dos niños
    // purgados»), con la de 2026-12-02 (bajo llave antes de borrarla). La lectura con motivo es la que
    // ya hizo ninoPurgado: no se añade otra, que cambiaría las consultas del test de arriba.
    for (const m of ['A', 'B'] as const) {
      const { data, error } = await (await clientFor(X))
        .from('familias')
        .select('etiqueta')
        .eq('id', familiasPurgadas[m])
        .single()
      expect(error, `la admin lee la familia de ${m}`).toBeNull()
      expect.soft(data?.etiqueta, `a la vista, ${m}`).toBe('[borrado]')
      const apartados = (vistoConMotivo[m] as { apartados?: Record<string, unknown> } | null)
        ?.apartados
      expect.soft(apartados?.etiqueta_familia, `con motivo, ${m}`).toEqual([
        expect.objectContaining({
          familia_id: familiasPurgadas[m],
          etiqueta: `Etiqueta purgada ${m}`,
        }),
      ])
    }
  })

  it('pedir la persona entera sin ser ella ni el superusuario: la base lo rechaza', async () => {
    await expect(exporta(X, null)).rejects.toThrow(/export_datos_sujeto falló/)
  })

  it('quien no es la admin (la directora) no la exporta, ni con su centro', async () => {
    const rec = await recolectarUsuario(await clientFor(Z), serviceClient, P.id, {
      centroId: centros.A,
    })
    expect(rec).toBeNull()
  })
})

describe('el artículo 15 se entrega entero', () => {
  it('/export/me: la persona recibe todo lo suyo, de sus dos centros: lo de hoy y las ausencias que reportó', async () => {
    const data = await exporta(P, null)
    const antes = await hoy(P)
    // Premisa: hoy le llega lo de A, lo de B, lo del niño R y su consentimiento de cuenta; y con su
    // sesión no ve ninguna de las ausencias que reportó (sin `puede_ver_agenda` en A y B; con R, sin
    // vínculo): `ausencia_select` no mira quién la reportó.
    expect(antes.consentimientos).toEqual(
      [
        'MarcaA-consentimiento',
        'MarcaB-consentimiento',
        'MarcaC-cuenta',
        'MarcaQ-consentimiento',
        'MarcaR-consentimiento',
      ].sort()
    )
    expect(antes.ausencias_reportadas).toEqual([])
    const s = porSeccion(data)
    // Las ausencias que reportó, las tres, leídas en el servidor; la de R de otra persona, no.
    expect(s.ausencias_reportadas).toEqual([
      'MarcaA-ausencia',
      'MarcaB-ausencia',
      'MarcaR-ausencia',
    ])
    // Control positivo: el resto de su export, fila a fila lo de hoy.
    expect({ ...s, ausencias_reportadas: antes.ausencias_reportadas }).toEqual(antes)
    // Lo que añade la base: sus dos familias.
    expect(JSON.stringify(data)).toContain('MarcaA-familia')
    expect(JSON.stringify(data)).toContain('MarcaB-familia')
    // Y las pantallas no cambian: con su sesión sigue sin verlas (la policy no se ha tocado).
    expect((await hoy(P)).ausencias_reportadas).toEqual([])
  })

  it('una ausencia del mismo niño reportada por otra persona no sale en el export de nadie de P', async () => {
    // Premisa: existe, es del niño R y la reportó O.
    const ajena = await serviceClient
      .from('ausencias')
      .select('nino_id, reportada_por')
      .eq('descripcion', 'MarcaR-ajena')
      .single()
    expect(ajena.data).toEqual({ nino_id: ninos.R, reportada_por: O.id })
    for (const [u, centro] of [
      [P, null],
      [S, null],
      [X, centros.A],
    ] as const) {
      const data = await exporta(u, centro)
      expect(porSeccion(data).ausencias_reportadas, u.id).toContain('MarcaR-ausencia')
      expect(JSON.stringify(data), u.id).not.toContain('MarcaR-ajena')
    }
  })

  it('/export/me: sus dos hijos, cada uno en su centro', async () => {
    const cP = await clientFor(P)
    for (const m of ['A', 'B'] as const) {
      const rec = await recolectarNino(cP, serviceClient, ninos[m], { centroId: null })
      expect(rec?.centroId, m).toBe(centros[m])
    }
  })

  it('el superusuario exporta a la persona entera: lo mismo que ella recibe', async () => {
    const delSuper = porSeccion(await exporta(S, null))
    const suyo = porSeccion(await exporta(P, null))
    // Las ausencias suyas, el mismo conjunto para los dos (la diferencia que dejó el test en rojo).
    expect(delSuper.ausencias_reportadas).toEqual([
      'MarcaA-ausencia',
      'MarcaB-ausencia',
      'MarcaR-ausencia',
    ])
    expect(suyo.ausencias_reportadas).toEqual(delSuper.ausencias_reportadas)
    // Y el consentimiento del niño de C, donde ya no tiene rol: le llega al superusuario por su rama.
    expect(delSuper.consentimientos).toContain('MarcaQ-consentimiento')
    // Sus hilos con Dirección, de los dos centros, a los dos (leídos en el servidor: decisión del
    // 2026-12-01). Desde 20270225120000 el superusuario los ve también en pantalla: los hilos son del
    // centro y él es Dirección de todos (decisión de Jose del 2026-12-03, «el superusuario sí los ve»).
    for (const s of [delSuper, suyo])
      expect(s.conversaciones).toEqual(
        ['MarcaA-direccion', 'MarcaA-mensaje', 'MarcaB-direccion', 'MarcaB-mensaje'].sort()
      )
    expect((await hoy(S)).conversaciones).toEqual(delSuper.conversaciones)
    expect(delSuper).toEqual(suyo)
  })
})

describe('el niño y el tutor de otro centro no salen por la puerta de este', () => {
  it('niño de B pedido desde A: no sale; desde B, sí', async () => {
    const cX = await clientFor(X)
    expect(await recolectarNino(cX, serviceClient, ninos.B, { centroId: centros.A })).toBeNull()
    const rpc = await cX.rpc('export_datos_sujeto', {
      p_sujeto_tipo: 'nino',
      p_sujeto_id: ninos.B,
      p_centro_id: centros.A,
    })
    expect(rpc.error?.code).toBe('42501')
    const desdeB = await recolectarNino(cX, serviceClient, ninos.B, { centroId: centros.B })
    expect(desdeB?.centroId).toBe(centros.B)
  })

  it('el niño sin centro: la Dirección, no (22023)', async () => {
    const r = await (
      await clientFor(X)
    ).rpc('export_datos_sujeto', { p_sujeto_tipo: 'nino', p_sujeto_id: ninos.B })
    expect(r.error?.code).toBe('22023')
  })

  it('el tutor de una familia de B pedido desde A: no sale; desde B, sí', async () => {
    const cX = await clientFor(X)
    // La app primero (su segunda defensa): desde A, null. Después la base, directamente: desde A y sin
    // centro, no.
    expect(await recolectarTutor(cX, serviceClient, filaTutorB.id, centros.A)).toBeNull()
    const desdeA = await cX.rpc('export_datos_sujeto', {
      p_sujeto_tipo: 'tutor',
      p_sujeto_id: filaTutorB.id,
      p_centro_id: centros.A,
    })
    expect(desdeA.error?.code).toBe('42501')
    const sinCentro = await cX.rpc('export_datos_sujeto', {
      p_sujeto_tipo: 'tutor',
      p_sujeto_id: filaTutorB.id,
    })
    expect(sinCentro.error?.code).toBe('42501')
    const desdeB = await recolectarTutor(cX, serviceClient, filaTutorB.id, centros.B)
    expect(desdeB?.centroId).toBe(centros.B)
  })
})

describe('los consentimientos no cruzan de centro', () => {
  const ve = async (u: TestUser) =>
    marcas(
      (await (await clientFor(u)).from('consentimientos').select('version').eq('usuario_id', P.id))
        .data
    )

  it('la Dirección de A ve el del niño de A y el de cuenta; el del niño de B, no', async () => {
    const deA = ['MarcaA-consentimiento', 'MarcaC-cuenta', 'MarcaR-consentimiento']
    expect(await ve(Z)).toEqual(deA)
  })

  it('las pantallas (por niño): el de A, sí; el de B, no', async () => {
    const cZ = await clientFor(Z)
    const de = async (nino: string) =>
      (
        await cZ
          .from('consentimientos')
          .select('nino_id')
          .eq('tipo', 'datos_medicos')
          .is('revocado_en', null)
          .in('nino_id', [nino])
      ).data ?? []
    expect(await de(ninos.A)).toHaveLength(1)
    expect(await de(ninos.B)).toHaveLength(0)
  })

  it('el del niño de un centro donde ya no tiene rol (Q, en C): la persona y el superusuario; la Dirección de A y de B, no', async () => {
    // Premisa: P no tiene rol vivo en C (lo tuvo), y el consentimiento es del niño de C.
    const roles = await serviceClient
      .from('roles_usuario')
      .select('deleted_at')
      .eq('usuario_id', P.id)
      .eq('centro_id', enC.centro)
    expect(roles.data?.map((r) => r.deleted_at === null)).toEqual([false])
    expect(await ve(S)).toContain('MarcaQ-consentimiento')
    expect(await ve(P)).toContain('MarcaQ-consentimiento')
    for (const u of [X, Z]) expect(await ve(u)).not.toContain('MarcaQ-consentimiento')
  })

  it('el de cuenta lo ven la propia persona, el superusuario y la Dirección de cada centro suyo', async () => {
    for (const u of [P, S, X, Z]) expect(await ve(u)).toContain('MarcaC-cuenta')
  })
})

/**
 * La ruta de Dirección. Antes del relevo de X en A: con dos centros y sin elegir, X no tiene centro activo.
 */
describe('la ruta del export de una persona', () => {
  async function pide(u: TestUser, centro: string | null, query = '') {
    sesion.actual = await clientFor(u)
    galleta.valor = centro
    const res = await GET(new Request(`http://test.local/es/export/usuario/${P.id}${query}`), {
      params: Promise.resolve({ locale: 'es', tipo: 'usuario', id: P.id }),
    })
    return { status: res.status, texto: res.status === 200 ? '' : await res.text() }
  }

  it('control: la admin de A y de B, con A elegido, la exporta', async () => {
    expect(await pide(X, centros.A)).toEqual({ status: 200, texto: '' })
  })

  it('sin centro elegido (tiene dos), no', async () => {
    expect(await pide(X, null)).toEqual({ status: 403, texto: 'Sin centro elegido' })
  })

  it('la persona entera (?alcance=persona) es solo del superusuario', async () => {
    expect(await pide(X, centros.A, '?alcance=persona')).toEqual({
      status: 403,
      texto: 'No autorizado',
    })
  })

  it('la directora (un solo centro, activo) no exporta a una persona: es de la admin', async () => {
    expect(await pide(Z, null)).toEqual({ status: 403, texto: 'No autorizado' })
  })
})

/**
 * La admin de un solo centro. Va la última: un centro tiene una sola admin viva
 * (`idx_roles_usuario_una_admin_viva`), así que W releva a X en A, como un traspaso, y ningún test
 * de después cuenta con X en A.
 */
describe('la admin de un solo centro', () => {
  beforeAll(async () => {
    const retirado = await serviceClient
      .from('roles_usuario')
      .update({ deleted_at: new Date().toISOString(), deleted_reason: 'traspaso_admin' })
      .eq('usuario_id', X.id)
      .eq('centro_id', centros.A)
      .eq('rol', 'admin')
      .is('deleted_at', null)
      .select('id')
    ok(retirado, 'retirar a X de admin de A')
    expect(retirado.data, 'premisa: X era la admin viva de A').toHaveLength(1)
    await asignarRol(W.id, centros.A, 'admin')
  }, 60_000)

  it('la admin nueva de un solo centro: el export sigue a la pantalla, también el hilo que abrió la anterior', async () => {
    const data = await exporta(W, centros.A)
    const antes = await hoy(W)
    // Premisa: hoy, con su sesión, W ve lo de A, el de cuenta y nada de B (la RLS; el consentimiento
    // del niño de B dejó de verse con 20270217120000: lo cuenta el test de los consentimientos).
    expect(antes.ausencias_reportadas).toEqual(['MarcaA-ausencia', 'MarcaR-ausencia'])
    expect(antes.consentimientos).toEqual([
      'MarcaA-consentimiento',
      'MarcaC-cuenta',
      'MarcaR-consentimiento',
    ])
    // El hilo de P con Dirección de A lo abrió X, que ya no es la admin de A. Es del centro
    // (20270225120000, decisión de Jose del 2026-12-02): W lo ve en pantalla, y el export de Dirección
    // sigue a la pantalla (decisión del 2026-12-02, opción a). Sustituye «el hilo de P con X (que lo
    // abrió) no le llega a W, ni en pantalla ni en el export» (control del #564). Lo de B, no.
    expect(antes.conversaciones).toEqual(['MarcaA-direccion', 'MarcaA-mensaje'])
    expect(porSeccion(data)).toEqual(antes)
  })

  it('pedida desde un centro donde no es la admin de la persona (B): la base lo rechaza', async () => {
    const r = await (
      await clientFor(W)
    ).rpc('export_datos_sujeto', {
      p_sujeto_tipo: 'usuario',
      p_sujeto_id: P.id,
      p_centro_id: centros.B,
    })
    expect(r.error?.code).toBe('42501')
  })

  it('ve el consentimiento del niño de A y el de cuenta; el del niño de B, no', async () => {
    const vistos = marcas(
      (await (await clientFor(W)).from('consentimientos').select('version').eq('usuario_id', P.id))
        .data
    )
    expect(vistos).toEqual(['MarcaA-consentimiento', 'MarcaC-cuenta', 'MarcaR-consentimiento'])
  })
})
