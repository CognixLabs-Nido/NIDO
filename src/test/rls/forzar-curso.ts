import { consultaBase } from './columnas-vivas'

/**
 * Saca un curso de «activo» a «cerrado» SIN `cerrar_curso`: como `postgres` en la BD efímera del CI y con el marcador
 * que solo pone `cerrar_curso` (la puerta del curso activo, 20270228120000). Monta el estado que dejaba «Activar»
 * antes de la puerta: el curso cerrado con sus matrículas y asignaciones vivas, y el centro sin curso activo. Ninguna
 * sesión ni la clave de servicio pueden hacerlo ya (L11 de docs/specs/profesora-ve-su-centro.md): quien lo use lo
 * dice en su test.
 */
export function forzarCursoCerradoSinCerrarCurso(cursoId: string): void {
  if (!/^[0-9a-f-]{36}$/.test(cursoId))
    throw new Error(`forzarCursoCerradoSinCerrarCurso: id raro (${cursoId})`)
  consultaBase(`BEGIN;
SELECT set_config('app.cerrar_curso', '${cursoId}', true);
UPDATE public.cursos_academicos SET estado = 'cerrado' WHERE id = '${cursoId}' AND estado = 'activo';
COMMIT;`)
}
