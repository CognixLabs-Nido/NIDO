import {
  rolDeDireccion,
  rolDeFamilia,
  rolDelPersonal,
} from '@/features/centros/contexto/puertas-de-area'
import type { Rol } from '@/features/centros/contexto/resolver'

/**
 * El área de la app en un centro (decisión del 2026-12-27, «la app hace de momento lo mismo que la web»): la misma
 * que la web abre a esa persona en ese centro, con sus funciones de puerta (`puertas-de-area.ts`), sobre el rol de
 * más privilegios del centro. Dirección (la admin, la directora y el superusuario) → `direccion`; la profesora →
 * `profesora`; el tutor legal y el autorizado → `familia`.
 *
 * Así una profesora que además es tutora legal en su mismo centro tiene aquí el área de la profesora, como en la
 * web, donde el área de la familia no se le sirve (lo que ve hoy se mide aparte: decisión del 2026-12-27 sobre la
 * profesora que es madre).
 */
export type AreaDeLaApp = 'familia' | 'profesora' | 'direccion'

export function areaDeLaApp(
  contexto: { rol: Rol; esResponsable: boolean; esSuperusuario: boolean } | null
): AreaDeLaApp | null {
  if (rolDeDireccion(contexto)) return 'direccion'
  if (rolDelPersonal(contexto) === 'profe') return 'profesora'
  if (rolDeFamilia(contexto)) return 'familia'
  return null
}
