import type { Database } from '@/types/db'

/**
 * Versiones VIGENTES del consentimiento, POR TIPO (Decisión #13 de
 * `docs/specs/proteccion-datos.md`). El versionado es independiente por tipo:
 * al cambiar el texto legal de un tipo se sube SOLO su versión → re-consentimiento
 * (mostrar de nuevo cuando la versión vigente > la última aceptada). El mecanismo
 * de re-consentimiento existe (comparar este catálogo con la última fila no
 * revocada de `consentimientos`), pero no se dispara hasta el primer cambio de
 * texto post-lanzamiento (no hay usuarios reales hasta cerrar F11).
 *
 * Sustituye al antiguo `CONSENT_VERSION = 'v1.0'` único hardcoded. Hoy todos
 * arrancan en `v1.0` (marcador); el texto definitivo del abogado, al cierre de
 * F11, subirá la versión del tipo que cambie.
 *
 * El tipo `imagen` se captura POR NIÑO en `consentimientos` (IU-0): lo otorgan la
 * firma F8 (vía A) y el checkbox del alta (vía B, IU-2, con esta versión). No pasa por
 * los RPC de cuenta (`registrar_consentimiento`), sino por `otorgar_consentimiento_imagen`.
 */
export type ConsentTipo = Database['public']['Enums']['consentimiento_tipo']

export const CONSENT_VERSIONS: Record<ConsentTipo, string> = {
  terminos: 'v1.0',
  privacidad: 'v1.0',
  // v2.0 (F11-F): `datos_medicos` pasó de consentimiento de tratamiento a ACUSE de
  // confidencialidad (texto nuevo, sin firma). Las filas v1.0 quedan como histórico.
  datos_medicos: 'v2.0',
  imagen: 'v1.0',
  // Fase 10 (`20270126120000`): el «no» de la imagen, con su tipo, para que los lectores del «sí»
  // (que filtran `imagen`) no lo lean como un «sí». Mismo texto que el «sí»: es la respuesta a la
  // misma pregunta.
  imagen_denegada: 'v1.0',
}

/** Tipos obligatorios en el alta (los que se capturan en accept-invitation). */
export const CONSENT_OBLIGATORIOS: ConsentTipo[] = ['terminos', 'privacidad']

/**
 * Mecanismo de re-consentimiento (#13): TRUE si la versión aceptada por el
 * usuario para un tipo quedó por debajo de la vigente (o nunca aceptó). Lo usa
 * la puerta del acuse al entrar (`acusesQueFaltan`, el proxy y `/aceptar-terminos`,
 * decisión de Jose del 2026-12-03).
 */
export function necesitaReconsentimiento(
  tipo: ConsentTipo,
  versionAceptada: string | null
): boolean {
  return versionAceptada !== CONSENT_VERSIONS[tipo]
}
