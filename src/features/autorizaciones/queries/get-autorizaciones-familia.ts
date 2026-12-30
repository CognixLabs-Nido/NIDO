import 'server-only'

import type { AmbitoFamiliar } from '@/features/centros/contexto/ambito-familiar'
import { createClient } from '@/lib/supabase/server'
import { alcanceComoFamilia } from '@/features/centros/contexto/alcance-como-familia'
import { logger } from '@/shared/lib/logger'

import { deSuFamilia } from '../lib/de-su-familia'
import type { AutorizacionItem, EstadoFirmaNino, FirmaDecision } from '../types'
import { LecturaFallida } from '@/shared/lib/lectura-fallida'
import { usuarioOLanza } from '@/features/auth/lib/leer-usuario'

/**
 * Lista de autorizaciones **publicadas** (todos los tipos) que el tutor puede ver (RLS),
 * con su `estado_firma` = última decisión propia (firmado/rechazado/revocado) o
 * `pendiente` si aún no ha actuado. El detalle por niño es la fuente autoritativa
 * (un tutor con varios niños lo ve desglosado allí); aquí mostramos su acción.
 * Solo las del centro del ámbito (multicentro · Fase 2).
 */
export async function getAutorizacionesFamilia(
  ambito: AmbitoFamiliar
): Promise<AutorizacionItem[]> {
  const supabase = await createClient()
  const user = await usuarioOLanza(supabase, 'autorizaciones/queries/get-autorizaciones-familia')
  if (!user) return []

  const { data, error } = await supabase
    .from('autorizaciones')
    .select(
      'id, tipo, titulo, estado, texto_definitivo, evento_id, nino_id, aula_id, es_plantilla, ambito, vigencia_desde, vigencia_hasta, created_at'
    )
    .eq('centro_id', ambito.centroId)
    .eq('estado', 'publicada')
    // Las plantillas del catálogo NO son firmables (visibles a miembros del centro
    // por RLS); la familia solo ve INSTANCIAS firmables.
    .eq('es_plantilla', false)
    .order('created_at', { ascending: false })

  if (error) {
    logger.warn('getAutorizacionesFamilia', error.message)
    throw new LecturaFallida('getAutorizacionesFamilia', error)
  }
  // Con el perfil de familia de alguien del personal, la RLS le da también las de su aula y sus alumnos, que aquí
  // saldrían «por firmar» sin poder firmarlas: solo las de su familia (decisión del 2026-12-28). Para una familia, sin
  // cambio.
  const autorizaciones = await deSuFamilia(
    supabase,
    await alcanceComoFamilia(ambito.centroId),
    data ?? []
  )
  if (autorizaciones.length === 0) return []

  // Última decisión propia por autorización (append-only → la más reciente gana).
  const ids = autorizaciones.map((a) => a.id)
  const { data: firmas, error: errorLectura } = await supabase
    .from('firmas_autorizacion')
    .select('autorizacion_id, decision, firmado_at')
    .eq('firmante_id', user.id)
    .in('autorizacion_id', ids)
    .order('firmado_at', { ascending: true })
  if (errorLectura) throw new LecturaFallida('getAutorizacionesFamilia', errorLectura)

  const ultimaPorAut = new Map<string, FirmaDecision>()
  for (const f of firmas ?? []) ultimaPorAut.set(f.autorizacion_id, f.decision)

  return autorizaciones.map((a) => ({
    ...a,
    estado_firma: (ultimaPorAut.get(a.id) ?? 'pendiente') as EstadoFirmaNino,
  })) as AutorizacionItem[]
}
