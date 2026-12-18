// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeAll, describe, expect, it } from 'vitest'

import { revisar } from '../../../scripts/check-doble-cast-lecturas.mjs'

/**
 * El guard del doble cast sobre lecturas (decisión del 2026-12-17, «los 20 dobles casts van en su
 * PR y lo cierra el guard»). `as unknown as T` sobre el resultado de una lectura apaga al
 * typecheck: si el select o un embebido se rompen, compila igual (#576, la ficha del niño de la
 * profesora). Y la segunda puerta (decisión del 2026-12-17, «el hecho va al PR siguiente… y las dos
 * puertas se cierran»): el mismo cast partido en dos, la lectura que entra en un `unknown` y se
 * castea dentro. El primer bloque mira el árbol de verdad; el segundo demuestra que caza, con un
 * árbol de mentira donde cada forma tiene que ponerse roja y cada control, pasar.
 */

const RAIZ = path.resolve(__dirname, '../../..')

describe('el árbol real cumple', () => {
  // Una sola pasada por el árbol para los dos casos (recorrerlo cuesta segundos).
  let real: ReturnType<typeof revisar>
  // Tope de 60 s y no los 10 s por defecto: en una máquina de dos núcleos cargada, recorrer el árbol
  // tarda 8-15 s (medido el 2026-12-17) y el guard daba rojo sin nada mal. Lo mal medido era el tope.
  beforeAll(() => {
    real = revisar(RAIZ)
  }, 60_000)

  it('ningún doble cast sobre una lectura, y los recuentos exactos', () => {
    const { problemas, recuento } = real
    // Premisa: el guard ha leído el árbol y ha seguido lecturas (sin eso, 0 problemas no dice nada).
    expect(recuento.ficherosRevisados).toBeGreaterThan(500)
    expect(recuento.lecturas).toBeGreaterThan(500)
    expect(problemas).toEqual([])
    // Los dobles casts sobre lectura que son legítimos, con su `// doble-cast: <motivo>`. Uno nuevo
    // sube este número a propósito y dice por qué. 1 desde el 2026-12-17 (de los 20 que había, 19 se
    // quitaron): `rolesDelSujetoParaExport`, cuyo select lo arma el catálogo del export en ejecución.
    expect(recuento.marcadas).toBe(1)
    // Los `as unknown as` que el guard NO clasifica como lectura (formularios, `Json`, argumentos de
    // rpc, el export, que lee por `Lectura.data: unknown`). El guard sigue las formas de su cabecera;
    // una lectura que llega por otra (un parámetro, una forma nueva) cae aquí. Por eso el número es
    // exacto: un `as unknown as` nuevo en cualquier sitio lo mueve, y quien lo mueva mira si es una
    // lectura. 23 el 2026-12-17 (main e73d0fc3).
    expect(recuento.otros).toBe(23)
  })

  it('ninguna lectura con su tipo entra en un `unknown` que se castea, y los recuentos exactos', () => {
    const { problemas, recuento } = real
    // Premisa: el guard ve lecturas que entran en un `unknown` (las del export, con el select armado
    // por `columnasDe`): sin ellas, 0 problemas de esta puerta no diría nada.
    expect(recuento.dinamicasAUnknown).toBeGreaterThan(0)
    expect(problemas).toEqual([])
    // Las del export con el select armado en ejecución (`columnasDe`): no tienen tipo que perder.
    // 25 el 2026-12-17: 23 por `filasDe` y 2 por `filaDe`.
    expect(recuento.dinamicasAUnknown).toBe(25)
    // Las legítimas con su `// lectura-unknown: <motivo>`. 1 el 2026-12-17: `documentos_centro_admin`,
    // que devuelve jsonb (`Json`) y no trae forma que perder.
    expect(recuento.marcadasUnknown).toBe(1)
    // La red de esta puerta: los `as T` que afirman una forma sobre un nombre tipado `unknown` (o
    // sobre `r.data` con `r` de un tipo con `data: unknown`), en todo `src/`. Una lectura que llegue
    // por una forma que la regla no sigue cae aquí, y el número se mueve. 17 el 2026-12-17. 18 desde el 2026-12-18:
    // `filas()` del export toma una relación uno a uno (un objeto) como una fila, `[v as Fila]`, además de la lista
    // (`export-uno-a-uno.rls.test.ts`); no es una lectura, es la forma de lo que PostgREST ya entregó.
    // El cast se DECLARA en vez de esconderse: escrito como `(Array.isArray(v) ? v : [v]) as Fila[]`, el guard
    // dejaba de verlo (y también el `v as Fila[]` que ya contaba) y el número bajaba a 16 sin que nada cambiara de
    // verdad. Un recuento que baja porque el código se escribió de otra forma deja de vigilar lo que dice.
    expect(recuento.afirmanDesdeUnknown).toBe(18)
  })
})

