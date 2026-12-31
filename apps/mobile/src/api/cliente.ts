/**
 * El cliente de la API de la app (`/api/app/v1/…` de la web, decisión del 2026-12-27). Cada respuesta es el dato o
 * la clave i18n del error, como la contesta la web; un fallo de red es `app.sin_red`, nunca «no hay».
 */
export type Respuesta<T> = { ok: true; data: T } | { ok: false; error: string; status: number }

export interface Peticion {
  metodo?: 'GET' | 'POST'
  cuerpo?: unknown
  token?: string | null
  centro?: string | null
  /**
   * El perfil en ese centro (`X-Nido-Perfil`, decisión del 2026-12-28, «el perfil activo elige y no autoriza»): la
   * profesora que es madre en su mismo centro tiene dos, y el servidor contesta con el que se dice aquí. Dirección no
   * lo manda: tiene uno solo.
   */
  perfil?: 'familia' | 'profesora' | null
  /**
   * Un fichero (el PDF de un informe, el registro de quién leyó la ficha): con un 2xx, `data` son sus bytes. Un error
   * sigue llegando en JSON, con su clave, como el resto de la API.
   */
  binario?: boolean
}

export async function pedir<T>(
  base: string,
  ruta: string,
  { metodo = 'GET', cuerpo, token, centro, perfil, binario = false }: Peticion = {},
  hacerFetch: typeof fetch = fetch
): Promise<Respuesta<T>> {
  // Un `FormData` (la subida de un fichero) va tal cual: el `content-type` con su `boundary` lo pone `fetch`.
  const multipart = cuerpo instanceof FormData
  const headers: Record<string, string> = { accept: binario ? '*/*' : 'application/json' }
  if (cuerpo !== undefined && !multipart) headers['content-type'] = 'application/json'
  if (token) headers.authorization = `Bearer ${token}`
  if (centro) headers['x-nido-centro'] = centro
  if (perfil) headers['x-nido-perfil'] = perfil
  let r: Response
  try {
    r = await hacerFetch(`${base}/api/app/v1/${ruta}`, {
      method: metodo,
      headers,
      body: cuerpo === undefined ? undefined : multipart ? cuerpo : JSON.stringify(cuerpo),
    })
  } catch {
    return { ok: false, error: 'app.sin_red', status: 0 }
  }
  if (binario && r.ok) {
    try {
      return { ok: true, data: new Uint8Array(await r.arrayBuffer()) as T }
    } catch {
      // La conexión se cortó a mitad del fichero.
      return { ok: false, error: 'app.sin_red', status: r.status }
    }
  }
  let json: unknown
  try {
    json = await r.json()
  } catch {
    // Una respuesta que no es de la API (un proxy, una página de error): no se sabe qué pasó.
    return { ok: false, error: 'app.sin_red', status: r.status }
  }
  const j = json as { success?: unknown; data?: unknown; error?: unknown }
  if (r.ok && j.success === true) return { ok: true, data: j.data as T }
  return {
    ok: false,
    error: typeof j.error === 'string' ? j.error : 'app.sin_red',
    status: r.status,
  }
}
