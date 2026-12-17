/**
 * Con un curso activo, cambiar de curso es pasar de curso (`cerrar_curso`): cierra lo del curso que sale y pasa a
 * activas las matrículas del que entra. «Activar» solo activa el primer curso de un centro (decisión del
 * 2026-12-16). La acción, el botón y la página dicen lo mismo con esto.
 */
export const ERROR_CAMBIAR_ACTIVO = 'curso.errors.cambiar_activo_pasar_de_curso'

export function hrefPasarDeCurso(locale: string, cursoId: string): string {
  return `/${locale}/admin/pasar-de-curso?curso=${encodeURIComponent(cursoId)}`
}