describe('caza lo que tiene que cazar (árbol de mentira)', () => {
  let raiz: string

  /** Un árbol con un único fichero con `cuerpo`. */
  function arbol(cuerpo: string) {
    raiz = mkdtempSync(path.join(tmpdir(), 'guard-doble-cast-'))
    const abs = path.join(raiz, 'src/features/x/q.ts')
    mkdirSync(path.dirname(abs), { recursive: true })
    writeFileSync(abs, cuerpo)
    return revisar(raiz)
  }

  afterEach(() => rmSync(raiz, { recursive: true, force: true }))

  it('control: `as T` sobre una lectura, Storage y `Array.from` no son problema', () => {
    const r = arbol(`
      export async function a(s) {
        const { data } = await s.from('ninos').select('id')
        const x = data as Fila[]
        const { data: blob } = await s.storage.from('fotos').download('p')
        const y = blob as unknown as Blob
        const z = Array.from(new Set([1])) as unknown as string[]
        return [x, y, z]
      }
    `)
    // Premisa: ha visto la lectura de la base (la de Storage no lo es) y los dos dobles casts.
    expect(r.recuento.lecturas).toBe(1)
    expect(r.recuento.dobles).toBe(2)
    expect(r.problemas).toEqual([])
    expect(r.recuento.otros).toBe(2)
  })

  it.each([
    [
      '`{ data }` directo',
      `export async function a(s) {
        const { data } = await s.from('ninos').select('id')
        return data as unknown as Fila
      }`,
    ],
    [
      '`(data ?? [])`',
      `export async function a(s) {
        const { data, error } = await s.from('ninos').select('id')
        return (data ?? []) as unknown as Fila[]
      }`,
    ],
    [
      '`{ data: x }` renombrado',
      `export async function a(s) {
        const { data: filas } = await s.from('ninos').select('id').eq('id', 1)
        return filas as unknown as Fila[]
      }`,
    ],
    [
      'el resultado entero, `r.data`',
      `export async function a(s) {
        const r = await s.from('ninos').select('id')
        return r.data as unknown as Fila[]
      }`,
    ],
    [
      'una rpc',
      `export async function a(s) {
        const { data } = await s.rpc('f', { p: 1 })
        return data as unknown as Reserva
      }`,
    ],
    [
      '`Promise.all`',
      `export async function a(s) {
        const [uno, { data: dos }] = await Promise.all([
          s.from('ninos').select('id'),
          s.from('aulas').select('id'),
        ])
        return [uno.data, dos as unknown as Fila[]]
      }`,
    ],
    [
      'la cadena guardada en una variable',
      `export async function a(s, b) {
        let query = s.from('recordatorios').select('id')
        if (b) query = query.eq('x', b)
        const { data } = await query
        return (data ?? []) as unknown as Fila[]
      }`,
    ],
    [
      'el parámetro de un callback',
      `export async function a(s) {
        const { data } = await s.from('altas').select('id, nino:ninos(familia_id)')
        return (data ?? []).map((m) => m.nino as unknown as { familia_id: string })
      }`,
    ],
    [
      'la variable de un `for … of`',
      `export async function a(s) {
        const { data } = await s.from('revocaciones').select('id, ninos(nombre)')
        for (const row of data ?? []) {
          const n = row.ninos as unknown as { nombre: string }
        }
      }`,
    ],
  ])('rojo: %s', (_forma, cuerpo) => {
    const r = arbol(cuerpo)
    expect(r.recuento.dobles).toBe(1)
    expect(r.problemas).toHaveLength(1)
    expect(r.problemas[0]).toMatch(/^src\/features\/x\/q\.ts:\d+: doble cast \(as unknown as /)
    expect(r.problemas[0]).toContain('apaga al typecheck')
  })

  it('una marca con su motivo lo deja pasar, y cuenta', () => {
    const r = arbol(`
      export async function a(s) {
        const { data } = await s.from('ninos').select('id')
        // doble-cast: motivo de prueba con más de diez letras
        return data as unknown as Fila
      }
    `)
    expect(r.recuento.dobles).toBe(1)
    expect(r.problemas).toEqual([])
    expect(r.recuento.marcadas).toBe(1)
    expect(r.marcas[0].motivo).toBe('motivo de prueba con más de diez letras')
  })

  it('una marca sin motivo de verdad (menos de diez letras) no cuenta: rojo', () => {
    const r = arbol(`
      export async function a(s) {
        const { data } = await s.from('ninos').select('id')
        // doble-cast: porque
        return data as unknown as Fila
      }
    `)
    expect(r.recuento.dobles).toBe(1)
    expect(r.recuento.marcadas).toBe(0)
    expect(r.problemas).toHaveLength(1)
  })

  // --- La segunda puerta: la lectura entra en un `unknown` y se castea dentro -----------------
  const LECTURA = `
      interface Lectura { data: unknown; error: { message: string } | null }
      function leido<T>(que: string, r: Lectura): T[] {
        if (r.error) throw new Error(que)
        return (r.data ?? []) as T[]
      }
      function parse(v: unknown) { return v as Fila[] }
  `

  it('control: el select armado en ejecución, y un cast que no afirma nada, no son problema', () => {
    const r = arbol(`${LECTURA}
      function suelto(v: unknown) { return v as Record<string, unknown> }
      function campos(v: unknown) { return (v as { adjuntos?: unknown }).adjuntos }
      export async function a(s, cols: string) {
        const x = await s.from('ninos').select(cols).then((r) => leido('ninos', r))
        const { data } = await s.from('ninos').select('id')
        return [x, suelto(data), campos(data)]
      }
    `)
    // Premisa: ha visto la lectura dinámica entrar en el `unknown` que se castea.
    expect(r.recuento.dinamicasAUnknown).toBe(1)
    expect(r.problemas).toEqual([])
    // `leido` (r.data as T[]) y `parse` (v as Fila[]) afirman; `suelto` y `campos`, no.
    expect(r.recuento.afirmanDesdeUnknown).toBe(2)
  })

  it.each([
    [
      'el `r` de un `.then`',
      `export async function a(s) {
        return s.from('ninos').select('id').then((r) => leido('ninos', r))
      }`,
    ],
    [
      'la lectura esperada ahí mismo',
      `export async function a(s) {
        return leido('ninos', await s.from('ninos').select('id').in('id', [1]))
      }`,
    ],
    [
      'el resultado entero en una variable',
      `export async function a(s) {
        const r = await s.from('ninos').select('id')
        return leido('ninos', r)
      }`,
    ],
    [
      'el `data` a un `v: unknown`',
      `export async function a(s) {
        const { data } = await s.from('ninos').select('id')
        return parse(data)
      }`,
    ],
    [
      'una rpc',
      `export async function a(s) {
        const { data } = await s.rpc('f', { p: 1 })
        return parse(data)
      }`,
    ],
    [
      'a través de otra función que la pasa',
      `function filas(r: Lectura) { return leido('x', r) }
      export async function a(s) {
        return filas(await s.from('ninos').select('id'))
      }`,
    ],
  ])('rojo: %s', (_forma, cuerpo) => {
    const r = arbol(`${LECTURA}\n${cuerpo}`)
    expect(r.problemas).toHaveLength(1)
    expect(r.problemas[0]).toMatch(
      /^src\/features\/x\/q\.ts:\d+: el resultado de un \.(from|rpc)\(\) entra en /
    )
    expect(r.problemas[0]).toContain('apaga al typecheck')
  })

  it('una marca `lectura-unknown` con su motivo lo deja pasar, y cuenta', () => {
    const r = arbol(`${LECTURA}
      export async function a(s) {
        const { data } = await s.rpc('f')
        // lectura-unknown: motivo de prueba con más de diez letras
        return parse(data)
      }
    `)
    expect(r.problemas).toEqual([])
    expect(r.recuento.marcadasUnknown).toBe(1)
  })

  it('una marca `lectura-unknown` que no está sobre una lectura: rojo', () => {
    const r = arbol(`${LECTURA}
      export function a(x: number) {
        // lectura-unknown: motivo de prueba con más de diez letras
        return parse(x)
      }
    `)
    expect(r.recuento.marcadasUnknown).toBe(0)
    expect(r.problemas).toHaveLength(1)
    expect(r.problemas[0]).toContain('marca lectura-unknown que no está sobre una lectura')
  })

  it('una marca sobre un doble cast que no es de una lectura: rojo, el motivo ya no es verdad', () => {
    const r = arbol(`
      export function a(x) {
        // doble-cast: motivo de prueba con más de diez letras
        return x as unknown as Json
      }
    `)
    expect(r.recuento.dobles).toBe(1)
    expect(r.recuento.otros).toBe(1)
    expect(r.problemas).toHaveLength(1)
    expect(r.problemas[0]).toContain('no es de una lectura')
  })
})
