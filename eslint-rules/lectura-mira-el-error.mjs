// Regla `nido/lectura-mira-el-error` (censo C, decisión de Jose del 2026-11-25): una llamada a Supabase
// (`.from(…)`, `.rpc(…)`, `.storage.from(…)`) cuyo `error` no se mira hace que un fallo se lea como «no
// hay» (o, al escribir, como «hecho»). Marca:
//   1. el resultado destructurado SIN `error`:            const { data } = await supabase.from('x')…
//   2. `error` destructurado que solo se loguea o nada:   const { data, error } = …; logger.warn(error.message)
//   3. el resultado en una variable cuyo `.error` no se lee (y que no se pasa entero a otra función);
//   4. la llamada esperada y tirada:                      await supabase.from('x').insert(…)
// Lo mismo dentro de un `Promise.all([...])` destructurado.
//
// Y (decisión de Jose del 2026-12-03, «extiende la regla para que lo vea»):
//   5. `error` mirado y CONVERTIDO en un valor que significa algo: `if (error) { log/Sentry; return [] }`, y lo
//      mismo con `false`, `true`, `0`, `''`, `{}`, `undefined`, `new Set()`/`new Map()`. El `return null` NO: es la
//      convención del #551 («no se pudo leer», que la pantalla pinta como tal; decisión del 2026-12-03, V2 fuera);
//   6. el `null` de un helper convertido por quien lo llama: `const x = await helper(); … x ?? []` (también
//      `|| []`, y con `false`, `0`… y desde un `Promise.all` desestructurado, o `(await helper()) ?? []`);
//   7. `if (error) { lecturaFallidaTrasEscritura/escrituraSecundariaFallida(…) }` y sigue (el fallo solo va a
//      Sentry): vale solo con una marca justo encima, `// aviso: <dónde lo ve quién puede resolverlo>` o
//      `// basta-sentry: <por qué ahí basta>`; el recuento exacto de cada marca, en
//      `src/test/guards/marcas-de-sentry.test.ts`. No para: lo del 25-11 (no se para tras una escritura) sigue.
//
// Y (decisión de Jose del 2026-12-17, «si el censo tenía un hueco, que la regla lo cace»): las formas 1-4
// ven también las tres que hasta entonces «se arreglaron a mano en el B1»: (a) la lectura dentro de un
// ternario, (b) la consulta armada en una variable y esperada después, y (c) un helper que recibe el
// builder sin esperar y lo devuelve (`aplicarMatriculaActiva(s.from(…))`). El B1 se dejó una de la (c):
// el seguimiento de la campaña, `{ data }` sin `error`, que con la lectura caída decía «0 niños».
//
// Y (decisión de Jose del 2026-12-17, el correo del olvido que no sale): (d) Auth, `x.auth.m(…)`,
// `x.auth.admin.m(…)` y `llamarGoTrue('…', () => x.auth.…)`. La regla no los veía: `getUserById` sin `error`
// dejaba a una persona sin el correo del olvido, sin rastro, y la purga seguía. Medido: 7 sitios exactos.
//
// Y (decisión del usuario del 2026-12-17, «la regla se amplía a getUser»): `auth.getUser()` y `auth.getSession()`
// entran en la (d). Medido: de 168 `getUser`, 162 leían «Auth no contestó» como «sin sesión» y hacían otra cosa
// que mandar al login («no tienes permiso», una lista vacía, un 404, una escritura con el autor a NULL). Se lee
// con `leerUsuario`/`usuarioOLanza` (src/features/auth/lib/leer-usuario.ts), que es quien mira el `error`.
//
// Lo que NO ve:
//   - un `if (error) return null` (V2: la convención del #551; decisión del 2026-12-03);
//   - una cadena que acaba en `.then(fn)`/`.catch(fn)`: el resultado es de quien escribe `fn` (falso positivo
//     de `export/recolectar.ts`, arreglado con su caso el 2026-11-26), y por eso tampoco un `.then((r) => r)`
//     que lo pasa tal cual;
//   - un helper que recibe el builder y lo espera dentro (devuelve filas, no `{ data, error }`): la regla lo
//     trata como una cadena; si mira su propio error, quien lo llama no tiene `error` que mirar y la regla
//     lo marca. Se resuelve en el helper, no con una excepción aquí;
//   - una consulta guardada en una variable de OTRA función, o en una propiedad de un objeto;
//   - `auth.onAuthStateChange()`: no devuelve `{ data, error }` de una lectura (es una suscripción);
//   - `llamarGoTrue` con un cuerpo de bloque, y cualquier otro envoltorio que reciba una función en vez del builder;
//   - lo que no es de Supabase: un envío (correo, push) que contesta «no salió» y nadie lo mira. La regla solo
//     conoce `{ data, error }`.
//
// La lista blanca temporal (fichero → sitios) se vació y se retiró el 2026-11-26, al cerrar el B1 del
// censo C: desde entonces, todo sitio con el patrón viejo es un error, en cualquier fichero.
const NO_SUPABASE = /^(Array|Object|Buffer|Uint8Array|Int8Array|Float32Array|Set|Map|String|Date)$/

