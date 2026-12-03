import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { Database } from '@/types/db'

import { consultaBase } from './columnas-vivas'
import {
  anonClient,
  asignarProfeAula,
  asignarRol,
  clientFor,
  createTestAula,
  createTestCentro,
  createTestCurso,
  createTestFamilia,
  createTestNino,
  createTestUser,
  crearVinculo,
  deleteTestCentro,
  deleteTestUser,
  matricular,
  serviceClient,
  FECHA_INCORPORACION_DE_TEST,
} from './setup'

/**
 * D11 (decisión del 2026-11-30, `docs/specs/fallos-leidos-c/decisiones/2026-11-30-d11-de-cerrar-curso-se-mide.md`):
 * la pantalla de pasar de curso lee los niños activos por `ninos_activos_del_curso`, que mira una sola vez que
 * quien llama es Dirección del centro, en vez de con la sesión (la policy de `ninos` fila a fila pasaba del límite
 * de 8 s con un centro grande). Predicciones, escritas antes: ~/nido-logs/19/d11/PREDICCION.md (D1, D2).
 *
 * Las sesiones son reales (la Dirección, una profe del aula, un tutor legal y la Dirección de otro centro). Los
 * niños y sus matrículas se montan con el servicio, como en `cerrar-curso-completo.rls.test.ts`.
 */

type Cliente = SupabaseClient<Database>
let centro: string
let otroCentro: string
let curso: string
let aula: string
const ids: Record<'k1' | 'k2' | 'kBaja' | 'kBorrado', string> = {} as never
const usuarios: string[] = []
/** Los centros del volumen de D4. */
const vecinos: string[] = []
const c = {} as Record<'direccion' | 'profe' | 'tutor' | 'otraDireccion', Cliente>

beforeAll(async () => {
  centro = (await createTestCentro('Centro Activos Curso')).id
  otroCentro = (await createTestCentro('Otro Centro Activos Curso')).id
  curso = (await createTestCurso(centro, 'activo')).id
  aula = (await createTestAula(centro, curso, 'Aula Activos')).id

  for (const k of ['k1', 'k2', 'kBaja', 'kBorrado'] as const) {
    ids[k] = (await createTestNino(centro, `Niño Demo ${k}`)).id
    await matricular(ids[k], aula, curso)
  }
  const { error: errBaja } = await serviceClient
    .from('matriculas')
    .update({ estado: 'baja', fecha_baja: (await fechaAlta(ids.kBaja)) as string })
    .eq('nino_id', ids.kBaja)
  expect(errBaja).toBeNull()
  const { error: errBorrado } = await serviceClient
    .from('ninos')
    .update({ deleted_at: new Date().toISOString(), deleted_reason: 'baja_nino' })
    .eq('id', ids.kBorrado)
  expect(errBorrado).toBeNull()

  const direccion = await createTestUser({ nombre: 'Directora Activos' })
  const profe = await createTestUser({ nombre: 'Profe Activos' })
  const tutor = await createTestUser({ nombre: 'Tutor Activos' })
  const otra = await createTestUser({ nombre: 'Directora Otro Activos' })
  usuarios.push(direccion.id, profe.id, tutor.id, otra.id)
  await asignarRol(direccion.id, centro, 'admin')
  await asignarRol(profe.id, centro, 'profe')
  await asignarProfeAula(profe.id, aula, curso)
  await asignarRol(tutor.id, centro, 'tutor_legal')
  await crearVinculo(ids.k1, tutor.id, 'tutor_legal_principal')
  await asignarRol(otra.id, otroCentro, 'admin')
  c.direccion = await clientFor(direccion)
  c.profe = await clientFor(profe)
  c.tutor = await clientFor(tutor)
  c.otraDireccion = await clientFor(otra)
}, 120_000)

afterAll(async () => {
  for (const v of vecinos) await deleteTestCentro(v)
  // El volumen de D4 no se queda en la BD del shard para los ficheros siguientes (hasta el 2026-12-01 se quedaba:
  // deleteTestCentro fallaba en silencio con 300 niños).
  if (vecinos.length > 0) {
    const quedan = consultaBase(
      `SELECT count(*) FROM public.ninos WHERE centro_id IN (${vecinos.map((v) => `'${v}'`).join(',')});`
    )
    if (quedan !== '0') throw new Error(`el volumen de D4 no se borró: quedan ${quedan} niños`)
  }
  await deleteTestCentro(centro)
  await deleteTestCentro(otroCentro)
  for (const u of usuarios) await deleteTestUser(u)
}, 300_000)

