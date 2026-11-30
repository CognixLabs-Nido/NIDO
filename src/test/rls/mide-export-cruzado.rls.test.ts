import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { recolectarUsuario } from '@/features/export/lib/recolectar'

import { borrarDocumentosDe, creaDocumento, subeVersion } from './documentos-centro-fixture'
import { firmarFichaDeFixture } from './ficha-para-cerrar'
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

/**
 * MEDICIÓN (rama mide/, no se mergea): qué devuelve HOY el export de una persona (`recolectarUsuario`, la ruta
 * de Dirección `/export/usuario/[id]`) con datos en dos centros, según quién lo pide. Cada sección se cuenta por
 * sus marcas: todo lo de A lleva «MarcaA» y todo lo de B, «MarcaB» (nombres de niño, títulos, versiones, textos).
 * Fixtures ficticios.
 */

let P: TestUser
let X: TestUser // admin de A y admin de B
let Y: TestUser // directora de A y directora de B
let Z: TestUser // directora de A
const ids = { A: '', B: '' }
const ninos = { A: '', B: '' }
const usuarios: string[] = []

/** Los datos de P en el centro m (ya creado, con sus roles de Dirección). */
async function datosEn(m: 'A' | 'B') {
  const c = { id: ids[m] }
  const curso = await createTestCurso(c.id)
  const aula = await createTestAula(c.id, curso.id)
  const n = await createTestNino(c.id, `Niño Marca${m}`)
  ninos[m] = n.id
  await matricular(n.id, aula.id, curso.id)
  await serviceClient
    .from('familias')
    .update({ etiqueta: `Familia Marca${m}` })
    .eq('id', n.familia_id)
  await asignarRol(P.id, c.id, 'tutor_legal')
  await crearVinculo(n.id, P.id, 'tutor_legal_principal', {
    puede_ver_info_medica: true,
    puede_recibir_mensajes: true,
    puede_ver_fotos: true,
    puede_firmar_autorizaciones: true,
  })
  await crearFamiliaTutor(n.familia_id, P.id)
  const ok = (r: { error: { message: string } | null }, que: string) => {
    if (r.error) throw new Error(`${que} ${m}: ${r.error.message}`)
  }
  ok(
    await serviceClient.from('consentimientos').insert({
      usuario_id: P.id,
      nino_id: n.id,
      tipo: 'datos_medicos',
      version: `vMarca${m}`,
    }),
    'consentimiento'
  )
  const conv = await serviceClient
    .from('conversaciones')
    .insert({ centro_id: c.id, nino_id: n.id })
    .select('id')
    .single()
  ok(conv, 'conversación')
  ok(
    await serviceClient
      .from('mensajes')
      .insert({ conversacion_id: conv.data!.id, autor_id: P.id, contenido: `Mensaje Marca${m}` }),
    'mensaje'
  )
  ok(
    await serviceClient.from('ausencias').insert({
      nino_id: n.id,
      fecha_inicio: '2027-01-11',
      fecha_fin: '2027-01-11',
      motivo: 'otro',
      descripcion: `Ausencia Marca${m}`,
      reportada_por: P.id,
    }),
    'ausencia'
  )
  const cita = await serviceClient
    .from('citas')
    .insert({
      centro_id: c.id,
      tipo: 'reunion_familia',
      nino_id: n.id,
      organizador_id: X.id,
      titulo: `Cita Marca${m}`,
      fecha: '2027-01-15',
      hora_inicio: '10:00',
    })
    .select('id')
    .single()
  ok(cita, 'cita')
  ok(
    await serviceClient
      .from('cita_invitados')
      .insert({ cita_id: cita.data!.id, centro_id: c.id, usuario_id: P.id }),
    'invitado'
  )
  ok(
    await serviceClient.from('recordatorios').insert({
      centro_id: c.id,
      destinatario: 'profe_individual',
      usuario_destinatario_id: P.id,
      creado_por: X.id,
      titulo: `Recordatorio Marca${m}`,
    }),
    'recordatorio'
  )
  const texto = `Texto Marca${m}`
  const pl = await serviceClient
    .from('autorizaciones')
    .insert({
      centro_id: c.id,
      tipo: 'recogida',
      es_plantilla: true,
      ambito: 'nino',
      firmantes_requeridos: 'uno_principal',
      titulo: `Plantilla Marca${m}`,
      texto,
      texto_version: 'v1',
      texto_definitivo: true,
      estado: 'publicada',
      creado_por: X.id,
    })
    .select('id')
    .single()
  ok(pl, 'plantilla')
  const inst = await serviceClient
    .from('autorizaciones')
    .insert({
      centro_id: c.id,
      tipo: 'recogida',
      es_plantilla: false,
      plantilla_id: pl.data!.id,
      ambito: 'nino',
      nino_id: n.id,
      firmantes_requeridos: 'uno_principal',
      titulo: `Autorización Marca${m}`,
      texto,
      texto_version: 'v1',
      texto_definitivo: true,
      estado: 'publicada',
      creado_por: P.id,
    })
    .select('id')
    .single()
  ok(inst, 'autorización')
  ok(
    await serviceClient.from('firmas_autorizacion').insert({
      autorizacion_id: inst.data!.id,
      nino_id: n.id,
      firmante_id: P.id,
      rol_firmante: 'tutor_legal_principal',
      decision: 'firmado',
      texto_hash: 'a'.repeat(64),
      texto_version: 'v1',
      nombre_tecleado: `Firma Marca${m}`,
      firma_imagen: '<svg xmlns="http://www.w3.org/2000/svg"/>',
    }),
    'firma'
  )
  const cX = await clientFor(X)
  const doc = await creaDocumento(cX, c.id, `Documento Marca${m}`)
  const version = await subeVersion(cX, c.id, doc, null, `Documento Marca${m}`)
  const firmaDoc = await (
    await clientFor(P)
  ).rpc('firmar_documento_centro', {
    p_version_id: version,
    p_nino_id: n.id,
    p_nombre_tecleado: `Firma Documento Marca${m}`,
    p_firma_imagen: 'data:image/png;base64,AAAA',
    p_ip_address: '203.0.113.7',
    p_user_agent: 'medicion',
  })
  ok(firmaDoc, 'firma de documento')
  firmarFichaDeFixture(n.id, P.id)
}

