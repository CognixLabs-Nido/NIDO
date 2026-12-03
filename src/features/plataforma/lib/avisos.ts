import 'server-only'

import { createServiceRoleClient } from '@/lib/supabase/admin'
import { logger } from '@/shared/lib/logger'
import { escrituraSecundariaFallida } from '@/shared/lib/tras-escritura'

import type { TipoAvisoPlataforma } from './avisos-tipos'

// Los avisos de plataforma (decisión de Jose del 2026-12-03, `20270226120000`): lo que antes solo iba a
// Sentry y tiene que verlo quien puede resolverlo, el superusuario, en su panel (`/plataforma`). Los tipos,
// en `avisos-tipos.ts`.

/**
 * Deja (o suma, si ya hay uno abierto con el mismo tipo y clave) un aviso en `avisos_plataforma`. Solo con
 * el servicio: la función de la base no la ejecuta ninguna sesión. `clave` agrupa (lo que, repetido, es lo
 * mismo); `detalle` dice qué hacer. Ninguno lleva datos personales: ids, códigos y nombres de barridos.
 *
 * Nunca lanza: se llama desde un camino que ya falló y sigue (el intento que no se apuntó, el export que
 * no se registró), y su propio fallo no puede tumbar a quien llama.
 */
export async function avisarPlataforma(
  tipo: TipoAvisoPlataforma,
  clave: string,
  detalle: string
): Promise<void> {
  try {
    const { error } = await createServiceRoleClient().rpc('avisar_plataforma', {
      p_tipo: tipo,
      p_clave: clave.slice(0, 200) || '—',
      p_detalle: detalle.slice(0, 500) || '—',
    })
    // basta-sentry: es el último recurso. El aviso visible es justo lo que ha fallado, y quien llama ya
    // dejó su propio fallo en Sentry; no queda otro sitio donde decirlo.
    if (error) escrituraSecundariaFallida(`aviso de plataforma ${tipo}`, error)
  } catch (e) {
    logger.error('aviso de plataforma no registrado', {
      tipo,
      error: e instanceof Error ? e.message : String(e),
    })
  }
}
