/**
 * Los menús de la app por área (decisión del 2026-12-27, «Los tres menús inferiores que propones, por buenos tal
 * cual»: docs/specs/app-movil/decisiones/2026-12-27-los-tres-menus-inferiores.md). Cada entrada es una clave de
 * destino; su texto sale de `app.destinos.<clave>` de los mensajes, en los tres idiomas.
 *
 * El área la decide el servidor con las mismas puertas que la web (`src/lib/app-movil/perfiles.ts`); aquí solo se
 * dice qué se enseña en cada una.
 */

export type Area = 'familia' | 'profesora' | 'direccion'

export type Destino =
  | 'inicio'
  | 'mensajes'
  | 'fotos'
  | 'autorizaciones'
  | 'calendario'
  | 'agenda_diaria'
  | 'pendientes'
  | 'ninos_familias'
  | 'aulas'
  | 'recibos'
  | 'informes'
  | 'citas'
  | 'recordatorios'
  | 'documentos_centro'
  | 'menu_comida'
  | 'servicios'
  | 'centro'
  | 'familias'
  | 'organizacion'
  | 'entradas'
  | 'dinero'
  | 'autorizaciones_fotos'
  | 'comunicacion'
  | 'rgpd'

/** El menú inferior: 5 sitios por área, en este orden. */
export const MENU_INFERIOR: Record<Area, readonly Destino[]> = {
  familia: ['inicio', 'mensajes', 'fotos', 'autorizaciones', 'calendario'],
  profesora: ['inicio', 'agenda_diaria', 'mensajes', 'fotos', 'autorizaciones'],
  direccion: ['inicio', 'pendientes', 'mensajes', 'ninos_familias', 'aulas'],
}

/**
 * Lo que va en el menú de las tres rayas, en el orden de la decisión. Perfil, Cambiar de perfil, Idioma y Salir no
 * están aquí: van al pie de las tres rayas en las TRES áreas (`PIE_TRES_RAYAS`).
 */
export const MENU_TRES_RAYAS: Record<Area, readonly Destino[]> = {
  familia: ['recibos', 'informes', 'citas', 'recordatorios', 'documentos_centro'],
  profesora: [
    'calendario',
    'menu_comida',
    'servicios',
    'citas',
    'centro',
    'familias',
    'informes',
    'recordatorios',
  ],
  direccion: [
    'organizacion',
    'entradas',
    'dinero',
    'autorizaciones_fotos',
    'informes',
    'comunicacion',
    'rgpd',
  ],
}

export type AccionDelPie = 'perfil' | 'cambiar_perfil' | 'idioma' | 'salir'

export const PIE_TRES_RAYAS: readonly AccionDelPie[] = [
  'perfil',
  'cambiar_perfil',
  'idioma',
  'salir',
]

/** El grupo RGPD de Dirección es solo de la titular del centro (la admin; ni la directora ni el superusuario). */
export function menuTresRayas(
  area: Area,
  perfil: { esResponsable: boolean; esSuperusuario: boolean }
): readonly Destino[] {
  const lista = MENU_TRES_RAYAS[area]
  return area === 'direccion' && !(perfil.esResponsable && !perfil.esSuperusuario)
    ? lista.filter((d) => d !== 'rgpd')
    : lista
}
