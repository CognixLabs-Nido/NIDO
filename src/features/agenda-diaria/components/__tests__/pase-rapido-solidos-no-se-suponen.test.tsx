import { render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { FilaPaseRapido, PaseRapidoState } from '../../queries/get-pase-rapido'

/**
 * Los sólidos no se suponen (C, 2026-11-23), en unidad y en el pase rápido (antes, el pase de comidas): lo mismo
 * que `src/test/rls/solidos-no-se-suponen.rls.test.ts` mide contra la base, aquí con un doble, para poder mutar sin
 * la CI. Si `nino_toma_comida_solida` falla, el niño no sale en las comidas (el valor que no hace daño: «no come
 * sólidos») y el estado lo nombra; la pantalla lo dice, también cuando la lista se queda vacía (no «ningún niño come
 * sólidos»). En la siesta salen todos (decisión 7 del 2026-12-18).
 */

const NINO = '11111111-1111-4111-8111-111111111111'
const AULA = '22222222-2222-4222-8222-222222222222'
const FECHA = '2026-10-26'

type Resultado = { data: unknown; error: { message: string } | null }
let solidos: Resultado

function resultadoDe(tabla: string): Resultado {
  switch (tabla) {
    case 'matriculas':
      return {
        data: [{ ninos: { id: NINO, nombre: 'Bruno', apellidos: 'Biberon', foto_url: null } }],
        error: null,
      }
    case 'aulas':
      return { data: { centro_id: 'centro' }, error: null }
    default:
      return { data: [], error: null }
  }
}

function consulta(resultado: () => Resultado): unknown {
  const q: unknown = new Proxy(
    {},
    {
      get: (_, prop) =>
        prop === 'then' ? (resolve: (r: Resultado) => unknown) => resolve(resultado()) : () => q,
    }
  )
  return q
}

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: (tabla: string) => consulta(() => resultadoDe(tabla)),
    rpc: (fn: string) =>
      consulta(() =>
        fn === 'nino_toma_comida_solida'
          ? solidos
          : fn === 'tipo_de_dia'
            ? { data: 'lectivo', error: null }
            : fn === 'menu_del_dia_con_motivo'
              ? {
                  data: { motivo: 'menu', menu: { id: 'menu', plantilla_id: 'p', fecha: FECHA } },
                  error: null,
                }
              : { data: [], error: null }
      ),
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/es/teacher',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('next-intl', () => ({
  useTranslations: () =>
    Object.assign(
      (k: string, v?: Record<string, string>) => (v ? `${k} ${JSON.stringify(v)}` : k),
      {
        has: () => true,
      }
    ),
}))

const { getPaseRapido } = await import('../../queries/get-pase-rapido')
const { PaseRapidoCliente } = await import('../PaseRapidoCliente')

type Listo = Extract<PaseRapidoState, { kind: 'listo' }>

async function listo(): Promise<Listo> {
  const s = await getPaseRapido(AULA, FECHA)
  if (s.kind !== 'listo') throw new Error(`premisa: estado listo, salió ${s.kind}`)
  return s
}
/** Los que salen en las comidas. */
const enComidas = (s: Listo) => s.filas.filter((f) => f.comeSolidos).map((f) => f.nino.id)

