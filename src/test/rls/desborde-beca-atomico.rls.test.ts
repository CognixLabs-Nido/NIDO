import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { Database } from '@/types/db'

import {
  asignarProfeAula,
  asignarRol,
  clientFor,
  createTestAula,
  createTestCentro,
  createTestCurso,
  createTestFamilia,
  createTestUser,
  deleteTestCentro,
  deleteTestUser,
  matricular,
  serviceClient,
  type TestUser,
} from './setup'

/**
 * `resolver_desborde_beca` (`20270226120000`, censo C): el desborde de una beca se resuelve en UNA transacción,
 * reclamarlo y aplicar su efecto. Antes la app lo marcaba resuelto y aplicaba después; si el efecto fallaba y la
 * vuelta atrás también, quedaba «resuelto» sin aplicar y nadie podía reintentarlo.
 *
 * La atomicidad se mide por su cara visible: un reparto que no cuadra (`descuadre`) se rechaza y el desborde sigue
 * PENDIENTE, sin ningún tramo `resto` nuevo. La función es SECURITY INVOKER: quien no ve el desborde por la RLS
 * (`beca_desborde_select`, `es_admin`) recibe `no_existe` (P0002), no un 42501 que lo delate.
 *
 * Un mes por caso (lección de R-5): ninguno hereda el estado del anterior.
 */

const ANIO = 2026
const ESCOLARIDAD = 50000
/** Beca muy por encima de la cuota → desborde garantizado. */
const BECA = 900000

let mesLibre = 2
const siguienteMes = () => ++mesLibre

interface Caso {
  familiaId: string
  ninoId: string
  reciboId: string
  desbordeId: string
  exceso: number
  mes: number
}

