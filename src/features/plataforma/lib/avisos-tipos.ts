/**
 * Los tipos de aviso de plataforma (decisión de Jose del 2026-12-03, `20270226120000`). Cada uno, un sitio
 * que solo puede arreglar quien opera la plataforma. El CHECK de `avisos_plataforma.tipo` tiene esta misma
 * lista; un tipo nuevo va en los dos (y en `plataforma.avisos.tipos` de los tres idiomas). Aparte de
 * `avisos.ts` porque aquel es solo de servidor y la lista la usa también el panel.
 */
export const TIPOS_AVISO_PLATAFORMA = [
  'intento_de_entrada_sin_apuntar',
  'avatar_de_cuenta_borrada',
  'export_sin_registrar',
  'retencion_con_fallos',
  // `20270227120000`: la cuenta de Auth que no se borró ni se anonimizó (borrarCuentasDeAuth).
  'cuenta_auth_sin_borrar',
] as const
export type TipoAvisoPlataforma = (typeof TIPOS_AVISO_PLATAFORMA)[number]
