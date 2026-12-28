import en from '../../../../messages/en.json'
import es from '../../../../messages/es.json'
import va from '../../../../messages/va.json'

/**
 * Los textos de la app son los de la web (`messages/*.json` de la raíz, regla 7: es, en y va): lo suyo está en el
 * espacio `app`, y los errores que contesta la API (`auth.login.errors.…`, `common.lectura_fallida`…) se leen con
 * la misma clave que en la web.
 */
export type Idioma = 'es' | 'en' | 'va'

const MENSAJES: Record<Idioma, unknown> = { es, en, va }

/** El idioma del dispositivo, a uno de los tres: el valenciano llega como `ca`. Cualquier otro, castellano. */
export function idiomaDelDispositivo(codigo: string | null | undefined): Idioma {
  const c = (codigo ?? '').toLowerCase()
  if (c === 'en') return 'en'
  if (c === 'ca' || c === 'va') return 'va'
  return 'es'
}

/** El texto de una clave (con puntos), o la clave misma si no existe: un hueco se ve, no se inventa. */
export function texto(idioma: Idioma, clave: string): string {
  let nodo: unknown = MENSAJES[idioma]
  for (const parte of clave.split('.')) {
    if (nodo && typeof nodo === 'object' && parte in nodo)
      nodo = (nodo as Record<string, unknown>)[parte]
    else return clave
  }
  return typeof nodo === 'string' ? nodo : clave
}