// Las consultas armadas en una variable sin esperar (`let q = s.from('x').select(…)`), por función: el
// `await q` de después es una cadena de Supabase (ciego (b) hasta el 2026-12-17). Las rellena el visitante
// de `VariableDeclarator` en orden de fuente, antes de que se espere la variable.
const consultasEnVariable = new WeakMap()
function funcionDeNodo(nodo) {
  let c = nodo.parent
  while (c && !/Function/.test(c.type) && c.type !== 'Program') c = c.parent
  return c
}
function esConsultaEnVariable(id) {
  for (let f = funcionDeNodo(id); f; f = f.parent ? funcionDeNodo(f) : null) {
    if (consultasEnVariable.get(f)?.has(id.name)) return true
    if (f.type === 'Program') break
  }
  return false
}
/** ¿Es (sin esperar) una cadena de Supabase, la de una variable de consulta o un ternario con una? */
function esBuilder(a) {
  if (!a) return false
  if (a.type === 'AwaitExpression') return false
  if (a.type === 'ConditionalExpression') return esBuilder(a.consequent) || esBuilder(a.alternate)
  if (a.type === 'TSAsExpression' || a.type === 'TSNonNullExpression')
    return esBuilder(a.expression)
  return esCadenaSupabase(a)
}

/** `x.auth` o `x.auth.admin` (el cliente de Auth de Supabase). */
function esAuth(o) {
  if (o.type !== 'MemberExpression' || o.computed) return false
  if (o.property.name === 'auth') return true
  return (
    o.property.name === 'admin' &&
    o.object.type === 'MemberExpression' &&
    !o.object.computed &&
    o.object.property.name === 'auth'
  )
}
const AUTH_FUERA = /^(onAuthStateChange)$/

