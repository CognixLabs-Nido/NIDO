// @vitest-environment node
import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Database } from '@/types/db'

/**
 * Censo C (B1, lista blanca, 2026-11-26): el manifiesto de adjuntos del olvido, con una lectura caída. Se
 * recorre ANTES de la purga SQL. Antes, en la foto de perfil, el libro de familia y las fotos del blog, una
 * lectura caída era «no hay nada que borrar»: la purga seguía y los ficheros del niño se quedaban en el
 * bucket sin ninguna fila que los nombrara. Y una, peor: sin «quién más sale en sus fotos», `[].every(…)`
 * es TRUE y todas contaban como exclusivas: se borraban también las compartidas con otros niños (el caso
 * de abajo lo mide con una foto compartida). Ahora lanza y para la purga, como ya hacían la tarjeta
 * sanitaria y el justificante. Fixtures ficticios.
 */
vi.mock('server-only', () => ({}))

const { estado } = vi.hoisted(() => ({
  estado: {
    vistas: {} as Record<string, number>,
    falla: null as { clave: string; n: number } | null,
    filas: {} as Record<string, unknown>,
    /** Lo que devuelve cada lectura de esa tabla, por orden (si está, manda sobre `filas`). */
    porVez: {} as Record<string, unknown[]>,
  },
}))

/** ¿Falla esta lectura? `clave` es la tabla o `storage:<bucket>`; `n`, la n-ésima vez que se lee. */
function responde(clave: string, v: unknown) {
  const n = (estado.vistas[clave] = (estado.vistas[clave] ?? 0) + 1)
  if (estado.falla?.clave === clave && estado.falla.n === n)
    return { data: null, error: { message: 'caída' } }
  return { data: v, error: null }
}

const service = {
  from: (tabla: string) => {
    const c: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'is', 'in', 'neq', 'or']) c[m] = () => c
    c.maybeSingle = async () => {
      const v = estado.filas[tabla]
      return responde(tabla, Array.isArray(v) ? (v[0] ?? null) : (v ?? null))
    }
    c.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => {
      const vez = estado.porVez[tabla]
      const v = vez ? (vez[estado.vistas[tabla] ?? 0] ?? []) : (estado.filas[tabla] ?? [])
      return Promise.resolve(responde(tabla, v)).then(res, rej)
    }
    return c
  },
  storage: {
    from: (bucket: string) => ({
      list: async () => responde(`storage:${bucket}`, [{ id: 'o-1', name: 'doc.pdf' }]),
    }),
  },
} as unknown as SupabaseClient<Database>

const { recolectarAdjuntosDe } = await import('../fuentes-adjuntos')
const NINO = { sujeto_tipo: 'nino' as const, sujeto_id: 'n-1', centro_id: 'c-1' }

beforeEach(() => {
  estado.vistas = {}
  estado.falla = null
  estado.porVez = {}
  estado.filas = {
    ninos: { foto_url: 'c-1/n-1/perfil.jpg', centro_id: 'c-1' },
    // El niño es el único etiquetado en su foto: la foto se borra.
    media_etiquetas: [{ media_id: 'm-1', nino_id: 'n-1' }],
    media: [{ path: 'c-1/a-1/p-1/foto.jpg', path_miniatura: 'c-1/a-1/p-1/mini.jpg' }],
    cambios_pendientes: [],
  }
})

describe('recolectarAdjuntosDe (niño)', () => {
  it('premisa: con todo leído, la foto de perfil, el libro de familia y la foto del blog', async () => {
    const todo = [...(await recolectarAdjuntosDe(service, NINO, true)).values()].flat()
    for (const r of ['c-1/n-1/perfil.jpg', 'c-1/n-1/doc.pdf', 'c-1/a-1/p-1/foto.jpg'])
      expect(todo).toContain(r)
  })

  it.each([
    ['ninos', 1, 'la foto de perfil', /foto de perfil/],
    ['ninos', 2, 'el libro de familia', /ninos \(libro de familia\)/],
    ['storage:libro-familia', 1, 'el listado del libro de familia', /^libro-familia:/],
    ['media_etiquetas', 1, 'las fotos en las que sale', /del niño/],
    ['media_etiquetas', 2, 'quién más sale en ellas', /de sus fotos/],
    ['media', 1, 'las rutas de esas fotos', /^media:/],
    ['storage:ninos-fotos', 1, 'la carpeta de sus fotos de perfil', /^ninos-fotos:/],
    ['storage:dni-tutores', 1, 'la carpeta de DNI del niño', /^dni-tutores:/],
    ['ninos', 5, 'la carpeta de DNI del niño', /DNI de la carpeta/],
    ['familia_tutores', 1, 'de quién es cada DNI de la carpeta', /DNI de otros/],
    ['cambios_pendientes', 2, 'los DNI de otros en la cola', /DNI de otros/],
  ] as const)(
    'con %s n.º %s caída (%s): no es «nada que borrar», para',
    async (clave, n, _q, mensaje) => {
      estado.falla = { clave, n }
      await expect(recolectarAdjuntosDe(service, NINO, true)).rejects.toThrow(mensaje)
      expect(estado.vistas[clave], 'premisa: llegó a esa lectura').toBeGreaterThanOrEqual(n)
    }
  )
})

