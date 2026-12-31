import 'server-only'

import { mandatoSeFirmaSobreFondo } from '@/features/alta/lib/mandato-v3-servidor'
import {
  familiaTieneMandatoActivo,
  type MandatoFamiliaActivo,
} from '@/features/alta/queries/get-mandato-familia'
import { familiaDelUsuarioEn } from '@/features/centros/contexto/ambito-familiar'
import { createClient } from '@/lib/supabase/server'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'

export interface DomiciliacionDeLaFamilia {
  /** El centro de la familia: la ruta que firma busca la familia del tutor EN ese centro. */
  centroId: string
  centroNombre: string
  centroDireccion: string
  /** Sin CID del centro no se firma ningún mandato (0c): no se ofrece domiciliar. */
  centroCid: string | null
  /** Con fondo del mandato, el PDF sale en castellano y se dice antes de firmar. */
  enCastellano: boolean
  /** El mandato activo, enmascarado (los últimos 4); nunca el IBAN. `null` si no hay. */
  mandato: MandatoFamiliaActivo | null
}

/**
 * La domiciliación SEPA de la familia del tutor en `/family/recibos` (F-2c-4), la de la página de la web y la de la
 * app: el mandato activo de la FAMILIA (los últimos cuatro, el titular y la fecha), y lo que hace falta para firmar
 * uno (el acreedor, su CID y si sale en castellano). La familia es la suya en el centro, resuelta en el servidor desde
 * la sesión. `null` si no tiene familia en ese centro. Una lectura que falla lanza (`LecturaFallida`): sin el centro
 * leído no hay CID, y no se ofrecería domiciliar como si el centro no domiciliara.
 */
export async function domiciliacionDeLaFamilia(
  centroId: string
): Promise<DomiciliacionDeLaFamilia | null> {
  const familia = await familiaDelUsuarioEn(centroId)
  if (!familia) return null
  const supabase = await createClient()
  const [{ data: centro, error: errCentro }, mandato, enCastellano] = await Promise.all([
    supabase
      .from('centros')
      .select('nombre, direccion, identificador_acreedor')
      .eq('id', familia.centroId)
      .maybeSingle(),
    familiaTieneMandatoActivo(familia.familiaId),
    mandatoSeFirmaSobreFondo(familia.centroId),
  ])
  if (errCentro) throw new LecturaFallida('recibos de la familia: centro', errCentro)
  return {
    centroId: familia.centroId,
    centroNombre: centro?.nombre ?? '',
    centroDireccion: centro?.direccion ?? '',
    centroCid: centro?.identificador_acreedor?.trim() || null,
    enCastellano,
    mandato,
  }
}
