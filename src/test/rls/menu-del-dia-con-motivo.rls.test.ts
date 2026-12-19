import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { Database } from '@/types/db'

import { comoPostgres } from './documentos-centro-fixture'
import {
  anonClient,
  asignarRol,
  clientFor,
  createTestCentro,
  createTestUser,
  deleteTestCentro,
  deleteTestUser,
  serviceClient,
  type TestUser,
} from './setup'

/**
 * `menu_del_dia_con_motivo` (`20270303120000`; decisiones del 2026-12-19 en
 * `docs/specs/fallos-leidos-c/decisiones/`): el menú de un día y, si no lo hay, por qué, en UNA respuesta. Lo que
 * cierra: con la plantilla negada por la RLS a quien sí es del centro, la app leía vacío y pintaba «no se ha
 * publicado el menú». Aquí se le niega de verdad (una política RESTRICTIVE que se quita al acabar) y la función
 * tiene que seguir diciendo «día sin menú». Cada test afirma antes su premisa (CLAUDE.md, norma 13).
 *
 *   X: plantilla publicada de marzo de 2027 con menú el día 9 y sin menú el 10; una en borrador de abril.
 *   Y: otro centro.
 *   PX profesora de X, AX admin de X, PY profesora de Y.
 */

type Cliente = SupabaseClient<Database>
const DIA_CON_MENU = '2027-03-09'
const DIA_SIN_MENU = '2027-03-10'
const MES_SIN_PLANTILLA = '2027-05-12'
const MES_EN_BORRADOR = '2027-04-14'
const POLITICAS_NIEGAN = ['plantillas_menu_mensual', 'menu_dia']