// La lectura de «quién más sale» caída, medida por su efecto: con una foto COMPARTIDA, antes salía entre lo
// que se borra. Premisa: con todo leído, la compartida no sale.
describe('la foto compartida con otro niño', () => {
  beforeEach(() => {
    estado.filas.media_etiquetas = [
      { media_id: 'm-1', nino_id: 'n-1' },
      { media_id: 'm-1', nino_id: 'n-2' },
    ]
  })

  it('premisa: con todo leído, la compartida no se borra', async () => {
    const todo = [...(await recolectarAdjuntosDe(service, NINO, true)).values()].flat()
    expect(todo).toContain('c-1/n-1/perfil.jpg')
    expect(todo).not.toContain('c-1/a-1/p-1/foto.jpg')
  })

  it('sin leer quién más sale: no la da por exclusiva, para', async () => {
    estado.falla = { clave: 'media_etiquetas', n: 2 }
    await expect(recolectarAdjuntosDe(service, NINO, true)).rejects.toThrow(/de sus fotos/)
  })
})

// #549: la carpeta de DNI del niño se borra entera salvo lo que es el DNI de alguien.
describe('los DNI de la carpeta del niño', () => {
  const bucketDni = async () =>
    (await recolectarAdjuntosDe(service, NINO, true)).get('dni-tutores') ?? []

  it('premisa: lo que ninguna fila nombra en su carpeta se borra (un DNI anterior que se quedó)', async () => {
    expect(await bucketDni()).toContain('c-1/n-1/doc.pdf')
  })

  it('en contra: el que es el DNI vigente de un tutor (también sin cuenta) se queda', async () => {
    estado.filas.familia_tutores = [{ dni_documento_path: 'c-1/n-1/doc.pdf' }]
    expect(await bucketDni()).not.toContain('c-1/n-1/doc.pdf')
  })

  it('en contra: el de un cambio pendiente de otro se queda', async () => {
    // 1.ª lectura de la cola: los cambios del niño (ninguno); 2.ª: los de otros que nombran la carpeta.
    estado.porVez.cambios_pendientes = [[], [{ payload: { path: 'c-1/n-1/doc.pdf' } }]]
    expect(await bucketDni()).not.toContain('c-1/n-1/doc.pdf')
    expect(estado.vistas.cambios_pendientes, 'premisa: leyó las dos').toBe(2)
  })

  it('la foto de perfil, por carpeta: la anterior que se quedó también se borra', async () => {
    const fotos = (await recolectarAdjuntosDe(service, NINO, true)).get('ninos-fotos') ?? []
    expect(fotos).toContain('c-1/n-1/perfil.jpg')
    expect(fotos).toContain('c-1/n-1/doc.pdf')
  })
})

describe('ficherosDeCarpeta', () => {
  it('pide página a página: más de 100 (el defecto de Storage) y más de una página', async () => {
    const { ficherosDeCarpeta } = await import('../fuentes-adjuntos')
    const pedidas: unknown[] = []
    const pagina = (n: number, desde: number) =>
      Array.from({ length: n }, (_, i) => ({ id: `o-${desde + i}`, name: `f-${desde + i}.pdf` }))
    const s = {
      storage: {
        from: () => ({
          list: async (_c: string, o: { limit: number; offset: number }) => {
            pedidas.push(o)
            return { data: o.offset === 0 ? pagina(1000, 0) : pagina(5, 1000), error: null }
          },
        }),
      },
    } as unknown as SupabaseClient<Database>
    const r = await ficherosDeCarpeta(s, 'libro-familia', 'c-1/n-1')
    expect(r).toHaveLength(1005)
    expect(pedidas).toEqual([
      expect.objectContaining({ limit: 1000, offset: 0 }),
      expect.objectContaining({ limit: 1000, offset: 1000 }),
    ])
  })

  it('las pseudo-carpetas (id null) no son ficheros', async () => {
    const { ficherosDeCarpeta } = await import('../fuentes-adjuntos')
    const s = {
      storage: {
        from: () => ({
          list: async () => ({
            data: [
              { id: null, name: 'sub' },
              { id: 'o-1', name: 'a.pdf' },
            ],
            error: null,
          }),
        }),
      },
    } as unknown as SupabaseClient<Database>
    expect(await ficherosDeCarpeta(s, 'libro-familia', 'c')).toEqual(['c/a.pdf'])
  })
})