describe('resolver_desborde_beca, en una transacción', () => {
  let centro: { id: string }
  let otroCentro: { id: string }
  let curso: { id: string }
  let aula: { id: string }
  let admin: TestUser
  let profe: TestUser
  let adminOtro: TestUser
  let cAdmin: SupabaseClient<Database>
  let cProfe: SupabaseClient<Database>
  let cAdminOtro: SupabaseClient<Database>
  let conceptoId: string

  beforeAll(async () => {
    centro = await createTestCentro('Centro desborde atómico')
    otroCentro = await createTestCentro('Centro desborde atómico (otro)')
    curso = await createTestCurso(centro.id)
    aula = await createTestAula(centro.id, curso.id)
    admin = await createTestUser({ nombre: 'Admin Desborde' })
    profe = await createTestUser({ nombre: 'Profe Desborde' })
    adminOtro = await createTestUser({ nombre: 'Admin Otro Desborde' })
    await asignarRol(admin.id, centro.id, 'admin')
    await asignarRol(profe.id, centro.id, 'profe')
    await asignarProfeAula(profe.id, aula.id, curso.id)
    await asignarRol(adminOtro.id, otroCentro.id, 'admin')
    cAdmin = await clientFor(admin)
    cProfe = await clientFor(profe)
    cAdminOtro = await clientFor(adminOtro)

    const { data, error } = await serviceClient
      .from('conceptos_cobro')
      .insert({
        aplicacion: 'manual',
        centro_id: centro.id,
        nombre: 'Desborde Escolaridad',
        tipo_concepto: 'mensual',
        tipo_valor: 'fijo',
        signo: 1,
        ambito: 'nino',
        importe_centimos: ESCOLARIDAD,
      })
      .select('id')
      .single()
    if (error || !data) throw new Error(`concepto: ${error?.message}`)
    conceptoId = data.id
  })

  afterAll(async () => {
    await serviceClient.from('beca_comedor_transferencia').delete().eq('centro_id', centro.id)
    await serviceClient.from('beca_comedor_desborde').delete().eq('centro_id', centro.id)
    await serviceClient.from('beca_comedor_tramo').delete().eq('centro_id', centro.id)
    await serviceClient.from('cierre_mensual').delete().eq('centro_id', centro.id)
    await serviceClient.from('lineas_recibo').delete().eq('centro_id', centro.id)
    await serviceClient.from('recibos').delete().eq('centro_id', centro.id)
    await serviceClient.from('asignacion_concepto').delete().eq('centro_id', centro.id)
    await serviceClient.from('conceptos_cobro').delete().eq('centro_id', centro.id)
    await deleteTestCentro(centro.id)
    await deleteTestCentro(otroCentro.id)
    for (const u of [admin, profe, adminOtro]) await deleteTestUser(u.id)
  })

  /** Familia con un hijo becado por encima de su cuota → recibo con desborde PENDIENTE (el motor real). */
  async function familiaConDesborde(nombre: string): Promise<Caso> {
    const mes = siguienteMes()
    const familiaId = await createTestFamilia(centro.id)
    const { data: nino, error: errNino } = await serviceClient
      .from('ninos')
      .insert({
        requiere_ambos_firmantes: false,
        centro_id: centro.id,
        familia_id: familiaId,
        nombre,
        primer_apellido: 'Desborde',
        fecha_nacimiento: '2024-03-15',
      })
      .select('id')
      .single()
    if (errNino || !nino) throw new Error(`fixture nino: ${errNino?.message}`)
    await matricular(nino.id, aula.id, curso.id)
    const { error: errAsig } = await serviceClient.from('asignacion_concepto').insert({
      cantidad_default: 1,
      centro_id: centro.id,
      concepto_id: conceptoId,
      nino_id: nino.id,
      origen: 'manual',
    })
    if (errAsig) throw new Error(`fixture asignacion: ${errAsig.message}`)
    const { error: errTramo } = await serviceClient.from('beca_comedor_tramo').insert({
      centro_id: centro.id,
      nino_id: nino.id,
      curso_academico_id: curso.id,
      anio_correspondiente: ANIO,
      mes_correspondiente: mes,
      anio_aplicacion: ANIO,
      mes_aplicacion: mes,
      importe_centimos: BECA,
      estado: 'pendiente',
      origen: 'normal',
    })
    if (errTramo) throw new Error(`fixture tramo: ${errTramo.message}`)
    const { error: errGen } = await cAdmin.rpc('generar_recibos_mes', {
      p_centro_id: centro.id,
      p_anio: ANIO,
      p_mes: mes,
    })
    if (errGen) throw new Error(`generar (mes ${mes}): ${errGen.message}`)
    const { data: d, error } = await serviceClient
      .from('beca_comedor_desborde')
      .select('id, recibo_id, exceso_centimos, estado')
      .eq('centro_id', centro.id)
      .eq('familia_id', familiaId)
      .eq('anio', ANIO)
      .eq('mes', mes)
      .single()
    if (error || !d) throw new Error(`fixture desborde: ${error?.message}`)
    // Premisa de cada caso: el motor dejó un desborde pendiente con exceso.
    expect(d.estado, 'premisa: el desborde nace pendiente').toBe('pendiente')
    expect(d.exceso_centimos, 'premisa: hay exceso').toBeGreaterThan(0)
    return {
      familiaId,
      ninoId: nino.id,
      reciboId: d.recibo_id,
      desbordeId: d.id,
      exceso: d.exceso_centimos,
      mes,
    }
  }

  async function estado(c: Caso) {
    const { data: d } = await serviceClient
      .from('beca_comedor_desborde')
      .select('estado, via, resuelto_por')
      .eq('id', c.desbordeId)
      .single()
    const { count: restos } = await serviceClient
      .from('beca_comedor_tramo')
      .select('id', { count: 'exact', head: true })
      .eq('centro_id', centro.id)
      .eq('origen', 'resto')
      .eq('nino_id', c.ninoId)
      .eq('mes_correspondiente', c.mes)
    const { count: transf } = await serviceClient
      .from('beca_comedor_transferencia')
      .select('id', { count: 'exact', head: true })
      .eq('recibo_id', c.reciboId)
    return { ...d!, restos: restos ?? 0, transf: transf ?? 0 }
  }

  const resto = (c: Caso, importe: number) => [
    { nino_id: c.ninoId, curso_academico_id: curso.id, importe_centimos: importe },
  ]

  it('transferencia: resuelto y con su transferencia, en la misma llamada', async () => {
    const c = await familiaConDesborde('Transf')
    const { data, error } = await cAdmin.rpc('resolver_desborde_beca', {
      p_desborde_id: c.desbordeId,
      p_via: 'transferencia',
      p_restos: [],
    })
    expect(error).toBeNull()
    expect(data).toBe(1)
    const e = await estado(c)
    expect(e).toMatchObject({ estado: 'resuelto', via: 'transferencia', resuelto_por: admin.id })
    expect(e.transf).toBe(1)
  })

  it('diferir con un reparto que cuadra: resuelto vía reducir y el resto escrito', async () => {
    const c = await familiaConDesborde('Difiere')
    const { data, error } = await cAdmin.rpc('resolver_desborde_beca', {
      p_desborde_id: c.desbordeId,
      p_via: 'diferir',
      p_restos: resto(c, c.exceso),
    })
    expect(error).toBeNull()
    expect(data).toBe(1)
    const e = await estado(c)
    expect(e).toMatchObject({ estado: 'resuelto', via: 'reducir' })
    expect(e.restos).toBe(1)
  })

  it('un reparto que no cuadra: descuadre, y NADA cambia (sigue pendiente, sin restos)', async () => {
    const c = await familiaConDesborde('Descuadra')
    const antes = await estado(c)
    expect(antes, 'premisa: pendiente y sin restos').toMatchObject({
      estado: 'pendiente',
      restos: 0,
    })
    const { error } = await cAdmin.rpc('resolver_desborde_beca', {
      p_desborde_id: c.desbordeId,
      p_via: 'diferir',
      p_restos: resto(c, c.exceso - 1),
    })
    expect(error?.code).toBe('P0001')
    expect(error?.hint).toBe('descuadre')
    expect(await estado(c)).toMatchObject({ estado: 'pendiente', via: null, restos: 0, transf: 0 })
  })

  it('ya resuelto: ya_resuelto, sin un segundo efecto', async () => {
    const c = await familiaConDesborde('Dos veces')
    const r1 = await cAdmin.rpc('resolver_desborde_beca', {
      p_desborde_id: c.desbordeId,
      p_via: 'transferencia',
      p_restos: [],
    })
    expect(r1.error, 'premisa: la primera resuelve').toBeNull()
    const { error } = await cAdmin.rpc('resolver_desborde_beca', {
      p_desborde_id: c.desbordeId,
      p_via: 'transferencia',
      p_restos: [],
    })
    expect(error?.hint).toBe('ya_resuelto')
    expect((await estado(c)).transf).toBe(1)
  })

  it('una vía que no existe: via_invalida, y sigue pendiente', async () => {
    const c = await familiaConDesborde('Via')
    const { error } = await cAdmin.rpc('resolver_desborde_beca', {
      p_desborde_id: c.desbordeId,
      p_via: 'reducir',
      p_restos: [],
    })
    expect(error?.hint).toBe('via_invalida')
    expect((await estado(c)).estado).toBe('pendiente')
  })

  it('la profe del centro y la Dirección de otro centro no lo ven: no_existe, y nada cambia', async () => {
    const c = await familiaConDesborde('Ajeno')
    // Premisa: los dos son quien la regla excluye (no son Dirección de este centro), y la admin sí lo ve.
    for (const cli of [cProfe, cAdminOtro]) {
      const { data } = await cli.rpc('es_admin', { p_centro_id: centro.id })
      expect(data, 'premisa: no es Dirección del centro').toBe(false)
    }
    const { data: visto } = await cAdmin
      .from('beca_comedor_desborde')
      .select('id')
      .eq('id', c.desbordeId)
    expect(visto?.length, 'premisa: la admin lo ve').toBe(1)
    for (const cli of [cProfe, cAdminOtro]) {
      const { error } = await cli.rpc('resolver_desborde_beca', {
        p_desborde_id: c.desbordeId,
        p_via: 'transferencia',
        p_restos: [],
      })
      expect(error?.code).toBe('P0002')
      expect(error?.hint).toBe('no_existe')
    }
    expect(await estado(c)).toMatchObject({ estado: 'pendiente', transf: 0 })
  })
})