describe('menu_del_dia_con_motivo: una sola respuesta, sin pasar por la RLS', () => {
  let x: { id: string }
  let y: { id: string }
  let px: TestUser
  let ax: TestUser
  let py: TestUser
  let plantilla: string
  let menuId: string
  const cli: Record<string, Cliente> = {}

  const motivo = (c: Cliente, centro: string, fecha: string) =>
    c.rpc('menu_del_dia_con_motivo', { p_centro_id: centro, p_fecha: fecha })

  beforeAll(async () => {
    x = await createTestCentro('Centro Menu Motivo X')
    y = await createTestCentro('Centro Menu Motivo Y')
    ;[px, ax, py] = await Promise.all(
      ['Profe X', 'Admin X', 'Profe Y'].map((n) => createTestUser({ nombre: `${n} Demo Menu` }))
    )
    await asignarRol(px.id, x.id, 'profe')
    await asignarRol(ax.id, x.id, 'admin')
    await asignarRol(py.id, y.id, 'profe')
    const p = await serviceClient
      .from('plantillas_menu_mensual')
      .insert({ centro_id: x.id, mes: 3, anio: 2027, estado: 'publicada', creada_por: ax.id })
      .select('id')
      .single()
    if (p.error || !p.data) throw new Error(`plantilla: ${p.error?.message}`)
    plantilla = p.data.id
    const b = await serviceClient
      .from('plantillas_menu_mensual')
      .insert({ centro_id: x.id, mes: 4, anio: 2027, estado: 'borrador', creada_por: ax.id })
      .select('id')
      .single()
    if (b.error || !b.data) throw new Error(`borrador: ${b.error?.message}`)
    const m = await serviceClient
      .from('menu_dia')
      .insert({ plantilla_id: plantilla, fecha: DIA_CON_MENU, comida_primero: 'Lentejas demo' })
      .select('id')
      .single()
    if (m.error || !m.data) throw new Error(`menu_dia: ${m.error?.message}`)
    menuId = m.data.id
    const b2 = await serviceClient
      .from('menu_dia')
      .insert({ plantilla_id: b.data.id, fecha: MES_EN_BORRADOR })
    if (b2.error) throw new Error(`menu_dia del borrador: ${b2.error.message}`)
    cli.px = await clientFor(px)
    cli.ax = await clientFor(ax)
    cli.py = await clientFor(py)
  })

  afterAll(async () => {
    quitarNegacion()
    for (const u of [px, ax, py]) if (u) await deleteTestUser(u.id)
    for (const c of [x, y]) if (c) await deleteTestCentro(c.id)
  })

  function quitarNegacion() {
    comoPostgres(
      POLITICAS_NIEGAN.map(
        (t) => `DROP POLICY IF EXISTS zz_test_niega_lectura ON public.${t};`
      ).join('\n')
    )
  }

  it('la profesora del centro: el menú, «día sin menú» y «sin plantilla publicada», cada uno el suyo', async () => {
    // Premisa: PX es del centro (la misma comprobación que la función).
    const { data: pertenece } = await cli.px.rpc('pertenece_a_centro', { p_centro_id: x.id })
    expect(pertenece).toBe(true)

    const con = await motivo(cli.px, x.id, DIA_CON_MENU)
    expect(con.error).toBeNull()
    expect(con.data).toMatchObject({
      motivo: 'menu',
      menu: { id: menuId, fecha: DIA_CON_MENU, comida_primero: 'Lentejas demo' },
    })
    expect(await motivo(cli.px, x.id, DIA_SIN_MENU)).toMatchObject({
      error: null,
      data: { motivo: 'dia_sin_menu', menu: null },
    })
    expect(await motivo(cli.px, x.id, MES_SIN_PLANTILLA)).toMatchObject({
      error: null,
      data: { motivo: 'sin_plantilla_publicada', menu: null },
    })
    // Una plantilla en borrador no está publicada, aunque tenga ese día.
    expect(await motivo(cli.px, x.id, MES_EN_BORRADOR)).toMatchObject({
      error: null,
      data: { motivo: 'sin_plantilla_publicada', menu: null },
    })
  })

  it('con la plantilla NEGADA por la RLS a la profesora, sigue diciendo «día sin menú», no «sin publicar»', async () => {
    // Control: antes de negarla, la profesora lee la plantilla con su sesión.
    const antes = await cli.px.from('plantillas_menu_mensual').select('id').eq('id', plantilla)
    expect(antes.error).toBeNull()
    expect(antes.data).toHaveLength(1)

    comoPostgres(
      POLITICAS_NIEGAN.map(
        (t) =>
          `CREATE POLICY zz_test_niega_lectura ON public.${t} AS RESTRICTIVE FOR SELECT TO authenticated USING (false);`
      ).join('\n')
    )
    try {
      // Premisa: la RLS se la niega de verdad, y como la negaba antes la app: vacío, SIN error.
      const negada = await cli.px.from('plantillas_menu_mensual').select('id').eq('id', plantilla)
      expect(negada.error).toBeNull()
      expect(negada.data).toEqual([])
      const menuNegado = await cli.px.from('menu_dia').select('id').eq('id', menuId)
      expect(menuNegado.data).toEqual([])

      expect(await motivo(cli.px, x.id, DIA_SIN_MENU)).toMatchObject({
        error: null,
        data: { motivo: 'dia_sin_menu', menu: null },
      })
      expect(await motivo(cli.px, x.id, DIA_CON_MENU)).toMatchObject({
        error: null,
        data: { motivo: 'menu', menu: { id: menuId } },
      })
    } finally {
      quitarNegacion()
    }
  })

  it('la Dirección del centro también la lee', async () => {
    expect(await motivo(cli.ax, x.id, DIA_SIN_MENU)).toMatchObject({
      error: null,
      data: { motivo: 'dia_sin_menu' },
    })
  })

  it('a quien no es del centro, 42501, nunca «no hay»', async () => {
    // Premisa: PY no es del centro X.
    const { data: pertenece } = await cli.py.rpc('pertenece_a_centro', { p_centro_id: x.id })
    expect(pertenece).toBe(false)
    const r = await motivo(cli.py, x.id, DIA_SIN_MENU)
    expect(r.error?.code).toBe('42501')
    expect(r.data).toBeNull()
  })

  it('sin sesión, 42501 (anon no la ejecuta)', async () => {
    const r = await motivo(anonClient(), x.id, DIA_SIN_MENU)
    expect(r.error?.code).toBe('42501')
  })

  it('sin fecha, 22004: no se contesta «no hay» a una pregunta sin día', async () => {
    const r = await cli.px.rpc('menu_del_dia_con_motivo', {
      p_centro_id: x.id,
      p_fecha: null as unknown as string,
    })
    expect(r.error?.code).toBe('22004')
  })
})