/** ¿Esta expresión es (o termina en) una cadena de Supabase? */
function esCadenaSupabase(n) {
  // `cadena.then((r) => leido(r))`: quien escribe la función recibe el `{ data, error }` y responde de él; lo
  // que sale ya no es el resultado crudo (export/recolectar.ts, 2026-11-26: `leido` lanza si `r.error`).
  // Lo que NO ve, por eso: un `.then((r) => r)` que lo pasa tal cual.
  if (
    n &&
    n.type === 'CallExpression' &&
    n.callee.type === 'MemberExpression' &&
    !n.callee.computed &&
    (n.callee.property.name === 'then' || n.callee.property.name === 'catch') &&
    n.arguments.length > 0
  )
    return false
  let cur = n
  while (cur) {
    if (
      cur.type === 'CallExpression' &&
      cur.callee.type === 'MemberExpression' &&
      !cur.callee.computed
    ) {
      const m = cur.callee.property.name
      const obj = cur.callee.object
      if (m === 'rpc') return true
      // (d) Auth (2026-12-17, el correo del olvido): `x.auth.m(…)` y `x.auth.admin.m(…)` devuelven también
      // `{ data, error }`, y la regla no los veía: `getUserById` sin `error` dejaba fuera de un aviso a una
      // persona sin rastro. Desde el 2026-12-17 también `getUser` y `getSession`; fuera, `onAuthStateChange`.
      if (esAuth(obj) && !AUTH_FUERA.test(m)) return true
      if (m === 'from') {
        const nombre =
          obj.type === 'Identifier'
            ? obj.name
            : obj.type === 'MemberExpression' && !obj.computed
              ? obj.property.name
              : ''
        if (!NO_SUPABASE.test(nombre) && cur.arguments.length === 1) return true
      }
      cur = obj
      continue
    }
    // (c) un helper que recibe el builder sin esperar y lo devuelve: `aplicarMatriculaActiva(s.from(…))`
    // (ciego hasta el 2026-12-17: el B1 lo arregló a mano y se dejó el seguimiento de la campaña). No
    // `Promise.all`/`Promise.resolve` (tienen su caso), ni un `f(await s.from(…))` (esperada: ya es el
    // resultado, y quien lo recibe responde de él).
    if (
      cur.type === 'CallExpression' &&
      !(
        cur.callee.type === 'MemberExpression' &&
        cur.callee.object.type === 'Identifier' &&
        cur.callee.object.name === 'Promise'
      ) &&
      cur.arguments.some(esBuilder)
    )
      return true
    // (d) Auth por su envoltorio: `llamarGoTrue('…', () => s.auth.admin.m(…))` devuelve el mismo `{ data, error }`
    // (más `indisponible`), y es como se llama a GoTrue en el flujo de altas.
    if (
      cur.type === 'CallExpression' &&
      cur.callee.type === 'Identifier' &&
      cur.callee.name === 'llamarGoTrue' &&
      cur.arguments[1] &&
      /ArrowFunctionExpression/.test(cur.arguments[1].type) &&
      cur.arguments[1].body.type !== 'BlockStatement'
    )
      return esCadenaSupabase(cur.arguments[1].body)
    // (b) la consulta armada en una variable y esperada después.
    if (cur.type === 'Identifier') return esConsultaEnVariable(cur)
    // (a) un ternario con una lectura en alguna rama (`c ? Promise.resolve(…) : s.from(…)`).
    if (cur.type === 'ConditionalExpression') return esBuilder(cur)
    if (cur.type === 'MemberExpression') {
      cur = cur.object
      continue
    }
    return false
  }
  return false
}

function desenvolver(n) {
  let cur = n
  let awaited = false
  for (;;) {
    if (!cur) return { expr: null, awaited }
    if (cur.type === 'AwaitExpression') {
      awaited = true
      cur = cur.argument
      continue
    }
    if (
      cur.type === 'TSAsExpression' ||
      cur.type === 'TSNonNullExpression' ||
      cur.type === 'ChainExpression'
    ) {
      cur = cur.expression
      continue
    }
    return { expr: cur, awaited }
  }
}

function funcionDe(nodo) {
  let c = nodo.parent
  while (c && !/Function/.test(c.type)) c = c.parent
  return c
}

/** Las referencias a `nombre` dentro de `raiz`, después de `desde`. */
function referencias(raiz, nombre, desde, sourceCode) {
  const out = []
  const visitar = (n, padre) => {
    if (!n || typeof n.type !== 'string') return
    if (n.type === 'Identifier' && n.name === nombre && n.range[0] > desde) {
      const esClave =
        padre && padre.type === 'Property' && padre.key === n && !padre.computed && !padre.shorthand
      const esMiembro =
        padre && padre.type === 'MemberExpression' && padre.property === n && !padre.computed
      if (!esClave && !esMiembro) out.push({ n, padre })
    }
    for (const k of sourceCode.visitorKeys[n.type] ?? []) {
      const v = n[k]
      if (Array.isArray(v)) v.forEach((x) => visitar(x, n))
      else visitar(v, n)
    }
  }
  visitar(raiz, null)
  return out
}

/** ¿Un bloque solo loguea (ni lanza, ni devuelve, ni asigna)? */
function soloLoguea(st) {
  if (!st) return true
  const sts = st.type === 'BlockStatement' ? st.body : [st]
  return sts.every(
    (x) =>
      x.type === 'ExpressionStatement' &&
      x.expression.type === 'CallExpression' &&
      x.expression.callee.type === 'MemberExpression' &&
      x.expression.callee.object.type === 'Identifier' &&
      /^(logger|console)$/.test(x.expression.callee.object.name)
  )
}

/**
 * ¿La referencia está solo como argumento de logger.* / console.*, o en la condición de un `if` cuya rama
 * solo loguea (`if (error) logger.warn(…)` y sigue como si nada)?
 */
