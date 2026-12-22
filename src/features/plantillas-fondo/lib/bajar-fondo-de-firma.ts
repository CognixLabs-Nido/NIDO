import 'server-only'

import { createHash } from 'node:crypto'

import { createServiceRoleClient } from '@/lib/supabase/admin'
import { BUCKET_PLANTILLAS_FONDO } from '@/shared/lib/adjuntos/storage'

/**
 * Baja el fondo con el que se firmó una ficha v2, para recomponerla en la descarga (decisión
 * `2026-12-22-fondo-de-la-ficha-se-baja-en-un-modulo-aparte.md`). La ruta de la copia, su lectura y las plantillas
 * siguen sin Storage (fase 10c): este módulo es lo único que lo toca, solo con `download`, y lo vigila
 * `ficha-pdf/__tests__/plantillas.test.ts` (nada de URL firmadas, públicas ni subidas).
 *
 * También baja el fondo vigente del mandato al firmarlo (`firmarMandatoDigital`), con la ruta y el sha256 que da
 * `fondo_vigente_mandato`.
 *
 * La ruta y el sha256 salen de la firma (o de la base, en el mandato), nunca del navegador. Si los bytes no dan
 * ese sha256, lanza: componer sobre otro fondo daría un documento que no es el que se firmó (o, en el mandato,
 * uno distinto del que el centro subió).
 */

export class FondoNoDisponible extends Error {}
export class FondoNoCoincide extends Error {}

export async function bajarFondoDeFirma(fondo: {
  ruta: string
  sha256: string
}): Promise<Uint8Array> {
  const { data, error } = await createServiceRoleClient()
    .storage.from(BUCKET_PLANTILLAS_FONDO)
    .download(fondo.ruta)
  if (error || !data) throw new FondoNoDisponible(error?.message ?? 'sin bytes')
  const bytes = new Uint8Array(await data.arrayBuffer())
  const sha = createHash('sha256').update(bytes).digest('hex')
  if (sha !== fondo.sha256) throw new FondoNoCoincide('el fondo no es el de la firma')
  return bytes
}
