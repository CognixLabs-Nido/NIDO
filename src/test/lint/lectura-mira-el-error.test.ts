// @vitest-environment node
import { RuleTester } from 'eslint'
import tsParser from '@typescript-eslint/parser'
import { describe, it } from 'vitest'

import regla from '../../../eslint-rules/lectura-mira-el-error.mjs'

/**
 * La regla `nido/lectura-mira-el-error` (censo C, decisión de Jose del 2026-11-25): «un sitio nuevo con el
 * patrón viejo tiene que poner la CI roja». Estos casos son su control: cada forma del patrón viejo da
 * error, y las formas buenas no. (La lista blanca temporal se retiró el 2026-11-26: no hay excepciones por
 * fichero.)
 */
RuleTester.describe = describe
RuleTester.it = it
RuleTester.itOnly = it.only

const tester = new RuleTester({
  languageOptions: { parser: tsParser, ecmaVersion: 2022, sourceType: 'module' },
})

tester.run('lectura-mira-el-error', regla, {
  valid: [
    // Mira el error y lanza.
    `async function f(s) { const { data, error } = await s.from('a').select('id'); if (error) throw new Error('x'); return data }`,
    // Mira el error y devuelve un fallo.
    `async function f(s) { const { error } = await s.from('a').insert({}); if (error) return fail('x') }`,
    // Resultado en variable, mira .error.
    `async function f(s) { const r = await s.rpc('c'); if (r.error) throw r.error; return r.data }`,
    // Lo pasa entero a quien lo trata.
    `async function f(s) { const r = await s.rpc('c'); return tratar(r) }`,
    // Promise.all con los dos errores mirados.
    `async function f(s) { const [{ data: a, error: e1 }, { data: b, error: e2 }] = await Promise.all([s.from('a').select(), s.from('b').select()]); if (e1 || e2) throw new Error('x'); return [a, b] }`,
    // Promise.all a variables y el error mirado en un bucle sobre la lista (leer-panel-becas, cruce del
    // lint con el censo del 2026-11-25: era un falso positivo).
    `async function f(s) { const [a, b] = await Promise.all([s.from('a').select(), s.from('b').select()]); for (const r of [a, b]) { if (r.error) throw new Error('x') } return [a.data, b.data] }`,
    // No es Supabase.
    `async function f() { const { data } = await Array.from([1]); return data }`,
    // Sin await: un builder, no un resultado.
    `function f(s) { let q = s.from('a').select('id'); return q }`,
    // Promise.all de cadenas que acaban en `.then(fn)`: quien escribe `fn` mira el error (export/recolectar.ts,
    // falso positivo arreglado el 2026-11-26).
    `async function f(s) { const [a, b] = await Promise.all([s.from('a').select().then((r) => leido('a', r)), s.from('b').select().then((r) => leido('b', r))]); return a.filter((x) => b.includes(x)) }`,
    // --- 2026-12-17: los tres ciegos, con el error mirado ---
    `async function f(s) { const { data, error } = await aplicarMatriculaActiva(s.from('m').select('a')); if (error) throw new LecturaFallida('f', error); return data }`,
    `async function f(s, x) { let q = s.from('a').select('id'); if (x) q = q.is('b', null); const { data, error } = await q.maybeSingle(); if (error) throw error; return data }`,
    // Un helper que recibe un resultado YA esperado no es una cadena: quien lo recibe responde de él.
    `async function f(s) { const { data } = await tratar(await s.from('a').select('id')); return data }`,
    // Una variable que no es una consulta.
    `async function f(x) { let q = Array.from(x); const { data } = await q; return data }`,
    // --- 2026-12-17 (d): Auth, con el error mirado ---
    `async function f(s, id) { const { data, error } = await s.auth.admin.getUserById(id); if (error) return null; return data.user }`,
    `async function f(s, id) { const { data, error } = await llamarGoTrue('x', () => s.auth.admin.getUserById(id)); if (error) throw error; return data }`,
    `async function f(s) { const { error } = await s.auth.signOut(); if (error) throw error }`,
    // `getUser`/`getSession` con el error mirado (2026-12-17, la regla ampliada): así lo hace `leerUsuario`.
    `async function f(s) { const { data, error } = await s.auth.getUser(); if (error) throw error; return data.user }`,
    `async function f(s) { const { data, error } = await s.auth.getSession(); return error ? null : data.session }`,
    // Fuera, y nombrado: `onAuthStateChange` (una suscripción, no una lectura).
    `function f(s) { const { data } = s.auth.onAuthStateChange(() => {}); return data }`,
    // `llamarGoTrue` con un cuerpo de bloque: no se mira dentro (lo que devuelve es de quien lo escribe).
    `async function f(s) { const { data } = await llamarGoTrue('x', () => { return otra() }); return data }`,
    // --- 2026-12-03 (5, 6 y 7) ---
    // 5 · `return null` con el error: la convención del #551 (V2 fuera, decisión de Jose del 2026-12-03).
    `async function f(s) { const { data, error } = await s.from('a').select('id'); if (error) { logger.warn('f'); return null } return data }`,
    // 5 · mira el error y lanza, aunque antes avise a Sentry.
    `async function f(s) { const { data, error } = await s.from('a').select('id'); if (error) { lecturaFallidaTrasEscritura('f', error); throw new LecturaFallida('f', error) } return data }`,
    // 5 · una ESCRITURA que contesta «no hecho» con su false/true: la forma buena de la (c), no una lectura
    // leída como «no hay» (quitarFichero, sacarDeLaCola, registrarPasada; medido el 2026-12-03).
    `async function f(s) { const { error } = await s.from('a').update({ x: 1 }).eq('id', 1); if (error) { escrituraSecundariaFallida('f', error); return true } return false }`,
    `async function f(s) { const { data, error } = await s.storage.from('b').remove(['x']); if (error) { logger.error('f'); return false } return true }`,
    // 6 · el `null` mirado (pinta «no se pudo leer») y después recorrido: no es convertirlo.
    `async function f() { const x = await helper(); if (x === null) pintarError(); return (x ?? []).map(g) }`,
    // 6 · `?? null` no convierte nada.
    `async function f() { const x = await helper(); return x ?? null }`,
    // 6 · fuera de un componente, `if (!x) return null` propaga el null (#551).
    `async function f() { const x = await helper(); if (!x) return null; return x.y }`,
    // 7 · solo a Sentry y sigue, con la marca encima.
    {
      code: `async function f(s) { const { error } = await s.from('a').insert({}); // basta-sentry: el intento ya ocurrió y nadie puede rehacerlo
 if (error) escrituraSecundariaFallida('f', error); return ok() }`,
      options: [{ soloASentry: true }],
    },
    {
      code: `async function f(s) { const { error } = await s.from('a').insert({});
 // aviso: la acción devuelve sigueEnCola y la pantalla de Dirección lo pinta
 if (error) escrituraSecundariaFallida('f', error); return ok() }`,
      options: [{ soloASentry: true }],
    },
    // La marca puede ocupar varias líneas: cuenta el bloque de comentarios contiguo encima del `if`.
    {
      code: `async function f(s) { const { error } = await s.from('a').insert({});
 // basta-sentry: cosmético; el correo sale igual, sin el nombre del centro, y lleva al perfil
 // donde está el detalle.
 if (error) escrituraSecundariaFallida('f', error); return ok() }`,
      options: [{ soloASentry: true }],
    },
    // Con la forma 7 apagada (la configuración del repo hasta el PR 2), el sitio sin marca no se marca.
    `async function f(s) { const { error } = await s.from('a').insert({}); if (error) escrituraSecundariaFallida('f', error); return ok() }`,
  ],
  invalid: [
    {
      code: `async function f(s) { const { data } = await s.from('a').select('id'); return data ?? [] }`,
      errors: [{ messageId: 'sinError' }],
    },
    {
      code: `async function f(s) { const { data, error } = await s.from('a').select('id'); if (error) logger.warn('f', error.message); return data ?? [] }`,
      errors: [{ messageId: 'soloLog' }],
    },
    {
      code: `async function f(s) { const { data, error } = await s.from('a').select('id'); return data }`,
      errors: [{ messageId: 'soloLog' }],
    },
    {
      code: `async function f(s) { const r = await s.rpc('c'); return r.data ?? 0 }`,
      errors: [{ messageId: 'sinError' }],
    },
    {
      code: `async function f(s) { await s.from('a').insert({}) }`,
      errors: [{ messageId: 'tirada' }],
    },
    {
      code: `async function f(s) { await s.storage.from('b').remove(['x']) }`,
      errors: [{ messageId: 'tirada' }],
    },
    {
      code: `async function f(s) { const [{ data: a }, { data: b, error }] = await Promise.all([s.from('a').select(), s.from('b').select()]); if (error) throw error; return [a, b] }`,
      errors: [{ messageId: 'sinError' }],
    },
    // --- 2026-12-03 · 5: el error mirado y convertido en un valor que significa algo ---
    {
      code: `async function f(s) { const { data, error } = await s.from('a').select('id'); if (error) return []; return data }`,
      errors: [{ messageId: 'convierte' }],
    },
    {
      code: `async function f(s) { const { data, error } = await s.from('a').select('id'); if (error) { logger.warn('f', error.message); return false } return true }`,
      errors: [{ messageId: 'convierte' }],
    },
    {
      code: `async function f(s) { const { data, error } = await s.from('a').select('id'); if (error || !data) { lecturaFallidaTrasEscritura('f', error); return true } return data.x }`,
      errors: [{ messageId: 'convierte' }],
    },
    // El resultado de un helper que devuelve el builder, y una consulta armada y esperada después.
    {
      code: `async function f(s) { const r = await aplicarMatriculaActiva(s.from('m').select('a')); if (r.error) { logger.warn('f'); return [] } return r.data }`,
      errors: [{ messageId: 'convierte' }],
    },
    {
      code: `async function f(s) { let q = s.from('a').select('id'); q = q.limit(1); const { data, error } = await q; if (error) return 0; return data.length }`,
      errors: [{ messageId: 'convierte' }],
    },
    // --- 2026-12-17: la forma 1 a través de los tres ciegos que el B1 arregló a mano (se dejó 7) ---
    // (c) un helper que recibe el builder y lo devuelve: el seguimiento de la campaña, «0 niños».
    {
      code: `async function f(s) { const { data } = await aplicarMatriculaActiva(s.from('m').select('a')); return data ?? [] }`,
      errors: [{ messageId: 'sinError' }],
    },
    // (b) la consulta armada en una variable y esperada después: getNinoById, un fallo era un 404.
    {
      code: `async function f(s, x) { let q = s.from('a').select('id'); if (x) q = q.is('b', null); const { data } = await q.maybeSingle(); return data }`,
      errors: [{ messageId: 'sinError' }],
    },
    // (a) un ternario con una lectura en una rama.
    {
      code: `async function f(s, c) { const { data } = await (c ? s.from('a').select('id') : Promise.resolve({ data: [], error: null })); return data }`,
      errors: [{ messageId: 'sinError' }],
    },
    // --- 2026-12-17 (d): Auth (`x.auth.m`, `x.auth.admin.m` y por `llamarGoTrue`), formas 1, 2 y 4 ---
    // El correo del olvido: getUserById sin `error`, y la persona se quedaba sin aviso sin rastro.
    {
      code: `async function f(s, id) { const { data: cuenta } = await s.auth.admin.getUserById(id); return cuenta?.user?.email }`,
      errors: [{ messageId: 'sinError' }],
    },
    {
      code: `async function f(s, id) { const { data } = await llamarGoTrue('x', () => s.auth.admin.getUserById(id)); return data }`,
      errors: [{ messageId: 'sinError' }],
    },
    // 2026-12-17 (la regla ampliada a getUser): las dos formas de los 168, «Auth no contestó» leído como «sin sesión».
    {
      code: `async function f(s) { const { data: { user } } = await s.auth.getUser(); if (!user) return fail('no_autorizado'); return user }`,
      errors: [{ messageId: 'sinError' }],
    },
    {
      code: `async function f(s) { const { data: userData } = await s.auth.getUser(); return userData.user?.id ?? null }`,
      errors: [{ messageId: 'sinError' }],
    },
    {
      code: `async function f(s) { const { data } = await s.auth.getSession(); return data.session?.access_token ?? null }`,
      errors: [{ messageId: 'sinError' }],
    },
    // Cerrar la sesión, esperado y tirado.
    {
      code: `async function f(s) { await s.auth.signOut(); redirect('/login') }`,
      errors: [{ messageId: 'tirada' }],
    },
    // El correo de recuperación que no sale, solo con un warn.
    {
      code: `async function f(s, e) { const { error } = await s.auth.resetPasswordForEmail(e); if (error) { logger.warn('x', error.message) } return ok() }`,
      errors: [{ messageId: 'soloLog' }],
    },
    // --- 6: el null de un helper convertido por quien lo llama ---
    {
      code: `async function f() { const x = await helper(); return (x ?? []).map(g) }`,
      errors: [{ messageId: 'nullComoVacio' }],
    },
    {
      code: `async function f() { return (await helper()) ?? [] }`,
      errors: [{ messageId: 'nullComoVacio' }],
    },
    {
      code: `async function f() { const [a, b] = await Promise.all([uno(), dos()]); return [a ?? false, b] }`,
      errors: [{ messageId: 'nullComoVacio' }],
    },
    {
      code: `async function Aviso() { const x = await helper(); if (!x) return null; return <p>{x.n}</p> }`,
      languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
      errors: [{ messageId: 'nullComoVacio' }],
    },
    // --- 7: solo a Sentry y sigue, sin marca (o con una marca sin motivo) ---
    {
      code: `async function f(s) { const { error } = await s.from('a').insert({}); if (error) escrituraSecundariaFallida('f', error); return ok() }`,
      options: [{ soloASentry: true }],
      errors: [{ messageId: 'sinMarca' }],
    },
    {
      code: `async function f(s) { const { error } = await s.from('a').insert({});
 // basta-sentry: sí
 if (error) escrituraSecundariaFallida('f', error); return ok() }`,
      options: [{ soloASentry: true }],
      errors: [{ messageId: 'sinMarca' }],
    },
  ],
})
