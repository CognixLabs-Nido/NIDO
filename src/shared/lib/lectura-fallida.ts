/**
 * Una lectura que falló NO es «no hay» (censo C, decisión de Jose del 2026-11-25). Antes, cientos de
 * lecturas tomaban el error de Supabase por una lista vacía, un cero o un null, y la pantalla decía «no hay
 * nada» cuando lo que pasaba es que no se pudo leer.
 *
 * La regla: quien lee mira `error` y, si lo hay, lanza `LecturaFallida` (en una consulta, una página o una
 * ruta) o contesta `fail('common.lectura_fallida')` (en una acción). Una página que lanza la pinta el
 * `error.tsx` de su sección («No se ha podido leer»); una sección aislada, `LimiteSeccion`. Lo vigila la
 * regla de lint `nido/lectura-mira-el-error`.
 *
 * El mensaje no lleva datos personales: el nombre de quien leía y el de Postgres/PostgREST.
 */
/**
 * El `digest` de una lectura (decisiones del 2026-12-20, «un crash no se ve como una lectura fallida»). En
 * producción Next no le pasa al navegador ni el nombre ni el mensaje de un error del servidor: solo el `digest`,
 * y respeta el que ya trae el error (`next/dist/server/app-render/create-error-handler.js`, «If the error
 * already has a digest, respect the original digest»). Este prefijo es lo único que le dice al `error.tsx`, a
 * `LimiteSeccion` o a quien recoge el rechazo de una acción que lo que falló fue una lectura y no el programa.
 *
 * El resto del `digest` es distinto en cada lectura, a propósito: Next guarda los errores de una petición por su
 * `digest`, y uno repetido lo toma por el mismo error ya visto y reporta el PRIMERO en su lugar (mismo fichero,
 * `reactServerErrors.get(err.digest)`). Con un `digest` fijo, la segunda lectura caída de una página no llegaría a
 * Sentry con su `donde`.
 */
export const PREFIJO_DIGEST_LECTURA = 'NIDO_LECTURA_FALLIDA:'

let contador = 0
function digestDeLectura(): string {
  contador += 1
  return `${PREFIJO_DIGEST_LECTURA}${Date.now().toString(36)}.${contador.toString(36)}.${Math.random().toString(36).slice(2, 8)}`
}

export class LecturaFallida extends Error {
  readonly donde: string
  readonly codigo: string | null
  readonly digest: string

  constructor(donde: string, causa: { message?: string; code?: string } | null | undefined) {
    super(`No se pudo leer (${donde}): ${causa?.message ?? 'sin respuesta'}`)
    this.name = 'LecturaFallida'
    this.donde = donde
    this.codigo = causa?.code ?? null
    this.digest = digestDeLectura()
  }
}

export function esLecturaFallida(e: unknown): e is LecturaFallida {
  return e instanceof LecturaFallida || (e instanceof Error && e.name === 'LecturaFallida')
}

export function tieneDigest(e: unknown): e is { digest: string } {
  return (
    typeof e === 'object' &&
    e !== null &&
    'digest' in e &&
    typeof e.digest === 'string' &&
    e.digest !== ''
  )
}

/**
 * ¿Lo que recogió un límite (el `error.tsx` común, `LimiteSeccion`) fue una lectura? Una `LecturaFallida` del
 * navegador se reconoce por su tipo; una del servidor llega sin nombre, solo con el `digest`, y se reconoce por
 * el prefijo. Todo lo demás es un fallo del programa.
 */
export function seVeComoLectura(e: unknown): boolean {
  return esLecturaFallida(e) || (tieneDigest(e) && e.digest.startsWith(PREFIJO_DIGEST_LECTURA))
}

/**
 * El rechazo de una ACCIÓN que recoge quien la llamó (decisión del 2026-12-20, «NinoAgendaCard distingue por el
 * `digest`»): con `digest`, y que no sea el de una lectura, es un error que la acción lanzó en el servidor, un
 * fallo del programa. Sin `digest` es la red (la petición no llegó o no volvió), y eso se reintenta. Que en
 * producción el rechazo traiga el `digest` lo mide Pantallas (`scripts/ci/cartel-sondas/`).
 */
export function rechazoEsFalloDelPrograma(e: unknown): boolean {
  return tieneDigest(e) && !seVeComoLectura(e)
}
