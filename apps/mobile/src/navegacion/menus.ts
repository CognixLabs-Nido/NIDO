/**
 * Los menús de la app por área (decisión del 2026-12-27, «Los tres menús inferiores que propones, por buenos tal
 * cual»: docs/specs/app-movil/decisiones/2026-12-27-los-tres-menus-inferiores.md; el quinto sitio, «Perfil», y lo
 * que cae de cada menú, de la del 2026-12-28: 2026-12-28-el-boton-de-perfil-siempre-y-lo-que-cae-de-cada-menu.md).
 * Cada entrada es una clave de destino; su texto sale de `app.destinos.<clave>` de los mensajes, en los tres
 * idiomas.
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
  | 'perfil'

/** Los destinos que pueden ir en el menú inferior: cada uno tiene su icono (`ICONO_INFERIOR`). */
export type DestinoInferior = Extract<
  Destino,
  | 'inicio'
  | 'mensajes'
  | 'fotos'
  | 'autorizaciones'
  | 'agenda_diaria'
  | 'pendientes'
  | 'ninos_familias'
  | 'perfil'
>

/**
 * El menú inferior: 5 sitios por área, en este orden. El quinto es «Perfil» en las tres (decisión del 2026-12-28):
 * en familia cae Calendario, en la profesora Fotos y en Dirección Aulas, que ya está dentro de Organización.
 */
export const MENU_INFERIOR: Record<Area, readonly DestinoInferior[]> = {
  familia: ['inicio', 'mensajes', 'fotos', 'autorizaciones', 'perfil'],
  profesora: ['inicio', 'agenda_diaria', 'mensajes', 'autorizaciones', 'perfil'],
  direccion: ['inicio', 'pendientes', 'mensajes', 'ninos_familias', 'perfil'],
}

/**
 * Lo que va en el menú de las tres rayas, en el orden de la decisión, con lo que cae del menú inferior al principio.
 * Idioma y Salir no están aquí: van al pie de las tres rayas en las TRES áreas (`PIE_TRES_RAYAS`). Perfil y Cambiar de
 * perfil ya no van en las tres rayas: están en el quinto sitio (decisión del 2026-12-28).
 */
export const MENU_TRES_RAYAS: Record<Area, readonly Destino[]> = {
  familia: ['calendario', 'recibos', 'informes', 'citas', 'recordatorios', 'documentos_centro'],
  profesora: [
    'fotos',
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

export type AccionDelPie = 'idioma' | 'salir'

export const PIE_TRES_RAYAS: readonly AccionDelPie[] = ['idioma', 'salir']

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
