import { randomUUID } from 'node:crypto'

import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { Database } from '@/types/db'

import { cursoDeTest } from './curso-de-test'
import {
  asignarRol,
  clientFor,
  createTestAula,
  createTestCentro,
  createTestCurso,
  createTestNino,
  createTestUser,
  deleteTestCentro,
  deleteTestUser,
  matricular,
  serviceClient,
  type TestCentro,
  type TestUser,
} from './setup'

/**
 * La sección 7 de `20270226120000` (decisiones de Jose del 2026-12-03): los siete DEFAULT de la forma (d) que salieron
 * al escribir el guard. Sin DEFAULT, quien no manda la columna falla; aquí, que las funciones que la necesitan la
 * escriben, y lo que escriben:
 *  · `crear_o_anadir_a_familia`: el niño con `requiere_ambos_firmantes = false` escrito («a priori es un tutor»), sin
 *    idioma (NULL, lo confirma el alta) y la familia sin método de pago (NULL, lo pone el mandato o Dirección);
 *  · `proponer_asignaciones`: la asignación con `cantidad_default = 1` escrita;
 *  · `generar_recibos_mes` multiplica por la cantidad que fija Dirección (la decisión «cantidad y valor»).
 * Lo de los mandatos (registrar, presencial, aprobado) lo mide `metodo-pago-familia.rls.test.ts`.
 */
describe('la forma (d), en las funciones', () => {
  let centro: TestCentro
  let aula: { id: string }
  let curso: { id: string }
  let admin: TestUser
  let cAdmin: SupabaseClient<Database>
  const { inicio } = cursoDeTest()
  const ANIO = Number(inicio.slice(0, 4))
  const MES = 10

  beforeAll(async () => {
    centro = await createTestCentro('Centro Forma D Funciones')
    curso = await createTestCurso(centro.id)
    aula = await createTestAula(centro.id, curso.id, 'Aula Forma D')
    admin = await createTestUser({ nombre: 'Admin Forma D' })
    await asignarRol(admin.id, centro.id, 'admin')
    cAdmin = await clientFor(admin)
  })

  afterAll(async () => {
    await serviceClient.from('lineas_recibo').delete().eq('centro_id', centro.id)
    await serviceClient.from('recibos').delete().eq('centro_id', centro.id)
    await serviceClient.from('asignacion_concepto').delete().eq('centro_id', centro.id)
    await serviceClient.from('conceptos_cobro').delete().eq('centro_id', centro.id)
    await deleteTestCentro(centro.id)
    await deleteTestUser(admin.id)
  })

  it('crear_o_anadir_a_familia: un tutor escrito, sin idioma y la familia sin método de pago', async () => {
    const { data, error } = await cAdmin.rpc('crear_o_anadir_a_familia', {
      p_nombre_nino: 'Niño Demo Forma D',
      p_primer_apellido_nino: 'Pruebas',
      p_segundo_apellido_nino: '',
      p_fecha_nacimiento: '2025-03-01',
      p_centro_id: centro.id,
      p_aula_id: aula.id,
      p_tutor_email: `forma-d-${randomUUID().slice(0, 8)}@ejemplo.invalid`,
      p_tutor_nombre_completo: 'Tutora Forma D',
      p_parentesco: 'madre',
      p_descripcion_parentesco: '',
      p_usuario_id: null as unknown as string,
      p_permisos:
        null as unknown as Database['public']['Functions']['crear_o_anadir_a_familia']['Args']['p_permisos'],
    })
    expect(error).toBeNull()
    const ninoId = (data as { nino_id: string }).nino_id
    expect(ninoId, 'premisa: la función creó el niño').toBeTruthy()
    const { data: nino } = await serviceClient
      .from('ninos')
      .select('requiere_ambos_firmantes, idioma_principal, familia_id')
      .eq('id', ninoId)
      .single()
    expect(nino).toMatchObject({ requiere_ambos_firmantes: false, idioma_principal: null })
    const { data: familia } = await serviceClient
      .from('familias')
      .select('metodo_pago, metodo_pago_manual')
      .eq('id', nino!.familia_id)
      .single()
    expect(familia).toEqual({ metodo_pago: null, metodo_pago_manual: false })
  })

  it('proponer_asignaciones escribe la cantidad (1), y el motor multiplica por la que fija Dirección', async () => {
    const { data: concepto, error: errC } = await serviceClient
      .from('conceptos_cobro')
      .insert({
        centro_id: centro.id,
        nombre: 'Forma D Mensual',
        tipo_concepto: 'mensual',
        tipo_valor: 'fijo',
        signo: 1,
        ambito: 'nino',
        aplicacion: 'automatico',
        importe_centimos: 1000,
      })
      .select('id')
      .single()
    if (errC || !concepto) throw new Error(`concepto: ${errC?.message}`)
    const uno = await createTestNino(centro.id, 'Niño Cantidad Uno')
    const dos = await createTestNino(centro.id, 'Niño Cantidad Dos')
    await matricular(uno.id, aula.id, curso.id)
    await matricular(dos.id, aula.id, curso.id)

    const { error: errP } = await cAdmin.rpc('proponer_asignaciones', { p_centro_id: centro.id })
    expect(errP).toBeNull()
    const { data: asig } = await serviceClient
      .from('asignacion_concepto')
      .select('nino_id, cantidad_default')
      .eq('concepto_id', concepto.id)
    expect(asig?.length, 'premisa: una asignación por niño').toBe(2)
    expect(asig!.every((a) => a.cantidad_default === 1)).toBe(true)

    // Dirección fija 2 al segundo (como `fijarCantidadAsignacion`, con su sesión).
    const { error: errU } = await cAdmin
      .from('asignacion_concepto')
      .update({ cantidad_default: 2 })
      .eq('concepto_id', concepto.id)
      .eq('nino_id', dos.id)
    expect(errU).toBeNull()

    const { error: errG } = await cAdmin.rpc('generar_recibos_mes', {
      p_centro_id: centro.id,
      p_anio: ANIO,
      p_mes: MES,
    })
    expect(errG).toBeNull()
    const { data: lineas } = await serviceClient
      .from('lineas_recibo')
      .select('nino_id, cantidad, importe_centimos')
      .eq('concepto_id', concepto.id)
    const de = (id: string) => lineas?.find((l) => l.nino_id === id)
    // Control positivo: con 1, una vez el precio.
    expect(de(uno.id)).toMatchObject({ cantidad: 1, importe_centimos: 1000 })
    expect(de(dos.id)).toMatchObject({ cantidad: 2, importe_centimos: 2000 })
  })
})
