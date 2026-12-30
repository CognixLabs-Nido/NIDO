/**
 * Los valores de un texto de la web (`messages/*.json`, formato ICU como el de next-intl): `{nombre}`, y
 * `{n, plural, =0 {…} one {…} other {…}}` o `{x, select, a {…} other {…}}`, con `#` por el número. En es, en y va,
 * «one» es exactamente 1. Un valor que no llega se deja como está: un hueco se ve, no se inventa.
 */
export type Valores = Record<string, string | number>

export function formatear(plantilla: string, valores?: Valores): string {
  if (!valores || !plantilla.includes('{')) return plantilla
  let salida = ''
  let i = 0
  while (i < plantilla.length) {
    const c = plantilla[i]!
    if (c !== '{') {
      salida += c
      i++
      continue
    }
    const fin = cierre(plantilla, i)
    if (fin < 0) return salida + plantilla.slice(i)
    salida += bloque(plantilla.slice(i + 1, fin), valores) ?? plantilla.slice(i, fin + 1)
    i = fin + 1
  }
  return salida
}

/** El índice de la `}` que cierra la `{` de `desde`, o -1. */
function cierre(s: string, desde: number): number {
  let nivel = 0
  for (let j = desde; j < s.length; j++) {
    if (s[j] === '{') nivel++
    else if (s[j] === '}' && --nivel === 0) return j
  }
  return -1
}

function bloque(dentro: string, valores: Valores): string | null {
  const coma = dentro.indexOf(',')
  if (coma < 0) {
    const v = valores[dentro.trim()]
    return v === undefined ? null : String(v)
  }
  const nombre = dentro.slice(0, coma).trim()
  const resto = dentro.slice(coma + 1)
  const coma2 = resto.indexOf(',')
  if (coma2 < 0) return null
  const tipo = resto.slice(0, coma2).trim()
  const v = valores[nombre]
  if (v === undefined) return null
  const opciones = leerOpciones(resto.slice(coma2 + 1))
  if (tipo === 'plural') {
    const n = Number(v)
    const cuerpo =
      opciones.get(`=${n}`) ?? (n === 1 ? opciones.get('one') : undefined) ?? opciones.get('other')
    return cuerpo === undefined ? null : formatear(cuerpo.replace(/#/g, String(n)), valores)
  }
  if (tipo === 'select') {
    const cuerpo = opciones.get(String(v)) ?? opciones.get('other')
    return cuerpo === undefined ? null : formatear(cuerpo, valores)
  }
  return null
}

function leerOpciones(s: string): Map<string, string> {
  const opciones = new Map<string, string>()
  let i = 0
  while (i < s.length) {
    const abre = s.indexOf('{', i)
    if (abre < 0) break
    const clave = s.slice(i, abre).trim()
    const fin = cierre(s, abre)
    if (fin < 0) break
    opciones.set(clave, s.slice(abre + 1, fin))
    i = fin + 1
  }
  return opciones
}
