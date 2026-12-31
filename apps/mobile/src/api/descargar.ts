import { File, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'

/**
 * Guardar unos bytes que ha dado la API (el PDF de un informe, el registro de quién leyó la ficha) en la caché de la
 * app y abrirlos con lo que el móvil tenga para ese tipo (spec `app-movil-familia.md`, «Las subidas y los PDF»: con
 * `expo-file-system` y `expo-sharing`). El token no va en ninguna URL: los bytes ya llegaron con él en la cabecera.
 * Devuelve la clave del error si no se pudo, nunca «hecho» sin haberlo abierto.
 */
export async function guardarYAbrir(
  bytes: Uint8Array,
  nombre: string,
  mimeType: string
): Promise<string | null> {
  try {
    const fichero = new File(Paths.cache, nombre)
    if (fichero.exists) fichero.delete()
    fichero.create()
    await fichero.write(bytes)
    if (!(await Sharing.isAvailableAsync())) return 'app.descarga.no_se_abre'
    await Sharing.shareAsync(fichero.uri, { mimeType })
    return null
  } catch {
    return 'app.descarga.no_se_abre'
  }
}