describe('los sólidos no se suponen', () => {
  beforeEach(() => {
    solidos = { data: true, error: null }
  })

  it('control: si come sólidos, sale en las comidas y nada sin comprobar', async () => {
    const s = await listo()
    expect(enComidas(s)).toEqual([NINO])
    expect(s.filas[0].sinDatosPedagogicos, 'tiene datos').toBe(false)
    expect(s.sinComprobarSolidos).toEqual([])
  })

  it('sin datos pedagógicos (NULL): SALE en las comidas marcado, ni que sí ni que no', async () => {
    solidos = { data: null, error: null }
    const s = await listo()
    expect(enComidas(s), 'sale: con FALSE nadie apuntaría lo que come').toEqual([NINO])
    expect(s.filas[0].sinDatosPedagogicos, 'marcado: con TRUE comería como los demás').toBe(true)
    expect(s.sinComprobarSolidos, 'NULL no es un fallo de lectura').toEqual([])
  })

  it('control: si es de biberón, no sale en las comidas (sí en la siesta) y nada sin comprobar', async () => {
    solidos = { data: false, error: null }
    const s = await listo()
    expect(enComidas(s)).toEqual([])
    expect(
      s.filas.map((f) => f.nino.id),
      'la siesta es de todos'
    ).toEqual([NINO])
    expect(s.sinComprobarSolidos).toEqual([])
  })

  it('si la llamada falla, no sale en las comidas y el estado lo nombra', async () => {
    solidos = { data: null, error: { message: 'fallo' } }
    const s = await listo()
    expect(enComidas(s), 'no se supone que come sólidos').toEqual([])
    expect(
      s.sinComprobarSolidos.map((n) => n.id),
      'nombrado'
    ).toEqual([NINO])
  })

  function pintar(s: Listo) {
    render(
      createElement(PaseRapidoCliente, {
        aulaId: AULA,
        fecha: FECHA,
        pestanaInicial: 'comida',
        estado: s,
        locale: 'es',
      })
    )
  }
  const menu: Listo['menu'] = { kind: 'dia_sin_menu' }
  const bruno = { id: NINO, nombre: 'Bruno', apellidos: 'Biberon', foto_url: null }
  const carla = { id: 'carla', nombre: 'Carla', apellidos: 'Solidos', foto_url: null }
  const fila = (nino: typeof bruno, o: Partial<FilaPaseRapido> = {}): FilaPaseRapido => ({
    nino,
    alergiaGrave: false,
    comeSolidos: true,
    sinDatosPedagogicos: false,
    ausente: false,
    comidas: {},
    siesta: null,
    ...o,
  })

  it('pantalla · con la lista vacía, avisa de quién no se comprobó (no «ninguno come sólidos»)', () => {
    pintar({
      kind: 'listo',
      menu,
      filas: [fila(bruno, { comeSolidos: false })],
      sinComprobarSolidos: [bruno],
    })
    expect(screen.getByTestId('aviso-sin-comprobar-solidos').textContent).toContain('Bruno Biberon')
    expect(screen.queryByTestId('pase-fila-' + NINO), 'Bruno no está en la comida').toBeNull()
  })

  it('pantalla · con otros en la lista, avisa encima de ella', () => {
    pintar({
      kind: 'listo',
      menu,
      filas: [fila(carla), fila(bruno, { comeSolidos: false })],
      sinComprobarSolidos: [bruno],
    })
    expect(screen.getByTestId('aviso-sin-comprobar-solidos').textContent).toContain('Bruno Biberon')
    expect(screen.getByText('Carla Solidos'), 'premisa: la lista se pinta').toBeTruthy()
  })

  it('pantalla · control: sin nadie sin comprobar, no hay aviso', () => {
    pintar({ kind: 'listo', menu, filas: [], sinComprobarSolidos: [] })
    expect(screen.queryByTestId('aviso-sin-comprobar-solidos')).toBeNull()
  })

  it('pantalla · el niño sin datos pedagógicos se nombra ENCIMA de la lista y su fila lo dice', () => {
    pintar({
      kind: 'listo',
      menu,
      filas: [fila(bruno, { sinDatosPedagogicos: true }), fila(carla)],
      sinComprobarSolidos: [],
    })
    const aviso = screen.getByTestId('aviso-sin-datos-pedagogicos')
    expect(aviso.textContent).toContain('Bruno Biberon')
    expect(aviso.textContent).not.toContain('Carla Solidos')
    expect(screen.getByText('Bruno Biberon'), 'sale en la lista').toBeTruthy()
    expect(
      screen.getAllByText('pase_rapido.sin_datos_badge'),
      'su fila, y solo la suya'
    ).toHaveLength(1)
  })

  it('pantalla · control: con todos con datos, ni aviso ni etiqueta', () => {
    pintar({ kind: 'listo', menu, filas: [fila(carla)], sinComprobarSolidos: [] })
    expect(screen.queryByTestId('aviso-sin-datos-pedagogicos')).toBeNull()
    expect(screen.queryByText('pase_rapido.sin_datos_badge')).toBeNull()
  })
})