function soloLog(ref) {
  let c = ref.n
  while (c && c.parent) {
    const p = c.parent
    if (p.type === 'IfStatement' && p.test === c) return soloLoguea(p.consequent) && !p.alternate
    if (
      p.type === 'CallExpression' &&
      p.callee.type === 'MemberExpression' &&
      p.callee.object.type === 'Identifier' &&
      /^(logger|console)$/.test(p.callee.object.name) &&
      p.arguments.includes(c)
    )
      return true
    if (/Statement|Declaration/.test(p.type)) return false
    c = p
  }
  return false
}

// --- 5, 6 y 7 (2026-12-03) ---
const AVISOS_A_SENTRY =
  /^(lecturaFallidaTrasEscritura|escrituraSecundariaFallida|captureException)$/
const MARCA = /^\s*(aviso|basta-sentry):\s*\S.{8,}/

/** 'log' (logger./console.), 'sentry' (lecturaFallidaTrasEscritura…), o false. */
function llamadaDeAviso(x) {
  if (x.type !== 'ExpressionStatement') return false
  const e = x.expression.type === 'AwaitExpression' ? x.expression.argument : x.expression
  if (e.type !== 'CallExpression') return false
  const c = e.callee
  if (
    c.type === 'MemberExpression' &&
    c.object.type === 'Identifier' &&
    /^(logger|console|Sentry)$/.test(c.object.name)
  )
    return c.object.name === 'Sentry' ? 'sentry' : 'log'
  if (c.type === 'Identifier' && AVISOS_A_SENTRY.test(c.name)) return 'sentry'
  return false
}

/** ¿Es un valor que SIGNIFICA algo (vacío, «no», «sí»)? `null` no: es la convención del #551. */
function valorQueSignifica(a) {
  if (!a) return false
  if (a.type === 'ArrayExpression') return a.elements.length === 0
  if (a.type === 'ObjectExpression') return a.properties.length === 0
  if (a.type === 'Literal')
    return a.value === false || a.value === true || a.value === 0 || a.value === ''
  if (a.type === 'Identifier') return a.name === 'undefined'
  if (a.type === 'NewExpression')
    return (
      a.callee.type === 'Identifier' &&
      /^(Set|Map)$/.test(a.callee.name) &&
      a.arguments.length === 0
    )
  return false
}

/**
 * ¿La cadena ESCRIBE (insert/update/upsert/delete, o remove/upload/move/copy de Storage)? La forma 5 es de
 * LECTURAS (las formas (a) y (b) de Jose): una escritura que contesta «no hecho» con su `false` es la forma
 * buena de la (c) (quitarFichero, sacarDeLaCola, recalcularTotal, registrarPasada; medido el 2026-12-03).
 * Mira también dentro de un helper que recibe el builder (`aplicarMatriculaActiva(s.from(…))`).
 */
const ESCRIBE = /^(insert|update|upsert|delete|remove|upload|move|copy)$/
function cadenaEscribe(n) {
  let cur = n
  while (cur) {
    if (
      cur.type === 'AwaitExpression' ||
      cur.type === 'TSAsExpression' ||
      cur.type === 'TSNonNullExpression'
    ) {
      cur = cur.type === 'AwaitExpression' ? cur.argument : cur.expression
      continue
    }
    if (cur.type === 'CallExpression') {
      if (cur.callee.type === 'MemberExpression' && !cur.callee.computed) {
        if (ESCRIBE.test(cur.callee.property.name)) return true
        cur = cur.callee.object
        continue
      }
      cur = cur.arguments[0]
      continue
    }
    if (cur.type === 'MemberExpression') {
      cur = cur.object
      continue
    }
    return false
  }
  return false
}

/** ¿La función devuelve JSX en algún `return` propio (un componente)? */
function devuelveJsx(fn) {
  let si = false
  const visitar = (n) => {
    if (!n || si || typeof n.type !== 'string') return
    if (n !== fn && /Function/.test(n.type)) return
    if (n.type === 'ReturnStatement' && n.argument && /^JSX/.test(n.argument.type)) {
      si = true
      return
    }
    for (const k of Object.keys(n)) {
      if (k === 'parent') continue
      const v = n[k]
      if (Array.isArray(v)) v.forEach(visitar)
      else if (v && typeof v.type === 'string') visitar(v)
    }
  }
  if (fn.body && fn.body.type !== 'BlockStatement') return /^JSX/.test(fn.body.type)
  visitar(fn.body)
  return si
}

