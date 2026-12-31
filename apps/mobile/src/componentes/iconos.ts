import type Ionicons from '@expo/vector-icons/Ionicons'
import type { ComponentProps } from 'react'

import type { DestinoInferior } from '../navegacion/menus'

/**
 * Los iconos de la app: una sola familia, Ionicons (decisión del 2026-12-31, «que sea la misma familia de iconos en
 * toda la app»: docs/specs/app-movil/decisiones/2026-12-31-el-menu-inferior-lleva-iconos.md). Cada sitio del menú
 * inferior tiene dos: el lleno para el activo y el de contorno para los demás. El tipo obliga a que cada destino que
 * puede ir abajo tenga el suyo, y a que el nombre exista en Ionicons.
 */
export type NombreIcono = ComponentProps<typeof Ionicons>['name']

export const ICONO_INFERIOR: Record<
  DestinoInferior,
  { lleno: NombreIcono; contorno: NombreIcono }
> = {
  inicio: { lleno: 'home', contorno: 'home-outline' },
  mensajes: { lleno: 'chatbubbles', contorno: 'chatbubbles-outline' },
  fotos: { lleno: 'images', contorno: 'images-outline' },
  autorizaciones: { lleno: 'document-text', contorno: 'document-text-outline' },
  agenda_diaria: { lleno: 'journal', contorno: 'journal-outline' },
  pendientes: { lleno: 'checkbox', contorno: 'checkbox-outline' },
  ninos_familias: { lleno: 'people', contorno: 'people-outline' },
  // El avatar (decisión del 2026-12-31). En el tramo 3, con la subida del avatar, el botón enseña la foto de la persona
  // y este icono queda de respaldo (2026-12-31-el-boton-de-perfil-ensenara-la-foto-cuando-haya-avatar.md).
  perfil: { lleno: 'person-circle', contorno: 'person-circle-outline' },
}

/** Las tres rayas de la cabecera. */
export const ICONO_TRES_RAYAS: NombreIcono = 'menu'
