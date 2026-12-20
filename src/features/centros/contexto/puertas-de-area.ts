import type { Rol } from './resolver'

/**
 * Quién entra en cada área de la app (decisión del 2026-12-21, «las 57 pasan a una función por área, como la pantalla
 * del aula»). Antes, cada página y cada layout escribía su puerta a mano (`if (rol !== 'admin') redirect(...)`), 31
 * veces y con 7 reglas distintas; ahora la página pasa su contexto a la función de su área y, si devuelve `null`, no
 * se sirve. Las mide `__tests__/puertas-de-area.test.ts` rol por rol (directora y superusuario incluidos), el guard
 * `puertas-de-area-desde-la-funcion.test.ts` exige que cada página la use, y `e2e/pantallas/puertas-de-area.spec.ts`
 * entra con sesión real por cada área.
 *
 * Lo que mira cada una es el contexto del centro activo (`requireContextoCentro`). `rol` es el de más privilegios en
 * ese centro; `'admin'` es Dirección, también la directora (`rolDeLaApp`) y el superusuario. Lo exclusivo de la admin
 * del centro va por `esResponsable`, que el superusuario también tiene. Con `null` (sin contexto), ninguna abre.
 *
 * Qué NO decide nada de esto: lo que la base deja leer o escribir. La RLS sigue autorizando cada fila.
 */

type Contexto = { rol: Rol; esResponsable: boolean; esSuperusuario: boolean } | null

/** Dirección (`/admin`): la admin del centro, la directora y el superusuario. */
export function rolDeDireccion(contexto: Contexto): 'admin' | null {
  return contexto?.rol === 'admin' ? 'admin' : null
}

/**
 * Lo exclusivo de la titular del centro (`/admin/datos-bloqueados`, la regla de `privado.es_titular`): la admin del
 * centro. Ni la directora (no es responsable) ni el superusuario (es responsable en la app, pero no titular: la base le
 * contesta 42501, PR-B1).
 */
export function rolDeTitular(contexto: Contexto): 'admin' | null {
  return contexto?.rol === 'admin' && contexto.esResponsable && !contexto.esSuperusuario
    ? 'admin'
    : null
}

/** El personal del centro (`/teacher`, y quien publica un anuncio): la profesora y Dirección. */
export function rolDelPersonal(contexto: Contexto): 'admin' | 'profe' | null {
  const rol = contexto?.rol
  return rol === 'admin' || rol === 'profe' ? rol : null
}

/** Lo que es solo de la profesora (`/teacher/familias`, las familias de SUS aulas): Dirección tiene su propia lista. */
export function rolDeLaProfesora(contexto: Contexto): 'profe' | null {
  return contexto?.rol === 'profe' ? 'profe' : null
}

/** Lo que es solo de la familia (`/family/autorizaciones`): el tutor legal y el autorizado. */
export function rolDeFamilia(contexto: Contexto): 'tutor_legal' | 'autorizado' | null {
  const rol = contexto?.rol
  return rol === 'tutor_legal' || rol === 'autorizado' ? rol : null
}

/** El área de la familia (`/family`, y su calendario): la familia, y Dirección, que la ve tal como la ve la familia. */
export function rolDelAreaFamilia(
  contexto: Contexto
): 'tutor_legal' | 'autorizado' | 'admin' | null {
  const rol = contexto?.rol
  return rol === 'tutor_legal' || rol === 'autorizado' || rol === 'admin' ? rol : null
}

/** Las comunicaciones (`/messages`, `/citas`, `/reminders`): cualquiera con rol en el centro, de los cuatro. */
export function rolDeComunicaciones(contexto: Contexto): Rol | null {
  const rol = contexto?.rol
  return rol === 'admin' || rol === 'profe' || rol === 'tutor_legal' || rol === 'autorizado'
    ? rol
    : null
}