/** El `if` cuya condición es (o contiene con `||`) el nodo dado. */
function ifDeLaCondicion(n) {
  let c = n
  while (c.parent && c.parent.type === 'LogicalExpression' && c.parent.operator === '||')
    c = c.parent
  return c.parent && c.parent.type === 'IfStatement' && c.parent.test === c ? c.parent : null
}

/** 'convierte' | 'sigue' | null, para el `if` que mira el error. */
function formaDelIf(ifNode) {
  const sts =
    ifNode.consequent.type === 'BlockStatement' ? ifNode.consequent.body : [ifNode.consequent]
  if (sts.length === 0) return null
  const ultimo = sts[sts.length - 1]
  if (ultimo.type === 'ReturnStatement')
    return valorQueSignifica(ultimo.argument) && sts.slice(0, -1).every(llamadaDeAviso)
      ? 'convierte'
      : null
  if (
    !ifNode.alternate &&
    sts.every(llamadaDeAviso) &&
    sts.some((x) => llamadaDeAviso(x) === 'sentry')
  )
    return 'sigue'
  return null
}

function marcado(sc, ifNode) {
  // El bloque de comentarios contiguo justo encima del `if` (una marca larga ocupa varias líneas `//`).
  const antes = sc.getCommentsBefore(ifNode)
  let linea = ifNode.loc.start.line
  for (let k = antes.length - 1; k >= 0; k--) {
    const c = antes[k]
    if (c.loc.end.line < linea - 1) break
    if (MARCA.test(c.value)) return true
    linea = c.loc.start.line
  }
  return false
}

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'problem',
    docs: { description: 'Una llamada a Supabase tiene que mirar su `error` (censo C).' },
    // `soloASentry` (la forma 7): apagada hasta el PR 2 (decisión de Jose del 2026-12-03, «una regla que marca en
    // rojo cuatro sitios que no se pueden arreglar todavía acaba desactivada»).
    schema: [
      {
        type: 'object',
        properties: { soloASentry: { type: 'boolean' } },
        additionalProperties: false,
      },
    ],
    messages: {
      sinError:
        'Lectura/escritura de Supabase sin mirar `error`: un fallo se leería como «no hay» o como «hecho». Mira el error (LecturaFallida o fail).',
      soloLog:
        '`error` solo se loguea (o ni eso): el fallo sigue leyéndose como «no hay». Lanza LecturaFallida o devuelve fail.',
      tirada: 'Llamada a Supabase esperada y tirada: si falla, nadie se entera.',
      convierte:
        '`error` mirado y convertido en un valor que significa algo (vacío, «no», «sí»): el fallo se lee como «no hay» o como regla. Lanza LecturaFallida, devuelve fail o `null` (#551).',
      nullComoVacio:
        'El `null` de este helper («no se pudo leer», #551) se convierte aquí en vacío o en «no»: el fallo se lee como «no hay» o como regla. Trátalo como fallo.',
      sinMarca:
        '`error` solo va a Sentry y se sigue: encima del `if`, `// aviso: <dónde lo ve quién lo resuelve>` o `// basta-sentry: <por qué basta>` (decisión de Jose del 2026-12-03).',
    },
  },
  create(context) {
    const sc = context.sourceCode
    const soloASentry = context.options[0]?.soloASentry === true
    const hallados = []

    const ifsVistos = new Set()
    function revisarIf(n, escribe) {
      const ifNode = ifDeLaCondicion(n)
      if (!ifNode || ifsVistos.has(ifNode)) return
      ifsVistos.add(ifNode)
      const forma = formaDelIf(ifNode)
      if (forma === 'convierte' && !escribe) hallados.push({ node: ifNode, messageId: 'convierte' })
      else if (soloASentry && forma === 'sigue' && !marcado(sc, ifNode))
        hallados.push({ node: ifNode, messageId: 'sinMarca' })
    }

    /** 6 · el valor de un helper (no una cadena de Supabase) que se convierte con `?? []` / `|| false`… */
    function revisarNullDelHelper(idNodo, declNodo) {
      if (idNodo.type !== 'Identifier') return
      const v = sc.getDeclaredVariables(declNodo).find((x) => x.name === idNodo.name)
      if (!v) return
      // Si en algún sitio se mira su `null` (`x === null`, `x !== null`…), quien llama ya trata el fallo (pinta
      // «no se pudo leer») y el `x ?? []` de después solo recorre lo que hay (BorradoDatos, la página de mensajes).
      const miraElNull = v.references.some((ref) => {
        const p = ref.identifier.parent
        return (
          p &&
          p.type === 'BinaryExpression' &&
          /^[!=]==?$/.test(p.operator) &&
          [p.left, p.right].some((x) => x.type === 'Literal' && x.value === null)
        )
      })
      // Un componente que, con el `null` de su lectura, no pinta nada (`if (!x) return null`): el aviso o la sección
      // desaparecen como si no hubiera nada (AvisoPeticionesOlvido, censo del 2026-12-03). Solo en una función que
      // devuelve JSX: en un helper, propagar el `null` es la convención del #551.
      const fnDecl = funcionDe(declNodo)
      if (fnDecl && devuelveJsx(fnDecl))
        for (const ref of v.references) {
          const ifNode = ifDeLaCondicion(
            ref.identifier.parent?.type === 'UnaryExpression'
              ? ref.identifier.parent
              : ref.identifier
          )
          const sinNada =
            ifNode &&
            (ifNode.test === ref.identifier.parent ||
              ifNode.test === ref.identifier ||
              ifNode.test.type === 'LogicalExpression') &&
            (ifNode.consequent.type === 'ReturnStatement'
              ? ifNode.consequent
              : ifNode.consequent.type === 'BlockStatement' && ifNode.consequent.body.length === 1
                ? ifNode.consequent.body[0]
                : null)
          if (
            sinNada &&
            sinNada.type === 'ReturnStatement' &&
            (!sinNada.argument ||
              (sinNada.argument.type === 'Literal' && sinNada.argument.value === null)) &&
            ref.identifier.parent?.type === 'UnaryExpression' &&
            ref.identifier.parent.operator === '!'
          )
            hallados.push({ node: ifNode, messageId: 'nullComoVacio' })
        }
      if (miraElNull) return
      for (const ref of v.references) {
        const p = ref.identifier.parent
        if (
          p &&
          p.type === 'LogicalExpression' &&
          (p.operator === '??' || p.operator === '||') &&
          p.left === ref.identifier &&
          valorQueSignifica(p.right)
        )
          hallados.push({ node: p, messageId: 'nullComoVacio' })
      }
    }
    const esLlamadaDeHelper = (e) =>
      !!e &&
      e.type === 'CallExpression' &&
      !esCadenaSupabase(e) &&
      !(
        e.callee.type === 'MemberExpression' &&
        e.callee.object.type === 'Identifier' &&
        e.callee.object.name === 'Promise'
      )

    function revisarIfsDelError(idNodo, declNodo, escribe) {
      const fn = funcionDe(declNodo) ?? sc.ast
      if (idNodo.type === 'ObjectPattern') {
        const prop = idNodo.properties.find(
          (p) =>
            p.type === 'Property' &&
            !p.computed &&
            p.key.type === 'Identifier' &&
            p.key.name === 'error'
        )
        if (!prop || prop.value.type !== 'Identifier') return
        for (const r of referencias(fn, prop.value.name, declNodo.range[1], sc))
          revisarIf(r.n, escribe)
      } else if (idNodo.type === 'Identifier') {
        for (const r of referencias(fn, idNodo.name, declNodo.range[1], sc))
          if (
            r.padre &&
            r.padre.type === 'MemberExpression' &&
            r.padre.object === r.n &&
            !r.padre.computed &&
            r.padre.property.name === 'error'
          )
            revisarIf(r.padre, escribe)
      }
    }

    function revisarPatron(idNodo, declNodo, escribe) {
      const fn = funcionDe(declNodo) ?? sc.ast
      if (idNodo.type === 'ObjectPattern') {
        const prop = idNodo.properties.find(
          (p) =>
            p.type === 'Property' &&
            !p.computed &&
            p.key.type === 'Identifier' &&
            p.key.name === 'error'
        )
        if (!prop) {
          hallados.push({ node: idNodo, messageId: 'sinError' })
          return
        }
        const local =
          prop.value.type === 'Identifier'
            ? prop.value.name
            : prop.value.type === 'AssignmentPattern' && prop.value.left.type === 'Identifier'
              ? prop.value.left.name
              : null
        if (!local) return
        const refs = referencias(fn, local, declNodo.range[1], sc)
        if (refs.length === 0 || refs.every(soloLog)) {
          hallados.push({ node: prop, messageId: 'soloLog' })
          return
        }
        for (const r of refs) revisarIf(r.n, escribe)
      } else if (idNodo.type === 'Identifier') {
        const refs = referencias(fn, idNodo.name, declNodo.range[1], sc)
        const leeError = refs.some(
          (r) =>
            r.padre &&
            r.padre.type === 'MemberExpression' &&
            r.padre.object === r.n &&
            !r.padre.computed &&
            r.padre.property.name === 'error' &&
            !soloLog({ n: r.padre })
        )
        // Se devuelve, se pasa entero a una función o se mete en una lista (`for (const r of [a, b]) if
        // (r.error) …`, el patrón de leer-panel-becas; cruce con el censo del 2026-11-25): quien lo
        // recibe es quien mira el error.
        const seDevuelveOSePasa = refs.some(
          (r) =>
            r.padre &&
            (r.padre.type === 'ReturnStatement' ||
              (r.padre.type === 'CallExpression' && r.padre.arguments.includes(r.n)) ||
              r.padre.type === 'ArrowFunctionExpression' ||
              r.padre.type === 'ArrayExpression')
        )
        if (!leeError && !seDevuelveOSePasa) hallados.push({ node: idNodo, messageId: 'sinError' })
        for (const r of refs)
          if (
            r.padre &&
            r.padre.type === 'MemberExpression' &&
            r.padre.object === r.n &&
            !r.padre.computed &&
            r.padre.property.name === 'error'
          )
            revisarIf(r.padre, escribe)
      }
    }

    return {
      VariableDeclarator(node) {
        // (b) una consulta guardada sin esperar: se apunta para cuando se espere.
        if (
          node.id.type === 'Identifier' &&
          node.init &&
          esBuilder(desenvolver(node.init).expr) &&
          !desenvolver(node.init).awaited
        ) {
          const f = funcionDeNodo(node)
          if (!consultasEnVariable.has(f)) consultasEnVariable.set(f, new Set())
          consultasEnVariable.get(f).add(node.id.name)
        }
        const { expr, awaited } = desenvolver(node.init)
        if (!expr || !awaited) return
        if (esCadenaSupabase(expr)) {
          revisarPatron(node.id, node, cadenaEscribe(expr))
          return
        }
        if (esLlamadaDeHelper(expr)) revisarNullDelHelper(node.id, node)
        // 5 y 7 miran el `if` que trata el error, venga de donde venga el resultado: también el de un helper que
        // devuelve el builder (`aplicarMatriculaActiva(s.from(…))`) o una consulta armada en una variable y
        // esperada después (los dos ciegos de 1-4, arriba). Un `{ error }` esperado y convertido en vacío es el
        // defecto aunque la regla no sepa que es Supabase.
        revisarIfsDelError(node.id, node, cadenaEscribe(expr))
        // Promise.all([...]) destructurado
        if (
          expr.type === 'CallExpression' &&
          expr.callee.type === 'MemberExpression' &&
          expr.callee.object.type === 'Identifier' &&
          expr.callee.object.name === 'Promise' &&
          /^all(Settled)?$/.test(expr.callee.property.name) &&
          node.id.type === 'ArrayPattern' &&
          expr.arguments[0] &&
          expr.arguments[0].type === 'ArrayExpression'
        ) {
          expr.arguments[0].elements.forEach((el, i) => {
            const pat = node.id.elements[i]
            if (el && pat && esCadenaSupabase(desenvolver(el).expr))
              revisarPatron(pat, node, cadenaEscribe(desenvolver(el).expr))
            else if (el && pat && esLlamadaDeHelper(desenvolver(el).expr))
              revisarNullDelHelper(pat, node)
          })
        }
      },
      LogicalExpression(node) {
        if (node.operator !== '??' && node.operator !== '||') return
        if (!valorQueSignifica(node.right)) return
        const { expr, awaited } = desenvolver(node.left)
        if (awaited && esLlamadaDeHelper(expr)) hallados.push({ node, messageId: 'nullComoVacio' })
      },
      ExpressionStatement(node) {
        const { expr, awaited } = desenvolver(node.expression)
        if (awaited && expr && esCadenaSupabase(expr)) hallados.push({ node, messageId: 'tirada' })
      },
      'Program:exit'() {
        for (const h of hallados) context.report(h)
      },
    }
  },
}
