/**
 * El nombre de un niño (o de quien sea) para pintarlo, ordenarlo o buscarlo.
 *
 * `ninos.apellidos` es una columna generada de los dos apellidos y es NULL cuando el niño no tiene
 * primer apellido (20270112120000). Interpolarla tal cual imprime «Ana null» en una plantilla, y
 * `apellidos.charAt(0)` lanza. Todo `apellidos` que se pinta, se ordena o se busca pasa por aquí: lo
 * vigila `scripts/check-apellidos-null.mjs`.
 */
export interface ConNombre {
  nombre: string
  apellidos: string | null
}

/** «Nombre Apellidos», o solo «Nombre» si no hay apellidos. Nunca «null». */
export function nombreCompleto(n: ConNombre): string {
  return [n.nombre, n.apellidos].filter(Boolean).join(' ')
}

/** Las iniciales en mayúsculas (la del nombre y la del primer apellido, si la hay), o «?». */
export function iniciales(n: ConNombre): string {
  return ((n.nombre ?? '').charAt(0) + (n.apellidos ?? '').charAt(0)).toUpperCase() || '?'
}