async function fechaAlta(nino: string) {
  const { data } = await serviceClient
    .from('matriculas')
    .select('fecha_alta')
    .eq('nino_id', nino)
    .single()
  return data?.fecha_alta
}

/** La lectura de antes, con la sesión: la consulta que hacía la pantalla, con el mismo filtro del niño borrado. */
async function lecturaConSesion(cliente: Cliente) {
  const { data, error } = await cliente
    .from('matriculas')
    .select('aula_id, nino:ninos!inner(id, nombre, apellidos, fecha_nacimiento, deleted_at)')
    .eq('curso_academico_id', curso)
    .eq('estado', 'activa')
    .is('fecha_baja', null)
    .is('deleted_at', null)
  expect(error).toBeNull()
  return (
    (data ?? []) as unknown as Array<{
      aula_id: string
      nino: {
        id: string
        nombre: string
        apellidos: string | null
        fecha_nacimiento: string | null
        deleted_at: string | null
      } | null
    }>
  )
    .filter((r) => r.nino && r.nino.deleted_at === null)
    .map((r) => [
      r.nino!.id,
      r.nino!.nombre,
      r.nino!.apellidos,
      r.nino!.fecha_nacimiento,
      r.aula_id,
    ])
    .sort()
}

describe('ninos_activos_del_curso', () => {
  it('D1: a Dirección le devuelve lo mismo que la lectura con su sesión (sin bajas ni borrados)', async () => {
    const antes = await lecturaConSesion(c.direccion)
    expect(
      antes.map((f) => f[0]).sort(),
      'premisa: la lectura de antes da k1 y k2, y no la baja ni el borrado'
    ).toEqual([ids.k1, ids.k2].sort())
    const { data, error } = await c.direccion.rpc('ninos_activos_del_curso', { p_curso_id: curso })
    expect(error).toBeNull()
    const ahora = (data ?? [])
      .map((r) => [r.nino_id, r.nombre, r.apellidos, r.fecha_nacimiento, r.aula_origen_id])
      .sort()
    expect(ahora).toEqual(antes)
  })

  it('D2: la profe del aula, un tutor legal, la Dirección de otro centro y anon reciben 42501', async () => {
    const { data: esProfe } = await c.profe.rpc('es_profe_de_nino', { p_nino_id: ids.k1 })
    const { data: esTutor } = await c.tutor.rpc('es_tutor_de', { p_nino_id: ids.k1 })
    const { data: otraEsAdmin } = await c.otraDireccion.rpc('es_admin', { p_centro_id: otroCentro })
    const { data: otraEsAdminAqui } = await c.otraDireccion.rpc('es_admin', { p_centro_id: centro })
    expect(
      { esProfe, esTutor, otraEsAdmin, otraEsAdminAqui },
      'premisa: cada uno es quien dice'
    ).toEqual({ esProfe: true, esTutor: true, otraEsAdmin: true, otraEsAdminAqui: false })

    const medida: Record<string, string | null> = {}
    for (const [quien, cliente] of [
      ['profe', c.profe],
      ['tutor', c.tutor],
      ['otraDireccion', c.otraDireccion],
      ['anon', anonClient()],
    ] as const) {
      const { data, error } = await cliente.rpc('ninos_activos_del_curso', { p_curso_id: curso })
      medida[quien] = error?.code ?? `sin error, ${data?.length ?? 0} filas`
    }
    expect(medida).toEqual({
      profe: '42501',
      tutor: '42501',
      otraDireccion: '42501',
      anon: '42501',
    })
  })

  it('D2b: Dirección con un curso que no existe recibe 42501', async () => {
    const { error } = await c.direccion.rpc('ninos_activos_del_curso', {
      p_curso_id: '00000000-0000-4000-8000-000000000000',
    })
    expect(error?.code).toBe('42501')
  })

  it('D3: idx_matriculas_curso existe como lo dejó la migración', () => {
    // Solo el catálogo. Que el plan de la lectura lo use lo afirma D4.
    expect(consultaBase(`SELECT pg_get_indexdef('public.idx_matriculas_curso'::regclass);`)).toBe(
      'CREATE INDEX idx_matriculas_curso ON public.matriculas USING btree (curso_academico_id) WHERE ((fecha_baja IS NULL) AND (deleted_at IS NULL))'
    )
  })

  it('D4: el plan de la lectura de la función no recorre entera ninguna de sus dos tablas', async () => {
    // Decisión del 2026-12-01 (`2026-12-01-d11-v3-es-el-arreglo-y-el-plan-se-defiende-con-test.md`). Medido: sin un
    // índice por curso, el planificador lee matriculas ENTERA y la lectura crece con la base de todos los centros.
    // La consulta es la del cuerpo VIVO de la función (auto_explain está prohibido para postgres en Supabase): si
    // alguien la reescribe, se planifica la nueva.
    // Es el test permanente de «ninguna tabla se recorre entera» A SU VOLUMEN (decisión del 2026-12-02,
    // `2026-12-02-d11-d4-es-el-test-permanente-de-ninguna-tabla-entera.md`). Sus controles: sin el índice, rojo por el
    // plan (y D3); con la consulta reescrita conservando el índice (`::text`), el ÚNICO rojo es este. Su límite: no
    // demuestra la planitud a 50 000; eso lo respaldan las mediciones de la decisión. Se pregunta lo que elige el planificador, sin tocar ningún
    // `enable_*`. No mide tiempos. Solo en la BD efímera.
    // El test monta su volumen: 10 centros de 300 matrículas activas, cada uno en su curso, por el servicio. En una
    // tabla de 5 filas todos los caminos cuestan lo mismo y el planificador desempata a capricho (medido en d4plan).
    for (let v = 0; v < 10; v++) {
      const vc = (await createTestCentro('Centro Volumen D4')).id
      vecinos.push(vc)
      const vcurso = (await createTestCurso(vc, 'activo')).id
      const vaula = (await createTestAula(vc, vcurso)).id
      const fam = await createTestFamilia(vc)
      const { data, error } = await serviceClient
        .from('ninos')
        .insert(
          Array.from({ length: 300 }, (_, k) => ({
            requiere_ambos_firmantes: false,
            centro_id: vc,
            familia_id: fam,
            nombre: `Niño Volumen ${k}`,
            primer_apellido: 'Demo D4',
            fecha_nacimiento: '2024-03-15',
            fecha_incorporacion: FECHA_INCORPORACION_DE_TEST,
          }))
        )
        .select('id')
      if (error || !data) throw new Error(`volumen, niños: ${error?.message}`)
      const m = await serviceClient
        .from('matriculas')
        .insert(
          data.map((d) => ({
            estado: 'activa',
            nino_id: d.id,
            aula_id: vaula,
            curso_academico_id: vcurso,
          }))
        )
      if (m.error) throw new Error(`volumen, matrículas: ${m.error.message}`)
    }
    // POR QUÉ ESTE ANALYZE, y por qué no es «por si acaso» (decisiones del 2026-12-01,
    // `2026-12-01-d11-d4-analiza-matriculas-y-se-mide-que-no-tapa-el-canario.md` y `2026-12-01-d11-v5b-es-el-arreglo.md`):
    // el objeto de D4 ES el plan, y un plan solo es determinista si las estadísticas describen las tablas. Sin él, las
    // de matriculas y ninos eran las de unas tablas casi vacías con miles de filas dentro, y el planificador, que las
    // cree de 1 fila, desempata a capricho (medido: D4 v3 y la ronda 2, con el mismo código rojo y verde). Ese estado
    // solo lo produce la base del CI y no lo cubre ningún índice (d11h, d11i). Las dos tablas de la lectura, nada más.
    // La regla del 30-11, «nada de ANALYZE en el test», protegía a D11 de cerrar-curso-completo de que se le tapara su
    // defecto: leer los niños activos con la sesión. Ese defecto ya no está en el código (la lectura va por
    // ninos_activos_del_curso, y en pasar-de-curso ninguna lectura con la sesión embebe ninos), así que no hay nada
    // que tapar. Quien añada un ANALYZE en otro test, que mire antes si tapa algo.
    consultaBase(`ANALYZE public.matriculas; ANALYZE public.ninos;`)
    // Premisa: el planificador tiene delante una tabla donde elegir significa algo.
    expect(
      Number(consultaBase(`SELECT count(*) FROM public.matriculas;`)),
      'premisa: matriculas con volumen'
    ).toBeGreaterThanOrEqual(3000)

    const cuerpo = consultaBase(
      `SELECT prosrc FROM pg_proc WHERE oid = 'public.ninos_activos_del_curso(uuid)'::regprocedure;`
    )
    const consulta = /RETURN QUERY\s+([\s\S]*?);\s*END/.exec(cuerpo)?.[1] ?? ''
    // Premisa: la lectura sale del cuerpo vivo, lee matriculas y depende del curso y del centro.
    expect(consulta, 'premisa: el RETURN QUERY del cuerpo vivo').toMatch(/public\.matriculas/)
    expect(consulta).toMatch(/\bp_curso_id\b/)
    expect(consulta).toMatch(/\bv_centro\b/)
    const parametrizada = consulta
      .replace(/\bp_curso_id\b/g, () => '$1')
      .replace(/\bv_centro\b/g, () => '$2')
    const centroDelCurso = consultaBase(
      `SELECT centro_id FROM public.cursos_academicos WHERE id = '${curso}';`
    )

    type Nodo = {
      'Node Type': string
      'Relation Name'?: string
      'Index Name'?: string
      'Index Cond'?: string
      Plans?: Nodo[]
    }
    const primeraColumna = (indice: string) =>
      consultaBase(`SELECT a.attname FROM pg_index i
  JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = i.indkey[0]
 WHERE i.indexrelid = 'public.${indice}'::regclass;`)
    // «Plano» (decisión del 2026-12-01): cada entrada en matriculas y en ninos va por un índice con una condición de
    // igualdad sobre SU PRIMERA columna, así que lee lo que esa clave acota y no la tabla ni el índice enteros. No
    // vale un recorrido entero de idx_matriculas_curso con el curso como filtro (MQ1c, `::text`, salía verde con el
    // D4 que solo miraba la primera columna), ni idx_matricula_activa_unica con el curso sobre su 2.ª columna (D4 v3).
    // Vale el curso (`curso_academico_id = $1`), y también el plan genérico medido en d11g y en la cabeza 4eca19da:
    // ninos por idx_ninos_centro (`centro_id = $2`) y, niño a niño, matriculas por idx_matriculas_nino
    // (`nino_id = n.id`), que lee lo del centro y no crece con la base.
    const acotada = (n: Nodo): string => {
      const t = n['Node Type']
      if (t === 'BitmapAnd') {
        const hijos = (n.Plans ?? []).map(acotada)
        return `BitmapAnd [${hijos.join(', ')}]${hijos.some((h) => h.endsWith(' ✓')) ? ' ✓' : ''}`
      }
      if (t === 'BitmapOr') {
        const hijos = (n.Plans ?? []).map(acotada)
        return `BitmapOr [${hijos.join(', ')}]${hijos.every((h) => h.endsWith(' ✓')) ? ' ✓' : ''}`
      }
      if (t === 'Index Scan' || t === 'Index Only Scan' || t === 'Bitmap Index Scan') {
        const indice = n['Index Name']!
        const cond = n['Index Cond'] ?? '(sin condición)'
        const col = primeraColumna(indice)
        const ok = new RegExp(`(^|[(\\s])${col} = `).test(cond)
        return `${t} ${indice} ${cond}${ok ? ' ✓' : ''}`
      }
      return t
    }
    for (const modo of ['force_generic_plan', 'force_custom_plan']) {
      const json = consultaBase(`BEGIN;
SET LOCAL plan_cache_mode = ${modo};
PREPARE d4_lectura(uuid, uuid) AS ${parametrizada};
EXPLAIN (FORMAT JSON) EXECUTE d4_lectura('${curso}', '${centroDelCurso}');
ROLLBACK;`)
      const raiz = (JSON.parse(json) as Array<{ Plan: Nodo }>)[0]!.Plan
      // Cada entrada en las dos tablas: un Index Scan o Index Only Scan, o un Bitmap Heap Scan con su árbol de
      // Bitmap Index Scan debajo (que no lleva la relación); cualquier otra cosa (Seq Scan) no está acotada.
      const entradas: string[] = []
      const recorre = (n: Nodo) => {
        const rel = n['Relation Name']
        if (rel === 'matriculas' || rel === 'ninos')
          entradas.push(
            `${rel}: ` +
              (n['Node Type'] === 'Bitmap Heap Scan'
                ? `Bitmap Heap Scan ← ${(n.Plans ?? []).map(acotada).join(', ')}`
                : acotada(n))
          )
        for (const h of n.Plans ?? []) recorre(h)
      }
      recorre(raiz)
      for (const rel of ['matriculas', 'ninos'])
        expect(
          entradas.some((e) => e.startsWith(`${rel}: `)),
          `${modo}: el plan entra en ${rel}`
        ).toBe(true)
      expect(
        entradas.filter((e) => !e.endsWith(' ✓')),
        `${modo}: cada entrada en matriculas y ninos, por igualdad sobre la primera columna de su índice; entradas: ${entradas.join('; ')}`
      ).toEqual([])
    }
  }, 180_000)
})