/** Por cada sección del export: filas y cuántas marcas de A y de B lleva. */
function foto(data: Record<string, unknown>) {
  const out: Record<string, { filas: number | null; A: number; B: number }> = {}
  for (const [k, v] of Object.entries(data)) {
    const s = JSON.stringify(v) ?? ''
    out[k] = {
      filas: Array.isArray(v) ? v.length : null,
      A: s.split('MarcaA').length - 1,
      B: s.split('MarcaB').length - 1,
    }
  }
  return out
}

async function exporta(u: TestUser) {
  const rec = await recolectarUsuario(await clientFor(u), serviceClient, P.id)
  expect(rec, 'premisa: quien exporta alcanza a la persona').not.toBeNull()
  return foto(rec!.data as Record<string, unknown>)
}

beforeAll(async () => {
  ;[P, X, Y, Z] = await Promise.all([
    createTestUser({ nombre: 'Persona Medida' }),
    createTestUser({ nombre: 'Admin de A y B' }),
    createTestUser({ nombre: 'Directora de A y B' }),
    createTestUser({ nombre: 'Directora de A' }),
  ])
  usuarios.push(P.id, X.id, Y.id, Z.id)
  const roles = async (m: 'A' | 'B') => {
    await asignarRol(X.id, ids[m], 'admin')
    await asignarRol(Y.id, ids[m], 'directora')
    if (m === 'A') await asignarRol(Z.id, ids[m], 'directora')
  }
  // Los roles de Dirección van antes que los datos: los documentos los crea la admin del centro.
  ids.A = (await createTestCentro('Centro MarcaA')).id
  ids.B = (await createTestCentro('Centro MarcaB')).id
  await roles('A')
  await roles('B')
  await serviceClient.from('consentimientos').insert({
    usuario_id: P.id,
    tipo: 'privacidad',
    version: 'vCuenta',
  })
  for (const m of ['A', 'B'] as const) await datosEn(m)
}, 300_000)

afterAll(async () => {
  for (const m of ['A', 'B'] as const) {
    if (!ids[m]) continue
    borrarDocumentosDe(ids[m])
    for (const t of ['cita_invitados', 'citas', 'recordatorios'] as const)
      await serviceClient.from(t).delete().eq('centro_id', ids[m])
  }
  await serviceClient.from('mensajes').delete().eq('autor_id', P.id)
  await serviceClient.from('consentimientos').delete().eq('usuario_id', P.id)
  await serviceClient.from('ausencias').delete().eq('reportada_por', P.id)
  await serviceClient.from('firmas_autorizacion').delete().eq('firmante_id', P.id)
  for (const m of ['A', 'B'] as const) if (ids[m]) await deleteTestCentro(ids[m])
  for (const u of usuarios) await deleteTestUser(u)
}, 300_000)

describe('medición: el export de una persona con datos en dos centros, pedido desde A', () => {
  it('cuenta, por sección, lo de A y lo de B, según quién lo pide', async () => {
    const r: Record<string, unknown> = {
      'admin de A y de B': await exporta(X),
      'directora de A y de B': await exporta(Y),
      'directora de A': await exporta(Z),
    }
    // Admin solo de A: se le retira el rol de B.
    const retirado = await serviceClient
      .from('roles_usuario')
      .update({ deleted_at: new Date().toISOString(), deleted_reason: 'salida_centro' })
      .eq('usuario_id', X.id)
      .eq('centro_id', ids.B)
    expect(retirado.error).toBeNull()
    r['admin de A'] = await exporta(X)
    process.stdout.write(`\nMEDIDA-EXPORT ${JSON.stringify(r)}\n`)
    expect(Object.keys(r)).toHaveLength(4)
  })
})
