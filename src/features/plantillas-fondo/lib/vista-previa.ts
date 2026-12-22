import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'

import { componerFichaFirmadaV2 } from '@/features/alta/lib/ficha-pdf/v2'
import { generarMandatoPdfV4 } from '@/features/alta/lib/mandato-pdf-v4'
import { usuarioResponsableEn } from '@/features/centros/contexto/roles-del-usuario'
import { logger } from '@/shared/lib/logger'
import type { Database } from '@/types/db'

import { FONDOS_ESPERADOS, comprobarFondo, mensajeDeRechazo, type TipoFondo } from './comprobar'
import { FICHA_DE_EJEMPLO, MANDATO_DE_EJEMPLO } from './ejemplo'
import { MAX_FONDO_BYTES } from './subir'

type Client = SupabaseClient<Database>

const E = 'plantillas_fondo.errors'

export type ResultadoVistaPrevia =
  | { ok: true; pdf: Uint8Array }
  | { ok: false; error: string; params?: Record<string, number> }

/**
 * La vista previa de un fondo antes de guardarlo (decisión `2026-12-22-fondo-se-tapa-y-la-admin-ve-la-vista-
 * previa.md`): la ficha o el mandato compuestos sobre el PDF elegido, con datos inventados, para que la admin vea
 * si cae en su sitio antes de confirmar. Las posiciones de la plantilla están medidas sobre una maqueta; un fondo
 * con las mismas medidas y otra maqueta pasa la comprobación y solo se nota al verlo.
 *
 * Las mismas puertas que la subida (la admin del centro, el tamaño y `comprobarFondo`), y la composición es la de
 * firmar: la plantilla de verdad, no una imitación. No sube ni registra nada.
 */
export async function componerVistaPrevia(
  sesion: Client,
  input: { centroId: string; tipo: TipoFondo; bytes: Uint8Array }
): Promise<ResultadoVistaPrevia> {
  if (!(await usuarioResponsableEn(sesion, input.centroId)))
    return { ok: false, error: `${E}.no_autorizado` }
  if (input.bytes.length === 0 || input.bytes.length > MAX_FONDO_BYTES)
    return { ok: false, error: `${E}.tamano` }

  const comprobado = await comprobarFondo(input.bytes, FONDOS_ESPERADOS[input.tipo])
  if (!comprobado.ok) return { ok: false, ...mensajeDeRechazo(comprobado) }

  try {
    const pdf =
      input.tipo === 'ficha'
        ? await componerFichaFirmadaV2(FICHA_DE_EJEMPLO, input.bytes)
        : await generarMandatoPdfV4(MANDATO_DE_EJEMPLO, input.bytes)
    return { ok: true, pdf }
  } catch (e) {
    // El fondo pasó la comprobación y aun así no se compone: no se puede guardar algo con lo que no se firmaría.
    logger.warn('fondo de plantilla: vista previa', String(e))
    return { ok: false, error: `${E}.vista_previa` }
  }
}
