import {
  rolDeDireccion,
  rolDeFamilia,
  rolDelPersonal,
} from '@/features/centros/contexto/puertas-de-area'
import type { Rol } from '@/features/centros/contexto/resolver'

/**
 * Las áreas de la app en un centro: las que la web abre a esa persona en ese centro, con sus funciones de puerta
 * (`puertas-de-area.ts`). Dirección (la admin, la directora y el superusuario) → `direccion`; la profesora →
 * `profesora`; el tutor legal y el autorizado → `familia`.
 *
 * Una persona puede tener dos en el mismo centro: la profesora que es madre en su mismo centro tiene `profesora` y
 * `familia`, en la app como en la web (decisión del 2026-12-28, «la profesora que es madre en su mismo centro entra
 * como familia»). Dirección tiene solo la suya, aunque tenga un vínculo de familia en el centro (decisión del
 * 2026-12-28, «Dirección sigue fuera de /family, y ahora se sostiene sola»).
 */
export type AreaDeLaApp = 'familia' | 'profesora' | 'direccion'

type Contexto = {
  rol: Rol
  roles: readonly Rol[]
  rolActivo: Rol
  esResponsable: boolean
  esSuperusuario: boolean
} | null

/** Todas las áreas de la persona en el centro, en el orden en que la app las ofrece. */
export function areasDeLaApp(contexto: Contexto): AreaDeLaApp[] {
  if (rolDeDireccion(contexto)) return ['direccion']
  const areas: AreaDeLaApp[] = []
  if (rolDelPersonal(contexto) === 'profe') areas.push('profesora')
  if (rolDeFamilia(contexto)) areas.push('familia')
  return areas
}

/**
 * El área en la que está ahora: la del perfil que lleva puesto (`rolActivo`, de `X-Nido-Perfil`). Sin elegir, el rol
 * más alto, como hasta ahora.
 */
export function areaDeLaApp(contexto: Contexto): AreaDeLaApp | null {
  const areas = areasDeLaApp(contexto)
  if (!contexto || areas.length === 0) return null
  const activo = contexto.rolActivo
  if ((activo === 'tutor_legal' || activo === 'autorizado') && areas.includes('familia'))
    return 'familia'
  return areas[0]!
}
